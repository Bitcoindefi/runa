// La costa del capitulo del sur en 3D: el lugar, Sinulu, las mujeres, el picaflor
// y lo que pasa en cada etapa del relato (docs/sur.md).
//
// Este modulo lo sirve tripo-viewer.js (MODULES). Las reglas son las de
// lib/sur: aca solo se dibuja lo que cuenta lib/sur/vista.js, y se le pone movimiento
// a lo que el juego mueve por celdas.
//
// El suelo, el bosque, el agua y las montanas los arma buildWorld (mundo.js) con
// un mapa mas grande que el del juego: la costa sigue mas alla del borde y del
// otro lado del canal se ve la otra orilla.
import * as THREE from 'three'
import { buildWorld, CX, CZ, label } from './mundo.js'
import { Kit, flame, flameMaterial } from './pradera.js'
import { rising, softDot } from './campamento.js'
import {
  rnd,
  rough,
  boulder,
  at,
  join,
  stoneMan,
  smallManGeometry,
  silhouetteGeometry,
  silhouetteArms,
  bolaGeometry,
  trunkGeometry,
  forkGeometry,
  awlGeometry
} from './costa-piedra.js'

// Cuantas celdas sigue la costa de cada lado del mapa del juego.
const PAD = { west: 60, east: 60, north: 14, south: 46 }

const TILES = {
  '`': { id: 'grass', name: 'pasto', solid: false },
  ',': { id: 'grass', name: 'pasto', solid: false },
  '"': { id: 'grass', name: 'pasto alto', solid: false },
  '.': { id: 'road', name: 'tierra', solid: false },
  '%': { id: 'cobble', name: 'canto rodado', solid: false },
  '~': { id: 'water', name: 'agua', solid: true },
  T: { id: 'tree', name: 'arbol', solid: true },
  Q: { id: 'rock', name: 'roca', solid: true },
  H: { id: 'wall', name: 'choza', solid: true },
  X: { id: 'tree', name: 'espinas', solid: true }
}

// Lengas, nires y guindos: ningun pino. Verdes frios con algo de rojo.
const LOOK = {
  species: [0, 0.86],
  leaves: [
    [0x4a6b3a],
    [0x47683a, 0x55743c, 0x3d5c38, 0x6b7a3e, 0x9a5230, 0x5c7a45],
    [0x3f6040, 0x4d6d48, 0x7d6a34]
  ],
  blooms: [0xf2e9c8, 0xe9d36a, 0xd98a9a],
  thin: true,
  soil: { scree: { grain: 0.09, family: 8, pattern: -0.55 } },
  ground: {
    '`': 0x5a6a36,
    ',': 0x66713a,
    '"': 0x747a42,
    '.': 0x6f5f45,
    '%': 0x8f8c82,
    scree: 0x74736c
  },
  mood: { tint: [1, 1, 1], patch: [1.35, 1.24, 1.04] },
  liquid: {
    shallow: [0.13, 0.3, 0.31],
    abyss: [0.02, 0.08, 0.13],
    edge: [0.26, 0.38, 0.36],
    foam: 1,
    speed: 0.8,
    sky: 0xa9bac6
  },
  land: {
    seed: 23,
    hills: 7,
    peaks: 62,
    far: [26, 96],
    span: 52,
    snow: 17,
    meadow: [0x56663a, 0x6d7440, 0x8f8650],
    forest: 0x33452a,
    rock: 0x6d6a66,
    top: 0x85837f,
    snowColor: 0xeef2f5,
    pines: [0x3f5c38],
    oaks: [0x456639, 0x53703b, 0x3a5836, 0x8f5230],
    trunk: 0x6a5f52,
    trees: 0.62,
    oak: 1,
    rocks: 0.16
  },
  grass: {
    soils: { '`': 0.62, ',': 0.85, '"': 1 },
    tall: { '`': 0.5, ',': 0.7, '"': 1.05 },
    tip: 0xb4ac62,
    // El pasto pide cuatro (tripo-terreno.js grassBlooms).
    blooms: [0xf2e9c8, 0xe9d36a, 0xf2e9c8, 0xd98a9a],
    bloom: [0.03, 0]
  }
}

const SAND = 0xb9ad97
const GOLD = 0xffc94a

const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n))
const ease = (dt, rate) => 1 - Math.exp(-dt * rate)

/** Lo que se dibuja en cada celda, dentro y fuera del mapa del juego. */
function cellOf(coast, x, y) {
  const { width, height, places, rows } = coast
  const n = coast.noise(x, y)
  const shore = coast.shoreAt(x)
  if (y >= shore) return '~'
  const { boat, fire, hut, notice } = places
  // La playa de cantos rodados, mas ancha donde esta el bote.
  if (y >= shore - 2 || (y >= 32 && Math.abs(x - boat.x) < 11 + n * 3)) return '%'
  const far = (p, k = 2) => Math.hypot(x - p.x, (y - p.y) * k)
  if (far(fire) < 8 + n * 3 || far({ x: hut.x - 2, y: hut.y }) < 15 + n * 4) return '.'
  if (far(notice) < 3) return '.'
  const inside = x > 0 && y > 0 && x < width - 1 && y < height - 1
  if (inside) {
    const ch = rows[y][x]
    if (ch === 'T') return 'T'
    if (ch === '^') return 'Q'
    return ch === ',' || ch === '"' ? ch : '`'
  }
  if (y < 2 && n > 0.72) return 'Q'
  // Afuera, el bosque: mas cerrado al norte que en la costa.
  if (n < (y < 12 ? 0.26 : 0.17)) return 'T'
  return n > 0.8 ? '"' : n > 0.6 ? ',' : '`'
}

function wideRows(coast) {
  const rows = []
  for (let y = -PAD.north; y < coast.height + PAD.south; y++) {
    let row = ''
    for (let x = -PAD.west; x < coast.width + PAD.east; x++) row += cellOf(coast, x, y)
    rows.push(row)
  }
  return rows
}

/** Las filas para el minimapa: las del juego, con la choza y las espinas. */
function mapRows(coast) {
  return coast.rows.map((row, y) =>
    row
      .split('')
      .map((ch, x) => {
        if (ch === 'x') return 'X'
        if ('_/\\|()='.includes(ch) && x > coast.width / 2) return 'H'
        return ch === '#' ? 'T' : cellOf(coast, x, y)
      })
      .join('')
  )
}

/** El mapa como lo pide la pagina (tripo-heroe.html mapData). */
export function coastData(coast, { few = false } = {}) {
  return {
    id: 'sur',
    kind: 'map',
    name: 'la costa del sur',
    width: coast.width,
    height: coast.height,
    rows: mapRows(coast),
    tiles: TILES,
    npcs: [],
    air: 'costa',
    far: 330,
    build: (data, extras) => buildCoast(coast, extras, few)
  }
}

/**
 * La orilla, curva: buildWorld corta el agua por celdas y en una costa larga se
 * ven los escalones. El agua se corre media celda tierra adentro, asi los tapa.
 */
function curveShore(group, coast) {
  let sea = null
  group.traverse((one) => {
    const has = one.geometry && one.geometry.attributes
    if (has && has.depth && has.shore) sea = one
  })
  if (!sea) return
  const wide = coast.width + PAD.west + PAD.east
  const end = (coast.height + PAD.north + PAD.south) * CZ
  const line = (x) => 36 + Math.sin(x / 9) * 1.4 + Math.sin(x / 23) * 1.2
  const steps = [0, 0.35, 0.8, 1.4, 2.2, 3.2, 5, 9, 18, Infinity]
  const [position, normal, shore, depth, index] = [[], [], [], [], []]
  for (let i = 0; i <= wide; i++) {
    const x = i - PAD.west
    const from = (line(x) + PAD.north - 0.55 + (coast.noise(x, 7) - 0.5) * 0.16) * CZ
    steps.forEach((far, k) => {
      position.push(i * CX, 0.045, Math.min(end, from + far))
      normal.push(0, 1, 0)
      shore.push(k ? 0 : 1)
      depth.push(Math.min(3, far))
      if (i === wide || k === steps.length - 1) return
      const a = i * steps.length + k
      const b = a + steps.length
      index.push(a, a + 1, b, b, a + 1, b + 1)
    })
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1))
  geometry.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1))
  geometry.setIndex(index)
  sea.geometry.dispose()
  sea.geometry = geometry
}

// --- Las cosas del lugar ------------------------------------------------------

/** Un bote de madera cualquiera, varado en la playa. */
function boatGeometry() {
  const [long, wide, high] = [4.4, 1.5, 0.72]
  const point = (u, k, side) => {
    const t = u * 2 - 1
    const half = (wide / 2) * (1 - Math.pow(Math.abs(t), 2.6))
    return new THREE.Vector3(
      (t * long) / 2,
      high * Math.pow(k, 1.7) + 0.3 * Math.pow(Math.abs(t), 3) * k,
      side * half * Math.pow(k, 0.6)
    )
  }
  const position = []
  const color = []
  const tones = [0x6b4a2c, 0x7a5633, 0x86603a, 0x9a7146].map((hex) => new THREE.Color(hex))
  for (const side of [-1, 1]) {
    for (let i = 0; i < 18; i++) {
      for (let j = 0; j < 4; j++) {
        const [a, b, c, d] = [
          point(i / 18, j / 4, side),
          point((i + 1) / 18, j / 4, side),
          point((i + 1) / 18, (j + 1) / 4, side),
          point(i / 18, (j + 1) / 4, side)
        ]
        for (const p of [a, b, c, a, c, d]) {
          position.push(p.x, p.y, p.z)
          color.push(tones[j].r, tones[j].g, tones[j].b)
        }
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.computeVertexNormals()
  return g
}

/** Una mata de espinas: ramas finas con puas y unas bayas azules. */
function thornGeometry() {
  const kit = new Kit()
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd(i, 4) * 0.5
    const out = 0.32 + rnd(i, 7) * 0.24
    const tall = 0.55 + rnd(i, 9) * 0.6
    const tip = [Math.cos(a) * out, tall, Math.sin(a) * out]
    const mid = [tip[0] * 0.55, tall * 0.62, tip[2] * 0.55]
    kit.stick([0, 0, 0], mid, 0.032, 0x5c4630, { segments: 4 })
    kit.stick(mid, tip, 0.024, 0x6d5438, { tip: 0.003, segments: 4 })
    for (let k = 0; k < 3; k++) {
      const s = 0.35 + k * 0.28
      const from = [
        mid[0] + (tip[0] - mid[0]) * s,
        mid[1] + (tip[1] - mid[1]) * s,
        mid[2] + (tip[2] - mid[2]) * s
      ]
      const turn = a + (k % 2 ? 1.5 : -1.5)
      const end = [from[0] + Math.cos(turn) * 0.17, from[1] + 0.08, from[2] + Math.sin(turn) * 0.17]
      kit.stick(from, end, 0.014, 0xcdb98a, { tip: 0.001, segments: 3 })
    }
    kit.ball(0.13 + rnd(i, 2) * 0.05, mid[0], mid[1], mid[2], i % 3 ? 0x3c4f2c : 0x4a5c30, {
      detail: 0,
      sy: 0.7
    })
    if (i % 2) kit.ball(0.035, tip[0] * 0.8, tall * 0.8, tip[2] * 0.8, 0x2c3566, { detail: 0 })
  }
  return kit.geometry()
}

function plain(options = {}) {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    ...options
  })
}

/** El aviso de un golpe: un circulo que se llena mientras carga. */
function ringPool(group, count) {
  const list = []
  for (let i = 0; i < count; i++) {
    const flat = (geometry, color, opacity, y) => {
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
    list.push({
      edge: flat(new THREE.RingGeometry(0.96, 1, 72), 0xff4a30, 0.95, 0.07),
      base: flat(new THREE.CircleGeometry(1, 56), 0xff3b22, 0.13, 0.05),
      fill: flat(new THREE.CircleGeometry(1, 56), 0xff3b22, 0.3, 0.06)
    })
  }
  return list
}

/** Polvo o chispas que saltan de un punto y se apagan. */
function burst(group, dot, count, color, size, additive = false) {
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
  let age = Infinity
  let life = 1
  let weight = 0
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

// --- La costa armada ------------------------------------------------------------

function buildCoast(coast, extras, few) {
  const { places } = coast
  const base = buildWorld(
    {
      ...LOOK,
      id: 'sur',
      kind: 'map',
      name: '',
      width: coast.width + PAD.west + PAD.east,
      height: coast.height + PAD.north + PAD.south,
      rows: wideRows(coast),
      tiles: TILES,
      npcs: []
    },
    { figure: extras.figure, text: extras.text }
  )
  const { group } = base
  const text = extras.text || ((words) => words)
  const toWorld = (x, y) => base.toWorld(x + PAD.west, y + PAD.north)
  curveShore(group, coast)
  const clock = { value: 0 }
  const dot = softDot()
  const blocks = base.blocks || []

  const add = (geometry, material, x = 0, y = 0, z = 0, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  // El bote, el cartel de las fuentes y el fogon.
  const kit = new Kit()
  const boat = toWorld(places.boat.x, places.boat.y)
  const hull = add(boatGeometry(), plain({ side: THREE.DoubleSide }), boat.x, 0.02, boat.z + 0.5)
  hull.rotation.set(0.05, 0.08, 0)
  for (const x of [-0.9, 0.2, 1.2]) {
    kit.box(0.26, 0.05, 1.28, boat.x + x, 0.5, boat.z + 0.5, 0x8a6338, { ry: 0.08 })
  }
  for (const side of [-1, 1]) {
    kit.stick(
      [boat.x - 1.5, 0.62, boat.z + 0.5 + side * 0.3],
      [boat.x + 1.2, 0.66, boat.z + 0.5 + side * 0.42],
      0.035,
      0xa98452
    )
  }
  const sign = toWorld(places.notice.x, places.notice.y - 0.5)
  for (const x of [-0.42, 0.42]) {
    kit.stick([sign.x + x, 0, sign.z], [sign.x + x, 1.55, sign.z], 0.05, 0x6b4a2c)
  }
  kit.box(1.15, 0.72, 0.07, sign.x, 1.2, sign.z, 0x8a6338)
  kit.box(0.94, 0.54, 0.02, sign.x, 1.2, sign.z + 0.05, 0xe6dcc0)
  for (let i = 0; i < 4; i++) {
    kit.box(
      0.68 - (i === 3 ? 0.3 : 0),
      0.035,
      0.01,
      sign.x - (i === 3 ? 0.15 : 0),
      1.36 - i * 0.11,
      sign.z + 0.066,
      0x5a4a34
    )
  }
  const plate = label(text('de donde viene este relato'), '#e8dcc0')
  plate.position.set(sign.x, 2.15, sign.z)
  group.add(plate)

  const camp = toWorld(places.fire.x, places.fire.y)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    kit.stick(
      [camp.x + Math.cos(a) * 0.62, 0.05, camp.z + Math.sin(a) * 0.62],
      [camp.x - Math.cos(a) * 0.08, 0.36, camp.z - Math.sin(a) * 0.08],
      0.075,
      0x4a3220
    )
  }
  add(kit.geometry(), plain())
  const stone = rough()
  const ringStones = []
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const s = 0.2 + rnd(i, 31) * 0.1
    ringStones.push(
      at(
        boulder(80 + i, s, s * 0.8, s, 0x84827b, { detail: 1 }),
        camp.x + Math.cos(a) * 1.05,
        0.1,
        camp.z + Math.sin(a) * 1.05
      )
    )
  }
  add(join(ringStones), stone)
  const flames = flameMaterial(clock)
  const campFire = new Kit()
  flame(campFire, 0, 0.1, 0, 1.25)
  flame(campFire, -0.26, 0.08, 0.12, 0.8)
  flame(campFire, 0.25, 0.08, -0.08, 0.85)
  flame(campFire, 0.05, 0.08, 0.26, 0.6)
  const campFlames = new THREE.Mesh(campFire.geometry(), flames)
  campFlames.position.set(camp.x, 0, camp.z)
  campFlames.renderOrder = 3
  group.add(campFlames)
  group.add(
    rising(camp.x, camp.z, clock, dot, {
      count: few ? 18 : 34,
      spread: 0.3,
      top: 8,
      speed: 0.6,
      size: 1.9,
      color: 0x8e8f90,
      opacity: 0.35,
      additive: false,
      drift: 0.7
    })
  )
  const light = (x, y, z, distance) => {
    if (few) return null
    const lamp = new THREE.PointLight(0xff8a3a, 0, distance, 1.5)
    lamp.position.set(x, y, z)
    group.add(lamp)
    return lamp
  }
  const campLight = light(camp.x, 1.3, camp.z, 15)

  // Las dos cosas que se buscan en el fogon, clavadas al lado.
  const wood = rough({ wood: true })
  const tools = {
    horqueta: add(forkGeometry(), wood, camp.x + 1.9, 0, camp.z - 1.1),
    alesna: add(awlGeometry(), wood, camp.x + 2.4, 0.05, camp.z - 0.9)
  }
  tools.horqueta.rotation.z = -0.12
  tools.alesna.rotation.z = 0.14

  // Las espinas: una mata por celda.
  const bushes = []
  coast.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === 'x') bushes.push([x, y])
  })
  const thorns = new THREE.InstancedMesh(thornGeometry(), plain(), bushes.length)
  const M = new THREE.Matrix4()
  const Q = new THREE.Quaternion()
  const P = new THREE.Vector3()
  const S = new THREE.Vector3()
  const UP = new THREE.Vector3(0, 1, 0)
  bushes.forEach(([x, y], i) => {
    const p = toWorld(x, y)
    const k = 0.85 + rnd(x, y) * 0.5
    P.set(p.x + (rnd(x, y + 90) - 0.5) * 0.3, 0, p.z + (rnd(x + 90, y) - 0.5) * 0.5)
    thorns.setMatrixAt(i, M.compose(P, Q.setFromAxisAngle(UP, rnd(y, x) * 6.3), S.setScalar(k)))
  })
  thorns.castShadow = true
  thorns.receiveShadow = true
  thorns.computeBoundingSphere()
  group.add(thorns)

  // La choza: arboles enteros apoyados unos en otros, con la puerta al oeste. Es el
  // dibujo del juego, no una vivienda yagan.
  const char = { value: 0 }
  const ember = { value: 0 }
  const home = toWorld(places.hut.x, places.hut.y - 0.5)
  const trunkWood = rough({ wood: true, char, heat: ember })
  const poles = []
  const POLES = few ? 34 : 46
  for (let i = 0; i < POLES; i++) {
    const a = Math.PI + 0.42 + ((i + 0.5) / POLES) * (Math.PI * 2 - 0.84)
    const from = new THREE.Vector3(
      home.x + Math.cos(a) * (3.6 + rnd(i, 12) * 0.25),
      0,
      home.z + Math.sin(a) * (3.05 + rnd(i, 14) * 0.25)
    )
    const over = 1.06 + rnd(i, 16) * 0.24
    const peak = new THREE.Vector3(
      home.x + 0.35 + (rnd(i, 18) - 0.5) * 0.9,
      6.6 + (rnd(i, 20) - 0.5) * 0.7,
      home.z + (rnd(i, 22) - 0.5) * 0.9
    )
    const top = from.clone().lerp(peak, over)
    // Al caer, cada uno queda cruzado sobre el monton.
    const turn = a + Math.PI + (rnd(i, 24) - 0.5) * 1.3
    const long = 3.4 + rnd(i, 26) * 2
    const down = new THREE.Vector3(
      from.x + Math.cos(turn) * long,
      0.25 + rnd(i, 28) * 1.35,
      from.z + Math.sin(turn) * long
    )
    poles.push({ from, top, down, r: 0.13 + rnd(i, 30) * 0.08 })
  }
  const trunks = new THREE.InstancedMesh(trunkGeometry(), trunkWood, poles.length)
  trunks.castShadow = true
  trunks.receiveShadow = true
  trunks.frustumCulled = false
  group.add(trunks)
  const tip = new THREE.Vector3()
  const dir = new THREE.Vector3()
  function layTrunks(fall) {
    poles.forEach((pole, i) => {
      const own = clamp(fall * 1.6 - rnd(i, 33) * 0.6)
      tip.lerpVectors(pole.top, pole.down, own * own)
      dir.subVectors(tip, pole.from)
      const long = dir.length()
      Q.setFromUnitVectors(UP, dir.divideScalar(long))
      trunks.setMatrixAt(i, M.compose(pole.from, Q, S.set(pole.r, long, pole.r)))
    })
    trunks.instanceMatrix.needsUpdate = true
  }
  layTrunks(0)
  const hutBlock = {
    x0: home.x - 3.4,
    x1: home.x + 3.6,
    z0: home.z - 2.9,
    z1: home.z + 2.9,
    top: 4.6
  }
  blocks.push(hutBlock)

  const hutFire = new Kit()
  // Repartidas y de colores apagados: se suman entre si y, juntas, daban blanco.
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4
    const r = 0.5 + Math.sqrt(i / 14) * 2.6
    const tall = 0.95 + rnd(i, 45) * 0.85 - r * 0.14
    flame(hutFire, Math.cos(a) * r, 0.1, Math.sin(a) * r * 0.85, tall, [0xa8742c, 0xb03c0e])
  }
  const hutFlames = new THREE.Mesh(hutFire.geometry().scale(1, 2.2, 1), flames)
  hutFlames.position.copy(home)
  hutFlames.renderOrder = 3
  hutFlames.scale.setScalar(0.001)
  group.add(hutFlames)
  const hutSmoke = rising(home.x, home.z, clock, dot, {
    count: few ? 40 : 90,
    spread: 2.4,
    top: 19,
    speed: 1.5,
    size: 5.4,
    color: 0x3c3835,
    opacity: 0,
    additive: false,
    drift: 1.6
  })
  const hutSparks = rising(home.x, home.z, clock, dot, {
    count: few ? 24 : 60,
    spread: 2.2,
    top: 8,
    speed: 2.1,
    size: 0.16,
    color: 0xffa040,
    opacity: 0,
    additive: true,
    drift: 0.8
  })
  group.add(hutSmoke, hutSparks)
  const hutLight = light(home.x - 1.5, 2.4, home.z, 26)

  // Lo que queda al final: cenizas y unos troncos negros.
  const ash = new THREE.Group()
  const ashKit = new Kit()
  ashKit.cyl(3.1, 3.7, 0.12, 22, home.x, 0.05, home.z, 0x57544f, { sz: 0.85 })
  ashKit.cyl(1.9, 2.6, 0.16, 16, home.x + 0.3, 0.14, home.z - 0.1, 0x47443f, { sz: 0.85 })
  for (let i = 0; i < 9; i++) {
    const a = rnd(i, 51) * Math.PI * 2
    const r = 1 + rnd(i, 53) * 2
    const [x, z] = [home.x + Math.cos(a) * r, home.z + Math.sin(a) * r * 0.8]
    const b = rnd(i, 55) * Math.PI
    ashKit.stick([x, 0.14, z], [x + Math.cos(b) * 1.1, 0.22, z + Math.sin(b) * 1.1], 0.09, 0x1d1a18)
  }
  add(ashKit.geometry(), plain(), 0, 0, 0, ash)
  ash.visible = false
  group.add(ash)

  // --- Los que se mueven ---------------------------------------------------------

  const giant = stoneMan(stone)
  group.add(giant.root)

  // El corazon, entre las brasas.
  const heartHeat = { value: 1 }
  const heart = add(boulder(71, 0.62, 0.68, 0.56, 0x6d3a30), rough({ heat: heartHeat }))
  heart.position.set(home.x, 1.15, home.z)
  heart.visible = false

  const skin = new THREE.MeshStandardMaterial({ color: SAND, roughness: 0.75 })
  const shape = silhouetteGeometry()
  const armShape = silhouetteArms()
  const women = [0, 1, 2].map(() => {
    const root = new THREE.Group()
    add(shape, skin, 0, 0, 0, root)
    const arms = add(armShape, skin, 0, 1.38, 0, root)
    root.visible = false
    group.add(root)
    return { root, arms, at: null, yaw: 0, stride: 0 }
  })

  // Los pedazos: piedra suelta o un hombre de piedra chico.
  const chunks = []
  const manShape = smallManGeometry()
  for (let i = 0; i < 8; i++) {
    const heat = { value: 0.4 }
    const material = rough({ heat })
    const root = new THREE.Group()
    const rock = add(
      boulder(90 + i, 0.46, 0.4, 0.44, 0x85837d, { detail: 2 }),
      material,
      0,
      0,
      0,
      root
    )
    const man = add(manShape, material, 0, 0, 0, root)
    man.visible = false
    root.visible = false
    group.add(root)
    chunks.push({ root, rock, man, heat, state: null, from: null, age: 0, yaw: 0, stride: 0 })
  }
  const loose = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.62, 0.72, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: GOLD,
      transparent: true,
      opacity: 0.8,
      depthWrite: false
    }),
    8
  )
  loose.frustumCulled = false
  loose.renderOrder = 2
  loose.visible = false
  group.add(loose)

  // El picaflor, mas grande que uno de verdad para que se vea.
  const bird = new THREE.Group()
  const birdKit = new Kit()
  birdKit.ball(0.16, 0, 0, 0, 0x2f9a5a, { sz: 1.7, detail: 2 })
  birdKit.ball(0.12, 0, 0.09, 0.28, 0x3fb46a, { detail: 2 })
  birdKit.ball(0.085, 0, -0.03, 0.2, 0xd8e6d2, { detail: 1 })
  birdKit.stick([0, 0.09, 0.36], [0, 0.07, 0.78], 0.02, 0x2a2622, { tip: 0.006 })
  birdKit.box(0.16, 0.025, 0.34, 0, 0.02, -0.38, 0x1f7a4c, { rx: 0.25 })
  add(birdKit.geometry(), plain({ roughness: 0.45, emissive: 0x0f3a20 }), 0, 0, 0, bird)
  const wingShape = new THREE.CircleGeometry(0.34, 10)
    .scale(1, 0.36, 1)
    .rotateX(-Math.PI / 2)
    .translate(0.32, 0, 0)
  const wingSkin = new THREE.MeshStandardMaterial({
    color: 0xa9d8bc,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false
  })
  const wings = [0, Math.PI].map((turn) => {
    const hinge = new THREE.Group()
    hinge.rotation.y = turn
    hinge.position.y = 0.08
    const wing = new THREE.Mesh(wingShape, wingSkin)
    hinge.add(wing)
    bird.add(hinge)
    return wing
  })
  bird.visible = false
  group.add(bird)
  const streak = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.05, 1, 6, 1, true).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({
      color: 0xf4ffd8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  )
  streak.frustumCulled = false
  group.add(streak)

  // Avisos, polvo y chispas.
  const rings = ringPool(group, 2)
  const wave = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0xe8dcc0,
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
  )
  wave.position.y = 0.09
  wave.renderOrder = 2
  group.add(wave)
  const dust = burst(group, dot, few ? 18 : 34, 0xa79a84, 1.7)
  const blaze = burst(group, dot, few ? 24 : 60, 0xff9a3a, 0.6, true)
  const sparks = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.17, 0),
    new THREE.MeshBasicMaterial({ color: 0xffb648 }),
    24
  )
  sparks.frustumCulled = false
  sparks.visible = false
  group.add(sparks)

  const bolas = new THREE.InstancedMesh(bolaGeometry(), plain({ roughness: 0.8 }), 8)
  bolas.castShadow = true
  bolas.frustumCulled = false
  bolas.visible = false
  group.add(bolas)

  // Adonde ir, y lo que lleva el heroe.
  const marker = new THREE.Group()
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0).scale(1, 1.5, 1),
    new THREE.MeshBasicMaterial({ color: GOLD })
  )
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.84, 36).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.8, depthWrite: false })
  )
  halo.position.y = 0.06
  halo.renderOrder = 2
  marker.add(gem, halo)
  marker.visible = false
  group.add(marker)

  const load = new THREE.Group()
  const torchFire = new Kit()
  flame(torchFire, 0, 0.95, 0, 0.6)
  const torch = new THREE.Group()
  add(
    new THREE.CylinderGeometry(0.05, 0.04, 1.05, 6),
    new THREE.MeshStandardMaterial({ color: 0x5a3f28 }),
    0,
    0.5,
    0,
    torch
  )
  torch.add(new THREE.Mesh(torchFire.geometry(), flames))
  const held = {
    horqueta: add(forkGeometry(), wood, 0, 0, 0, load),
    alesna: add(awlGeometry(), wood, 0, 0, 0, load),
    fuego: torch
  }
  held.horqueta.scale.setScalar(0.72)
  held.alesna.scale.setScalar(0.8)
  load.add(torch)
  group.add(load)

  // --- El movimiento -----------------------------------------------------------------

  let view = null
  let tickAt = 0
  let last = null
  let started = false
  const spot = new THREE.Vector3()
  const goal = new THREE.Vector3()
  const hero = new THREE.Vector3()
  const upright = new THREE.Quaternion()
  // Acostado boca arriba, los pies al oeste: x a z, y (la altura) a x, z a y.
  const lying = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 1, 0)
    )
  )
  const state = {
    at: new THREE.Vector3(),
    yaw: -Math.PI / 2,
    stride: 0,
    speed: 0,
    lie: 0,
    stomp: Infinity,
    kick: Infinity,
    shot: Infinity,
    wave: Infinity,
    waveSize: 4.5,
    beat: 0,
    fall: 0,
    fire: 0,
    ember: 0,
    burstAt: Infinity
  }
  const shotFrom = new THREE.Vector3()
  const shotTo = new THREE.Vector3()

  function turnTo(yaw, to, k) {
    const gap = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw))
    return yaw + gap * k
  }

  /** La flecha del picaflor, de donde esta hasta donde pega. */
  function shoot(target) {
    shotFrom.copy(bird.position)
    if (!bird.visible) shotFrom.copy(state.at).add(spot.set(-3, 6, 2))
    group.updateMatrixWorld(true)
    target.getWorldPosition(shotTo)
    state.shot = 0
  }

  /**
   * Lo que cambio desde el cuadro anterior: que se oye, cuanto tiembla y a quien
   * mirar. `next` es lib/sur/vista.js view().
   */
  function play(next, time) {
    const cues = []
    const before = view
    view = next
    if (!before || before.time !== next.time) tickAt = time
    if (!before) return { cues, focus: null }
    const near = Math.hypot(hero.x - state.at.x, hero.z - state.at.z)
    const close = clamp(1.25 - near / 26, 0, 1)
    const slam = (x, z, size, shake) => {
      state.wave = 0
      state.waveSize = size
      wave.position.x = x
      wave.position.z = z
      dust.fire(x, 0.3, z, { spread: size * 1.7, up: 2.2, last: 0.9 })
      cues.push({ sound: 'block', share: 1, shake: shake * close })
    }
    if (next.action && !before.action) cues.push({ sound: 'telegraph' })
    if (before.action && !next.action && next.pose !== 'nada') {
      state.stomp = 0
      slam(state.at.x, state.at.z, 4.6, 1.1)
    }
    if (next.sleep === 'remueve' && before.sleep === 'duerme' && near < 9) {
      cues.push({ sound: 'telegraph' })
    }
    if (before.sleep && before.sleep !== 'duerme' && next.sleep === 'duerme') {
      state.kick = 0
      if (near < 12) slam(state.at.x - 1.5, state.at.z, 4.4, 0.8)
    }
    const news = before.stage !== next.stage
    if (news && next.stage === 'alesna') cues.push({ sound: 'growl', share: 1 })
    if (before.placed.length < next.placed.length) cues.push({ sound: 'hit', share: 0.3 })
    if (news && next.stage === 'picaflor') cues.push({ sound: 'hit', share: 0.6 })
    if (news && before.stage === 'picaflor' && next.stage === 'ojos') {
      shoot(giant.feet.left)
      cues.push({ sound: 'hit', share: 0.6, shake: 0.7 * close }, { sound: 'growl', share: 1 })
    }
    if (next.blind > before.blind && before.stage === 'ojos') {
      shoot(giant.eyes[next.blind === 1 ? 0 : 1].at)
      cues.push({ sound: 'hit', share: 1, shake: 0.4 }, { sound: 'growl', share: 1 })
    }
    if (next.carrying && next.carrying !== before.carrying) cues.push({ sound: 'coin' })
    if (next.hut === 'arde' && before.hut === 'entera') cues.push({ sound: 'whiff' })
    if (news && next.stage === 'pedazos') {
      state.burstAt = time
      blaze.fire(home.x, 2, home.z, { spread: 11, up: 9, last: 1.5, fall: 7 })
      slam(home.x, home.z, 9, 1.4)
      cues.push({ sound: 'kill', shake: 1.2 })
      for (const chunk of chunks) chunk.state = null
    }
    if (next.count && before.count && next.stage === 'pedazos' && !news) {
      if (next.count.done > before.count.done) cues.push({ sound: 'hit', share: 0.4 })
    }
    if (next.beat > before.beat) {
      state.beat = 1
      state.wave = 0
      state.waveSize = 4.6
      wave.position.x = home.x
      wave.position.z = home.z
      cues.push({ sound: 'block', share: 0.8, shake: 0.35 })
    }
    if (news && next.stage === 'fin') {
      blaze.fire(home.x, 1.2, home.z, { spread: 13, up: 8, last: 1.7, fall: 7 })
      slam(home.x, home.z, 8, 1)
      cues.push({ sound: 'kill', shake: 1 }, { sound: 'levelup' })
    }
    // De pie y cerca, conviene tenerlo de frente: por el pie que levanta.
    const standing = next.pose !== 'nada' && next.pose !== 'acostado'
    const facing = standing && (next.stage === 'ojos' || next.action) && near < 13
    const focus = facing
      ? {
          x: state.at.x,
          z: state.at.z,
          lift: 1.3 + 1.3 * clamp(1 - near / 11),
          back: 4.2 * clamp(1.3 - near / 11)
        }
      : null
    return { cues, focus }
  }

  function moveGiant(dt, time) {
    const gone = !view || view.pose === 'nada'
    giant.root.visible = !gone
    if (gone) return
    goal.copy(toWorld(view.x, view.y))
    if (!started || state.at.distanceTo(goal) > 9) state.at.copy(goal)
    const from = spot.copy(state.at)
    state.at.lerp(goal, ease(dt, 5))
    const moved = from.distanceTo(state.at)
    state.speed += (moved / Math.max(dt, 1e-3) - state.speed) * ease(dt, 6)
    state.stride += moved * 1.9
    const down = view.pose === 'acostado'
    if (!down) {
      const walking = state.speed > 0.35 && goal.distanceTo(state.at) > 0.05
      const to = walking
        ? Math.atan2(goal.x - state.at.x, goal.z - state.at.z)
        : Math.atan2(hero.x - state.at.x, hero.z - state.at.z)
      state.yaw = turnTo(state.yaw, to, ease(dt, 4))
    }
    state.lie = clamp(state.lie + (down ? dt : -dt) * 1.15)
    const lie = state.lie * state.lie * (3 - 2 * state.lie)
    upright.setFromAxisAngle(UP, state.yaw)
    giant.root.quaternion.slerpQuaternions(upright, lying, lie)
    // Acostado se corre al medio de la choza: asi no atraviesa la pared.
    giant.root.position.set(state.at.x, lie * 1.12, state.at.z - lie * 1.5)

    const pose = {}
    const go = clamp(state.speed / 1.5)
    const swing = Math.sin(state.stride)
    const limp = view.pose === 'cojo' || view.stage === 'ojos'
    pose.lean = 0.05 + go * 0.1
    pose.hipL = -swing * 0.5 * go
    pose.hipR = swing * (limp ? 0.26 : 0.5) * go
    pose.kneeL = 0.1 + Math.max(0, -Math.cos(state.stride)) * 0.75 * go
    pose.kneeR = 0.1 + Math.max(0, Math.cos(state.stride)) * 0.75 * go + (limp ? 0.35 : 0)
    pose.footR = limp ? -0.2 : 0
    pose.armL = swing * 0.42 * go + 0.05
    pose.armR = -swing * 0.42 * go + 0.05
    pose.y = -Math.abs(swing) * 0.1 * go - (limp ? 0.12 : 0)
    pose.roll = Math.cos(state.stride) * (limp ? 0.11 : 0.05) * go
    let rate = 9
    if (view.action) {
      // El pie arriba, y mas alto cuanto mas cerca esta el golpe.
      const k = view.rings.length ? view.rings[0].charge : 1
      Object.assign(pose, {
        hipR: -1.3 - 0.75 * k,
        kneeR: 1.25 + 0.45 * k,
        footR: 0.25,
        lean: -0.1 - 0.08 * k,
        roll: 0.14,
        head: 0.5,
        armL: 0.2,
        armR: -0.4,
        outL: 0.9,
        outR: 1.1,
        kneeL: 0.12,
        hipL: 0
      })
      rate = 7
    }
    state.stomp += dt
    if (state.stomp < 0.42) {
      Object.assign(pose, {
        hipR: -0.25,
        kneeR: 0.3,
        lean: 0.42,
        y: -0.3,
        outL: 0.6,
        outR: 0.6,
        head: 0.35
      })
      rate = 26
    }
    if (view.blind === 2 && !down) {
      // Ciego, con los brazos adelante para tantear.
      Object.assign(pose, {
        armL: -1.2,
        armR: -1.35,
        outL: 0.3,
        outR: 0.3,
        elbowL: -0.3,
        elbowR: -0.4
      })
    }
    if (lie > 0.3) {
      const breath = Math.sin(time * 1.5) * 0.02
      Object.assign(pose, {
        lean: breath,
        roll: 0,
        y: 0,
        head: -0.1,
        hipL: -0.06,
        hipR: -0.06,
        kneeL: 0.08,
        kneeR: 0.08,
        footL: 0,
        footR: 0,
        // Las manos sobre el pecho: a los costados atravesaban la pared.
        armL: -0.25,
        armR: -0.25,
        outL: -0.18,
        outR: -0.18,
        elbowL: -1.95,
        elbowR: -1.95
      })
      if (view.sleep && view.sleep !== 'duerme') {
        pose.hipR = -0.45 + Math.sin(time * 26) * 0.09
        pose.kneeR = 0.95 + Math.sin(time * 31) * 0.12
        pose.hipL = -0.2 + Math.sin(time * 28 + 1) * 0.08
        pose.kneeL = 0.4
      }
      state.kick += dt
      if (state.kick < 0.3) {
        pose.hipR = 0.08
        pose.kneeR = 0
        rate = 30
      }
    }
    giant.pose(pose, dt, rate)
    const { wounds, eyes } = giant
    const { wound } = view
    wounds.espina.visible = wound === 'espina' || wound === 'horqueta'
    wounds.horqueta.visible = wound === 'horqueta' || (wound === 'alesna' && lie > 0.6)
    wounds.alesna.visible = wound === 'alesna'
    // Parado, la alesna se le hundio: queda afuera nada mas que el cabo.
    wounds.alesna.scale.y = 0.35 + 0.65 * lie
    wounds.flecha.visible = view.step >= 4
    wounds.flecha.scale.y = 0.5 + 0.5 * lie
    eyes.forEach((eye, i) => {
      const hit = view.blind > i
      eye.arrow.visible = hit
      eye.spark.visible = !hit && !(down && view.sleep === 'duerme')
    })
  }

  function moveWomen(dt) {
    women.forEach((one, i) => {
      const now = view && view.women[i]
      one.root.visible = !!now
      if (!now) return
      goal.copy(toWorld(now.x, now.y))
      if (!one.at || one.at.distanceTo(goal) > 9) one.at = goal.clone()
      spot.copy(one.at)
      one.at.lerp(goal, ease(dt, 6))
      const moved = spot.distanceTo(one.at)
      one.stride += moved * 4.2
      const going = moved / Math.max(dt, 1e-3) > 0.25
      const to = going
        ? Math.atan2(goal.x - one.at.x, goal.z - one.at.z)
        : Math.atan2(hero.x - one.at.x, hero.z - one.at.z)
      one.yaw = turnTo(one.yaw, to, ease(dt, 5))
      one.root.position.set(one.at.x, going ? Math.abs(Math.sin(one.stride)) * 0.07 : 0, one.at.z)
      one.root.rotation.set(0, one.yaw, going ? Math.sin(one.stride) * 0.05 : 0)
      // Con un pedazo, los brazos arriba.
      const up = now.load === null ? 0 : -2.85
      one.arms.rotation.x += (up - one.arms.rotation.x) * ease(dt, 7)
    })
  }

  function moveChunks(dt, time) {
    const pieces = view ? view.pieces : []
    let marks = 0
    chunks.forEach((chunk, i) => {
      const now = pieces[i]
      const { root, rock, man } = chunk
      if (!now) {
        root.visible = false
        chunk.state = null
        return
      }
      if (now.state !== chunk.state) {
        // De la choza al suelo, o de una mano al fuego: por el aire.
        const first = chunk.state === null
        chunk.from = first ? home.clone().setY(2) : root.position.clone()
        if (first && time - state.burstAt > 2) chunk.from = null
        chunk.age = 0
        chunk.state = now.state
      }
      chunk.age += dt
      const flying = chunk.from ? clamp(chunk.age / (chunk.state === 'fuego' ? 0.55 : 0.9)) : 1
      const cell = toWorld(now.x, now.y)
      root.visible = true
      let lift = 0
      if (now.state === 'heroe') goal.copy(hero).setY(2.5 + Math.sin(time * 5) * 0.05)
      else if (now.state === 'mujer') {
        const who = view.women.findIndex((one) => one.load === now.id)
        const by = women[who]
        goal.copy(by ? by.root.position : cell).add(spot.set(0, 2.2, 0))
      } else if (now.state === 'fuego') {
        goal.copy(home).setY(0.6)
        lift = 2.4
        if (flying >= 1) root.visible = false
      } else {
        goal.copy(cell).setY(now.state === 'suelo' ? 0.34 : 0)
        lift = now.state === 'suelo' && chunk.from && chunk.from.y > 1.2 ? 4.5 : 0
      }
      const stands = now.state === 'de pie'
      rock.visible = !stands
      man.visible = stands
      if (stands) {
        const before = spot.copy(root.position)
        root.position.lerp(goal, ease(dt, 6))
        const moved = before.distanceTo(root.position)
        chunk.stride += moved * 5
        root.position.y = Math.abs(Math.sin(chunk.stride)) * 0.1
        const to = Math.atan2(hero.x - root.position.x, hero.z - root.position.z)
        chunk.yaw = turnTo(chunk.yaw, to, ease(dt, 6))
        const grow = clamp(chunk.age / 0.5)
        root.rotation.set(0, chunk.yaw, Math.sin(chunk.stride) * 0.12)
        man.scale.set(1, 0.2 + 0.8 * grow, 1)
      } else if (flying < 1) {
        root.position.lerpVectors(chunk.from, goal, flying)
        root.position.y += Math.sin(flying * Math.PI) * lift
        root.rotation.set(flying * 7, flying * 4 + i, 0)
      } else {
        root.position.copy(goal)
        const shiver = now.waking > 0.02 ? Math.sin(time * 34 + i) * 0.09 * now.waking : 0
        root.rotation.set(shiver, i * 1.3, shiver * 0.7)
      }
      const pulse = 0.5 + 0.5 * Math.sin(time * (4 + now.waking * 12) + i)
      chunk.heat.value = stands ? 0.75 : 0.25 + 0.2 * pulse + now.waking * 0.7
      if (now.state === 'suelo' && flying >= 1) {
        const size = 1 + 0.08 * Math.sin(time * 4 + i)
        M.compose(P.set(goal.x, 0.06, goal.z), Q.identity(), S.setScalar(size))
        loose.setMatrixAt(marks++, M)
      }
    })
    loose.count = marks
    loose.visible = marks > 0 && !(view && view.carrying)
    if (marks) loose.instanceMatrix.needsUpdate = true
  }

  function moveHut(dt, time) {
    const hut = view ? view.hut : 'entera'
    const fallen = hut === 'fuego' || hut === 'brasas'
    const lit = { entera: 0, arde: 1, fuego: 1, brasas: 0.28, ceniza: 0 }[hut]
    // Al retomar una partida guardada, la choza ya esta como la dejo el relato.
    const k = started ? 1 : Infinity
    const toward = (value, to, rate) =>
      k === Infinity ? to : value + clamp(to - value, -dt * rate, dt * rate)
    const fall = toward(state.fall, fallen ? 1 : 0, fallen ? 1.7 : 9)
    if (fall !== state.fall) {
      state.fall = fall
      layTrunks(fall)
    }
    state.fire = toward(state.fire, lit, hut === 'arde' ? 0.42 : 0.9)
    state.ember = toward(state.ember, hut === 'brasas' ? 1 : hut === 'fuego' ? 0.55 : 0, 0.8)
    char.value = hut === 'entera' ? 0 : clamp(Math.max(char.value, state.fire * 0.9, state.fall))
    ember.value = state.ember * (0.75 + 0.25 * Math.sin(time * 2.3))
    trunks.visible = hut !== 'ceniza'
    ash.visible = hut === 'ceniza'
    hutBlock.top = hut === 'ceniza' ? 0 : fallen ? 1.6 : 4.6
    const size = Math.max(0.001, state.fire)
    hutFlames.scale.set(
      0.55 + 0.45 * size,
      size * (0.94 + 0.08 * Math.sin(time * 7)),
      0.55 + 0.45 * size
    )
    hutFlames.visible = state.fire > 0.01
    hutSmoke.material.opacity = 0.5 * clamp(state.fire * 1.6)
    hutSmoke.visible = hutSmoke.material.opacity > 0.01
    hutSparks.material.opacity = clamp(state.fire * 1.4)
    hutSparks.visible = hutSparks.material.opacity > 0.01
    if (hutLight) {
      hutLight.intensity =
        state.fire * 60 * (0.86 + 0.1 * Math.sin(time * 9.1) + 0.05 * Math.sin(time * 23))
    }
    // El corazon late y, justo antes de cada chispazo, se prende.
    heart.visible = hut === 'brasas'
    if (heart.visible) {
      state.beat = Math.max(0, state.beat - dt * 2.6)
      const load = view.rings.length ? view.rings[0].charge : 0
      heart.scale.setScalar(1 + state.beat * 0.45 + load * 0.16 + Math.sin(time * 5) * 0.03)
      heartHeat.value = 0.75 + load * 1.1 + state.beat * 0.9
      heart.rotation.y = time * 0.4
    }
  }

  function moveBird(dt, time) {
    const now = view && view.bird
    // Se queda un momento mas para que se vea de donde salio la flecha.
    bird.visible = !!now
    if (now) {
      const down = view.pose === 'acostado' || view.pose === 'nada'
      const center = view.pose === 'nada' ? home : state.at
      const a = time * 2.1
      goal.set(
        center.x + Math.cos(a) * (down ? 2.6 : 3.4),
        (down ? 3 : 6.4) + Math.sin(time * 3.1) * 0.5,
        center.z + Math.sin(a) * (down ? 2.2 : 3)
      )
      if (bird.position.distanceTo(goal) > 14) bird.position.copy(goal).setY(goal.y + 5)
      spot.copy(bird.position)
      bird.position.lerp(goal, ease(dt, 5))
      const to =
        state.shot < 0.3
          ? Math.atan2(shotTo.x - spot.x, shotTo.z - spot.z)
          : Math.atan2(goal.x - spot.x, goal.z - spot.z)
      bird.rotation.y = turnTo(bird.rotation.y, to, ease(dt, 9))
      const beat = Math.sin(time * 47) * 0.95
      wings[0].rotation.z = beat
      wings[1].rotation.z = beat
    }
    state.shot += dt
    const k = state.shot / 0.4
    streak.material.opacity = k < 1 ? 0.95 * (1 - k) : 0
    streak.visible = k < 1
    if (k < 1) {
      dir.subVectors(shotTo, shotFrom)
      const long = Math.max(0.01, dir.length())
      streak.position.copy(shotFrom)
      streak.quaternion.setFromUnitVectors(UP, dir.divideScalar(long))
      streak.scale.set(1, long, 1)
    }
  }

  function moveSigns(dt, time) {
    rings.forEach((one, i) => {
      const now = view && view.rings[i]
      for (const part of Object.values(one)) part.visible = !!now
      if (!now) return
      const p =
        now.x === view.x && now.y === view.y && view.pose !== 'nada'
          ? state.at
          : toWorld(now.x, now.y)
      const size = now.radius * CX
      for (const part of Object.values(one)) part.position.set(p.x, part.position.y, p.z)
      one.edge.scale.setScalar(size)
      one.base.scale.setScalar(size)
      one.fill.scale.setScalar(Math.max(0.01, size * now.charge))
      one.edge.material.opacity = 0.65 + 0.35 * Math.sin(time * (10 + now.charge * 16))
    })
    state.wave += dt
    const w = state.wave / 0.55
    wave.visible = w < 1
    if (w < 1) {
      wave.scale.setScalar(0.6 + state.waveSize * 1.25 * (1 - (1 - w) * (1 - w)))
      wave.material.opacity = 0.8 * (1 - w)
    }
    dust.step(dt)
    blaze.step(dt)

    // Las chispas van una columna por tick: entre tick y tick se adelantan.
    const list = view ? view.sparks : []
    const part = clamp((time - tickAt) * 15)
    list.slice(0, 24).forEach((one, i) => {
      const dx = one.x - places.hut.x
      const dy = (one.y - places.hut.y) * 2
      const far = Math.hypot(dx, dy) || 1
      const p = toWorld(one.x + (dx / far) * part, one.y + ((dy / far) * part) / 2)
      P.set(p.x, 0.75 + Math.sin(time * 18 + i) * 0.08, p.z)
      Q.setFromAxisAngle(UP, time * 9 + i)
      sparks.setMatrixAt(i, M.compose(P, Q, S.setScalar(0.85 + 0.35 * Math.sin(time * 25 + i * 2))))
    })
    sparks.count = Math.min(24, list.length)
    sparks.visible = sparks.count > 0
    if (sparks.count) sparks.instanceMatrix.needsUpdate = true

    const target = view && view.target
    marker.visible = !!target
    if (target) {
      marker.position.copy(toWorld(target.x, target.y))
      gem.position.y = 2.7 + Math.sin(time * 2.6) * 0.16
      gem.rotation.y = time * 1.6
      halo.scale.setScalar(1 + 0.12 * Math.sin(time * 3.4))
    }

    const stones = view ? view.stones : []
    bolas.visible = stones.length > 0
    if (stones.length && bolas.userData.set !== true) {
      stones.slice(0, 8).forEach((one, i) => {
        const p = toWorld(one.x, one.y)
        const r = 0.17 + rnd(i, 61) * 0.05
        Q.setFromEuler(new THREE.Euler(0.4 + rnd(i, 63), rnd(i, 65) * 6, 0.3))
        bolas.setMatrixAt(i, M.compose(P.set(p.x, r * 0.86, p.z), Q, S.setScalar(r)))
      })
      bolas.instanceMatrix.needsUpdate = true
      bolas.userData.set = true
    }
  }

  function moveLoad(time) {
    const carrying = view && view.carrying
    for (const [name, mesh] of Object.entries(held)) mesh.visible = carrying === name
    load.position.set(hero.x, 2.15 + Math.sin(time * 3) * 0.05, hero.z)
    load.rotation.set(0, time * 0.9, 0.32)
    const early = !view || view.step <= 2
    const placed = view ? view.placed : []
    tools.horqueta.visible = early && carrying !== 'horqueta' && !placed.includes('horqueta')
    tools.alesna.visible = early && carrying !== 'alesna'
  }

  function update(time, info = {}) {
    if (base.update) base.update(time, info)
    clock.value = time
    if (info.hero) hero.copy(info.hero)
    const dt = last === null ? 0.016 : Math.min(0.1, Math.max(0, time - last))
    last = time
    if (campLight) {
      campLight.intensity = 11 * (0.86 + 0.09 * Math.sin(time * 8.7) + 0.05 * Math.sin(time * 21))
    }
    moveHut(dt, time)
    moveGiant(dt, time)
    moveWomen(dt)
    moveChunks(dt, time)
    moveBird(dt, time)
    moveSigns(dt, time)
    moveLoad(time)
    if (view) started = true
  }

  return {
    ...base,
    group,
    blocks,
    toWorld,
    play,
    update,
    dispose() {
      dot.dispose()
      base.dispose()
    }
  }
}
