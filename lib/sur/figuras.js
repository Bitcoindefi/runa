'use strict'

/**
 * Los dibujos de la terminal para el capitulo del sur.
 *
 * Sinulu es piedra apilada, sin rasgos ni pintura de ningun pueblo. Las mujeres
 * usan la figura neutra de las guias del juego, a proposito (docs/sur.md).
 */

const FIGURES = Object.freeze({
  pie: [
    '    .-##-.   ',
    '   ( o  o )  ',
    '  __\\_##_/__ ',
    ' /##|####|##\\',
    ' ##||####||##',
    " o' |##|#| 'o",
    '    |##|##|  ',
    '   _|##|##|_ '
  ],
  alza: [
    '    .-##-.   ',
    '   ( O  O )  ',
    ' \\__\\_##_/__/',
    '  \\#|####|#/ ',
    '    |####|   ',
    '    |#|\\##\\_ ',
    '    |#|  \\_=)',
    '   _|#|_     '
  ],
  pisa: [
    '             ',
    '    .-##-.   ',
    '   ( O  O )  ',
    '  __\\_##_/__ ',
    ' /##|####|##\\',
    ' o  |##|#|  o',
    '    |##|##|  ',
    ' ==_|##|##|_=='
  ],
  cojo: [
    '             ',
    '     .-##-.  ',
    '    ( -  o ) ',
    '  ___\\_##_/_ ',
    ' /#|####|##\\ ',
    " o'|####||#'o",
    '   |##|\\##\\  ',
    "  _|##|_ '=x "
  ],
  ciego: [
    '             ',
    '     .-##-.  ',
    '    ( x  x ) ',
    '  ___\\_##_/_ ',
    ' /#|####|##\\ ',
    " o'|####||#'o",
    '   |##|\\##\\  ',
    "  _|##|_ '=x "
  ]
})

/** Los pies de Sinulu acostado, que salen por la puerta de la choza. */
const FEET = Object.freeze({
  remueve: ['(__/=##', '(__\\=##'],
  espina: ['(_x)=##', '(__)=##'],
  horqueta: ['(_Y)=##', '(__)=##'],
  alesna: ['-Y)=##', '(__)=##']
})

const SMALL = Object.freeze([' (o) ', '/|#|\\', ' / \\ '])
const FLAMES = Object.freeze([
  ['  (  )   ) ', ' ) (  ( (  ', '( ^ )( ^ ) '],
  ['   )  (  ( ', '  ( )  ) ) ', ' ( ^ )( ^ )']
])
const BIRD = Object.freeze(['\\v/', '-v-'])

/** Los actores del encuentro, listos para render.fieldPane. */
function actors(snap, time) {
  const list = []
  if (snap.burning) {
    list.push({ x: 106, y: 24, lines: FLAMES[Math.floor(time / 4) % 2], color: 'yellow' })
  }
  if (snap.pose === 'acostado') {
    const wound = snap.stage !== 'alesna' ? 'alesna' : snap.placed.length ? 'horqueta' : 'espina'
    const lines = snap.sleep === 'duerme' ? FEET[wound] : FEET.remueve
    list.push({ x: snap.x + 2, y: snap.y, lines, color: snap.sleep === 'duerme' ? 'gray' : 'red' })
  } else if (FIGURES[snap.pose]) {
    const blind = snap.stage === 'fuego'
    const color = snap.pose === 'alza' || snap.pose === 'pisa' ? 'red' : 'gray'
    list.push({ x: snap.x, y: snap.y, lines: FIGURES[blind ? 'ciego' : snap.pose], color })
  }
  for (const piece of snap.pieces) {
    if (piece.state === 'de pie') list.push({ x: piece.x, y: piece.y, lines: SMALL, color: 'red' })
  }
  if (snap.bird) {
    list.push({
      x: Math.round(snap.bird.x),
      y: Math.round(snap.bird.y),
      lines: [BIRD[Math.floor(time / 2) % 2]],
      color: 'green'
    })
  }
  return list
}

module.exports = { FIGURES, FEET, SMALL, actors }
