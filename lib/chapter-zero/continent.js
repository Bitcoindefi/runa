'use strict'

/**
 * Hyperborea: the continent beyond the north wind.
 *
 * Chapter Zero content. A 4096 x 2048 cell continent (one column is one metre,
 * one row is two metres, so roughly 4 x 4 km) that is never stored whole. It is
 * split into 64 x 32 cell chunks, and every chunk is a pure function of the
 * continent seed: noise for terrain, a handful of authored roads and landmarks
 * stamped on top. Only the chunks around the camera live in memory, in a small
 * LRU cache, so the terminal renderer and the browser cost the same whether the
 * map is 4 km or 40.
 *
 * Coordinates are global cell coordinates. A chunk is (floor(x / 64), floor(y / 32)).
 */

const { fbm, rand2, hash2 } = require('./noise.js')
const { WAYSTONES: DISCOVERY_STONES } = require('../discovery.js')
// Reused from the São Paulo version: the Tripo Colossus, already baked to ASCII.
const COLOSSUS_ASCII = require('../../assets/ascii/coloso-field.json')

const HYPERBOREA = Object.freeze({
  id: 'hyperborea',
  width: 4096,
  height: 2048,
  chunkW: 64,
  chunkH: 32,
  /** 'HYPB' */
  seed: 0x48595042,
  /** Chunks kept in memory. A 160 x 50 view touches at most 12. */
  cacheChunks: 64,
  metresPerColumn: 1,
  metresPerRow: 2
})

/**
 * Tiles of the continent. Ids double as hints for the 2.5D renderer. Anything
 * not listed here is solid: an unknown cell is a wall, never a hole.
 */
const TILES = Object.freeze({
  '.': { id: 'snow', name: 'nieve', solid: false },
  ',': { id: 'moss', name: 'musgo helado', solid: false },
  '"': { id: 'tundra', name: 'tundra', solid: false },
  ':': { id: 'road', name: 'camino', solid: false },
  '%': { id: 'cobble', name: 'calzada', solid: false },
  '-': { id: 'ice', name: 'hielo', solid: false },
  '=': { id: 'bridge', name: 'puente', solid: false },
  '~': { id: 'water', name: 'agua helada', solid: true },
  t: { id: 'tree', name: 'un pino', solid: true },
  o: { id: 'rock', name: 'una roca', solid: true },
  '#': { id: 'wall', name: 'un muro', solid: true },
  '|': { id: 'column', name: 'una columna', solid: true },
  '[': { id: 'brick', name: 'ladrillo', solid: true },
  ']': { id: 'brick', name: 'ladrillo', solid: true },
  '/': { id: 'ramp', name: 'la rampa', solid: true },
  '\\': { id: 'ramp', name: 'la rampa', solid: true },
  _: { id: 'ledge', name: 'una cornisa', solid: true },
  "'": { id: 'terrace', name: 'una terraza', solid: true },
  '*': { id: 'shrine', name: 'el santuario', solid: true },
  // The sleeping Colossus: four shades of ice, from its baked ASCII.
  '`': { id: 'statue', name: 'el coloso dormido', solid: true },
  '^': { id: 'statue', name: 'el coloso dormido', solid: true },
  '&': { id: 'statue', name: 'el coloso dormido', solid: true },
  $: { id: 'statue', name: 'el coloso dormido', solid: true },
  W: { id: 'waystone', name: 'una piedra de paso', solid: false, trigger: 'waystone' },
  P: { id: 'portal', name: 'la puerta boreal', solid: false, trigger: 'portal' },
  B: { id: 'door.babel', name: 'la torre de babel', solid: false, trigger: 'babel' }
})

const NOWHERE = Object.freeze({ id: 'nowhere', name: 'el borde del mundo', solid: true })

/** The tower of Babel stands near the middle of the continent. */
const TOWER = Object.freeze({
  x: 2048,
  y: 1000,
  /** Half extents of the base terrace, in cells. */
  halfW: 56,
  halfH: 28,
  tiers: 7,
  /** Each terrace steps in by this much on every side. */
  stepW: 7,
  stepH: 3.5
})
const TOWER_DOOR = Object.freeze({ x: TOWER.x, y: TOWER.y + TOWER.halfH })

/** Where the volcanic ruins' northern gate leads. */
const ARRIVAL = Object.freeze({ x: 1700, y: 1262 })

/**
 * The sleeping Colossus: the São Paulo Tripo Colossus, frozen beside the road
 * to the tower. Its terminal shape is the existing 43 x 13 ASCII frame.
 */
const COLOSSUS = Object.freeze({ x: 1790, y: 1168, width: 43, height: 13 })

/**
 * Waystones: the ones of the shared fast-travel system (lib/discovery.js) whose
 * region is Hyperborea. Passing near one discovers it, E or M opens the same
 * travel list as in the kingdom, and the fog of the continent lives in the
 * same atlas. The first one is the arrival stone.
 */
const WAYSTONES = Object.freeze(DISCOVERY_STONES.filter((stone) => stone.region === 'hyperborea'))

/** People met on the way. Same shape as the meadow's guides. */
const GUIDES = Object.freeze([
  {
    id: 'hermitana',
    name: 'Ilse',
    role: 'ermitana del arribo',
    x: 1722,
    y: 1256,
    line: 'esto es hiperborea, mas alla del viento del norte. la torre se ve desde cualquier parte: segui el camino al noreste'
  },
  {
    id: 'peregrino',
    name: 'Oren',
    role: 'peregrino de la torre',
    x: 2030,
    y: 1050,
    line: 'siete pisos, siete lenguas. cada guardian habla una distinta; solo arriba se vuelven a entender'
  },
  {
    id: 'pescadora',
    name: 'Saga',
    role: 'pescadora del lago',
    x: 2876,
    y: 1446,
    line: 'el hielo aguanta, menos donde el agua respira. al norte, en ultima thule, el mundo se termina'
  }
])

/** Roads, as polylines of cells. The first one is the critical path. */
const ROADS = Object.freeze([
  {
    id: 'camino-de-la-torre',
    points: [ARRIVAL, { x: 1800, y: 1210 }, { x: 1930, y: 1120 }, { x: 2048, y: 1060 }, TOWER_DOOR]
  },
  {
    id: 'camino-de-los-pinos',
    points: [
      { x: 2000, y: 1050 },
      { x: 1700, y: 960 },
      { x: 1420, y: 820 },
      { x: 1180, y: 704 }
    ]
  },
  {
    id: 'camino-del-lago',
    points: [
      { x: 2100, y: 1050 },
      { x: 2420, y: 1180 },
      { x: 2700, y: 1380 },
      { x: 2860, y: 1444 }
    ]
  },
  {
    id: 'camino-de-thule',
    points: [
      { x: 2870, y: 1420 },
      { x: 3100, y: 1000 },
      { x: 3340, y: 660 },
      { x: 3560, y: 384 }
    ]
  },
  {
    id: 'camino-de-los-tumulos',
    points: [ARRIVAL, { x: 1450, y: 1420 }, { x: 1180, y: 1620 }, { x: 980, y: 1764 }]
  }
])

/** A meltwater river from the northern range down into the frozen lake. */
const RIVER = Object.freeze([
  { x: 2380, y: 220 },
  { x: 2520, y: 600 },
  { x: 2640, y: 1000 },
  { x: 2800, y: 1300 },
  { x: 2900, y: 1470 }
])

const LAKE = Object.freeze({ x: 2980, y: 1520, rx: 150, ry: 56 })

/** Ground near these points is kept clear of trees and boulders. */
const CLEARINGS = [
  { ...ARRIVAL, r: 18 },
  { x: COLOSSUS.x + 21, y: COLOSSUS.y + 6, r: 34 },
  { ...TOWER_DOOR, r: 30 },
  ...WAYSTONES.map((w) => ({ x: w.x, y: w.y, r: 10 })),
  ...GUIDES.map((g) => ({ x: g.x, y: g.y, r: 6 }))
]

// --- Stamps: authored ascii laid over the terrain --------------------------

const PORTAL_ART = [
  '  _______  ',
  ' /#######\\ ',
  '|#  ***  #|',
  '|# *   * #|',
  '|#   P   #|',
  ' \\_     _/ '
]

const WAYSTONE_ART = [' _ ', '|*|', '|W|']

const BOREAS_TEMPLE_ART = [
  '  _   _   _   _   _  ',
  ' | | | | |#| | | | | ',
  ' | |   | | | |   | | ',
  '#####   #######  ####',
  '#   *               #',
  '#                   #',
  '####  ###   ####  ###'
]

const BARROW_ART = ['   ___   ', ' _/ o \\_ ', '/  ___  \\', '##/   \\##']

/** Top-down art of the tower of Babel: seven terraces and a spiral ramp. */
function towerArt() {
  const w = TOWER.halfW * 2 + 1
  const h = TOWER.halfH * 2 + 1
  const grid = Array.from({ length: h }, () => new Array(w).fill(' '))
  for (let tier = 0; tier < TOWER.tiers; tier++) {
    const left = Math.round(tier * TOWER.stepW)
    const top = Math.round(tier * TOWER.stepH)
    const right = w - 1 - left
    const bottom = h - 1 - top
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const edge = y === top || y === bottom || x === left || x === right
        if (edge) grid[y][x] = y === top || y === bottom ? '_' : '|'
        // A brick course just inside each terrace edge, a lighter fill inside.
        else if (y === top + 1 || y === bottom - 1 || x === left + 1 || x === right - 1) {
          grid[y][x] = (x + y) % 2 ? '[' : ']'
        } else grid[y][x] = "'"
      }
    }
  }
  // The spiral ramp: one diagonal per terrace, turning clockwise.
  for (let tier = 0; tier < TOWER.tiers - 1; tier++) {
    const left = Math.round(tier * TOWER.stepW) + 1
    const top = Math.round(tier * TOWER.stepH) + 1
    const right = w - 2 - Math.round(tier * TOWER.stepW)
    const bottom = h - 2 - Math.round(tier * TOWER.stepH)
    const side = tier % 4
    for (let i = 0; i < 5; i++) {
      if (side === 0 && bottom - i > top) grid[bottom - i][right - i * 2] = '/'
      if (side === 1 && top + i < bottom) grid[top + i][right - i * 2] = '\\'
      if (side === 2 && top + i < bottom) grid[top + i][left + i * 2] = '/'
      if (side === 3 && bottom - i > top) grid[bottom - i][left + i * 2] = '\\'
    }
  }
  // The shrine on the summit.
  const cx = TOWER.halfW
  const cy = TOWER.halfH
  for (const [dx, dy] of [
    [-2, 0],
    [-1, 0],
    [0, 0],
    [1, 0],
    [2, 0],
    [0, -1],
    [0, 1]
  ]) {
    grid[cy + dy][cx + dx] = '*'
  }
  grid[h - 1][cx] = 'B'
  return grid.map((row) => row.join(''))
}

/** The baked frame, with its shading ramp folded into four solid ice tiles. */
function colossusArt() {
  const frame = COLOSSUS_ASCII.variants[0].frames[6]
  const shade = {
    '.': '`',
    ':': '`',
    '-': '^',
    '=': '^',
    '+': '&',
    '*': '&',
    '#': '$',
    '%': '$',
    '@': '$'
  }
  return frame.map((row) => [...row].map((ch) => shade[ch] || ' ').join(''))
}

const STAMPS = Object.freeze([
  { id: 'colossus', x: COLOSSUS.x, y: COLOSSUS.y, rows: colossusArt() },
  { id: 'tower', x: TOWER.x - TOWER.halfW, y: TOWER.y - TOWER.halfH, rows: towerArt() },
  {
    id: 'portal',
    x: ARRIVAL.x - PORTAL_ART[4].indexOf('P'),
    y: ARRIVAL.y - 4,
    rows: PORTAL_ART
  },
  { id: 'boreas-temple', x: 1160, y: 660, rows: BOREAS_TEMPLE_ART },
  { id: 'barrow-1', x: 950, y: 1730, rows: BARROW_ART },
  { id: 'barrow-2', x: 1010, y: 1790, rows: BARROW_ART },
  ...WAYSTONES.map((w) => ({ id: 'waystone-' + w.id, x: w.x - 1, y: w.y - 2, rows: WAYSTONE_ART }))
])

// --- Geometry helpers -------------------------------------------------------

/** Distance from a cell to a segment, in visual cells (a row counts double). */
function segmentDistance(px, py, ax, ay, bx, by) {
  const sx = bx - ax
  const sy = (by - ay) * 2
  const qx = px - ax
  const qy = (py - ay) * 2
  const len = sx * sx + sy * sy
  const t = len ? Math.max(0, Math.min(1, (qx * sx + qy * sy) / len)) : 0
  return Math.hypot(qx - sx * t, qy - sy * t)
}

function polylineSegments(points) {
  const out = []
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]
    const b = points[i + 1]
    out.push({
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      x0: Math.min(a.x, b.x),
      x1: Math.max(a.x, b.x),
      y0: Math.min(a.y, b.y),
      y1: Math.max(a.y, b.y)
    })
  }
  return out
}

const ROAD_SEGMENTS = ROADS.flatMap((road) => polylineSegments(road.points))
const RIVER_SEGMENTS = polylineSegments(RIVER)

function near(segments, x0, y0, x1, y1, pad) {
  return segments.filter(
    (s) => s.x1 >= x0 - pad && s.x0 <= x1 + pad && s.y1 >= y0 - pad && s.y0 <= y1 + pad
  )
}

function minDistance(segments, x, y) {
  let best = Infinity
  for (const s of segments) {
    const d = segmentDistance(x, y, s.ax, s.ay, s.bx, s.by)
    if (d < best) best = d
  }
  return best
}

// --- Terrain ----------------------------------------------------------------

/** 0 at the coast and below, rising inland. Negative is open sea. */
function landness(seed, x, y) {
  const nx = (x - HYPERBOREA.width / 2) / (HYPERBOREA.width / 2)
  const ny = (y - HYPERBOREA.height / 2) / (HYPERBOREA.height / 2)
  const radial = 1 - Math.pow(Math.pow(Math.abs(nx), 4) + Math.pow(Math.abs(ny), 4), 1 / 4)
  return radial + (fbm(seed + 11, x, y * 2, 320, 3) - 0.5) * 0.3 - 0.015
}

/**
 * Generate one chunk.
 * @param {number} cx
 * @param {number} cy
 * @param {number} [seed]
 * @returns {string[]} chunkH rows of chunkW characters
 */
function generateChunk(cx, cy, seed = HYPERBOREA.seed) {
  const { chunkW, chunkH, width, height } = HYPERBOREA
  const x0 = cx * chunkW
  const y0 = cy * chunkH
  const x1 = x0 + chunkW - 1
  const y1 = y0 + chunkH - 1
  const roads = near(ROAD_SEGMENTS, x0, y0, x1, y1, 4)
  const rivers = near(RIVER_SEGMENTS, x0, y0, x1, y1, 4)
  const clearings = CLEARINGS.filter(
    (c) => c.x + c.r >= x0 && c.x - c.r <= x1 && c.y + c.r >= y0 && c.y - c.r <= y1
  )
  const rows = []
  for (let y = y0; y <= y1; y++) {
    let row = ''
    for (let x = x0; x <= x1; x++) {
      row +=
        x < 0 || y < 0 || x >= width || y >= height
          ? '~'
          : terrainAt(seed, x, y, roads, rivers, clearings)
    }
    rows.push(row)
  }
  // Authored stamps go last, over whatever the noise put there.
  for (const stamp of STAMPS) {
    const sh = stamp.rows.length
    const sw = stamp.rows[0].length
    if (stamp.x > x1 || stamp.x + sw <= x0 || stamp.y > y1 || stamp.y + sh <= y0) continue
    for (let sy = 0; sy < sh; sy++) {
      const ry = stamp.y + sy - y0
      if (ry < 0 || ry >= chunkH) continue
      const chars = rows[ry].split('')
      for (let sx = 0; sx < sw; sx++) {
        const rx = stamp.x + sx - x0
        const ch = stamp.rows[sy][sx]
        if (rx < 0 || rx >= chunkW || ch === ' ') continue
        chars[rx] = ch
      }
      rows[ry] = chars.join('')
    }
  }
  return rows
}

function terrainAt(seed, x, y, roads, rivers, clearings) {
  const land = landness(seed, x, y)
  const road = roads.length ? minDistance(roads, x, y) : Infinity
  // Roads cross inlets as stone causeways; otherwise open sea stops the land.
  if (land < 0) return road <= 1.5 ? '=' : '~'

  const river = rivers.length ? minDistance(rivers, x, y) : Infinity
  const wobble = (fbm(seed + 29, x, y, 40, 2) - 0.5) * 3
  const riverWidth = 2.6 + wobble

  if (road <= 1.5) {
    if (river <= riverWidth + 1) return '='
    return hash2(seed, x, y) % 9 === 0 ? '%' : ':'
  }
  if (river <= riverWidth) return '~'

  const lx = (x - LAKE.x) / LAKE.rx
  const ly = (y - LAKE.y) / LAKE.ry
  const lake = lx * lx + ly * ly + (fbm(seed + 41, x, y, 60, 2) - 0.5) * 0.5
  if (lake < 1) {
    // Breathing holes in the ice: open water, walk around them.
    return fbm(seed + 43, x, y * 2, 14, 2) > 0.7 ? '~' : '-'
  }

  // Latitude: the north is snow, the south is tundra, moss between.
  const north = 1 - y / HYPERBOREA.height
  const snow = north + (fbm(seed + 3, x, y * 2, 180, 3) - 0.5) * 0.5
  const ground = snow > 0.62 ? '.' : snow > 0.38 ? ',' : '"'

  let clear = road <= 3
  for (const c of clearings) {
    if (Math.hypot(x - c.x, (y - c.y) * 2) <= c.r) {
      clear = true
      break
    }
  }
  if (clear) return ground

  const height = fbm(seed + 7, x, y * 2, 260, 4)
  // The northern range and scattered crags: boulders thicken with height.
  if (height > 0.74 || (height > 0.64 && rand2(seed + 13, x, y) < (height - 0.64) * 6)) return 'o'
  if (rand2(seed + 17, x, y) < 0.004) return 'o'

  const wood = fbm(seed + 19, x, y * 2, 150, 3)
  const forest = wood - (land < 0.08 ? 0.2 : 0) - (snow > 0.8 ? 0.15 : 0)
  if (forest > 0.56 && rand2(seed + 23, x, y) < (forest - 0.56) * 2.6) return 't'
  if (rand2(seed + 31, x, y) < 0.006) return 't'

  return ground
}

// --- The overview -----------------------------------------------------------

/** Overviews already sampled, by seed and step: the page asks once per visit. */
const OVERVIEWS = new Map()

/**
 * The whole continent at a glance, for the page's map (scripts/tripo-atlas.mjs):
 * one character per step x step cells, sampled in the middle of each block
 * with the same terrain as the chunks. Generating every chunk would take
 * seconds and sampling never touches the chunk cache, but the noise still costs:
 * every 16 cells is some 300 ms on a desktop, every 32 cells (what the page
 * asks for) about 70 ms, several times more on a phone.
 *
 * Roads and rivers are a cell or two wide and a sample would miss them, so a
 * block they cross is drawn as road or water. Authored stamps (the tower, the
 * portal, the shrines) are left out: the map marks them on its own.
 *
 * @param {number} [step] - cells per character, 16 by default (256 x 128)
 * @param {number} [seed]
 * @returns {{step: number, width: number, height: number, rows: string[]}}
 */
function overview(step = 16, seed = HYPERBOREA.seed) {
  const size = Math.max(1, Math.floor(Number(step) || 16))
  const key = seed + ':' + size
  const cached = OVERVIEWS.get(key)
  if (cached) return cached
  const width = Math.ceil(HYPERBOREA.width / size)
  const height = Math.ceil(HYPERBOREA.height / size)
  // A road or river within this visual distance of the sample crosses the block.
  const reach = size / 2
  const rows = []
  for (let by = 0; by < height; by++) {
    let row = ''
    const y = Math.min(HYPERBOREA.height - 1, by * size + Math.floor(size / 2))
    for (let bx = 0; bx < width; bx++) {
      const x = Math.min(HYPERBOREA.width - 1, bx * size + Math.floor(size / 2))
      if (minDistance(ROAD_SEGMENTS, x, y) <= reach) row += ':'
      else if (landness(seed, x, y) >= 0 && minDistance(RIVER_SEGMENTS, x, y) <= reach) row += '~'
      else row += terrainAt(seed, x, y, ROAD_SEGMENTS, RIVER_SEGMENTS, CLEARINGS)
    }
    rows.push(row)
  }
  const value = Object.freeze({ step: size, width, height, rows: Object.freeze(rows) })
  OVERVIEWS.set(key, value)
  return value
}

// --- The continent ----------------------------------------------------------

class Continent {
  /**
   * @param {object} [opts]
   * @param {number} [opts.seed]
   * @param {number} [opts.cacheChunks]
   */
  constructor(opts = {}) {
    this.seed = opts.seed ?? HYPERBOREA.seed
    this.width = HYPERBOREA.width
    this.height = HYPERBOREA.height
    this.cacheLimit = Math.max(4, opts.cacheChunks ?? HYPERBOREA.cacheChunks)
    this.cache = new Map()
    this.generated = 0
  }

  /**
   * Rows of one chunk, generated on first use and kept while recently used.
   * @param {number} cx
   * @param {number} cy
   * @returns {string[]}
   */
  chunk(cx, cy) {
    const key = cx + ',' + cy
    let rows = this.cache.get(key)
    if (rows) {
      this.cache.delete(key)
      this.cache.set(key, rows)
      return rows
    }
    rows = generateChunk(cx, cy, this.seed)
    this.generated++
    this.cache.set(key, rows)
    while (this.cache.size > this.cacheLimit) {
      this.cache.delete(this.cache.keys().next().value)
    }
    return rows
  }

  /** @returns {string} the character at a cell; open sea off the map */
  charAt(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return '~'
    const { chunkW, chunkH } = HYPERBOREA
    const cx = Math.floor(x / chunkW)
    const cy = Math.floor(y / chunkH)
    return this.chunk(cx, cy)[y - cy * chunkH][x - cx * chunkW]
  }

  tileAt(x, y) {
    return TILES[this.charAt(x, y)] || NOWHERE
  }

  isWalkable(x, y) {
    return !this.tileAt(x, y).solid
  }

  /**
   * A rectangle of rows, for the terminal view and the 3D export.
   * @returns {string[]}
   */
  region(x0, y0, w, h) {
    const rows = []
    for (let y = y0; y < y0 + h; y++) {
      let row = ''
      for (let x = x0; x < x0 + w; x++) row += this.charAt(x, y)
      rows.push(row)
    }
    return rows
  }
}

/**
 * Who lives in a chunk. Deterministic: the same chunk always holds the same
 * creatures in the same places, which is what lets a defeated one stay
 * defeated by id without storing the rest.
 *
 * @param {Continent} continent
 * @param {number} cx
 * @param {number} cy
 * @returns {Array<{id: string, kind: string, x: number, y: number}>}
 */
function chunkSpawns(continent, cx, cy) {
  const { chunkW, chunkH } = HYPERBOREA
  const seed = continent.seed + 101
  const roll = rand2(seed, cx, cy)
  const centreX = cx * chunkW + chunkW / 2
  const centreY = cy * chunkH + chunkH / 2
  const fromArrival = Math.hypot(centreX - ARRIVAL.x, (centreY - ARRIVAL.y) * 2)
  // The first stretch out of the portal is safe; the far north is not.
  if (fromArrival < 140) return []
  const count = roll < 0.45 ? 0 : roll < 0.85 ? 1 : 2
  const spawns = []
  for (let n = 0; n < count; n++) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const x =
        cx * chunkW + 2 + Math.floor(rand2(seed + n * 7 + attempt, cx, cy * 31) * (chunkW - 4))
      const y =
        cy * chunkH + 2 + Math.floor(rand2(seed + n * 11 + attempt, cx * 17, cy) * (chunkH - 4))
      const ch = continent.charAt(x, y)
      if (
        TILES[ch] &&
        !TILES[ch].solid &&
        !TILES[ch].trigger &&
        ch !== ':' &&
        ch !== '%' &&
        ch !== '='
      ) {
        const kind =
          ch === '.'
            ? 'espectro_de_escarcha'
            : ch === '-'
              ? 'lobo_boreal'
              : Math.hypot(x - TOWER.x, (y - TOWER.y) * 2) < 420
                ? 'centinela_runico'
                : 'lobo_boreal'
        spawns.push({ id: `h${cx}.${cy}.${n}`, kind, x, y })
        break
      }
    }
  }
  return spawns
}

module.exports = {
  HYPERBOREA,
  TILES,
  TOWER,
  TOWER_DOOR,
  ARRIVAL,
  COLOSSUS,
  WAYSTONES,
  GUIDES,
  ROADS,
  STAMPS,
  Continent,
  generateChunk,
  overview,
  chunkSpawns,
  segmentDistance,
  towerArt
}
