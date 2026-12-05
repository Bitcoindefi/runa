'use strict'

// El chat escrito de las salas en linea, sin la red: validar, tapar palabras,
// limitar el ritmo y silenciar. scripts/navegador/red-webrtc.js lo lleva por
// su propia accion de Trystero y la pagina lo dibuja; aca no hay ni red ni DOM,
// asi se prueba solo.
//
// Todo lo que llega de otro es de un desconocido: texto plano y nada mas. Se
// limpia (sin caracteres de control ni invisibles, sin saltos de linea, con un
// largo maximo), se tapa lo ofensivo y se corta la inundacion de un peer sin
// avisarle. Lo mismo vale al mandar: lo que sale ya va limpio y tapado, y una
// pagina vieja o tocada que no lo haga igual choca con el que recibe.

const { WORDS } = require('./chat-words.js')

/** Caracteres por mensaje (puntos de codigo, no bytes): como un SMS corto. */
const CHAT_MAX = 140

/** Lo que llega mas largo que esto ni se mira: no es un mensaje de este juego. */
const CHAT_RAW_MAX = 1024

/** Al mandar: hasta 3 seguidos y despues uno cada 2 s. */
const SEND_BURST = 3
const SEND_EVERY_MS = 2000

/**
 * Al recibir, por peer: un poco mas que al mandar (5 seguidos, uno por
 * segundo), para que la red que junta mensajes no corte a uno que cumple. Lo
 * que pasa de eso es una inundacion y se tira.
 */
const RECEIVE_BURST = 5
const RECEIVE_EVERY_MS = 1000

/** Los mensajes que se guardan para dibujar; los viejos se van. */
const HISTORY = 50

/** Con lo que se tapa cada letra de una palabra de la lista. */
const MASK_CHAR = '*'

/** Una misma marca (tilde, dieresis) apilada mas que esto es ruido. */
const MAX_MARKS = 2

// Los numeros y signos que se escriben por letras, para que f0ck no pase.
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' }

/**
 * Un texto cualquiera como mensaje: NFC, sin control ni formato invisible
 * (bidi, ancho cero), los blancos juntos en un espacio, sin pilas de marcas y
 * hasta CHAT_MAX caracteres. Lo que no es texto vuelve ''.
 *
 * @param {unknown} value
 * @returns {string}
 */
function clean(value) {
  if (typeof value !== 'string' || value.length > CHAT_RAW_MAX) return ''
  let text = value
  try {
    text = text.normalize('NFC')
  } catch {
    // Sin normalize queda como vino: igual se limpia lo de abajo.
  }
  text = text
    // Lo invisible se borra (asi un ancho cero no parte una palabra) y los
    // saltos y controles quedan como un espacio.
    .replace(/[\p{Cf}\p{Co}\p{Cs}]/gu, '')
    .replace(/\p{Cc}/gu, ' ')
    .replace(new RegExp(`(\\p{M}{${MAX_MARKS}})\\p{M}+`, 'gu'), '$1')
    .replace(/\s+/gu, ' ')
    .trim()
  const chars = Array.from(text)
  if (chars.length > CHAT_MAX) text = chars.slice(0, CHAT_MAX).join('').trim()
  return text
}

/** Un caracter plegado para comparar: minuscula, sin tilde y la letra del leet. */
function foldChar(char) {
  if (Object.hasOwn(LEET, char)) return LEET[char]
  const lower = char.toLowerCase()
  let base = lower
  try {
    base = lower.normalize('NFD')
  } catch {}
  const first = base[0] || ' '
  // Un caracter fuera del plano basico (un emoji) separa palabras.
  return first.length === 1 && first.charCodeAt(0) < 0xd800 ? first : ' '
}

const escape = (char) => char.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')

/**
 * Una palabra de la lista como expresion sobre el texto plegado: cada letra
 * repetible, un separador suelto entre letras y bordes de palabra.
 */
function wordPattern(entry) {
  const word = String(entry).toLowerCase()
  const stem = word.endsWith('*')
  const letters = Array.from(stem ? word.slice(0, -1) : word).filter((c) => c.trim())
  if (!letters.length) return null
  const body = letters.map((c) => escape(c) + '+').join('[._\\-]?')
  return `(?<![\\p{L}\\p{N}])${body}${stem ? '[\\p{L}\\p{N}]*' : ''}(?![\\p{L}\\p{N}])`
}

const masks = new Map()
function maskRegex(words) {
  if (masks.has(words)) return masks.get(words)
  const parts = words.map(wordPattern).filter(Boolean)
  const regex = parts.length ? new RegExp(parts.join('|'), 'gu') : null
  masks.set(words, regex)
  return regex
}

/**
 * Tapa con asteriscos las palabras de la lista. Compara sobre el texto
 * plegado, caracter por caracter, asi el resultado conserva todo lo demas
 * como estaba (mayusculas, tildes, emojis).
 *
 * @param {string} text
 * @param {readonly string[]} [words] la lista (lib/chat-words.js si falta)
 * @returns {string}
 */
function mask(text, words = WORDS) {
  const chars = Array.from(String(text))
  const regex = maskRegex(words)
  if (!regex || !chars.length) return chars.join('')
  // Un caracter plegado por punto de codigo: los indices coinciden.
  const folded = chars.map(foldChar).join('')
  regex.lastIndex = 0
  for (const match of folded.matchAll(regex)) {
    for (let i = match.index; i < match.index + match[0].length; i++) chars[i] = MASK_CHAR
  }
  return chars.join('')
}

/**
 * Un cubo de fichas: guarda hasta `burst` y recarga una cada `everyMs`. No
 * guarda nada por mensaje.
 */
class Bucket {
  constructor({ burst, everyMs, at = 0 }) {
    this.burst = burst
    this.everyMs = everyMs
    this.tokens = burst
    this.at = at
  }

  /** Si hay ficha para uno mas, y la gasta. */
  take(now) {
    if (now > this.at) {
      this.tokens = Math.min(this.burst, this.tokens + (now - this.at) / this.everyMs)
    }
    // Un reloj que fue para atras se toma como el momento nuevo, sin recargar.
    this.at = now
    if (this.tokens < 1) return false
    this.tokens -= 1
    return true
  }

  /** Lo que falta para la proxima ficha, en ms (0 si ya hay). */
  wait(now) {
    const tokens = Math.min(this.burst, this.tokens + Math.max(0, now - this.at) / this.everyMs)
    return tokens >= 1 ? 0 : Math.ceil((1 - tokens) * this.everyMs)
  }
}

/** Los peers que se recuerdan a la vez (sus cubos); los de mas, se olvidan. */
const MAX_SENDERS = 64

class Chat {
  /**
   * @param {object} [opts]
   * @param {Function} [opts.now] el reloj, para que las pruebas lo muevan
   * @param {readonly string[]} [opts.words] las palabras a tapar
   */
  constructor(opts = {}) {
    this.now = typeof opts.now === 'function' ? opts.now : Date.now
    this.words = opts.words || WORDS
    this.outbox = new Bucket({ burst: SEND_BURST, everyMs: SEND_EVERY_MS, at: this.now() })
    /** @type {Map<string, Bucket>} */
    this.inbox = new Map()
    /** @type {Set<string>} los ids de presencia silenciados */
    this.muted = new Set()
    /** @type {Array<{seq: number, from: string, name: string, text: string, at: number, self: boolean}>} */
    this.history = []
    this.seq = 0
    /** Cuantos mensajes ajenos se tiraron por inundacion. */
    this.dropped = 0
  }

  /**
   * Un mensaje propio. Vuelve lo que hay que mandar ya limpio y tapado, o el
   * motivo por el que no sale: 'empty' (no queda texto) o 'rate' (muy seguido;
   * `wait` dice cuantos ms faltan).
   *
   * @param {string} from el id propio
   * @param {string} name el nombre propio
   * @param {unknown} value lo que se escribio
   */
  send(from, name, value) {
    const text = mask(clean(value), this.words)
    if (!text) return { ok: false, reason: 'empty', text: '' }
    const now = this.now()
    if (!this.outbox.take(now)) {
      return { ok: false, reason: 'rate', text, wait: this.outbox.wait(now) }
    }
    const entry = this.add(from, name, text, true)
    return { ok: true, reason: null, text, entry }
  }

  /**
   * Un mensaje de otro, tal como llego por la red. El nombre y el id los pone
   * quien llama (de la presencia), nunca el mensaje: asi nadie habla por otro.
   * Vuelve la linea nueva o null: silenciado, inundando o sin texto.
   *
   * @param {string} from el id de presencia de quien lo mando
   * @param {string} name su nombre en la sala
   * @param {unknown} data lo que llego: {text}
   */
  receive(from, name, data) {
    const id = String(from || '')
    if (!id || this.muted.has(id)) return null
    const raw = data && typeof data === 'object' ? data.text : null
    if (typeof raw !== 'string') return null
    let bucket = this.inbox.get(id)
    if (!bucket) {
      if (this.inbox.size >= MAX_SENDERS) this.inbox.delete(this.inbox.keys().next().value)
      bucket = new Bucket({ burst: RECEIVE_BURST, everyMs: RECEIVE_EVERY_MS, at: this.now() })
      this.inbox.set(id, bucket)
    }
    if (!bucket.take(this.now())) {
      this.dropped++
      return null
    }
    const text = mask(clean(raw), this.words)
    if (!text) return null
    return this.add(id, String(name || '').slice(0, 16) || '?', text, false)
  }

  add(from, name, text, self) {
    const entry = { seq: ++this.seq, from, name, text, at: this.now(), self }
    this.history.push(entry)
    while (this.history.length > HISTORY) this.history.shift()
    return { ...entry }
  }

  /** Silenciar (o volver a escuchar) a un peer: sus lineas, aun las de antes, no se ven. */
  mute(id, on = true) {
    const key = String(id || '')
    if (!key) return false
    if (on) this.muted.add(key)
    else this.muted.delete(key)
    return true
  }

  isMuted(id) {
    return this.muted.has(String(id || ''))
  }

  /** Se fue: se olvida su cubo. Silenciado sigue, por si vuelve. */
  forget(id) {
    this.inbox.delete(String(id || ''))
  }

  /** Las lineas para dibujar, sin las de los silenciados. */
  log() {
    return this.history
      .filter((entry) => !this.muted.has(entry.from))
      .map((entry) => ({ ...entry }))
  }
}

module.exports = {
  Chat,
  Bucket,
  clean,
  mask,
  CHAT_MAX,
  CHAT_RAW_MAX,
  SEND_BURST,
  SEND_EVERY_MS,
  RECEIVE_BURST,
  RECEIVE_EVERY_MS,
  HISTORY,
  MASK_CHAR,
  MAX_SENDERS
}
