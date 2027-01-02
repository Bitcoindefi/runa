// Lo que crece en el mundo: arboles, matas, piedras, flores, hongos y juncos. Las formas
// pintadas salen de assets/naturaleza/plantas.glb, que hace scripts/naturaleza en el estilo
// de los personajes; si ese archivo no esta, quedan las formas simples de mas abajo.
//
// Lo usan el mapa (tripo-mundo.js natureMeshes) y el paisaje de alrededor
// (tripo-terreno.js). loadPlants va una vez, antes de armar el primer mapa.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const PLANTS_FILE = 'assets/naturaleza/plantas.glb'
// El nombre de cada forma en el archivo.
const NAMES = {
  pine: 'pino',
  oak: 'roble',
  poplar: 'alamo',
  bush: 'mata',
  rock: 'piedra',
  boulder: 'penasco',
  pebble: 'piedrita',
  flower: 'flor',
  mushroom: 'hongo',
  tuft: 'junco',
  midPine: 'pino-medio',
  midOak: 'roble-medio',
  midPoplar: 'alamo-medio',
  farPine: 'pino-lejos',
  farOak: 'roble-lejos',
  farBush: 'mata-lejos'
}

/** Un numero al azar de 0 a 1 para ese lugar, siempre el mismo. */
export function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

let painted = null
let simple = null

// Las formas y la pintura son las mismas en todos los mapas: al salir de uno no se borran
// (dispose de buildWorld), que Hiperborea suelta partes mientras el heroe camina.
function shared(kit) {
  for (const part of Object.values(kit)) if (part) part.userData.shared = true
  return kit
}

// Hasta donde van los arboles enteros, en metros: `near` de la camara al centro de una zona
// del bosque y `around` del borde del mapa al paisaje.
export const plantReach = { near: 24, around: 35 }

/**
 * Trae las plantas pintadas; `load` baja un GLB. Si fallan, el mundo usa las simples. Con
 * `light` (un telefono) las enteras van solo pegadas a la camara.
 */
export async function loadPlants(load, { light = false } = {}) {
  if (light) Object.assign(plantReach, { near: 12, around: 14 })
  try {
    const { scene } = await load(PLANTS_FILE)
    const kit = { map: null }
    for (const [key, name] of Object.entries(NAMES)) {
      const mesh = scene.getObjectByName(name)
      if (!mesh) throw new Error('falta ' + name)
      const geometry = mesh.geometry
      geometry.setAttribute('tint', geometry.attributes._tint)
      geometry.deleteAttribute('_tint')
      kit[key] = geometry
      kit.map = mesh.material.map
    }
    painted = shared(kit)
  } catch (error) {
    console.warn('sin las plantas pintadas:', error.message)
  }
}

/** Las pintadas, o null si no estan. */
export const paintedPlants = () => painted

/**
 * Una forma pintada en caras sueltas, para juntar muchas en una malla sin textura: el
 * color de cada vertice ya viene en el archivo (scripts/naturaleza/plantas.mjs).
 */
export function looseShape(geometry) {
  const flat = geometry.toNonIndexed()
  const { position, normal, color, tint } = flat.attributes
  const paint = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    paint.set([color.getX(i), color.getY(i), color.getZ(i)], i * 3)
  }
  const shine = tint.array.map((t) => Math.min(t, 1))
  return { position: position.array, normal: normal.array, leaf: tint.array, paint, shine }
}

/** Las formas del mapa, pintadas o simples. Con `map`, el material lleva la pintura. */
export function plantKit() {
  if (painted) return painted
  if (!simple) {
    const [pine, oak, poplar] = treeGeometries()
    simple = shared({
      map: null,
      pine,
      oak,
      poplar,
      bush: bushGeometry(),
      rock: rockGeometry(),
      pebble: pebbleGeometry(),
      flower: flowerGeometry(),
      tuft: tuftGeometry(),
      mushroom: mushroomGeometry()
    })
  }
  return simple
}

// Las copas estan pintadas en grises de brillo medio: esto las lleva al color de la copia.
export const PAINT_GAIN = 1.75
// Desde este `tint`, la parte es musgo y toma el color del musgo del mapa.
export const MOSSY = 1.5

// Material de las plantas: el color de cada copia pesa segun `tint`, la punta se mece con
// el viento (clock, en segundos) y con `glow` lo tenido brilla solo, como las flores de
// NOX. Con dos caras, la normal no se da vuelta atras. `map` es la pintura; sin ella el
// color va por vertice.
export function plantMaterial(
  clock,
  { sway = 0, glow = 0, side = THREE.FrontSide, map = null, moss = 0x7d9648, roughness = 0.85 } = {}
) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: !map, map, roughness, side })
  const gain = map ? PAINT_GAIN : 1
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.uniforms.sway = { value: sway }
    shader.uniforms.glow = { value: glow }
    shader.uniforms.moss = { value: new THREE.Color(moss) }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float tint;\nuniform float clock;\nuniform float sway;\nuniform vec3 moss;\nvarying float vTint;'
      )
      .replace(
        '#include <color_vertex>',
        `vColor = vec4( 1.0 );
        #ifdef USE_COLOR
          vColor.rgb *= color;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vec3 leafColor = tint > ${MOSSY.toFixed(1)} ? moss : instanceColor.rgb;
          vColor.rgb *= mix( vec3( 1.0 ), leafColor * ${gain.toFixed(2)}, min( tint, 1.0 ) );
        #endif
        vTint = min( tint, 1.0 );`
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        float bend = sway * transformed.y * transformed.y;
        mvPosition.x += sin( clock * 1.9 + mvPosition.x * 0.7 + mvPosition.z * 0.45 ) * bend;
        mvPosition.z += sin( clock * 1.4 + mvPosition.z * 0.6 - mvPosition.x * 0.3 ) * bend * 0.6;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float glow;\nvarying float vTint;')
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal = normalize( vNormal );\n#endif'
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vTint * glow;'
      )
  }
  return material
}

const FEW_PLANTS = 200

// Las versiones livianas de cada planta: la de media distancia y la de lejos.
const FAR = 55
const LIGHTER = {
  pine: ['midPine', 'farPine'],
  oak: ['midOak', 'farOak'],
  poplar: ['midPoplar'],
  bush: ['farBush']
}
/** Lo que plantMeshes pide en `lighter`; nada con las plantas simples. */
export const lighterOf = (name) =>
  painted ? LIGHTER[name].map((key, i) => [painted[key], i ? FAR : plantReach.near]) : []

// Muchas copias de una forma. Con `zone` van en mallas por zona del mapa: la
// camara ve pocas a la vez y three.js descarta las que quedan fuera de cuadro.
// Cada item: [x, z, giro, escala, alto, color, variacion, inclinacion, altura].
// `fade` (tree, bush o rock) deja la malla lista para dibujar menos copias de
// lejos: van mezcladas, asi las primeras de la lista cubren la zona parejo, y
// userData.plants dice cuantas son y que cuadrado ocupa la zona: { x, z } es el
// centro y half, medio lado. Si son pocas va una sola zona del doble de lado:
// partirlas costaria mas llamadas que las copias que ahorra.
// `lighter` son las mismas plantas con menos caras, para cuando la zona queda lejos de la
// camara: [[forma, metros desde el centro de una zona de 16], ...]. Solo si son muchas (con
// `fade` alcanzan menos: cada parte de Hiperborea trae pocas y se ven nueve a la vez), y
// en zonas de la mitad, para que las enteras sean las de cerca nada mas.
export function plantMeshes(
  geometry,
  material,
  items,
  { zone = 0, shadow = false, fade = '', lighter = [] } = {}
) {
  if (items.length < (fade ? FEW_PLANTS / 8 : FEW_PLANTS)) lighter = []
  if (fade && items.length < FEW_PLANTS) zone *= 2
  if (lighter.length) zone /= 2
  const zones = new Map()
  for (const item of items) {
    const key = zone ? Math.floor(item[0] / zone) * 4096 + Math.floor(item[1] / zone) : 0
    if (!zones.has(key)) zones.set(key, [])
    zones.get(key).push(item)
  }
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const c = new THREE.Color()
  return [...zones.values()].map((list) => {
    if (fade) {
      const turn = ([x, z]) => hash(Math.round(x * 100), Math.round(z * 100))
      list = list.map((item) => [turn(item), item]).sort((a, b) => a[0] - b[0])
      list = list.map(([, item]) => item)
    }
    const mesh = new THREE.InstancedMesh(geometry, material, list.length)
    list.forEach(([x, z, yaw, size, tall, hex, vary, tilt = 0, y = 0], i) => {
      e.set(tilt * Math.cos(vary * 40), yaw, tilt * Math.sin(vary * 40))
      mesh.setMatrixAt(
        i,
        m.compose(p.set(x, y, z), q.setFromEuler(e), s.set(size, size * tall, size))
      )
      mesh.setColorAt(i, c.setHex(hex).offsetHSL((vary - 0.5) * 0.05, 0, (vary - 0.5) * 0.1))
    })
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    if (fade) {
      const middle = (v) => (Math.floor(v / zone) + 0.5) * zone
      const [x, z] = [middle(list[0][0]), middle(list[0][1])]
      mesh.userData.plants = { kind: fade, full: list.length, x, z, half: zone / 2, shadow }
      // La esfera que mira la camara, con todas las copias: three.js la mide una
      // sola vez, y si toca cuando se dibujan pocas despues faltan plantas.
      mesh.computeBoundingSphere()
    }
    return lighter.length ? levels(mesh, lighter, list[0], zone) : mesh
  })
}

// La malla de una zona con sus versiones livianas, que comparten las copias. three.js
// elige cual se ve en cada cuadro.
function levels(mesh, lighter, [x, z], zone) {
  const lod = new THREE.LOD()
  const middle = (v) => (Math.floor(v / zone) + 0.5) * zone
  lod.position.set(middle(x), 0, middle(z))
  const add = (one, distance) => {
    one.position.set(-lod.position.x, 0, -lod.position.z)
    lod.addLevel(one, distance)
  }
  add(mesh, 0)
  for (const [geometry, distance] of lighter) {
    const one = new THREE.InstancedMesh(geometry, mesh.material, 1)
    one.instanceMatrix = mesh.instanceMatrix
    one.instanceColor = mesh.instanceColor
    one.count = mesh.count
    one.castShadow = mesh.castShadow
    one.receiveShadow = true
    one.userData = mesh.userData
    one.computeBoundingSphere()
    // En una zona mas grande, su borde queda mas cerca de la camara que su centro.
    add(one, distance + (zone - 16) * 0.7)
  }
  return lod
}

// Las formas simples, para cuando no esta el archivo de las pintadas.

// Las partes de una planta o piedra, listas para juntarse en una forma: sin uv,
// con normales planas (el look de pocos poligonos), su color y `tint`, cuanto
// toma del color de cada copia (el tronco 0, la copa 1). `shade` oscurece la
// parte de abajo: una sombra propia barata.
function plantPart(geometry, shade = 0, hex = 0xffffff, tint = 1) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  if (flat.attributes.uv) flat.deleteAttribute('uv')
  flat.computeVertexNormals()
  flat.computeBoundingBox()
  const { min, max } = flat.boundingBox
  const span = max.y - min.y || 1
  const position = flat.attributes.position
  const color = new THREE.Color(hex)
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    const k = 1 - shade * (1 - (position.getY(i) - min.y) / span)
    colors.set([color.r * k, color.g * k, color.b * k], i * 3)
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  flat.setAttribute(
    'tint',
    new THREE.BufferAttribute(new Float32Array(position.count).fill(tint), 1)
  )
  return flat
}

// Mueve cada vertice de un poliedro segun su lugar, siempre igual para el mismo
// punto: asi las caras vecinas no se separan y la piedra sale irregular.
function lumpy(geometry, amount, squash) {
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    const k =
      1 -
      amount +
      hash(Math.round(x * 997), Math.round(y * 991) * 7 + Math.round(z * 983)) * amount * 2
    position.setXYZ(i, x * k, y * k * squash, z * k)
  }
  return geometry
}

// Pino, roble y alamo de pocos poligonos, de unos 3 de alto (el heroe mide 2,1).
// El tronco no toma el color de la copia; la copa si, mas clara arriba.
function treeGeometries() {
  const gray = (k) => new THREE.Color(k, k, k)
  const trunk = (r, h) => {
    const bark = new THREE.CylinderGeometry(r * 0.65, r, h, 6, 1, true)
    return plantPart(bark.translate(0, h / 2, 0), 0, 0x5b3d24, 0)
  }
  // Pino: tres conos, mas oscuros abajo. [radio, alto, base, gris]
  const pine = [
    [0.66, 1.3, 0.55, 0.78],
    [0.52, 1.15, 1.25, 0.9],
    [0.36, 1.0, 1.9, 1]
  ].map(([r, h, y, k]) =>
    plantPart(new THREE.ConeGeometry(r, h, 7).translate(0, y + h / 2, 0), 0.25, gray(k))
  )
  // Roble: una copa de cuatro bolas facetadas. [radio, x, y, z, gris]
  const oak = [
    [0.78, 0, 2, 0, 0.9],
    [0.56, 0.44, 1.72, 0.2, 0.74],
    [0.56, -0.4, 1.78, -0.22, 0.74],
    [0.5, 0.06, 2.58, 0.04, 1]
  ].map(([r, x, y, z, k]) =>
    plantPart(new THREE.IcosahedronGeometry(r).translate(x, y, z), 0.3, gray(k))
  )
  // Alamo: una copa alta y angosta.
  const poplar = new THREE.IcosahedronGeometry(0.5).scale(1, 2.1, 1).translate(0, 1.95, 0)
  return [
    [trunk(0.12, 0.9), ...pine],
    [trunk(0.15, 1.5), ...oak],
    [trunk(0.1, 0.9), plantPart(poplar, 0.45)]
  ].map((parts) => mergeGeometries(parts))
}

// Una mata baja que no pasa del ancho de su celda (media unidad). [radio, x, y, z]
function bushGeometry() {
  const lumps = [
    [0.22, 0, 0.15, 0],
    [0.16, 0.08, 0.12, 0.1],
    [0.16, -0.08, 0.11, -0.09]
  ]
  return mergeGeometries(
    lumps.map(([r, x, y, z]) =>
      plantPart(lumpy(new THREE.IcosahedronGeometry(r), 0.12, 0.8).translate(x, y, z), 0.45)
    )
  )
}

// Una piedra irregular con dos chicas delante y detras, a lo largo de su celda,
// que mide media unidad de ancho y una de largo. [forma, deformacion, x, y, z]
function rockGeometry() {
  const parts = [
    [new THREE.DodecahedronGeometry(0.2), 0.2, 0, 0.1, 0],
    [new THREE.OctahedronGeometry(0.09), 0.25, 0.05, 0.03, 0.3],
    [new THREE.OctahedronGeometry(0.08), 0.25, -0.04, 0.03, -0.3]
  ]
  return mergeGeometries(
    parts.map(([shape, amount, x, y, z]) =>
      plantPart(lumpy(shape, amount, 0.7).translate(x, y, z), 0.35)
    )
  )
}

// Una piedrita suelta, chata.
function pebbleGeometry() {
  return plantPart(
    lumpy(new THREE.OctahedronGeometry(0.075), 0.3, 0.55).translate(0, 0.015, 0),
    0.3
  )
}

// Una mata de pasto: hojas angostas que se abren desde el centro, oscuras al pie
// y claras en la punta. Las normales miran al cielo, como el suelo, asi la mata
// no se ve negra del lado de atras.
function tuftGeometry() {
  const position = []
  const color = []
  const foot = new THREE.Color(0x2c4a1c)
  const tip = new THREE.Color(0x8db552)
  const blades = 7
  for (let k = 0; k < blades; k++) {
    const angle = (k / blades) * Math.PI * 2 + hash(k, 1) * 0.7
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const out = 0.04 + hash(k, 2) * 0.05
    const lean = out + 0.1 + hash(k, 3) * 0.14
    const tall = 0.32 + hash(k, 4) * 0.28
    const half = 0.035 + hash(k, 5) * 0.015
    position.push(c * out - s * half, 0, s * out + c * half)
    position.push(c * out + s * half, 0, s * out - c * half)
    position.push(c * lean, tall, s * lean)
    color.push(foot.r, foot.g, foot.b, foot.r, foot.g, foot.b, tip.r, tip.g, tip.b)
  }
  const count = position.length / 3
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  const up = new Float32Array(count * 3).map((_, i) => (i % 3 === 1 ? 1 : 0))
  geometry.setAttribute('normal', new THREE.BufferAttribute(up, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1))
  return geometry
}

// Triangulos sueltos como geometria: [x, y, z] por vertice, tres por cara.
function triangles(points) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3))
  return geometry
}

// Una flor: tallo fino con dos hojas y una corola de cinco petalos que mira al
// cielo, para que se lea desde la camara alta, con el centro amarillo. Los
// petalos toman el color de la copia; el tallo, las hojas y el centro, no.
function flowerGeometry() {
  const stem = (turn) => {
    const strip = new THREE.PlaneGeometry(0.03, 0.34).translate(0, 0.17, 0).rotateY(turn)
    return plantPart(strip, 0, 0x3f6a2a, 0)
  }
  const leaf = (turn) =>
    plantPart(
      triangles([
        [0, 0.05, 0],
        [0.13, 0.15, 0.02],
        [0.015, 0.19, 0]
      ]).rotateY(turn),
      0.3,
      0x4c7c30,
      0
    )
  // La corola: una estrella de cinco puntas apenas ahuecada, en triangulos que
  // salen del centro (en ese orden la cara mira hacia arriba).
  const petals = []
  const at = (k) => {
    const a = (k / 10) * Math.PI * 2
    const [r, y] = k % 2 ? [0.05, 0.36] : [0.15, 0.385]
    return [Math.cos(a) * r, y, Math.sin(a) * r]
  }
  for (let k = 0; k < 10; k++) petals.push([0, 0.35, 0], at(k + 1), at(k))
  const heart = new THREE.CircleGeometry(0.04, 6).rotateX(-Math.PI / 2).translate(0, 0.37, 0)
  return mergeGeometries([
    stem(0),
    stem(Math.PI / 2),
    leaf(0.4),
    leaf(3.6),
    plantPart(triangles(petals)),
    plantPart(heart, 0, 0xf2c43a, 0)
  ])
}

// Un hongo de NOX: pie palido, sombrero chato y laminas debajo. El sombrero
// brilla con el color de la copia; el pie apenas.
function mushroomGeometry() {
  const stem = new THREE.CylinderGeometry(0.017, 0.026, 0.1, 5, 1, true).translate(0, 0.05, 0)
  const cap = new THREE.ConeGeometry(0.068, 0.05, 7, 1, true).translate(0, 0.115, 0)
  const gills = new THREE.CircleGeometry(0.068, 7).rotateX(Math.PI / 2).translate(0, 0.09, 0)
  return mergeGeometries([
    plantPart(stem, 0, 0xd8d2e6, 0.22),
    plantPart(cap, 0.25),
    plantPart(gills, 0, 0x6a5a88, 0.6)
  ])
}
