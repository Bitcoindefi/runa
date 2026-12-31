// Deja un cuerpo del heroe quieto en una pose, sin huesos ni textura, para dibujarlo en
// letras (scripts/glb-to-ascii.py lee mallas quietas y los cuerpos descansan en T).
//
//   node scripts/personajes/posar.mjs <salida.glb> <cuerpo.glb> [clip] [segundo]
//
// Le pone una espada en el puno: la figura de la terminal siempre llevo una.
import fs from 'node:fs'
import * as THREE from '../../vendor/three/three.core.js'
import { abrirGltf, leer, valores } from './glb.mjs'

const [salida, entrada, clip = 'Idle', segundo = '0'] = process.argv.slice(2)
if (!salida || !entrada) {
  throw new Error('uso: posar.mjs <salida.glb> <cuerpo.glb> [clip] [segundo]')
}
const { io, Document } = abrirGltf()
const doc = await io.readBinary(new Uint8Array(fs.readFileSync(entrada)))
const { malla, huesos } = leer(doc)
const anim = doc
  .getRoot()
  .listAnimations()
  .find((one) => one.getName() === clip)
if (!anim) throw new Error(`${entrada} no trae ${clip}`)

// Cada nodo en ese segundo: el cuadro de antes, sin mezclar, que para una figura alcanza.
const giros = new Map()
const lugares = new Map()
for (const channel of anim.listChannels()) {
  const times = valores(channel.getSampler().getInput())
  const values = valores(channel.getSampler().getOutput())
  const at = Math.max(
    0,
    times.findLastIndex((t) => t <= Number(segundo))
  )
  const name = channel.getTargetNode().getName()
  if (channel.getTargetPath() === 'rotation') {
    giros.set(name, new THREE.Quaternion().fromArray(values, at * 4).normalize())
  } else lugares.set(name, new THREE.Vector3().fromArray(values, at * 3))
}
const mundos = new Map()
function mundo(name) {
  if (mundos.has(name)) return mundos.get(name)
  const bone = huesos.get(name)
  const local = new THREE.Matrix4().compose(
    lugares.get(name) || new THREE.Vector3(...bone.t),
    giros.get(name) || new THREE.Quaternion(...bone.r),
    new THREE.Vector3(1, 1, 1)
  )
  const up = bone.padre && huesos.has(bone.padre) ? mundo(bone.padre) : new THREE.Matrix4()
  const out = up.clone().multiply(local)
  mundos.set(name, out)
  return out
}
const pasos = new Map()
for (const [name, { p, q }] of huesos) {
  const rest = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1))
  pasos.set(name, mundo(name).clone().multiply(rest.invert()))
}

const puntos = malla.p.map((point, i) => {
  const out = new THREE.Vector3()
  for (const [name, w] of malla.pesos[i]) {
    out.addScaledVector(point.clone().applyMatrix4(pasos.get(name)), w)
  }
  return out
})
const tri = [...malla.tri]

// La espada: tres cajas a lo largo de su eje, desde el puno.
const mano = mundo('Arma')
const eje = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 + 0.3)
for (const [ancho, fondo, desde, hasta] of [
  [0.018, 0.018, -0.07, 0.07],
  [0.1, 0.03, 0.07, 0.095],
  [0.04, 0.016, 0.095, 0.5]
]) {
  const box = new THREE.BoxGeometry(ancho, hasta - desde, fondo).translate(
    0,
    (desde + hasta) / 2,
    0
  )
  const base = puntos.length
  const position = box.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(position, i)
    puntos.push(point.applyQuaternion(eje).applyMatrix4(mano))
  }
  tri.push(...[...box.index.array].map((i) => i + base))
}

const out = new Document()
const buffer = out.createBuffer()
const accessor = (type, array) =>
  out.createAccessor().setType(type).setArray(array).setBuffer(buffer)
const part = out
  .createPrimitive()
  .setIndices(accessor('SCALAR', Uint32Array.from(tri)))
  .setAttribute('POSITION', accessor('VEC3', Float32Array.from(puntos.flatMap((v) => v.toArray()))))
const node = out.createNode('figura').setMesh(out.createMesh('figura').addPrimitive(part))
out.createScene().addChild(node)
fs.writeFileSync(salida, await io.writeBinary(out))
