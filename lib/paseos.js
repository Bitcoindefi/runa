'use strict'

/**
 * Los paseos de los vecinos: donde esta cada uno en cada momento, si camina, y
 * que esta diciendo.
 *
 * Todo sale de una cuenta: mapa, vecino y hora. No hay nada que avanzar ni que
 * mandar por la red, y dos jugadores con el reloj en hora ven a los mismos
 * vecinos en el mismo lugar y diciendo lo mismo. El dia se parte en vueltas de
 * CYCLE: primero un encuentro (las charlas de lib/charlas.js que tocan esta
 * vuelta) y despues dos paseos a solas.
 *
 * Lo unico propio de cada juego es la cortesia (clase Paseos): el vecino al que
 * le hablas, o al que le cerras el paso, se detiene, y despues apura para volver
 * a su horario. Es su reloj el que se frena, asi nunca se sale de su camino.
 */

const { tileAt } = require('./map.js')
const { PASEOS } = require('./charlas.js')
const { WAYSTONES } = require('./discovery.js')

// Lo que mide una celda del mapa, en metros: una columna y una fila.
const CX = 0.5
const CZ = 1
// Los tramos de una vuelta, en ms: el encuentro y los dos paseos.
const PHASES = [54000, 36000, 36000]
const CYCLE = PHASES.reduce((sum, ms) => sum + ms, 0)
// A que paso van, en m/s, y lo mas largo que puede ser un tramo, en metros: con
// eso llegan a tiempo y les queda lugar para la charla entera.
const PACE = 1.15
const REACH = 34
// Lo que tardan en salir (s, como mucho: no arrancan todos juntos) y lo que se
// miran antes de hablar.
const LINGER = 2
const GREET = 0.8
// Lo que se separan los que charlan, en columnas a cada lado del medio.
const APART = 2
// La cortesia, en metros y ms: a que distancia frena el que venia de frente y
// cuanto espera antes de seguir igual; hasta donde sigue la charla con el heroe.
const YIELD = 1.4
const YIELD_MS = 5000
const LISTEN = 3
const LISTEN_MS = 40000
// Mas que esto entre dos ticks (ms) es que el juego estuvo en otra cosa.
const GAP = 2000
// Cuanto apura para volver a su horario, y desde que distancia ya nadie lo ve
// saltar directo.
const CATCH_UP = 1.6
const UNSEEN = 45

/** Un numero de 0 a 1, siempre el mismo para el mismo texto. */
function chance(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Los metros entre dos puntos en celdas. */
function metres(a, b) {
  return Math.hypot((a.x - b.x) * CX, (a.y - b.y) * CZ)
}

/** El giro que mira de `a` hacia `b`, como lo usa la pagina: 0 es hacia el sur. */
function facing(a, b) {
  return Math.atan2((b.x - a.x) * CX, (b.y - a.y) * CZ)
}

/** Lo que tarda en leerse un renglon, en segundos: el mismo en los dos idiomas. */
function reading(line) {
  const words = Math.max(line[1].split(' ').length, line[2].split(' ').length)
  return Math.min(5, Math.max(2, 1.2 + words * 0.35))
}

/** Las celdas por las que se puede pasear: ni paredes, ni puertas, ni puestos. */
function groundOf(map) {
  const { width, height } = map
  const free = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = tileAt(map, x, y)
      if (!tile.solid && !tile.enter) free[y * width + x] = 1
    }
  }
  const strolls = (PASEOS[map.id] || {}).spots || {}
  const shut = (x, y, reach) => {
    for (let i = -reach; i <= reach; i++) free[y * width + x + i] = 0
  }
  for (const npc of map.npcs || []) if (!strolls[npc.id]) shut(npc.x, npc.y, 1)
  for (const stone of WAYSTONES) if (stone.region === map.id) shut(stone.x, stone.y, 1)
  return free
}

const NEXT = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1]
]

/**
 * El camino mas corto entre dos celdas (A*), o null. Pegado a una pared cuesta
 * el triple: el cuerpo de la pagina mide mas que una columna.
 */
function route(map, free, from, to) {
  const { width, height } = map
  const open = (x, y) => x >= 0 && y >= 0 && x < width && y < height && free[y * width + x] === 1
  if (!open(from.x, from.y) || !open(to.x, to.y)) return null
  const goal = to.y * width + to.x
  const first = from.y * width + from.x
  const cost = new Map([[first, 0]])
  const came = new Map()
  const done = new Set()
  // Un monticulo binario de [costo estimado, celda].
  const heap = [[metres(from, to), first]]
  const push = (entry) => {
    let i = heap.push(entry) - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (heap[up][0] <= entry[0]) break
      heap[i] = heap[up]
      i = up
    }
    heap[i] = entry
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()
    if (!heap.length) return top
    let i = 0
    for (;;) {
      let child = i * 2 + 1
      if (child >= heap.length) break
      if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++
      if (heap[child][0] >= last[0]) break
      heap[i] = heap[child]
      i = child
    }
    heap[i] = last
    return top
  }
  while (heap.length) {
    const cell = pop()[1]
    if (cell === goal) break
    if (done.has(cell)) continue
    done.add(cell)
    const x = cell % width
    const y = (cell - x) / width
    for (const [dx, dy] of NEXT) {
      const nx = x + dx
      const ny = y + dy
      if (!open(nx, ny)) continue
      // En diagonal no se corta una esquina.
      if (dx && dy && !(open(nx, y) && open(x, ny))) continue
      const tight = !open(nx - 1, ny) || !open(nx + 1, ny)
      const next = ny * width + nx
      const total = cost.get(cell) + Math.hypot(dx * CX, dy * CZ) * (tight ? 3 : 1)
      if (cost.has(next) && cost.get(next) <= total) continue
      cost.set(next, total)
      came.set(next, cell)
      push([total + metres({ x: nx, y: ny }, to), next])
    }
  }
  if (goal !== first && !came.has(goal)) return null
  const cells = [to]
  for (let cell = goal; cell !== first; ) {
    cell = came.get(cell)
    cells.unshift({ x: cell % width, y: Math.floor(cell / width) })
  }
  return straighten(cells, open)
}

/** Si se va derecho de una celda a otra con el cuerpo entero, sin tocar nada. */
function clear(open, a, b) {
  const long = metres(a, b)
  const steps = Math.max(1, Math.ceil(long / 0.1))
  // De costado, en celdas: 0,35 m a cada lado.
  const side = { x: (((b.y - a.y) * CZ) / long) * 0.35, y: (((b.x - a.x) * CX) / long) * 0.35 }
  for (let i = 0; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps
    const y = a.y + ((b.y - a.y) * i) / steps
    for (const s of [-1, 0, 1]) {
      const aside = [Math.round(x + (s * side.x) / CX), Math.round(y - (s * side.y) / CZ)]
      if (!open(...aside)) return false
    }
  }
  return true
}

/** Saca las vueltas de mas: une los puntos que se ven con el cuerpo entero. */
function straighten(cells, open) {
  const points = [cells[0]]
  for (let i = 0; i < cells.length - 1; ) {
    let far = i + 1
    for (let j = cells.length - 1; j > far; j--) {
      if (!clear(open, cells[i], cells[j])) continue
      far = j
      break
    }
    points.push(cells[far])
    i = far
  }
  return points
}

/** La agenda de los vecinos de un mapa. Igual para todos: no guarda nada de nadie. */
class Agenda {
  constructor(map) {
    const { spots = {}, scenes = [] } = PASEOS[map.id] || {}
    this.map = map
    this.spots = spots
    this.scenes = scenes
    this.free = groundOf(map)
    this.homes = new Map((map.npcs || []).map((npc) => [npc.id, npc]))
    this.routes = new Map()
    this.legs = new Map()
    this.meetings = new Map()
  }

  /** Si pasea; si no, atiende en su puesto. */
  strolls(id) {
    return Object.prototype.hasOwnProperty.call(this.spots, id)
  }

  /** El tramo que corre a una hora: su numero y cuando empezo. */
  phaseAt(now) {
    const cycle = Math.floor(now / CYCLE)
    let start = cycle * CYCLE
    let phase = 0
    while (phase < PHASES.length - 1 && now - start >= PHASES[phase]) start += PHASES[phase++]
    return { k: cycle * PHASES.length + phase, start }
  }

  /** Los encuentros de una vuelta: ninguno esta en dos a la vez. */
  meetingsOf(cycle) {
    if (this.meetings.has(cycle)) return this.meetings.get(cycle)
    const busy = new Set()
    const list = []
    const order = this.scenes
      .map((scene, i) => ({ scene, i, luck: chance(`${this.map.id}:${cycle}:${i}`) }))
      .sort((a, b) => a.luck - b.luck)
    for (const { scene, i } of order) {
      if (scene.who.some((id) => busy.has(id))) continue
      for (const id of scene.who) busy.add(id)
      const pick = Math.floor(chance(`${this.map.id}:${cycle}:${i}:charla`) * scene.talks.length)
      const until = (scene.until && scene.until[pick]) || null
      list.push({ scene, lines: scene.talks[pick], until })
    }
    if (this.meetings.size > 8) this.meetings.clear()
    this.meetings.set(cycle, list)
    return list
  }

  /** Donde se para cada uno de los dos de un encuentro. */
  placesOf(scene) {
    if (scene.at) {
      const [x, y] = scene.at
      // Cada uno del lado de donde suele andar: asi no se cruzan al llegar.
      const [a, b] = scene.who.map((id) => {
        const list = this.spots[id]
        return list.reduce((sum, spot) => sum + spot[0], 0) / list.length
      })
      const side = a > b ? -1 : 1
      return [
        { x: x - APART * side, y },
        { x: x + APART * side, y }
      ]
    }
    // De visita: del lado del puesto del que viene.
    const host = this.homes.get(scene.who[1])
    const [x] = this.spots[scene.who[0]][0]
    const side = x < host.x ? -1 : 1
    return [
      { x: host.x + side * APART * 2, y: host.y },
      { x: host.x, y: host.y }
    ]
  }

  /** A donde va un vecino en un tramo, y con quien se encuentra ahi. */
  goal(id, k) {
    const phase = ((k % PHASES.length) + PHASES.length) % PHASES.length
    const cycle = (k - phase) / PHASES.length
    if (phase === 0) {
      const meeting = this.meetingsOf(cycle).find(({ scene }) => scene.who.includes(id))
      if (meeting) {
        const role = meeting.scene.who.indexOf(id)
        return { ...this.placesOf(meeting.scene)[role], meeting, role }
      }
    }
    // A solas: nunca dos veces seguidas al mismo lugar.
    const list = this.spots[id]
    let i = Math.floor(chance(`${id}:${cycle}`) * list.length)
    for (let p = 1; p <= phase; p++) {
      i += 1 + Math.floor(chance(`${id}:${cycle}:${p}`) * (list.length - 1))
    }
    const [x, y] = list[i % list.length]
    return { x, y, meeting: null, role: 0 }
  }

  /** El camino entre dos lugares, con los metros hasta cada punto. */
  way(from, to) {
    const key = `${from.x},${from.y}>${to.x},${to.y}`
    if (this.routes.has(key)) return this.routes.get(key)
    const found = route(this.map, this.free, from, to)
    const points = found || [from, to]
    const marks = [0]
    for (let i = 1; i < points.length; i++) {
      marks.push(marks[i - 1] + metres(points[i - 1], points[i]))
    }
    const way = { points, marks, long: marks[marks.length - 1], open: !!found }
    this.routes.set(key, way)
    return way
  }

  /** El tramo entero de un vecino: por donde va, cuando sale y cuando llega. */
  leg(id, k) {
    const key = id + ':' + k
    if (this.legs.has(key)) return this.legs.get(key)
    const goal = this.goal(id, k)
    const way = this.way(this.goal(id, k - 1), goal)
    const leaves = chance(`${id}:${k}:sale`) * LINGER
    const last = way.points.length - 1
    const heading = last > 0 ? facing(way.points[last - 1], way.points[last]) : 0
    const leg = {
      goal,
      way,
      leaves,
      arrives: leaves + way.long / PACE,
      // Al llegar mira para donde venia, un poco de costado.
      rest: heading + (chance(`${id}:${k}:mira`) - 0.5) * 1.6
    }
    if (this.legs.size > 400) this.legs.clear()
    this.legs.set(key, leg)
    return leg
  }

  /** Cuando empieza cada renglon de un encuentro, en segundos del tramo. */
  script(meeting, k) {
    if (meeting.script && meeting.k === k) return meeting.script
    let at = GREET
    for (const id of meeting.scene.who) {
      if (this.strolls(id)) at = Math.max(at, this.leg(id, k).arrives + GREET)
    }
    meeting.k = k
    meeting.script = meeting.lines.map((line, i) => {
      const from = at
      at += reading(line)
      return { i, role: line[0], en: line[1], es: line[2], from, until: at }
    })
    return meeting.script
  }

  /** Lo que se dice en un encuentro a una hora, o null. */
  saying(meeting, k, seconds) {
    const line = this.script(meeting, k).find((one) => seconds >= one.from && seconds < one.until)
    if (!line) return null
    const [id, to] = line.role ? [1, 0] : [0, 1]
    return {
      key: `${k}:${line.i}`,
      id: meeting.scene.who[id],
      to: meeting.scene.who[to],
      en: line.en,
      es: line.es,
      until: meeting.until
    }
  }

  /**
   * Un vecino que pasea, a una hora (ms): donde esta (en celdas, con decimales),
   * hacia donde mira, que hace ('walk', 'idle' o 'talk') y lo que dice.
   */
  pose(id, now) {
    const { k, start } = this.phaseAt(now)
    const seconds = (now - start) / 1000
    const leg = this.leg(id, k)
    const { points, marks, long } = leg.way
    if (seconds < leg.leaves || long === 0) {
      const { x, y } = points[0]
      // El que viene de una charla sigue mirando al otro hasta que sale.
      const { goal, rest } = this.leg(id, k - 1)
      const yaw = goal.meeting
        ? facing(goal, this.placesOf(goal.meeting.scene)[1 - goal.role])
        : rest
      if (long > 0) return { x, y, yaw, act: 'idle', with: null, say: null }
    } else if (seconds < leg.arrives) {
      const gone = (seconds - leg.leaves) * PACE
      let i = 1
      while (i < marks.length - 1 && marks[i] < gone) i++
      const [a, b] = [points[i - 1], points[i]]
      const f = Math.min(1, (gone - marks[i - 1]) / (marks[i] - marks[i - 1] || 1))
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        yaw: facing(a, b),
        act: 'walk',
        with: null,
        say: null
      }
    }
    const { x, y, meeting, role } = leg.goal
    if (!meeting) return { x, y, yaw: leg.rest, act: 'idle', with: null, say: null }
    const other = this.placesOf(meeting.scene)[1 - role]
    const say = this.saying(meeting, k, seconds)
    return {
      x,
      y,
      yaw: facing({ x, y }, other),
      act: say ? 'talk' : 'idle',
      with: meeting.scene.who[1 - role],
      say: say && say.id === id ? say : null
    }
  }

  /** La visita que recibe uno que atiende: quien es y lo que el le dice, o null. */
  visit(id, now) {
    const { k, start } = this.phaseAt(now)
    if (k % PHASES.length !== 0) return null
    const meeting = this.meetingsOf(k / PHASES.length).find(({ scene }) => scene.who[1] === id)
    if (!meeting || meeting.scene.at) return null
    const seconds = (now - start) / 1000
    const guest = meeting.scene.who[0]
    if (seconds < this.leg(guest, k).arrives) return null
    const say = this.saying(meeting, k, seconds)
    return { with: guest, act: say ? 'talk' : 'idle', say: say && say.id === id ? say : null }
  }

  /** Calcula de a uno los caminos del tramo que viene, para no hacerlos juntos. */
  prepare(now) {
    const { k } = this.phaseAt(now)
    for (const id of Object.keys(this.spots)) {
      if (this.legs.has(id + ':' + (k + 1))) continue
      this.leg(id, k + 1)
      return true
    }
    return false
  }
}

const agendas = new Map()

function agendaOf(map) {
  if (!map || !PASEOS[map.id]) return null
  if (!agendas.has(map.id)) agendas.set(map.id, new Agenda(map))
  return agendas.get(map.id)
}

/** Los vecinos como los ve un juego: la agenda de todos y su propia cortesia. */
class Paseos {
  constructor() {
    this.mapId = null
    // El reloj de cada vecino que se atraso: { at, since, rate }.
    this.clocks = new Map()
    // A quien le habla el heroe, y a quien le corta el paso: { id, since }.
    this.listening = null
    this.waiting = new Map()
    this.memo = null
    // La hora del ultimo tick.
    this.last = null
  }

  reset(mapId = null) {
    this.mapId = mapId
    this.clocks.clear()
    this.waiting.clear()
    this.listening = null
    this.memo = null
  }

  /** La hora de un vecino: la de todos, salvo que lo hayan demorado. */
  timeOf(id, now) {
    const clock = this.clocks.get(id)
    if (!clock) return now
    return Math.min(now, clock.at + (now - clock.since) * clock.rate)
  }

  setRate(id, now, rate) {
    const clock = this.clocks.get(id)
    if (clock && clock.rate === rate) return
    this.clocks.set(id, { at: this.timeOf(id, now), since: now, rate })
    this.memo = null
  }

  /**
   * Los vecinos de un mapa ahora. Los que atienden son los del mapa; los que
   * pasean, una copia con su celda de este momento en x, y (la exacta va en `at`),
   * `passing` si van de camino (tambien si el heroe los detuvo, `held`).
   */
  residents(map, now, past = {}) {
    const npcs = (map && map.npcs) || []
    const agenda = agendaOf(map)
    if (!agenda) return npcs
    if (this.mapId !== map.id) this.reset(map.id)
    if (this.memo && this.memo.now === now) return this.memo.list
    const list = npcs.map((npc) => {
      if (!agenda.strolls(npc.id)) {
        const visit = agenda.visit(npc.id, now)
        if (!visit) return npc
        const guest = agenda.pose(visit.with, now)
        const seen = this.heard(visit, visit.with, now, now, past)
        return { ...npc, ...seen, yaw: facing(npc, guest) }
      }
      const time = this.timeOf(npc.id, now)
      const pose = agenda.pose(npc.id, time)
      const clock = this.clocks.get(npc.id)
      const rate = clock ? clock.rate : 1
      const seen = this.heard(pose, pose.with, time, now, past)
      return {
        ...npc,
        ...seen,
        // Detenido por el heroe: parado, y mirandolo.
        act: rate === 0 && seen.act === 'walk' ? 'idle' : seen.act,
        held: rate === 0,
        speed: pose.act === 'walk' ? PACE * rate : 0,
        x: Math.round(pose.x),
        y: Math.round(pose.y),
        at: { x: pose.x, y: pose.y },
        yaw: pose.yaw,
        passing: pose.act === 'walk'
      }
    })
    this.memo = { now, list }
    return list
  }

  // Lo que dice, si el otro esta de verdad ahi: el heroe pudo demorar a uno.
  // Una charla que ya no es cierta en esta partida (`until`) se calla.
  heard(pose, other, time, now, past) {
    const together = !other || Math.abs(this.timeOf(other, now) - time) < 700
    const listening = this.listening && (this.listening.id === other || !other)
    const act = together && !listening ? pose.act : pose.act === 'talk' ? 'idle' : pose.act
    const { say } = pose
    const stale = !!say && !!past[say.until]
    return { act, with: together ? other : null, say: act === 'talk' && !stale ? say : null }
  }

  /** El heroe le habla: se queda con el mientras no se aleje. */
  listen(id, now) {
    const agenda = this.mapId && agendas.get(this.mapId)
    if (!agenda || !agenda.strolls(id)) return
    this.listening = { id, since: now }
    this.setRate(id, now, 0)
  }

  /** Un tick: quien se detiene, quien sigue y quien apura. `hero` en celdas. */
  step(map, hero, now) {
    const agenda = agendaOf(map)
    if (!agenda) return
    // Sin ticks por un rato (un duelo, la pradera, el telefono bloqueado) nadie
    // espero a nadie: cada uno esta donde le toca, no atrasado por todo ese rato.
    const gap = this.last !== null && (now < this.last || now - this.last > GAP)
    if (this.mapId !== map.id || gap) this.reset(map.id)
    this.last = now
    agenda.prepare(now)
    for (const id of Object.keys(agenda.spots)) {
      const pose = agenda.pose(id, this.timeOf(id, now))
      const far = hero ? metres(pose, hero) : Infinity
      if (this.stops(id, pose, hero, far, now)) {
        this.setRate(id, now, 0)
        continue
      }
      const clock = this.clocks.get(id)
      if (!clock) continue
      if (clock.rate === 0) this.setRate(id, now, CATCH_UP)
      const late = this.timeOf(id, now) < now
      if (late && far < UNSEEN) continue
      this.clocks.delete(id)
      this.memo = null
    }
  }

  stops(id, pose, hero, far, now) {
    if (this.listening && this.listening.id === id) {
      if (far <= LISTEN && now - this.listening.since < LISTEN_MS) return true
      this.listening = null
    }
    // Le cierra el paso si esta adelante y cerca. Si no se corre, sigue igual.
    const ahead = hero && Math.cos(facing(pose, hero) - pose.yaw) > 0.3
    if (pose.act !== 'walk' || far > YIELD || !ahead) {
      if (far > YIELD * 2) this.waiting.delete(id)
      return false
    }
    if (!this.waiting.has(id)) this.waiting.set(id, now)
    return now - this.waiting.get(id) < YIELD_MS
  }
}

module.exports = {
  Agenda,
  APART,
  CYCLE,
  GREET,
  LINGER,
  PACE,
  PHASES,
  Paseos,
  REACH,
  agendaOf,
  chance,
  clear,
  facing,
  metres,
  reading,
  route
}
