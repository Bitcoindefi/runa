'use strict'

/**
 * The tower of Babel: seven floors, seven tongues.
 *
 * Chapter Zero content. Every floor is its own level, built like the crypt's
 * floors (a Field subclass with an authored plan) but climbing instead of
 * descending, and narrowing as it climbs like a ziggurat. Each floor has a
 * guardian that speaks a different tongue; the stairs up stay sealed until it
 * falls. On the seventh floor every tongue becomes one again.
 */

const CONTENT = require('../content.js')
const { Field, FIELD } = require('../field.js')
const { RETREAT } = require('../combat-rules.js')
const { GUARDIANS } = require('./foes.js')
const { makeRng } = require('./noise.js')

const BABEL = Object.freeze({ floors: 7, leash: 7 })

/** One entry per floor: its name, its tongue, its look and who lives there. */
const FLOORS = Object.freeze([
  {
    name: 'los hornos de ladrillo',
    tongue: 'sumerio',
    roster: ['albanil_maldito', 'albanil_maldito', 'albanil_maldito'],
    feature: 'kilns'
  },
  {
    name: 'las cisternas de betun',
    tongue: 'acadio',
    roster: ['albanil_maldito', 'eco', 'albanil_maldito', 'eco'],
    feature: 'pools'
  },
  {
    name: 'la sala de las lenguas',
    tongue: 'todas a la vez',
    roster: ['eco', 'eco', 'eco', 'albanil_maldito'],
    feature: 'maze'
  },
  {
    name: 'las terrazas colgantes',
    tongue: 'elamita',
    roster: ['lobo_boreal', 'eco', 'albanil_maldito', 'lobo_boreal'],
    feature: 'gardens'
  },
  {
    name: 'el observatorio',
    tongue: 'caldeo',
    roster: ['espectro_de_escarcha', 'eco', 'espectro_de_escarcha'],
    feature: 'stars'
  },
  {
    name: 'la puerta de bronce',
    tongue: 'hitita',
    roster: ['centinela_runico', 'albanil_maldito', 'centinela_runico', 'eco'],
    feature: 'bronze'
  },
  {
    name: 'el santuario de la cima',
    tongue: 'la lengua de antes',
    roster: ['espectro_de_escarcha', 'centinela_runico'],
    feature: 'summit'
  }
])

/** People who live in the tower, one on some floors. Same shape as the meadow's guides. */
const DWELLERS = Object.freeze({
  1: {
    id: 'nabu',
    name: 'Nabu',
    role: 'escriba de ladrillos',
    line: 'cada ladrillo lleva un nombre escrito. arriba nadie sabe ya leer los de abajo'
  },
  3: {
    id: 'enhedu',
    name: 'Enhedu',
    role: 'interprete de la torre',
    line: 'aqui cada eco habla otra lengua. no los escuches: pelea con lo que escribiste'
  },
  6: {
    id: 'tabni',
    name: 'Tabni',
    role: 'forjadora de bronce',
    line: 'forje esa puerta y ahora no me deja pasar. el portero no habla: retumba'
  }
})

function clamp(n, lo, hi) {
  return n < lo ? lo : n > hi ? hi : n
}

function randInt(next, lo, hi) {
  return lo + Math.floor(next() * (hi - lo + 1))
}

function hitdist(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by))
}

/** Size of a floor: each one is narrower and shorter than the one below. */
function floorSize(floor) {
  return { width: 96 - (floor - 1) * 8, height: 36 - (floor - 1) * 2 }
}

/**
 * The plan of one floor: walls, stairs, features and where things stand.
 * Authored per theme, deterministic, no randomness.
 * @param {number} floor - 1..7
 */
function floorPlan(floor) {
  const { width, height } = floorSize(floor)
  const theme = FLOORS[floor - 1]
  const grid = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      if (y === 0 || y === height - 1) return '#'
      if (x === 0 || x === width - 1) return '#'
      return (x * 7 + y * 13) % 23 === 0 ? ',' : '.'
    })
  )
  const set = (x, y, ch) => {
    if (x > 0 && y > 0 && x < width - 1 && y < height - 1) grid[y][x] = ch
  }
  const box = (x0, y0, w, h, ch) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, ch)
  }
  const cx = width >> 1

  // Stairs: down in the middle of the south wall, up in the middle of the north.
  const down = { x: cx, y: height - 2 }
  const up = floor < BABEL.floors ? { x: cx, y: 1 } : null

  switch (theme.feature) {
    case 'kilns':
      for (let i = 0; i < 6; i++) {
        const x = 8 + i * 14
        if (x + 6 >= width - 2) break
        box(x, 8, 6, 3, '[')
        box(x + 1, 9, 4, 1, '*')
        box(x, 22, 6, 3, ']')
        box(x + 1, 23, 4, 1, '*')
      }
      break
    case 'pools':
      for (const [x, y, w, h] of [
        [8, 6, 18, 7],
        [width - 26, 6, 18, 7],
        [12, 20, 20, 6],
        [width - 32, 20, 20, 6]
      ]) {
        box(x, y, w, h, '~')
        box(x + (w >> 1), y, 1, h, '=')
      }
      break
    case 'maze':
      for (let x = 6; x < width - 6; x += 8) {
        const gap = 3 + ((x * 5) % (height - 8))
        for (let y = 3; y < height - 3; y++) if (Math.abs(y - gap) > 2) set(x, y, '|')
      }
      break
    case 'gardens':
      for (let y = 5; y < height - 5; y += 6) {
        for (let x = 5; x < width - 5; x++) {
          if (Math.abs(x - cx) < 4) continue
          set(x, y, (x * 3 + y) % 5 === 0 ? 't' : '"')
        }
      }
      break
    case 'stars':
      for (let a = 0; a < 16; a++) {
        const angle = (a / 16) * Math.PI * 2
        set(
          Math.round(cx + Math.cos(angle) * 22),
          Math.round(height / 2 + Math.sin(angle) * 9),
          '|'
        )
      }
      for (const [x, y] of [
        [cx - 3, 14],
        [cx + 4, 12],
        [cx, 17],
        [cx - 8, 18],
        [cx + 9, 16]
      ]) {
        set(x, y, '*')
      }
      break
    case 'bronze':
      for (let x = 2; x < width - 2; x++) if (Math.abs(x - cx) > 3) set(x, 10, '#')
      box(cx - 4, 9, 1, 3, '+')
      box(cx + 4, 9, 1, 3, '+')
      for (let x = 6; x < width - 6; x += 10) box(x, 18, 3, 3, '+')
      break
    case 'summit':
      box(cx - 6, 4, 13, 1, '_')
      box(cx - 2, 5, 5, 2, '*')
      for (const x of [cx - 14, cx - 8, cx + 8, cx + 14]) box(x, 8, 1, 10, '|')
      break
  }

  // Keep a clear lane from the down stairs to the up stairs.
  for (let y = 1; y < height - 1; y++) {
    if (grid[y][cx] !== '#' || y === 10) grid[y][cx] = theme.feature === 'pools' ? grid[y][cx] : '.'
  }
  grid[down.y][down.x] = 'v'
  if (up) grid[up.y][up.x] = '^'

  // Guardian near the up stairs (or the altar on the summit), roster spread out.
  const guardian = up ? { x: cx, y: 4 } : { x: cx, y: 9 }
  const spots = []
  const lanes = [
    [0.2, 0.3],
    [0.8, 0.3],
    [0.25, 0.7],
    [0.75, 0.7],
    [0.5, 0.55]
  ]
  for (const [fx, fy] of lanes) {
    let x = Math.round(width * fx)
    const y = Math.round(height * fy)
    while (grid[y][x] !== '.' && grid[y][x] !== ',' && x < width - 2) x++
    spots.push({ x, y })
  }

  const dweller = DWELLERS[floor]
    ? { ...DWELLERS[floor], x: down.x - 6, y: down.y - 3, floor }
    : null

  return {
    floor,
    name: theme.name,
    tongue: theme.tongue,
    dweller,
    width,
    height,
    rows: grid.map((row) => row.join('')),
    down,
    up,
    guardian,
    spots
  }
}

function walkable(ch) {
  return ['.', ',', '"', '=', '^', 'v'].includes(ch)
}

/** Normalise the persisted state of the climb. */
function normalBabel(state) {
  const source = state && typeof state === 'object' ? state : {}
  const defeated = {}
  for (let floor = 1; floor <= BABEL.floors; floor++) {
    const list = source.defeated && source.defeated[floor]
    defeated[floor] = Array.isArray(list) ? [...new Set(list.map(String))] : []
  }
  const highest = clamp(Math.floor(Number(source.highest) || 1), 1, BABEL.floors)
  return { defeated, highest, complete: !!source.complete }
}

class BabelFloor extends Field {
  /**
   * @param {object} [opts]
   * @param {number} [opts.floor] - 1..7
   * @param {object} [opts.state] - persisted climb
   * @param {string} [opts.arrive] - 'up' to arrive by the up stairs of this floor
   */
  constructor(opts = {}) {
    const floor = clamp(Math.floor(Number(opts.floor) || 1), 1, BABEL.floors)
    const plan = floorPlan(floor)
    const seed = ((Number(opts.seed) || 1) ^ Math.imul(floor, 0x2f6b9a1)) >>> 0
    super({ ...opts, seed, width: plan.width, height: plan.height })
    this.mode = 'babel'
    this.chapterZero = true
    this.floor = floor
    this.layout = plan
    this.state = normalBabel(opts.state)
    this.state.highest = Math.max(this.state.highest, floor)
    this.gate = { ...plan.down }
    this.settlements = []
    this.interactive = true
    this.guides = plan.dweller ? [{ ...plan.dweller }] : []
    this.boss = null
    this.foes = []
    this.rng = makeRng(seed)
    this.drift = makeRng((seed ^ 0x9e3779b9) >>> 0)

    const start =
      opts.arrive === 'up' && plan.up
        ? { x: plan.up.x, y: plan.up.y + 2 }
        : { x: plan.down.x, y: plan.down.y - 2 }
    const x = Number(opts.x)
    const y = Number(opts.y)
    this.player.x = Number.isFinite(x) ? clamp(Math.round(x), 1, this.width - 2) : start.x
    this.player.y = Number.isFinite(y) ? clamp(Math.round(y), 1, this.height - 2) : start.y
    if (!this.isWalkable(this.player.x, this.player.y)) {
      this.player.x = start.x
      this.player.y = start.y
    }
    this.populateFloor()
    this.say(`torre de babel, piso ${floor}: ${plan.name}. lengua: ${plan.tongue}`)
    if (!this.guardianDown) this.say(`custodia la subida: ${this.guardianDef.name}`)
  }

  populate() {}

  get guardianDef() {
    return CONTENT.foes[GUARDIANS[this.floor - 1].id]
  }

  get guardianDown() {
    return this.state.defeated[this.floor].includes(`b${this.floor}-guardian`)
  }

  populateFloor() {
    const dead = new Set(this.state.defeated[this.floor])
    const theme = FLOORS[this.floor - 1]
    const add = (id, kind, spot) => {
      const def = CONTENT.foes[kind]
      this.foes.push({
        id,
        kind,
        zone: `babel${this.floor}`,
        x: spot.x,
        y: spot.y,
        home: { ...spot },
        dead: dead.has(id),
        respawnAt: Infinity,
        nextStep:
          this.time + randInt(this.drift, 12, Math.max(16, Math.round(45 / def.stats.speed)))
      })
    }
    theme.roster.forEach((kind, index) => {
      add(`b${this.floor}-${index}`, kind, this.layout.spots[index % this.layout.spots.length])
    })
    add(`b${this.floor}-guardian`, GUARDIANS[this.floor - 1].id, this.layout.guardian)
  }

  isWalkable(x, y) {
    const row = this.layout && this.layout.rows[y]
    return !!row && walkable(row[x])
  }

  /** Where a retreat may leave the hero: open floor, never on the stairs. */
  canStand(x, y) {
    if (!super.canStand(x, y) || !this.isWalkable(x, y)) return false
    const { up, down } = this.layout
    if (x === down.x && y === down.y) return false
    return !(up && x === up.x && y === up.y)
  }

  get remaining() {
    return this.foes.filter((foe) => !foe.dead).length
  }

  get zone() {
    return {
      id: `babel${this.floor}`,
      name: `torre de babel, piso ${this.floor}`,
      leash: BABEL.leash,
      respawn: Infinity
    }
  }

  walk(dx, dy) {
    if (this.combat) return [{ type: 'busy' }]
    const nx = clamp(this.player.x + Math.sign(dx), 0, this.width - 1)
    const ny = clamp(this.player.y + Math.sign(dy), 0, this.height - 1)
    if (nx === this.player.x && ny === this.player.y) return []

    const blocker = this.foeAt(nx, ny)
    if (blocker) {
      const events = []
      this.startFight(blocker, FIELD.hitbox, events)
      return events
    }
    const guide = this.guideAt(nx, ny)
    if (guide) {
      return [{ type: 'field-guide', text: `${guide.name}, ${guide.role}. pulsa e para hablar` }]
    }
    if (!this.isWalkable(nx, ny)) {
      const ch = this.layout.rows[ny][nx]
      return [
        {
          type: 'babel-wall',
          text:
            ch === '~'
              ? 'el betun hierve; cruza por los tablones'
              : ch === '*'
                ? 'el fuego sagrado no se cruza'
                : 'los ladrillos de la torre bloquean el paso'
        }
      ]
    }

    this.player.x = nx
    this.player.y = ny
    const { up, down } = this.layout
    if (nx === down.x && ny === down.y) {
      if (this.floor === 1) return [{ type: 'babel-exit' }]
      return [{ type: 'babel-floor', floor: this.floor - 1, direction: 'down' }]
    }
    if (up && nx === up.x && ny === up.y) {
      if (!this.guardianDown) {
        return [
          {
            type: 'babel-sealed',
            text: `la escalera no te entiende. derrota primero a: ${this.guardianDef.name}`
          }
        ]
      }
      return [{ type: 'babel-floor', floor: this.floor + 1, direction: 'up' }]
    }
    const events = []
    this.hunt(events)
    return events
  }

  wander(events) {
    for (const foe of this.foes) {
      if (foe.dead || this.time < foe.nextStep) continue
      const def = CONTENT.foes[foe.kind]
      foe.nextStep = this.time + clamp(Math.round(45 * (0.25 / def.stats.speed)), 16, 120)
      // Guardians hold their post.
      if (def.guardian) continue
      const nx = clamp(foe.x + randInt(this.drift, -1, 1), 1, this.width - 2)
      const ny = clamp(foe.y + randInt(this.drift, -1, 1), 1, this.height - 2)
      if (!this.isWalkable(nx, ny)) continue
      if (hitdist(nx, ny, foe.home.x, foe.home.y) > BABEL.leash) continue
      if (this.foeAt(nx, ny, foe)) continue
      if (this.guideAt(nx, ny, 2)) continue
      const { up, down } = this.layout
      if (nx === down.x && ny === down.y) continue
      if (up && nx === up.x && ny === up.y) continue
      if (nx === this.player.x && ny === this.player.y) {
        this.startFight(foe, FIELD.hitbox, events)
        return
      }
      foe.x = nx
      foe.y = ny
    }
    this.hunt(events)
  }

  revive() {}

  endFight(events, reason) {
    const combat = this.combat
    const world = combat.world
    const def = CONTENT.foes[combat.foe.kind]
    this.player.hp = Math.max(0, Math.ceil(world.hero.hp))
    this.player.potions = world.potions
    this.lastFight = { kind: combat.foe.kind, over: reason || world.over, log: world.log.slice() }
    this.combat = null
    this.graceUntil = this.time + FIELD.grace

    if (reason) {
      // A retreat (L5) is already in the fight's log; a timeout is not.
      if (reason !== RETREAT) this.say(`${def.name}: pierde interes`)
      events.push({ type: 'flee', kind: def.id, reason })
      return
    }
    if (world.over === 'ganaste') {
      const gold = randInt(this.rng, def.drop.gold[0], def.drop.gold[1])
      combat.foe.dead = true
      const defeated = new Set(this.state.defeated[this.floor])
      defeated.add(String(combat.foe.id))
      this.state.defeated[this.floor] = [...defeated]
      if (def.guardian) {
        if (this.floor === BABEL.floors) {
          this.state.complete = true
          this.say('todas las lenguas vuelven a ser una: la cima de babel es tuya')
          events.push({ type: 'babel-complete', text: 'la torre de babel ha sido conquistada' })
        } else {
          this.say(`${def.name} cae. la escalera vuelve a entenderte: sube por ^`)
        }
      }
      events.push({
        type: 'win',
        id: combat.foe.id,
        kind: def.id,
        gold,
        xp: def.drop.xp,
        respawnIn: 0
      })
      return
    }
    this.player.deaths++
    events.push({ type: 'death', kind: def.id })
  }

  /** After a defeat inside the tower the player wakes at the foot of the floor. */
  respawn() {
    this.player.hp = this.player.maxhp
    this.player.x = this.layout.down.x
    this.player.y = this.layout.down.y - 2
    this.graceUntil = this.time + FIELD.grace * 3
  }

  snapshot() {
    const snap = super.snapshot()
    return {
      ...snap,
      mode: 'babel',
      floor: this.floor,
      floors: BABEL.floors,
      zone: `torre de babel ${this.floor}/${BABEL.floors}: ${this.layout.name}`,
      tongue: this.layout.tongue,
      guardian: { name: this.guardianDef.name, down: this.guardianDown },
      stairs: {
        up: this.layout.up ? { ...this.layout.up } : null,
        down: { ...this.layout.down },
        upSealed: !!this.layout.up && !this.guardianDown
      },
      remaining: this.remaining,
      completed: this.state.complete,
      noxGate: null,
      dungeonEntrance: null,
      worldBossPortal: null,
      settlements: []
    }
  }

  render(cols, rows, includeActors = true) {
    const vw = clamp(cols ?? this.width, 8, this.width)
    const vh = clamp(rows ?? this.height, 4, this.height)
    const ox = clamp(Math.round(this.player.x) - (vw >> 1), 0, Math.max(0, this.width - vw))
    const oy = clamp(Math.round(this.player.y) - (vh >> 1), 0, Math.max(0, this.height - vh))
    const grid = []
    for (let y = 0; y < vh; y++) {
      const source = this.layout.rows[oy + y] || ''
      grid.push(
        source
          .slice(ox, ox + vw)
          .padEnd(vw)
          .split('')
      )
    }
    if (includeActors) {
      const put = (x, y, ch) => {
        const gx = x - ox
        const gy = y - oy
        if (gx >= 0 && gy >= 0 && gx < vw && gy < vh) grid[gy][gx] = ch
      }
      for (const foe of this.foes) if (!foe.dead) put(foe.x, foe.y, CONTENT.foes[foe.kind].glyph)
      put(this.player.x, this.player.y, '@')
    }
    return grid.map((row) => row.join(''))
  }

  toJSON() {
    return normalBabel(this.state)
  }
}

module.exports = { BabelFloor, BABEL, FLOORS, DWELLERS, floorPlan, floorSize, normalBabel }
