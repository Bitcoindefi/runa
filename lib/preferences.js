'use strict'

/**
 * Preferencias de accesibilidad leidas del entorno (gameaccessibilityguidelines.com).
 *
 * Runa corre en terminal: no hay un panel de opciones grafico, pero si hay
 * convenciones de entorno que mucha gente ya usa. Este modulo las junta en un
 * solo lugar para que el render y las animaciones respeten:
 *
 *   - Color: el estandar NO_COLOR (https://no-color.org). Si esta definida y no
 *     vacia, se apaga el color; FORCE_COLOR lo vuelve a encender.
 *   - Movimiento: RUNA_REDUCED_MOTION / REDUCED_MOTION / PREFERS_REDUCED_MOTION.
 *     Util para quien se marea con las vueltas del Coloso o las barras animadas;
 *     `tween()` de lib/easing.js ya acepta ese `reduced` para saltar al destino.
 *
 * Es puro e inyectable: recibe un mapa de entorno y nunca toca estado global,
 * asi las pruebas y cada partida controlan sus propias preferencias.
 */

// Interpreta un valor de entorno como booleano. Ausente, vacio, "0", "false",
// "no" y "off" (en cualquier mayuscula) cuentan como apagado; el resto, encendido.
function envFlag(value) {
  if (value === undefined || value === null) return false
  const text = String(value).trim().toLowerCase()
  if (text === '') return false
  return !['0', 'false', 'no', 'off'].includes(text)
}

// Mejor esfuerzo para encontrar el entorno real sin romper fuera de Bare/Node.
function defaultEnv() {
  try {
    if (typeof process !== 'undefined' && process && process.env) return process.env
  } catch {
    // Algunos runtimes no exponen `process`; seguimos con un mapa vacio.
  }
  return {}
}

/**
 * Lee las preferencias de accesibilidad de un mapa de entorno.
 *
 * Devuelve un objeto estable `{ color, reducedMotion, motion }` donde `motion`
 * es `'reduced'` o `'full'` para quien prefiera leerlo como texto.
 */
function readPreferences(env = defaultEnv()) {
  const source = env || {}
  // FORCE_COLOR gana sobre NO_COLOR: quien lo pide explicitamente ve color.
  const color = envFlag(source.FORCE_COLOR) || !envFlag(source.NO_COLOR)
  const reducedMotion =
    envFlag(source.RUNA_REDUCED_MOTION) ||
    envFlag(source.REDUCED_MOTION) ||
    envFlag(source.PREFERS_REDUCED_MOTION)
  return {
    color,
    reducedMotion,
    motion: reducedMotion ? 'reduced' : 'full'
  }
}

module.exports = { readPreferences, envFlag }
