#!/usr/bin/env node
// Los dobles de los enemigos: una figura quieta y liviana de cada uno, todas en un archivo
// y con una sola textura, assets/tripo/foes-ligeros.glb. La pradera las muestra (una malla
// por tipo) cuando ya hay muchas figuras con esqueleto, sobre todo en los telefonos.
//
//   node scripts/personajes/ligeros.mjs      despues de hornear los foe-*.glb
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as THREE from '../../vendor/three/three.core.js'
import { BICHOS } from './bichos.mjs'
import { ENEMIGOS } from './enemigos.mjs'
import { abrirGltf, RAIZ } from './glb.mjs'

const CARPETA = path.join(RAIZ, 'assets', 'tripo')
const SALIDA = path.join(CARPETA, 'foes-ligeros.glb')
const BLENDER = process.env.RUNA_BLENDER || path.join(RAIZ, '..', 'tools', 'blender', 'blender.exe')
const TRIANGULOS = 1400
// El lado de la celda de cada uno en la textura.
const CELDA = 256
// El cuadro del clip en que queda parado.
const POSE = { clip: 'Guard', at: 0.2 }

// Deja los nodos como estan en ese momento del clip.
function posar(doc) {
  const clip = doc
    .getRoot()
    .listAnimations()
    .find((one) => one.getName() === POSE.clip)
  for (const channel of clip.listChannels()) {
    const times = channel.getSampler().getInput().getArray()
    const values = channel.getSampler().getOutput()
    const t = times[times.length - 1] * POSE.at
    const next = Math.max(
      1,
      times.findIndex((at) => at >= t)
    )
    const k = (t - times[next - 1]) / (times[next] - times[next - 1])
    const [a, b] = [next - 1, next].map((i) => values.getElement(i, []))
    const node = channel.getTargetNode()
    if (channel.getTargetPath() === 'rotation') {
      const turn = new THREE.Quaternion(...a).slerp(new THREE.Quaternion(...b), k)
      node.setRotation(turn.normalize().toArray())
    } else {
      const at = a.map((v, i) => v + (b[i] - v) * k)
      if (channel.getTargetPath() === 'scale') node.setScale(at)
      else node.setTranslation(at)
    }
  }
}

// Las mallas de la figura en esa pose, juntas: lugares, normales y textura. Lo translucido
// (la tela de las alas) no va: queda el dibujo de sus nervios.
function aplanar(doc) {
  const out = { p: [], n: [], uv: [], tri: [] }
  const [v, w, m] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Matrix4()]
  const world = (node) => new THREE.Matrix4().fromArray(node.getWorldMatrix())
  for (const node of doc.getRoot().listNodes()) {
    for (const part of node.getMesh() ? node.getMesh().listPrimitives() : []) {
      if (part.getMaterial().getAlphaMode() === 'BLEND') continue
      const get = (name) => part.getAttribute(name)
      const skin = node.getSkin()
      const binds = skin && skin.getInverseBindMatrices()
      const bones =
        skin &&
        skin
          .listJoints()
          .map((joint, i) =>
            world(joint).multiply(new THREE.Matrix4().fromArray(binds.getElement(i, [])))
          )
      const first = out.p.length / 3
      for (let i = 0; i < get('POSITION').getCount(); i++) {
        m.copy(world(node))
        if (skin) {
          m.elements.fill(0)
          const [joints, weights] = ['JOINTS_0', 'WEIGHTS_0'].map((name) =>
            get(name).getElement(i, [])
          )
          joints.forEach((joint, k) => {
            for (let e = 0; e < 16; e++) m.elements[e] += bones[joint].elements[e] * weights[k]
          })
        }
        out.p.push(...v.fromArray(get('POSITION').getElement(i, [])).applyMatrix4(m))
        out.n.push(...w.fromArray(get('NORMAL').getElement(i, [])).transformDirection(m))
        out.uv.push(...get('TEXCOORD_0').getElement(i, []))
      }
      out.tri.push(...Array.from(part.getIndices().getArray(), (i) => i + first))
    }
  }
  return out
}

const { io, Document, sharp } = abrirGltf()
const doc = new Document()
const buffer = doc.createBuffer()
const scene = doc.createScene('enteros')
const accessor = (type, array) =>
  doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
for (const kind of [...Object.keys(ENEMIGOS), ...Object.keys(BICHOS)]) {
  const from = await io.read(path.join(CARPETA, `foe-${kind}.glb`))
  posar(from)
  const { p, n, uv, tri } = aplanar(from)
  const material = from
    .getRoot()
    .listMaterials()
    .find((one) => one.getBaseColorTexture())
  // El color con lo que da luz ya sumado: el doble no brilla.
  const side = 1024
  const small = (texture) => sharp(texture.getImage()).removeAlpha().resize(side, side).toBuffer()
  let image = sharp(await small(material.getBaseColorTexture()))
  const luces = material.getEmissiveTexture()
  if (luces) image = image.composite([{ input: await small(luces), blend: 'add' }])
  const texture = doc.createTexture(kind).setMimeType('image/png')
  texture.setImage(await image.png().toBuffer())
  const part = doc
    .createPrimitive()
    .setMaterial(doc.createMaterial(kind).setBaseColorTexture(texture))
    .setIndices(accessor('SCALAR', Uint32Array.from(tri)))
    .setAttribute('POSITION', accessor('VEC3', Float32Array.from(p)))
    .setAttribute('NORMAL', accessor('VEC3', Float32Array.from(n)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', Float32Array.from(uv)))
  scene.addChild(doc.createNode(kind).setMesh(doc.createMesh(kind).addPrimitive(part)))
}
const temp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'runa-ligeros-')), 'enteros.glb')
fs.writeFileSync(temp, await io.writeBinary(doc))
const script = fileURLToPath(new URL('./ligeros.py', import.meta.url))
const { status, stdout, stderr } = spawnSync(
  BLENDER,
  ['-b', '--factory-startup', '-P', script, '--', temp, SALIDA, TRIANGULOS, CELDA].map(String),
  { encoding: 'utf8', maxBuffer: 1 << 26 }
)
fs.rmSync(path.dirname(temp), { recursive: true })
const lines = (stdout || '').split(/\r?\n/)
console.log(lines.filter((line) => /: \d+ triangulos/.test(line)).join('\n'))
if (status !== 0 || /Traceback/.test(stdout + stderr)) {
  console.error((stderr || stdout || 'no se pudo abrir ' + BLENDER).slice(-2000))
  process.exitCode = 1
} else console.log(`${SALIDA}: ${Math.round(fs.statSync(SALIDA).size / 1024)} KB`)
