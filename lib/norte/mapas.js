'use strict'

/**
 * Los dos mapas del capitulo del norte. Son dibujos del juego: no copian un sitio
 * real ni un diseno de ningun pueblo.
 *
 * El monte se recorre de oeste a este: cuatro claros y un camino. El valle, de este
 * a oeste, como fue: el llano, la cuesta con viento y, del otro lado, el valle.
 */

/** Una fila de la terminal mide el doble que una columna. */
const Y_SCALE = 2

function vdist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, (ay - by) * Y_SCALE)
}

function noise(x, y) {
  let n = Math.imul(x + 11, 374761393) ^ Math.imul(y + 7, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function build(width, height, cell) {
  const grid = []
  for (let y = 0; y < height; y++) {
    const row = []
    for (let x = 0; x < width; x++) {
      const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1
      row.push(edge ? '#' : cell(x, y, noise(x, y)))
    }
    grid.push(row)
  }
  return grid
}

const freeze = (grid) => Object.freeze(grid.map((row) => row.join('')))
const grass = (n) => (n < 0.12 ? '"' : n < 0.24 ? ',' : '.')

// --- El monte --------------------------------------------------------------------

const MONTE = Object.freeze({
  width: 152,
  height: 40,
  places: Object.freeze({
    arrival: { x: 8, y: 20 },
    exits: [
      { x: 3, y: 20 },
      { x: 148, y: 20 }
    ],
    notice: { x: 12, y: 17 },
    jaguar: { x: 34, y: 19, r: 18 },
    hierro: { x: 64, y: 21, r: 18 },
    lanza: { x: 95, y: 19, r: 20 },
    ave: { x: 128, y: 20, r: 21 },
    /** Los tres quebrachos del claro de Pata de lanza. */
    trunks: [
      { x: 87, y: 15 },
      { x: 104, y: 17 },
      { x: 94, y: 25 }
    ],
    children: [
      { x: 117, y: 13 },
      { x: 139, y: 14 },
      { x: 138, y: 26 }
    ],
    shelter: { x: 122, y: 25 },
    hearth: { x: 128, y: 19 },
    sticks: { x: 116, y: 19 },
    tinder: { x: 140, y: 21 }
  }),
  solid: new Set(['#', 'T', 'Q', '~'])
})

function monteTrail(x) {
  return 20 + Math.round(Math.sin(x / 13) * 1.6)
}

function monteRows() {
  const { width, height, places } = MONTE
  const clears = [places.jaguar, places.hierro, places.lanza, places.ave]
  const grid = build(width, height, (x, y, n) => {
    const bank = 35 + Math.round(Math.sin(x / 10) * 1.1)
    if (y >= bank) return '~'
    if (y === bank - 1) return ':'
    const trail = Math.abs(y - monteTrail(x))
    if (trail === 0) return ':'
    const open =
      trail <= 2 ||
      clears.some((one) => vdist(x, y, one.x, one.y) <= one.r) ||
      vdist(x, y, places.arrival.x, places.arrival.y) <= 9
    if (!open) return n < 0.46 ? 'T' : grass(n)
    // En el claro del jaguar el pasto es alto: ahi se esconde.
    const tall = vdist(x, y, places.jaguar.x, places.jaguar.y) <= places.jaguar.r
    return tall && n > 0.45 ? '"' : grass(n)
  })
  for (const { x, y } of places.trunks) for (const dx of [0, 1]) grid[y][x + dx] = 'Q'
  const { shelter, notice } = places
  for (let y = shelter.y - 1; y <= shelter.y + 1; y++) {
    for (let x = shelter.x - 4; x <= shelter.x + 4; x++) grid[y][x] = 'r'
  }
  for (const at of places.exits) grid[at.y][at.x] = '<'
  grid[notice.y][notice.x] = '='
  return freeze(grid)
}

// --- El valle ----------------------------------------------------------------------

const VALLE = Object.freeze({
  width: 156,
  height: 40,
  places: Object.freeze({
    arrival: { x: 149, y: 30 },
    exits: [
      { x: 152, y: 30 },
      { x: 9, y: 21 }
    ],
    notice: { x: 146, y: 33 },
    /** Las puertas de las tres casas, mirando al sur. */
    houses: [
      { x: 138, y: 14 },
      { x: 121, y: 13 },
      { x: 128, y: 31 }
    ],
    /** Donde termina el pueblo del llano y empieza la cuesta. */
    village: 112,
    pircas: [
      { x: 97, y: 16 },
      { x: 80, y: 25 },
      { x: 63, y: 16 }
    ],
    /** El abra: de aca para el oeste, el valle. */
    pass: 52,
    intake: { x: 45, y: 7 },
    blocks: [
      { x: 41, y: 11 },
      { x: 33, y: 14 },
      { x: 25, y: 17 }
    ],
    load: { x: 38, y: 22 },
    terraces: [
      { x: 32, y: 24 },
      { x: 32, y: 29 },
      { x: 19, y: 24 },
      { x: 19, y: 29 }
    ]
  }),
  solid: new Set(['#', 'T', 'K', '^', '~', 'H', 'p', '='])
})

function valleTrail(x) {
  return 21 + Math.round(Math.sin(x / 11) * 2.4)
}

/** Por donde corre la acequia: baja de la toma al oeste y despues a los andenes. */
function acequia() {
  const cells = []
  const { intake, blocks, terraces } = VALLE.places
  const stops = [intake, ...blocks, { x: 25, y: terraces[0].y - 3 }, { x: 25, y: 31 }]
  for (let i = 1; i < stops.length; i++) {
    const [a, b] = [stops[i - 1], stops[i]]
    const long = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
    for (let k = i === 1 ? 0 : 1; k <= long; k++) {
      const x = Math.round(a.x + ((b.x - a.x) * k) / long)
      const y = Math.round(a.y + ((b.y - a.y) * k) / long)
      // `leg`: hasta que tapon llega el agua sin pasar.
      cells.push({ x, y, leg: Math.min(i, blocks.length + 1) })
    }
  }
  return cells
}

const CHANNEL = Object.freeze(acequia())

function valleRows() {
  const { width, height, places } = VALLE
  const grid = build(width, height, (x, y, n) => {
    if (x >= places.village) {
      if (y < 7 || y > 35) return n < 0.5 ? 'T' : grass(n)
      return Math.abs(y - 21) <= 0 ? ':' : grass(n)
    }
    const trail = Math.abs(y - valleTrail(x))
    if (x > places.pass) {
      if (trail === 0) return ':'
      const open = trail <= 6 || places.pircas.some((one) => vdist(x, y, one.x, one.y) <= 10)
      if (open) return n < 0.05 && trail > 3 ? 'K' : grass(n)
      return n < 0.55 ? '^' : n < 0.62 ? 'K' : grass(n)
    }
    if (y < 5) return n < 0.7 ? '^' : '.'
    if (x < 6 + Math.round(Math.sin(y / 4))) return '~'
    if (y > 35) return n < 0.35 ? 'K' : grass(n)
    return n < 0.02 ? 'K' : grass(n)
  })
  const paint = (x0, x1, y0, y1, ch) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x] = ch
  }
  for (const { x, y } of places.houses) paint(x - 4, x + 4, y - 3, y - 1, 'H')
  // Canas altas, donde el farol no te ve.
  for (const [x, y] of [
    [143, 22],
    [134, 17],
    [128, 24],
    [118, 17],
    [116, 26],
    [137, 28]
  ]) {
    paint(x - 3, x + 3, y - 1, y + 1, 'c')
  }
  for (const { x, y } of places.pircas) paint(x - 4, x + 4, y - 1, y - 1, 'p')
  // El pueblo viejo: recintos de piedra pegados, con sus entradas.
  for (const [x, y] of [
    [11, 8],
    [18, 8],
    [11, 12]
  ]) {
    paint(x, x + 7, y, y, 'p')
    paint(x, x + 7, y + 4, y + 4, 'p')
    paint(x, x, y, y + 4, 'p')
    paint(x + 7, x + 7, y, y + 4, 'p')
    paint(x + 3, x + 4, y + 4, y + 4, '.')
  }
  for (const { x, y } of places.terraces) {
    paint(x - 4, x + 4, y - 1, y + 1, 'n')
  }
  for (const { x, y } of CHANNEL) grid[y][x] = 'a'
  for (const at of places.exits) paint(at.x - 1, at.x, at.y, at.y, '<')
  grid[places.notice.y][places.notice.x] = '='
  return freeze(grid)
}

const MAPS = Object.freeze({
  monte: Object.freeze({ id: 'monte', name: 'el monte', ...MONTE, rows: monteRows() }),
  valle: Object.freeze({ id: 'valle', name: 'el valle', ...VALLE, rows: valleRows() })
})

function tileAt(map, x, y) {
  const row = map.rows[y]
  return row && x >= 0 && x < map.width ? row[x] : '#'
}

function isWalkable(map, x, y) {
  return !map.solid.has(tileAt(map, x, y))
}

module.exports = { MAPS, CHANNEL, Y_SCALE, vdist, noise, tileAt, isWalkable }
