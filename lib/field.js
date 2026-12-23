'use strict'

/**
 * The field: everything outside the town walls.
 *
 * This is the half of the game the player actually drives. A fight begins only
 * when the player's one-cell hitbox touches a foe's hitbox. The same map stays
 * visible while `world.js` resolves each deliberate attack input, so contact,
 * damage and the result all happen where the creature is standing.
 *
 * Three rules hold it together:
 *
 *  1. The layout is seeded, never random. Same seed, same field, every launch,
 *     on every machine. There are two rng streams, one for the layout and one
 *     for the drift, so how long a foe has been shuffling around cannot move
 *     where the next one spawns. One stream would still be deterministic but
 *     the field would reshuffle for a player who simply stood still longer.
 *
 *  2. Difficulty is geography. No level gate, no warning dialog: the far ring
 *     just holds things that will kill you. Walking is how you find that out,
 *     which is the only lesson the field has to teach.
 *
 *  3. The field owns the run, `world.js` owns the fight. Hp, potions, gold and
 *     experience live here and are lent to a World when a fight starts, then
 *     taken back when it ends. World never learns that a campaign exists, which
 *     is why it stays testable on its own.
 */

const CONTENT = require('./content.js')
const { World, ARENA } = require('./world.js')
const { COMBAT_RULES, RETREAT } = require('./combat-rules.js')
const { parse, run } = require('./script.js')
const { ownedOnly } = require('./shop.js')
const { bossCamera } = require('./world-boss-event.js')
const { Patrullas } = require('./patrullas.js')

/**
 * A terminal cell is about twice as tall as it is wide, so a ring measured in
 * raw grid steps draws on screen as a tall ellipse. Every distance the field
 * cares about (zone bands, aggro, leash) is measured in visual cells, with a
 * vertical step counting double. Zones then look like the circles they are.
 */
const Y_SCALE = 2

/** Layout and pacing knobs. Data, so tuning the field is not a code change. */
const FIELD = {
  width: 260,
  height: 72,
  /** Visual cells around the gate where nothing spawns. The doorstep is safe. */
  safe: 12,
  /** Logical tiles between actor centres before their hitboxes touch. */
  hitbox: 1,
  /** Ticks after a fight before anything may aggro again. Room to read the loot. */
  grace: 30,
  /** Base ticks between drift steps, scaled per foe by its speed. */
  wander: 45,
  wanderMin: 14,
  wanderMax: 150,
  /**
   * Hard stop on a single fight, in ticks (30 per second). Nothing in world.js
   * can currently draw forever, but a script that only ever kites plus a foe
   * that cannot reach it is one content update away, and a hung fight is a hung
   * game: the field stops taking input while combat is live.
   */
  fightCap: 30 * 180
}

/** Western wall gate: its `<` cell sits exactly on the RUNA edge. */
const RUNA_GATE_ART = [
  '|\\        /\\      /\\',
  '| \\_______[]______[]________',
  '|  |########################|',
  '|  |#    REINO DE RUNA     #|',
  '|  |#   /--------------\\   #|',
  '|  |#   |              |   #|',
  '|  |#   |              |   #|',
  '<==|#===|    PORTON    |===#|',
  '|  |#   |              |   #|',
  '|  |#   |______________|   #|',
  '|  |########################|',
  '| /_______/==========\\_______',
  '|/'
]

/** Eastern dark gate: the final `N` cell touches the opposite map edge. */
const NOX_GATE_ART = [
  '        /\\      /\\        /|',
  '________[]______[]_______/ |',
  '|########################|  |',
  '|#     REINO DE NOX     #|  |',
  '|#   /--------------\\   #|  |',
  '|#   |              |   #|  |',
  '|#   |              |   #|  |',
  '|#===|    PORTON    |===#|==N',
  '|#   |              |   #|  |',
  '|#   |______________|   #|  |',
  '|########################|  |',
  '_______/==========\\_______\\ |',
  '                             \\|'
]
const KINGDOM_GATE_CLEARANCE = { x: 30, y: 10 }

function insideKingdomGateClearing(point, x, y) {
  return (
    Math.abs(x - point.x) < KINGDOM_GATE_CLEARANCE.x &&
    Math.abs(y - point.y) < KINGDOM_GATE_CLEARANCE.y
  )
}

/** Large field landmark, anchored by its only interactive `X` doorway. */
const DUNGEON_ENTRANCE_ART = [
  '          .-^-.',
  "       .-'#####'-.",
  '   ___/## CRIPTA ##\\___',
  '  /_|_[]_|#####|_[]_|_\\',
  ' /  |    | .-. |    |  \\',
  '| []|    |(o o)|    |[] |',
  '|   | *  | |_| |  * |   |',
  '|___|/|\\_| /X\\ |_/|\\|___|',
  '   /_____/___\\_____\\',
  '  === === === === ==='
]
const DUNGEON_CLEARANCE = 15

/** Monumental ruined gate, anchored by the only interactive `O` core. */
const WORLD_BOSS_PORTAL_ART = [
  '    [portal-del-coloso]',
  '       *       *',
  '    .-^-.     .-^-.',
  ' __/#####\\___/#####\\__',
  '/##  <>  .---.  <>  ##\\',
  '|#      /~~~~~\\      #|',
  '|#  /\\ |~^~^~| /\\  #|',
  '|#  \\/ |~~O~~| \\/  #|',
  '|#     /~~~~~~~\\     #|',
  '\\##  /___/ \\___\\  ##/',
  ' \\_____/=====\\_____/',
  '   ..../__|__\\....',
  '  ~=~=~=~=~=~=~=~=~'
].map((row) => row.padEnd(27))
const WORLD_BOSS_PORTAL_CLEARANCE = 15
const WORLD_BOSS_PORTAL_CADENCE = 5
const WORLD_BOSS_PORTAL_ENERGY = [
  [
    [0, -2, '^'],
    [-2, -1, '^'],
    [2, -1, '^'],
    [-2, 0, '~'],
    [2, 0, '~']
  ],
  [
    [-2, -2, '^'],
    [2, -2, '^'],
    [0, -1, '*'],
    [-1, 0, '^'],
    [1, 0, '^']
  ],
  [
    [-1, -2, '~'],
    [1, -2, '~'],
    [-2, -1, '^'],
    [0, -1, '^'],
    [2, -1, '^']
  ]
]

const FIELD_GUIDES = [
  {
    id: 'eira',
    name: 'Eira',
    role: 'guardabosques del camino real',
    x: 50,
    y: 36,
    line: 'segui las marcas del camino: al norte esta el portal, al sur la cripta y hay empalizadas barbaras al este'
  }
]

const RANGER_POST_ART = [
  '[ puesto del guardabosques ]',
  '       /\\____/\\',
  '      /________\\',
  '      | mapas  |',
  '      |__    __|',
  '         ....'
].map((row) => row.padEnd(29))

const CROSSROADS_ART = ['runa <---+---> nox', '         |', '   portal|cripta']

const BARBARIAN_SETTLEMENTS = Object.freeze([
  {
    id: 'colmillo-rojo',
    name: 'colmillo rojo',
    x: 104,
    y: 18,
    reward: 45,
    roster: [
      'barbarian_raider',
      'barbarian_raider',
      'barbarian_thrower',
      'barbarian_raider',
      'barbarian_chief'
    ]
  },
  {
    id: 'hachas-negras',
    name: 'hachas negras',
    x: 158,
    y: 53,
    reward: 70,
    roster: [
      'barbarian_raider',
      'barbarian_thrower',
      'barbarian_raider',
      'barbarian_thrower',
      'barbarian_raider',
      'barbarian_chief'
    ]
  },
  {
    id: 'cuervos-ceniza',
    name: 'cuervos de ceniza',
    x: 215,
    y: 57,
    reward: 100,
    roster: [
      'barbarian_thrower',
      'barbarian_raider',
      'barbarian_raider',
      'barbarian_thrower',
      'barbarian_raider',
      'barbarian_thrower',
      'barbarian_chief'
    ]
  }
])
const BARBARIAN_SETTLEMENT_CLEARANCE = 18

function barbarianSettlementArt(name) {
  const label = String(name || 'campamento')
    .slice(0, 21)
    .padEnd(21)
  return [
    '       /\\             /\\',
    '   ___/##\\___________/##\\___',
    '  /|||||||||||||||||||||||||||\\',
    `  ||    ${label}  ||`,
    '  ||  /---\\    (**)    /---\\  ||',
    '  ||  |piel|     /\\     |botin| ||',
    '  ||==|___|======||=====|____|==||',
    '  ||          ___J___           ||',
    '  \\_________/=======\\__________/'
  ]
}

/**
 * The hero profile is world.js's business. Read the numbers back out of a
 * throwaway World rather than copying them here, where the two would drift
 * apart the first time somebody rebalances the hero.
 */
const HERO = (() => {
  const w = new World()
  return { hp: w.hero.base.hp, potions: w.potions }
})()

/**
 * mulberry32. Thirty-two bits of state, no dependency, and the same sequence on
 * every runtime, which is the only property the field needs from an rng.
 * @param {number} seed
 * @returns {() => number} next float in [0, 1)
 */
function makeRng(seed) {
  let a = seed >>> 0
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * @param {() => number} next
 * @param {number} lo
 * @param {number} hi - inclusive
 * @returns {number}
 */
function randInt(next, lo, hi) {
  return lo + Math.floor(next() * (hi - lo + 1))
}

/**
 * @template T
 * @param {() => number} next
 * @param {T[]} list
 * @returns {T}
 */
function pick(next, list) {
  return list[Math.floor(next() * list.length)]
}

/**
 * @param {number} v
 * @param {number} lo
 * @param {number} hi
 * @returns {number}
 */
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * Distance as the eye reads it, not as the grid stores it. See Y_SCALE.
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number}
 */
function vdist(ax, ay, bx, by) {
  const dx = ax - bx
  const dy = (ay - by) * Y_SCALE
  return Math.sqrt(dx * dx + dy * dy)
}

/**
 * Square collision distance for actor hitboxes. Unlike zone distance this is
 * gameplay geometry: one vertical tile and one horizontal tile are equal.
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number}
 */
function hitdist(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by))
}

function segmentDistance(x, y, ax, ay, bx, by) {
  const vx = bx - ax
  const vy = by - ay
  const length = vx * vx + vy * vy
  const amount = length ? clamp(((x - ax) * vx + (y - ay) * vy) / length, 0, 1) : 0
  return Math.hypot(x - (ax + vx * amount), (y - (ay + vy * amount)) * Y_SCALE)
}

/** Authored landscape bands laid over deterministic noise. */
function fieldGroundAt(field, wx, wy) {
  const cross = { x: 66, y: field.gate.y }
  const roadDistance = Math.min(
    segmentDistance(wx, wy, field.gate.x, field.gate.y, cross.x, cross.y),
    segmentDistance(wx, wy, cross.x, cross.y, field.noxGate.x, field.noxGate.y),
    segmentDistance(wx, wy, cross.x, cross.y, field.worldBossPortal.x, field.worldBossPortal.y),
    segmentDistance(wx, wy, cross.x, cross.y, field.dungeonEntrance.x, field.dungeonEntrance.y),
    ...BARBARIAN_SETTLEMENTS.map((settlement) =>
      segmentDistance(wx, wy, settlement.x, field.gate.y, settlement.x, settlement.y)
    )
  )
  if (roadDistance <= 1.35) return (wx + wy) % 11 === 0 ? '%' : ':'
  if (roadDistance <= 2.4) return (wx * 3 + wy) % 7 === 0 ? ',' : ' '

  const noise = (wx * 17 + wy * 31 + wx * wy * 3) % 97
  const zone = zoneAt(field.gate, wx, wy)
  const ground = CONTENT.zones[zone].ground

  // Irregular enclosed fields and ridge-and-furrow remain strongest near RUNA.
  if (wx > 18 && wx < 75 && wy > 5 && wy < field.height - 5) {
    const boundary = [8, 17, 33, 41].some((line) => Math.abs(wy - line) === 0)
    if (boundary && wx % 6 !== 0) return '"'
    if ((wx + Math.floor(wy / 3)) % 9 === 0) return ','
    if ((wx * 5 + wy) % 29 === 0) return '*'
    return noise % 11 === 0 ? ground : ' '
  }

  // Small wooded clearings break the middle distance into memorable regions.
  for (const grove of [
    { x: 82, y: 9, rx: 15, ry: 5 },
    { x: 82, y: 36, rx: 13, ry: 5 }
  ]) {
    const dx = (wx - grove.x) / grove.rx
    const dy = (wy - grove.y) / grove.ry
    if (dx * dx + dy * dy < 1) {
      if (noise % 11 === 0) return '*'
      return noise % 7 === 0 ? '"' : ' '
    }
  }

  // The eastern yermo reads as worn, stony ground before the NOX frontier.
  if (wx > 96) {
    if (noise === 0 || noise === 37 || noise === 71) return 'o'
    if (noise % 13 === 0) return ','
    return noise % 29 === 0 ? '%' : ' '
  }

  if (noise === 0 || noise === 37) return 'o'
  if (zone === 0 && (noise === 11 || noise === 53)) return '*'
  if (zone === 0 && noise % 23 === 0) return '"'
  if (zone > 0 && noise % 19 === 0) return ','
  return noise % 17 === 0 ? ground : ' '
}

/**
 * Which difficulty ring a cell falls in. Anything past the last band belongs to
 * the last band, so the map can grow without the zone table having to.
 * @param {{x: number, y: number}} gate
 * @param {number} x
 * @param {number} y
 * @returns {number} index into CONTENT.zones
 */
function zoneAt(gate, x, y) {
  const d = vdist(x, y, gate.x, gate.y)
  for (let i = 0; i < CONTENT.zones.length; i++) {
    if (d <= CONTENT.zones[i].until) return i
  }
  return CONTENT.zones.length - 1
}

/**
 * Which foes live in a ring.
 *
 * A foe declares the ring it belongs to and the ring never declares its foes,
 * so shipping a new enemy over the air is still a pure data update: give it
 * `zone: 2` and it starts appearing there without the field being rebuilt. A
 * ring nobody claims falls back inward rather than spawning nothing, which is
 * what keeps a half-finished content update from producing an empty map.
 *
 * @param {number} index
 * @returns {object[]}
 */
function poolFor(index) {
  const all = Object.keys(CONTENT.foes).map((k) => CONTENT.foes[k])
  for (let i = index; i >= 0; i--) {
    const tier = all.filter((f) => (f.zone || 0) === i)
    if (tier.length) return tier
  }
  return all
}

/**
 * Ticks between drift steps for a kind of foe. Slower foes shuffle less often,
 * which is what makes a golem read as a hazard you can walk around and a
 * mosquito read as something that finds you.
 * @param {object} def
 * @returns {number}
 */
function driftTicks(def) {
  const speed = (def.stats && def.stats.speed) || 0.1
  return clamp(Math.round(FIELD.wander * (0.25 / speed)), FIELD.wanderMin, FIELD.wanderMax)
}

class Field {
  /**
   * @param {object} [opts]
   * @param {number} [opts.seed] - same seed, same field
   * @param {number} [opts.width]
   * @param {number} [opts.height]
   * @param {string} [opts.script] - the player's script source
   * @param {object} [opts.player] - persistent Player or snapshot to mirror
   */
  constructor(opts = {}) {
    this.seed = opts.seed ?? 1
    this.mode = 'field'
    this.width = opts.width ?? FIELD.width
    this.height = opts.height ?? FIELD.height

    /** RUNA and NOX occupy opposite edges of the meadow. */
    this.gate = { x: 0, y: Math.floor(this.height / 2) }
    this.noxGate = { x: this.width - 1, y: Math.floor(this.height / 2) + 2 }
    /** The crypt occupies the southern interior, well before NOX's border. */
    this.dungeonEntrance = { x: Math.floor(this.width * 0.55), y: this.height - 5 }
    /** The Colossus portal stands in the north-central yermo, apart from NOX. */
    this.worldBossPortal = { x: Math.floor(this.width * 0.7), y: 12 }
    this.guides = FIELD_GUIDES.map((guide) => ({ ...guide }))
    const clearedSettlements = new Set(
      Array.isArray(opts.clearedSettlements) ? opts.clearedSettlements.map(String) : []
    )
    this.settlements = BARBARIAN_SETTLEMENTS.filter(
      (settlement) => !clearedSettlements.has(settlement.id)
    ).map((settlement) => ({ ...settlement, roster: settlement.roster.slice() }))
    this.clearedSettlements = clearedSettlements

    this.rng = makeRng(this.seed)
    this.drift = makeRng((this.seed ^ 0x9e3779b9) >>> 0)

    this.time = 0
    this.foes = []
    this.combat = null
    this.graceUntil = 0
    /** L6: cuando puede volver a pegarle al jefe mundial, en este reloj. */
    this.strikeReadyAt = 0
    this.strikeCooldown = 0
    /** Transcript of the fight that just ended, kept for the hud to show. */
    this.lastFight = null
    /** Recent one-line notices for the hud. */
    this.news = []

    this.nodes = []
    this.scriptErrors = []
    // Separate from the excursion snapshot: scripts may only wield inventory.
    this.owner = opts.player && typeof opts.player.owns === 'function' ? opts.player : null

    const supplied =
      opts.player && typeof opts.player.snapshot === 'function'
        ? opts.player.snapshot()
        : opts.player || {}
    // Quien sale de NOX aparece junto al porton oriental; el resto, junto al
    // de RUNA.
    const fromNox = opts.arrival === 'nox'
    this.player = {
      x: fromNox ? this.noxGate.x - 1 : this.gate.x + 1,
      y: fromNox ? this.noxGate.y : this.gate.y,
      hp: Number.isFinite(Number(supplied.hp)) ? Number(supplied.hp) : HERO.hp,
      maxhp: Number.isFinite(Number(supplied.maxhp)) ? Number(supplied.maxhp) : HERO.hp,
      potions: Number.isFinite(Number(supplied.potions)) ? Number(supplied.potions) : HERO.potions,
      gold: Number.isFinite(Number(supplied.gold)) ? Number(supplied.gold) : 0,
      xp: Number.isFinite(Number(supplied.xp)) ? Number(supplied.xp) : 0,
      kills: 0,
      deaths: 0
    }
    // The Colossus no longer shares the meadow. Its independent volcanic arena
    // owns the WorldBossEvent; this field only owns the portal that leads there.
    this.boss = null

    if (opts.script !== undefined) this.setScript(opts.script)
    this.populate()
    // Los aventureros (lib/patrullas.js) andan solo por la pradera: en los demas
    // campos los monstruos son contados y pertenecen a una mision. Llevan su
    // propio azar, asi el mapa y los monstruos salen iguales con ellos o sin ellos.
    const patrols = new.target === Field && opts.adventurers !== false
    this.patrols = patrols ? new Patrullas(this, makeRng((this.seed ^ 0x51ed270b) >>> 0)) : null
  }

  /**
   * Install the player's script. Parse errors are kept rather than thrown: a
   * broken script has to leave the player standing in the field able to walk
   * home, not crash the game they were editing it from.
   * @param {string} source
   * @returns {object[]} parse errors, empty when the script is clean
   */
  setScript(source) {
    const out = parse(source)
    this.nodes = out.nodes
    this.scriptErrors = out.errors
    return this.scriptErrors
  }

  /** Fill every ring with its quota of foes. */
  populate() {
    let id = 0
    for (let z = 0; z < CONTENT.zones.length; z++) {
      for (let n = 0; n < CONTENT.zones[z].foes; n++) {
        const spot = this.findSpot(z)
        if (!spot) continue
        this.foes.push(this.makeFoe(id++, z, spot))
      }
    }
  }

  /**
   * A free cell inside a ring, by rejection sampling.
   *
   * Sampling beats solving for the ring analytically: the bands are defined in
   * visual cells against a rectangle the player can resize, so the shape of a
   * ring is not something worth deriving. Bounded attempts, and a ring that
   * cannot be filled just holds fewer foes.
   *
   * @param {number} z
   * @returns {{x: number, y: number} | null}
   */
  findSpot(z) {
    for (let tries = 0; tries < 400; tries++) {
      const x = randInt(this.rng, 1, this.width - 2)
      const y = randInt(this.rng, 1, this.height - 2)
      if (zoneAt(this.gate, x, y) !== z) continue
      if (vdist(x, y, this.gate.x, this.gate.y) < FIELD.safe) continue
      if (insideKingdomGateClearing(this.gate, x, y)) continue
      if (insideKingdomGateClearing(this.noxGate, x, y)) continue
      if (this.boss && this.boss.occupies(x, y)) continue
      if (this.guideAt(x, y, 3)) continue
      if (this.settlementAt(x, y, BARBARIAN_SETTLEMENT_CLEARANCE)) continue
      if (hitdist(x, y, this.dungeonEntrance.x, this.dungeonEntrance.y) < DUNGEON_CLEARANCE) {
        continue
      }
      if (
        hitdist(x, y, this.worldBossPortal.x, this.worldBossPortal.y) < WORLD_BOSS_PORTAL_CLEARANCE
      ) {
        continue
      }
      if (this.foeAt(x, y)) continue
      return { x, y }
    }
    return null
  }

  /**
   * @param {number} id
   * @param {number} z
   * @param {{x: number, y: number}} spot
   * @returns {object}
   */
  makeFoe(id, z, spot) {
    const def = pick(this.rng, poolFor(z))
    return {
      id,
      kind: def.id,
      zone: z,
      x: spot.x,
      y: spot.y,
      /** Drift is measured from here, so a foe cannot wander out of its ring. */
      home: { x: spot.x, y: spot.y },
      dead: false,
      /** El aventurero que lo esta peleando: nadie mas lo toca. */
      taken: null,
      respawnAt: 0,
      nextStep: this.time + randInt(this.drift, 1, driftTicks(def))
    }
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {object} [ignore]
   * @returns {object | null}
   */
  foeAt(x, y, ignore) {
    for (const f of this.foes) {
      if (f.dead || f === ignore) continue
      if (f.x === x && f.y === y) return f
    }
    return null
  }

  guideAt(x, y, range = 0) {
    return (
      this.guides.find(
        (guide) => Math.max(Math.abs(guide.x - x), Math.abs(guide.y - y)) <= range
      ) || null
    )
  }

  /** Con quien se puede hablar cerca de una celda: una guia o un aventurero. */
  personNear(x, y, range = 2) {
    const guide = this.guideAt(x, y, range)
    const one = this.patrols && this.patrols.near(x, y, range)
    if (!guide || !one) return guide || one || null
    const far = Math.max(Math.abs(guide.x - x), Math.abs(guide.y - y))
    // El que esta de paso no le gana a la guia.
    return one.passing || far <= one.distance ? guide : one
  }

  settlementAt(x, y, range = 0) {
    return (
      this.settlements.find(
        (settlement) => Math.max(Math.abs(settlement.x - x), Math.abs(settlement.y - y)) <= range
      ) || null
    )
  }

  settlementStructureAt(x, y) {
    for (const settlement of this.settlements) {
      const art = barbarianSettlementArt(settlement.name)
      const entryRow = art.findIndex((line) => line.includes('J'))
      const entryCol = art[entryRow].indexOf('J')
      const sy = y - (settlement.y - entryRow)
      if (sy < 0 || sy >= art.length) continue
      const sx = x - (settlement.x - entryCol)
      if (sx < 0 || sx >= art[sy].length || art[sy][sx] === ' ') continue
      // The gate: the facade below the J is open, so the entrance can be walked
      // into from the meadow instead of being sealed by its own threshold.
      if (sx === entryCol && sy > entryRow) continue
      return { settlement, glyph: art[sy][sx] }
    }
    return null
  }

  clearSettlement(id) {
    const campId = String(id || '')
    const before = this.settlements.length
    this.settlements = this.settlements.filter((settlement) => settlement.id !== campId)
    if (before !== this.settlements.length) this.clearedSettlements.add(campId)
    return before !== this.settlements.length
  }

  /**
   * Hablar con quien este cerca. `words` es la partida: lo que dice una guia ahora
   * (`line`) y lo que un aventurero suma a sus consejos (`asides`).
   */
  interact(words = null) {
    const near = this.personNear(this.player.x, this.player.y)
    const crew = !!near && near.kind === 'adventurer'
    const who = crew ? this.patrols.talk(near.id, null, words ? words.asides(near.id) : []) : near
    if (!who) return [{ type: 'field-empty', text: 'no hay nadie cerca con quien hablar' }]
    const line = words && !crew ? words.line(who) : who.line
    return [{ type: 'field-guide', id: who.id, line, text: `${who.name}, ${who.role}: ${line}` }]
  }

  /**
   * Walk one step. Refused while a fight is live: the point of the two layers
   * is that during combat the player's only input is the script they already
   * wrote, so letting the arrows work here would quietly undo the whole design.
   *
   * @param {number} dx
   * @param {number} dy
   * @returns {object[]} events
   */
  walk(dx, dy) {
    if (this.combat) return [{ type: 'busy' }]

    const nx = clamp(this.player.x + Math.sign(dx), 0, this.width - 1)
    const ny = clamp(this.player.y + Math.sign(dy), 0, this.height - 1)
    if (nx === this.player.x && ny === this.player.y) return []

    // Actors never occupy the same logical tile. Pushing into a monster is an
    // attack input against its hitbox, not movement through its sprite.
    const blocker = this.foeAt(nx, ny)
    if (blocker) {
      const events = []
      // El que pelea un aventurero es suyo.
      const owner = blocker.taken && this.patrols ? this.patrols.claim(blocker) : null
      if (owner) return [{ type: 'foe-taken', text: `${owner.name} esta peleando con ese` }]
      this.startFight(blocker, FIELD.hitbox, events)
      return events
    }

    const guide = this.guideAt(nx, ny) || (this.patrols && this.patrols.standing(nx, ny))
    if (guide) {
      return [{ type: 'field-guide', text: `${guide.name}, ${guide.role}. pulsa e para hablar` }]
    }

    const settlement = this.settlementAt(nx, ny)
    if (settlement) {
      this.player.x = nx
      this.player.y = ny
      return [
        {
          type: 'barbarian-enter',
          campId: settlement.id,
          text: `entras al asentamiento ${settlement.name}`
        }
      ]
    }

    const structure = this.settlementStructureAt(nx, ny)
    if (structure) {
      return [{ type: 'barbarian-wall', text: 'la empalizada bloquea el paso; busca la puerta J' }]
    }

    if (this.boss && this.boss.occupies(nx, ny)) {
      return [{ type: 'boss-blocked', text: 'el cuerpo del Coloso bloquea el paso; pulsa f' }]
    }

    this.player.x = nx
    this.player.y = ny

    if (nx === this.gate.x && ny === this.gate.y) return [{ type: 'town' }]
    if (nx === this.noxGate.x && ny === this.noxGate.y) return [{ type: 'nox' }]
    if (nx === this.dungeonEntrance.x && ny === this.dungeonEntrance.y) {
      return [{ type: 'dungeon-enter' }]
    }
    if (nx === this.worldBossPortal.x && ny === this.worldBossPortal.y) {
      return [{ type: 'boss-enter' }]
    }
    const events = []
    if (this.boss) events.push(...this.boss.touch(this.player, this.time))
    if (events.some((event) => event.type === 'boss-death')) return events
    this.hunt(events)
    return events
  }

  /**
   * Advance the field one tick. The caller runs this at world.js's TPS so that
   * one field tick is one combat tick and the two clocks cannot drift.
   * @returns {object[]} events: aggro, win, death, flee, respawn
   */
  tick() {
    const events = []
    this.time++

    if (this.combat) {
      this.stepFight(events)
      return events
    }

    this.wander(events)
    if (!this.combat && this.patrols) this.patrols.tick(events)
    if (!this.combat && this.boss) events.push(...this.boss.tick(this.player, this.time))
    return events
  }

  /**
   * L5 (docs/combate.md): el heroe se va de la pelea. World.retreat() decide si
   * el monstruo le pega al irse; si queda en pie, retrocede
   * COMBAT_RULES.retreatStep celdas y nada lo ataca por contacto durante
   * retreatGrace ticks.
   * @returns {object[]} events
   */
  retreat() {
    const c = this.combat
    if (!c) return []
    const events = []
    const w = c.world
    w.retreat()
    for (let i = c.logCursor; i < w.log.length; i++) this.say(w.log[i].text)
    c.logCursor = w.log.length
    if (w.over !== RETREAT) {
      this.endFight(events)
      return events
    }
    const foe = c.foe
    this.endFight(events, RETREAT)
    this.stepAway(foe, COMBAT_RULES.retreatStep)
    this.graceUntil = Math.max(this.graceUntil, this.time + COMBAT_RULES.retreatGrace)
    return events
  }

  /**
   * Alejarse de un monstruo de a una celda libre, sin atravesar nada ni pisar
   * una puerta: primero derecho hacia atras, despues a los costados.
   * @param {{x: number, y: number}} foe
   * @param {number} steps
   */
  stepAway(foe, steps) {
    for (let s = 0; s < steps; s++) {
      const dx = Math.sign(this.player.x - foe.x) || -1
      const dy = Math.sign(this.player.y - foe.y)
      const tries = [
        [dx, dy],
        [dx, 0],
        [0, dy || 1],
        [0, -(dy || 1)]
      ]
      const next = tries
        .map(([sx, sy]) => ({ x: this.player.x + sx, y: this.player.y + sy }))
        .find((cell) => this.canStand(cell.x, cell.y))
      if (!next) return
      this.player.x = next.x
      this.player.y = next.y
    }
  }

  /**
   * Una celda donde se puede dejar al heroe sin caminar: dentro del mapa,
   * libre y que no sea una puerta que se dispara al pisarla.
   * @param {number} x
   * @param {number} y
   * @returns {boolean}
   */
  canStand(x, y) {
    if (x < 1 || y < 1 || x > this.width - 2 || y > this.height - 2) return false
    if (this.foeAt(x, y) || this.guideAt(x, y)) return false
    if (this.settlementAt(x, y) || this.settlementStructureAt(x, y)) return false
    if (this.boss && this.boss.occupies(x, y)) return false
    const doors = [this.gate, this.noxGate, this.dungeonEntrance, this.worldBossPortal]
    return !doors.some((door) => door && door.x === x && door.y === y)
  }

  /**
   * Strike the world boss without entering the one-on-one combat state.
   *
   * L6 (docs/combate.md): `attack.cooldown` es la recarga del arma en el reloj
   * de este campo. Un golpe que pega la empieza y, hasta que termina, otra
   * tecla no hace nada (`boss-cooldown`, sin linea en el registro).
   */
  attackBoss(attack = {}) {
    if (this.combat || !this.boss) return [{ type: 'busy' }]
    const wait = this.strikeReadyAt - this.time
    if (wait > 0) return [{ type: 'boss-cooldown', readyIn: wait }]
    const events = this.boss.strike(this.player, attack, this.time)
    const cooldown = Math.max(0, Math.floor(Number(attack.cooldown) || 0))
    if (cooldown && events.some((event) => event.type === 'boss-damaged')) {
      this.strikeReadyAt = this.time + cooldown
      this.strikeCooldown = cooldown
    }
    return events
  }

  /** Lo que le falta a la recarga del heroe contra el jefe, para las vistas. */
  strikeCharge() {
    return {
      left: Math.max(0, this.strikeReadyAt - this.time),
      max: Math.max(1, this.strikeCooldown || 1)
    }
  }

  /**
   * Foes shuffle and corpses come back.
   * @param {object[]} events
   */
  wander(events) {
    for (const f of this.foes) {
      if (f.dead) {
        if (this.time >= f.respawnAt) this.revive(f, events)
        continue
      }
      if (f.taken || this.time < f.nextStep) continue

      const def = CONTENT.foes[f.kind]
      f.nextStep = this.time + driftTicks(def)

      const nx = clamp(f.x + randInt(this.drift, -1, 1), 1, this.width - 2)
      const ny = clamp(f.y + randInt(this.drift, -1, 1), 1, this.height - 2)
      const zone = CONTENT.zones[f.zone]

      // Four fences, and all four matter. The leash keeps a foe near where
      // the seed put it, so the map a player learned stays learnable. The zone
      // check stops the far ring from leaking its monsters into the near one,
      // which would make difficulty-by-distance a lie. The safe radius keeps
      // anything from parking on the town doorstep. Actor occupancy keeps a
      // moving monster beside the player instead of drawing both on one cell.
      if (vdist(nx, ny, f.home.x, f.home.y) > zone.leash) continue
      if (zoneAt(this.gate, nx, ny) !== f.zone) continue
      if (vdist(nx, ny, this.gate.x, this.gate.y) < FIELD.safe) continue
      if (insideKingdomGateClearing(this.gate, nx, ny)) continue
      if (insideKingdomGateClearing(this.noxGate, nx, ny)) continue
      if (this.boss && this.boss.occupies(nx, ny)) continue
      if (this.guideAt(nx, ny, 3)) continue
      if (this.settlementAt(nx, ny, BARBARIAN_SETTLEMENT_CLEARANCE)) continue
      if (hitdist(nx, ny, this.dungeonEntrance.x, this.dungeonEntrance.y) < DUNGEON_CLEARANCE) {
        continue
      }
      if (
        hitdist(nx, ny, this.worldBossPortal.x, this.worldBossPortal.y) <
        WORLD_BOSS_PORTAL_CLEARANCE
      ) {
        continue
      }
      if (this.foeAt(nx, ny, f)) continue

      if (nx === this.player.x && ny === this.player.y) {
        this.startFight(f, FIELD.hitbox, events)
        return
      }

      f.x = nx
      f.y = ny
    }

    // A patrol is allowed to touch the hitbox now. This is not a random
    // encounter: the two actors are visibly adjacent on the same map.
    this.hunt(events)
  }

  /**
   * Bring a dead foe back at its home cell, re-rolled from its ring's pool so
   * the same patch of grass is not the same fight forever.
   * @param {object} f
   * @param {object[]} events
   */
  revive(f, events) {
    const def = pick(this.rng, poolFor(f.zone))
    f.kind = def.id
    f.x = f.home.x
    f.y = f.home.y
    f.dead = false
    f.taken = null
    f.respawnAt = 0
    f.nextStep = this.time + randInt(this.drift, 1, driftTicks(def))
    events.push({ type: 'respawn', id: f.id, kind: f.kind, zone: f.zone })
  }

  /**
   * Does any visible hitbox touch the player after movement. The nearest one
   * wins, so walking between two foes engages the one actually contacted.
   * @param {object[]} events
   */
  hunt(events) {
    if (this.time < this.graceUntil) return

    let best = null
    let bestDist = Infinity

    for (const f of this.foes) {
      if (f.dead || f.taken) continue
      const d = hitdist(f.x, f.y, this.player.x, this.player.y)
      if (d > FIELD.hitbox || d >= bestDist) continue
      best = f
      bestDist = d
    }

    if (best) this.startFight(best, bestDist, events)
  }

  /**
   * Hand control to the script.
   *
   * The player is lent to the World rather than rebuilt inside it: hp carries
   * in from the last fight and potions carry in from the shop, so walking out
   * hurt is a real state and going home to heal is a real decision.
   *
   * The opening distance is the distance you were spotted at, mapped onto the
   * arena. Sneaking up on something means the fight starts inside sword range,
   * and blundering into aggro from the edge means it starts at full range. That
   * is the one place where how the player walks feeds into how the script has
   * to read, and it is worth the four lines.
   *
   * @param {object} f
   * @param {number} dist - visual cells at the moment of aggro
   * @param {object[]} events
   */
  startFight(f, dist, events) {
    const def = CONTENT.foes[f.kind]
    const world = new World(f.kind)

    world.hero.base.hp = this.player.maxhp
    world.hero.hp = this.player.hp
    world.potions = this.player.potions

    // Contact on the field is contact in the simulation too. Mapping the old
    // aggro radius into an arena made adjacent sprites begin several metres
    // apart and contradicted what the player could see.
    world.foe.x = clamp(Math.round(dist), 1, ARENA)

    this.combat = {
      world,
      foe: f,
      startedAt: this.time,
      lastSay: '',
      lastProblem: '',
      logCursor: 0
    }
    this.say(`${def.name} te corta el paso: ataca con f o espacio`)
    events.push({ type: 'contact', id: f.id, kind: f.kind, zone: f.zone, dist: Math.round(dist) })
  }

  /**
   * One tick of the fight: read the world, run the script over it, fold the
   * commands in, step. The script is re-read every tick by design, so a player
   * editing the file mid-fight sees the change land on the next frame.
   * @param {object[]} events
   */
  stepFight(events) {
    const c = this.combat
    const w = c.world

    const view = w.snapshot()
    const out = run(this.nodes, view)
    const gated = this.owner
      ? ownedOnly(this.owner, out.actions)
      : { actions: out.actions, problems: [] }
    const problems = [...gated.problems, ...w.readIntent(gated.actions)]

    // The script speaks 30 times a second. Only the change is news, otherwise
    // one `> hp @hp@` line buries the combat log in a second flat.
    const said = out.says.join(' | ')
    if (said && said !== c.lastSay) {
      for (const s of out.says) w.say(s)
      c.lastSay = said
    }
    if (problems.length && problems[0] !== c.lastProblem) {
      w.say(problems[0])
      c.lastProblem = problems[0]
    }

    w.applyIntent()
    w.step()

    // The arena used to be the only place that exposed this transcript. With
    // combat staying on the field, copy each new exchange into field news so
    // the normal log reports who hit whom and for how much.
    for (let i = c.logCursor; i < w.log.length; i++) this.say(w.log[i].text)
    c.logCursor = w.log.length

    if (w.over) this.endFight(events)
    else if (this.time - c.startedAt > FIELD.fightCap) this.endFight(events, 'huyeron')
  }

  /**
   * Settle up and give the player back their arrows.
   * @param {object[]} events
   * @param {string} [reason] - set when the fight timed out instead of ending
   */
  endFight(events, reason) {
    const c = this.combat
    const w = c.world
    const def = CONTENT.foes[c.foe.kind]
    const zone = CONTENT.zones[c.foe.zone]

    this.player.hp = Math.max(0, Math.ceil(w.hero.hp))
    this.player.potions = w.potions
    /**
     * The fight's log outlives the fight. The player has just watched a rule
     * they wrote win or lose and the first thing they will do is go read why,
     * so throwing the transcript away with the World would be throwing away the
     * only feedback the game gives.
     */
    this.lastFight = { kind: c.foe.kind, over: reason || w.over, log: w.log.slice() }
    this.combat = null
    this.graceUntil = this.time + FIELD.grace

    if (reason) {
      // La retirada ya la conto World.retreat() en el registro.
      if (reason !== RETREAT) this.say(`el ${def.name} pierde interes`)
      events.push({ type: 'flee', kind: def.id, reason })
      return
    }

    if (w.over === 'ganaste') {
      const gold = randInt(this.rng, def.drop.gold[0], def.drop.gold[1])
      const xp = def.drop.xp

      this.player.gold += gold
      this.player.xp += xp
      this.player.kills++

      c.foe.dead = true
      c.foe.respawnAt = this.time + zone.respawn

      // The amounts travel in the event and are announced by whoever banks
      // them. Saying them here meant the field narrated a payout it does not
      // pay: these numbers land on the excursion's own throwaway sheet, while
      // the gold the player keeps is credited later by settle(). The log said
      // `+5 oro` and the purse went up by 12, every single kill.
      events.push({ type: 'win', id: c.foe.id, kind: def.id, gold, xp, respawnIn: zone.respawn })
      return
    }

    // Death is cheap on purpose. The cost of losing is the walk back, which is
    // time to think about the rule that lost, and that is the only thing this
    // game wants the player doing.
    this.player.deaths++
    this.player.hp = this.player.maxhp
    this.player.x = this.gate.x + 1
    this.player.y = this.gate.y
    // Not announced here either, and for the same reason: waking up in the
    // church is something settle() decides, not the field. Both layers used to
    // say it and the log printed two near identical lines, one under the other.
    events.push({ type: 'death', kind: def.id })
  }

  /**
   * @param {string} text
   */
  say(text) {
    this.news.push({ time: this.time, text })
    if (this.news.length > 40) this.news.shift()
  }

  /** @returns {object} the current ring the player is standing in */
  get zone() {
    return CONTENT.zones[zoneAt(this.gate, this.player.x, this.player.y)]
  }

  /**
   * Everything a view needs and nothing it can write through.
   * @returns {object}
   */
  snapshot() {
    const w = this.combat && this.combat.world
    return {
      time: this.time,
      width: this.width,
      height: this.height,
      gate: { ...this.gate },
      noxGate: { ...this.noxGate },
      dungeonEntrance: { ...this.dungeonEntrance },
      worldBossPortal: { ...this.worldBossPortal },
      guides: this.guides.map((guide) => ({ ...guide })),
      people: this.patrols ? this.patrols.people() : null,
      settlements: this.settlements.map((settlement) => ({
        id: settlement.id,
        name: settlement.name,
        x: settlement.x,
        y: settlement.y,
        reward: settlement.reward
      })),
      clearedSettlements: [...this.clearedSettlements],
      mode: 'field',
      player: { ...this.player },
      zone: this.zone.name,
      fighting: !!this.combat,
      combat: w ? { ...w.snapshot(), over: w.over, log: w.log.slice(-8) } : null,
      boss: this.boss ? this.boss.snapshot() : null,
      foes: this.foes
        .filter((f) => !f.dead)
        .map((f) => {
          const active = this.combat && this.combat.foe === f
          const def = CONTENT.foes[f.kind]
          return {
            id: f.id,
            kind: f.kind,
            zone: f.zone,
            x: f.x,
            y: f.y,
            glyph: def.glyph,
            name: def.name,
            active,
            taken: f.taken || null,
            hp: active ? Math.max(0, Math.ceil(this.combat.world.foe.hp)) : def.stats.hp,
            maxhp: def.stats.hp
          }
        }),
      news: this.news.slice(-6)
    }
  }

  /**
   * Draw the field into rows of ascii, camera centred on the player.
   *
   * Pure: it reads state and returns strings, which is what makes it safe to
   * call from a bare-tui `view()`. Ascii 128 only, because one character that
   * renders as a box shifts every column after it.
   *
   * @param {number} [cols]
   * @param {number} [rows]
   * @param {boolean} [includeActors] include the one-cell simulation markers
   * @param {Array<{x: number, y: number, glyph: string}>} [marks] celdas que se
   *   pintan sobre el suelo y debajo del arte y los actores (las piedras de viaje)
   * @returns {string[]}
   */
  render(cols, rows, includeActors = true, marks = []) {
    const vw = clamp(cols ?? this.width, 8, this.width)
    const vh = clamp(rows ?? this.height, 4, this.height)
    const camera = bossCamera(
      this.player,
      this.boss && this.boss.snapshot(),
      this.width,
      this.height,
      vw,
      vh
    )
    const { ox, oy } = camera

    const grid = []
    for (let y = 0; y < vh; y++) {
      const row = new Array(vw)
      for (let x = 0; x < vw; x++) {
        const wx = ox + x
        const wy = oy + y
        row[x] = fieldGroundAt(this, wx, wy)
      }
      grid.push(row)
    }

    const put = (x, y, ch) => {
      const gx = x - ox
      const gy = y - oy
      if (gx < 0 || gy < 0 || gx >= vw || gy >= vh) return
      grid[gy][gx] = ch
    }

    const paintAnchoredArt = (point, art, anchorRow, anchorCol, transparentSpaces = true) => {
      for (let sy = 0; sy < art.length; sy++) {
        for (let sx = 0; sx < art[sy].length; sx++) {
          if (transparentSpaces && art[sy][sx] === ' ') continue
          put(point.x + sx - anchorCol, point.y + sy - anchorRow, art[sy][sx])
        }
      }
    }
    // Las marcas van debajo del arte: un porton o la cripta las tapan, el pasto no.
    for (const mark of marks || []) put(mark.x, mark.y, String(mark.glyph || '?')[0])
    paintAnchoredArt(this.gate, RUNA_GATE_ART, 7, 0, false)
    paintAnchoredArt(this.noxGate, NOX_GATE_ART, 7, NOX_GATE_ART[7].lastIndexOf('N'), false)
    paintAnchoredArt({ x: 66, y: this.gate.y }, CROSSROADS_ART, 0, 9, false)
    paintAnchoredArt({ x: 50, y: 33 }, RANGER_POST_ART, 4, 13, false)
    for (const settlement of this.settlements) {
      const art = barbarianSettlementArt(settlement.name)
      const entryRow = art.findIndex((line) => line.includes('J'))
      const entryCol = art[entryRow].indexOf('J')
      paintAnchoredArt(settlement, art, entryRow, entryCol, false)
    }
    // The facade is terrain, not an actor: its empty cells stay transparent and
    // the one X in the artwork is also the exact logical entry tile.
    const doorRow = DUNGEON_ENTRANCE_ART.findIndex((line) => line.includes('X'))
    const doorCol = DUNGEON_ENTRANCE_ART[doorRow].indexOf('X')
    for (let sy = 0; sy < DUNGEON_ENTRANCE_ART.length; sy++) {
      const line = DUNGEON_ENTRANCE_ART[sy]
      for (let sx = 0; sx < line.length; sx++) {
        if (line[sx] === ' ') continue
        put(this.dungeonEntrance.x + sx - doorCol, this.dungeonEntrance.y + sy - doorRow, line[sx])
      }
    }
    const portalRow = WORLD_BOSS_PORTAL_ART.findIndex((line) => line.includes('O'))
    const portalCol = WORLD_BOSS_PORTAL_ART[portalRow].indexOf('O')
    for (let sy = 0; sy < WORLD_BOSS_PORTAL_ART.length; sy++) {
      const line = WORLD_BOSS_PORTAL_ART[sy]
      for (let sx = 0; sx < line.length; sx++) {
        if (line[sx] === ' ') continue
        put(
          this.worldBossPortal.x + sx - portalCol,
          this.worldBossPortal.y + sy - portalRow,
          line[sx]
        )
      }
    }
    const portalPhase =
      WORLD_BOSS_PORTAL_ENERGY[
        Math.floor(this.time / WORLD_BOSS_PORTAL_CADENCE) % WORLD_BOSS_PORTAL_ENERGY.length
      ]
    for (const [dx, dy, ch] of portalPhase) {
      put(this.worldBossPortal.x + dx, this.worldBossPortal.y + dy, ch)
    }
    if (includeActors) {
      const boss = this.boss && this.boss.snapshot()
      if (boss && !boss.defeated) put(boss.x, boss.y, 'W')
      for (const warning of (boss && boss.telegraphs) || []) {
        put(warning.x, warning.y, warning.glyph || '!')
      }
      for (const hazard of (boss && boss.hazards) || []) put(hazard.x, hazard.y, hazard.glyph)
      for (const f of this.foes) {
        if (f.dead) continue
        put(f.x, f.y, CONTENT.foes[f.kind].glyph)
      }
      put(this.player.x, this.player.y, '@')
    }

    return grid.map((row) => row.join(''))
  }
}

module.exports = {
  Field,
  FIELD,
  Y_SCALE,
  HERO,
  DUNGEON_ENTRANCE_ART,
  DUNGEON_CLEARANCE,
  RUNA_GATE_ART,
  NOX_GATE_ART,
  KINGDOM_GATE_CLEARANCE,
  WORLD_BOSS_PORTAL_ART,
  WORLD_BOSS_PORTAL_CLEARANCE,
  WORLD_BOSS_PORTAL_CADENCE,
  FIELD_GUIDES,
  RANGER_POST_ART,
  CROSSROADS_ART,
  BARBARIAN_SETTLEMENTS,
  BARBARIAN_SETTLEMENT_CLEARANCE,
  barbarianSettlementArt,
  fieldGroundAt,
  makeRng,
  randInt,
  vdist,
  hitdist,
  zoneAt,
  poolFor
}
