// La pintura de lo que se arma con bloques en el codigo (Kit, pradera.js): madera, piedra,
// cuero, paja, tela y ladrillo en pinceladas, para que una empalizada se vea hecha por la
// misma mano que el heroe. No baja nada: se pinta una vez en un canvas, en grises, y cada
// pieza conserva su color.
//
//  - Cada pieza dice de que es con su color (materialDe) y lleva la veta a lo largo.
//  - Los filos de las cajas van gastados y claros, y lo que toca el piso, mas oscuro.
//  - Seis dibujos en dos texturas que se repiten: uno por canal.
import * as THREE from 'three'

// Este modulo corre en el navegador; el lint del repo lo revisa como codigo de Node.
const { document } = globalThis

export const MATERIAL = {
  nada: 0,
  madera: 1,
  piedra: 2,
  cuero: 3,
  paja: 4,
  tela: 5,
  ladrillo: 6,
  liso: 7
}

// Cuantos metros mide el dibujo antes de repetirse: a lo ancho y a lo largo de la veta.
const MEDIDA = [
  [1, 1],
  [0.9, 1.8],
  [1.7, 1.7],
  [1.9, 1.9],
  [1.3, 1.3],
  [1.1, 1.1],
  [2.4, 2.4],
  [1.7, 1.7]
]

const LADO = 512

function lienzo(fondo) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = LADO
  const g = canvas.getContext('2d', { willReadFrequently: true })
  g.fillStyle = gris(fondo)
  g.fillRect(0, 0, LADO, LADO)
  return g
}
const gris = (v, a = 1) => `rgba(${v},${v},${v},${a})`

function azar(seed) {
  return (a = 0, b = 1) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
    return a + ((b - a) * (seed >>> 8)) / 16777216
  }
}

// Dibuja nueve veces, corrido un lado, para que el dibujo se repita sin costura.
function repetido(g, x, y, r, draw) {
  for (const dx of [-LADO, 0, LADO]) {
    for (const dy of [-LADO, 0, LADO]) {
      if (x + dx + r < 0 || x + dx - r > LADO || y + dy + r < 0 || y + dy - r > LADO) continue
      g.save()
      g.translate(x + dx, y + dy)
      draw()
      g.restore()
    }
  }
}

// Pinceladas: manchas alargadas de un tono, giradas `giro` (0 es a lo largo de la veta).
function pinceladas(g, r, cuantas, { largo, ancho, tonos, giro = 0.1, fuerza = 0.5 }) {
  for (let i = 0; i < cuantas; i++) {
    const l = r(...largo)
    const w = r(...ancho)
    const turn = r(-giro, giro)
    const tone = Math.round(r(...tonos))
    const a = r(0.35, 1) * fuerza
    repetido(g, r(0, LADO), r(0, LADO), l, () => {
      g.rotate(turn)
      g.fillStyle = gris(tone, a)
      g.beginPath()
      g.ellipse(0, 0, w, l, 0, 0, Math.PI * 2)
      g.fill()
    })
  }
}

function madera() {
  const g = lienzo(132)
  const r = azar(311)
  pinceladas(g, r, 260, { largo: [50, 190], ancho: [4, 15], tonos: [84, 190], giro: 0.03 })
  // Las vetas, finas y oscuras, con su luz al lado.
  for (let i = 0; i < 46; i++) {
    const l = r(60, 230)
    const curva = r(-9, 9)
    const w = r(1.5, 4)
    repetido(g, r(0, LADO), r(0, LADO), l, () => {
      for (const [dx, tone, a] of [
        [0, 42, 0.75],
        [w * 1.1, 214, 0.35]
      ]) {
        g.strokeStyle = gris(tone, a)
        g.lineWidth = w
        g.lineCap = 'round'
        g.beginPath()
        g.moveTo(dx, -l / 2)
        g.quadraticCurveTo(dx + curva, 0, dx, l / 2)
        g.stroke()
      }
    })
  }
  // Nudos.
  for (let i = 0; i < 4; i++) {
    repetido(g, r(0, LADO), r(0, LADO), 40, () => {
      for (const [k, tone] of [
        [20, 92],
        [13, 156],
        [7, 50]
      ]) {
        g.fillStyle = gris(tone, 0.8)
        g.beginPath()
        g.ellipse(0, 0, k * 0.62, k * 1.25, 0, 0, Math.PI * 2)
        g.fill()
      }
    })
  }
  return g
}

function piedra() {
  const g = lienzo(128)
  const r = azar(77)
  pinceladas(g, r, 190, { largo: [20, 70], ancho: [14, 44], tonos: [84, 184], giro: 1.6 })
  pinceladas(g, r, 220, { largo: [6, 18], ancho: [4, 12], tonos: [70, 205], giro: 1.6 })
  // Grietas cortas con el borde claro.
  for (let i = 0; i < 15; i++) {
    const pts = [[0, 0]]
    let a = r(0, 6.28)
    for (let k = 0; k < 4; k++) {
      a += r(-0.7, 0.7)
      const [x, y] = pts[k]
      pts.push([x + Math.cos(a) * r(10, 26), y + Math.sin(a) * r(10, 26)])
    }
    repetido(g, r(0, LADO), r(0, LADO), 100, () => {
      for (const [d, tone, w] of [
        [2.5, 212, 3],
        [0, 46, 3.4]
      ]) {
        g.strokeStyle = gris(tone, 0.7)
        g.lineWidth = w
        g.lineJoin = 'round'
        g.beginPath()
        pts.forEach(([x, y], k) => (k ? g.lineTo(x + d, y + d) : g.moveTo(x + d, y + d)))
        g.stroke()
      }
    })
  }
  return g
}

function cuero() {
  const g = lienzo(140)
  const r = azar(505)
  pinceladas(g, r, 130, { largo: [40, 120], ancho: [24, 70], tonos: [104, 178], giro: 1.6 })
  pinceladas(g, r, 320, { largo: [10, 34], ancho: [2, 5], tonos: [88, 196], giro: 0.35 })
  // Las pieles van cosidas: una costura por lado, con sus puntadas cruzadas.
  for (const [x0, y0, x1, y1] of [
    [LADO / 2, 0, LADO / 2, LADO],
    [0, LADO * 0.3, LADO, LADO * 0.3]
  ]) {
    const n = 11
    for (const [dx, tone, w] of [
      [4, 206, 6],
      [0, 58, 6]
    ]) {
      g.strokeStyle = gris(tone, 0.7)
      g.lineWidth = w
      g.beginPath()
      g.moveTo(x0 + dx, y0 + dx)
      g.lineTo(x1 + dx, y1 + dx)
      g.stroke()
    }
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n
      const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]
      g.strokeStyle = gris(216, 0.9)
      g.lineWidth = 5
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(x - 11, y - 11)
      g.lineTo(x + 11, y + 11)
      g.stroke()
    }
  }
  return g
}

function paja() {
  const g = lienzo(92)
  const r = azar(909)
  // Manojos en hileras que se pisan, con la punta oscura.
  const hileras = 4
  for (let fila = 0; fila < hileras; fila++) {
    const y = (fila * LADO) / hileras
    for (let i = 0; i < 74; i++) {
      const l = r(96, 158)
      const w = r(4, 10)
      const tone = Math.round(r(96, 212))
      const turn = r(-0.12, 0.12)
      repetido(g, r(0, LADO), y, 180, () => {
        g.rotate(turn)
        g.fillStyle = gris(tone, 0.9)
        g.beginPath()
        g.moveTo(-w / 2, 0)
        g.lineTo(w / 2, 0)
        g.lineTo(0, l)
        g.fill()
      })
    }
    repetido(g, LADO / 2, y, LADO, () => {
      const shade = g.createLinearGradient(0, 0, 0, 46)
      shade.addColorStop(0, gris(20, 0.6))
      shade.addColorStop(1, gris(20, 0))
      g.fillStyle = shade
      g.fillRect(-LADO / 2, 0, LADO, 46)
    })
  }
  return g
}

function tela() {
  const g = lienzo(138)
  const r = azar(1201)
  // Pliegues anchos a lo largo y un tejido apenas.
  pinceladas(g, r, 60, { largo: [120, 260], ancho: [14, 40], tonos: [92, 188], giro: 0.06 })
  pinceladas(g, r, 420, {
    largo: [8, 24],
    ancho: [1.5, 3],
    tonos: [100, 184],
    giro: 0.05,
    fuerza: 0.4
  })
  return g
}

function ladrillo() {
  const g = lienzo(60)
  const r = azar(1777)
  const filas = 6
  const alto = LADO / filas
  for (let fila = 0; fila < filas; fila++) {
    let x = (fila % 2) * 52
    const fin = x + LADO
    while (x < fin - 8) {
      let w = r(92, 158)
      if (fin - x - w < 70) w = fin - x
      const tone = r(104, 168)
      const [ww, hh] = [w - 9, alto - 9]
      const trazos = Array.from({ length: 9 }, () => [
        r(0, ww),
        r(0, hh),
        r(10, 34),
        r(4, 13),
        r(-34, 34)
      ])
      const at = x
      repetido(g, at, fila * alto, 170, () => {
        g.beginPath()
        g.roundRect(4, 4, ww, hh, 11)
        g.fillStyle = gris(Math.round(tone))
        g.fill()
        g.save()
        g.clip()
        for (const [tx, ty, tw, th, dt] of trazos) {
          g.fillStyle = gris(Math.round(tone + dt), 0.5)
          g.beginPath()
          g.ellipse(4 + tx, 4 + ty, tw, th, 0.2, 0, Math.PI * 2)
          g.fill()
        }
        // La luz arriba y la sombra abajo, como talladas.
        g.fillStyle = gris(228, 0.55)
        g.fillRect(4, 4, ww, 7)
        g.fillStyle = gris(34, 0.45)
        g.fillRect(4, hh - 5, ww, 9)
        g.restore()
      })
      x += w
    }
  }
  return g
}

// Tres dibujos en grises en los tres canales de una textura.
function juntar(lista) {
  const fuentes = lista.map((draw) => draw().getImageData(0, 0, LADO, LADO).data)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = LADO
  const g = canvas.getContext('2d')
  const out = g.createImageData(LADO, LADO)
  for (let i = 0; i < out.data.length; i += 4) {
    for (let k = 0; k < 3; k++) out.data[i + k] = fuentes[k][i]
    out.data[i + 3] = 255
  }
  g.putImageData(out, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

/** Un dibujo en grises, de 512 de lado, para pintar otra textura con el (cripta.js). */
export const dibujo = (cual) => ({ piedra, ladrillo })[cual]().canvas

// Lo oscuro va frio y lo claro, calido, como en la ropa del heroe.
export const FRIO = 'vec3( 0.44, 0.43, 0.52 )'
export const CALIDO = 'vec3( 1.66, 1.56, 1.38 )'

let pintadas = null
/** Las dos texturas, pintadas la primera vez. Son de todos los mapas: no se sueltan. */
export function pinturas() {
  if (!pintadas) {
    pintadas = [juntar([madera, piedra, cuero]), juntar([paja, tela, ladrillo])]
  }
  return pintadas
}

// Los colores que no se adivinan por su tono.
const SABIDOS = new Map()
/** Dice de que material es cada uno de esos colores. */
export function esDe(material, ...colores) {
  for (const hex of colores) SABIDOS.set(hex, MATERIAL[material])
}

const HSL = {}
const TONO = new THREE.Color()
/** El material de un color: los pardos son madera, los grises piedra y el resto tela. */
export function materialDe(hex) {
  if (SABIDOS.has(hex)) return SABIDOS.get(hex)
  const { h, s, l } = TONO.setHex(hex).getHSL(HSL, THREE.SRGBColorSpace)
  if (l > 0.82 || l < 0.1) return MATERIAL.liso
  if (s < 0.16) return MATERIAL.piedra
  return h > 0.03 && h < 0.14 ? MATERIAL.madera : MATERIAL.tela
}

// Lejos de todo filo: lo que no es una caja no los lleva.
const LEJOS = 9
const A = new THREE.Vector3()
const B = new THREE.Vector3()
const N = new THREE.Vector3()
let cuantas = 0

/**
 * Le pone a una pieza sin indices, todavia sin ubicar, por donde va la pintura: `paint`
 * (u, v, material) y `rim`, lo que le falta a cada vertice para los cuatro filos de su cara.
 */
export function pintar(geometry, tipo, hex, material = materialDe(hex)) {
  const { position } = geometry.attributes
  const n = position.count
  const paint = new Float32Array(n * 3)
  const rim = new Float32Array(n * 4).fill(LEJOS)
  geometry.computeBoundingBox()
  const lo = geometry.boundingBox.min.toArray()
  const hi = geometry.boundingBox.max.toArray()
  const size = hi.map((v, k) => v - lo[k])
  const redondo = tipo === 'CylinderGeometry' || tipo === 'ConeGeometry'
  const caja = tipo === 'BoxGeometry'
  // La veta va por el lado mas largo; en un palo, siempre por el eje.
  const orden = [0, 1, 2].sort((a, b) => size[b] - size[a])
  if (redondo) orden.sort((a, b) => (b === 1) - (a === 1))
  const [w, l] = MEDIDA[material]
  const radio = Math.max(size[0], size[2]) / 2
  // Cada pieza empieza en otro lugar del dibujo.
  const corre = ((cuantas++ * 0.618034) % 1) * 7
  const p = [0, 0, 0]
  for (let i = 0; i < n; i += 3) {
    A.fromBufferAttribute(position, i)
    N.fromBufferAttribute(position, i + 1).sub(A)
    N.cross(B.fromBufferAttribute(position, i + 2).sub(A))
    const normal = [Math.abs(N.x), Math.abs(N.y), Math.abs(N.z)]
    const cara = normal.indexOf(Math.max(...normal))
    const costado = redondo && cara !== 1
    const [largo, ancho] = orden.filter((k) => k !== cara)
    let base = null
    for (let k = i; k < i + 3; k++) {
      p[0] = position.getX(k)
      p[1] = position.getY(k)
      p[2] = position.getZ(k)
      let u = p[ancho]
      let v = p[largo]
      if (costado) {
        // Alrededor del palo, sin dar el salto de una vuelta a la otra.
        let a = Math.atan2(p[2], p[0])
        if (Math.hypot(p[0], p[2]) < 1e-4) a = base === null ? 0 : base
        if (base === null) base = a
        else if (a - base > Math.PI) a -= Math.PI * 2
        else if (base - a > Math.PI) a += Math.PI * 2
        u = a * radio
        v = p[1]
      }
      paint[k * 3] = u / w + corre
      paint[k * 3 + 1] = v / l + corre * 0.37
      paint[k * 3 + 2] = material
      if (costado) rim.set([p[1] - lo[1], hi[1] - p[1]], k * 4)
      else if (caja) {
        rim.set(
          [p[ancho] - lo[ancho], hi[ancho] - p[ancho], p[largo] - lo[largo], hi[largo] - p[largo]],
          k * 4
        )
      }
    }
  }
  geometry.setAttribute('paint', new THREE.BufferAttribute(paint, 3))
  geometry.setAttribute('rim', new THREE.BufferAttribute(rim, 4))
  return geometry
}

const VERTICE = `
attribute vec3 paint;
attribute vec4 rim;
varying vec3 vPaint;
varying vec4 vRim;
varying float vLow;
`
const FRAGMENTO = `
uniform sampler2D paintA;
uniform sampler2D paintB;
varying vec3 vPaint;
varying vec4 vRim;
varying float vLow;
`
const COLOR = `
#include <color_fragment>
{
  vec3 first = texture2D( paintA, vPaint.xy ).rgb;
  vec3 second = texture2D( paintB, vPaint.xy ).rgb;
  float kind = floor( vPaint.z + 0.5 );
  float stroke = kind < 1.5 ? first.r : kind < 2.5 ? first.g : kind < 3.5 ? first.b
    : kind < 4.5 ? second.r : kind < 5.5 ? second.g : kind < 6.5 ? second.b
    : mix( 0.52, first.g, 0.35 );
  if ( kind > 0.5 ) {
    float edge = min( min( vRim.x, vRim.y ), min( vRim.z, vRim.w ) );
    float worn = 1.0 - smoothstep( 0.0, 0.012 + 0.05 * stroke, edge );
    diffuseColor.rgb *= mix( ${FRIO}, ${CALIDO}, stroke );
    diffuseColor.rgb *= 1.0 + 0.5 * worn;
    diffuseColor.rgb *= mix( 0.6, 1.0, vLow );
  }
}
`

/** Suma la pintura a un material de piezas, desde su onBeforeCompile. */
export function conPintura(shader) {
  const [a, b] = pinturas()
  shader.uniforms.paintA = { value: a }
  shader.uniforms.paintB = { value: b }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>' + VERTICE)
    .replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvPaint = paint;\nvRim = rim;\nvLow = smoothstep( -0.05, 0.75, transformed.y );'
    )
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>' + FRAGMENTO)
    .replace('#include <color_fragment>', COLOR)
}
