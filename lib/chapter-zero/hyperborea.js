'use strict'

/**
 * Hyperborea, played.
 *
 * Chapter Zero content. A Field subclass, like the crypt and the volcanic
 * ruins, so the existing combat, script and hud work unchanged. The difference
 * is scale: the terrain comes from a chunked Continent, and creatures are
 * streamed in and out with the chunks around the player instead of being
 * placed once for the whole map.
 */

const CONTENT = require('../content.js')
const { Field, FIELD } = require('../field.js')
require('./foes.js')
const {
  HYPERBOREA,
  TILES,
  TOWER,
  TOWER_DOOR,
  ARRIVAL,
  WAYSTONES,
  GUIDES,
  Continent,
  chunkSpawns
} = require('./continent.js')
const { makeRng } = require('./noise.js')

/** Chunks around the player whose creatures are awake. */
const AWAKE = { x: 2, y: 3 }
/** A creature never wanders further than this from where it was spawned. */
const LEASH = 8
/** Ids of defeated creatures kept in the save; older ones come back. */
const MEMORY = 400

const PLACES = [
  { name: 'el coloso dormido', x: 1811, y: 1174, r: 60 },
  { name: 'el arribo', x: ARRIVAL.x, y: ARRIVAL.y, r: 90 },
  { name: 'la torre de babel', x: TOWER.x, y: TOWER.y, r: 150 },
  { name: 'el bosque de pinos blancos', x: 1180, y: 700, r: 220 },
  { name: 'el lago helado', x: 2980, y: 1520, r: 230 },
  { name: 'los tumulos', x: 980, y: 1760, r: 160 },
  { name: 'ultima thule', x: 3560, y: 380, r: 260 }
]

function clamp(n, lo, hi) {
  return n < lo ? lo : n > hi ? hi : n
}

function randInt(next, lo, hi) {
  return lo + Math.floor(next() * (hi - lo + 1))
}

function hitdist(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by))
}

/** Normalise the persisted Hyperborea state. */
function normalState(state) {
  const source = state && typeof state === 'object' ? state : {}
  const known = new Set(WAYSTONES.map((w) => w.id))
  const attuned = Array.isArray(source.waystones)
    ? source.waystones.map(String).filter((id) => known.has(id))
    : []
  if (!attuned.includes('arribo')) attuned.unshift('arribo')
  const defeated = Array.isArray(source.defeated) ? source.defeated.map(String).slice(-MEMORY) : []
  const last = known.has(source.lastWaystone) ? source.lastWaystone : attuned[attuned.length - 1]
  return { waystones: [...new Set(attuned)], defeated, lastWaystone: last }
}

class Hyperborea extends Field {
  /**
   * @param {object} [opts]
   * @param {object} [opts.state] - persisted waystones and defeated creatures
   * @param {number} [opts.x]
   * @param {number} [opts.y]
   */
  constructor(opts = {}) {
    super({ ...opts, width: HYPERBOREA.width, height: HYPERBOREA.height })
    this.mode = 'hyperborea'
    this.chapterZero = true
    this.interactive = true
    this.continent = opts.continent || new Continent()
    this.state = normalState(opts.state)
    // The meadow's furniture does not exist here.
    this.settlements = []
    this.guides = GUIDES.map((guide) => ({ ...guide }))
    this.gate = { ...ARRIVAL }
    this.portal = { ...ARRIVAL }
    this.towerDoor = { ...TOWER_DOOR }
    this.boss = null
    this.foes = []
    this.awake = new Set()
    this.defeated = new Set(this.state.defeated)
    this.rng = makeRng(this.seed ^ 0x51ab)
    this.drift = makeRng(this.seed ^ 0x9e37)

    const x = Number(opts.x)
    const y = Number(opts.y)
    this.player.x = Number.isFinite(x) ? clamp(Math.round(x), 1, this.width - 2) : ARRIVAL.x
    this.player.y = Number.isFinite(y) ? clamp(Math.round(y), 1, this.height - 2) : ARRIVAL.y + 2
    if (!this.isWalkable(this.player.x, this.player.y)) {
      this.player.x = ARRIVAL.x
      this.player.y = ARRIVAL.y + 2
    }
    this.stream()
    this.say('cruzas la puerta boreal: hiperborea, mas alla del viento del norte')
  }

  /** The meadow's ring placement does not apply; creatures come from chunks. */
  populate() {}

  isWalkable(x, y) {
    return !!this.continent && this.continent.isWalkable(x, y)
  }

  /**
   * Wake the chunks around the player and let far ones sleep. A sleeping
   * creature is simply forgotten: its chunk regenerates it, at home, when the
   * player comes back.
   */
  stream() {
    const { chunkW, chunkH } = HYPERBOREA
    const pcx = Math.floor(this.player.x / chunkW)
    const pcy = Math.floor(this.player.y / chunkH)
    const wanted = new Set()
    for (let cy = pcy - AWAKE.y; cy <= pcy + AWAKE.y; cy++) {
      for (let cx = pcx - AWAKE.x; cx <= pcx + AWAKE.x; cx++) {
        if (cx < 0 || cy < 0 || cx * chunkW >= this.width || cy * chunkH >= this.height) continue
        wanted.add(cx + ',' + cy)
      }
    }
    const fighting = this.combat && this.combat.foe
    this.foes = this.foes.filter((foe) => foe === fighting || wanted.has(foe.chunk))
    for (const key of this.awake) if (!wanted.has(key)) this.awake.delete(key)
    for (const key of wanted) {
      if (this.awake.has(key)) continue
      this.awake.add(key)
      const [cx, cy] = key.split(',').map(Number)
      for (const spawn of chunkSpawns(this.continent, cx, cy)) {
        if (this.defeated.has(spawn.id)) continue
        if (this.foes.some((foe) => foe.id === spawn.id)) continue
        const def = CONTENT.foes[spawn.kind]
        this.foes.push({
          id: spawn.id,
          kind: spawn.kind,
          zone: 'hyperborea',
          chunk: key,
          x: spawn.x,
          y: spawn.y,
          home: { x: spawn.x, y: spawn.y },
          dead: false,
          respawnAt: Infinity,
          nextStep:
            this.time + randInt(this.drift, 10, Math.max(20, Math.round(45 / def.stats.speed)))
        })
      }
    }
  }

  waystoneAt(x, y, range = 1) {
    return WAYSTONES.find((w) => hitdist(w.x, w.y, x, y) <= range) || null
  }

  attune(waystone) {
    this.state.lastWaystone = waystone.id
    if (this.state.waystones.includes(waystone.id)) return false
    this.state.waystones.push(waystone.id)
    this.say(`${waystone.name} despierta: ya podes viajar hasta aca`)
    return true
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
    const tile = this.continent.tileAt(nx, ny)
    if (tile.solid) {
      return [
        {
          type: 'hyperborea-blocked',
          text:
            tile.id === 'water'
              ? 'el agua helada corta el paso; busca un puente o el hielo firme'
              : `${tile.name} bloquea el paso`
        }
      ]
    }

    const chunkBefore = this.chunkKey()
    this.player.x = nx
    this.player.y = ny
    if (this.chunkKey() !== chunkBefore) this.stream()

    if (tile.trigger === 'portal') return [{ type: 'hyperborea-exit' }]
    if (tile.trigger === 'babel') return [{ type: 'babel-enter', floor: 1 }]
    const events = []
    const stone = this.waystoneAt(nx, ny)
    if (stone) this.attune(stone)
    this.hunt(events)
    return events
  }

  chunkKey() {
    return (
      Math.floor(this.player.x / HYPERBOREA.chunkW) +
      ',' +
      Math.floor(this.player.y / HYPERBOREA.chunkH)
    )
  }

  /** Talk to a guide, or travel from a waystone to the next attuned one. */
  interact() {
    const stone = this.waystoneAt(this.player.x, this.player.y, 2)
    if (stone) {
      this.attune(stone)
      const attuned = WAYSTONES.filter((w) => this.state.waystones.includes(w.id))
      if (attuned.length < 2) {
        return [
          {
            type: 'hyperborea-waystone',
            text: `${stone.name}: toca otras piedras de paso para poder viajar entre ellas`
          }
        ]
      }
      const next = attuned[(attuned.indexOf(stone) + 1) % attuned.length]
      return this.travelTo(next.id)
    }
    return super.interact()
  }

  travelTo(id) {
    const stone = WAYSTONES.find((w) => w.id === id)
    if (!stone || !this.state.waystones.includes(id)) {
      return [{ type: 'hyperborea-waystone', text: 'esa piedra de paso sigue dormida' }]
    }
    this.player.x = stone.x
    this.player.y = stone.y + 1
    this.state.lastWaystone = stone.id
    this.stream()
    this.graceUntil = this.time + FIELD.grace
    return [{ type: 'hyperborea-travel', id: stone.id, text: `viajas hasta ${stone.name}` }]
  }

  wander(events) {
    for (const foe of this.foes) {
      if (foe.dead || this.time < foe.nextStep) continue
      const def = CONTENT.foes[foe.kind]
      foe.nextStep = this.time + clamp(Math.round(45 * (0.25 / def.stats.speed)), 14, 150)
      const nx = foe.x + randInt(this.drift, -1, 1)
      const ny = foe.y + randInt(this.drift, -1, 1)
      if (hitdist(nx, ny, foe.home.x, foe.home.y) > LEASH) continue
      const tile = this.continent.tileAt(nx, ny)
      if (tile.solid || tile.trigger) continue
      if (this.guideAt(nx, ny, 3)) continue
      if (this.foeAt(nx, ny, foe)) continue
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
      this.say(`${def.name}: pierde interes`)
      events.push({ type: 'flee', kind: def.id })
      return
    }
    if (world.over === 'ganaste') {
      const gold = randInt(this.rng, def.drop.gold[0], def.drop.gold[1])
      combat.foe.dead = true
      this.defeated.add(String(combat.foe.id))
      this.state.defeated = [...this.defeated].slice(-MEMORY)
      this.defeated = new Set(this.state.defeated)
      this.foes = this.foes.filter((foe) => foe !== combat.foe)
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

  /** After a defeat in Hyperborea the player wakes at the last waystone. */
  respawn() {
    const stone = WAYSTONES.find((w) => w.id === this.state.lastWaystone) || WAYSTONES[0]
    this.player.hp = this.player.maxhp
    this.player.x = stone.x
    this.player.y = stone.y + 1
    this.graceUntil = this.time + FIELD.grace * 3
    this.stream()
    return stone
  }

  /** Name of the place the player stands in, for the hud. */
  placeName() {
    const { x, y } = this.player
    for (const place of PLACES) {
      if (Math.hypot(x - place.x, (y - place.y) * 2) <= place.r) return place.name
    }
    const ch = this.continent.charAt(x, y)
    if (ch === '-') return 'el hielo'
    if (ch === ':' || ch === '%' || ch === '=') return 'el camino'
    return y < 700 ? 'las nieves del norte' : y < 1300 ? 'la estepa de musgo' : 'la tundra del sur'
  }

  snapshot() {
    const snap = super.snapshot()
    const dx = TOWER_DOOR.x - this.player.x
    const dy = (TOWER_DOOR.y - this.player.y) * HYPERBOREA.metresPerRow
    return {
      ...snap,
      mode: 'hyperborea',
      zone: this.placeName(),
      gate: { ...ARRIVAL },
      noxGate: null,
      dungeonEntrance: null,
      worldBossPortal: null,
      portal: { ...ARRIVAL },
      towerDoor: { ...TOWER_DOOR },
      tower: { distance: Math.round(Math.hypot(dx, dy)), bearing: bearing(dx, dy) },
      waystones: WAYSTONES.map((w) => ({ ...w, attuned: this.state.waystones.includes(w.id) })),
      metres: {
        x: this.player.x * HYPERBOREA.metresPerColumn,
        y: this.player.y * HYPERBOREA.metresPerRow
      },
      settlements: []
    }
  }

  /** Terrain under the camera, centred on the player like every other zone. */
  render(cols, rows, includeActors = true) {
    const vw = clamp(cols ?? 80, 8, this.width)
    const vh = clamp(rows ?? 24, 4, this.height)
    const ox = clamp(Math.round(this.player.x) - (vw >> 1), 0, Math.max(0, this.width - vw))
    const oy = clamp(Math.round(this.player.y) - (vh >> 1), 0, Math.max(0, this.height - vh))
    const grid = this.continent.region(ox, oy, vw, vh).map((row) => row.split(''))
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
    return normalState(this.state)
  }
}

/** Eight-way compass direction, north up, for "the tower is to the NE". */
function bearing(dx, dy) {
  if (Math.hypot(dx, dy) < 1) return '-'
  // Compass letters read the same in both languages of the game.
  const names = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']
  const angle = Math.atan2(dy, dx)
  return names[(Math.round(angle / (Math.PI / 4)) + 8) % 8]
}

module.exports = { Hyperborea, normalState, bearing, TILES }
