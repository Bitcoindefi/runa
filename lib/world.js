'use strict'

/**
 * Game state.
 *
 * Two rules hold this together, and both exist because the player's script is
 * re-evaluated every tick and may equip something different on any of them:
 *
 *  1. Base stats are the only truth. Equipment never writes to them; it
 *     contributes a modifier layer that is recomputed from scratch. A design
 *     that mutated base stats on equip would drift within seconds here, because
 *     "equip" is not a rare menu action, it happens up to 30 times a second.
 *
 *  2. Content is data, never code. Items and foes are plain objects in
 *     `content.js`. That is what makes a new enemy shippable over the air: the
 *     OTA carries data, and the running engine already knows how to read it.
 */

const CONTENT = require('./content.js')
const { COMBAT_RULES, RETREAT, foeCooldown, guarded, skillBlow } = require('./combat-rules.js')
const { SKILLS, ACTIVE_IDS, rankOf, drinkBonus, windHeal, activeName } = require('./skills.js')

/** Ticks per second the simulation advances at. */
const TPS = 30

/** How far apart the two fighters start, in cells. */
const ARENA = 40

class Actor {
  /**
   * @param {string} name
   * @param {{ hp: number, atk: number, reach: number, speed: number, cooldown: number }} base
   */
  constructor(name, base) {
    this.name = name
    this.base = { ...base }
    this.hp = base.hp
    this.x = 0
    this.cooldownLeft = 0
    this.swinging = 0
  }

  /**
   * Recompute the stats that combat reads, from base plus whatever is held.
   * Derived values are never stored as truth: they are a function of base and
   * the current loadout, so a change to either is impossible to desynchronise.
   * @param {object[]} held
   * @returns {{ atk: number, defense: number, reach: number, speed: number, cooldown: number }}
   */
  derive(held) {
    let atk = this.base.atk
    let defense = this.base.defense || 0
    let reach = this.base.reach
    let speed = this.base.speed
    let cooldown = this.base.cooldown

    for (const item of held) {
      if (!item) continue
      atk += item.atk || 0
      defense += item.defense || 0
      reach = Math.max(reach, item.reach || 0)
      speed += item.speed || 0
      if (item.cooldown) cooldown = item.cooldown
    }

    return {
      atk: Math.max(0, atk),
      defense: Math.max(0, defense),
      reach: Math.max(1, reach),
      speed: Math.max(0, speed),
      cooldown: Math.max(1, cooldown)
    }
  }

  get alive() {
    return this.hp > 0
  }
}

class World {
  /**
   * @param {string} [foeId]
   * @param {object} [rules] lib/combat-rules.js COMBAT_RULES, or a variant
   */
  constructor(foeId = 'mosquito', rules = COMBAT_RULES) {
    this.tick = 0
    this.log = []
    this.over = null
    this.rules = rules

    this.hero = new Actor('vos', { hp: 20, atk: 1, reach: 1, speed: 0.25, cooldown: 30 })
    this.hero.x = 0

    const def = CONTENT.foes[foeId] || CONTENT.foes.mosquito
    this.foeDef = def
    // La recarga escrita en content.js, al reloj de las armas (foePace).
    this.foe = new Actor(def.name, {
      ...def.stats,
      cooldown: foeCooldown(def.stats.cooldown, rules)
    })
    this.foe.x = ARENA

    /** What the script asked for this tick. Cleared and refilled every tick. */
    this.wanted = { left: null, right: null, use: null }
    /** What is actually held. Swapping is not instant; see `applyIntent`. */
    this.held = { left: null, right: null, chest: null, head: null, boots: null }

    this.potions = 2

    /**
     * Golpes de los dos y pociones, contados: el turno de L3 termina cuando
     * cambia. El juego lo lee, nadie lo escribe de afuera.
     */
    this.blows = 0
    /**
     * Lo que hace el heroe este turno (lib/game.js advanceCombat): 'attack'
     * pega cuando puede; 'hold' (despues de una pocion) y 'guard' esperan sin
     * pegar. 'guard' ademas achica el proximo golpe que recibe (L4).
     */
    this.stance = 'attack'
    /**
     * Lineas escritas en el registro desde el principio (cada una lleva su
     * numero en `n`): la pagina lee lo que agrego un turno sin depender del
     * tick, porque una pocion se anota antes de que el tick avance.
     */
    this.logged = 0
    /**
     * El que pelea al lado del heroe (lib/party.js), o null: entra con join().
     * Sus golpes no terminan el turno (L3), que sigue siendo del heroe.
     */
    this.ally = null
    /** Los golpes que dio el monstruo: de ellos sale a quien va el proximo. */
    this.foeBlows = 0

    /**
     * Como se lee un item por id: el guion lo pide en cada tick. La ficha
     * (lib/shop.js Player.outfit) lo cambia por el suyo, que aplica mano rapida.
     */
    this.resolve = (id) => CONTENT.items[id]
    /** L8: los rangos de la ficha (lib/skills.js), los pone Player.outfit. */
    this.skills = { tech: 0, bash: 0, wind: 0, drink: 0 }
    /** La activa que sale con el proximo golpe del heroe: { id, rank } o null. */
    this.armed = null
    /** Golpes propios que faltan para volver a usar cada activa que pega. */
    this.skillWait = { tech: 0, bash: 0 }
    /** El segundo aliento va una vez por pelea. */
    this.windUsed = false
  }

  /**
   * The read-only surface the script sees.
   *
   * Deliberately flat and named after things in the world, not after the code:
   * `foe.dist`, not `state.entities[1].position.delta`. The vocabulary is the
   * game, which is what lets someone who has never programmed write a rule.
   * @returns {object}
   */
  snapshot() {
    const dist = Math.abs(this.foe.x - this.hero.x)
    const held = Object.values(this.held)
    const d = this.hero.derive(held)

    return {
      hp: Math.ceil(this.hero.hp),
      maxhp: this.hero.base.hp,
      potions: this.potions,
      reach: d.reach,
      ready: this.hero.cooldownLeft <= 0,
      left: this.held.left ? this.held.left.id : '',
      right: this.held.right ? this.held.right.id : '',
      chest: this.held.chest ? this.held.chest.id : '',
      head: this.held.head ? this.held.head.id : '',
      boots: this.held.boots ? this.held.boots.id : '',
      foe: {
        kind: this.foeDef.id,
        name: this.foe.name,
        hp: Math.ceil(this.foe.hp),
        maxhp: this.foe.base.hp,
        dist: Math.round(dist),
        flying: !!this.foeDef.flying
      },
      tick: this.tick
    }
  }

  /**
   * Fold the script's commands into intent.
   *
   * Commands are intent, not effect. `equip sword` on a tick where the swing is
   * already mid-flight must not teleport a different weapon into the hero's
   * hand: it records what the player wants, and `applyIntent` decides when the
   * world can honour it. Without that split, a script that flips between two
   * items every tick would attack with neither.
   *
   * @param {{cmd: string, args: string[]}[]} actions
   * @returns {string[]} messages about commands that could not be understood
   */
  readIntent(actions) {
    const problems = []
    this.wanted.left = null
    this.wanted.right = null
    this.wanted.use = null

    for (const a of actions) {
      switch (a.cmd) {
        case 'equip':
        case 'equipl': {
          const item = this.resolve(a.args[0])
          if (!item) {
            problems.push(`no existe el item "${a.args[0] || ''}"`)
            break
          }
          if (item.slot !== 'left_hand' && item.slot !== 'right_hand') {
            problems.push(`${item.name} no se lleva en una mano`)
            break
          }
          if (a.cmd === 'equipl' && item.slot !== 'left_hand') {
            problems.push(`${item.name} no se lleva en la mano izquierda`)
            break
          }
          if (item.slot === 'left_hand') this.wanted.left = item
          else this.wanted.right = item
          break
        }
        case 'equipr': {
          const item = this.resolve(a.args[0])
          if (!item) {
            problems.push(`no existe el item "${a.args[0] || ''}"`)
            break
          }
          if (item.slot !== 'right_hand') {
            problems.push(`${item.name} no se lleva en la mano derecha`)
            break
          }
          this.wanted.right = item
          break
        }
        case 'use':
          this.wanted.use = a.args[0] || 'potion'
          break
        case 'wait':
          break
        default:
          problems.push(`no conozco el comando "${a.cmd}"`)
      }
    }

    return problems
  }

  /** Move intent into the world where the rules allow it. */
  applyIntent() {
    if (this.over) return
    // A swap lands only between swings. Mid-swing the hand is busy, which is
    // also what stops a script from cancelling its own attack every tick.
    if (this.hero.swinging <= 0) {
      if (this.wanted.left) this.held.left = this.wanted.left
      if (this.wanted.right) this.held.right = this.wanted.right
    }

    if (this.wanted.use === 'potion') this.drink()
  }

  /**
   * Tomar una pocion: la del guion (`use potion`) o la de la tecla (L2). Cura
   * potionHeal sin pasar la vida maxima y cuenta como un golpe del turno.
   * @returns {{ ok: boolean, reason: string, amount: number }}
   */
  drink() {
    if (this.over) return { ok: false, reason: 'la pelea termino', amount: 0 }
    if (this.potions <= 0) return { ok: false, reason: 'no te quedan pociones', amount: 0 }
    if (this.hero.hp >= this.hero.base.hp) {
      return { ok: false, reason: 'ya tenes la vida llena', amount: 0 }
    }
    // L8: buen trago suma a lo que cura cada pocion.
    const heal = (Number(this.rules.potionHeal) || 8) + drinkBonus(this.skills)
    const before = this.hero.hp
    this.potions--
    this.hero.hp = Math.min(this.hero.base.hp, this.hero.hp + heal)
    const amount = Math.round(this.hero.hp - before)
    this.event({ type: 'potion', by: 'hero', amount }, 'tomas una pocion')
    this.blows++
    return { ok: true, reason: '', amount }
  }

  /**
   * L9: suma al aventurero contratado. Empieza al lado del heroe (o `back` celdas
   * mas atras, el que pega de lejos) y con el arma a medio cargar, para no pegar
   * junto con el heroe.
   * @param {{ id: string, name: string, hp: number, maxhp: number, held: object[], share: number, back?: number }} one
   * @returns {Actor|null}
   */
  join(one) {
    if (!one || !(one.hp > 0) || this.over) return null
    const ally = new Actor(one.name, { hp: one.maxhp, atk: 1, reach: 1, speed: 0.25, cooldown: 30 })
    ally.id = one.id
    ally.hp = Math.min(one.hp, one.maxhp)
    ally.held = one.held || []
    ally.share = Number(one.share) > 0 ? Number(one.share) : 1
    ally.x = this.hero.x - (Number(one.back) || 0)
    ally.cooldownLeft = Math.round(ally.derive(ally.held).cooldown / 2)
    this.ally = ally
    return ally
  }

  /**
   * L9: a quien va el proximo golpe del monstruo, 'hero' o 'ally'. Uno de cada
   * allyDraw va al companero si sigue en pie y al alcance; con la guardia puesta
   * (L4) el heroe se pone adelante y va para el. Sin azar: se puede mostrar antes.
   * @returns {string}
   */
  target() {
    const { ally } = this
    const every = Math.floor(Number(this.rules.allyDraw) || 0)
    if (!ally || !ally.alive || every < 1 || this.stance === 'guard') return 'hero'
    if (this.foeBlows % every !== every - 1) return 'hero'
    return Math.abs(this.foe.x - ally.x) <= this.foe.derive([]).reach ? 'ally' : 'hero'
  }

  /** L9: un tick del companero: se acerca hasta su alcance y pega cuando puede. */
  stepAlly() {
    const { ally } = this
    if (!ally || !ally.alive || !this.foe.alive) return
    const a = ally.derive(ally.held)
    if (ally.cooldownLeft > 0) ally.cooldownLeft--
    const gap = this.foe.x - ally.x
    if (Math.abs(gap) > a.reach) {
      ally.x += Math.sign(gap) * a.speed
      return
    }
    if (ally.cooldownLeft > 0) return
    const weapon = ally.held.find((item) => item.kind === 'weapon')
    const amount = Math.max(1, Math.round(a.atk * ally.share))
    this.foe.hp -= amount
    ally.cooldownLeft = a.cooldown
    this.event(
      { type: 'hit', by: 'ally', who: ally.id, amount, weapon: weapon ? weapon.id : null },
      `${ally.name} pega ${amount}${weapon ? ` con ${weapon.name}` : ''}`
    )
  }

  /** L9: el golpe del monstruo que se lleva el companero. */
  hitAlly(fd) {
    const { ally } = this
    const amount = Math.max(1, fd.atk - ally.derive(ally.held).defense)
    ally.hp = Math.max(0, ally.hp - amount)
    this.event(
      { type: 'hit', by: 'foe', target: 'ally', who: ally.id, amount },
      `${this.foe.name} golpea a ${ally.name}: ${amount} de dano`
    )
    if (!ally.alive) {
      this.event({ type: 'down', by: 'foe', who: ally.id }, `${ally.name} queda fuera de combate`)
    }
  }

  /** El arma en la mano izquierda, o null. */
  weapon() {
    return this.held.left && this.held.left.kind === 'weapon' ? this.held.left : null
  }

  /** Lo que skillBlow (lib/combat-rules.js) necesita saber de esta pelea. */
  skillContext() {
    return {
      weapon: this.weapon(),
      shield: !!(this.held.right && this.held.right.kind === 'shield'),
      foeHp: Math.ceil(this.foe.hp),
      foeMaxHp: this.foe.base.hp,
      dist: Math.abs(this.foe.x - this.hero.x)
    }
  }

  /**
   * L8: usar una activa (teclas 1, 2 y 3). La tecnica y el golpe de escudo
   * quedan armados y salen con el proximo golpe del heroe; el segundo aliento
   * cura ya y cuenta como un golpe del turno, como la pocion.
   * @param {string} id 'tech', 'bash' o 'wind'
   * @returns {{ ok: boolean, reason: string, amount: number }}
   */
  useSkill(id) {
    const no = (reason) => ({ ok: false, reason, amount: 0 })
    if (this.over) return no('la pelea termino')
    if (!this.rules.skills) return no('las habilidades estan apagadas')
    const def = SKILLS[id]
    if (!def || def.kind !== 'active') return no(`no existe la habilidad "${id}"`)
    const rank = rankOf(this.skills, id)
    const name = activeName(id, this.weapon())
    if (!rank) return no(`no aprendiste ${def.name}: pulsa c fuera de la pelea`)
    if (id === 'wind') {
      if (this.windUsed) return no('ya usaste el segundo aliento en esta pelea')
      if (this.hero.hp >= this.hero.base.hp) return no('ya tenes la vida llena')
      const before = this.hero.hp
      this.hero.hp = Math.min(this.hero.base.hp, this.hero.hp + windHeal(rank))
      const amount = Math.round(this.hero.hp - before)
      this.windUsed = true
      this.event(
        { type: 'skill', by: 'hero', id, amount },
        `segundo aliento: recuperas ${amount} de vida`
      )
      this.blows++
      return { ok: true, reason: '', amount }
    }
    if (this.skillWait[id] > 0) {
      const n = this.skillWait[id]
      return no(`${name}: faltan ${n} golpe${n === 1 ? '' : 's'}`)
    }
    const check = skillBlow(id, rank, this.skillContext())
    if (!check.ok) return no(check.reason)
    this.armed = { id, rank }
    this.event(
      { type: 'skill', by: 'hero', id, amount: 0, armed: true },
      `${name}: sale con tu proximo golpe`
    )
    return { ok: true, reason: '', amount: 0 }
  }

  /**
   * Las tres activas como las muestran la terminal y la pagina: el nombre (la
   * tecnica cambia con el arma), el rango y en que estado esta cada una:
   * 'ready', 'armed', 'wait' (faltan `wait` golpes), 'used', 'blocked' (no se
   * cumple su condicion, dice `reason`) o 'locked' (sin aprender).
   * @returns {object[]}
   */
  skillBar() {
    return ACTIVE_IDS.map((id) => {
      const rank = rankOf(this.skills, id)
      const name = activeName(id, this.weapon())
      const base = { id, key: SKILLS[id].key, name, rank, wait: 0, reason: '' }
      if (!rank || !this.rules.skills) return { ...base, state: 'locked' }
      if (id === 'wind') {
        if (this.windUsed) return { ...base, state: 'used' }
        return this.hero.hp >= this.hero.base.hp
          ? { ...base, state: 'blocked', reason: 'vida llena' }
          : { ...base, state: 'ready' }
      }
      if (this.armed && this.armed.id === id) return { ...base, state: 'armed' }
      if (this.skillWait[id] > 0) return { ...base, state: 'wait', wait: this.skillWait[id] }
      const check = skillBlow(id, rank, this.skillContext())
      return check.ok
        ? { ...base, state: 'ready' }
        : { ...base, state: 'blocked', reason: check.reason }
    })
  }

  /**
   * Retirarse (L5). Si el monstruo alcanza y le faltan retreatSafeTicks o
   * menos para volver a pegar, pega una vez al darle la espalda; si el heroe
   * queda en pie, sale igual. Deja `over` en RETREAT (o en 'moriste').
   * @returns {{ ok: boolean, clean: boolean, damage: number }}
   */
  retreat() {
    if (this.over) return { ok: false, clean: false, damage: 0 }
    const d = this.hero.derive(Object.values(this.held))
    const fd = this.foe.derive([])
    const dist = Math.abs(this.foe.x - this.hero.x)
    const safe = Math.max(0, Number(this.rules.retreatSafeTicks) || 0)
    let damage = 0
    if (this.foe.alive && dist <= fd.reach && this.foe.cooldownLeft <= safe) {
      damage = Math.max(1, fd.atk - d.defense)
      this.hero.hp -= damage
      this.foe.cooldownLeft = fd.cooldown
      this.event(
        { type: 'hit', by: 'foe', amount: damage, parting: true },
        `${this.foe.name} te pega ${damage} al retirarte`
      )
      this.blows++
    }
    if (!this.hero.alive) {
      this.over = 'moriste'
      return { ok: false, clean: false, damage }
    }
    this.event(
      { type: 'retreat', by: 'hero', clean: damage === 0 },
      damage ? 'te retiras herido' : 'te retiras a tiempo'
    )
    this.over = RETREAT
    return { ok: true, clean: damage === 0, damage }
  }

  /**
   * Advance one tick.
   * @returns {void}
   */
  step() {
    if (this.over) return
    this.tick++

    const held = Object.values(this.held)
    const d = this.hero.derive(held)
    const dist = Math.abs(this.foe.x - this.hero.x)
    const guarding = this.stance === 'guard'

    // L4: cubierto, el arma no se recarga (guardHoldsCooldown).
    const holding = guarding && this.rules.guardHoldsCooldown
    if (this.hero.cooldownLeft > 0 && !holding) this.hero.cooldownLeft--
    if (this.hero.swinging > 0) this.hero.swinging--
    if (this.foe.cooldownLeft > 0) this.foe.cooldownLeft--

    // The hero holds the range its weapon wants: closes when too far, backs
    // away when the foe gets inside it. Retreating is what makes reach mean
    // anything. Without it a long weapon and a short one produce the same
    // fight, and the player's choice of item never shows up on screen.
    //
    // The retreat is deliberately slower than the advance. Kiting should be a
    // real option, not a free win, and paying for it in speed is what lets a
    // slow foe with a long arm punish someone who only ever runs away.
    if (dist > d.reach) {
      this.hero.x += d.speed
    } else if (dist < d.reach - 1) {
      this.hero.x -= d.speed * 0.7
    }

    // Con una pocion o la guardia el heroe no pega este turno (L2, L4).
    const attacking = this.stance === 'attack'
    if (attacking && dist <= d.reach && this.hero.cooldownLeft <= 0 && d.atk > 0) {
      const weapon = this.weapon()
      const blow = this.skillHit()
      const amount = d.atk + blow.bonus
      this.foe.hp -= amount
      this.hero.cooldownLeft = Math.max(1, Math.round(d.cooldown * blow.cdMul))
      this.hero.swinging = 6
      const fields = { type: 'hit', by: 'hero', amount, weapon: weapon ? weapon.id : null }
      let text = weapon ? `pegas ${amount} con ${weapon.name}` : `pegas ${amount}`
      if (blow.id) {
        fields.skill = blow.id
        text = `${activeName(blow.id, weapon)}: ${text}`
        if (blow.foeDelay) text += ` y lo frenas ${blow.foeDelay} ticks`
      }
      this.event(fields, text)
      this.blows++
    }
    this.stepAlly()

    if (this.foe.alive) {
      const fd = this.foe.derive([])
      const onAlly = this.target() === 'ally'
      if (dist > fd.reach && !onAlly) {
        this.foe.x -= fd.speed
      } else if (this.foe.cooldownLeft <= 0 && onAlly) {
        this.hitAlly(fd)
        this.foe.cooldownLeft = fd.cooldown
        this.foeBlows++
        this.blows++
      } else if (this.foe.cooldownLeft <= 0) {
        const full = Math.max(1, fd.atk - d.defense)
        const damage = guarding ? guarded(full, this.rules) : full
        this.hero.hp -= damage
        this.foe.cooldownLeft = fd.cooldown
        if (guarding) {
          // La guardia para un golpe: el siguiente entra entero.
          this.stance = 'hold'
          this.event(
            { type: 'hit', by: 'foe', amount: damage, blocked: full - damage },
            `te cubris: ${this.foe.name} te pega ${damage}`
          )
        } else {
          this.event(
            { type: 'hit', by: 'foe', amount: damage },
            `${this.foe.name} te pega ${damage}`
          )
        }
        this.foeBlows++
        this.blows++
      }
    }

    if (!this.foe.alive) this.over = 'ganaste'
    else if (!this.hero.alive) this.over = 'moriste'
  }

  /**
   * L8, en el golpe del heroe: cada golpe propio descuenta uno de las esperas y
   * la activa armada sale si se cumple su condicion (si no, queda armada). El
   * golpe de escudo le suma su freno a la recarga del rival aca mismo.
   * @returns {{ id: string|null, bonus: number, foeDelay: number, cdMul: number }}
   */
  skillHit() {
    const none = { id: null, bonus: 0, foeDelay: 0, cdMul: 1 }
    if (!this.rules.skills) return none
    for (const id of Object.keys(this.skillWait)) {
      if (this.skillWait[id] > 0) this.skillWait[id]--
    }
    const armed = this.armed
    if (!armed) return none
    const blow = skillBlow(armed.id, armed.rank, this.skillContext())
    if (!blow.ok) return none
    this.armed = null
    this.skillWait[armed.id] = blow.wait
    if (blow.foeDelay) this.foe.cooldownLeft += blow.foeDelay
    return { id: armed.id, bonus: blow.bonus, foeDelay: blow.foeDelay, cdMul: blow.cdMul }
  }

  /**
   * Una linea del registro con lo que paso como dato (L1): `type` es 'hit',
   * 'potion', 'guard', 'retreat' o 'down' (el companero sin vida); `by` 'hero',
   * 'foe' o 'ally'; `target` 'ally' si el golpe fue para el companero; `amount` lo
   * que pego o curo. El texto sigue igual para el registro del campo y la terminal.
   * @param {object} fields
   * @param {string} text
   */
  event(fields, text) {
    if (!this.rules.logEvents) return this.say(text)
    this.log.push({ tick: this.tick, n: ++this.logged, text, ...fields })
    if (this.log.length > 60) this.log.shift()
  }

  /** @param {string} text */
  say(text) {
    this.log.push({ tick: this.tick, n: ++this.logged, text })
    if (this.log.length > 60) this.log.shift()
  }
}

module.exports = { World, Actor, TPS, ARENA }
