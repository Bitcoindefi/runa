// Lo que comparten el monte y el valle en 3D (docs/norte.md): materiales, piezas
// sueltas, avisos en el suelo y la gente.
//
// Todo sale de cuentas: ningun modelo bajado ni generado. La gente lleva ropa lisa,
// sin dibujos de ningun pueblo.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildWorld, seeThroughMaterial, CX, CZ, label } from './mundo.js'
import { Kit } from './pradera.js'
import { softDot } from './campamento.js'

export const GOLD = 0xffc94a

export const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n))
export const ease = (dt, rate) => 1 - Math.exp(-dt * rate)
export const smooth = (a, b, n) => {
  const k = clamp((n - a) / (b - a))
  return k * k * (3 - 2 * k)
}

export function rnd(a, b = 0) {
  let h = (a * 374761393 + b * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

export function turnTo(yaw, to, k) {
  return yaw + Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw)) * k
}

export function plain(options = {}) {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    ...options
  })
}

// Lo alto se cala si queda entre la camara y el heroe, igual que los arboles.
const CUT = { from: '1.1', to: '1.9', gone: '2.0', reach: '16.0' }
export const see = (material) => seeThroughMaterial(material, CUT)

const NOISE = `
  float norHash( vec3 p ) {
    p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
    p *= 17.0;
    return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
  }
  float norNoise( vec3 x ) {
    vec3 i = floor( x );
    vec3 f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix(
      mix( mix( norHash( i ), norHash( i + vec3( 1, 0, 0 ) ), f.x ),
        mix( norHash( i + vec3( 0, 1, 0 ) ), norHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
      mix( mix( norHash( i + vec3( 0, 0, 1 ) ), norHash( i + vec3( 1, 0, 1 ) ), f.x ),
        mix( norHash( i + vec3( 0, 1, 1 ) ), norHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ),
      f.z );
  }`

// Lo que cambia de un material a otro: como se mancha el color del vertice.
const PAINT = {
  stone: `
    float crack = 1.0 - smoothstep( 0.0, 0.05, abs( norNoise( vNor * 2.3 + 3.0 ) - 0.5 ) );
    diffuseColor.rgb *= 0.76 + 0.32 * norNoise( vNor * 5.0 ) + 0.16 * norNoise( vNor * 17.0 );
    diffuseColor.rgb *= 1.0 - 0.45 * crack;`,
  bark: `
    vec3 grain = vec3( vNor.x * 9.0, vNor.y * 1.6, vNor.z * 9.0 );
    float crack = 1.0 - smoothstep( 0.0, 0.14, abs( norNoise( grain ) - 0.5 ) );
    diffuseColor.rgb *= 0.74 + 0.5 * norNoise( grain * 0.6 + 3.0 );
    diffuseColor.rgb *= 1.0 - 0.5 * crack;`,
  // Rosetas: un anillo oscuro alrededor de cada punto de una grilla torcida.
  pelt: `
    vec3 at = vNor * 6.2;
    vec3 cell = floor( at );
    float close = 9.0;
    for ( int i = -1; i <= 1; i++ ) for ( int j = -1; j <= 1; j++ ) for ( int k = -1; k <= 1; k++ ) {
      vec3 c = cell + vec3( float( i ), float( j ), float( k ) );
      vec3 p = c + 0.5 + 0.34 * vec3( norHash( c ) - 0.5, norHash( c + 7.0 ) - 0.5, norHash( c + 13.0 ) - 0.5 );
      close = min( close, distance( at, p ) );
    }
    float ring = smoothstep( 0.2, 0.27, close ) * ( 1.0 - smoothstep( 0.38, 0.45, close ) );
    float dark = max( ring, 1.0 - smoothstep( 0.05, 0.1, close ) );
    diffuseColor.rgb *= 0.9 + 0.2 * norNoise( vNor * 24.0 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.05, 0.03, 0.02 ), dark * 0.88 );`,
  adobe: `
    diffuseColor.rgb *= 0.86 + 0.2 * norNoise( vNor * 3.0 ) + 0.1 * norNoise( vNor * 19.0 );
    float course = abs( fract( vNor.y * 2.6 ) - 0.5 );
    diffuseColor.rgb *= 1.0 - 0.16 * smoothstep( 0.44, 0.5, course );`
}

/** Un material con color por vertice y grano propio. `heat` (0 a 1) lo enciende. */
export function surface(kind, { heat = { value: 0 }, ...options } = {}) {
  const material = plain({ roughness: 0.94, ...options })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.norHeat = heat
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNor = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vNor;\nuniform float norHeat;\n${NOISE}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${PAINT[kind]}\ndiffuseColor.rgb *= 1.0 - 0.75 * norHeat;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3( 0.9, 0.24, 0.05 ) * norHeat;'
      )
  }
  material.customProgramCacheKey = () => 'runa-norte-' + kind
  return material
}

/** Pinta una geometria y le deja solo lo que se junta: posicion, normal y color. */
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

/** Una piedra: una bola con tajos planos. La misma semilla da siempre la misma. */
export function boulder(seed, w, h, d, hex, { detail = 2, cuts = 9, deep = 0.26 } = {}) {
  const g = new THREE.IcosahedronGeometry(1, detail)
  const planes = []
  for (let i = 0; i < cuts; i++) {
    const a = rnd(seed, i * 3) * Math.PI * 2
    const y = rnd(seed, i * 3 + 1) * 2 - 1
    const r = Math.sqrt(1 - y * y)
    const far = 1 - deep * (0.35 + 0.65 * rnd(seed, i * 3 + 2))
    planes.push([new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), far])
  }
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    for (const [normal, far] of planes) {
      const over = v.dot(normal) - far
      if (over > 0) v.addScaledVector(normal, -over)
    }
    p.setXYZ(i, v.x * w, v.y * h, v.z * d)
  }
  return tint(g, hex)
}

/** Un tronco torcido, de puntos [x, y, z, radio]. */
export function limb(points, hex, segments = 7) {
  const list = []
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, az, ar] = points[i - 1]
    const [bx, by, bz, br] = points[i]
    const from = new THREE.Vector3(ax, ay, az)
    const to = new THREE.Vector3(bx, by, bz)
    const g = new THREE.CylinderGeometry(br, ar, from.distanceTo(to) * 1.06, segments)
    const turn = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      to.clone().sub(from).normalize()
    )
    g.applyMatrix4(
      new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5), turn, v.set(1, 1, 1).clone())
    )
    list.push(tint(g, hex))
  }
  return mergeGeometries(list)
}

export function moved(g, x, y, z, rx = 0, ry = 0, rz = 0) {
  return g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    )
  )
}

export const join = (list) => mergeGeometries(list)

/** Muchas copias de una pieza: `list` de { x, y, z, s, sy, ry, rx, rz }. */
export function scatter(group, geometry, material, list, { shadow = true } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length))
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  list.forEach((one, i) => {
    const size = one.s === undefined ? 1 : one.s
    e.set(one.rx || 0, one.ry || 0, one.rz || 0)
    p.set(one.x, one.y || 0, one.z)
    s.set(size, one.sy === undefined ? size : one.sy, size)
    mesh.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s))
  })
  mesh.count = list.length
  mesh.castShadow = shadow
  mesh.receiveShadow = true
  mesh.computeBoundingSphere()
  group.add(mesh)
  return mesh
}

// --- El lugar -------------------------------------------------------------------

/**
 * El suelo, el agua y las lomas los arma buildWorld con un mapa mas grande que el
 * del juego (`pad`), asi el lugar sigue mas alla del borde. Devuelve lo que
 * necesitan los dos modulos.
 */
export function openPlace(map, { pad, look, tiles, cellOf, extras }) {
  const rows = []
  for (let y = -pad.north; y < map.height + pad.south; y++) {
    let row = ''
    for (let x = -pad.west; x < map.width + pad.east; x++) row += cellOf(x, y)
    rows.push(row)
  }
  const base = buildWorld(
    {
      ...look,
      id: 'norte-' + map.id,
      kind: 'map',
      name: '',
      width: map.width + pad.west + pad.east,
      height: map.height + pad.north + pad.south,
      rows,
      tiles,
      npcs: []
    },
    { figure: extras.figure, text: extras.text }
  )
  const { group } = base
  const text = extras.text || ((words) => words)
  const toWorld = (x, y) => base.toWorld(x + pad.west, y + pad.north)
  const add = (geometry, material, x = 0, y = 0, z = 0, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  // El cartel de las fuentes y un poste en cada salida.
  const kit = new Kit()
  const wood = 0x6b4a2c
  const { notice, exits } = map.places
  const sign = toWorld(notice.x, notice.y)
  for (const x of [-0.42, 0.42]) {
    kit.stick([sign.x + x, 0, sign.z], [sign.x + x, 1.55, sign.z], 0.05, wood)
  }
  kit.box(1.15, 0.72, 0.07, sign.x, 1.2, sign.z, 0x8a6338)
  kit.box(0.94, 0.54, 0.02, sign.x, 1.2, sign.z + 0.05, 0xe6dcc0)
  for (let i = 0; i < 4; i++) {
    const last = i === 3
    kit.box(
      last ? 0.38 : 0.68,
      0.035,
      0.01,
      sign.x - (last ? 0.15 : 0),
      1.36 - i * 0.11,
      sign.z + 0.066,
      0x5a4a34
    )
  }
  const plate = label(text('de donde viene esto'), '#e8dcc0')
  plate.position.set(sign.x, 2.15, sign.z)
  group.add(plate)
  for (const exit of exits) {
    const p = toWorld(exit.x, exit.y)
    const west = exit.x < map.width / 2
    const x = p.x + (west ? -0.2 : 0.2)
    const z = p.z - 1.5
    kit.stick([x, 0, z], [x, 2, z], 0.07, wood)
    kit.box(1.1, 0.34, 0.08, x, 1.7, z, 0x9a7146)
    kit.cone(0.24, 0.36, 4, x + (west ? -0.68 : 0.68), 1.7, z, 0x9a7146, {
      rz: west ? Math.PI / 2 : -Math.PI / 2,
      sz: 0.3
    })
    const name = label(text('el camino de vuelta'), '#e8dcc0')
    name.position.set(x, 2.5, z)
    group.add(name)
  }
  add(kit.geometry(), plain())
  return { base, group, toWorld, add, text, dot: softDot(), clock: { value: 0 } }
}

// --- Avisos -----------------------------------------------------------------------

function flat(group, geometry, color, opacity, y) {
  const mesh = new THREE.Mesh(
    geometry.rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
  )
  mesh.position.y = y
  mesh.renderOrder = 2
  mesh.visible = false
  group.add(mesh)
  return mesh
}

/** El circulo de un golpe: se llena mientras carga. `show(ring, time)` por cuadro. */
export function warning(group, toWorld) {
  const edge = flat(group, new THREE.RingGeometry(0.96, 1, 72), 0xff4a30, 0.95, 0.07)
  const base = flat(group, new THREE.CircleGeometry(1, 56), 0xff3b22, 0.13, 0.05)
  const fill = flat(group, new THREE.CircleGeometry(1, 56), 0xff3b22, 0.3, 0.06)
  return (ring, time) => {
    for (const part of [edge, base, fill]) part.visible = !!ring
    if (!ring) return
    const p = toWorld(ring.x, ring.y)
    const size = ring.radius * CX
    for (const part of [edge, base, fill]) part.position.set(p.x, part.position.y, p.z)
    edge.scale.setScalar(size)
    base.scale.setScalar(size)
    fill.scale.setScalar(Math.max(0.01, size * ring.charge))
    edge.material.opacity = 0.65 + 0.35 * Math.sin(time * (10 + ring.charge * 16))
  }
}

/** La marca de adonde ir. */
export function guide(group, toWorld) {
  const root = new THREE.Group()
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0).scale(1, 1.5, 1),
    new THREE.MeshBasicMaterial({ color: GOLD })
  )
  const halo = flat(root, new THREE.RingGeometry(0.72, 0.84, 36), GOLD, 0.8, 0.06)
  halo.visible = true
  root.add(gem)
  root.visible = false
  group.add(root)
  return (target, time) => {
    root.visible = !!target
    if (!target) return
    root.position.copy(toWorld(target.x, target.y))
    gem.position.y = 2.7 + Math.sin(time * 2.6) * 0.16
    gem.rotation.y = time * 1.6
    halo.scale.setScalar(1 + 0.12 * Math.sin(time * 3.4))
  }
}

/** Polvo, hojas o chispas que saltan de un punto y se apagan. */
export function burst(group, dot, count, color, size, additive = false) {
  const position = new Float32Array(count * 3)
  const speed = []
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  const material = new THREE.PointsMaterial({
    map: dot,
    color,
    size,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 4
  group.add(points)
  let [age, life, weight] = [Infinity, 1, 0]
  return {
    fire(x, y, z, { spread = 5, up = 2, last = 0.8, fall = 3 } = {}) {
      age = 0
      life = last
      weight = fall
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rnd(i, 3)
        const r = spread * (0.5 + rnd(i, 5) * 0.6)
        position.set([x, y, z], i * 3)
        speed[i] = [Math.cos(a) * r, up * (0.3 + rnd(i, 8)), Math.sin(a) * r]
      }
    },
    step(dt) {
      if (age >= life) {
        material.opacity = 0
        return
      }
      age += dt
      for (let i = 0; i < count; i++) {
        const s = speed[i]
        position[i * 3] += s[0] * dt
        position[i * 3 + 1] = Math.max(0.1, position[i * 3 + 1] + s[1] * dt)
        position[i * 3 + 2] += s[2] * dt
        s[0] *= 1 - 2.4 * dt
        s[2] *= 1 - 2.4 * dt
        s[1] -= weight * dt
      }
      geometry.attributes.position.needsUpdate = true
      material.opacity = 0.75 * clamp(1 - age / life)
    }
  }
}

/** Una luz de fuego, que tiembla. En el telefono no hay: null. */
export function fireLight(group, few, x, y, z, distance) {
  if (few) return null
  const lamp = new THREE.PointLight(0xff8a3a, 0, distance, 1.5)
  lamp.position.set(x, y, z)
  group.add(lamp)
  return lamp
}

export const flicker = (time) => 0.86 + 0.09 * Math.sin(time * 8.7) + 0.05 * Math.sin(time * 21)

// --- La gente -----------------------------------------------------------------------

const SKIN = 0xa9744f
const HAIR = 0x1f1712

/**
 * Una persona de ropa lisa: `cloth` y `under`, los colores; `size`, el alto;
 * `skirt`, pollera en vez de pantalon; `pack`, un atado en la espalda.
 */
export function person(
  group,
  { cloth, under, size = 1, skirt = false, pack = null, long = false }
) {
  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)
  const skin = plain({ roughness: 0.75 })
  const put = (kit, parent, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(kit.geometry(), skin)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }
  const trunk = new Kit()
  // El torso, el cuello y la cabeza, con el pelo de casco y las orejas afuera.
  trunk.cyl(0.19, 0.25, 0.62, 9, 0, 1.18, 0, cloth, { sz: 0.72 })
  trunk.cyl(0.13, 0.2, 0.1, 9, 0, 1.52, 0, cloth, { sz: 0.8 })
  trunk.cyl(0.25, 0.26, 0.09, 9, 0, 0.88, 0, under, { sz: 0.74 })
  trunk.cyl(0.06, 0.07, 0.12, 7, 0, 1.6, 0, SKIN)
  trunk.ball(0.145, 0, 1.77, 0.01, SKIN, { detail: 2, sy: 1.16 })
  trunk.ball(0.16, 0, 1.82, -0.035, HAIR, { detail: 2, sy: 1.02 })
  trunk.ball(0.022, 0, 1.755, 0.155, SKIN, { detail: 0 })
  for (const x of [-0.052, 0.052]) trunk.ball(0.017, x, 1.79, 0.143, 0x120d0a, { detail: 0 })
  if (long) {
    trunk.cyl(0.05, 0.03, 0.42, 6, 0, 1.52, -0.17, HAIR)
  }
  if (skirt) trunk.cyl(0.25, 0.37, 0.62, 10, 0, 0.58, 0, under, { sz: 0.85 })
  if (pack) {
    trunk.ball(0.27, 0, 1.24, -0.3, pack, { detail: 1, sy: 1.1, sz: 0.8 })
    trunk.stick([-0.17, 1.48, 0.13], [0.17, 1.02, 0.17], 0.026, pack)
  }
  put(trunk, body)
  const limbs = [-1, 1].map((side) => {
    const leg = new Kit()
    if (!skirt) leg.cyl(0.095, 0.075, 0.74, 7, 0, -0.38, 0, under)
    else leg.cyl(0.06, 0.05, 0.74, 7, 0, -0.38, 0, SKIN)
    leg.box(0.11, 0.07, 0.24, 0, -0.8, 0.045, 0x4a3423)
    const arm = new Kit()
    arm.cyl(0.07, 0.06, 0.34, 7, 0, -0.17, 0, cloth)
    arm.cyl(0.05, 0.042, 0.3, 7, 0, -0.46, 0.015, SKIN)
    arm.ball(0.055, 0, -0.63, 0.02, SKIN, { detail: 1 })
    return {
      leg: put(leg, body, side * 0.115, 0.84, 0),
      arm: put(arm, body, side * 0.265, 1.46, 0)
    }
  })
  root.scale.setScalar(size)
  root.visible = false
  group.add(root)
  const state = { at: null, yaw: 0, stride: 0, go: 0, work: 0 }
  const last = new THREE.Vector3()

  /**
   * Un cuadro: hacia `goal`, mirando a `face` si esta quieta. `work` (0 a 1) la
   * agacha sobre la tierra; `lift`, los brazos adelante; `crouch`, encogida.
   */
  function step(dt, goal, { face = null, work = 0, lift = 0, crouch = 0, rate = 6, hop = 0 } = {}) {
    root.visible = true
    if (!state.at || state.at.distanceTo(goal) > 9) state.at = goal.clone()
    last.copy(state.at)
    state.at.lerp(goal, ease(dt, rate))
    const far = last.distanceTo(state.at)
    state.stride += (far * 4.4) / size
    const going = far / Math.max(dt, 1e-3) > 0.3
    state.go += ((going ? 1 : 0) - state.go) * ease(dt, 9)
    const to = going
      ? Math.atan2(goal.x - last.x, goal.z - last.z)
      : face
        ? Math.atan2(face.x - state.at.x, face.z - state.at.z)
        : state.yaw
    state.yaw = turnTo(state.yaw, to, ease(dt, 7))
    root.position.set(state.at.x, hop, state.at.z)
    root.rotation.y = state.yaw
    const bend = work * (1 - state.go)
    const swing = Math.sin(state.stride) * state.go
    body.position.y = Math.abs(Math.cos(state.stride)) * 0.04 * state.go - crouch * 0.34
    body.rotation.x = 0.06 * state.go + bend * 0.75 + crouch * 0.35
    limbs.forEach((one, i) => {
      const side = i ? 1 : -1
      one.leg.rotation.x = side * swing * 0.62 - bend * 0.7 - crouch * 1.1
      one.arm.rotation.x = -side * swing * 0.5 - lift * 1.25 - bend * 0.35 - crouch * 0.9
      one.arm.rotation.z = side * (0.07 + crouch * -0.25)
    })
    return state
  }
  return { root, body, limbs, state, step }
}

export { CX, CZ, label, Kit }
