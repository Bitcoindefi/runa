// Deja quietas las figuras ya horneadas, en un cuadro de un clip y sin esqueleto, y las junta
// en un GLB para que Blender las achique (ligeros.mjs) o las retrate (dibujos.mjs).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as THREE from '../../vendor/three/three.core.js'
import { abrirGltf, RAIZ } from './glb.mjs'

const BLENDER = process.env.RUNA_BLENDER || path.join(RAIZ, '..', 'tools', 'blender', 'blender.exe')
export const TRIPO = path.join(RAIZ, 'assets', 'tripo')

// Deja los nodos como estan en ese momento del clip.
function posar(doc, { clip: nombre, at }) {
  const clip = doc
    .getRoot()
    .listAnimations()
    .find((one) => one.getName() === nombre)
  if (!clip) throw new Error('no trae el clip ' + nombre)
  for (const channel of clip.listChannels()) {
    const times = channel.getSampler().getInput().getArray()
    const values = channel.getSampler().getOutput()
    const t = times[times.length - 1] * at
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

/**
 * Un GLB con cada figura quieta. `figuras` es { nombre: { archivo, clip, at, acomodar } }:
 * `at` va de 0 a 1 y `acomodar(nodos)` termina la pose. El color sale con lo que da luz ya
 * sumado, de `lado` px.
 */
export async function juntar(figuras, lado = 1024) {
  const { io, Document, sharp } = abrirGltf()
  const doc = new Document()
  const buffer = doc.createBuffer()
  const scene = doc.createScene('enteros')
  const accessor = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  for (const [nombre, figura] of Object.entries(figuras)) {
    const from = await io.read(path.join(TRIPO, figura.archivo))
    posar(from, figura)
    const root = from.getRoot()
    if (figura.acomodar) {
      figura.acomodar(new Map(root.listNodes().map((node) => [node.getName(), node])))
    }
    const { p, n, uv, tri } = aplanar(from)
    const material = root.listMaterials().find((one) => one.getBaseColorTexture())
    const small = (texture) => sharp(texture.getImage()).removeAlpha().resize(lado, lado).toBuffer()
    let image = sharp(await small(material.getBaseColorTexture()))
    const luces = material.getEmissiveTexture()
    if (luces) image = image.composite([{ input: await small(luces), blend: 'add' }])
    const texture = doc.createTexture(nombre).setMimeType('image/png')
    texture.setImage(await image.png().toBuffer())
    const part = doc
      .createPrimitive()
      .setMaterial(doc.createMaterial(nombre).setBaseColorTexture(texture))
      .setIndices(accessor('SCALAR', Uint32Array.from(tri)))
      .setAttribute('POSITION', accessor('VEC3', Float32Array.from(p)))
      .setAttribute('NORMAL', accessor('VEC3', Float32Array.from(n)))
      .setAttribute('TEXCOORD_0', accessor('VEC2', Float32Array.from(uv)))
    scene.addChild(doc.createNode(nombre).setMesh(doc.createMesh(nombre).addPrimitive(part)))
  }
  return io.writeBinary(doc)
}

/**
 * Corre un .py de esta carpeta en Blender con ese GLB y `args`. `hacer(carpeta)`, si viene,
 * usa lo que dejo en la carpeta temporal antes de que se borre. Devuelve lo que escribio.
 */
export async function enBlender(script, glb, args, hacer) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'runa-horno-'))
  try {
    const entrada = path.join(temp, 'enteros.glb')
    fs.writeFileSync(entrada, glb)
    const file = fileURLToPath(new URL(script, import.meta.url))
    const { status, stdout, stderr } = spawnSync(
      BLENDER,
      ['-b', '--factory-startup', '-P', file, '--', entrada, ...args(temp)].map(String),
      { encoding: 'utf8', maxBuffer: 1 << 26 }
    )
    if (status !== 0 || /Traceback/.test(stdout + stderr)) {
      throw new Error((stderr || stdout || 'no se pudo abrir ' + BLENDER).slice(-2000))
    }
    if (hacer) await hacer(temp)
    return stdout.split(/\r?\n/)
  } finally {
    fs.rmSync(temp, { recursive: true })
  }
}
