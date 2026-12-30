'use strict'

/**
 * El valle: una caravana vuelve a su tierra (relato.js). Nadie pega ni recibe un
 * golpe en todo el camino.
 *
 *   aviso    de noche, golpear tres puertas sin que te vean los faroles
 *   cuesta   subir el cerro y cubrirse del viento atras de las pircas
 *   agua     destapar la acequia, de arriba para abajo
 *   siembra  llevar el maiz a los cuatro andenes
 *   fin      el valle verde otra vez
 */

const { MAPS, CHANNEL, vdist, tileAt, isWalkable } = require('./mapas.js')
const { Encuentro, near } = require('./encuentro.js')

const STAGES = Object.freeze(['aviso', 'cuesta', 'agua', 'siembra', 'fin'])
const { places } = MAPS.valle

const RULES = Object.freeze({
  door: 5,
  reach: 6,
  /** El farol alumbra adelante del que lo lleva. */
  light: 9,
  ahead: 6,
  patrolEvery: 3,
  /** El viento: calma, aviso y soplido. */
  calm: 105,
  warn: 34,
  blow: 26,
  cover: 9,
  grow: 90
})

/** Dos guardias: una por la calle y otra cruzando el pueblo. */
const PATROLS = Object.freeze([
  { id: 'guardia-1', from: { x: 146, y: 20 }, to: { x: 116, y: 20 } },
  { id: 'guardia-2', from: { x: 132, y: 33 }, to: { x: 132, y: 10 } }
])

/** Las familias que se suman, con las palabras que les puso el juego. */
const FAMILIES = Object.freeze([
  { door: 0, who: ['Juana', 'Pascual'], line: 'Juana: la llama ya esta cargada. vamos' },
  { door: 1, who: ['Lorenza', 'Ines'], line: 'Lorenza: mi abuela me enseno el camino' },
  { door: 2, who: ['Mateo', 'Tomas'], line: 'Mateo: pense que nunca ibas a golpear' }
])

/** Donde se pone a trabajar cada uno al llegar. */
const WORK = Object.freeze([
  { x: 44, y: 12 },
  { x: 36, y: 16 },
  { x: 28, y: 19 },
  { x: 27, y: 22 },
  { x: 38, y: 26 },
  { x: 14, y: 21 }
])

class Valle extends Encuentro {
  constructor(state) {
    super('valle', STAGES, state)
  }

  get fallen() {
    return ''
  }

  enter(stage, time = 0, fresh = false) {
    super.enter(stage, time)
    this.clock = time
    const at = STAGES.indexOf(stage)
    if (!this.patrols || fresh) {
      this.patrols = PATROLS.map((one) => ({ id: one.id, ...one.from, back: false, dx: -1, dy: 0 }))
      this.trail = []
      this.people = []
      this.called = []
      this.opened = 0
      this.sown = []
      this.west = Infinity
      this.seenAt = -Infinity
    }
    if (fresh && at > 0) {
      // Retomada: los que ya se habian sumado estan con el heroe.
      this.called = [0, 1, 2]
      FAMILIES.forEach((one) => this.join(one, this.camp))
      if (at > 2) this.opened = places.blocks.length
      if (at > 3) this.sown = [0, 1, 2, 3]
    }
    if (stage === 'cuesta') this.gustFrom = time
    if (stage === 'agua' || at > 2) this.disperse()
  }

  get camp() {
    if (this.stage === 'aviso') return places.arrival
    if (this.stage === 'cuesta') return { x: places.village - 3, y: 21 }
    return { x: places.pass - 4, y: 21 }
  }

  join({ who }, at) {
    for (const name of who) this.people.push({ name, x: at.x, y: at.y, goal: null })
  }

  disperse() {
    this.people.forEach((one, i) => (one.goal = WORK[i]))
  }

  get gust() {
    if (this.stage !== 'cuesta') return { phase: 'calma', charge: 0 }
    const { calm, warn, blow } = RULES
    const at = (this.clock - this.gustFrom) % (calm + warn + blow)
    if (at < calm) return { phase: 'calma', charge: 0 }
    if (at < calm + warn) return { phase: 'aviso', charge: (at - calm) / warn }
    return { phase: 'sopla', charge: 1 }
  }

  sheltered(player) {
    return places.pircas.some((one) => near(player, one, RULES.cover))
  }

  tick(player, time) {
    const events = []
    const before = this.stage === 'cuesta' ? this.gust.phase : 'calma'
    this.clock = time
    this.movePatrols(time)
    if (this.stage === 'aviso' || this.stage === 'cuesta') this.watch(player, time, events)
    if (this.stage === 'cuesta') this.climb(player, time, events, before)
    this.movePeople(player, time)
    return events
  }

  // --- El pueblo del llano ----------------------------------------------------------

  movePatrols(time) {
    if (time % RULES.patrolEvery) return
    this.patrols.forEach((one, i) => {
      const goal = one.back ? PATROLS[i].from : PATROLS[i].to
      one.dx = Math.sign(goal.x - one.x)
      one.dy = Math.sign(goal.y - one.y)
      one.x += one.dx
      // La que cruza va mas despacio: una fila mide dos columnas.
      if (time % (RULES.patrolEvery * 2) === 0) one.y += one.dy
      if (one.x === goal.x && one.y === goal.y) one.back = !one.back
    })
  }

  lightOf(one) {
    return { x: one.x + one.dx * RULES.ahead, y: one.y + Math.round((one.dy * RULES.ahead) / 2) }
  }

  watch(player, time, events) {
    if (player.x < places.village || tileAt(this.map, player.x, player.y) === 'c') return
    if (vdist(player.x, player.y, places.arrival.x, places.arrival.y) <= 6) return
    const seen = this.patrols.some(
      (one) => near(player, this.lightOf(one), RULES.light) || near(player, one, 4)
    )
    if (!seen) return
    Object.assign(player, places.arrival)
    this.trail = []
    this.seenAt = time
    const text = 'te vio la guardia y te mando de vuelta. escondete entre las canas'
    events.push({ type: 'norte-caught', text })
  }

  // --- La cuesta ------------------------------------------------------------------------

  climb(player, time, events, before) {
    this.west = Math.min(this.west, player.x)
    if (player.x <= places.pass) {
      const text = 'del otro lado del cerro, el valle. las casas de piedra siguen en pie'
      this.next(time, events, text)
      return
    }
    if (player.x >= places.village) return
    const { phase } = this.gust
    const covered = this.sheltered(player)
    if (phase !== before && phase === 'aviso') {
      events.push({ type: 'norte-windup', text: 'viene el viento: atras de una pirca' })
    }
    if (phase !== before && phase === 'sopla' && !covered) {
      events.push({ type: 'norte-news', text: 'el viento los empuja cuesta abajo' })
    }
    if (phase !== 'sopla' || covered || time % 2) return
    for (const dy of [0, -1, 1]) {
      const [x, y] = [player.x + 1, player.y + dy]
      if (x >= places.village || !isWalkable(this.map, x, y)) continue
      Object.assign(player, { x, y })
      return
    }
  }

  // --- La caravana ------------------------------------------------------------------------

  movePeople(player, time) {
    const last = this.trail[this.trail.length - 1]
    if (!last || last.x !== player.x || last.y !== player.y) {
      this.trail.push({ x: player.x, y: player.y })
      if (this.trail.length > 60) this.trail.shift()
    }
    this.people.forEach((one, i) => {
      if (one.goal) {
        if (one.x !== one.goal.x || one.y !== one.goal.y) this.stepTo(one, one.goal, time, 2)
        return
      }
      const at = this.trail[this.trail.length - 1 - (i + 1) * 3] || this.trail[0]
      if (at) Object.assign(one, { x: at.x, y: at.y })
    })
  }

  // --- Las teclas ---------------------------------------------------------------------------

  use(player) {
    if (this.stage === 'aviso') {
      const door = places.houses.findIndex((one) => near(player, one, RULES.door))
      return door >= 0 && !this.called.includes(door) ? { kind: 'puerta', id: door } : null
    }
    if (this.stage === 'agua') {
      const id = places.blocks.findIndex((one) => near(player, one, RULES.reach))
      return id >= this.opened ? { kind: 'tapon', id } : null
    }
    if (this.stage === 'siembra') {
      if (!this.carrying) {
        return near(player, places.load, RULES.reach) ? { kind: 'maiz', id: 0 } : null
      }
      const id = places.terraces.findIndex((one) => near(player, one, RULES.reach))
      return id >= 0 && !this.sown.includes(id) ? { kind: 'anden', id } : null
    }
    return null
  }

  act(player, time) {
    const what = this.use(player)
    const events = []
    const news = (text) => events.push({ type: 'norte-news', text })
    if (!what) {
      if (this.done && near(player, places.load, RULES.reach)) {
        return [{ type: 'norte-news', text: 'Juana: aca estamos. y aca seguimos' }]
      }
      return null
    }
    if (what.kind === 'puerta') {
      const family = FAMILIES[what.id]
      this.called.push(what.id)
      this.join(family, places.houses[what.id])
      news(family.line)
      if (this.called.length === FAMILIES.length) {
        this.next(time, events, 'estan todos. por el camino del oeste, sin que los vean')
      }
    } else if (what.kind === 'tapon') {
      if (what.id > this.opened) {
        return [{ type: 'norte-hint', text: 'todavia no baja agua: destapa primero mas arriba' }]
      }
      this.opened++
      if (this.opened === places.blocks.length) {
        this.next(time, events, 'corre el agua hasta los andenes! busca el maiz en la carga')
      } else news('sacas las piedras y el agua baja hasta el tapon que sigue')
    } else if (what.kind === 'maiz') {
      this.carrying = 'maiz'
      news('una bolsa de maiz guardado: alcanza para los cuatro andenes')
    } else {
      this.sown.push(what.id)
      if (this.sown.length === places.terraces.length) {
        this.next(time, events, 'el ultimo surco. empieza a salir el sol')
      } else news('sembras un anden')
    }
    return events
  }

  strike() {
    return [{ type: 'norte-hint', text: 'aca no se viene a pelear' }]
  }

  get foeReady() {
    return false
  }

  // --- Para dibujar ----------------------------------------------------------------------------

  get count() {
    if (this.stage === 'aviso') return { done: this.called.length, of: 3 }
    if (this.stage === 'cuesta') {
      return { done: places.pircas.filter((one) => this.west <= one.x + 3).length, of: 3 }
    }
    if (this.stage === 'agua') return { done: this.opened, of: 3 }
    if (this.stage === 'siembra') return { done: this.sown.length, of: 4 }
    return null
  }

  target(player) {
    if (this.stage === 'aviso') {
      const left = places.houses.filter((_, i) => !this.called.includes(i))
      left.sort((a, b) => vdist(a.x, a.y, player.x, player.y) - vdist(b.x, b.y, player.x, player.y))
      return { ...left[0] }
    }
    if (this.stage === 'cuesta') {
      const next = places.pircas.find((one) => player.x > one.x + 3)
      if (player.x >= places.village) return { x: places.village - 2, y: 21 }
      return next ? { x: next.x, y: next.y + 1 } : { x: places.pass - 1, y: 18 }
    }
    if (this.stage === 'agua') return { ...places.blocks[this.opened] }
    if (this.stage === 'siembra') {
      if (!this.carrying) return { ...places.load }
      return { ...places.terraces.find((_, i) => !this.sown.includes(i)) }
    }
    return { ...places.exits[1] }
  }

  snapshot(time) {
    return {
      patrols: this.patrols.map((one) => ({
        id: one.id,
        x: one.x,
        y: one.y,
        light: this.lightOf(one)
      })),
      light: RULES.light,
      people: this.people.map(({ name, x, y }) => ({ name, x, y })),
      called: this.called.slice(),
      gust: this.gust,
      cover: RULES.cover,
      opened: this.opened,
      sown: this.sown.slice(),
      grown: this.done ? Math.min(1, (time - this.since) / RULES.grow) : 0,
      caught: time - this.seenAt,
      since: time - this.since
    }
  }

  /** Hasta donde llega el agua: un tramo de la acequia por tapon sacado. */
  get wet() {
    return this.opened >= places.blocks.length ? Infinity : this.opened + 1
  }
}

module.exports = { Valle, STAGES, RULES, FAMILIES, CHANNEL }
