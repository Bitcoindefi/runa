// Si una toma dice lo que tenia que decir: compara la frase con lo que oyo Speech to Text.
// Datos y funciones puras; las usa scripts/generar-voces-npc.mjs.

const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' '
  )
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')

function numberWords(n) {
  if (n < 20) return [ONES[n]]
  if (n < 100) return [TENS[Math.floor(n / 10) - 2], ...(n % 10 ? [ONES[n % 10]] : [])]
  if (n < 1000) {
    return [ONES[Math.floor(n / 100)], 'hundred', ...(n % 100 ? numberWords(n % 100) : [])]
  }
  return [String(n)]
}

/**
 * Las palabras de una frase, sin signos y con los numeros en letras. Lo que se escribe de dos
 * maneras y suena igual queda de una: "mosquitoes", "one hundred and ten".
 */
export function plainWords(text) {
  const words = text
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/['’]/g, '')
    .replace(/oes\b/g, 'os')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .flatMap((word) => (/^\d+$/.test(word) ? numberWords(Number(word)) : [word]))
  const number = (word) => ONES.includes(word) || TENS.includes(word)
  return words.filter(
    (word, i) => !(word === 'and' && words[i - 1] === 'hundred' && number(words[i + 1]))
  )
}

function distance(a, b, same) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (same(a[i - 1], b[j - 1]) ? 0 : 1)
      )
    }
    row = next
  }
  return row[b.length]
}

const letters = (a, b) => distance(a, b, (x, y) => x === y)

/**
 * Cuantas palabras cambian, faltan o sobran, sobre las de la frase: 0 es perfecto. Un
 * nombre propio (`names`) que se escribe distinto y suena parecido no cuenta, ni una
 * palabra partida en dos ("way stone").
 * @param {string} text
 * @param {string} heard
 * @param {Iterable<string>} [names]
 */
export function missed(text, heard, names = []) {
  const known = new Set([...names].flatMap(plainWords))
  const near = (a, b) => a === b || (known.has(a) && letters(a, b) <= Math.ceil(a.length / 2))
  const want = plainWords(text)
  const got = plainWords(heard)
  if (want.join('') === got.join('')) return 0
  return distance(want, got, near) / Math.max(1, want.length)
}

/** Letras por segundo que se aceptan: mas lento arrastra, mas rapido no se entiende. */
export const PACE = { slow: 7, fast: 22 }

/**
 * Que tan mal salio una toma: 0 si dice la frase, a un ritmo normal y sin ruidos.
 * @param {string} text
 * @param {{ text: string, seconds: number, events?: string[] }} heard
 * @param {Iterable<string>} [names]
 */
export function faults(text, heard, names) {
  const pace = text.length / Math.max(0.1, heard.seconds)
  const odd = text.length > 12 && (pace < PACE.slow || pace > PACE.fast)
  return missed(text, heard.text, names) + (odd ? 0.5 : 0) + (heard.events || []).length * 0.25
}

const FRAME = 0.02
const GAP = 0.1

/**
 * Los tramos con sonido de una toma, en segundos. Un hueco de menos de 0,1 s no corta: es
 * la pausa de una consonante.
 * @param {ArrayLike<number>} pcm Muestras de un canal.
 * @param {number} rate
 * @returns {[number, number][]}
 */
export function soundStretches(pcm, rate) {
  const size = Math.round(rate * FRAME)
  const loud = []
  for (let at = 0; at + size <= pcm.length; at += size) {
    let sum = 0
    for (let i = at; i < at + size; i++) sum += pcm[i] * pcm[i]
    loud.push(Math.sqrt(sum / size))
  }
  // Con sonido: a menos de 28 dB de lo mas fuerte que dice.
  const top = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.95)] || 0
  const floor = top * 10 ** (-28 / 20)
  const out = []
  loud.forEach((level, i) => {
    if (!top || level <= floor) return
    const last = out[out.length - 1]
    if (last && (i - last[1]) * FRAME < GAP) last[1] = i + 1
    else out.push([i, i + 1])
  })
  return out.map(([from, to]) => [from * FRAME, to * FRAME])
}

/**
 * Donde empieza la frase en una toma que arranca con un quejido o una palabra de mas: el
 * segundo del corte y desde que palabra vale lo oido. Corta solo en un silencio de verdad;
 * si no lo hay, o si la primera palabra no aparece, queda entera.
 * @param {string} text
 * @param {{ text: string, start: number }[]} words Lo que oyo, con sus tiempos.
 * @param {[number, number][]} stretches Los de `soundStretches`.
 */
export function startOf(text, words, stretches) {
  const whole = { at: 0, word: 0 }
  const [first] = plainWords(text)
  const said = words.slice(0, 4).map((one) => plainWords(one.text).join(''))
  // Tambien pegada a otra ("southgate"), salvo que sea tan corta que este en cualquiera.
  const word = said.findIndex((one) => one === first || (first.length > 3 && one.includes(first)))
  if (word < 0) return whole
  const { start } = words[word]
  // El tramo donde suena la primera palabra. Speech to Text marca el comienzo algo tarde.
  const mine = stretches.findIndex(([from, to]) => from <= start + 0.12 && to > start)
  if (mine < 0) return whole
  const from = stretches[mine][0]
  // Una palabra de mas en el mismo tramo: no hay donde cortar.
  if (word > 0 && words[word - 1].start >= from) return whole
  return { at: Math.max(0, from - 0.06), word }
}
