// Lee y escribe los GLB del horno de personajes con gltf-transform, el mismo que usa
// glb-ligero.js y fuera del repo como alli (../tools/gltf o RUNA_GLTF_TOOLS).
//
// Un modelo leido es { huesos, malla, doc }, todo en el espacio de la escena y en su
// pose de reposo:
//  - huesos: Map nombre -> { padre, p, q, escala, t, r }. Los de Mixamo salen con los
//    nombres del heroe, que es como los busca la pagina.
//  - malla: { p, n, uv, pesos, tri }, con pesos[i] un Map hueso -> peso.
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as THREE from '../../vendor/three/three.core.js'

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(import.meta.url)

// La columna de Mixamo se numera al reves que la del heroe.
const NOMBRES = {
  Spine: 'Spine02',
  Spine1: 'Spine01',
  Spine2: 'Spine',
  Neck: 'neck',
  HeadTop_End: 'head_end'
}
const MIXAMO = /^mixamorig\d*[:_]?/i
export const nombreDe = (name) =>
  MIXAMO.test(name) ? NOMBRES[name.replace(MIXAMO, '')] || name.replace(MIXAMO, '') : name

// Lo que queda en el archivo final, de padres a hijos.
export const CUERPO = [
  'Hips',
  ...['Spine02', 'Spine01', 'Spine', 'neck', 'Head', 'head_end'],
  ...['Left', 'Right'].flatMap((side) => [
    ...['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((part) => side + part),
    ...['UpLeg', 'Leg', 'Foot', 'ToeBase'].map((part) => side + part)
  ])
]

export function abrirGltf() {
  const dir = process.env.RUNA_GLTF_TOOLS || path.join(RAIZ, '..', 'tools', 'gltf')
  const load = createRequire(path.join(path.resolve(dir), 'package.json'))
  try {
    const { Document, NodeIO, Logger } = load('@gltf-transform/core')
    const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR))
    return { io, Document, sharp: load('sharp'), extensiones: load('@gltf-transform/extensions') }
  } catch (error) {
    const { TOOLS } = require('../glb-ligero.js')
    throw new Error(`Falta gltf-transform en ${TOOLS}: se instala como dice glb-ligero.js`, {
      cause: error
    })
  }
}

/** Los valores de un accessor en punto flotante, aunque vengan en enteros. */
export function valores(accessor) {
  const size = accessor.getElementSize()
  const out = new Float32Array(accessor.getCount() * size)
  const one = []
  for (let i = 0; i < accessor.getCount(); i++) out.set(accessor.getElement(i, one), i * size)
  return out
}

export function leer(doc) {
  const root = doc.getRoot()
  const huesos = new Map()
  let cuerpo = null
  root.listScenes()[0].traverse((node) => {
    if (node.getSkin() && node.getMesh()) cuerpo = node
    if (node.getMesh()) return
    const up = node.getParentNode()
    huesos.set(nombreDe(node.getName()), {
      padre: up && nombreDe(up.getName()),
      p: new THREE.Vector3(...node.getWorldTranslation()),
      q: new THREE.Quaternion(...node.getWorldRotation()),
      escala: node.getWorldScale()[0],
      t: node.getTranslation(),
      r: node.getRotation()
    })
  })
  return { doc, huesos, malla: cuerpo && leerMalla(cuerpo) }
}

function leerMalla(node) {
  const joints = node.getSkin().listJoints()
  const names = joints.map((joint) => nombreDe(joint.getName()))
  const binds = valores(node.getSkin().getInverseBindMatrices())
  const toScene = joints.map((joint, i) =>
    new THREE.Matrix4()
      .fromArray(joint.getWorldMatrix())
      .multiply(new THREE.Matrix4().fromArray(binds, i * 16))
  )
  const off = (m) => Math.max(...m.elements.map((v, k) => Math.abs(v - toScene[0].elements[k])))
  if (toScene.some((m) => off(m) > 1e-3)) throw new Error('no viene en su pose de reposo')
  const [part, more] = node.getMesh().listPrimitives()
  if (more) throw new Error('trae mas de una malla: hay que unirlas antes')
  const [position, normal, uv, joint, weight] = [
    'POSITION',
    'NORMAL',
    'TEXCOORD_0',
    'JOINTS_0',
    'WEIGHTS_0'
  ].map((name) => valores(part.getAttribute(name)))
  const turn = new THREE.Matrix3().getNormalMatrix(toScene[0])
  const count = position.length / 3
  const malla = { p: [], n: [], uv, pesos: [], tri: [...part.getIndices().getArray()] }
  for (let i = 0; i < count; i++) {
    malla.p.push(new THREE.Vector3().fromArray(position, i * 3).applyMatrix4(toScene[0]))
    malla.n.push(
      new THREE.Vector3()
        .fromArray(normal, i * 3)
        .applyMatrix3(turn)
        .normalize()
    )
    const pesos = new Map()
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const name = names[joint[k]]
      if (weight[k]) pesos.set(name, (pesos.get(name) || 0) + weight[k])
    }
    // El hueso que Tripo suma para lo que no ato a ninguno: no se mueve con el cuerpo.
    if (pesos.delete('neutral_bone') && !pesos.size) pesos.set('Spine', 1)
    malla.pesos.push(pesos)
  }
  return malla
}

/**
 * Pone en el documento original el cuerpo, los huesos y los clips ya hechos, y deja su
 * material, su textura y la marca de origen de Tripo. Los huesos quedan sin giro en
 * reposo: sus ejes son los de la escena. `soporte` es { p, q }, el del arma en la mano
 * izquierda: un nodo mas, que no mueve la malla.
 */
export function escribir({ doc, huesos, malla, clips, extras, soporte = null }) {
  const root = doc.getRoot()
  const material = root.listMaterials()[0]
  for (const list of [root.listAnimations(), root.listNodes(), root.listSkins()]) {
    for (const one of list) one.dispose()
  }
  for (const one of [...root.listMeshes(), ...root.listAccessors()]) one.dispose()
  const buffer = root.listBuffers()[0]
  const scene = root.listScenes()[0]
  const accessor = (type, array, normalized = false) =>
    doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer)

  const names = CUERPO.filter((name) => huesos.has(name))
  const nodes = new Map()
  const skin = doc.createSkin('esqueleto')
  const binds = new Float32Array(names.length * 16)
  names.forEach((name, i) => {
    const { p, padre } = huesos.get(name)
    const up = nodes.get(padre)
    const node = doc.createNode(name)
    node.setTranslation((up ? p.clone().sub(huesos.get(padre).p) : p).toArray())
    ;(up || scene).addChild(node)
    nodes.set(name, node)
    skin.addJoint(node)
    new THREE.Matrix4().makeTranslation(p.clone().negate()).toArray(binds, i * 16)
  })
  if (soporte) {
    const node = doc.createNode('Arma').setTranslation(soporte.p.toArray())
    nodes.get('LeftHand').addChild(node.setRotation(soporte.q.toArray()))
    nodes.set('Arma', node)
  }
  skin.setInverseBindMatrices(accessor('MAT4', binds)).setSkeleton(nodes.get('Hips'))

  const count = malla.p.length
  const joints = new Uint8Array(count * 4)
  const weights = new Uint16Array(count * 4)
  malla.pesos.forEach((pesos, i) => {
    const top = [...pesos].sort((a, b) => b[1] - a[1]).slice(0, 4)
    const sum = top.reduce((all, [, w]) => all + w, 0)
    let left = 65535
    top.forEach(([name, w], k) => {
      joints[i * 4 + k] = names.indexOf(name)
      weights[i * 4 + k] = Math.min(left, Math.round((w / sum) * 65535))
      left -= weights[i * 4 + k]
    })
    weights[i * 4] += left
  })
  const flat = (list) => Float32Array.from(list.flatMap((v) => v.toArray()))
  const part = doc
    .createPrimitive()
    .setMaterial(material)
    .setIndices(accessor('SCALAR', Uint16Array.from(malla.tri)))
    .setAttribute('POSITION', accessor('VEC3', flat(malla.p)))
    .setAttribute('NORMAL', accessor('VEC3', flat(malla.n)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', Float32Array.from(malla.uv)))
    .setAttribute('JOINTS_0', accessor('VEC4', joints))
    .setAttribute('WEIGHTS_0', accessor('VEC4', weights, true))
  const body = doc.createNode('cuerpo').setSkin(skin)
  body.setMesh(doc.createMesh('cuerpo').addPrimitive(part))
  scene.addChild(body).setExtras(extras)

  for (const { nombre, tiempos, cadera, giros } of clips) {
    const clip = doc.createAnimation(nombre)
    const input = accessor('SCALAR', tiempos)
    const track = (name, target, output) => {
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(output)
      const channel = doc.createAnimationChannel().setTargetNode(nodes.get(name))
      clip.addSampler(sampler).addChannel(channel.setTargetPath(target).setSampler(sampler))
    }
    if (cadera) track('Hips', 'translation', accessor('VEC3', cadera))
    for (const [name, turns] of giros) {
      // Enteros de 16 bits: la mitad de peso y un error de 3e-5.
      const short = Int16Array.from(turns, (v) => Math.round(v * 32767))
      track(name, 'rotation', accessor('VEC4', short, true))
    }
  }
}
