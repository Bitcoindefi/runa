'use strict'

/**
 * La costa: el unico mapa del capitulo del sur.
 *
 * Mar al sur, bosque y piedra al norte, un claro largo en el medio. De oeste a
 * este: el bote, el fogon de las mujeres, las espinas y la choza de Sinulu. El
 * dibujo es del juego: no copia un sitio real ni un diseno yagan.
 */

const WIDTH = 132
const HEIGHT = 44

/** Fila y columna de cada lugar. Las pruebas miden que se pueda llegar a todos. */
const PLACES = Object.freeze({
  boat: { x: 9, y: 34 },
  arrival: { x: 13, y: 33 },
  notice: { x: 18, y: 31 },
  fire: { x: 42, y: 26 },
  thorns: { left: 64, right: 75, top: 21, bottom: 29 },
  hut: { x: 106, y: 24 },
  /** Donde quedan los pies de Sinulu cuando se acuesta, fuera de la puerta. */
  feet: { x: 97, y: 25 },
  /** Donde esta al empezar, arrancando arboles. */
  grove: { x: 92, y: 14 }
})

const SOLID = new Set(['#', 'T', '^', '~', 'x', '/', '\\', '_', '|', '(', ')', '='])

/** La choza, con la puerta al oeste. El punto de la base es el centro. */
const HUT_ART = [
  '     _/|\\_     ',
  '   _/ /|\\ \\_   ',
  '  /  / | \\  \\  ',
  ' /  /  |  \\  \\ ',
  '|     /|\\     |',
  '|____/_|_\\____|'
]

const BOAT_ART = [' ___ B ___ ', ' \\_______/ ']

function noise(x, y) {
  let n = Math.imul(x + 11, 374761393) ^ Math.imul(y + 7, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

/** La orilla sube y baja un poco para que no sea una linea recta. */
function shoreAt(x) {
  return 36 + Math.round(Math.sin(x / 9) * 1.4 + Math.sin(x / 23) * 1.2)
}

/** El claro, donde pasa todo: aca no crece ningun arbol. */
function inClearing(x, y) {
  return x >= 5 && x <= WIDTH - 6 && y >= 11 + Math.round(Math.sin(x / 11)) && y <= 35
}

function coastRows() {
  const grid = []
  for (let y = 0; y < HEIGHT; y++) {
    const row = []
    for (let x = 0; x < WIDTH; x++) {
      const n = noise(x, y)
      let ch = n < 0.08 ? '"' : n < 0.16 ? ',' : '.'
      if (y >= shoreAt(x)) ch = '~'
      else if (y >= shoreAt(x) - 2) ch = ':'
      else if (y < 4 + Math.round(Math.sin(x / 7) * 1.5)) ch = '^'
      else if (!inClearing(x, y)) ch = n < 0.42 ? 'T' : ch
      if (x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1) ch = '#'
      row.push(ch)
    }
    grid.push(row)
  }
  const stamp = (art, left, top) => {
    art.forEach((line, sy) => {
      for (let sx = 0; sx < line.length; sx++) {
        if (line[sx] !== ' ') grid[top + sy][left + sx] = line[sx]
      }
    })
  }

  const { thorns, fire, hut, boat, notice } = PLACES
  for (let y = thorns.top; y <= thorns.bottom; y++) {
    for (let x = thorns.left; x <= thorns.right; x++) {
      // Las puntas de la mata quedan redondeadas y con algun hueco en el borde.
      const edge =
        x === thorns.left || x === thorns.right || y === thorns.top || y === thorns.bottom
      if (!edge || noise(x, y) < 0.6) grid[y][x] = 'x'
    }
  }
  for (const [dx, dy] of [
    [-2, 0],
    [2, 0],
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1]
  ]) {
    grid[fire.y + dy][fire.x + dx] = 'o'
  }
  grid[fire.y][fire.x] = '*'
  stamp(HUT_ART, hut.x - 7, hut.y - 3)
  // El interior de la choza tampoco se pisa.
  for (let y = hut.y - 1; y <= hut.y + 2; y++) {
    for (let x = hut.x - 6; x <= hut.x + 6; x++) if (!SOLID.has(grid[y][x])) grid[y][x] = '='
  }
  stamp(BOAT_ART, boat.x - 5, boat.y)
  grid[notice.y][notice.x] = '='
  grid[notice.y - 1][notice.x] = '='
  return grid.map((row) => row.join(''))
}

const ROWS = Object.freeze(coastRows())

/** La misma costa cuando el relato termino: de la choza quedan cenizas que se pisan. */
const ASHES = Object.freeze(
  ROWS.map((row, y) =>
    row
      .split('')
      .map((ch, x) => {
        const { hut } = PLACES
        const inside = Math.abs(x - hut.x) <= 7 && y >= hut.y - 3 && y <= hut.y + 2
        return inside && SOLID.has(ch) ? (noise(x, y) < 0.4 ? '%' : ',') : ch
      })
      .join('')
  )
)

function tileAt(x, y) {
  const row = ROWS[y]
  return row && x >= 0 && x < WIDTH ? row[x] : '#'
}

/** Por donde camina la gente. El fogon tampoco se pisa. */
function isWalkable(x, y) {
  const ch = tileAt(x, y)
  return !SOLID.has(ch) && ch !== '*'
}

/** Sinulu arranca los arboles y las espinas no lo frenan: solo el mar y la piedra. */
function giantCanStand(x, y) {
  const ch = tileAt(x, y)
  return ch !== '~' && ch !== '#' && ch !== '^' && y > 7
}

function isThorn(x, y) {
  return tileAt(x, y) === 'x'
}

module.exports = {
  WIDTH,
  HEIGHT,
  PLACES,
  ROWS,
  ASHES,
  SOLID,
  HUT_ART,
  tileAt,
  isWalkable,
  giantCanStand,
  isThorn,
  shoreAt,
  noise
}
