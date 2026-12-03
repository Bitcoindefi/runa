'use strict'

/**
 * Deterministic noise for Hyperborea.
 *
 * Every cell of the continent is a pure function of (seed, x, y). Nothing is
 * stored: a chunk that falls out of the cache is regenerated bit for bit the
 * next time the camera reaches it, on every machine and in the browser.
 */

/** 32-bit integer hash of a lattice point. */
function hash2(seed, x, y) {
  let h = (seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/** Hash mapped to [0, 1). */
function rand2(seed, x, y) {
  return hash2(seed, x, y) / 4294967296
}

function smooth(t) {
  return t * t * (3 - 2 * t)
}

/**
 * Value noise in [0, 1) on a lattice of `scale` cells.
 * @param {number} seed
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 */
function valueNoise(seed, x, y, scale) {
  const fx = x / scale
  const fy = y / scale
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const tx = smooth(fx - x0)
  const ty = smooth(fy - y0)
  const a = rand2(seed, x0, y0)
  const b = rand2(seed, x0 + 1, y0)
  const c = rand2(seed, x0, y0 + 1)
  const d = rand2(seed, x0 + 1, y0 + 1)
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty
}

/**
 * Fractal sum of value noise, normalised back to [0, 1).
 * @param {number} seed
 * @param {number} x
 * @param {number} y
 * @param {number} scale - size of the largest feature, in cells
 * @param {number} [octaves]
 */
function fbm(seed, x, y, scale, octaves = 3) {
  let sum = 0
  let weight = 1
  let total = 0
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(seed + i * 1013, x, y, scale) * weight
    total += weight
    weight *= 0.5
    scale /= 2
  }
  return sum / total
}

/** Mulberry32, the same generator the rest of the game uses. */
function makeRng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

module.exports = { hash2, rand2, valueNoise, fbm, makeRng }
