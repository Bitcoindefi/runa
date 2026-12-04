'use strict'

/**
 * Descubrir el mundo y viajar rapido: las piedras de viaje, la niebla de guerra
 * y las reglas para saltar de una piedra a otra.
 *
 * Tres decisiones lo sostienen.
 *
 *  1. Las piedras son datos con su celda, nunca una letra en el arte del mapa.
 *     El arte lo dibuja otro y una letra nueva seria una puerta nueva para
 *     map.js. Las pruebas comprueban que cada celda se pueda pisar.
 *
 *  2. Este archivo no requiere nada. shop.js guarda el atlas en la ficha del
 *     jugador y field.js ya requiere shop.js: si esto leyera los mapas o el campo
 *     armaria un ciclo. Por eso las medidas de cada region llegan como argumento
 *     y Y_SCALE se repite (una prueba lo compara con el de field.js).
 *
 *  3. La niebla es gruesa a proposito: un bit por bloque de BLOCK x BLOCK celdas,
 *     guardado como base64. La pradera entera son 147 bytes, asi que el guardado
 *     que se escribe en cada tecla no crece. Solo tienen niebla la pradera, los
 *     pisos de la cripta, los campamentos e Hiperborea (con bloques mas grandes,
 *     ver BLOCKS); RUNA, NOX y los demas mapas fijos se ven enteros desde el
 *     principio.
 */

/** Celdas por lado de un bloque de niebla. */
const BLOCK = 4

/**
 * Las regiones con otro tamano de bloque. Hiperborea mide 4096 x 2048 celdas:
 * con bloques de 4 su niebla pesaria 64 KB en cada guardado, con bloques de 32
 * pesa 1 KB. El heroe ve tambien mas lejos ahi (SIGHTS), asi cada paso despeja
 * algo.
 */
const BLOCKS = Object.freeze({ hyperborea: 32 })
const SIGHTS = Object.freeze({ hyperborea: 48 })

/** El lado del bloque de niebla de una region. */
function blockOf(region) {
  return BLOCKS[String(region || '')] || BLOCK
}

/** Una fila de la terminal mide el doble que una columna (lib/field.js Y_SCALE). */
const Y_SCALE = 2

/** Lo que se ve alrededor del heroe, en celdas visuales (una fila vale dos). */
const SIGHT = 16

/** Lo cerca que hay que pasar de una piedra para descubrirla o usarla. */
const DISCOVER_RADIUS = 5

/**
 * Lo que cuesta viajar. Cero: el oro ya tiene donde gastarse y Leonardo pidio el
 * viaje rapido como comodidad, no como peaje. La regla del oro igual existe y
 * tiene prueba, por si un dia hace falta otro sumidero.
 */
const TRAVEL_FEE = 0

/**
 * Las piedras de viaje. `region` es el id de region de la pagina (tripo-estado.js
 * regionOf): 'city', 'nox', 'field' o 'hyperborea'. `kingdom` dice a que reino pertenece la
 * piedra, para elegir la de casa.
 */
const WAYSTONES = Object.freeze(
  [
    // Al norte de la plaza de los heroes, sobre el pasto junto a la avenida: lejos
    // de la estatua para que E no abra el ranking.
    { id: 'runa-plaza', name: 'plaza de RUNA', region: 'city', kingdom: 'runa', x: 166, y: 136 },
    // Al norte de la plaza del eclipse, del mismo lado de la avenida que en RUNA.
    { id: 'nox-plaza', name: 'plaza de NOX', region: 'nox', kingdom: 'nox', x: 166, y: 140 },
    // Frente al porton K del castillo, al costado del camino que llega.
    {
      id: 'castle-gate',
      name: 'porton del castillo',
      region: 'city',
      kingdom: 'runa',
      x: 166,
      y: 57
    },
    // Sobre el camino empedrado que sale del porton de RUNA.
    {
      id: 'meadow-west',
      name: 'porton oeste de la pradera',
      region: 'field',
      kingdom: 'runa',
      x: 14,
      y: 36
    },
    // Sobre las losas que salen del porton de NOX.
    {
      id: 'meadow-east',
      name: 'porton este de la pradera',
      region: 'field',
      kingdom: 'nox',
      x: 246,
      y: 38
    },
    // En el camino, a cinco pasos de la puerta X: salir de la cripta ya la ve.
    {
      id: 'crypt-entrance',
      name: 'entrada de la cripta',
      region: 'field',
      kingdom: null,
      x: 138,
      y: 65
    },
    // En el camino, afuera del circulo de menhires del portal.
    {
      id: 'colossus-portal',
      name: 'portal del Coloso',
      region: 'field',
      kingdom: null,
      x: 170,
      y: 14
    },
    // Capitulo Cero (lib/chapter-zero/continent.js): las piedras de Hiperborea.
    // El continente las estampa con su arte en estas mismas celdas.
    ...[
      ['arribo', 'piedra del arribo', 1712, 1268],
      ['torre', 'piedra de la torre', 2064, 1046],
      ['pinos', 'piedra de los pinos blancos', 1180, 700],
      ['lago', 'piedra del lago helado', 2860, 1440],
      ['tumulos', 'piedra de los tumulos', 980, 1760],
      ['thule', 'piedra de ultima thule', 3560, 380]
    ].map(([id, name, x, y]) => ({
      id: 'hyperborea-' + id,
      name,
      region: 'hyperborea',
      kingdom: null,
      x,
      y
    }))
  ].map((stone) => Object.freeze(stone))
)

const BY_ID = new Map(WAYSTONES.map((stone) => [stone.id, stone]))

/** Las piedras que conoce de entrada quien nace en cada reino. */
const HOME = Object.freeze({ runa: 'runa-plaza', nox: 'nox-plaza' })

/**
 * Por que no se puede viajar, en castellano: la terminal y la pagina lo
 * traducen con lib/locales/en.json.
 */
const REASONS = Object.freeze({
  missing: 'esa piedra de viaje no existe',
  unknown: 'todavia no descubriste esa piedra de viaje',
  duel: 'no podes viajar durante un duelo',
  challenge: 'no podes viajar con un desafio pendiente',
  combat: 'no podes viajar durante un combate',
  crypt: 'no podes viajar desde la cripta: sali por las escaleras',
  camp: 'no podes viajar desde un asentamiento: sali por la puerta U',
  boss: 'no podes viajar desde las ruinas del Coloso: volve por el portal',
  tower: 'no podes viajar desde la torre de babel: baja por las escaleras',
  here: 'ya estas en esa piedra de viaje',
  gold: 'no te alcanza el oro para viajar'
})

/** @param {string} id */
function waystoneById(id) {
  return BY_ID.get(String(id)) || null
}

/** La piedra de casa de un reino ('runa' si no se sabe). */
function homeWaystone(realm) {
  return HOME[String(realm || '').toLowerCase()] || HOME.runa
}

/**
 * Si una region tiene niebla: la pradera, cada piso de la cripta, cada
 * campamento e Hiperborea.
 */
function fogged(region) {
  const id = String(region || '')
  return (
    id === 'field' ||
    id === 'hyperborea' ||
    /^crypt-\d+$/.test(id) ||
    (id.startsWith('camp:') && id.length > 5)
  )
}

/** Distancia como la lee el ojo: una fila vale Y_SCALE columnas. */
function vdist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, (ay - by) * Y_SCALE)
}

/**
 * La piedra mas cercana en `region` a `radius` celdas visuales o menos, o null.
 * @param {string} region
 * @param {number} x
 * @param {number} y
 * @param {number} [radius]
 */
function nearWaystone(region, x, y, radius = DISCOVER_RADIUS) {
  let best = null
  let bestDistance = Infinity
  for (const stone of WAYSTONES) {
    if (stone.region !== region) continue
    const distance = vdist(stone.x, stone.y, x, y)
    if (distance > radius || distance >= bestDistance) continue
    best = stone
    bestDistance = distance
  }
  return best
}

// --- base64 sin Buffer: Bare no lo trae y el guardado tiene que ser texto -----

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const LOOKUP = new Map([...ALPHABET].map((ch, index) => [ch, index]))

function toBase64(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0
    const n = (a << 16) | (b << 8) | c
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63]
    out += i + 1 < bytes.length ? ALPHABET[(n >> 6) & 63] : '='
    out += i + 2 < bytes.length ? ALPHABET[n & 63] : '='
  }
  return out
}

/** @returns {Uint8Array|null} null si no es base64 */
function fromBase64(text) {
  const clean = String(text || '').replace(/=+$/, '')
  if (clean.length % 4 === 1) return null
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let bits = 0
  let value = 0
  let at = 0
  for (const ch of clean) {
    const digit = LOOKUP.get(ch)
    if (digit === undefined) return null
    value = (value << 6) | digit
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes[at++] = (value >> bits) & 255
    }
  }
  return bytes
}

// --- La niebla ------------------------------------------------------------------

/** Una grilla de niebla vacia para un mapa de width x height celdas. */
function fogGrid(width, height, block = BLOCK) {
  const cols = Math.max(1, Math.ceil(Math.max(1, Math.floor(Number(width) || 1)) / block))
  const rows = Math.max(1, Math.ceil(Math.max(1, Math.floor(Number(height) || 1)) / block))
  return { cols, rows, bits: new Uint8Array(Math.ceil((cols * rows) / 8)) }
}

/** '65x18:BASE64': las medidas en bloques y los bits, el primero en el bit bajo. */
function encodeFog(grid) {
  return `${grid.cols}x${grid.rows}:${toBase64(grid.bits)}`
}

/** @returns {{cols: number, rows: number, bits: Uint8Array}|null} */
function decodeFog(code) {
  const match = /^(\d{1,4})x(\d{1,4}):([A-Za-z0-9+/]*={0,2})$/.exec(String(code || ''))
  if (!match) return null
  const cols = Number(match[1])
  const rows = Number(match[2])
  if (!cols || !rows) return null
  const bits = fromBase64(match[3])
  const size = Math.ceil((cols * rows) / 8)
  if (!bits || bits.length < size) return null
  return { cols, rows, bits: bits.slice(0, size) }
}

function blockSeen(grid, bx, by) {
  if (bx < 0 || by < 0 || bx >= grid.cols || by >= grid.rows) return false
  const index = by * grid.cols + bx
  return (grid.bits[index >> 3] & (1 << (index & 7))) !== 0
}

/**
 * Lo que el jugador sabe del mundo: las piedras que descubrio y la niebla de
 * cada region. Va dentro de la ficha (lib/shop.js Player) y se guarda con ella.
 */
class Atlas {
  /**
   * @param {{waystones?: string[], fog?: Object<string, string>}} [raw]
   */
  constructor(raw = {}) {
    const data = raw && typeof raw === 'object' ? raw : {}
    this.waystones = new Set()
    for (const id of Array.isArray(data.waystones) ? data.waystones : []) {
      if (BY_ID.has(String(id))) this.waystones.add(String(id))
    }
    /** @type {Map<string, {cols: number, rows: number, bits: Uint8Array}>} */
    this.fog = new Map()
    /** Sube con cada cambio: quien dibuja el atlas sabe cuando rearmarlo. */
    this.revision = 0
    const fog = data.fog && typeof data.fog === 'object' ? data.fog : {}
    for (const [region, code] of Object.entries(fog)) {
      const grid = fogged(region) ? decodeFog(code) : null
      if (grid) this.fog.set(region, grid)
    }
  }

  /** Un Atlas, un guardado de uno o nada. */
  static from(value) {
    return value instanceof Atlas ? value : new Atlas(value || {})
  }

  /** @param {string} id */
  knows(id) {
    return this.waystones.has(String(id))
  }

  /**
   * @param {string} id
   * @returns {boolean} true si la piedra es nueva
   */
  discover(id) {
    const key = String(id)
    if (!BY_ID.has(key) || this.waystones.has(key)) return false
    this.waystones.add(key)
    this.revision++
    return true
  }

  /**
   * Despejar la niebla alrededor de (x, y) en una region de width x height
   * celdas: cada bloque cuyo centro cae a SIGHT celdas visuales o menos, y
   * siempre el bloque donde esta el heroe.
   *
   * @returns {number} los bloques que se despejaron recien
   */
  reveal(region, x, y, width, height, sight = SIGHTS[region] || SIGHT) {
    if (!fogged(region)) return 0
    const cx = Math.floor(Number(x))
    const cy = Math.floor(Number(y))
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return 0
    const block = blockOf(region)
    let grid = this.fog.get(region)
    const fresh = fogGrid(width, height, block)
    if (!grid || grid.cols !== fresh.cols || grid.rows !== fresh.rows) {
      // Un mapa que cambio de tamano empieza de nuevo: los bits viejos ya no
      // caerian en el mismo lugar.
      grid = fresh
      this.fog.set(region, grid)
    }
    const span = Math.ceil(sight / block) + 1
    const hx = Math.floor(cx / block)
    const hy = Math.floor(cy / block)
    let opened = 0
    for (let by = hy - span; by <= hy + span; by++) {
      for (let bx = hx - span; bx <= hx + span; bx++) {
        if (bx < 0 || by < 0 || bx >= grid.cols || by >= grid.rows) continue
        const near = vdist(bx * block + block / 2, by * block + block / 2, cx + 0.5, cy + 0.5)
        if (near > sight && !(bx === hx && by === hy)) continue
        const index = by * grid.cols + bx
        const mask = 1 << (index & 7)
        if (grid.bits[index >> 3] & mask) continue
        grid.bits[index >> 3] |= mask
        opened++
      }
    }
    if (opened) this.revision++
    return opened
  }

  /** Si la celda ya se vio. Las regiones sin niebla se ven siempre. */
  revealed(region, x, y) {
    if (!fogged(region)) return true
    const grid = this.fog.get(region)
    if (!grid) return false
    const block = blockOf(region)
    return blockSeen(grid, Math.floor(x / block), Math.floor(y / block))
  }

  /** Cuantos bloques de la region se vieron (0 si nunca se entro). */
  explored(region) {
    const grid = this.fog.get(region)
    if (!grid) return 0
    let count = 0
    for (const byte of grid.bits) {
      for (let v = byte; v; v &= v - 1) count++
    }
    return count
  }

  /** El codigo de la niebla de una region ('' si nunca se entro). */
  fogCode(region) {
    const grid = this.fog.get(region)
    return grid ? encodeFog(grid) : ''
  }

  toJSON() {
    const fog = {}
    for (const region of [...this.fog.keys()].sort()) fog[region] = encodeFog(this.fog.get(region))
    return {
      waystones: WAYSTONES.filter((stone) => this.waystones.has(stone.id)).map((stone) => stone.id),
      fog
    }
  }
}

/**
 * Lo que impide viajar desde donde se esta, sin mirar el destino: un duelo, un
 * desafio pendiente, un combate, o estar adentro de la cripta, un campamento,
 * las ruinas del Coloso o la torre de babel. null si se puede.
 *
 * @param {{region?: string, fighting?: boolean, duel?: boolean, challenge?: boolean}} at
 * @returns {{ok: false, reason: string, text: string}|null}
 */
function travelBlocked(at = {}) {
  const region = String(at.region || '')
  let reason = null
  if (at.duel) reason = 'duel'
  else if (at.challenge) reason = 'challenge'
  else if (at.fighting) reason = 'combat'
  else if (/^crypt-\d+$/.test(region)) reason = 'crypt'
  else if (region.startsWith('camp:')) reason = 'camp'
  else if (region === 'boss') reason = 'boss'
  else if (/^babel-\d+$/.test(region)) reason = 'tower'
  return reason ? { ok: false, reason, text: REASONS[reason] } : null
}

/**
 * Si se puede viajar a la piedra `id` desde `at`.
 *
 * @param {object} at
 * @param {(id: string) => boolean} at.knows - si la piedra ya se descubrio
 * @param {string} at.region
 * @param {number} at.x
 * @param {number} at.y
 * @param {boolean} [at.fighting]
 * @param {boolean} [at.duel]
 * @param {boolean} [at.challenge]
 * @param {number} [at.gold]
 * @param {number} [at.fee] - TRAVEL_FEE si falta
 * @param {string} id
 * @returns {{ok: boolean, reason: string|null, text: string, fee: number}}
 */
function travelCheck(at, id) {
  const fee = Math.max(0, Math.floor(Number(at && at.fee !== undefined ? at.fee : TRAVEL_FEE)))
  const refuse = (reason) => ({ ok: false, reason, text: REASONS[reason], fee })
  const stone = waystoneById(id)
  if (!stone) return refuse('missing')
  if (!(at && typeof at.knows === 'function' && at.knows(stone.id))) return refuse('unknown')
  const blocked = travelBlocked(at)
  if (blocked) return { ...blocked, fee }
  if (at.region === stone.region && vdist(stone.x, stone.y, at.x, at.y) <= DISCOVER_RADIUS) {
    return refuse('here')
  }
  if (fee > 0 && !(Number(at.gold) >= fee)) return refuse('gold')
  return { ok: true, reason: null, text: '', fee }
}

module.exports = {
  BLOCK,
  BLOCKS,
  blockOf,
  Y_SCALE,
  SIGHT,
  DISCOVER_RADIUS,
  TRAVEL_FEE,
  WAYSTONES,
  REASONS,
  Atlas,
  waystoneById,
  homeWaystone,
  fogged,
  nearWaystone,
  fogGrid,
  encodeFog,
  decodeFog,
  toBase64,
  fromBase64,
  travelBlocked,
  travelCheck
}
