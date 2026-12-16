'use strict'

/**
 * runa: los derechos sobre los cosmeticos (que items son de quien juega).
 *
 * Una caché aparte de las partidas, en /runa/entitlements.json (en la pagina,
 * bare-fs la guarda en localStorage como runa:fs:/runa/entitlements.json). No
 * entra en Player ni en SAVE_VERSION: no hace falta migrar nada y sobrevive a
 * una partida nueva. Forma:
 *
 *   { v: 1, comprador, equipado: { s, f, a, t, e, c },
 *     stellar: { [red]: { [G]: { cursor, items: [{ id, tx }] } } },
 *     recibos: [ ... ] }
 *
 * Un item es propio si se cumple cualquiera de estas:
 *   - es gratis, o es la cresta del reino de la partida;
 *   - hay un pago Stellar ya verificado en Horizon para una cuenta, en esta red;
 *   - hay un recibo con firma valida y `net` igual al del build.
 *
 * La caché se puede rehacer siempre: Stellar re-escaneando los pagos y los
 * recibos pidiendolos de nuevo con su codigo de compra. Por eso aca no hay nada
 * secreto: `comprador` es un id al azar para atar una compra a esta caché.
 *
 * Sin red ni criptografia propia: la firma de un recibo la verifica una funcion
 * que se inyecta (en la pagina, Keypair.verify de stellar-base), asi este
 * archivo entra igual en la terminal y en la version sin wallet.
 */

const { CATALOGO, item, validarLook, LOOK_SLOTS } = require('./cosmeticos.js')

const ARCHIVO = '/runa/entitlements.json'
const VERSION = 1

/** Las redes de los recibos firmados: uno de prueba nunca vale en la real. */
const NETS = Object.freeze(['stripe_test', 'stripe_live'])

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32(bytes) {
  let out = ''
  let bits = 0
  let value = 0
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31]
  return out
}

/** n bytes al azar: crypto del navegador si esta, si no Math.random. */
function azar(n) {
  const bytes = new Uint8Array(n)
  const c = globalThis.crypto
  if (c && typeof c.getRandomValues === 'function') return c.getRandomValues(bytes)
  for (let i = 0; i < n; i++) bytes[i] = Math.floor(Math.random() * 256)
  return bytes
}

/** Una caché nueva, sin nada mas que el comprador. */
function vacia(random = azar) {
  return { v: VERSION, comprador: base32(random(16)), equipado: {}, stellar: {}, recibos: [] }
}

const plain = (value) => !!value && typeof value === 'object' && !Array.isArray(value)

/** Lo leido, saneado. Otra version, o algo que no es una caché, empieza de cero. */
function limpiar(raw, random = azar) {
  if (!plain(raw) || raw.v !== VERSION || typeof raw.comprador !== 'string') return vacia(random)
  const comprador = /^[A-Z2-7]{16,64}$/.test(raw.comprador)
    ? raw.comprador
    : vacia(random).comprador
  const stellar = {}
  if (plain(raw.stellar)) {
    for (const [red, cuentas] of Object.entries(raw.stellar)) {
      if (!plain(cuentas)) continue
      for (const [cuenta, data] of Object.entries(cuentas)) {
        if (!plain(data) || !Array.isArray(data.items)) continue
        const items = data.items.filter(
          (entry) => plain(entry) && item(entry.id) && typeof entry.tx === 'string'
        )
        stellar[red] = stellar[red] || {}
        stellar[red][cuenta] = { cursor: String(data.cursor || ''), items }
      }
    }
  }
  const recibos = Array.isArray(raw.recibos) ? raw.recibos.filter(plain) : []
  return { v: VERSION, comprador, equipado: validarLook(raw.equipado), stellar, recibos }
}

/**
 * La caché de este equipo. Si no habia (o no se pudo leer) se crea una y se
 * guarda, asi el comprador queda fijo.
 *
 * @param {object} fs bare-fs (o el de localStorage de la pagina)
 */
function cargar(fs, opts = {}) {
  const archivo = opts.archivo || ARCHIVO
  const random = opts.random || azar
  let raw = null
  try {
    raw = JSON.parse(String(fs.readFileSync(archivo)))
  } catch {
    raw = null
  }
  const cache = limpiar(raw, random)
  if (!raw || raw.comprador !== cache.comprador) guardar(fs, cache, archivo)
  return cache
}

function guardar(fs, cache, archivo = ARCHIVO) {
  try {
    const dir = archivo.slice(0, archivo.lastIndexOf('/'))
    if (dir && typeof fs.mkdirSync === 'function') fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(archivo, JSON.stringify(cache) + '\n')
    return true
  } catch {
    return false
  }
}

/**
 * JSON canonico: claves ordenadas, sin espacios y sin `sig` arriba. Es lo que
 * se firma, asi el servidor y el cliente firman y verifican los mismos bytes.
 */
function canonico(value, top = true) {
  if (Array.isArray(value)) return '[' + value.map((one) => canonico(one, false)).join(',') + ']'
  if (plain(value)) {
    const keys = Object.keys(value)
      .filter((key) => !(top && key === 'sig') && value[key] !== undefined)
      .sort()
    return (
      '{' +
      keys.map((key) => JSON.stringify(key) + ':' + canonico(value[key], false)).join(',') +
      '}'
    )
  }
  return JSON.stringify(value)
}

/**
 * Si un recibo vale en este build. `ctx.net` es la red del build
 * ('stripe_test' o 'stripe_live'), `ctx.clave` la clave publica de los recibos
 * y `ctx.verificar(mensaje, firma, clave)` la que chequea la firma Ed25519.
 * Sin clave o sin verificador, ningun recibo vale.
 */
function verificarRecibo(recibo, ctx = {}) {
  if (!plain(recibo) || recibo.v !== 1) return false
  if (!NETS.includes(recibo.net) || recibo.net !== ctx.net) return false
  const found = item(recibo.item)
  if (!found || found.gratis) return false
  if (typeof recibo.sig !== 'string' || !recibo.sig) return false
  if (!ctx.clave || typeof ctx.verificar !== 'function') return false
  try {
    return ctx.verificar(canonico(recibo), recibo.sig, ctx.clave) === true
  } catch {
    return false
  }
}

/**
 * Si el item es de quien juega.
 *
 * @param {object} cache
 * @param {string} id
 * @param {{reino?: string, red?: string, net?: string, clave?: string,
 *   verificar?: Function}} [ctx]
 */
function posee(cache, id, ctx = {}) {
  const found = item(id)
  if (!found) return false
  if (found.gratis) return !found.reino || found.reino === ctx.reino
  if (!cache) return false
  const cuentas = ctx.red && cache.stellar && cache.stellar[ctx.red]
  if (cuentas) {
    for (const data of Object.values(cuentas)) {
      if (data.items.some((entry) => entry.id === id)) return true
    }
  }
  return (cache.recibos || []).some((recibo) => recibo.item === id && verificarRecibo(recibo, ctx))
}

/** Los ids propios, en el orden del catalogo. */
function propios(cache, ctx = {}) {
  return CATALOGO.filter((entry) => posee(cache, entry.id, ctx)).map((entry) => entry.id)
}

/** Ponerse un item propio en su ranura. Devuelve si se pudo. */
function equipar(cache, id, ctx = {}) {
  const found = item(id)
  if (!found || !posee(cache, id, ctx)) return false
  cache.equipado = { ...cache.equipado, [found.slot]: id }
  return true
}

/** Sacarse lo de una ranura. */
function quitar(cache, slot) {
  if (!LOOK_SLOTS.includes(slot) || !cache.equipado || !cache.equipado[slot]) return false
  const next = { ...cache.equipado }
  delete next[slot]
  cache.equipado = next
  return true
}

/**
 * Lo que se ve: lo equipado que sigue siendo propio con este contexto (la
 * cresta de RUNA no se ve en un heroe de NOX aunque haya quedado equipada).
 */
function lookDe(cache, ctx = {}) {
  const out = {}
  const equipado = validarLook(cache && cache.equipado)
  for (const [slot, id] of Object.entries(equipado)) {
    if (posee(cache, id, ctx)) out[slot] = id
  }
  return out
}

/** Guarda un recibo que vale, una sola vez por `ref`. */
function agregarRecibo(cache, recibo, ctx = {}) {
  if (!verificarRecibo(recibo, ctx)) return false
  if (cache.recibos.some((one) => one.ref && one.ref === recibo.ref && one.net === recibo.net)) {
    return false
  }
  cache.recibos.push({ ...recibo })
  return true
}

/**
 * Anota un pago Stellar ya verificado (lib/tienda-stellar.js lo chequea contra
 * Horizon). Un hash vale una sola vez, en cualquier cuenta.
 */
function agregarPagoStellar(cache, red, cuenta, pago) {
  if (!red || !cuenta || !pago || !item(pago.id) || typeof pago.tx !== 'string') return false
  const cuentas = (cache.stellar[red] = cache.stellar[red] || {})
  for (const data of Object.values(cuentas)) {
    if (data.items.some((entry) => entry.tx === pago.tx)) return false
  }
  const data = (cuentas[cuenta] = cuentas[cuenta] || { cursor: '', items: [] })
  data.items.push({ id: pago.id, tx: pago.tx })
  if (pago.cursor) data.cursor = String(pago.cursor)
  return true
}

module.exports = {
  ARCHIVO,
  VERSION,
  NETS,
  base32,
  vacia,
  limpiar,
  cargar,
  guardar,
  canonico,
  verificarRecibo,
  posee,
  propios,
  equipar,
  quitar,
  lookDe,
  agregarRecibo,
  agregarPagoStellar
}
