// El monte del capitulo del norte en 3D: el lugar, los seres y el Carancho
// (docs/norte.md). Lo sirve tripo-viewer.js (MODULES). Las reglas son las
// de lib/norte: aca solo se dibuja lo que cuenta vista.js, y se le pone movimiento a
// lo que el juego mueve por celdas.
import * as THREE from 'three'
import { flame, flameMaterial } from './pradera.js'
import { rising } from './campamento.js'
import * as C from './norte-comun.js'
import { raptor, jaguar, ironBrow, spearLeg, walk, CARANCHO, DEVOURER } from './norte-seres.js'

const { CX, Kit, clamp, ease, rnd, smooth, turnTo } = C
const PAD = { west: 40, east: 40, north: 16, south: 30 }

const TILES = {
  '`': { id: 'grass', name: 'pasto', solid: false },
  ',': { id: 'grass', name: 'pasto', solid: false },
  '"': { id: 'grass', name: 'pasto alto', solid: false },
  '.': { id: 'road', name: 'tierra', solid: false },
  '~': { id: 'water', name: 'agua', solid: true },
  T: { id: 'tree', name: 'monte cerrado', solid: true },
  Q: { id: 'tree', name: 'quebracho', solid: true },
  r: { id: 'road', name: 'ramada', solid: false },
  '<': { id: 'road', name: 'salida', solid: false }
}

// El monte chaqueno: arboles bajos y anchos, tierra rojiza y pasto amarillo.
const LOOK = {
  species: [0, 1],
  leaves: [
    [0x4f6a2c],
    [0x5d7a30, 0x4c6a2a, 0x72823a, 0x3f5f2a, 0x86873c, 0x55702f],
    [0x5d7a30, 0x72823a]
  ],
  blooms: [0xf4e27a, 0xe98a5a, 0xf7f0d8],
  thin: true,
  soil: { scree: { grain: 0.09, family: 8, pattern: -0.55 } },
  ground: {
    '`': 0x7a7a3a,
    ',': 0x86803e,
    '"': 0x9a8a44,
    '.': 0xa06a42,
    r: 0x9a6840,
    '<': 0xa06a42,
    scree: 0x8a6a4c
  },
  mood: { tint: [1, 1, 1], patch: [1.3, 1.2, 0.98] },
  liquid: {
    shallow: [0.34, 0.25, 0.14],
    abyss: [0.17, 0.12, 0.07],
    edge: [0.42, 0.32, 0.2],
    foam: 0.35,
    speed: 0.7,
    sky: 0xc9b58c
  },
  land: {
    seed: 41,
    hills: 3.2,
    peaks: 0,
    far: [60, 160],
    span: 60,
    snow: 90,
    meadow: [0x6d7434, 0x82803c, 0xa0904a],
    forest: 0x45592a,
    rock: 0x8a6a4c,
    top: 0x9a7a58,
    snowColor: 0xffffff,
    pines: [0x4f6a2c],
    oaks: [0x5d7a30, 0x4c6a2a, 0x72823a, 0x3f5f2a],
    trunk: 0x5b4632,
    trees: 0.95,
    oak: 1,
    rocks: 0.01
  },
  grass: {
    soils: { '`': 0.7, ',': 0.9, '"': 1 },
    tall: { '`': 0.55, ',': 0.8, '"': 1.5 },
    tip: 0xd8c06a,
    blooms: [0xf4e27a, 0xe98a5a, 0xf7f0d8, 0xf4e27a],
    bloom: [0.025, 0]
  }
}

const RIVER = 12
const isPalm = (map, x, y) => map.noise(x + 311, y + 97) > 0.93

function cellOf(map, noise) {
  return (x, y) => {
    const n = noise(x, y)
    const bank = 35 + Math.round(Math.sin(x / 10) * 1.1)
    if (y >= bank && y < bank + RIVER) return '~'
    if (y === bank - 1) return '.'
    const inside = x > 0 && y > 0 && x < map.width - 1 && y < map.height - 1
    if (!inside) return n < 0.4 ? 'T' : n > 0.8 ? '"' : n > 0.6 ? ',' : '`'
    const ch = map.rows[y][x]
    if (ch === ':' || ch === '<') return '.'
    // El camino es de dos filas: con una sola quedaba una raya.
    if (map.rows[y - 1][x] === ':' && y < 30) return '.'
    if (ch === 'r') return 'r'
    if (ch === 'Q' || ch === '=') return '.'
    if (ch === 'T') return isPalm({ noise }, x, y) ? '`' : 'T'
    return ch === ',' || ch === '"' ? ch : '`'
  }
}

/** El mapa como lo pide la pagina (tripo-heroe.html northData). */
export function placeData({ maps, noise }, { few = false } = {}) {
  const map = maps.monte
  const draw = cellOf(map, noise)
  return {
    id: 'norte-monte',
    kind: 'map',
    name: map.name,
    width: map.width,
    height: map.height,
    rows: map.rows.map((row, y) =>
      row
        .split('')
        .map((ch, x) => ('Qr<'.includes(ch) ? ch : ch === '#' ? 'T' : draw(x, y)))
        .join('')
    ),
    tiles: TILES,
    npcs: [],
    air: 'monte',
    far: 260,
    build: (data, extras) => buildMonte(map, noise, extras, few)
  }
}

// --- Las plantas y lo que hay en el lugar -------------------------------------------

/** Una palma: tronco fino y una corona de abanicos. */
function palmGeometry() {
  const kit = new Kit()
  kit.stick([0, 0, 0], [0.12, 2.6, 0.05], 0.14, 0x6f5b45, { tip: 0.11, segments: 6 })
  kit.stick([0.12, 2.5, 0.05], [0.08, 5, 0], 0.11, 0x7a654c, { tip: 0.1, segments: 6 })
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4
    const up = 0.75 - (i / 11) * 1.25
    const out = [Math.cos(a), Math.sin(a)]
    const end = [0.08 + out[0] * 0.75, 5.05 + up * 0.75, out[1] * 0.75]
    kit.stick([0.08, 5, 0], end, 0.028, 0x6d7a35, { segments: 3 })
    for (let k = -2; k <= 2; k++) {
      const b = a + k * 0.34
      const far = [
        end[0] + Math.cos(b) * 0.72,
        end[1] + up * 0.3 - 0.12,
        end[2] + Math.sin(b) * 0.72
      ]
      kit.stick(end, far, 0.055, k % 2 ? 0x6f8238 : 0x5d7431, { tip: 0.008, segments: 3 })
    }
  }
  return kit.geometry()
}

/** El caraguata: una roseta de hojas duras y espinosas. */
function spikyGeometry() {
  const kit = new Kit()
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4
    const out = 0.3 + (i / 17) * 0.42
    const tall = 0.78 - (i / 17) * 0.5
    const mid = [Math.cos(a) * out * 0.55, tall * 0.8, Math.sin(a) * out * 0.55]
    const tip = [Math.cos(a) * out * 1.25, tall * 0.92, Math.sin(a) * out * 1.25]
    const hex = i % 3 ? 0x7d9a5a : 0x93a868
    kit.stick([0, 0.02, 0], mid, 0.05, hex, { tip: 0.036, segments: 4 })
    kit.stick(mid, tip, 0.036, i % 2 ? 0xb87a5a : hex, { tip: 0.003, segments: 4 })
  }
  return kit.geometry()
}

/** Un quebracho viejo: un tronco enorme, casi sin copa para que no tape al heroe. */
function quebracho(seed) {
  const hex = 0x6a4a34
  const list = [
    C.limb(
      [
        [0, -0.1, 0, 0.92],
        [0.05, 0.7, 0, 0.66],
        [0, 2.4, 0.05, 0.56],
        [0.12, 4.1, 0, 0.42]
      ],
      hex,
      10
    )
  ]
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + rnd(seed, i)
    list.push(
      C.limb(
        [
          [0, 0.5, 0, 0.3],
          [Math.cos(a) * 1.25, 0.02, Math.sin(a) * 1.1, 0.1]
        ],
        hex,
        5
      )
    )
  }
  const tufts = new Kit()
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + rnd(seed, i + 9) * 0.7
    const far = 1.3 + rnd(seed, i + 17) * 0.8
    const y = 4.9 + rnd(seed, i + 23) * 1.5
    const [x, z] = [0.12 + Math.cos(a) * far, Math.sin(a) * far]
    list.push(
      C.limb(
        [
          [0.1, 3.8, 0, 0.26],
          [x * 0.55, 4.5, z * 0.55, 0.16],
          [x, y, z, 0.05]
        ],
        hex,
        6
      )
    )
    for (let k = 0; k < 3; k++) {
      const b = a + k * 2.1
      tufts.ball(
        0.4 + rnd(seed + k, i) * 0.22,
        x + Math.cos(b) * 0.4,
        y + 0.1 + k * 0.12,
        z + Math.sin(b) * 0.4,
        k % 2 ? 0x6f8038 : 0x59702f,
        { sy: 0.55 }
      )
    }
  }
  return { trunk: C.join(list), leaves: tufts.geometry() }
}

function buildMonte(map, noise, extras, few) {
  const place = C.openPlace(map, {
    pad: PAD,
    look: LOOK,
    tiles: TILES,
    cellOf: cellOf(map, noise),
    extras
  })
  const { base, group, toWorld, add, dot, clock } = place
  const { places } = map
  const blocks = base.blocks || []
  const matte = C.plain()
  const bark = C.see(C.surface('bark'))
  const leafy = C.see(C.plain())

  // Palmas donde el mapa dice monte cerrado, y caraguatas al reparo.
  const palms = []
  const spikes = []
  for (let y = -6; y < 34; y++) {
    for (let x = -30; x < map.width + 30; x++) {
      const inside = x > 0 && y > 0 && x < map.width - 1
      const ch = inside ? map.rows[y][x] : noise(x, y) < 0.4 ? '' : 'T'
      const p = toWorld(x, y)
      if (ch === 'T' && isPalm({ noise }, x, y)) {
        palms.push({ x: p.x, z: p.z, ry: noise(y, x) * 6.3, s: 0.85 + noise(x, y + 40) * 0.45 })
      }
      if (inside && 'T,'.includes(ch) && noise(x + 57, y + 211) > (ch === 'T' ? 0.94 : 0.975)) {
        spikes.push({
          x: p.x + 0.2,
          z: p.z + 0.3,
          ry: noise(y, x) * 6.3,
          s: 0.7 + noise(x, y + 9) * 0.5
        })
      }
    }
  }
  C.scatter(group, palmGeometry(), leafy, palms)
  const tinder = toWorld(places.tinder.x, places.tinder.y)
  for (let i = 0; i < 4; i++) {
    spikes.push({
      x: tinder.x + Math.cos(i * 1.7) * 0.75,
      z: tinder.z + Math.sin(i * 1.7) * 0.6,
      ry: i,
      s: 1.15
    })
  }
  C.scatter(group, spikyGeometry(), matte, spikes)

  const trunks = places.trunks.map((one, i) => {
    const p = toWorld(one.x + 0.5, one.y)
    const { trunk, leaves } = quebracho(i + 3)
    const root = new THREE.Group()
    root.position.copy(p)
    root.rotation.y = i * 2.1
    group.add(root)
    add(trunk, bark, 0, 0, 0, root)
    add(leaves, leafy, 0, 0, 0, root)
    const scar = add(
      new THREE.OctahedronGeometry(0.2, 0).scale(0.7, 1.7, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x1c100a, roughness: 1 }),
      0,
      1.05,
      0.56,
      root
    )
    scar.visible = false
    blocks.push({ x0: p.x - 0.7, x1: p.x + 0.7, z0: p.z - 0.6, z1: p.z + 0.6, top: 3.6 })
    return { root, scar, shake: 0, at: p }
  })

  // La ramada: cuatro horcones y un techo de paja, que se cala si tapa al heroe.
  const shade = toWorld(places.shelter.x, places.shelter.y)
  const posts = new Kit()
  for (const x of [-2, 2]) {
    for (const z of [-1.35, 1.35]) {
      posts.stick([shade.x + x, 0, shade.z + z], [shade.x + x, 2.15, shade.z + z], 0.09, 0x6b5036)
    }
  }
  for (const z of [-1.35, 1.35]) {
    posts.stick(
      [shade.x - 2.3, 2.15, shade.z + z],
      [shade.x + 2.3, 2.15, shade.z + z],
      0.07,
      0x5a432d
    )
  }
  add(posts.geometry(), matte)
  const straw = new Kit()
  for (let i = 0; i < 23; i++) {
    const x = shade.x - 2.45 + i * 0.223
    const hex = [0xb89a58, 0xa88a4a, 0xc6a968][i % 3]
    const lift = rnd(i, 3) * 0.06
    straw.box(0.25, 0.09, 1.9, x, 2.42 + lift, shade.z - 0.86, hex, { rx: -0.22 })
    straw.box(0.25, 0.09, 1.9, x, 2.42 + lift, shade.z + 0.86, hex, { rx: 0.22 })
  }
  add(straw.geometry(), leafy)

  // Los palitos secos y el fogon, que recien se arma al final.
  const sticks = toWorld(places.sticks.x, places.sticks.y)
  const pile = new Kit()
  for (let i = 0; i < 9; i++) {
    const a = rnd(i, 71) * 3.1
    const y = 0.06 + (i % 3) * 0.07
    pile.stick(
      [-Math.cos(a) * 0.55, y, -Math.sin(a) * 0.5],
      [Math.cos(a) * 0.55, y + 0.05, Math.sin(a) * 0.5],
      0.035,
      i % 2 ? 0x8a6a48 : 0xa58258,
      { tip: 0.02 }
    )
  }
  const kindling = add(pile.geometry(), matte, sticks.x, 0, sticks.z)
  const hearth = toWorld(places.hearth.x, places.hearth.y)
  const pit = new THREE.Group()
  pit.position.copy(hearth)
  group.add(pit)
  const stones = []
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2
    stones.push(
      C.moved(
        C.boulder(80 + i, 0.2, 0.15, 0.19, 0x8a7a68, { detail: 1 }),
        Math.cos(a) * 0.85,
        0.07,
        Math.sin(a) * 0.85
      )
    )
  }
  add(C.join(stones), C.surface('stone'), 0, 0, 0, pit)
  const lower = new Kit()
  lower.stick([-0.42, 0.06, 0.05], [0.42, 0.06, -0.05], 0.05, 0x9a7650)
  const board = add(lower.geometry(), matte, 0, 0, 0, pit)
  const upper = new Kit()
  upper.stick([0, 0.08, 0], [0, 0.95, 0], 0.028, 0xb08a5c)
  const drill = add(upper.geometry(), matte, 0, 0, 0, pit)
  const fluff = new Kit()
  for (let i = 0; i < 7; i++) {
    fluff.ball(0.09, Math.cos(i) * 0.14, 0.07, Math.sin(i) * 0.14, 0xcdb98a, { detail: 0 })
  }
  const nest = add(fluff.geometry(), matte, 0.1, 0, 0.12, pit)
  const fire = new Kit()
  flame(fire, 0, 0.08, 0, 1.15)
  flame(fire, -0.24, 0.06, 0.1, 0.75)
  flame(fire, 0.22, 0.06, -0.08, 0.8)
  const flames = new THREE.Mesh(fire.geometry(), flameMaterial(clock))
  flames.renderOrder = 3
  pit.add(flames)
  const smoke = rising(hearth.x, hearth.z, clock, dot, {
    count: few ? 16 : 30,
    spread: 0.25,
    top: 7,
    speed: 0.7,
    size: 1.6,
    color: 0xa7a49c,
    opacity: 0,
    additive: false,
    drift: 0.7
  })
  group.add(smoke)
  const lamp = C.fireLight(group, few, hearth.x, 1.3, hearth.z, 17)

  // La huerta recien sembrada, al lado del fuego.
  const garden = new THREE.Group()
  garden.position.set(hearth.x - 3.1, 0, hearth.z + 2)
  const beds = new Kit()
  for (let row = 0; row < 3; row++) {
    beds.box(2.7, 0.1, 0.42, 0, 0.04, row * 0.72, 0x6d452c)
    for (let i = 0; i < 6; i++) {
      const x = -1.1 + i * 0.44
      for (const side of [-1, 1]) {
        beds.stick(
          [x, 0.08, row * 0.72],
          [x + side * 0.13, 0.3 + rnd(i, row) * 0.12, row * 0.72],
          0.028,
          0x7fae3e,
          { tip: 0.004, segments: 3 }
        )
      }
    }
  }
  add(beds.geometry(), matte, 0, 0, 0, garden)
  group.add(garden)

  // --- Los que se mueven ------------------------------------------------------------

  const cat = jaguar()
  const brow = ironBrow()
  const spear = spearLeg()
  const terror = raptor(DEVOURER, 2.7)
  const bird = raptor(CARANCHO, 0.85)
  for (const one of [cat, brow, spear, terror, bird]) {
    one.root.visible = false
    group.add(one.root)
  }
  const KIDS = [
    { cloth: 0xc4703a, under: 0x5a4632 },
    { cloth: 0xd8c69a, under: 0x7a4a34, skirt: true, long: true },
    { cloth: 0x7f9a5a, under: 0x4a3b2c }
  ]
  const kids = KIDS.map((look) => C.person(group, { ...look, size: 0.62 }))
  const loose = kids.map(() => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.68, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: C.GOLD,
        transparent: true,
        opacity: 0.8,
        depthWrite: false
      })
    )
    ring.position.y = 0.06
    ring.renderOrder = 2
    group.add(ring)
    return ring
  })
  // La sombra del ave en el suelo: es lo que avisa por donde anda.
  const under = new THREE.Mesh(
    new THREE.CircleGeometry(1.9, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x140c08,
      transparent: true,
      opacity: 0.3,
      depthWrite: false
    })
  )
  under.position.y = 0.05
  under.visible = false
  group.add(under)

  const ring = C.warning(group, toWorld)
  const mark = C.guide(group, toWorld)
  const dust = C.burst(group, dot, few ? 18 : 34, 0xb08a66, 1.6)
  const feathers = C.burst(group, dot, few ? 12 : 22, 0x3a2b20, 0.5)
  const sparks = C.burst(group, dot, few ? 14 : 30, 0xffb04a, 0.4, true)

  // Lo que carga el heroe, sobre su cabeza.
  const load = new THREE.Group()
  const bundle = add(pile.geometry(), matte, 0, 0, 0, load)
  bundle.scale.setScalar(0.62)
  const wad = add(fluff.geometry(), matte, 0, 0, 0, load)
  wad.scale.setScalar(1.7)
  group.add(load)

  // --- El movimiento --------------------------------------------------------------------

  let view = null
  let last = null
  const hero = new THREE.Vector3()
  const goal = new THREE.Vector3()
  const from = new THREE.Vector3()
  const CREATURES = { jaguar: cat, hierro: brow, lanza: spear, ave: terror }
  // Por ser: donde esta dibujado, su paso, el salto en curso y hace cuanto cayo.
  const bodies = Object.fromEntries(
    Object.keys(CREATURES).map((stage) => [
      stage,
      { at: null, yaw: 0, stride: 0, go: 0, dash: Infinity, from: null, fallen: null, high: 4.5 }
    ])
  )
  const wing = { at: null, yaw: 0, idle: 0, high: 2.6, up: 0 }
  let dusk = null
  let grown = 0

  /** A quien conviene tener de frente: los que se paran, la pelea en el aire, el final. */
  function lookAt(next, near) {
    const { stage } = next
    const { at } = bodies[stage] || {}
    if ((stage === 'hierro' || stage === 'lanza') && at && near < 12) {
      const close = clamp(1 - near / 11)
      return { x: at.x, z: at.z, lift: 0.9 + 0.8 * close, back: 3 * clamp(0.3 + close) }
    }
    if (stage === 'ave' && next.bird.mode === 'pelea') {
      const p = toWorld(places.ave.x, places.ave.y - 3)
      return { x: p.x, z: p.z, lift: 3.1, back: 4.5 }
    }
    // Solo cerca del fuego: el que ya se va camina mirando su camino.
    const beside = Math.hypot(hero.x - hearth.x, hero.z - hearth.z) < 5
    if (stage === 'fin' && beside && wing.up > 0 && wing.up < 6) {
      return { x: hearth.x, z: hearth.z - 3, lift: Math.min(2.4, 0.6 + wing.up * 0.6), back: 3 }
    }
    return null
  }

  function play(next, time) {
    const cues = []
    const before = view
    view = next
    const steps = { jaguar: 0, hierro: 0, lanza: 0, ave: 0.3, fuego: 0.75, fin: 1 }
    if (dusk === null) dusk = steps[next.stage]
    if (!before) {
      grown = next.stage === 'fin' ? 1 : 0
      return { cues, focus: null, air: ['monte', 'monte-tarde', dusk] }
    }
    const now = bodies[next.stage]
    const at = now && now.at
    const near = at ? Math.hypot(hero.x - at.x, hero.z - at.z) : Infinity
    const same = before.stage === next.stage
    const [ringWas] = before.rings
    if (next.rings.length && !ringWas) cues.push({ sound: 'telegraph' })
    if (ringWas && !next.rings.length) {
      // El golpe cayo: el ser salta hasta ahi.
      const p = toWorld(ringWas.x, ringWas.y)
      const body = bodies[before.stage]
      if (body && body.at) {
        body.dash = 0
        body.from = body.at.clone()
      }
      const far = Math.hypot(hero.x - p.x, hero.z - p.z)
      dust.fire(p.x, 0.3, p.z, { spread: 6, up: 2.2, last: 0.9 })
      cues.push({ sound: 'block', share: 1, shake: clamp(1.2 - far / 20) })
    }
    if (same && next.creature && before.creature && next.creature.pose !== before.creature.pose) {
      if (next.creature.pose === 'aturdido') cues.push({ sound: 'hit', share: 0.4 })
      if (next.creature.pose === 'clavado') cues.push({ sound: 'hit', share: 0.8 })
    }
    const scored = same && next.count && before.count && next.count.done > before.count.done
    if (scored && next.stage !== 'fuego' && at) {
      feathers.fire(at.x, 2, at.z, { spread: 4, up: 3, last: 1.1, fall: 2.5 })
      cues.push({ sound: 'hit', share: 0.8, shake: 0.3 }, { sound: 'growl', share: 0.8 })
    }
    if (!same) {
      const gone = bodies[before.stage]
      if (gone && gone.at) {
        gone.fallen = 0
        dust.fire(gone.at.x, 0.6, gone.at.z, { spread: 8, up: 3, last: 1.3 })
        cues.push({ sound: 'kill', shake: 0.7 })
      }
      if (next.stage !== 'fuego' && next.stage !== 'fin') cues.push({ sound: 'growl', share: 1 })
      if (next.stage === 'fin') {
        sparks.fire(hearth.x, 0.6, hearth.z, { spread: 4, up: 5, last: 1.4, fall: 4 })
        cues.push({ sound: 'levelup' })
      }
    }
    if (next.carrying && next.carrying !== before.carrying) cues.push({ sound: 'coin' })
    if (next.placed.length > before.placed.length) cues.push({ sound: 'hit', share: 0.3 })
    if (next.spinning && !before.spinning) cues.push({ sound: 'whiff' })
    return { cues, focus: lookAt(next, near), air: ['monte', 'monte-tarde', dusk] }
  }

  /** Lleva a un ser a su lugar: el paso, el salto del golpe y para donde mira. */
  function carry(body, target, dt, { rate = 5, arc = 0, quick = 0.36 }) {
    if (!body.at || body.at.distanceTo(target) > 14) body.at = target.clone()
    from.copy(body.at)
    let lift = 0
    if (body.dash < quick && body.from) {
      body.dash += dt
      const k = clamp(body.dash / quick)
      body.at.lerpVectors(body.from, target, k)
      lift = Math.sin(k * Math.PI) * arc
    } else body.at.lerp(target, ease(dt, rate))
    const far = from.distanceTo(body.at)
    const speed = far / Math.max(dt, 1e-3)
    body.go += (clamp(speed / 1.6) - body.go) * ease(dt, 8)
    body.stride += far * 2.6
    const to =
      body.dash < quick
        ? Math.atan2(target.x - body.from.x, target.z - body.from.z)
        : Math.atan2(hero.x - body.at.x, hero.z - body.at.z)
    body.yaw = turnTo(body.yaw, to, ease(dt, body.dash < quick ? 20 : 5))
    return lift
  }

  function moveJaguar(body, dt, time, creature) {
    goal.copy(toWorld(creature.x, creature.y))
    const lift = carry(body, goal, dt, { rate: 7, arc: 1.5 })
    const leaping = body.dash < 0.36
    const { pose } = creature
    // Rondando va de costado al heroe: mira por donde camina.
    if (pose === 'acecha' && body.go > 0.2 && !leaping) {
      const ahead = Math.atan2(goal.x - from.x, goal.z - from.z)
      if (goal.distanceTo(from) > 0.1) body.yaw = turnTo(body.yaw, ahead, ease(dt, 6))
    }
    cat.root.position.set(body.at.x, lift, body.at.z)
    cat.root.rotation.y = body.yaw
    let want = { low: 0.35 }
    if (pose === 'agazapado') want = { low: 1, head: -0.1, jaw: 0.5, y: Math.sin(time * 30) * 0.02 }
    if (leaping) want = { reach: 0.95, lean: -0.25, jaw: 1 }
    else if (pose === 'aturdido') {
      want = { low: 0.8, roll: 0.55 + Math.sin(time * 7) * 0.1, head: 0.4, jaw: 0.35 }
    }
    cat.pose(want, dt, time, { stride: body.stride, go: body.go, rate: leaping ? 26 : 9 })
  }

  function moveBrow(body, dt, time, creature) {
    goal.copy(toWorld(creature.x, creature.y))
    carry(body, goal, dt, { quick: 0.3 })
    brow.root.position.copy(body.at)
    brow.root.rotation.y = body.yaw
    const rushing = body.dash < 0.42
    const want = walk(body.stride, body.go)
    const charge = view.rings.length ? view.rings[0].charge : 0
    if (creature.pose === 'carga') {
      const paw = Math.sin(time * 9)
      Object.assign(want, {
        lean: 0.7 + charge * 0.2,
        head: 0.35,
        y: -0.3,
        hipL: -0.35,
        kneeL: 0.7,
        hipR: 0.35 + Math.max(0, paw) * 0.4,
        kneeR: 0.4,
        armL: 0.7,
        armR: 0.7,
        outL: 0.4,
        outR: 0.4
      })
    } else if (rushing) {
      Object.assign(want, {
        lean: 0.95,
        head: 0.3,
        y: -0.35,
        armL: 1.1,
        armR: 1.1,
        hipL: -0.7,
        hipR: 0.7
      })
    } else want.armL += Math.sin(time * 1.4) * 0.05
    brow.heat.value = creature.pose === 'carga' ? 0.15 + charge * 0.75 : 0
    brow.pose(want, dt, rushing ? 24 : 8)
  }

  function moveSpear(body, dt, time, creature) {
    goal.copy(toWorld(creature.x, creature.y))
    const stuck = creature.pose === 'clavado'
    const tree =
      stuck &&
      trunks.reduce((best, one) =>
        one.at.distanceTo(goal) < best.at.distanceTo(goal) ? one : best
      )
    if (tree) {
      // Clavado, se para al lado del tronco y no adentro.
      const away = Math.atan2(hero.x - tree.at.x, hero.z - tree.at.z)
      goal.set(tree.at.x + Math.sin(away) * 2.1, 0, tree.at.z + Math.cos(away) * 1.9)
      tree.shake = 1
    }
    carry(body, goal, dt, { quick: 0.3, rate: stuck ? 14 : 5 })
    if (tree) {
      const to = Math.atan2(tree.at.x - body.at.x, tree.at.z - body.at.z)
      body.yaw = turnTo(body.yaw, to, ease(dt, 20))
    }
    spear.root.position.copy(body.at)
    spear.root.rotation.y = body.yaw
    const want = walk(body.stride, body.go)
    // Renguea: la lanza no dobla.
    want.kneeR = 0
    want.roll += 0.07
    const charge = view.rings.length ? view.rings[0].charge : 0
    if (creature.pose === 'alza') {
      Object.assign(want, {
        hipR: -1.25 - charge * 0.55,
        kneeR: 1.1 - charge * 0.9,
        lean: -0.2 - charge * 0.12,
        hipL: 0.05,
        kneeL: 0.12,
        armL: -0.5,
        armR: 0.6,
        outL: 0.9,
        outR: 0.9,
        roll: 0.1
      })
    } else if (stuck) {
      const pull = Math.sin(time * 13)
      Object.assign(want, {
        hipR: -0.95,
        kneeR: 0.05,
        lean: -0.42 + pull * 0.09,
        hipL: 0.25,
        kneeL: 0.35,
        armL: -1.15 + pull * 0.12,
        armR: -1.2 - pull * 0.1,
        outL: 0.25,
        outR: 0.25,
        y: -0.15,
        head: 0.4
      })
    } else if (body.dash < 0.4) Object.assign(want, { hipR: -0.35, lean: 0.4, y: -0.25 })
    spear.pose(want, dt, body.dash < 0.4 || stuck ? 20 : 8)
  }

  function moveTerror(body, dt, creature) {
    goal.copy(toWorld(creature.x, creature.y))
    const charge = view.rings.length ? view.rings[0].charge : 0
    if (!body.at) body.at = goal.clone()
    from.copy(body.at)
    const struck = body.dash < 0.3
    if (struck) body.dash += dt
    body.at.lerp(goal, ease(dt, creature.pose === 'baja' ? 4 : 6))
    const high = struck ? 1.2 : creature.pose === 'baja' ? 4.6 - charge * 2.6 : 4.6
    body.high += (high - body.high) * ease(dt, struck ? 16 : 3)
    const far = Math.hypot(body.at.x - from.x, body.at.z - from.z)
    if (far > 0.004) {
      const to = Math.atan2(body.at.x - from.x, body.at.z - from.z)
      body.yaw = turnTo(body.yaw, to, ease(dt, 6))
    }
    terror.root.position.set(body.at.x, body.high, body.at.z)
    terror.root.rotation.set(0, body.yaw, creature.pose === 'vuela' ? -0.28 : 0, 'YXZ')
    const dive = creature.pose === 'baja' ? 0.35 + charge * 0.5 : 0
    terror.pose(dt, {
      flap: creature.pose === 'vuela' ? 0.55 : 1,
      dive,
      rate: creature.pose === 'pelea' ? 13 : 6
    })
    under.position.set(body.at.x, 0.05, body.at.z)
    under.scale.setScalar(1.25 - body.high * 0.06)
    under.material.opacity = 0.5 - body.high * 0.03
  }

  /** El que perdio cae, se hunde un poco y se va con el polvo. */
  function fall(stage, body, dt) {
    const { root } = CREATURES[stage]
    body.fallen += dt
    const k = clamp(body.fallen / 0.75)
    root.visible = body.fallen < 2.4
    root.rotation.x = stage === 'ave' ? k * 0.9 : -k * k * 1.45
    if (stage === 'jaguar') {
      root.rotation.x = 0
      root.rotation.z = k * 1.35
    }
    const sink = smooth(1.2, 2.4, body.fallen)
    const high = stage === 'ave' ? body.high * (1 - k * k) : 0
    root.position.y = high + (stage === 'jaguar' ? k * 0.25 : 0) - sink * 1.6
  }

  function moveBird(dt, time) {
    const now = view.bird
    const cell = toWorld(now.x, now.y)
    if (!wing.at) wing.at = cell.clone()
    const { mode } = now
    from.copy(wing.at)
    let [high, rate, perch] = [2.7, 4, false]
    if (mode === 'sigue') {
      goal.set(hero.x - 1.7, 0, hero.z - 1.1)
      wing.idle = goal.distanceTo(wing.at) < 0.35 ? wing.idle + dt : 0
      // Si el heroe se queda quieto, baja y espera al lado.
      perch = wing.idle > 1.4 && !view.rings.length
      high = perch ? 0 : 2.7
    } else if (mode === 'pica') {
      goal.copy(cell)
      ;[high, rate] = [1.7, 11]
    } else if (mode === 'pelea') {
      goal.copy(cell)
      ;[high, rate] = [4.9, 8]
    } else if (mode === 'posa') {
      goal.copy(cell)
      high = 0
      perch = wing.high < 0.35
    } else {
      // Sube en circulos, cada vez mas chico, hasta que no se lo ve mas.
      wing.up += dt
      const t = wing.up
      const wide = 1.5 + Math.min(7, t * 0.9)
      goal.set(hearth.x + Math.cos(t * 0.9) * wide, 0, hearth.z - 3 + Math.sin(t * 0.9) * wide)
      ;[high, rate] = [1 + t * 1.5 + t * t * 0.55, 3]
    }
    if (mode !== 'cielo') wing.up = 0
    wing.at.lerp(goal, ease(dt, rate))
    wing.high += (high - wing.high) * ease(dt, mode === 'pica' ? 10 : 3)
    const far = Math.hypot(wing.at.x - from.x, wing.at.z - from.z)
    const ahead = far > 0.012
    const to = ahead
      ? Math.atan2(wing.at.x - from.x, wing.at.z - from.z)
      : Math.atan2(hero.x - wing.at.x, hero.z - wing.at.z)
    wing.yaw = turnTo(wing.yaw, to, ease(dt, 5))
    bird.root.visible = wing.high < 75
    const bob = perch ? 0 : Math.sin(time * 2.2) * 0.12
    bird.root.position.set(wing.at.x, wing.high + bob, wing.at.z)
    bird.root.rotation.set(0, wing.yaw, 0)
    bird.pose(dt, {
      perch,
      flap: mode === 'cielo' ? 0.6 : 1,
      dive: mode === 'pica' ? 0.6 : 0,
      rate: mode === 'pica' || mode === 'pelea' ? 17 : 10
    })
  }

  function moveKids(dt, time) {
    kids.forEach((kid, i) => {
      const now = view.children[i]
      const alone = !!now && now.state === 'solo'
      loose[i].visible = alone && !view.carrying
      if (!now) {
        kid.root.visible = false
        return
      }
      if (now.state === 'mano') goal.set(hero.x - 0.75, 0, hero.z + 0.35)
      else goal.copy(toWorld(now.x, now.y))
      const safe = now.state === 'salvo'
      const joy = safe && view.stage !== 'ave' ? Math.abs(Math.sin(time * 5 + i)) * 0.16 : 0
      kid.step(dt, goal, { face: hero, crouch: alone ? 0.85 : 0, hop: joy, rate: 8 })
      if (alone) {
        loose[i].position.set(goal.x, 0.06, goal.z)
        loose[i].scale.setScalar(1 + 0.1 * Math.sin(time * 4 + i))
      }
    })
  }

  function moveHearth(dt, time) {
    const { stage, placed, spinning, carrying } = view
    const last5 = stage === 'fuego' || stage === 'fin'
    pit.visible = last5
    kindling.visible = stage !== 'fin' && !placed.includes('palos') && carrying !== 'palos'
    const lit = stage === 'fin'
    board.visible = placed.includes('palos') && !lit
    drill.visible = board.visible
    nest.visible = placed.includes('yesca') && !lit
    drill.rotation.y = spinning ? time * 22 : 0
    flames.visible = lit
    smoke.material.opacity = lit ? 0.32 : spinning ? 0.45 : 0
    smoke.visible = smoke.material.opacity > 0
    if (lamp) lamp.intensity = lit ? 13 * C.flicker(time) : 0
    grown = clamp(grown + (lit ? dt * 0.5 : -dt * 4))
    garden.visible = grown > 0.01
    garden.scale.set(1, Math.max(0.01, smooth(0, 1, grown)), 1)
    load.visible = carrying === 'palos' || carrying === 'yesca'
    bundle.visible = carrying === 'palos'
    wad.visible = carrying === 'yesca'
    load.position.set(hero.x, 2.3 + Math.sin(time * 3) * 0.05, hero.z)
    load.rotation.y = time * 0.9
  }

  function update(time, info = {}) {
    if (base.update) base.update(time, info)
    clock.value = time
    if (info.hero) hero.copy(info.hero)
    const dt = last === null ? 0.016 : Math.min(0.1, Math.max(0, time - last))
    last = time
    dust.step(dt)
    feathers.step(dt)
    sparks.step(dt)
    if (!view) return
    const sky = { ave: 0.3, fuego: 0.75, fin: 1 }[view.stage] || 0
    dusk += clamp(sky - dusk, -dt * 0.12, dt * 0.12)
    for (const [stage, body] of Object.entries(bodies)) {
      const { root } = CREATURES[stage]
      if (stage === view.stage) {
        if (body.fallen !== null) Object.assign(body, { fallen: null, at: null })
        root.visible = true
        root.rotation.set(0, 0, 0)
        if (stage === 'jaguar') moveJaguar(body, dt, time, view.creature)
        if (stage === 'hierro') moveBrow(body, dt, time, view.creature)
        if (stage === 'lanza') moveSpear(body, dt, time, view.creature)
        if (stage === 'ave') moveTerror(body, dt, view.creature)
      } else if (body.fallen !== null) fall(stage, body, dt)
      else root.visible = false
    }
    under.visible = view.stage === 'ave'
    trunks.forEach((tree, i) => {
      const now = view.trunks[i]
      tree.scar.visible = !!now && now.used
      tree.shake = Math.max(0, tree.shake - dt * 1.5)
      tree.root.rotation.z = Math.sin(time * 31) * 0.012 * tree.shake
    })
    moveBird(dt, time)
    moveKids(dt, time)
    moveHearth(dt, time)
    ring(view.rings[0], time)
    mark(view.target, time)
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

export { CX }
