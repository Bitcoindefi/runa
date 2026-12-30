'use strict'

/**
 * Sinulu, el hombre de piedra: el encuentro del capitulo del sur.
 *
 * Es determinista y no sabe de red, guardados ni pantallas, como el Coloso
 * (lib/world-boss-event.js): recibe un tick, la E y la F, y devuelve eventos.
 *
 * No tiene barra de vida a proposito. En el relato nadie lo vence a golpes: es de
 * piedra y solo le entran las plantas de los pies. Cada etapa es un paso del
 * relato (relato.js TALE) y las que lo vencen son las mujeres y el picaflor. El
 * heroe ayuda: lo atrae, alcanza cosas, distrae y junta pedazos.
 *
 *   espina    atraerlo hasta las espinas
 *   alesna    con el dormido, alcanzar la horqueta y la alesna larga
 *   picaflor  avisarle al picaflor, que le flecha la otra planta
 *   ojos      esquivarle dos pisotones para que el picaflor le flechee los ojos
 *   fuego     llevar fuego del fogon a la choza
 *   pedazos   echar al fuego los ocho pedazos antes de que se levanten
 *   corazon   aguantar los latidos hasta que revienta
 *   fin       quedan las piedras de boleadora
 */

const { PLACES, isWalkable, giantCanStand, isThorn } = require('./costa.js')

const STAGES = Object.freeze([
  'espina',
  'alesna',
  'picaflor',
  'ojos',
  'fuego',
  'pedazos',
  'corazon',
  'fin'
])

/** Una fila de la terminal mide el doble que una columna. */
const Y_SCALE = 2

/** Los tiempos, en ticks del juego (15 por segundo), y las distancias en columnas. */
const RULES = Object.freeze({
  sight: 46,
  stepEvery: 4,
  limpEvery: 5,
  stompRange: 7,
  stompRadius: 9,
  stompWindup: 18,
  stompGap: 26,
  /** Los golpes son una parte de la vida total: pesan igual en cualquier nivel. */
  stompDamage: 0.4,
  /** Dormido, respira tranquilo, se remueve (el aviso) y patea. */
  sleep: 90,
  stir: 14,
  kickRadius: 9,
  kickDamage: 0.3,
  reach: 7,
  pieces: 8,
  /** Lo que tarda un pedazo en levantarse, y lo que se suma a cada uno. */
  wake: 420,
  wakeStep: 60,
  walkerEvery: 6,
  walkerDamage: 0.2,
  helperEvery: 6,
  fireRadius: 11,
  beats: 4,
  beatEvery: 30,
  beatWarn: 14,
  sparkDamage: 0.2,
  grace: 10,
  burn: 45
})

/** Donde espera cada mujer: en el fogon y, desde la alesna, al costado de la choza. */
const WOMEN = Object.freeze([
  { id: 'sur-mujer-1', camp: { x: 38, y: 24 }, hut: { x: 100, y: 20 } },
  { id: 'sur-mujer-2', camp: { x: 47, y: 25 }, hut: { x: 95, y: 21 } },
  { id: 'sur-mujer-3', camp: { x: 40, y: 29 }, hut: { x: 100, y: 29 } }
])

const NEAR = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1]
]

function vdist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, (ay - by) * Y_SCALE)
}

function clampStage(value) {
  return STAGES.includes(value) ? value : 'espina'
}

/** Donde caen los pedazos: siempre los mismos, en suelo firme y lejos entre si. */
function pieceSpots() {
  const spots = []
  for (let i = 0; i < RULES.pieces; i++) {
    // Un abanico hacia el oeste y el sur: al norte y al este esta el bosque.
    const angle = Math.PI * (0.62 + (i / (RULES.pieces - 1)) * 0.86)
    const far = 19 + ((i * 7) % 4) * 6
    let x = Math.round(PLACES.hut.x + Math.cos(angle) * far)
    let y = Math.round(PLACES.hut.y + (Math.sin(angle) * far) / Y_SCALE)
    y = Math.min(33, Math.max(13, y))
    while (!isWalkable(x, y) || spots.some((spot) => vdist(spot.x, spot.y, x, y) < 5)) x--
    spots.push({ x, y })
  }
  return spots
}

class Sinulu {
  /** @param {{stage?: string}} [state] la etapa guardada: se retoma desde su principio */
  constructor(state = {}) {
    this.enter(clampStage(state && state.stage), 0, true)
  }

  // --- Etapas -----------------------------------------------------------------

  /** Arranca una etapa desde el principio. Es tambien el punto de control. */
  enter(stage, time = 0, fresh = false) {
    this.stage = stage
    this.since = time
    this.carrying = null
    this.action = null
    this.nextStomp = time + RULES.stompGap
    this.hurtAt = this.hurtAt === undefined || fresh ? -Infinity : this.hurtAt
    this.sparks = []
    this.walkTo = null
    this.bird = this.bird && !fresh ? this.bird : null
    const lying = { x: PLACES.feet.x, y: PLACES.feet.y }
    if (stage === 'espina' && fresh) Object.assign(this, PLACES.grove)
    if (stage === 'espina') {
      this.noticed = false
      this.pose = 'pie'
    }
    if (stage === 'alesna') {
      this.placed = []
      if (fresh) this.lieDown(lying, time)
      else this.walkTo = lying
    }
    if (stage === 'picaflor') {
      if (fresh) this.lieDown(lying, time)
      this.shotAt = null
    }
    if (stage === 'ojos') {
      this.eyes = 0
      this.x = lying.x - 4
      this.y = lying.y
      this.pose = 'pie'
      this.nextStomp = time + RULES.stompGap * 2
    }
    if (stage === 'fuego') {
      if (fresh) this.lieDown(lying, time)
      else this.walkTo = lying
      this.burning = null
    }
    if (stage === 'pedazos') {
      this.pose = 'nada'
      this.pieces = pieceSpots().map((spot, i) => ({
        id: i,
        ...spot,
        state: 'suelo',
        wakeAt: time + RULES.wake + i * RULES.wakeStep
      }))
    }
    if (stage === 'corazon') {
      this.pose = 'nada'
      this.beat = 0
      this.nextBeat = time + RULES.beatEvery
    }
    if (stage === 'fin') this.pose = 'nada'
    const beside = STAGES.indexOf(stage) >= STAGES.indexOf('alesna')
    if (!this.women || fresh) {
      this.women = WOMEN.map((one) => ({ id: one.id, ...one[beside ? 'hut' : 'camp'], load: null }))
    }
    for (const woman of this.women) {
      woman.load = null
      const home = WOMEN.find((one) => one.id === woman.id)
      woman.goal = stage === 'fin' ? home.camp : beside ? home.hut : home.camp
    }
  }

  lieDown(at, time) {
    this.x = at.x
    this.y = at.y
    this.walkTo = null
    this.pose = 'acostado'
    this.sleepFrom = time
  }

  get done() {
    return this.stage === 'fin'
  }

  /** De pie, camina o pega. Acostado o deshecho, no ocupa el paso. */
  get standing() {
    return this.pose !== 'acostado' && this.pose !== 'nada'
  }

  occupies(x, y) {
    if (this.pose === 'nada') return false
    if (this.pose === 'acostado') return Math.abs(x - this.x) <= 1 && y === this.y
    return Math.abs(x - this.x) <= 3 && y <= this.y && y >= this.y - 2
  }

  /** Dormido: 'duerme', 'remueve' (el aviso) o 'patea' (un solo tick). */
  sleepPhase(time) {
    if (this.pose !== 'acostado') return null
    const cycle = RULES.sleep + RULES.stir
    const at = (time - this.sleepFrom) % cycle
    if (at < RULES.sleep) return 'duerme'
    return at === cycle - 1 ? 'patea' : 'remueve'
  }

  // --- El reloj ---------------------------------------------------------------

  tick(player, time) {
    const events = []
    if (this.done) {
      this.moveWomen(time, events)
      return events
    }
    if (this.walkTo) this.limp(time, events)
    else if (this.stage === 'espina') this.hunt(player, time, events, RULES.stepEvery)
    else if (this.stage === 'ojos') this.hunt(player, time, events, RULES.limpEvery)
    else if (this.pose === 'acostado') this.toss(player, time, events)

    if (this.stage === 'picaflor' && this.shotAt !== null && time >= this.shotAt) {
      events.push({
        type: 'sur-news',
        text: 'el picaflor le flecha la planta sana: Sinulu salta y la alesna se le clava mas hondo'
      })
      this.enter('ojos', time)
      events.push(
        this.stageEvent('se levanta! esquiva el pisoton y el picaflor le tira a los ojos')
      )
    }
    if (this.stage === 'fuego' && this.burning !== null && time >= this.burning) {
      this.enter('pedazos', time)
      events.push({ type: 'sur-burst', text: 'la choza arde y el hombre de piedra revienta' })
      events.push(
        this.stageEvent('cada pedazo puede ser otro hombre de piedra: echalos al fuego de la choza')
      )
    }
    if (this.stage === 'pedazos') this.tickPieces(player, time, events)
    if (this.stage === 'corazon') this.tickHeart(time, events)
    this.moveSparks(player, time, events)
    this.moveWomen(time, events)
    if (this.bird) this.moveBird(time)
    return events
  }

  stageEvent(text) {
    return { type: 'sur-stage', stage: this.stage, text }
  }

  /** `part` es la parte de la vida total que saca el golpe. */
  hurt(player, part, time, events, text) {
    if (time - this.hurtAt < RULES.grace) return false
    this.hurtAt = time
    const damage = Math.max(1, Math.round((Number(player.maxhp) || 20) * part))
    player.hp = Math.max(0, player.hp - damage)
    events.push({ type: 'sur-hit', damage, hp: player.hp, text: `${text}: -${damage} hp` })
    if (player.hp === 0) events.push({ type: 'sur-down', text: 'caes. las mujeres te levantan' })
    return true
  }

  // --- De pie: caminar y pisar --------------------------------------------------

  hunt(player, time, events, every) {
    const far = vdist(player.x, player.y, this.x, this.y)
    if (this.action) {
      const left = this.action.at - time
      this.pose = left > 0 ? 'alza' : 'pisa'
      if (left > 0) return
      this.action = null
      this.nextStomp = time + RULES.stompGap
      const hit =
        far <= RULES.stompRadius &&
        this.hurt(player, RULES.stompDamage, time, events, 'el pisoton de piedra te alcanza')
      if (this.stage === 'ojos') this.aim(player, far, hit, time, events)
      return
    }
    if (far > RULES.sight) {
      this.pose = 'pie'
      return
    }
    if (!this.noticed && this.stage === 'espina') {
      this.noticed = true
      events.push({
        type: 'sur-news',
        text: 'Sinulu te vio. los golpes no le hacen nada: es de piedra'
      })
    }
    if (far <= RULES.stompRange && time >= this.nextStomp) {
      this.action = { kind: 'pisoton', at: time + RULES.stompWindup }
      this.pose = 'alza'
      events.push({ type: 'sur-windup', text: 'Sinulu levanta el pie: salite del circulo' })
      return
    }
    this.pose = this.stage === 'ojos' ? 'cojo' : 'pie'
    if (far > 4) this.stepTo(player, time, every)
    if (this.stage === 'espina' && isThorn(this.x, this.y)) {
      events.push({ type: 'sur-news', text: 'pisa una espina! se va rengueando a su choza' })
      this.enter('alesna', time)
      events.push(this.stageEvent('las mujeres van a la choza. seguilo y espera a que se duerma'))
    }
  }

  stepTo(goal, time, every) {
    if (time % every) return
    const dx = Math.sign(goal.x - this.x)
    // Una fila vale dos columnas: sube o baja cada dos pasos.
    const dy = (time / every) % 2 ? 0 : Math.sign(goal.y - this.y)
    if (giantCanStand(this.x + dx, this.y + dy)) {
      this.x += dx
      this.y += dy
    } else if (giantCanStand(this.x + dx, this.y)) this.x += dx
    else if (giantCanStand(this.x, this.y + dy)) this.y += dy
  }

  /** El picaflor tira solo si el heroe estuvo cerca y se salio a tiempo. */
  aim(player, far, hit, time, events) {
    if (hit) {
      events.push({ type: 'sur-news', text: 'el picaflor no encontro el tiro: esquiva el pisoton' })
      return
    }
    if (far > RULES.stompRadius * 3) return
    this.eyes++
    this.bird = { x: this.x, y: this.y - 5, at: time }
    if (this.eyes < 2) {
      events.push({ type: 'sur-news', text: 'el picaflor le flecha un ojo. falta el otro' })
      return
    }
    events.push({ type: 'sur-news', text: 'el picaflor le flecha el otro ojo: Sinulu queda ciego' })
    this.enter('fuego', time)
    events.push(this.stageEvent('vuelve a tientas a su choza. busca fuego en el fogon'))
  }

  limp(time, events) {
    this.pose = 'cojo'
    if (this.x === this.walkTo.x && this.y === this.walkTo.y) {
      this.lieDown(this.walkTo, time)
      events.push({
        type: 'sur-news',
        text:
          this.stage === 'alesna'
            ? 'se acuesta con los pies hacia la puerta. las mujeres le agrandan la herida con alesnas'
            : 'se acuesta adentro, ciego y herido'
      })
      return
    }
    if (time % 3) return
    this.x += Math.sign(this.walkTo.x - this.x)
    this.y += Math.sign(this.walkTo.y - this.y)
  }

  // --- Acostado -----------------------------------------------------------------

  toss(player, time, events) {
    const phase = this.sleepPhase(time)
    const near = vdist(player.x, player.y, this.x, this.y) <= RULES.kickRadius
    if (
      phase === 'remueve' &&
      (time - this.sleepFrom) % (RULES.sleep + RULES.stir) === RULES.sleep
    ) {
      if (near) events.push({ type: 'sur-windup', text: 'se remueve: alejate de los pies' })
    }
    if (phase === 'patea' && near) {
      const hit = this.hurt(player, RULES.kickDamage, time, events, 'una patada de piedra')
      if (hit) {
        // Lo empuja hacia afuera, hasta donde haya lugar.
        for (let i = 0; i < 6 && isWalkable(player.x - 1, player.y); i++) player.x--
      }
    }
  }

  // --- Los pedazos ----------------------------------------------------------------

  nearFire(x, y) {
    return vdist(x, y, PLACES.hut.x, PLACES.hut.y) <= RULES.fireRadius
  }

  /** Suelta en la choza el pedazo que lleva alguien. */
  burn(piece, events, who) {
    piece.state = 'fuego'
    const left = this.pieces.filter((one) => one.state !== 'fuego').length
    events.push({
      type: 'sur-piece',
      left,
      text: `${who} un pedazo al fuego. ${left === 0 ? 'no queda ninguno' : `quedan ${left}`}`
    })
  }

  tickPieces(player, time, events) {
    if (this.carrying === 'pedazo' && this.nearFire(player.x, player.y)) {
      const piece = this.pieces.find((one) => one.state === 'heroe')
      this.carrying = null
      if (piece) this.burn(piece, events, 'echas')
    }
    for (const piece of this.pieces) {
      if (piece.state === 'suelo') {
        if (
          !this.carrying &&
          Math.max(Math.abs(piece.x - player.x), Math.abs(piece.y - player.y)) <= 1
        ) {
          piece.state = 'heroe'
          this.carrying = 'pedazo'
          events.push({
            type: 'sur-news',
            text: 'levantas un pedazo: llevalo al fuego de la choza'
          })
        } else if (time >= piece.wakeAt) {
          piece.state = 'de pie'
          events.push({ type: 'sur-news', text: 'un pedazo se levanta: es otro hombre de piedra!' })
        }
        continue
      }
      if (piece.state !== 'de pie') continue
      if (time % RULES.walkerEvery === 0) {
        const dx = Math.sign(player.x - piece.x)
        const dy = (time / RULES.walkerEvery) % 2 ? 0 : Math.sign(player.y - piece.y)
        const away = Math.max(Math.abs(player.x - piece.x), Math.abs(player.y - piece.y)) > 1
        if (away && isWalkable(piece.x + dx, piece.y + dy)) {
          piece.x += dx
          piece.y += dy
        }
      }
      if (Math.max(Math.abs(player.x - piece.x), Math.abs(player.y - piece.y)) <= 1) {
        this.hurt(player, RULES.walkerDamage, time, events, 'el hombre de piedra chico te golpea')
      }
    }
    if (this.pieces.every((one) => one.state === 'fuego')) {
      this.enter('corazon', time)
      events.push(this.stageEvent('falta el corazon: late entre las brasas y tira chispas'))
    }
  }

  // --- El corazon -------------------------------------------------------------------

  tickHeart(time, events) {
    if (time < this.nextBeat) return
    this.beat++
    if (this.beat > RULES.beats) {
      this.enter('fin', time)
      this.bird = null
      events.push({
        type: 'sur-win',
        text: 'el corazon revienta: el viejo Sinulu esta muerto del todo'
      })
      return
    }
    this.nextBeat = time + RULES.beatEvery
    const turn = this.beat % 2 ? 0 : Math.PI / 8
    for (let i = 0; i < 8; i++) {
      const angle = turn + (i * Math.PI) / 4
      this.sparks.push({
        x: PLACES.hut.x + Math.cos(angle) * 9,
        y: PLACES.hut.y + (Math.sin(angle) * 9) / Y_SCALE,
        dx: Math.cos(angle),
        dy: Math.sin(angle) / Y_SCALE,
        until: time + 34
      })
    }
    events.push({
      type: 'sur-beat',
      beat: this.beat,
      text: `late el corazon (${this.beat}/${RULES.beats})`
    })
  }

  moveSparks(player, time, events) {
    for (const spark of this.sparks) {
      spark.x += spark.dx
      spark.y += spark.dy
      if (vdist(spark.x, spark.y, player.x, player.y) > 1.5) continue
      spark.until = 0
      this.hurt(player, RULES.sparkDamage, time, events, 'una chispa te quema')
    }
    this.sparks = this.sparks.filter((spark) => time < spark.until)
  }

  // --- Las mujeres y el picaflor -------------------------------------------------------

  moveWomen(time, events) {
    if (time % RULES.helperEvery) return
    for (const woman of this.women) {
      let goal = woman.goal
      if (this.stage === 'pedazos') {
        if (woman.load !== null) {
          goal = PLACES.hut
          if (this.nearFire(woman.x, woman.y)) {
            this.burn(this.pieces[woman.load], events, 'una mujer echa')
            woman.load = null
            continue
          }
        } else {
          const free = this.pieces
            .filter((one) => one.state === 'suelo')
            .sort((a, b) => vdist(a.x, a.y, woman.x, woman.y) - vdist(b.x, b.y, woman.x, woman.y))
          const taken = new Set(this.women.filter((one) => one !== woman).map((one) => one.wants))
          const pick = free.find((one) => !taken.has(one.id))
          woman.wants = pick ? pick.id : null
          if (pick) {
            goal = pick
            if (Math.max(Math.abs(pick.x - woman.x), Math.abs(pick.y - woman.y)) <= 1) {
              pick.state = 'mujer'
              woman.load = pick.id
              woman.wants = null
              continue
            }
          }
        }
      }
      this.stepWoman(woman, goal)
    }
  }

  /** Un paso hacia la meta, rodeando lo que no se pisa. */
  stepWoman(woman, goal) {
    if (!goal || (woman.x === goal.x && woman.y === goal.y)) return
    let best = null
    for (const [dx, dy] of NEAR) {
      const x = woman.x + dx
      const y = woman.y + dy
      if (!isWalkable(x, y) || (woman.last && woman.last.x === x && woman.last.y === y)) continue
      const far = vdist(x, y, goal.x, goal.y)
      if (!best || far < best.far) best = { x, y, far }
    }
    if (!best) return
    woman.last = { x: woman.x, y: woman.y }
    woman.x = best.x
    woman.y = best.y
  }

  moveBird(time) {
    const angle = time / 5
    const center = this.pose === 'nada' ? PLACES.hut : this
    this.bird.x = center.x + Math.cos(angle) * 8
    this.bird.y = center.y - 5 + Math.sin(angle * 1.7) * 1.5
  }

  // --- La E y la F --------------------------------------------------------------------

  womanNear(x, y, range = 4) {
    return this.women.find((one) => vdist(one.x, one.y, x, y) <= range) || null
  }

  /** La E: lo que se puede hacer donde esta parado el heroe, o null. */
  act(player, time) {
    const { x, y } = player
    const feet = vdist(x, y, this.x, this.y) <= RULES.reach
    const fire = vdist(x, y, PLACES.fire.x, PLACES.fire.y) <= 5
    const woman = this.womanNear(x, y)
    const say = (text) => [{ type: 'sur-news', text }]

    if (this.stage === 'alesna' && !this.walkTo) {
      const next = this.placed.length === 0 ? 'horqueta' : 'alesna'
      if (fire && this.carrying !== next) {
        this.carrying = next
        return say(
          next === 'horqueta'
            ? 'llevas la horqueta: un palo con la punta en dos'
            : 'llevas la alesna larga'
        )
      }
      if (feet && this.carrying === next) {
        if (this.sleepPhase(time) !== 'duerme') return say('se remueve: espera a que duerma')
        this.carrying = null
        this.placed.push(next)
        if (next === 'horqueta') {
          return say(
            'las mujeres le calzan el pie en la horqueta. falta la alesna larga, en el fogon'
          )
        }
        this.enter('picaflor', time)
        this.pose = 'acostado'
        return [
          { type: 'sur-news', text: 'las mujeres le clavan la alesna larga en la herida' },
          this.stageEvent('hay que llamar al picaflor: pulsa e junto a una mujer o a los pies')
        ]
      }
      if (feet || woman) {
        return say(
          `hace falta la ${next === 'horqueta' ? 'horqueta' : 'alesna larga'}: esta en el fogon`
        )
      }
    }
    if (this.stage === 'picaflor' && this.shotAt === null && (feet || woman)) {
      this.shotAt = time + 24
      this.bird = { x: this.x, y: this.y - 6, at: time }
      return say('llega el picaflor. alejate de los pies!')
    }
    if (this.stage === 'fuego' && !this.walkTo && this.burning === null) {
      if (fire && this.carrying !== 'fuego') {
        this.carrying = 'fuego'
        return say('llevas un palo encendido: vamos a la choza')
      }
      const hut = vdist(x, y, PLACES.hut.x, PLACES.hut.y) <= 13
      if ((hut || feet) && this.carrying === 'fuego') {
        this.carrying = null
        this.burning = time + RULES.burn
        return say('las mujeres y vos prenden fuego a la choza. alejate!')
      }
      if (hut || feet || woman) return say('hace falta fuego: esta en el fogon de las mujeres')
    }
    if (woman) return say('una mujer: ' + this.womanLine())
    return null
  }

  /** Lo que dicen las mujeres. Palabras del juego, no de la fuente. */
  womanLine() {
    switch (this.stage) {
      case 'espina':
        return 'pegarle no sirve. ponete del otro lado de las espinas y deja que venga'
      case 'alesna':
        return 'cuando duerma, la horqueta primero y despues la alesna larga'
      case 'picaflor':
        return 'ahora le toca al picaflor'
      case 'ojos':
        return 'no te quedes debajo del pie. el picaflor necesita un momento'
      case 'fuego':
        return 'la choza. hay que quemarla con el adentro'
      case 'pedazos':
        return 'los pedazos al fuego, todos'
      case 'corazon':
        return 'no te acerques: todavia late'
      default:
        return 'mira las piedras redondas de la orilla. son de el'
    }
  }

  /** La F: contra Sinulu rebota. A un hombre de piedra chico lo vuelve pedazo. */
  strike(player, reach, time) {
    if (this.stage === 'pedazos') {
      const range = Math.max(2, Number(reach) || 1)
      const foe = this.pieces.find(
        (one) => one.state === 'de pie' && vdist(one.x, one.y, player.x, player.y) <= range + 1
      )
      if (!foe) return [{ type: 'sur-hint', text: 'no hay ningun hombre de piedra a tu alcance' }]
      foe.state = 'suelo'
      foe.wakeAt = time + RULES.wake / 2
      return [{ type: 'sur-news', text: 'se quiebra y vuelve a ser un pedazo: al fuego, rapido' }]
    }
    if (this.standing && vdist(player.x, player.y, this.x, this.y) <= 9) {
      return [{ type: 'sur-hint', text: 'la piedra no siente el golpe' }]
    }
    if (this.pose === 'acostado') {
      return [{ type: 'sur-hint', text: 'golpearlo solo lo despertaria' }]
    }
    return [{ type: 'sur-hint', text: 'aca no se gana a golpes: pulsa e y escucha a las mujeres' }]
  }

  // --- Lo que se ve --------------------------------------------------------------------

  /** Las celdas marcadas en el suelo: el circulo del pisoton, la patada y las chispas. */
  marks(time) {
    const cells = []
    const ring = (cx, cy, radius, glyph, color) => {
      const steps = Math.ceil(radius * 4)
      const seen = new Set()
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2
        const x = Math.round(cx + Math.cos(angle) * radius)
        const y = Math.round(cy + (Math.sin(angle) * radius) / Y_SCALE)
        if (seen.has(x + ',' + y)) continue
        seen.add(x + ',' + y)
        cells.push({ x, y, glyph, color })
      }
    }
    if (this.action) ring(this.x, this.y, RULES.stompRadius, '!', 'red')
    const phase = this.sleepPhase(time)
    if (phase === 'remueve' || phase === 'patea') ring(this.x, this.y, RULES.kickRadius, '!', 'red')
    if (this.stage === 'corazon' && this.nextBeat - time <= RULES.beatWarn) {
      ring(PLACES.hut.x, PLACES.hut.y, 9, '!', 'red')
    }
    for (const spark of this.sparks) {
      cells.push({ x: Math.round(spark.x), y: Math.round(spark.y), glyph: '*', color: 'yellow' })
    }
    if (this.stage === 'pedazos') {
      for (const piece of this.pieces) {
        if (piece.state !== 'suelo') continue
        const soon = piece.wakeAt - time < 100 && time % 8 < 4
        cells.push({ x: piece.x, y: piece.y, glyph: 'O', color: soon ? 'red' : 'yellow' })
      }
    }
    if (this.stage === 'fin') {
      for (const spot of pieceSpots()) cells.push({ ...spot, glyph: 'o', color: 'cyan' })
    }
    return cells
  }

  snapshot(time) {
    return {
      stage: this.stage,
      step: STAGES.indexOf(this.stage) + 1,
      steps: STAGES.length - 1,
      x: this.x,
      y: this.y,
      pose: this.pose,
      sleep: this.sleepPhase(time),
      action: this.action ? { ...this.action } : null,
      carrying: this.carrying,
      placed: this.stage === 'alesna' ? [...this.placed] : [],
      eyes: this.stage === 'ojos' ? this.eyes : 0,
      left:
        this.stage === 'pedazos' ? this.pieces.filter((one) => one.state !== 'fuego').length : 0,
      pieces: this.stage === 'pedazos' ? this.pieces.map((one) => ({ ...one })) : [],
      burning:
        (this.stage === 'fuego' && this.burning !== null) ||
        this.stage === 'pedazos' ||
        this.stage === 'corazon',
      women: this.women.map((one) => ({ id: one.id, x: one.x, y: one.y, load: one.load !== null })),
      bird: this.bird ? { x: this.bird.x, y: this.bird.y } : null,
      marks: this.marks(time)
    }
  }

  toJSON() {
    return { stage: this.stage }
  }
}

module.exports = { Sinulu, STAGES, RULES, WOMEN, pieceSpots, clampStage, vdist }
