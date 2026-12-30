'use strict'

// El Capitulo Cero trae sus propias frases; la tabla de siempre no se toca.
const EN = { ...require('./locales/en.json'), ...require('./locales/en.chapter-zero.json') }
const { DIALOGOS } = require('./dialogos.js')
let language = 'es'

function normalizeLanguage(value) {
  return String(value || '').toLowerCase() === 'en' ? 'en' : 'es'
}

// Rendering is synchronous. Restore the previous locale even when a view throws,
// so independent games and tests never inherit another player's language.
function withLanguage(value, draw) {
  const previous = language
  language = normalizeLanguage(value)
  try {
    return draw()
  } finally {
    language = previous
  }
}

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function fragments() {
  const keys = Object.keys(EN).sort((a, b) => b.length - a.length)
  return new RegExp(keys.map(escape).join('|'), 'g')
}
let pattern = fragments()

// Las frases de un capitulo que se puede dejar afuera del paquete (lib/sur) llegan
// con el: asi, sin el capitulo, tampoco viaja su texto. No pisa ninguna de siempre.
function extend(table) {
  for (const [es, en] of Object.entries(table)) if (!Object.hasOwn(EN, es)) EN[es] = en
  pattern = fragments()
}

// Lo que dice la gente (lib/dialogos.js) se busca entero: sus frases no entran a la
// lista de pedazos, asi ninguna le cambia la traduccion a otra.
const SPOKEN = new Map()
function learn(one) {
  if (!one || typeof one !== 'object') return
  if (one.es) SPOKEN.set(one.es, one.en)
  Object.values(one).forEach(learn)
}
learn(DIALOGOS)

function whole(source) {
  if (Object.hasOwn(EN, source)) return EN[source]
  return SPOKEN.has(source) ? SPOKEN.get(source) : null
}

function translate(value) {
  const source = String(value === null || value === undefined ? '' : value)
  if (language !== 'en') return source
  const known = whole(source)
  if (known !== null) return known
  // "Bruno, posadero: una frase entera" va por partes: si no, una clave corta le
  // cambia una palabra suelta a la frase antes de reconocerla.
  const cut = source.indexOf(': ')
  const said = cut > 0 ? whole(source.slice(cut + 2)) : null
  if (said === null) return pieces(source)
  // Lo de antes de los dos puntos puede ser una clave que los incluye ("custodia
  // la subida: "): cortada sin ellos quedaba a medio traducir.
  const head = whole(source.slice(0, cut + 2))
  return (head === null ? pieces(source.slice(0, cut)) + ': ' : head) + said
}

function pieces(source) {
  // Match authored fragments once, without translating the English result again.
  return source.replace(pattern, (match, offset) => {
    const before = source[offset - 1] || ''
    const after = source[offset + match.length] || ''
    if (/[A-Za-z]/.test(match[0]) && /[A-Za-z]/.test(before)) return match
    if (/[A-Za-z]/.test(match[match.length - 1]) && /[A-Za-z]/.test(after)) return match
    return EN[match]
  })
}

function t(value, ...values) {
  if (!Array.isArray(value)) return translate(value)
  return value.reduce((out, part, index) => out + translate(part) + (values[index] ?? ''), '')
}

// Map signs are visual labels. Keep their exact cell footprint; collisions and
// actor coordinates still refer to the original map, including on narrow views.
function mapLabels(line) {
  if (language !== 'en') return line
  return String(line).replace(/[A-Za-z][A-Za-z ]*[A-Za-z]/g, (sign) =>
    translate(sign).slice(0, sign.length).padEnd(sign.length)
  )
}

// Un numero con decimales como se escribe en el idioma de la pantalla: 1,20 en
// castellano y 1.20 en ingles.
function decimal(value, digits = 2) {
  const text = (Number(value) || 0).toFixed(digits)
  return language === 'en' ? text : text.replace('.', ',')
}

module.exports = { t, withLanguage, normalizeLanguage, mapLabels, decimal, extend }
