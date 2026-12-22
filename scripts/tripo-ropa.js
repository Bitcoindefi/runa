// La ropa de los NPC: lo que cambia entre dos personas que comparten el mismo
// cuerpo (heroe-anim.glb). Son dos cosas:
//
//  - paint(): el cuerpo pintado por zonas (piel, tunica, mangas, hombreras,
//    cinto, pantalon y botas), cada una de su color, con la luz de la textura
//    original. La gorra del heroe no se dibuja: la reemplaza el pelo o el gorro.
//  - sew(): todo lo que lleva encima (pelo, barba, capucha, yelmo, capa, tunica
//    larga, delantal, morral...) cosido en una sola malla de pocos triangulos
//    con el mismo esqueleto. Es un dibujo mas por persona, lleve lo que lleve.
//
// Que lleva cada uno lo decide vecinos.js (lookOf). Las medidas de aca son las
// del heroe parado en su pose de reposo: 2,1 m de alto, los pies en y = 0, la
// cara hacia +z.
import * as THREE from 'three'
import { seeThrough } from './murallas.js'

export const BODY = 2.1

// --- El cuerpo por zonas -----------------------------------------------------------

const SKIN = new Set(['Head', 'head_end', 'headfront', 'neck', 'LeftHand', 'RightHand'])
const HEAD = new Set(['Head', 'head_end', 'headfront'])
const ARMS = new Set(
  ['Shoulder', 'Arm', 'ForeArm'].flatMap((name) => ['Left' + name, 'Right' + name])
)
const FOOT = new Set(['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'])
// Donde empieza la gorra, el cinto y el ruedo de la tunica (m).
const CAP_FROM = 1.885
const BELT = [0.84, 0.99]
const HEM = 0.735
// De aca para adentro es torso, y de aca para afuera brazo; en el medio lo dice
// el color de la textura: la tunica es bien naranja y la manga, crema.
const ARM = [0.24, 0.37]
// Mas arriba de esto el brazo es hombrera; y donde asoma la camisa en el pecho.
const PAD_FROM = 1.31
const NECK = [0.2, 1.2]

// El paso de la geometria del cuerpo a las medidas de este modulo y su vuelta.
// En la pose de reposo todos los huesos llevan la misma matriz. `object` es la
// copia entera: su lugar y su talla no cuentan, asi vale para todas.
function measure(mesh, object) {
  const { bones, boneInverses } = mesh.skeleton
  const pose = new THREE.Matrix4()
    .copy(object.matrixWorld)
    .invert()
    .multiply(bones[0].matrixWorld)
    .multiply(boneInverses[0])
  const position = mesh.geometry.getAttribute('position')
  const v = new THREE.Vector3()
  const box = new THREE.Box3()
  for (let i = 0; i < position.count; i++) {
    box.expandByPoint(v.fromBufferAttribute(position, i).applyMatrix4(pose))
  }
  const size = BODY / (box.max.y - box.min.y)
  const toBody = new THREE.Matrix4()
    .makeScale(size, size, size)
    .multiply(new THREE.Matrix4().makeTranslation(0, -box.min.y, 0))
    .multiply(pose)
  return { toBody, fromBody: toBody.clone().invert() }
}

// Por vertice: zona A = piel, gorra, brazo (0,5 en el hombro), pierna; zona B =
// bota, cinto, cuello de la camisa, hombrera. Se
// calcula una vez sobre la geometria compartida.
function markZones(mesh, object) {
  const { geometry } = mesh
  if (geometry.userData.body) return geometry.userData.body
  const body = measure(mesh, object)
  const names = mesh.skeleton.bones.map((bone) => bone.name)
  const index = geometry.getAttribute('skinIndex')
  const weight = geometry.getAttribute('skinWeight')
  const position = geometry.getAttribute('position')
  const a = new Uint8Array(index.count * 4)
  const b = new Uint8Array(index.count * 4)
  const v = new THREE.Vector3()
  for (let i = 0; i < index.count; i++) {
    let skin = 0
    let head = 0
    let arm = 0
    let foot = 0
    for (let k = 0; k < 4; k++) {
      const name = names[index.getComponent(i, k)]
      const w = weight.getComponent(i, k)
      if (SKIN.has(name)) skin += w
      if (HEAD.has(name)) head += w
      if (ARMS.has(name)) arm += w
      if (FOOT.has(name)) foot += w
    }
    v.fromBufferAttribute(position, i).applyMatrix4(body.toBody)
    // Los hombros mueven tambien el pecho: el brazo empieza donde termina el torso.
    const out = Math.abs(v.x)
    arm = arm < 0.4 || out < ARM[0] ? 0 : out < ARM[1] ? 0.5 : 1
    const cap = head >= 0.3 && v.y > CAP_FROM
    const byte = (n) => Math.round(Math.min(1, Math.max(0, n)) * 255)
    a.set(
      [cap ? 0 : byte(skin), cap ? 255 : 0, byte(arm), v.y < HEM && foot < 0.5 ? 255 : 0],
      i * 4
    )
    const flag = (on) => (on ? 255 : 0)
    b.set(
      [
        flag(foot >= 0.5),
        flag(v.y > BELT[0] && v.y < BELT[1] && out < 0.4),
        flag(out < NECK[0] && v.y > NECK[1]),
        flag(arm > 0 && v.y > PAD_FROM)
      ],
      i * 4
    )
  }
  geometry.setAttribute('zoneA', new THREE.BufferAttribute(a, 4, true))
  geometry.setAttribute('zoneB', new THREE.BufferAttribute(b, 4, true))
  geometry.userData.body = body
  return body
}

// La luz media de cada zona en la textura del heroe (lineal): el color pedido
// sale tal cual en el medio de la zona, y las sombras pintadas quedan.
const LIGHT = {
  skin: 0.5,
  tunic: 0.24,
  sleeve: 0.47,
  pad: 0.68,
  legs: 0.2,
  belt: 0.11,
  boot: 0.12
}

const paints = new Map()
/**
 * El material del cuerpo con los colores de `look` ({ skin, tunic, sleeve, pad,
 * legs, boots, belt, steel }), compartido entre los que se visten igual. Va en la
 * pose de reposo, con las matrices de `object` (la copia entera) al dia.
 */
export function paint(mesh, look, object) {
  const body = markZones(mesh, object)
  const base = mesh.material
  const keys = ['skin', 'tunic', 'sleeve', 'pad', 'legs', 'boots', 'belt']
  const key = [base.uuid, ...keys.map((name) => look[name]), look.steel || ''].join(':')
  if (!paints.has(key)) {
    const material = base.clone()
    const colors = keys.map((name) => new THREE.Color(look[name]))
    // Cuanto brillan como metal la tunica y las hombreras.
    const steel = new THREE.Vector2(look.steel === 'all' ? 0.75 : 0, look.steel ? 0.8 : 0)
    material.onBeforeCompile = (shader) => {
      shader.uniforms.wear = { value: colors }
      shader.uniforms.wearSteel = { value: steel }
      shader.vertexShader =
        'attribute vec4 zoneA;\nattribute vec4 zoneB;\nvarying vec4 vZoneA;\nvarying vec4 vZoneB;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvZoneA = zoneA;\nvZoneB = zoneB;'
        )
      shader.fragmentShader =
        'uniform vec3 wear[ 7 ];\nuniform vec2 wearSteel;\nvarying vec4 vZoneA;\nvarying vec4 vZoneB;\n' +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            if ( vZoneA.y > 0.5 ) discard;
            float wearMetal = 0.0;
            {
              vec3 raw = diffuseColor.rgb;
              float light = dot( raw, vec3( 0.2126, 0.7152, 0.0722 ) );
              float high = max( raw.r, max( raw.g, raw.b ) );
              float vivid = ( high - min( raw.r, min( raw.g, raw.b ) ) ) / max( high, 1e-3 );
              // Las hombreras son lo blanco de los brazos; el cinto, lo oscuro del
              // talle; lo crema del pecho es la camisa, como las mangas.
              float cream = 1.0 - smoothstep( 0.76, 0.82, vivid );
              float shirt = step( 0.5, vZoneB.z ) * cream * smoothstep( 0.24, 0.34, light );
              float arm = max( step( 0.75, vZoneA.z ), step( 0.25, vZoneA.z ) * cream );
              float pad = arm * max( step( 0.5, vZoneB.w ), 1.0 - smoothstep( 0.53, 0.6, vivid ) );
              float belt = step( 0.5, vZoneB.y ) * ( 1.0 - smoothstep( 0.15, 0.2, light ) );
              float leg = step( 0.5, vZoneA.w );
              float boot = step( 0.5, vZoneB.x );
              vec3 cloth = wear[ 1 ] * light / ${LIGHT.tunic};
              cloth = mix( cloth, wear[ 2 ] * light / ${LIGHT.sleeve}, max( arm, shirt ) );
              cloth = mix( cloth, wear[ 3 ] * light / ${LIGHT.pad}, pad );
              cloth = mix( cloth, wear[ 6 ] * light / ${LIGHT.belt}, belt );
              cloth = mix( cloth, wear[ 4 ] * light / ${LIGHT.legs}, leg );
              cloth = mix( cloth, wear[ 5 ] * light / ${LIGHT.boot}, boot );
              // La piel, de su tono; de la textura quedan la sombra, los ojos y la boca.
              vec3 bare = wear[ 0 ] * mix( vec3( light / ${LIGHT.skin} ), raw / vec3( 0.85, 0.42, 0.24 ), 0.35 );
              float skin = smoothstep( 0.3, 0.7, vZoneA.x );
              diffuseColor.rgb = mix( cloth, bare, skin );
              float torso = ( 1.0 - arm ) * ( 1.0 - leg ) * ( 1.0 - boot ) * ( 1.0 - belt );
              wearMetal = ( 1.0 - skin ) * ( wearSteel.x * torso + wearSteel.y * pad );
            }`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.38, wearMetal );'
          )
          .replace(
            '#include <metalnessmap_fragment>',
            '#include <metalnessmap_fragment>\nmetalnessFactor = mix( metalnessFactor, 0.75, wearMetal );'
          )
      // El que queda entre la camara y el heroe se cala, como una pared; si esta
      // apenas al lado queda entero.
      seeThrough(shader, { from: '0.45', to: '0.8' })
    }
    material.customProgramCacheKey = () => 'runa-npc-paint'
    paints.set(key, material)
  }
  mesh.material = paints.get(key)
  return body
}

// --- Coser -------------------------------------------------------------------------

// Un rectangulo con las esquinas cortadas en el plano y (8 puntos, en el orden
// que deja las caras de una torre de estos mirando hacia afuera).
function rect(y, w, d, { x = 0, z = 0, cut = 0.25, tilt = 0 } = {}) {
  const hw = w / 2
  const hd = d / 2
  const cw = hw * (1 - cut)
  const cd = hd * (1 - cut)
  return [
    [cw, hd],
    [hw, cd],
    [hw, -cd],
    [cw, -hd],
    [-cw, -hd],
    [-hw, -cd],
    [-hw, cd],
    [-cw, hd]
  ].map(([px, pz]) => [x + px, y + pz * tilt, z + pz])
}

/**
 * Junta piezas en una sola malla. Cada pieza dice su color, si es de metal o si
 * brilla, y que hueso la lleva: un nombre, o una funcion (x, y, z) que devuelve
 * [[hueso, peso], ...] para la tela que se dobla.
 */
class Sewing {
  constructor() {
    this.position = []
    this.normal = []
    this.color = []
    this.shine = []
    this.weights = []
    this.top = 0
    this.under = null
    this.back = 0
  }

  // Un triangulo con su cara plana.
  face(p, q, r, style) {
    const ux = q[0] - p[0]
    const uy = q[1] - p[1]
    const uz = q[2] - p[2]
    const vx = r[0] - p[0]
    const vy = r[1] - p[1]
    const vz = r[2] - p[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const length = Math.hypot(nx, ny, nz)
    if (length < 1e-9) return
    nx /= length
    ny /= length
    nz /= length
    const { rgb, low, high, dark } = style
    for (const point of [p, q, r]) {
      this.position.push(point[0], point[1], point[2])
      this.normal.push(nx, ny, nz)
      // Mas oscuro hacia abajo, como la sombra pintada del cuerpo.
      const k = high > low ? dark + (1 - dark) * ((point[1] - low) / (high - low)) : 1
      this.color.push(rgb[0] * k, rgb[1] * k, rgb[2] * k)
      this.shine.push(style.metal, style.glow)
      const by = typeof style.by === 'function' ? style.by(...point) : [[style.by, 1]]
      this.weights.push(by)
      if (point[1] > this.top) this.top = point[1]
    }
  }

  style(options, low, high) {
    const { color = 0xffffff, metal = 0, glow = 0, by = 'Head', dark = 0.78 } = options
    const c = new THREE.Color(color)
    return { rgb: [c.r, c.g, c.b], metal, glow, by, low, high, dark }
  }

  // Une anillos de igual cantidad de puntos. `open` no cierra el anillo;
  // `start` y `end` tapan las puntas; `both` dibuja tambien el reves.
  loft(rings, options = {}) {
    const { open = false, start = false, end = true, both = false } = options
    let low = Infinity
    let high = -Infinity
    for (const ring of rings) {
      for (const point of ring) {
        low = Math.min(low, point[1])
        high = Math.max(high, point[1])
      }
    }
    const style = this.style(options, low, high)
    const n = rings[0].length
    const quad = (a, b, c, d) => {
      this.face(a, b, c, style)
      this.face(a, c, d, style)
      if (both) {
        this.face(c, b, a, style)
        this.face(d, c, a, style)
      }
    }
    for (let i = 1; i < rings.length; i++) {
      for (let k = 0; k < (open ? n - 1 : n); k++) {
        const j = (k + 1) % n
        quad(rings[i - 1][k], rings[i - 1][j], rings[i][j], rings[i][k])
      }
    }
    const fan = (ring, flip) => {
      for (let k = 1; k < n - 1; k++) {
        if (flip) this.face(ring[0], ring[k + 1], ring[k], style)
        else this.face(ring[0], ring[k], ring[k + 1], style)
      }
    }
    if (start) fan(rings[0], true)
    if (end) fan(rings[rings.length - 1], false)
    return this
  }

  // Una caja con los cantos cortados: `at` el centro, `size` [ancho, alto,
  // fondo], `top` cuanto se achica arriba, `lean` cuanto se corre arriba en x y
  // z, `turn` el giro en radianes.
  block(at, size, options = {}) {
    const { top = [1, 1], lean = [0, 0], turn = null, cut = 0.16 } = options
    const [w, h, d] = size
    const c = Math.min(cut * Math.min(w, h, d), 0.03)
    // En lo muy chico los cantos no se ven: una caja de doce triangulos.
    const plain = c < 0.0125 && cut < 0.3
    const ring = (y, inset) => {
      const t = y / h + 0.5
      const wide = Math.max(0.002, (w - inset) * (1 + (top[0] - 1) * t))
      const deep = Math.max(0.002, (d - inset) * (1 + (top[1] - 1) * t))
      const x = lean[0] * t
      const z = lean[1] * t
      if (!plain) return rect(y, wide, deep, { x, z, cut: Math.min(0.5, (2 * c) / Math.min(w, d)) })
      return [
        [x + wide / 2, y, z + deep / 2],
        [x + wide / 2, y, z - deep / 2],
        [x - wide / 2, y, z - deep / 2],
        [x - wide / 2, y, z + deep / 2]
      ]
    }
    let rings = plain
      ? [ring(-h / 2, 0), ring(h / 2, 0)]
      : [ring(-h / 2, 2 * c), ring(-h / 2 + c, 0), ring(h / 2 - c, 0), ring(h / 2, 2 * c)]
    const m = turn && new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn))
    const v = new THREE.Vector3()
    rings = rings.map((points) =>
      points.map((p) => {
        v.set(...p)
        if (m) v.applyMatrix4(m)
        return [v.x + at[0], v.y + at[1], v.z + at[2]]
      })
    )
    return this.loft(rings, { ...options, start: true, end: true })
  }

  // La misma pieza de los dos lados: `make(side)` con side 1 y -1.
  both(make) {
    make(1)
    make(-1)
    return this
  }

  mesh(body, skinned) {
    if (!this.position.length) return null
    const bones = new Map(skinned.skeleton.bones.map((bone, i) => [bone.name, i]))
    const count = this.weights.length
    const index = new Uint8Array(count * 4)
    const weight = new Float32Array(count * 4)
    this.weights.forEach((list, i) => {
      let sum = 0
      for (const [, w] of list) sum += w
      list.slice(0, 4).forEach(([name, w], k) => {
        index[i * 4 + k] = bones.get(name) || 0
        weight[i * 4 + k] = w / sum
      })
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3))
    geometry.setAttribute('shine', new THREE.Float32BufferAttribute(this.shine, 2))
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4))
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
    geometry.applyMatrix4(body.fromBody)
    const mesh = new THREE.SkinnedMesh(geometry, clothOf())
    mesh.name = 'ropa'
    mesh.bind(skinned.skeleton, new THREE.Matrix4())
    return mesh
  }
}

// Un solo material para la ropa de todos: el color va en los vertices.
let cloth = null
function clothOf() {
  if (cloth) return cloth
  cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 })
  cloth.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec2 shine;\nvarying vec2 vShine;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvShine = shine;'
      )
    shader.fragmentShader =
      'varying vec2 vShine;\n' +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.36, vShine.x );'
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor = 0.8 * vShine.x;'
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vShine.y;'
        )
    seeThrough(shader, { from: '0.45', to: '0.8' })
  }
  cloth.customProgramCacheKey = () => 'runa-npc-cloth'
  return cloth
}

// --- Como se dobla la tela -----------------------------------------------------------

const clamp = (n) => Math.min(1, Math.max(0, n))
const ease = (a, b, n) => {
  const t = clamp((n - a) / (b - a))
  return t * t * (3 - 2 * t)
}
// La falda y la tunica larga: arriba la cadera, abajo cada pierna de su lado.
const skirtBy = (x, y) => {
  const down = clamp((0.92 - y) / 0.3) * 0.86
  const left = ease(-0.22, 0.22, x)
  const knee = clamp((0.5 - y) / 0.3) * 0.45
  return [
    ['Hips', 1 - down],
    ['LeftUpLeg', down * left * (1 - knee)],
    ['RightUpLeg', down * (1 - left) * (1 - knee)],
    [left > 0.5 ? 'LeftLeg' : 'RightLeg', down * Math.max(left, 1 - left) * knee]
  ]
}
// La capa: del pecho a la cadera, y abajo la mecen apenas las piernas.
const capeBy = (x, y) => {
  const low = clamp((1.35 - y) / 0.5)
  const sway = clamp((0.85 - y) / 0.6) * 0.3
  return [
    ['Spine', 1 - low],
    ['Hips', low * (1 - sway)],
    ['LeftUpLeg', low * sway * ease(-0.3, 0.3, x)],
    ['RightUpLeg', low * sway * (1 - ease(-0.3, 0.3, x))]
  ]
}
// Lo que cae de la cabeza sobre los hombros.
const napeBy = (x, y) => {
  const down = ease(1.62, 1.4, y)
  return [
    ['Head', 1 - down],
    ['Spine', down]
  ]
}
// El pelo largo casi no se despega de la cabeza.
const locksBy = (x, y) => {
  const down = ease(1.6, 1.25, y) * 0.55
  return [
    ['Head', 1 - down],
    ['Spine', down]
  ]
}

// --- El pelo --------------------------------------------------------------------------

// Arriba, de oreja a oreja: tapa el lugar de la gorra. Bajo un gorro no hace
// falta; bajo la capucha, que deja ver la frente, va aplastado.
function crownOfHair(s, color, { high = 2.08, wide = 0.53, front = 0 } = {}) {
  if (s.under === 'hat') return
  if (s.under === 'hood') {
    high = 1.99
    wide = 0.5
    front = 0
  }
  s.loft(
    [
      rect(1.84, wide - 0.03, 0.51, { z: -0.01 }),
      rect(1.93, wide + 0.02, 0.55, { z: -0.005 + front }),
      rect(high - 0.05, wide - 0.01, 0.52, { z: -0.005 + front }),
      rect(high, wide * 0.72, 0.38, { z: -0.02 + front })
    ],
    { color, start: true }
  )
}
// La nuca; con capucha no se ve.
const nape = (s, color, low, extra = {}) =>
  s.under !== 'hood' &&
  s.block([0, (low + 1.92) / 2, -0.258], [0.5, 1.92 - low, 0.06], { color, ...extra })
const temples = (s, color, low, front, extra = {}) =>
  s.both((side) =>
    s.block(
      [side * 0.252, (low + 1.92) / 2, (front - 0.27) / 2],
      [0.05, 1.92 - low, front + 0.27],
      {
        color,
        ...extra
      }
    )
  )
// El flequillo: mechones de distinto largo sobre la frente.
const fringe = (s, color, cuts) => {
  const width = 0.5 / cuts.length
  const high = s.under ? 1.9 : 1.95
  cuts.forEach((low, i) => {
    if (high - low < 0.02) return
    s.block(
      [-0.25 + width * (i + 0.5), (low + high) / 2, 0.262],
      [width * 1.02, high - low, 0.05],
      {
        color,
        top: [1, 0.8]
      }
    )
  })
}
const braid = (s, color, x, z, high, low, by) => {
  const n = Math.max(2, Math.round((high - low) / 0.085))
  for (let i = 0; i < n; i++) {
    const y = high - ((i + 0.5) * (high - low)) / n
    const w = 0.095 - 0.03 * (i / n)
    s.block([x, y, z], [w, (high - low) / n + 0.012, w], {
      color,
      by,
      top: [0.72, 0.72],
      turn: [0, i % 2 ? 0.5 : 0, 0]
    })
  }
}

const HAIR = {
  short(s, color) {
    crownOfHair(s, color)
    nape(s, color, 1.66)
    temples(s, color, 1.74, 0.06)
    fringe(s, color, [1.86, 1.84, 1.88, 1.89])
  },
  crop(s, color) {
    crownOfHair(s, color, { high: 2.0, wide: 0.51 })
    nape(s, color, 1.72)
    temples(s, color, 1.8, 0.04)
  },
  slick(s, color) {
    crownOfHair(s, color, { high: 2.06, front: 0.01 })
    s.block([0.02, 1.99, 0.24], [0.4, 0.11, 0.08], { color, top: [0.8, 0.5], lean: [0, -0.06] })
    nape(s, color, 1.6)
    temples(s, color, 1.7, 0.09)
  },
  messy(s, color) {
    crownOfHair(s, color, { high: 2.06 })
    nape(s, color, 1.62)
    temples(s, color, 1.72, 0.05)
    fringe(s, color, [1.82, 1.87, 1.83, 1.88, 1.85])
    if (s.under) return
    for (const [x, z, r] of [
      [-0.15, 0.1, 0.4],
      [0.12, 0.14, -0.5],
      [0.02, -0.08, 0.2],
      [-0.14, -0.16, -0.3],
      [0.17, -0.12, 0.5]
    ]) {
      s.block([x, 2.08, z], [0.14, 0.11, 0.16], { color, top: [0.3, 0.4], turn: [-0.25, 0, r] })
    }
  },
  curls(s, color) {
    crownOfHair(s, color, { high: 2.1, wide: 0.58 })
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2
      if ((Math.cos(a) > 0.55 && i % 2) || (s.under && Math.cos(a) > 0.4)) continue
      if (s.under === 'hood') continue
      const low = Math.cos(a) > 0.4
      const y = low ? 1.93 : 1.68 + ((i * 7) % 5) * (s.under ? 0.02 : 0.06)
      s.block([Math.sin(a) * 0.275, y, Math.cos(a) * 0.275 - 0.01], [0.16, 0.16, 0.16], {
        color,
        turn: [i, a, i * 0.7],
        cut: 0.4
      })
    }
    nape(s, color, 1.6)
    temples(s, color, 1.66, 0.02)
  },
  bob(s, color) {
    crownOfHair(s, color, { high: 2.07, wide: 0.55 })
    nape(s, color, 1.5, { top: [0.94, 1] })
    temples(s, color, 1.5, 0.13)
    fringe(s, color, [1.8, 1.85, 1.88, 1.89])
  },
  long(s, color) {
    crownOfHair(s, color, { high: 2.07, wide: 0.55 })
    // Bajo la capucha solo se ve lo que cae a los lados de la cara; sobre una
    // capa, el pelo va por afuera.
    if (s.under !== 'hood') {
      s.block([0, 1.57, -0.272 - s.back], [0.52, 0.72, 0.075 + s.back], {
        color,
        by: locksBy,
        top: [0.96, 0.8],
        lean: [0, s.back]
      })
    }
    s.both((side) =>
      s.block(
        [side * (s.under === 'hood' ? 0.25 : 0.262), 1.63, s.under === 'hood' ? 0.1 : -0.03],
        [0.055, 0.6, s.under === 'hood' ? 0.2 : 0.36],
        { color, by: locksBy, top: [1, 1.05] }
      )
    )
    fringe(s, color, [1.86, 1.89, 1.89, 1.84])
  },
  bun(s, color) {
    crownOfHair(s, color, { high: 2.05 })
    nape(s, color, 1.7)
    temples(s, color, 1.72, 0.1)
    fringe(s, color, [1.84, 1.88, 1.88, 1.84])
    if (s.under) return
    s.block([0, 2.09, -0.2], [0.23, 0.2, 0.22], { color, cut: 0.4, turn: [-0.4, 0, 0] })
  },
  tail(s, color) {
    crownOfHair(s, color, { high: 2.05 })
    nape(s, color, 1.7)
    temples(s, color, 1.74, 0.07)
    fringe(s, color, [1.83, 1.87, 1.89, 1.88])
    s.block([0, 1.95, -0.31], [0.13, 0.12, 0.12], { color, cut: 0.35 })
    s.block([0, 1.65, -0.345], [0.15, 0.56, 0.1], {
      color,
      by: locksBy,
      top: [1.1, 1.1],
      lean: [0, 0.03]
    })
  },
  braids(s, color) {
    crownOfHair(s, color, { high: 2.06 })
    nape(s, color, 1.66)
    temples(s, color, 1.68, 0.1)
    fringe(s, color, [1.85, 1.89, 1.89, 1.85])
    s.both((side) => braid(s, color, side * 0.225, 0.2, 1.7, 1.18, locksBy))
  },
  // Calvo arriba: la coronilla es piel y queda una corona de pelo.
  bald(s, color, look) {
    s.loft(
      [
        rect(1.86, 0.47, 0.465, { cut: 0.18 }),
        rect(1.95, 0.46, 0.45, { cut: 0.22 }),
        rect(2.0, 0.34, 0.33, { cut: 0.3 })
      ],
      { color: look.skin, dark: 0.95, start: true }
    )
    nape(s, color, 1.62, { top: [1, 0.7] })
    temples(s, color, 1.68, 0.0)
  }
}

const BEARD = {
  full(s, color) {
    s.block([0, 1.55, 0.215], [0.43, 0.19, 0.16], { color, top: [1.12, 0.7], lean: [0, 0.01] })
    s.both((side) => s.block([side * 0.235, 1.68, 0.12], [0.04, 0.2, 0.17], { color }))
    s.block([0, 1.675, 0.255], [0.26, 0.045, 0.05], { color, top: [0.7, 0.8] })
  },
  long(s, color) {
    BEARD.full(s, color)
    s.block([0, 1.36, 0.25], [0.2, 0.3, 0.09], { color, top: [1.7, 1.3], lean: [0, -0.02] })
  },
  goatee(s, color) {
    s.block([0, 1.55, 0.25], [0.15, 0.12, 0.07], { color, top: [1.3, 0.8] })
    s.block([0, 1.673, 0.252], [0.2, 0.035, 0.04], { color, top: [0.8, 1] })
  },
  moustache(s, color) {
    s.both((side) => {
      s.block([side * 0.07, 1.678, 0.26], [0.15, 0.06, 0.06], { color, turn: [0, 0, side * -0.12] })
      s.block([side * 0.16, 1.69, 0.255], [0.06, 0.07, 0.05], {
        color,
        top: [0.4, 0.6],
        lean: [side * 0.02, 0]
      })
    })
  }
}

// --- Lo que va en la cabeza --------------------------------------------------------------

// Un arco alrededor de la cara en el plano z: de un hombro al otro por arriba.
const arch = (z, k = 1, { low = 1.4, high = 2.15, wide = 0.31, drop = 0 } = {}) =>
  [
    [-wide * 0.97, low],
    [-wide, 1.75],
    [-wide * 0.9, high - 0.16],
    [-wide * 0.45, high - 0.02],
    [0, high],
    [wide * 0.45, high - 0.02],
    [wide * 0.9, high - 0.16],
    [wide, 1.75],
    [wide * 0.97, low]
  ].map(([x, y]) => [x * k, 1.72 + (y - 1.72) * k - drop, z])

const HAT = {
  hood(s, { color, trim }) {
    const edge = trim || color
    // La tela, del borde hacia atras; atras cae en punta.
    s.loft(
      [arch(0.27, 1.04), arch(0.05, 1.03), arch(-0.2, 1.02), arch(-0.33, 0.84, { drop: 0.02 })],
      {
        color,
        by: napeBy,
        open: true
      }
    )
    // El borde: una vuelta de tela gruesa, y el lado de adentro.
    s.loft([arch(0.25, 0.9), arch(0.31, 0.93), arch(0.31, 1.06), arch(0.25, 1.07)], {
      color: edge,
      by: napeBy,
      open: true,
      end: false
    })
    s.loft([arch(-0.1, 0.9), arch(0.26, 0.9)], {
      color,
      by: napeBy,
      open: true,
      end: false,
      dark: 0.45
    })
    mantle(s, color, edge)
  },
  kettle(s, { color }) {
    const metal = 1
    s.loft(
      [
        rect(1.87, 0.8, 0.8, { cut: 0.42 }),
        rect(1.9, 0.82, 0.82, { cut: 0.42 }),
        rect(1.955, 0.56, 0.56, { cut: 0.4 })
      ],
      {
        color,
        metal,
        start: true,
        end: false
      }
    )
    s.loft(
      [
        rect(1.94, 0.565, 0.565, { cut: 0.36 }),
        rect(2.07, 0.55, 0.55, { cut: 0.4 }),
        rect(2.17, 0.4, 0.42, { cut: 0.45 }),
        rect(2.22, 0.16, 0.2, { cut: 0.5 })
      ],
      { color, metal }
    )
    s.block([0, 2.14, 0], [0.045, 0.2, 0.5], { color, metal, top: [1, 0.5] })
  },
  // El yelmo cerrado del caballero, con visera levantada y penacho.
  helm(s, { color, trim }) {
    const metal = 1
    s.loft(
      [
        rect(1.55, 0.54, 0.52, { z: -0.03 }),
        rect(1.9, 0.56, 0.56, { z: -0.01 }),
        rect(2.08, 0.52, 0.52, { z: -0.01, cut: 0.35 }),
        rect(2.17, 0.32, 0.34, { z: -0.02, cut: 0.45 })
      ].map((ring) => ring.map((p) => (p[1] < 1.9 && p[2] > 0.1 ? [p[0], p[1], 0.1] : p))),
      { color, metal }
    )
    s.block([0, 1.95, 0.27], [0.5, 0.1, 0.09], { color, metal, top: [0.96, 0.6] })
    if (trim) {
      s.block([0, 2.24, -0.06], [0.075, 0.2, 0.44], {
        color: trim,
        top: [0.7, 0.7],
        lean: [0, -0.06]
      })
    }
  },
  // Media esfera de cuero o acero, con nasal: el de los aventureros.
  cap(s, { color, trim, metal = 1 }) {
    s.loft(
      [
        rect(1.83, 0.55, 0.55, { cut: 0.28 }),
        rect(1.97, 0.55, 0.55, { cut: 0.34 }),
        rect(2.09, 0.42, 0.42, { cut: 0.42 }),
        rect(2.15, 0.16, 0.16, { cut: 0.5 })
      ],
      { color, metal, start: true }
    )
    s.loft([rect(1.83, 0.58, 0.58, { cut: 0.26 }), rect(1.89, 0.58, 0.58, { cut: 0.26 })], {
      color: trim || color,
      metal,
      start: true
    })
    s.block([0, 1.8, 0.285], [0.055, 0.2, 0.03], { color: trim || color, metal, top: [1.3, 1] })
  },
  tricorne(s, { color, trim, feather }) {
    s.loft(
      [
        rect(1.93, 0.55, 0.55, { cut: 0.35 }),
        rect(2.1, 0.46, 0.46, { cut: 0.4 }),
        rect(2.15, 0.3, 0.3, { cut: 0.5 })
      ],
      {
        color,
        start: true
      }
    )
    const side = (turn, z, w) =>
      s.block([Math.sin(turn) * z, 2.03, Math.cos(turn) * z], [w, 0.2, 0.05], {
        color,
        turn: [0.28, turn, 0],
        top: [0.8, 1]
      })
    const lace = (turn, z, w) =>
      s.block(
        [Math.sin(turn) * (z + 0.026), 2.125, Math.cos(turn) * (z + 0.026)],
        [w, 0.03, 0.055],
        {
          color: trim,
          metal: 0.7,
          turn: [0.28, turn, 0]
        }
      )
    for (const turn of [0.75, -0.75, Math.PI]) {
      side(turn, 0.33, 0.6)
      lace(turn, 0.33, 0.5)
    }
    s.block([0, 2.02, 0.36], [0.1, 0.12, 0.05], { color: trim, metal: 0.8, top: [0.5, 1] })
    if (feather) {
      s.block([0.27, 2.24, -0.12], [0.05, 0.36, 0.2], {
        color: feather,
        turn: [-0.5, 0.2, -0.25],
        top: [0.6, 0.7]
      })
      s.block([0.33, 2.36, -0.3], [0.045, 0.14, 0.26], {
        color: feather,
        turn: [0.5, 0.2, -0.2],
        top: [0.6, 0.6]
      })
    }
  },
  // Ala ancha: de paja con cinta, o de fieltro.
  brim(s, { color, trim, wide = 0.9, high = 2.12 }) {
    s.loft(
      [
        rect(1.9, wide - 0.02, wide - 0.02, { cut: 0.45 }),
        rect(1.93, wide, wide, { cut: 0.45 }),
        rect(1.97, 0.56, 0.56, { cut: 0.4 })
      ],
      { color, start: true, end: false }
    )
    s.loft([rect(1.96, 0.56, 0.56, { cut: 0.36 }), rect(2.02, 0.555, 0.555, { cut: 0.36 })], {
      color: trim,
      end: false
    })
    s.loft(
      [
        rect(2.02, 0.54, 0.54, { cut: 0.36 }),
        rect(high - 0.02, 0.46, 0.46, { cut: 0.4 }),
        rect(high + 0.02, 0.3, 0.3, { cut: 0.5 })
      ],
      { color }
    )
  },
  // La galera del farolero.
  stack(s, { color, trim }) {
    HAT.brim(s, { color, trim, wide: 0.74, high: 2.32 })
  },
  // La boina del cartografo, caida a un lado.
  beret(s, { color, trim }) {
    s.loft([rect(1.88, 0.52, 0.52, { cut: 0.35 }), rect(1.95, 0.53, 0.53, { cut: 0.35 })], {
      color: trim || color,
      start: true
    })
    s.loft(
      [
        rect(1.94, 0.54, 0.54, { cut: 0.4 }),
        rect(2.02, 0.7, 0.68, { x: 0.06, cut: 0.45, z: -0.02 }),
        rect(2.09, 0.56, 0.54, { x: 0.09, cut: 0.48, z: -0.02 }),
        rect(2.11, 0.2, 0.2, { x: 0.08, cut: 0.5 })
      ],
      { color }
    )
  },
  // El gorro alto y blando de la panadera.
  baker(s, { color }) {
    s.loft([rect(1.88, 0.53, 0.53, { cut: 0.35 }), rect(1.99, 0.54, 0.54, { cut: 0.35 })], {
      color,
      start: true
    })
    s.loft(
      [
        rect(1.98, 0.55, 0.55, { cut: 0.4 }),
        rect(2.08, 0.68, 0.66, { cut: 0.45 }),
        rect(2.18, 0.6, 0.58, { cut: 0.48 }),
        rect(2.22, 0.3, 0.3, { cut: 0.5 })
      ],
      { color, dark: 0.86 }
    )
  },
  // Un panuelo atado atras.
  scarf(s, { color, trim }) {
    s.loft(
      [
        rect(1.85, 0.53, 0.53, { cut: 0.3, tilt: 0.12 }),
        rect(1.98, 0.545, 0.545, { cut: 0.36 }),
        rect(2.07, 0.42, 0.44, { z: -0.02, cut: 0.45 }),
        rect(2.09, 0.16, 0.18, { z: -0.02, cut: 0.5 })
      ],
      { color, start: true }
    )
    s.loft(
      [
        rect(1.86, 0.55, 0.55, { cut: 0.3, tilt: 0.12 }),
        rect(1.92, 0.555, 0.555, { cut: 0.3, tilt: 0.12 })
      ],
      {
        color: trim || color,
        end: false
      }
    )
    s.both((side) =>
      s.block([side * 0.05, 1.74, -0.31], [0.08, 0.2, 0.04], {
        color: trim || color,
        turn: [0.15, 0, side * 0.3]
      })
    )
  },
  // Una vincha con su piedra.
  circlet(s, { color, gem }) {
    s.loft([rect(1.875, 0.555, 0.57, { cut: 0.28 }), rect(1.915, 0.555, 0.57, { cut: 0.28 })], {
      color,
      metal: 1,
      start: true
    })
    s.block([0, 1.9, 0.295], [0.1, 0.1, 0.04], {
      color: gem,
      glow: 0.9,
      turn: [0, 0, Math.PI / 4]
    })
  },
  crown(s, { color, gem }) {
    s.loft([rect(1.9, 0.57, 0.57, { cut: 0.34 }), rect(2.02, 0.6, 0.6, { cut: 0.34 })], {
      color,
      metal: 1,
      both: true,
      end: false,
      glow: 0.12
    })
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const tall = i % 2 ? 0.1 : 0.16
      s.block([Math.sin(a) * 0.285, 2.01 + tall / 2, Math.cos(a) * 0.285], [0.13, tall, 0.035], {
        color,
        metal: 1,
        glow: 0.12,
        turn: [0, a, 0],
        top: [0.15, 0.6]
      })
      if (i % 2 === 0) {
        s.block([Math.sin(a) * 0.3, 1.965, Math.cos(a) * 0.3], [0.06, 0.06, 0.03], {
          color: i ? 0x3b6fe0 : gem,
          glow: 0.6,
          turn: [0, a, 0]
        })
      }
    }
  }
}

// Las orejas en punta de NOX.
function ears(s, color) {
  s.both((side) => {
    s.block([side * 0.3, 1.77, -0.02], [0.14, 0.085, 0.045], {
      color,
      dark: 0.9,
      turn: [0, side * 0.45, side * 0.42]
    })
    s.block([side * 0.385, 1.825, -0.065], [0.1, 0.045, 0.03], {
      color,
      dark: 0.9,
      turn: [0, side * 0.45, side * 0.6]
    })
  })
}

// --- Lo que va en el cuerpo -----------------------------------------------------------------

// El manto sobre los hombros, de la capucha y de las capas.
function mantle(s, color, edge) {
  const by = (x, y) => {
    const out = clamp((Math.abs(x) - 0.24) / 0.3) * 0.5
    return [
      ['Spine', 1 - out],
      [x > 0 ? 'LeftShoulder' : 'RightShoulder', out]
    ]
  }
  const rings = [
    rect(1.26, 1.06, 0.66, { cut: 0.4 }),
    rect(1.33, 1.08, 0.66, { cut: 0.4 }),
    rect(1.52, 0.78, 0.54, { cut: 0.42 }),
    rect(1.6, 0.4, 0.38, { cut: 0.4 })
  ]
  s.loft(rings.slice(0, 2), { color: edge, by, end: false, dark: 0.85 })
  s.loft(rings.slice(1), { color, by, end: false })
}

const WEAR = {
  // La capa: `low` hasta donde llega.
  cape(s, { color, trim, low = 0.42, clasp }) {
    const slices = [1.53, 1.3, 1.05, 0.8, 0.6, low].filter(
      (y, i, all) => y > low || i === all.length - 1
    )
    const sheet = (back, inset) =>
      slices.map((y) => {
        const t = (1.53 - y) / (1.53 - low)
        const half = (0.33 + 0.16 * Math.sqrt(t)) * (1 - inset)
        const z = -0.255 - 0.15 * t ** 1.4 - back
        return [-1, -0.45, 0, 0.45, 1].map((k) => [
          k * half,
          y,
          z - (Math.abs(k) === 0.45 ? 0.03 * t : 0)
        ])
      })
    const outer = sheet(0.022, 0)
    const inner = sheet(0, 0)
    s.loft(outer, { color, by: capeBy, open: true, end: false, dark: 0.7 })
    s.loft(
      inner.map((ring) => [...ring].reverse()),
      {
        color: trim || color,
        by: capeBy,
        open: true,
        end: false,
        dark: 0.5
      }
    )
    // El canto de abajo y los de los lados.
    const last = outer.length - 1
    s.loft([outer[last], inner[last]], { color: trim || color, by: capeBy, open: true, end: false })
    for (const k of [0, 4]) {
      const strip = outer.map((ring, i) => (k ? [ring[k], inner[i][k]] : [inner[i][k], ring[k]]))
      s.loft(strip, { color: trim || color, by: capeBy, open: true, end: false })
    }
    // El cuello, sobre los hombros.
    s.loft(
      [
        rect(1.47, 0.62, 0.55, { cut: 0.35 }),
        rect(1.55, 0.52, 0.48, { cut: 0.35 }),
        rect(1.6, 0.4, 0.38, { cut: 0.35 })
      ],
      {
        color: trim || color,
        by: 'Spine',
        end: false
      }
    )
    if (clasp) {
      s.block([0, 1.49, 0.275], [0.1, 0.1, 0.05], {
        color: clasp,
        metal: 1,
        by: 'Spine',
        turn: [0, 0, Math.PI / 4]
      })
    }
  },
  // La tunica larga y la falda: del cinto hasta `low`, abierta `flare` abajo.
  skirt(s, { color, trim, low = 0.2, flare = 0.86 }) {
    const levels = [0.9, 0.72, 0.52, 0.34, low + 0.07].filter((y) => y >= low + 0.069)
    const ring = (y) => {
      const t = (0.9 - y) / 0.7
      return rect(y, 0.72 + (flare - 0.72) * t + 0.05 * Math.min(1, t * 4), 0.54 + 0.19 * t, {
        cut: 0.34
      })
    }
    s.loft([...levels].reverse().map(ring), { color, by: skirtBy, end: false, dark: 0.66 })
    s.loft([ring(low), ring(low + 0.07)], {
      color: trim || color,
      by: skirtBy,
      end: false,
      both: true,
      dark: 0.85
    })
  },
  // El faldon de adelante y de atras, sobre la tunica (guardias y caballeros).
  tabard(s, { color, trim, low = 0.42 }) {
    for (const z of [1, -1]) {
      const strip = (w, d, a, b) =>
        [a, (a + b) / 2, b].map((y) => {
          const t = (0.9 - y) / 0.5
          return rect(y, w, 0.03, { z: z * (0.262 + 0.05 * clamp(t) + d), cut: 0.2 })
        })
      s.loft(strip(0.3, 0, low, 0.88), { color, by: skirtBy, start: true })
      if (trim) {
        s.loft(strip(0.31, 0.003, low, low + 0.05), { color: trim, by: skirtBy, start: true })
      }
      s.block([0, 1.2, z * 0.252], [0.3, 0.44, 0.04], { color, by: 'Spine01', dark: 0.9 })
    }
    if (trim) {
      s.block([0, 1.24, 0.277], [0.12, 0.16, 0.02], {
        color: trim,
        metal: 0.6,
        by: 'Spine01',
        turn: [0, 0, Math.PI / 4]
      })
    }
  },
  // El delantal; `over`, sobre una falda, que sale mas que el pantalon.
  apron(s, { color, low = 0.5, bib = true, over = false }) {
    const out = (y) => 0.272 + (over ? 0.022 : 0) + (over ? 0.13 : 0.09) * (0.93 - y)
    s.loft(
      [low, 0.6, 0.76, 0.93].map((y) =>
        rect(y, 0.5 + 0.05 * (0.93 - y), 0.04, { z: out(y), cut: 0.2 })
      ),
      { color, by: skirtBy, start: true, dark: 0.8 }
    )
    if (bib) {
      s.block([0, 1.16, 0.258], [0.42, 0.42, 0.04], {
        color,
        by: 'Spine01',
        top: [0.8, 1],
        dark: 0.95
      })
      s.both((side) =>
        s.block([side * 0.13, 1.43, 0.225], [0.05, 0.2, 0.05], {
          color,
          by: 'Spine',
          turn: [-0.25, 0, side * 0.1]
        })
      )
    }
  },
  // Hombreras de placas sobre las del heroe.
  plates(s, { color, trim }) {
    s.both((side) => {
      const by = side > 0 ? 'LeftShoulder' : 'RightShoulder'
      s.block([side * 0.46, 1.5, 0], [0.34, 0.12, 0.54], {
        color,
        metal: 1,
        by,
        turn: [0, 0, side * -0.42],
        top: [0.7, 0.8]
      })
      if (trim) {
        s.block([side * 0.41, 1.565, 0], [0.24, 0.06, 0.36], {
          color: trim,
          metal: 1,
          by,
          turn: [0, 0, side * -0.42],
          top: [0.6, 0.8]
        })
      }
    })
    // La gola.
    s.loft([rect(1.46, 0.5, 0.5, { cut: 0.4 }), rect(1.57, 0.38, 0.37, { cut: 0.4 })], {
      color: trim || color,
      metal: 1,
      by: 'Spine',
      end: false
    })
  },
  // Placas en el pecho.
  cuirass(s, { color, trim }) {
    s.loft(
      [
        rect(0.99, 0.63, 0.51, { cut: 0.3 }),
        rect(1.2, 0.68, 0.57, { cut: 0.34 }),
        rect(1.38, 0.66, 0.55, { cut: 0.36 }),
        rect(1.47, 0.5, 0.48, { cut: 0.4 })
      ],
      { color, metal: 1, by: 'Spine01', end: false, dark: 0.7 }
    )
    s.block([0, 1.24, 0.285], [0.05, 0.4, 0.04], { color: trim || color, metal: 1, by: 'Spine01' })
  },
  collar(s, { color }) {
    s.loft(
      [rect(1.45, 0.52, 0.48, { cut: 0.4 }), rect(1.565, 0.64, 0.56, { z: -0.05, cut: 0.4 })],
      {
        color,
        by: 'Spine',
        both: true,
        end: false
      }
    )
  },
  // Cuello y hombros de piel.
  fur(s, { color }) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2
      const by =
        Math.abs(Math.sin(a)) > 0.7 ? (Math.sin(a) > 0 ? 'LeftShoulder' : 'RightShoulder') : 'Spine'
      s.block([Math.sin(a) * 0.4, 1.5 - (i % 2) * 0.03, Math.cos(a) * 0.25], [0.2, 0.17, 0.17], {
        color,
        by,
        turn: [Math.cos(a) * 0.5, a, 0],
        top: [0.6, 0.6]
      })
    }
  },
  // La correa cruzada y el morral en la cadera.
  satchel(s, { color, strap }) {
    for (const z of [1, -1]) {
      s.block([0, 1.2, z * 0.258], [0.065, 0.78, 0.03], {
        color: strap || color,
        by: (x, y) => [
          ['Spine', clamp((y - 0.9) / 0.4)],
          ['Hips', 1 - clamp((y - 0.9) / 0.4)]
        ],
        turn: [0, 0, z * -0.72 * z]
      })
    }
    s.block([0.4, 0.8, 0.02], [0.13, 0.24, 0.3], { color, by: 'Hips', turn: [0, 0, 0.08] })
    s.block([0.468, 0.85, 0.02], [0.03, 0.14, 0.31], {
      color: strap || color,
      by: 'Hips',
      turn: [0, 0, 0.08]
    })
  },
  // Mochila con la manta enrollada.
  pack(s, { color, roll }) {
    s.block([0, 1.2, -0.36], [0.42, 0.44, 0.2], { color, by: 'Spine01', top: [0.86, 0.8] })
    s.block([0, 1.09, -0.48], [0.26, 0.18, 0.07], { color, by: 'Spine01' })
    s.block([0, 1.49, -0.35], [0.58, 0.15, 0.16], { color: roll, by: 'Spine01', cut: 0.45 })
    s.both((side) =>
      s.block([side * 0.17, 1.25, 0.252], [0.06, 0.5, 0.035], { color, by: 'Spine01', dark: 0.7 })
    )
  },
  quiver(s, { color, feather }) {
    const turn = [0, 0, 0.42]
    s.block([-0.05, 1.27, -0.33], [0.16, 0.6, 0.14], {
      color,
      by: 'Spine01',
      turn,
      top: [1.1, 1.1]
    })
    for (const [x, z] of [
      [-0.03, 0.03],
      [0.03, -0.02],
      [0.0, 0.02]
    ]) {
      s.block([-0.2 + x, 1.63, -0.33 + z], [0.035, 0.17, 0.035], {
        color: feather,
        by: 'Spine01',
        turn
      })
    }
  },
  // Frascos y bolsitas en el cinto.
  vials(s, { color, gem }) {
    s.block([-0.3, 0.86, 0.2], [0.11, 0.15, 0.1], { color, by: 'Hips' })
    s.block([0.24, 0.84, 0.265], [0.065, 0.13, 0.065], { color: gem, glow: 0.55, by: 'Hips' })
    s.block([0.24, 0.925, 0.265], [0.035, 0.05, 0.035], { color: 0x6b4a2e, by: 'Hips' })
    s.block([0.14, 0.85, 0.28], [0.055, 0.1, 0.055], { color: 0x5ad0e8, glow: 0.4, by: 'Hips' })
  },
  // Un rollo de papeles bajo el brazo de la correa.
  scrolls(s, { color, seal }) {
    s.block([-0.36, 0.86, 0.02], [0.09, 0.1, 0.4], { color, by: 'Hips', cut: 0.45 })
    s.block([-0.37, 0.95, 0.0], [0.08, 0.09, 0.36], { color, by: 'Hips', cut: 0.45 })
    s.block([-0.41, 0.86, 0.08], [0.02, 0.06, 0.06], { color: seal, by: 'Hips' })
  },
  belly(s, { color }) {
    s.loft(
      [
        rect(0.96, 0.6, 0.5, { z: 0.04, cut: 0.4 }),
        rect(1.06, 0.68, 0.62, { z: 0.06, cut: 0.45 }),
        rect(1.18, 0.66, 0.6, { z: 0.05, cut: 0.45 }),
        rect(1.32, 0.56, 0.48, { z: 0.02, cut: 0.4 })
      ],
      { color, by: 'Spine02', end: false, dark: 0.8 }
    )
  }
}

/**
 * Cose lo que lleva `look` encima del cuerpo: `hair` { cut, color }, `beard`,
 * `hat` { kind, ... }, `ears` y `wear` [{ kind, ... }]. Devuelve { mesh, top }:
 * la malla con el esqueleto de `skinned` y hasta que alto llega (m, en un cuerpo
 * de 2,1), o mesh null si no lleva nada.
 */
export function sew(look, body, skinned) {
  const s = new Sewing()
  // Que tapa el pelo: un gorro entero, la capucha (deja la frente) o nada.
  const over = look.hat && look.hat.kind
  s.under = over === 'hood' ? 'hood' : over && over !== 'circlet' && over !== 'crown' ? 'hat' : null
  s.back = (look.wear || []).some((piece) => piece.kind === 'cape') ? 0.06 : 0
  if (look.hair && HAIR[look.hair.cut]) HAIR[look.hair.cut](s, look.hair.color, look)
  if (look.brow) {
    s.both((side) =>
      s.block([side * 0.108, 1.862, 0.24], [0.115, 0.026, 0.03], {
        color: look.brow,
        turn: [0, 0, side * (look.stern ? 0.16 : -0.06)]
      })
    )
  }
  if (look.beard && BEARD[look.beard]) BEARD[look.beard](s, look.hair.color)
  if (look.hat && HAT[look.hat.kind]) HAT[look.hat.kind](s, look.hat)
  if (look.ears) ears(s, look.skin)
  for (const piece of look.wear || []) if (WEAR[piece.kind]) WEAR[piece.kind](s, piece)
  return { mesh: s.mesh(body, skinned), top: Math.max(BODY - 0.05, s.top) }
}
