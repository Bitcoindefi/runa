'use strict'

/**
 * Hyperborea, played.
 *
 * Chapter Zero content. A Field subclass, like the crypt and the volcanic
 * ruins, so the existing combat, retreat, script and hud work unchanged. The
 * difference is scale: the terrain comes from a chunked Continent, and
 * creatures are streamed in and out with the chunks around the player instead
 * of being placed once for the whole map.
 *
 * Waystones are not this file's business any more: they are part of the shared
 * fast-travel system (lib/discovery.js), so discovery, the fog and the travel
 * list work here exactly as in the kingdom. This file only remembers the last
 * stone the hero passed, which is where a defeat wakes them.
 */

const CONTENT = require('../content.js')
const { Field, FIELD } = require('../field.js')
const { RETREAT } = require('../combat-rules.js')
const { nearWaystone } = require('../discovery.js')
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

/**
 * A waystone id as the shared system knows it. Saves made before the merge
 * used the short ids ('torre'); they map to 'hyperborea-torre'.
 * @returns {string|null}
 */
function stoneId(value) {
  const id = String(value || '')
  if (WAYSTONES.some((w) => w.id === id)) return id
  const long = 'hyperborea-' + id
  return WAYSTONES.some((w) => w.id === long) ? long : null
}

/** Stones a save from before the merge had attuned, as shared ids. */
function legacyWaystones(state) {
  const list = state && Array.isArray(state.waystones) ? state.waystones : []
  return [...new Set(list.map(stoneId).filter(Boolean))]
}

/** Normalise the persisted Hyperborea state. */
function normalState(state) {
  const source = state && typeof state === 'object' ? state : {}
  const defeated = Array.isArray(source.defeated) ? source.defeated.map(String).slice(-MEMORY) : []
  const last = stoneId(source.lastWaystone) || WAYSTONES[0].id
  return { defeated, lastWaystone: last }
}

class Hyperborea extends Field {
  /**
   * @param {object} [opts]
   * @param {object} [opts.state] - persisted defeated creatures and last waystone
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
    this.noxGate = null
    this.dungeonEntrance = null
    this.worldBossPortal = null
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
   * Where a retreat may leave the hero: what the field allows, on open ground,
   * never on a trigger (the boreal gate, the tower door or a waystone).
   */
  canStand(x, y) {
    if (!super.canStand(x, y)) return false
    const tile = this.continent.tileAt(x, y)
    return !tile.solid && !tile.trigger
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

  /** The Hyperborea waystone within reach of a cell, or null. */
  waystoneAt(x, y) {
    return nearWaystone('hyperborea', x, y)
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
    // Passing a waystone is where a defeat will wake the hero. Discovering it
    // is the game's job (Runa.explore), the same as in the kingdom.
    const stone = this.waystoneAt(nx, ny)
    if (stone) this.state.lastWaystone = stone.id
    const events = []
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

  /**
   * Arrive at a waystone by fast travel (Runa.fastTravel): one step south of
   * it, on the cleared ground, with a moment of grace.
   * @param {string} id
   * @returns {object|null} the stone
   */
  arriveAt(id) {
    const stone = WAYSTONES.find((w) => w.id === stoneId(id))
    if (!stone) return null
    this.player.x = stone.x
    this.player.y = stone.y + 1
    this.state.lastWaystone = stone.id
    this.stream()
    this.graceUntil = this.time + FIELD.grace
    return stone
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

  /**
   * Settle a fight the way Field does, with the continent's own bookkeeping.
   * A retreat (L5) or a fight that timed out ends with `reason` and passes it
   * on in the flee event; World.retreat() already logged the retreat.
   */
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
      if (reason !== RETREAT) this.say(`${def.name}: pierde interes`)
      events.push({ type: 'flee', kind: def.id, reason })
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

module.exports = { Hyperborea, normalState, legacyWaystones, stoneId, bearing, TILES }
