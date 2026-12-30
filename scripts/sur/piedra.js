// La piedra, los troncos y las figuras de la costa del sur (costa-3d.js).
//
// Todo sale de cuentas: ningun modelo bajado ni generado. Sinulu es piedra
// apilada, sin rasgos, ropa ni pintura de ningun pueblo, y las mujeres son
// siluetas lisas, a proposito (docs/sur.md).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export function rnd(a, b = 0) {
  let h = (a * 374761393 + b * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

const NOISE = `
  float surHash( vec3 p ) {
    p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
    p *= 17.0;
    return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
  }
  float surNoise( vec3 x ) {
    vec3 i = floor( x );
    vec3 f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix(
      mix( mix( surHash( i ), surHash( i + vec3( 1, 0, 0 ) ), f.x ),
        mix( surHash( i + vec3( 0, 1, 0 ) ), surHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
      mix( mix( surHash( i + vec3( 0, 0, 1 ) ), surHash( i + vec3( 1, 0, 1 ) ), f.x ),
        mix( surHash( i + vec3( 0, 1, 1 ) ), surHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ),
      f.z );
  }`

/**
 * Piedra: color por vertice, grano, manchas de liquen y grietas. `heat` (0 a 1)
 * prende las grietas; `char` (0 a 1) la tizna, para la madera quemada.
 */
export function rough({ heat = { value: 0 }, char = { value: 0 }, wood = false } = {}) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.94,
    metalness: 0
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surHeat = heat
    shader.uniforms.surChar = char
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSur;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSur = position;')
    const paint = wood
      ? `
        vec3 grainAt = vec3( vSur.x * 14.0, vSur.y * 6.0, vSur.z * 14.0 );
        float surCrack = 1.0 - smoothstep( 0.0, 0.16, abs( surNoise( grainAt ) - 0.5 ) );
        diffuseColor.rgb *= 0.72 + 0.5 * surNoise( grainAt * 0.6 + 3.0 );
        diffuseColor.rgb *= 1.0 - 0.35 * surCrack;`
      : `
        float surCrack = 1.0 - smoothstep( 0.0, 0.05, abs( surNoise( vSur * 2.3 + 3.0 ) - 0.5 ) );
        diffuseColor.rgb *= 0.74 + 0.34 * surNoise( vSur * 5.0 ) + 0.18 * surNoise( vSur * 17.0 );
        float lichen = smoothstep( 0.6, 0.72, surNoise( vSur * 1.9 + 11.0 ) ) * ( 1.0 - surHeat );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.44, 0.27 ), lichen * 0.45 );
        diffuseColor.rgb *= 1.0 - 0.55 * surCrack;`
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vSur;\nuniform float surHeat;\nuniform float surChar;\n${NOISE}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${paint}\ndiffuseColor.rgb *= mix( 1.0, 0.13, surChar );`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3( 1.5, 0.42, 0.08 ) * surCrack * surHeat;
        totalEmissiveRadiance += vec3( 0.5, 0.1, 0.02 ) * surHeat * 0.28;`
      )
  }
  material.customProgramCacheKey = () => 'runa-sur-' + (wood ? 'madera' : 'piedra')
  return material
}

/** Pinta una geometria de un color y le deja solo lo que se junta: posicion, normal y color. */
export function tint(geometry, hex) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
  g.computeVertexNormals()
  const color = new THREE.Color(hex)
  const count = g.attributes.position.count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

const v = new THREE.Vector3()

/**
 * Una piedra: una bola con tajos planos, como partida. La misma semilla da
 * siempre la misma.
 */
export function boulder(seed, w, h, d, hex, { detail = 3, cuts = 9, deep = 0.26 } = {}) {
  const g = new THREE.IcosahedronGeometry(1, detail)
  const planes = []
  for (let i = 0; i < cuts; i++) {
    const a = rnd(seed, i * 3) * Math.PI * 2
    const y = rnd(seed, i * 3 + 1) * 2 - 1
    const r = Math.sqrt(1 - y * y)
    const at = 1 - deep * (0.35 + 0.65 * rnd(seed, i * 3 + 2))
    planes.push([new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), at])
  }
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    for (const [normal, at] of planes) {
      const over = v.dot(normal) - at
      if (over > 0) v.addScaledVector(normal, -over)
    }
    p.setXYZ(i, v.x * w, v.y * h, v.z * d)
  }
  return tint(g, hex)
}

export function at(g, x, y, z, rx = 0, ry = 0, rz = 0) {
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    )
  )
  return g
}

export const join = (list) => mergeGeometries(list)

const GREY = [0x8b8a84, 0x7c7d7a, 0x979389, 0x6f716f]
const SOLE = 0xc29a7c

// Lo que se mueve de Sinulu, en radianes (y: cuanto baja la cadera, en metros).
const REST = {
  y: 0,
  lean: 0.05,
  roll: 0,
  head: 0.05,
  hipL: 0,
  hipR: 0,
  kneeL: 0.08,
  kneeR: 0.08,
  footL: 0,
  footR: 0,
  armL: 0.05,
  armR: 0.05,
  outL: 0.24,
  outR: 0.24,
  elbowL: -0.35,
  elbowR: -0.35
}

/**
 * Lo que le entro en las plantas y en los ojos, con la punta ya adentro: crece
 * hacia afuera desde y 0. Con `feather`, una flecha: las plumas quedan al final.
 */
function shaft(length, r, hex, feather = null) {
  const list = [at(tint(new THREE.CylinderGeometry(r, r * 0.6, length, 6), hex), 0, length / 2, 0)]
  if (feather) {
    for (const turn of [0, Math.PI / 2]) {
      const fin = tint(new THREE.BoxGeometry(r * 7, length * 0.24, 0.012), feather)
      list.push(at(fin, 0, length * 0.86, 0, 0, turn, 0))
    }
  }
  return join(list)
}

/**
 * El hombre de piedra: unos siete metros, de pie sobre el origen y mirando a +z.
 * `pose(goal, dt, rate)` lo lleva hacia una postura; las partes sueltas quedan a
 * mano para las heridas.
 */
export function stoneMan(material) {
  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)
  const mesh = (geometry, parent, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geometry, material)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  const joint = (parent, x, y, z) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    parent.add(g)
    return g
  }
  const rock = (seed, w, h, d, x, y, z, k = 0) => at(boulder(seed, w, h, d, GREY[k]), x, y, z)

  const hips = joint(body, 0, 2.85, 0)
  const torso = joint(hips, 0, 0.25, 0)
  mesh(
    join([
      rock(11, 1.12, 0.66, 0.86, 0, -0.18, 0, 1),
      rock(12, 1.28, 0.86, 1.02, 0.08, 0.66, 0.06),
      rock(13, 1.62, 1, 1.12, -0.06, 1.66, 0.02, 2),
      rock(14, 1.05, 0.72, 0.8, 0.12, 2.3, -0.38, 1),
      rock(15, 0.72, 0.6, 0.72, -1.5, 2.12, 0, 3),
      rock(16, 0.76, 0.66, 0.74, 1.52, 2.16, 0),
      rock(17, 0.5, 0.36, 0.42, 0.5, 1.1, 0.88, 3),
      rock(18, 0.42, 0.32, 0.36, -0.56, 0.7, 0.86, 2)
    ]),
    torso
  )
  const head = joint(torso, 0, 2.62, 0.16)
  mesh(
    join([
      rock(21, 0.82, 0.76, 0.76, 0, 0.56, 0),
      rock(22, 0.74, 0.22, 0.34, 0.02, 0.84, 0.56, 1),
      rock(23, 0.56, 0.34, 0.5, 0, 0.12, 0.34, 2),
      rock(24, 0.2, 0.26, 0.24, 0, 0.44, 0.78, 1)
    ]),
    head
  )
  const dark = new THREE.MeshBasicMaterial({ color: 0x0c0a09 })
  const eyes = [-1, 1].map((side) => {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), dark)
    socket.position.set(side * 0.32, 0.58, 0.66)
    const spark = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd9a0 })
    )
    spark.position.set(side * 0.32, 0.57, 0.81)
    const arrow = new THREE.Mesh(shaft(0.85, 0.022, 0xd9c9a0, 0x6fae4a), material)
    arrow.position.set(side * 0.32, 0.58, 0.74)
    arrow.rotation.set(1.25, 0, -side * 0.24)
    arrow.visible = false
    head.add(socket, spark, arrow)
    return { spark, arrow, at: spark }
  })

  const limb = (side) => {
    const s = side < 0 ? 30 : 40
    const shoulder = joint(torso, side * 1.72, 2.02, 0)
    mesh(
      join([
        rock(s, 0.48, 0.62, 0.5, 0, -0.55, 0, 1),
        rock(s + 1, 0.42, 0.4, 0.44, 0, -1.18, 0, 2)
      ]),
      shoulder
    )
    const elbow = joint(shoulder, 0, -1.34, 0)
    mesh(
      join([
        rock(s + 2, 0.5, 0.72, 0.54, 0, -0.56, 0.02),
        rock(s + 3, 0.64, 0.56, 0.62, 0, -1.4, 0.06, 3),
        rock(s + 4, 0.24, 0.3, 0.26, -side * 0.42, -1.34, 0.36, 2)
      ]),
      elbow
    )
    const hip = joint(hips, side * 0.7, -0.2, 0)
    mesh(
      join([
        rock(s + 5, 0.6, 0.72, 0.62, 0, -0.5, 0, 2),
        rock(s + 6, 0.46, 0.38, 0.48, 0, -1.2, 0.06, 3)
      ]),
      hip
    )
    const knee = joint(hip, 0, -1.26, 0)
    mesh(rock(s + 7, 0.5, 0.66, 0.52, 0, -0.52, 0, 1), knee)
    const ankle = joint(knee, 0, -1.04, 0)
    // La planta es lo unico que no es piedra: lisa y de otro color.
    const sole = tint(new THREE.SphereGeometry(1, 14, 8).scale(0.5, 0.13, 0.82), SOLE)
    mesh(join([rock(s + 8, 0.56, 0.36, 0.9, 0, -0.02, 0.22), at(sole, 0, -0.24, 0.24)]), ankle)
    return { shoulder, elbow, hip, knee, ankle }
  }
  const left = limb(-1)
  const right = limb(1)

  // Lo que las mujeres y el picaflor le clavan.
  const inFoot = (foot, geometry) => {
    const m = new THREE.Mesh(geometry, material)
    m.position.set(0, -0.3, 0.1)
    m.rotation.set(Math.PI + 0.35, 0, 0)
    m.castShadow = true
    m.visible = false
    foot.add(m)
    return m
  }
  const wounds = {
    espina: inFoot(right.ankle, shaft(0.55, 0.05, 0x3a2a1c)),
    alesna: inFoot(right.ankle, shaft(1.25, 0.075, 0xe0d4b4)),
    flecha: inFoot(left.ankle, shaft(0.95, 0.026, 0xd9c9a0, 0x6fae4a)),
    horqueta: null
  }
  const fork = new THREE.Mesh(forkGeometry(), material)
  fork.position.set(0, -1.9, 0.2)
  fork.castShadow = true
  fork.visible = false
  right.ankle.add(fork)
  wounds.horqueta = fork

  const now = { ...REST }
  function apply() {
    hips.position.y = 2.85 + now.y
    torso.rotation.set(now.lean, 0, now.roll)
    head.rotation.set(now.head, 0, -now.roll)
    left.hip.rotation.x = now.hipL
    right.hip.rotation.x = now.hipR
    left.knee.rotation.x = now.kneeL
    right.knee.rotation.x = now.kneeR
    left.ankle.rotation.x = now.footL
    right.ankle.rotation.x = now.footR
    left.shoulder.rotation.set(now.armL, 0, -now.outL)
    right.shoulder.rotation.set(now.armR, 0, now.outR)
    left.elbow.rotation.x = now.elbowL
    right.elbow.rotation.x = now.elbowR
  }
  apply()
  return {
    root,
    eyes,
    wounds,
    head,
    feet: { left: left.ankle, right: right.ankle },
    pose(goal, dt, rate = 8) {
      const k = 1 - Math.exp(-dt * rate)
      for (const name of Object.keys(REST)) {
        const to = goal[name] === undefined ? REST[name] : goal[name]
        now[name] += (to - now[name]) * k
      }
      apply()
    }
  }
}

/** Un palo con la punta en dos. Crece hacia +y desde su pie. */
export function forkGeometry() {
  const stick = (length, r, x, y, rz) =>
    at(
      at(tint(new THREE.CylinderGeometry(r * 0.8, r, length, 6), 0x7a5a3a), 0, length / 2, 0),
      x,
      y,
      0,
      0,
      0,
      rz
    )
  return join([
    stick(1.1, 0.075, 0, 0, 0),
    stick(0.75, 0.055, 0, 1.05, 0.5),
    stick(0.75, 0.055, 0, 1.05, -0.5)
  ])
}

export function awlGeometry() {
  return join([
    at(tint(new THREE.CylinderGeometry(0.008, 0.062, 1.3, 7), 0xe6dcc0), 0, 0.95, 0),
    at(tint(new THREE.CylinderGeometry(0.075, 0.07, 0.36, 7), 0x7a5a3a), 0, 0.18, 0)
  ])
}

/** Un pedazo que se levanto: un hombre de piedra de metro y medio. */
export function smallManGeometry() {
  const r = (seed, w, h, d, x, y, z, k = 0) =>
    at(boulder(seed, w, h, d, GREY[k], { detail: 2 }), x, y, z)
  return join([
    r(61, 0.36, 0.4, 0.3, 0, 0.86, 0, 2),
    r(62, 0.23, 0.22, 0.22, 0, 1.4, 0.03),
    r(63, 0.15, 0.32, 0.16, -0.46, 0.84, 0.06, 1),
    r(64, 0.15, 0.32, 0.16, 0.46, 0.84, 0.06, 1),
    r(65, 0.17, 0.3, 0.2, -0.18, 0.3, 0, 3),
    r(66, 0.17, 0.3, 0.2, 0.18, 0.3, 0, 3)
  ])
}

/**
 * Una silueta lisa, sin ropa ni rasgos: el lugar de una figura que falta acordar.
 * Los brazos van aparte (`silhouetteArms`), para que carguen.
 */
export function silhouetteGeometry() {
  const line = [
    [0.001, 0],
    [0.24, 0],
    [0.245, 0.06],
    [0.25, 0.4],
    [0.275, 0.78],
    [0.25, 0.96],
    [0.215, 1.08],
    [0.235, 1.24],
    [0.265, 1.36],
    [0.23, 1.44],
    [0.11, 1.5],
    [0.07, 1.53],
    [0.068, 1.58],
    [0.001, 1.6]
  ]
  const body = new THREE.LatheGeometry(
    line.map(([x, y]) => new THREE.Vector2(x, y)),
    18
  ).scale(1, 1, 0.7)
  const head = new THREE.SphereGeometry(1, 16, 12).scale(0.125, 0.16, 0.14).translate(0, 1.72, 0.01)
  return mergeGeometries([body, head])
}

/** Los brazos de la silueta, desde el hombro (y 0) hacia abajo. */
export function silhouetteArms() {
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.CapsuleGeometry(0.05, 0.56, 4, 10)
    arm.translate(0, -0.3, 0).rotateZ(side * 0.13)
    return arm.translate(side * 0.25, 0, 0)
  })
  return mergeGeometries(arms)
}

/** Una piedra redonda con una ranura alrededor. */
export function bolaGeometry() {
  const line = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI - Math.PI / 2
    const groove = 0.09 * Math.exp(-Math.pow(a / 0.1, 2))
    line.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * (1 - groove)), Math.sin(a)))
  }
  return tint(new THREE.LatheGeometry(line, 20), 0x86857e)
}

/** Un arbol arrancado: el tronco de y 0 a 1 y las raices abajo. */
export function trunkGeometry() {
  const list = [at(tint(new THREE.CylinderGeometry(0.45, 1, 1, 7, 3), 0x8a6b4c), 0, 0.5, 0)]
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    const root = tint(new THREE.ConeGeometry(0.42, 2, 5), 0x6d5138)
    root.scale(1, 0.045, 1)
    list.push(
      at(
        root,
        Math.cos(a) * 1.3,
        0.012,
        Math.sin(a) * 1.3,
        Math.sin(a) * 1.35,
        0,
        -Math.cos(a) * 1.35
      )
    )
  }
  return join(list)
}
