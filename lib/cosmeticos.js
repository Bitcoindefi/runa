'use strict'

/**
 * runa: el catalogo de cosmeticos.
 *
 * Datos puros, sin red ni cadena: va en todos los builds (la terminal, la
 * pagina, Steam y patch.gg). Un cosmetico cambia como se ve el heroe para los
 * demas y nunca el combate: no hay estadisticas aca.
 *
 * El `look` que viaja en la presencia (lib/net.js) es un objeto chico con una
 * clave por ranura y el id de un item del catalogo como valor. Lo que no sea un
 * id del catalogo para esa ranura se descarta (validarLook): un peer no puede
 * mandar colores, URLs ni modelos propios, solo nombrar algo de esta lista.
 *
 * Ranuras del look:
 *   s  tinte del cuerpo           f  marco del nombre
 *   a  aura (aro a los pies)      t  titulo junto al nombre
 *   e  espalda (capa, estandarte) c  cabeza (aureola)
 *
 * Precios: cada item lleva su historial. Un pago se valida contra el precio
 * vigente en la fecha del pago (precioVigente), asi una suba no invalida las
 * compras viejas al restaurarlas. `usdc` va en texto con 7 decimales (lo que
 * cuenta Stellar) y `usdCents` en centavos enteros (lo que cobra Stripe). El
 * minimo es 1.99 USD, por la comision de la tarjeta.
 */

const LOOK_SLOTS = Object.freeze(['s', 'f', 'a', 't', 'e', 'c'])

const SLOT_NAMES = Object.freeze({
  s: { es: 'Tinte', en: 'Dye' },
  f: { es: 'Marco del nombre', en: 'Name frame' },
  a: { es: 'Aura', en: 'Aura' },
  t: { es: 'Titulo', en: 'Title' },
  e: { es: 'Espalda', en: 'Back' },
  c: { es: 'Cabeza', en: 'Head' }
})

/** Largo maximo de un id: el memo `R1:<id>` queda en 19 bytes (Stellar admite 28). */
const MAX_ID = 16

/** La fecha desde la que valen los primeros precios. */
const LANZAMIENTO = '2026-12-08'

function precio(usd) {
  const cents = Math.round(usd * 100)
  return Object.freeze({
    desde: LANZAMIENTO,
    usdc: (cents / 100).toFixed(2) + '00000',
    usdCents: cents
  })
}

const CATALOGO = Object.freeze(
  [
    {
      id: 'tinte_brasa',
      slot: 's',
      nombre: { es: 'Tinte brasa', en: 'Ember dye' },
      // Multiplica el color del cuerpo (r, g, b): puede pasar de 1.
      tinte: [1.2, 0.62, 0.4],
      precios: [precio(1.99)]
    },
    {
      id: 'tinte_escarcha',
      slot: 's',
      nombre: { es: 'Tinte escarcha', en: 'Frost dye' },
      tinte: [0.7, 0.92, 1.25],
      precios: [precio(1.99)]
    },
    {
      id: 'cresta_runa',
      slot: 'f',
      nombre: { es: 'Cresta de RUNA', en: 'Crest of RUNA' },
      color: '#f2a65a',
      // Gratis para los heroes de RUNA.
      gratis: true,
      reino: 'runa',
      precios: []
    },
    {
      id: 'cresta_nox',
      slot: 'f',
      nombre: { es: 'Cresta de NOX', en: 'Crest of NOX' },
      color: '#a98bff',
      gratis: true,
      reino: 'nox',
      precios: []
    },
    {
      id: 'marco_oro',
      slot: 'f',
      nombre: { es: 'Marco de oro', en: 'Gold frame' },
      color: '#ffcf3a',
      precios: [precio(1.99)]
    },
    {
      id: 'aura_runa',
      slot: 'a',
      nombre: { es: 'Aura runica', en: 'Runic aura' },
      color: '#7af0c8',
      precios: [precio(2.99)]
    },
    {
      id: 'titulo_peregrino',
      slot: 't',
      nombre: { es: 'Titulo: Peregrino', en: 'Title: Pilgrim' },
      titulo: { es: 'Peregrino', en: 'Pilgrim' },
      precios: [precio(1.99)]
    },
    {
      id: 'capa_runa',
      slot: 'e',
      nombre: { es: 'Capa de RUNA', en: 'Cloak of RUNA' },
      // Hecho en Blender (assets/cosmeticos/): va de hijo del hueso, sin mover.
      modelo: { file: 'capa_runa.glb', hueso: 'Spine02' },
      precios: [precio(2.99)]
    },
    {
      id: 'capa_nox',
      slot: 'e',
      nombre: { es: 'Capa de NOX', en: 'Cloak of NOX' },
      modelo: { file: 'capa_nox.glb', hueso: 'Spine02' },
      precios: [precio(2.99)]
    },
    {
      id: 'estandarte',
      slot: 'e',
      nombre: { es: 'Estandarte', en: 'Banner' },
      modelo: { file: 'estandarte.glb', hueso: 'Spine02' },
      precios: [precio(1.99)]
    },
    {
      id: 'aureola',
      slot: 'c',
      nombre: { es: 'Aureola', en: 'Halo' },
      modelo: { file: 'aureola.glb', hueso: 'Head' },
      precios: [precio(3.99)]
    }
  ].map((item) => Object.freeze(item))
)

/** @type {Readonly<Record<string, object>>} */
const ITEMS = Object.freeze(Object.fromEntries(CATALOGO.map((item) => [item.id, item])))

function item(id) {
  return typeof id === 'string' && Object.hasOwn(ITEMS, id) ? ITEMS[id] : null
}

/**
 * El look de un peer o de la caché, saneado: solo las ranuras conocidas, cada
 * una con un id del catalogo de esa ranura. Lo demas se cae (queda el default,
 * que es no llevar nada).
 *
 * @param {unknown} value
 * @returns {Record<string, string>}
 */
function validarLook(value) {
  const out = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const slot of LOOK_SLOTS) {
    const id = value[slot]
    const found = item(id)
    if (found && found.slot === slot) out[slot] = id
  }
  return out
}

/** La fecha `AAAA-MM-DD` de un Date, un timestamp ISO o una fecha suelta. */
function dia(fecha) {
  if (fecha instanceof Date) {
    return Number.isNaN(fecha.getTime()) ? '' : fecha.toISOString().slice(0, 10)
  }
  const text = String(fecha || '')
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : ''
}

/**
 * El precio que valia un item en una fecha: el ultimo cuyo `desde` no pasa de
 * ella. null si es gratis o si la fecha es anterior a todos sus precios.
 */
function precioVigente(value, fecha = new Date()) {
  const found = typeof value === 'string' ? item(value) : value
  const when = dia(fecha)
  if (!found || !when || !Array.isArray(found.precios)) return null
  let best = null
  for (const entry of found.precios) {
    if (entry.desde <= when && (!best || entry.desde >= best.desde)) best = entry
  }
  return best
}

/** Los centavos como los lee la gente: 299 -> "2.99". */
function usd(cents) {
  return (Math.max(0, Math.round(Number(cents) || 0)) / 100).toFixed(2)
}

module.exports = {
  LOOK_SLOTS,
  SLOT_NAMES,
  MAX_ID,
  LANZAMIENTO,
  CATALOGO,
  ITEMS,
  item,
  validarLook,
  precioVigente,
  usd
}
