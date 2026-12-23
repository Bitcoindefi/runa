'use strict'

/**
 * Los aventureros de la pradera, en marcha: patrullan su zona, buscan
 * monstruos, pelean, se retiran si van perdiendo, descansan y charlan.
 *
 * - Avanzan con el reloj del campo (Field.tick) y con su propio azar: el mapa y
 *   los paseos de los monstruos salen iguales con ellos o sin ellos. Con el heroe
 *   en pelea el campo esta quieto, y ellos tambien.
 * - Cada pelea es un World como el del heroe, aparte: su monstruo queda ocupado
 *   (`foe.taken`) y nadie mas lo toca. Que caiga no le paga nada al heroe ni le
 *   cuenta para una mision.
 * - Al heroe le dejan lugar: no buscan el que el tiene al lado, no vacian una
 *   zona, y el que ellos voltean vuelve en la mitad del tiempo.
 * - Cada jugador ve los suyos, como los monstruos: no va nada por la red ni al
 *   guardado.
 */

const CONTENT = require('./content.js')
const { World } = require('./world.js')
const { WAYSTONES } = require('./discovery.js')
const { ADVENTURERS, BUSY, CHATS, SAYS, TIRED } = require('./aventureros.js')
const { PACE, clear, facing, metres, reading, route } = require('./paseos.js')

/** Ticks del campo por segundo de verdad: los del reloj del juego. */
const TPS = 15
// Una celda, en metros (paseos.js).
const CX = 0.5
const CZ = 1
/** El paso con el que se le van encima a un monstruo, en m/s, y desde donde. */
const CHARGE = 2.6
const CHARGE_FROM = 7
/** A cuantos metros se paran para pegar: de cerca, segun el cuerpo del rival. */
const STAND = { mosquito: 1.3, golem: 1.8 }
const STAND_NEAR = 1.5
const STAND_FAR = 4.5
/** Con que alcance se pelea de lejos (celdas de World). */
const RANGED = 10
/** Con esta parte de la vida o menos se van; con menos de TIRED_AT, descansan. */
const FLEE_AT = 0.3
const TIRED_AT = 0.6
/** Lo mas lejos que van a buscar un monstruo o a alguien para charlar (m). */
const SCENT = 42
/** Lo que le pesa salir de su zona: solo si en ella no queda nada (m). */
const AWAY = 15
const VISIT = 32
/** Los monstruos libres que tienen que quedar en una zona para el heroe. */
const SPARE = 3
/** Lo que se le acerca el heroe a una presa para que se la dejen (m). */
const YOURS = 3
/** La cortesia: como en el pueblo (paseos.js). */
const YIELD = 1.4
const YIELD_TICKS = 4 * TPS
const LISTEN = 3
const LISTEN_TICKS = 40 * TPS
/** Hasta donde le hablan al heroe y cada cuanto. */
const EARSHOT = 4
const CHEER = 11
/** Lo que se separan los que charlan, en columnas. */
const APART = 4
/** Cuanto se sigue contando la pelea ganada, para que se vea el ultimo golpe. */
const LAST_BLOW = Math.round(TPS * 0.6)

const seconds = (s) => Math.round(s * TPS)

/** Lo que cada uno lleva puesto, como lo espera World.held. */
function gearOf(who) {
  const held = { left: null, right: null, chest: null, head: null, boots: null }
  const slots = { left_hand: 'left', right_hand: 'right' }
  for (const piece of who.gear) {
    const item = typeof piece === 'string' ? CONTENT.items[piece] : piece
    if (item) held[slots[item.slot] || item.slot] = item
  }
  return held
}

/** La vida maxima de un nivel: la misma cuenta que la del heroe. */
function lifeOf(level) {
  return 20 + 6 * (Math.max(1, level) - 1)
}

/** Por donde se camina: ni edificios, ni puertas, ni empalizadas, ni a Eira. */
function groundOf(field) {
  const { width, height } = field
  const free = new Uint8Array(width * height).fill(1)
  const shut = (x0, y0, x1, y1) => {
    for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(width - 1, x1); x++) free[y * width + x] = 0
    }
  }
  const around = (at, x, y) => at && shut(at.x - x, at.y - y, at.x + x, at.y + y)
  shut(0, 0, 3, height)
  shut(width - 4, 0, width, height)
  shut(0, 0, width, 1)
  shut(0, height - 2, width, height)
  // La cabana del puesto y el poste del cruce (tripo-pradera.js meadowMap).
  shut(41, 28, 54, 34)
  shut(64, 37, 68, 39)
  // El cementerio de la cripta y el circulo de piedras del portal.
  const crypt = field.dungeonEntrance
  shut(crypt.x - 17, crypt.y - 10, crypt.x + 18, height)
  around(field.worldBossPortal, 14, 8)
  for (const camp of field.settlements) shut(camp.x - 20, camp.y - 9, camp.x + 16, camp.y + 4)
  for (const guide of field.guides) around(guide, 1, 0)
  for (const stone of WAYSTONES) if (stone.region === 'field') around(stone, 1, 0)
  return free
}

class Patrullas {
  /**
   * @param {object} field el Field de la pradera
   * @param {() => number} rng su azar, aparte del campo
   */
  constructor(field, rng) {
    this.field = field
    this.rng = rng
    this.free = groundOf(field)
    this.open = (x, y) =>
      x >= 0 &&
      y >= 0 &&
      x < field.width &&
      y < field.height &&
      this.free[y * field.width + x] === 1
    this.band = ADVENTURERS.map((who) => this.muster(who))
    // Los guias no se mueven: se los va a visitar.
    this.hosts = field.guides.map((guide) => ({
      who: { id: guide.id, name: guide.name },
      x: guide.x,
      y: guide.y,
      yaw: 0,
      host: true,
      chat: null,
      say: null,
      chatAt: 0
    }))
    this.listening = null
    this.told = []
    this.kills = field.player.kills
    this.hired = null
    this.refresh()
  }

  /**
   * El contratado (lib/party.js) no patrulla: va con el heroe. Se mira en cada tick,
   * porque el contrato puede empezar o terminar con este campo guardado, y al
   * terminar el aventurero sigue su ronda desde donde quedo el heroe.
   */
  refresh() {
    const party = (this.field.owner && this.field.owner.party) || []
    const id = party.length ? party[0].id : null
    if (id === this.hired) return
    const back = ADVENTURERS.find((who) => who.id === this.hired)
    this.hired = id
    if (back) {
      const one = this.muster(back)
      const spot = this.nearest({ x: this.field.player.x - 3, y: this.field.player.y })
      if (spot) Object.assign(one, spot)
      this.pause(one, 6)
      one.huntAt = this.time + seconds(12)
      one.chatAt = this.time + seconds(30)
      one.greetAt = this.time + seconds(40)
      this.band.push(one)
    }
    const gone = this.band.find((one) => one.who.id === id)
    if (!gone) return
    this.endChat(gone)
    if (gone.fight) gone.fight.foe.taken = null
    if (this.hears(gone)) this.listening = null
    this.band = this.band.filter((one) => one !== gone)
  }

  /** Un aventurero en su puesto de arranque, cada uno en lo suyo. */
  muster(who) {
    const [x, y] = this.pick([who.camp, ...who.spots])
    return {
      who,
      x,
      y,
      yaw: (this.rng() - 0.5) * Math.PI,
      act: 'idle',
      speed: 0,
      hp: lifeOf(who.level),
      maxhp: lifeOf(who.level),
      task: 'look',
      path: null,
      along: 0,
      wait: seconds(1 + this.rng() * 8),
      blocked: 0,
      huntAt: seconds(3 + this.rng() * 14),
      chatAt: seconds(8 + this.rng() * 20),
      greetAt: 0,
      looks: 0,
      prey: null,
      mark: null,
      fight: null,
      /** Como termino la ultima que gano, mientras se ve: la cuenta de golpes. */
      ended: null,
      shown: 0,
      chat: null,
      last: null,
      say: null,
      tip: 0,
      asides: [],
      kills: 0
    }
  }

  pick(list) {
    return list[Math.min(list.length - 1, Math.floor(this.rng() * list.length))]
  }

  get time() {
    return this.field.time
  }

  // --- Lo que ve el resto del juego ------------------------------------------------

  /** El mas cercano a una celda, o null. */
  near(x, y, range = 0) {
    this.refresh()
    let best = null
    let far = Infinity
    for (const one of this.band) {
      const d = Math.max(Math.abs(Math.round(one.x) - x), Math.abs(Math.round(one.y) - y))
      if (d > range || d >= far) continue
      best = one
      far = d
    }
    return best && { ...this.show(best), distance: far }
  }

  /** Uno parado en una celda. El que pasa no le cierra el paso a nadie. */
  standing(x, y) {
    const one = this.near(x, y)
    return one && !one.passing ? one : null
  }

  /** El que esta peleando con un monstruo. */
  rivalOf(foe) {
    const one = this.band.find((a) => a.fight && a.fight.foe === foe)
    return one ? this.show(one) : null
  }

  /** Los aventureros que hay, tambien el que hoy va con el heroe. */
  everyone() {
    return ADVENTURERS
  }

  /** Todos, para dibujarlos: los guias en su puesto y los aventureros donde anden. */
  people() {
    this.refresh()
    const still = !!this.field.combat
    return [
      ...this.hosts.map((host) => ({
        id: host.who.id,
        name: host.who.name,
        x: host.x,
        y: host.y,
        // Recien cuando el otro llega: mientras viene, sigue mirando al heroe.
        with: host.chat && host.chat.on && !still ? this.other(host).who.id : null,
        say: still ? null : host.say
      })),
      ...this.band.map((one) => this.show(one))
    ]
  }

  show(one) {
    const { who, fight } = one
    const still = !!this.field.combat
    const walking = one.act === 'walk' && !still && !this.hears(one)
    const chatting = one.chat && one.chat.on ? this.other(one).who.id : null
    return {
      id: who.id,
      name: who.name,
      role: who.role,
      line: this.lineOf(one),
      kind: 'adventurer',
      craft: who.craft,
      elf: !!who.elf,
      level: who.level,
      hp: one.hp,
      maxhp: one.maxhp,
      x: Math.round(one.x),
      y: Math.round(one.y),
      at: { x: one.x, y: one.y },
      yaw: one.yaw,
      act: walking ? 'walk' : fight ? 'fight' : 'idle',
      speed: walking ? one.speed : 0,
      passing: walking,
      held: this.hears(one) || (!walking && !fight && this.time < one.looks),
      with: chatting,
      say: still ? null : one.say,
      fight: fight ? this.count(fight) : this.time < one.shown ? one.ended : null
    }
  }

  count({ foe, far, swings, hurts }) {
    return { foe: foe.id, far, swings, hurts }
  }

  hears(one) {
    return !!this.listening && this.listening.id === one.who.id
  }

  /** Lo que contesta si le hablan ahora. */
  lineOf(one) {
    if (one.fight) return BUSY
    if (one.hp < one.maxhp * TIRED_AT) return TIRED
    const tips = [...one.who.tips, ...one.asides]
    return tips[one.tip % tips.length]
  }

  /**
   * El heroe le habla: se queda con el mientras no se aleje. `from` es donde esta el
   * que le habla, si no es el jugador del campo (el recorrido 3D no tiene partida).
   * `asides` son lineas que se turnan con sus consejos segun como va la partida.
   */
  talk(id, from = null, asides = []) {
    const one = this.band.find((a) => a.who.id === id)
    if (!one) return null
    one.asides = asides
    const said = this.show(one)
    if (!one.fight) {
      this.endChat(one)
      this.listening = { id, since: this.time, from }
      if (said.line !== TIRED) one.tip++
    }
    return said
  }

  /** Le tocaron el monstruo que esta peleando. */
  claim(foe) {
    const one = this.band.find((a) => a.fight && a.fight.foe === foe)
    if (one) this.speak(one, 'mine')
    return one ? one.who : null
  }

  // --- Un tick ---------------------------------------------------------------------

  tick(events) {
    this.refresh()
    for (const host of this.hosts) if (host.say && this.time >= host.say.until) host.say = null
    for (const one of this.band) {
      if (one.say && this.time >= one.say.until) one.say = null
      this.mend(one)
      if (one.fight) this.fightOn(one, events)
      else if (!this.attends(one)) this.live(one)
    }
    this.notice()
  }

  /** La vida vuelve de a poco, y mas rapido descansando. */
  mend(one) {
    if (one.fight || one.hp >= one.maxhp) return
    const every = one.task === 'camp' && !one.path ? 10 : 120
    if (this.time % every === 0) one.hp++
  }

  attends(one) {
    if (!this.hears(one)) return false
    const { since, from } = this.listening
    const hero = from || this.field.player
    if (metres(one, hero) <= LISTEN && this.time - since < LISTEN_TICKS) {
      if (metres(one, hero) > 0.1) one.yaw = facing(one, hero)
      return true
    }
    this.listening = null
    return false
  }

  live(one) {
    if (one.chat && one.chat.on) {
      if (one.chat.pair[0] === one) this.chatOn(one.chat)
      return
    }
    if (one.task === 'hunt' && !this.stalk(one)) {
      this.pause(one, 1 + this.rng() * 2)
      return
    }
    // La presa estaba al lado y ya empezo a pelear en este mismo tick.
    if (one.fight) return
    if (one.path) {
      if (this.advance(one)) this.arrive(one)
      return
    }
    if (one.task === 'camp' && one.hp < one.maxhp * 0.95) return
    if (this.time >= one.wait) this.decide(one)
  }

  /** Que hace ahora: descansar, charlar, buscar pelea o seguir la ronda. */
  decide(one) {
    // Se canso de esperar al que venia a charlar. El reloj corre tambien mientras el
    // heroe pelea y nadie camina: sin esto la cita vieja dejaba colgado al otro.
    if (one.chat) this.endChat(one)
    if (one.hp < one.maxhp * TIRED_AT) return this.retire(one)
    if (this.time >= one.chatAt && this.visit(one)) return
    if (this.time >= one.huntAt && this.track(one)) return
    const here = (spot) => metres(one, { x: spot[0], y: spot[1] }) < 3
    const spots = one.who.spots.filter((spot) => !here(spot))
    this.go(one, this.cell(this.pick(spots)), 'look')
  }

  pause(one, secs, task = 'look') {
    one.task = task
    one.path = null
    one.act = 'idle'
    one.speed = 0
    one.prey = null
    one.wait = this.time + seconds(secs)
  }

  retire(one) {
    this.go(one, this.cell(one.who.camp), 'camp')
  }

  cell([x, y]) {
    return { x, y }
  }

  /** Al llegar a donde iba. */
  arrive(one) {
    const { task } = one
    one.path = null
    one.act = 'idle'
    one.speed = 0
    if (task === 'hunt') return this.engage(one)
    if (task === 'meet') return this.startChat(one)
    one.wait = this.time + seconds(task === 'camp' ? 6 + this.rng() * 10 : 3 + this.rng() * 6)
  }

  // --- Caminar ---------------------------------------------------------------------

  /** Sale para una celda. Si alguien ya va a esa, se para un poco al costado. */
  go(one, to, task) {
    const taken = (cell) =>
      this.band.some((other) => other !== one && metres(other.goal || other, cell) < 1.2)
    let goal = to
    for (const dx of [3, -3, 6, -6]) {
      if (task === 'hunt' || task === 'meet' || !taken(goal)) break
      goal = this.open(to.x + dx, to.y) ? { x: to.x + dx, y: to.y } : goal
    }
    const from = { x: one.x, y: one.y }
    let points = null
    if (clear(this.open, from, goal)) points = [from, goal]
    else {
      const start = this.nearest(from)
      points = start && route(this.field, this.free, start, goal)
      if (points) points[0] = from
    }
    if (!points || metres(from, goal) < 0.05) {
      if (points) {
        one.task = task
        this.arrive(one)
        return true
      }
      this.pause(one, 4)
      return false
    }
    const marks = [0]
    for (let i = 1; i < points.length; i++) {
      marks.push(marks[i - 1] + metres(points[i - 1], points[i]))
    }
    one.path = { points, marks, long: marks[marks.length - 1] }
    one.goal = goal
    one.along = 0
    one.task = task
    one.act = 'walk'
    one.speed = PACE
    return true
  }

  /** La celda libre mas cercana (una charla o una pelea pueden dejarlo al borde). */
  nearest(at) {
    const x = Math.round(at.x)
    const y = Math.round(at.y)
    for (let r = 0; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
          if (this.open(x + dx, y + dy)) return { x: x + dx, y: y + dy }
        }
      }
    }
    return null
  }

  /** Un tick de camino. Devuelve true al llegar. */
  advance(one) {
    const hero = this.field.player
    const ahead = metres(one, hero) < YIELD && Math.cos(facing(one, hero) - one.yaw) > 0.3
    one.blocked = ahead ? one.blocked + 1 : Math.max(0, one.blocked - 2)
    if (ahead && one.blocked < YIELD_TICKS) {
      one.act = 'idle'
      one.speed = 0
      return false
    }
    const { points, marks, long } = one.path
    const rush = one.task === 'hunt' && long - one.along < CHARGE_FROM
    one.act = 'walk'
    one.speed = rush ? CHARGE : PACE
    one.along = Math.min(long, one.along + one.speed / TPS)
    let i = 1
    while (i < points.length - 1 && marks[i] < one.along) i++
    const from = points[i - 1]
    const to = points[i]
    const share = (one.along - marks[i - 1]) / Math.max(1e-6, marks[i] - marks[i - 1])
    one.x = from.x + (to.x - from.x) * share
    one.y = from.y + (to.y - from.y) * share
    one.yaw = facing(from, to)
    return one.along >= long
  }

  // --- Pelear ----------------------------------------------------------------------

  ranged(one) {
    const { left } = gearOf(one.who)
    return !!left && left.reach >= RANGED
  }

  /** Si un monstruo esta para el: suelto, sin otro que lo busque ni el heroe al lado. */
  fair(one, foe) {
    if (foe.dead || foe.taken) return false
    if (this.band.some((other) => other !== one && other.prey === foe)) return false
    return metres(foe, this.field.player) > YOURS * 2
  }

  /** Busca un monstruo, primero en su zona, y sale tras el. */
  track(one) {
    const [x0, y0, x1, y1] = one.who.region
    const loose = (zone) => this.field.foes.filter((f) => f.zone === zone && !f.dead && !f.taken)
    let best = null
    let far = SCENT
    for (const foe of this.field.foes) {
      if (!this.fair(one, foe)) continue
      const home = foe.x >= x0 && foe.x <= x1 && foe.y >= y0 && foe.y <= y1
      const d = metres(one, foe) + (home ? 0 : AWAY)
      if (d >= far || loose(foe.zone).length <= SPARE || !this.post(one, foe)) continue
      best = foe
      far = d
    }
    one.huntAt = this.time + seconds(best ? 20 : 8)
    if (!best) return false
    one.prey = best
    one.since = this.time
    if (!this.approach(one)) return false
    if (this.rng() < 0.6) this.speak(one, 'hunt')
    return true
  }

  /** La celda desde la que le pega, del lado del que viene; null si no hay. */
  post(one, foe) {
    const gap = this.ranged(one) ? STAND_FAR : STAND[foe.kind] || STAND_NEAR
    const cols = Math.round(gap / CX)
    const rows = Math.max(1, Math.round(gap / CZ))
    const side = one.x < foe.x ? -1 : 1
    const drop = one.y < foe.y ? -1 : 1
    for (const [dx, dy] of [
      [side * cols, 0],
      [-side * cols, 0],
      [0, drop * rows],
      [0, -drop * rows]
    ]) {
      const cell = { x: foe.x + dx, y: foe.y + dy }
      if (this.open(cell.x, cell.y)) return cell
    }
    return null
  }

  approach(one) {
    const { prey } = one
    const post = this.post(one, prey)
    one.mark = { x: prey.x, y: prey.y }
    return !!post && this.go(one, post, 'hunt')
  }

  /** Sigue a su presa. false si la perdio o si se la deja al heroe. */
  stalk(one) {
    const { prey } = one
    const { combat, player } = this.field
    if (!prey || prey.dead || prey.taken || (combat && combat.foe === prey)) return false
    if (this.time - one.since > seconds(45)) return false
    if (metres(prey, player) < YOURS) {
      this.speak(one, 'yours')
      one.greetAt = this.time + seconds(40)
      return false
    }
    // Se movio: corrige el rumbo.
    if (prey.x !== one.mark.x || prey.y !== one.mark.y) return this.approach(one)
    return true
  }

  engage(one) {
    const foe = one.prey
    const far = this.ranged(one)
    const gap = far ? STAND_FAR : STAND[foe.kind] || STAND_NEAR
    // Llego y el otro ya no estaba ahi.
    if (metres(one, foe) > gap + 1.2) {
      if (!this.approach(one)) this.pause(one, 2)
      return
    }
    const world = new World(foe.kind)
    world.hero.base.hp = one.maxhp
    world.hero.hp = one.hp
    world.potions = 0
    Object.assign(world.held, gearOf(one.who))
    world.foe.x = far ? RANGED : 1
    foe.taken = one.who.id
    one.prey = null
    one.task = 'fight'
    one.act = 'fight'
    one.yaw = facing(one, foe)
    one.fight = { foe, world, far, seen: 0, swings: 0, hurts: 0 }
  }

  /** Un tick del campo son dos de World: el campo corre a 15 por segundo. */
  fightOn(one, events) {
    const { fight } = one
    const { foe, world } = fight
    const worst = world.foe.derive([]).atk
    const low = Math.max(one.maxhp * FLEE_AT, worst)
    for (let i = 0; i < 2 && !world.over && world.hero.hp > low; i++) world.step()
    for (const line of world.log) {
      if (line.n <= fight.seen || line.type !== 'hit') continue
      if (line.by === 'hero') fight.swings++
      else fight.hurts++
    }
    fight.seen = world.logged
    one.hp = Math.max(1, Math.ceil(world.hero.hp))
    if (world.over === 'ganaste') {
      const zone = CONTENT.zones[foe.zone]
      foe.dead = true
      foe.taken = null
      foe.respawnAt = this.time + Math.round(zone.respawn / 2)
      one.kills++
      one.ended = this.count(fight)
      one.shown = this.time + LAST_BLOW
      one.fight = null
      this.pause(one, 3 + this.rng() * 3)
      one.huntAt = this.time + seconds(8 + this.rng() * 14)
      this.speak(one, 'win')
      events.push({ type: 'npc-kill', id: foe.id, kind: foe.kind, by: one.who.id })
    } else if (world.over || world.hero.hp <= low) {
      foe.taken = null
      one.fight = null
      one.huntAt = this.time + seconds(20)
      this.speak(one, 'hurt')
      this.retire(one)
    }
  }

  // --- Hablar ----------------------------------------------------------------------

  /** Un globo suelto, si no esta diciendo otra cosa. */
  speak(one, what) {
    if (one.say || (one.chat && one.chat.on)) return
    const i = Math.floor(this.rng() * SAYS[what].length)
    const [en, es] = SAYS[what][i]
    this.utter(one, `${what}:${i}`, en, es)
  }

  utter(one, key, en, es) {
    const until = this.time + seconds(reading([0, en, es]))
    one.say = { key: `${one.who.id}:${key}:${this.time}`, en, es, until }
  }

  /** Lo que le dicen al heroe que pasa cerca o que acaba de ganar. */
  notice() {
    const hero = this.field.player
    const won = hero.kills > this.kills
    this.kills = hero.kills
    for (const one of this.band) {
      if (one.fight || one.chat || one.say || one.task === 'hunt' || this.hears(one)) continue
      const d = metres(one, hero)
      if (won && d < CHEER) {
        this.speak(one, 'cheer')
        one.greetAt = this.time + seconds(30)
      } else if (d < EARSHOT && this.time >= one.greetAt) {
        this.speak(one, hero.hp < hero.maxhp * 0.35 ? 'bleeding' : 'hello')
        one.greetAt = this.time + seconds(70 + this.rng() * 40)
      } else continue
      // Lo mira mientras se lo dice; si iba caminando, sigue.
      if (one.path) continue
      one.looks = one.say.until
      one.wait = Math.max(one.wait, one.looks)
      if (d > 0.1) one.yaw = facing(one, hero)
    }
  }

  other(one) {
    return one.chat.pair[0] === one ? one.chat.pair[1] : one.chat.pair[0]
  }

  /** Va a charlar con el que tenga libre mas cerca, que lo espera. */
  visit(one) {
    one.chatAt = this.time + seconds(12)
    const idle = (other) =>
      other.host || (!other.path && !other.fight && other.task !== 'hunt' && !this.hears(other))
    let best = null
    let far = VISIT
    for (const other of [...this.band, ...this.hosts]) {
      if (other === one || other.chat || !idle(other) || this.time < other.chatAt) continue
      // Con el de la ultima vez, solo si no hay otro.
      const d = metres(one, other) + (one.last === other.who.id ? VISIT / 2 : 0)
      if (d >= far || !this.beside(one, other)) continue
      best = other
      far = d
    }
    if (!best) return false
    const chat = { pair: [one, best], on: false, lines: null, i: -1, until: 0 }
    const spot = this.beside(one, best)
    if (!this.go(one, spot, 'meet')) return false
    one.chat = chat
    best.chat = chat
    if (!best.host) best.wait = this.time + seconds(metres(one, best) / PACE + 8)
    // Ya estaba al lado.
    if (!one.path) this.startChat(one)
    return true
  }

  beside(one, other) {
    const side = one.x < other.x ? -1 : 1
    for (const dx of [side * APART, -side * APART]) {
      const cell = { x: Math.round(other.x) + dx, y: Math.round(other.y) }
      if (this.open(cell.x, cell.y)) return cell
    }
    return null
  }

  startChat(one) {
    const { chat } = one
    if (!chat || chat.on) return
    const other = this.other(one)
    if (other.fight || other.path || metres(one, other) > 4) return this.endChat(one)
    const fits = CHATS.map((talk, i) => ({ ...talk, i })).filter((talk) =>
      other.host ? talk.host === other.who.id : !talk.host
    )
    const fresh = fits.filter((talk) => !this.told.includes(talk.i))
    if (!fits.length) return this.endChat(one)
    const talk = this.pick(fresh.length ? fresh : fits)
    this.told = [...this.told, talk.i].slice(-8)
    chat.on = true
    chat.lines = talk.lines
    chat.until = this.time + seconds(0.8)
    one.yaw = facing(one, other)
    if (!other.host) other.yaw = facing(other, one)
    one.say = null
    other.say = null
  }

  chatOn(chat) {
    if (this.time < chat.until) return
    chat.i++
    if (chat.i >= chat.lines.length) return this.endChat(chat.pair[0])
    const line = chat.lines[chat.i]
    const who = chat.pair[line[0]]
    chat.pair[1 - line[0]].say = null
    this.utter(who, 'chat', line[1], line[2])
    chat.until = who.say.until
  }

  /** Se termino o lo cortaron: cada uno vuelve a lo suyo. */
  endChat(one) {
    const { chat } = one
    if (!chat) return
    for (const who of chat.pair) {
      const other = who === chat.pair[0] ? chat.pair[1] : chat.pair[0]
      who.chat = null
      if (chat.on) who.say = null
      who.chatAt = this.time + seconds(who.host ? 25 : 45 + this.rng() * 40)
      if (who.host) continue
      who.last = other.who.id
      // El que esperaba y el que venia se quedan un momento donde estan.
      if (who.task === 'meet' || !who.path) {
        const resting = who.task === 'camp' ? 'camp' : 'look'
        this.pause(who, 2 + this.rng() * 5, resting)
      }
    }
  }
}

module.exports = { Patrullas, TPS, gearOf, groundOf, lifeOf }
