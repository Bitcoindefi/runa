// Los movimientos del mosquito y del slime. No tienen esqueleto: bichos.py los deja en
// partes y aca cada clip mueve, gira o aplasta esas partes. Van con los nombres que busca
// la pradera (tripo-combate.mjs foeClips).
import * as THREE from '../../vendor/three/three.core.js'

const { PI, sin, cos, max } = Math
const TAU = PI * 2
// De 0 a 1 entre a y b, suave en las puntas.
const entre = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b)
// Sube y baja: 0 en a, 1 en b, 0 en c.
const golpe = (x, a, b, c) => entre(x, a, b) * (1 - entre(x, b, c))

// Cada clip: lo que dura y, a la hora t (segundos) y k (de 0 a 1), lo que hace cada parte:
// giro en grados, lugar que se corre y escala.
const aletea = (t, alto = 34, veces = 11) => {
  const a = sin(t * veces * TAU) * alto
  return { alaI: { giro: [0, 0, a + 6] }, alaD: { giro: [0, 0, -a - 6] } }
}

const vuelo = (t, k, cuerpo = {}, cola = 0, cabeza = 0) => ({
  cuerpo,
  cola: { giro: [cola + sin(k * TAU) * 5, sin(k * TAU + 1) * 3, 0] },
  cabeza: { giro: [cabeza + sin(k * TAU + 2) * 4, sin(k * TAU) * 5, 0] },
  patas: { giro: [sin(k * TAU + 0.6) * 4, 0, sin(k * TAU) * 3] },
  ...aletea(t)
})

// Aplasta (menos de 1) o estira sin cambiar el volumen.
const aplasta = (alto, resto = {}) => {
  const ancho = 1 / Math.sqrt(alto)
  return { gota: { escala: [ancho, alto, ancho], ...resto } }
}

const MOSQUITO = {
  paso: 0,
  lands: [0.3, 0.34],
  clips: {
    Idle: [1.0, (t, k) => vuelo(t, k)],
    Walk: [1.0, (t, k) => vuelo(t, k, { giro: [14, 0, 0] }, 12, -10)],
    Guard: [1.0, (t, k) => vuelo(t, k, { giro: [-12 + sin(k * TAU) * 3, 0, 0] }, 30, 8)],
    // Se echa atras y clava la trompa.
    Attack: [
      0.7,
      (t, k) => {
        const atras = golpe(t, 0, 0.16, 0.28)
        const clava = golpe(t, 0.16, 0.3, 0.62)
        const giro = [-26 * atras + 34 * clava, 0, 0]
        return vuelo(
          t,
          k,
          { giro, lugar: [0, 0.06 * atras - 0.1 * clava, 0.22 * clava] },
          34,
          -22 * clava
        )
      }
    ],
    // Encoge la cola y la tira por debajo.
    Attack_2: [
      0.76,
      (t, k) => {
        const atras = golpe(t, 0, 0.18, 0.3)
        const clava = golpe(t, 0.18, 0.34, 0.68)
        const giro = [-16 * atras - 42 * clava, 0, 0]
        return vuelo(
          t,
          k,
          { giro, lugar: [0, 0.1 * clava, 0.16 * clava] },
          20 + 62 * clava,
          20 * clava
        )
      }
    ],
    Hit: [
      0.42,
      (t, k) => {
        const duele = golpe(t, 0, 0.09, 0.42)
        return vuelo(t, k, { giro: [-24 * duele, 10 * duele, 18 * duele] }, -20 * duele, 20 * duele)
      }
    ],
    // Cae de espaldas, con las patas encogidas para arriba.
    Fall: [
      1.2,
      (t) => {
        const cae = entre(t, 0, 0.5)
        const tiembla = sin(t * 34) * 5 * (1 - entre(t, 0.5, 1.1))
        return {
          cuerpo: { giro: [0, 0, 176 * cae + tiembla], lugar: [0, -0.4 * cae * cae, 0] },
          cola: { giro: [34 * cae, 0, 0] },
          cabeza: { giro: [-18 * cae, 0, 0] },
          patas: { giro: [0, 0, tiembla], escala: [1 - 0.5 * cae, 1, 1] },
          alaI: { giro: [0, 0, 26 * cae] },
          alaD: { giro: [0, 0, -26 * cae] }
        }
      }
    ]
  }
}

const SLIME = {
  paso: 0.9,
  lands: [0.36, 0.34],
  clips: {
    Idle: [
      1.7,
      (t, k) => aplasta(1 + sin(k * TAU) * 0.045, { giro: [0, 0, sin(k * TAU + 1) * 1.5] })
    ],
    // Un salto por vuelta: se agacha, sale estirado y se aplasta al caer.
    Walk: [
      0.72,
      (t, k) => {
        const aire = max(0, sin((k - 0.18) * (PI / 0.6))) * (k > 0.18 && k < 0.78 ? 1 : 0)
        const agacha = golpe(k, 0, 0.1, 0.22) + golpe(k, 0.76, 0.84, 1)
        return aplasta(1 + aire * 0.2 - agacha * 0.26, {
          lugar: [0, aire * 0.3, 0],
          giro: [8 * cos(k * PI) * aire, 0, 0]
        })
      }
    ],
    Guard: [
      0.9,
      (t, k) => aplasta(1.05 + sin(k * TAU) * 0.07, { giro: [5 + sin(k * TAU) * 3, 0, 0] })
    ],
    // Se agacha, salta encima y cae con todo.
    Attack: [
      0.82,
      (t) => {
        const agacha = golpe(t, 0, 0.12, 0.2)
        const aire = golpe(t, 0.13, 0.25, 0.37)
        const cae = golpe(t, 0.33, 0.39, 0.72)
        return aplasta(1 - 0.34 * agacha + 0.3 * aire - 0.36 * cae, {
          lugar: [0, 0.5 * aire, 0.35 * entre(t, 0.13, 0.34) * (1 - entre(t, 0.5, 0.82))],
          giro: [22 * aire, 0, 0]
        })
      }
    ],
    // Se estira y da un cabezazo.
    Attack_2: [
      0.76,
      (t) => {
        const atras = golpe(t, 0, 0.18, 0.28)
        const pega = golpe(t, 0.2, 0.34, 0.7)
        return aplasta(1 + 0.22 * atras - 0.08 * pega, {
          giro: [-20 * atras + 40 * pega, 0, 0],
          lugar: [0, 0, 0.14 * pega]
        })
      }
    ],
    Hit: [
      0.42,
      (t) =>
        aplasta(1 - 0.24 * golpe(t, 0, 0.08, 0.2) + 0.12 * golpe(t, 0.16, 0.26, 0.42), {
          giro: [-14 * golpe(t, 0, 0.1, 0.42), 0, 0]
        })
    ],
    // Se derrite.
    Fall: [
      1.2,
      (t) => {
        const baja = entre(t, 0.05, 0.9)
        const alto = 1 - 0.86 * baja + 0.1 * golpe(t, 0, 0.06, 0.2)
        const ancho = 1 + 0.45 * baja
        return { gota: { escala: [ancho, alto, ancho] } }
      }
    ]
  }
}

export const BICHOS = {
  mosquito: { original: 'runa-e-mosquito', ...MOSQUITO },
  slime: { original: 'runa-e-slime', ...SLIME }
}

/**
 * Junta las partes en una malla por material, cada una atada entera a su nodo como a un
 * hueso. Se mueve igual, y el mosquito pasa de ocho llamadas de dibujo a dos.
 */
function coser(doc) {
  const root = doc.getRoot()
  const buffer = root.listBuffers()[0]
  const partes = root.listNodes().filter((node) => node.getMesh())
  const mallas = new Map()
  const reposo = []
  const [v, normal] = [new THREE.Vector3(), new THREE.Matrix3()]
  const skin = doc.createSkin('bicho')
  for (const [hueso, node] of partes.entries()) {
    const mundo = new THREE.Matrix4().fromArray(node.getWorldMatrix())
    normal.getNormalMatrix(mundo)
    reposo.push(...mundo.clone().invert().elements)
    skin.addJoint(node)
    for (const part of node.getMesh().listPrimitives()) {
      const material = part.getMaterial()
      if (!mallas.has(material)) mallas.set(material, { p: [], n: [], uv: [], hueso: [], tri: [] })
      const malla = mallas.get(material)
      const primero = malla.hueso.length
      const get = (name, i) => part.getAttribute(name).getElement(i, [])
      for (let i = 0; i < part.getAttribute('POSITION').getCount(); i++) {
        malla.p.push(...v.fromArray(get('POSITION', i)).applyMatrix4(mundo))
        malla.n.push(...v.fromArray(get('NORMAL', i)).applyMatrix3(normal).normalize())
        // La tela de las alas es lisa: no trae textura.
        malla.uv.push(...(part.getAttribute('TEXCOORD_0') ? get('TEXCOORD_0', i) : [0, 0]))
        malla.hueso.push(hueso)
      }
      malla.tri.push(...Array.from(part.getIndices().getArray(), (i) => i + primero))
    }
    for (const part of node.getMesh().listPrimitives()) {
      for (const one of [part.getIndices(), ...part.listAttributes(), part]) one.dispose()
    }
    node.getMesh().dispose()
  }
  const accessor = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  skin.setInverseBindMatrices(accessor('MAT4', Float32Array.from(reposo)))
  // Una sola malla con dos partes: glb-ligero.js duplica el esqueleto si son dos.
  const mesh = doc.createMesh('bicho')
  for (const [material, { p, n, uv, hueso, tri }] of mallas) {
    const part = doc
      .createPrimitive()
      .setMaterial(material)
      .setIndices(accessor('SCALAR', Uint32Array.from(tri)))
      .setAttribute('POSITION', accessor('VEC3', Float32Array.from(p)))
      .setAttribute('NORMAL', accessor('VEC3', Float32Array.from(n)))
      .setAttribute('TEXCOORD_0', accessor('VEC2', Float32Array.from(uv)))
      .setAttribute(
        'JOINTS_0',
        accessor('VEC4', Uint8Array.from(hueso.flatMap((j) => [j, 0, 0, 0])))
      )
      .setAttribute(
        'WEIGHTS_0',
        accessor('VEC4', Float32Array.from(hueso.flatMap(() => [1, 0, 0, 0])))
      )
    mesh.addPrimitive(part)
  }
  root.listScenes()[0].addChild(doc.createNode('piel').setMesh(mesh).setSkin(skin))
}

/** Le pone los clips a un modelo de bichos.py. */
export function animar(doc, { paso, lands, clips }) {
  const root = doc.getRoot()
  const buffer = root.listBuffers()[0]
  const nodes = new Map(root.listNodes().map((node) => [node.getName(), node]))
  const reposo = new Map(
    [...nodes].map(([name, node]) => [name, new THREE.Vector3(...node.getTranslation())])
  )
  const accessor = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  for (const [nombre, [dura, hacer]] of Object.entries(clips)) {
    // Las alas van rapido: cuatro cuadros por aleteo, o no se ven batir.
    const cuadros = Math.round(dura * (nodes.has('alaI') ? 44 : 24))
    const tiempos = Float32Array.from({ length: cuadros + 1 }, (_, i) => (i / cuadros) * dura)
    const poses = Array.from(tiempos, (t) => hacer(t, t / dura))
    const clip = doc.createAnimation(nombre)
    const input = accessor('SCALAR', tiempos)
    const track = (name, target, output) => {
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(output)
      const channel = doc.createAnimationChannel().setTargetNode(nodes.get(name))
      clip.addSampler(sampler).addChannel(channel.setTargetPath(target).setSampler(sampler))
    }
    for (const name of Object.keys(poses[0])) {
      if (!nodes.has(name)) throw new Error('el modelo no tiene la parte ' + name)
      const giros = poses.flatMap((pose) => {
        const [x, y, z] = (pose[name].giro || [0, 0, 0]).map(THREE.MathUtils.degToRad)
        return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')).toArray()
      })
      track(name, 'rotation', accessor('VEC4', Float32Array.from(giros)))
      // Todos los clips mueven lo mismo: al pasar de uno a otro nada queda corrido.
      const lugares = poses.flatMap((pose) => {
        const [x, y, z] = pose[name].lugar || [0, 0, 0]
        const at = reposo.get(name)
        return [at.x + x, at.y + y, at.z + z]
      })
      track(name, 'translation', accessor('VEC3', Float32Array.from(lugares)))
      const escalas = poses.flatMap((pose) => pose[name].escala || [1, 1, 1])
      track(name, 'scale', accessor('VEC3', Float32Array.from(escalas)))
    }
  }
  if (nodes.size > 1) coser(doc)
  root.listScenes()[0].setExtras({ runa: { version: 1, paso, lands } })
}
