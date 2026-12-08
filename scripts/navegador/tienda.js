'use strict'

// La tienda de cosmeticos de la pagina (lib/cosmeticos.js). En esta version no
// vende nada todavia: solo sabe preguntar si el sitio tiene la tienda
// (/api/tienda/salud). El boton aparece recien cuando el paquete la trae
// (juego.tienda), la pagina no corre en Steam (runa://) y el sitio responde;
// asi no aparece en la copia de GitHub Pages ni en el visor local. La version
// sin wallet la cambia por sin-tienda.js al empaquetar.

const SALUD = 'api/tienda/salud'

/**
 * Lo que dice el sitio de su tienda, o null si no tiene (o no contesta bien).
 *
 * @param {Function} [fetchFn] fetch del navegador (uno falso en las pruebas)
 * @returns {Promise<{stripe: boolean, red: string}|null>}
 */
async function salud(fetchFn = globalThis.fetch) {
  if (typeof fetchFn !== 'function') return null
  try {
    const response = await fetchFn(SALUD, { cache: 'no-store' })
    if (!response || !response.ok) return null
    const data = await response.json()
    if (!data || data.ok !== true) return null
    return { stripe: !!data.stripe, red: typeof data.red === 'string' ? data.red : '' }
  } catch {
    return null
  }
}

module.exports = { disabled: false, SALUD, salud }
