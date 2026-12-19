'use strict'

/**
 * Curvas de animacion e interpolacion, sin dependencias (easings.net).
 *
 * Runa dibuja con un reloj discreto: el menu avanza las vistas del Coloso cada
 * 450 ms y las del heroe o el yelmo cada 125 ms (ver README). Estas funciones
 * convierten un tiempo transcurrido en un valor suave para mover camaras,
 * barras de carga, avisos o cualquier transicion ASCII sin acumular logica de
 * tiempo repetida en cada modulo.
 *
 * Todo es puro: mismas entradas, mismo valor. Nada de estado global ni de
 * `Date.now()`, para que el render y las pruebas controlen su propio reloj.
 */

// Deja un valor dentro de [min, max]. Sin limites explicitos, normaliza a 0..1.
function clamp(value, min = 0, max = 1) {
  const lo = Math.min(min, max)
  const hi = Math.max(min, max)
  if (value < lo) return lo
  if (value > hi) return hi
  return value
}

// Interpolacion lineal con t recortado a 0..1: no se pasa de los extremos.
function lerp(from, to, t) {
  return from + (to - from) * clamp(t)
}

// Igual que lerp pero sin recortar t (util para extrapolar o rebotes).
function mix(from, to, t) {
  return from + (to - from) * t
}

// Posicion normalizada de value entre from y to. Devuelve 0 si no hay rango.
function inverseLerp(from, to, value) {
  if (from === to) return 0
  return clamp((value - from) / (to - from))
}

// Reasigna value de un rango de entrada a uno de salida, recortando el avance.
function remap(value, inMin, inMax, outMin, outMax) {
  return lerp(outMin, outMax, inverseLerp(inMin, inMax, value))
}

// Progreso 0..1 de una animacion segun el tiempo transcurrido y su duracion.
// Una duracion de cero (o menor) termina al instante en 1.
function progress(elapsed, duration) {
  if (!(duration > 0)) return 1
  return clamp(elapsed / duration)
}

const pow = Math.pow
const PI = Math.PI
const c1 = 1.70158
const c2 = c1 * 1.525
const c3 = c1 + 1
const c4 = (2 * PI) / 3
const c5 = (2 * PI) / 4.5
const n1 = 7.5625
const d1 = 2.75

function bounceOut(t) {
  if (t < 1 / d1) return n1 * t * t
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375
  return n1 * (t -= 2.625 / d1) * t + 0.984375
}

// Catalogo de curvas de easings.net. Cada una recibe y devuelve 0..1.
const EASINGS = {
  linear: (t) => t,
  easeInQuad: (t) => t * t,
  easeOutQuad: (t) => 1 - (1 - t) * (1 - t),
  easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - pow(-2 * t + 2, 2) / 2),
  easeInCubic: (t) => t * t * t,
  easeOutCubic: (t) => 1 - pow(1 - t, 3),
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2),
  easeInQuart: (t) => t * t * t * t,
  easeOutQuart: (t) => 1 - pow(1 - t, 4),
  easeInOutQuart: (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - pow(-2 * t + 2, 4) / 2),
  easeInSine: (t) => 1 - Math.cos((t * PI) / 2),
  easeOutSine: (t) => Math.sin((t * PI) / 2),
  easeInOutSine: (t) => -(Math.cos(PI * t) - 1) / 2,
  easeInExpo: (t) => (t === 0 ? 0 : pow(2, 10 * t - 10)),
  easeOutExpo: (t) => (t === 1 ? 1 : 1 - pow(2, -10 * t)),
  easeInBack: (t) => c3 * t * t * t - c1 * t * t,
  easeOutBack: (t) => 1 + c3 * pow(t - 1, 3) + c1 * pow(t - 1, 2),
  easeInOutBack: (t) =>
    t < 0.5
      ? (pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
      : (pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2,
  easeOutElastic: (t) =>
    t === 0 ? 0 : t === 1 ? 1 : pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1,
  easeInElastic: (t) =>
    t === 0 ? 0 : t === 1 ? 1 : -pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * c4),
  easeInOutElastic: (t) =>
    t === 0
      ? 0
      : t === 1
        ? 1
        : t < 0.5
          ? -(pow(2, 20 * t - 10) * Math.sin((20 * t - 11.125) * c5)) / 2
          : (pow(2, -20 * t + 10) * Math.sin((20 * t - 11.125) * c5)) / 2 + 1,
  easeOutBounce: bounceOut,
  easeInBounce: (t) => 1 - bounceOut(1 - t),
  easeInOutBounce: (t) =>
    t < 0.5 ? (1 - bounceOut(1 - 2 * t)) / 2 : (1 + bounceOut(2 * t - 1)) / 2
}

// Aplica una curva por nombre a t (0..1). Un nombre desconocido cae en lineal.
function ease(name, t) {
  const curve = EASINGS[name] || EASINGS.linear
  return curve(clamp(t))
}

/**
 * Anima un valor de `from` a `to` segun el tiempo transcurrido.
 *
 * Con `reduced: true` (preferencia de movimiento reducido, ver lib/preferences.js)
 * salta directo a `to`: respeta a quien marea la animacion sin ramificar el
 * codigo que llama. Devuelve siempre un numero listo para el render.
 */
function tween({
  from = 0,
  to = 1,
  elapsed = 0,
  duration = 0,
  easing = 'linear',
  reduced = false
} = {}) {
  if (reduced || !(duration > 0)) return to
  return mix(from, to, ease(easing, progress(elapsed, duration)))
}

module.exports = {
  clamp,
  lerp,
  mix,
  inverseLerp,
  remap,
  progress,
  ease,
  tween,
  EASINGS
}
