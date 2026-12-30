// El valle del capitulo del norte en 3D: el pueblo del llano de noche, la cuesta con
// viento y, del otro lado, los andenes y las casas de piedra (docs/norte.md). Lo
// sirve tripo-viewer.js (MODULES). Las reglas son las de lib/norte: aca solo se
// dibuja lo que cuenta vista.js.
//
// Las casas, las pircas y los recintos son dibujos del juego: no copian un sitio.
import * as THREE from 'three'
import * as C from './norte-comun.js'

const { CX, Kit, clamp, ease, rnd, smooth, turnTo } = C
const PAD = { west: 34, east: 40, north: 22, south: 30 }

const TILES = {
  '`': { id: 'grass', name: 'pasto', solid: false },
  ',': { id: 'grass', name: 'pasto', solid: false },
  '"': { id: 'grass', name: 'pasto alto', solid: false },
  '.': { id: 'road', name: 'tierra', solid: false },
  ':': { id: 'sand', name: 'cerro', solid: false },
  '~': { id: 'water', name: 'rio', solid: true },
  T: { id: 'tree', name: 'arbol', solid: true },
  Q: { id: 'rock', name: 'cerro', solid: true },
  H: { id: 'wall', name: 'casa', solid: true },
  p: { id: 'rock', name: 'pirca', solid: true },
  c: { id: 'tree', name: 'canas', solid: false },
  n: { id: 'road', name: 'anden', solid: false },
  a: { id: 'water', name: 'acequia', solid: false },
  '<': { id: 'road', name: 'salida', solid: false }
}

// Tierra colorada, pasto ralo y amarillo, y cerros de vetas atras.
const LOOK = {
  species: [0, 1],
  leaves: [[0x6a7a3a], [0x7a8440, 0x66763a, 0x8a8a4a], [0x7a8440]],
  blooms: [0xf2d56a, 0xe8a05a, 0xf4ecd8],
  thin: true,
  soil: { scree: { grain: 0.09, family: 8, pattern: -0.55 } },
  ground: {
    '`': 0x93804a,
    ',': 0x9a8650,
    '"': 0xa38f56,
    '.': 0xa87c54,
    ':': 0xa2704e,
    n: 0x7d5436,
    a: 0x8a6646,
    '<': 0xa87c54,
    scree: 0x9c6a4c
  },
  mood: { tint: [1, 1, 1], patch: [1.25, 1.16, 1] },
  liquid: {
    shallow: [0.3, 0.38, 0.36],
    abyss: [0.12, 0.2, 0.24],
    edge: [0.45, 0.4, 0.32],
    foam: 0.8,
    speed: 1.2,
    sky: 0x9fb4c8
  },
  land: {
    seed: 57,
    hills: 9,
    peaks: 58,
    far: [22, 90],
    span: 46,
    snow: 44,
    meadow: [0x96804c, 0xa5744e, 0xb08a5a],
    forest: 0x8a6a48,
    rock: 0xa0583e,
    top: 0xc09a78,
    snowColor: 0xf2ece4,
    pines: [0x6a7a3a],
    oaks: [0x7a8440, 0x66763a],
    trunk: 0x6a5238,
    trees: 0.05,
    oak: 1,
    rocks: 0.12
  },
  grass: {
    soils: { '`': 0.42, ',': 0.62, '"': 0.8 },
    tall: { '`': 0.42, ',': 0.58, '"': 0.78 },
    tip: 0xdcc684,
    blooms: [0xf2d56a, 0xe8a05a, 0xf4ecd8, 0xf2d56a],
    bloom: [0.02, 0]
  }
}

/** El ancho del cerro a los costados: donde el mapa dice piedra, sube la ladera. */
const inside = (map, x, y) => x > 0 && y > 0 && x < map.width - 1 && y < map.height - 1

function isHill(map, x, y) {
  const { village, pass } = map.places
  if (inside(map, x, y)) {
    if (map.rows[y][x] === '^') return true
    // Lo suelto entre las piedras tambien es ladera, si no se puede llegar.
    return x < village && x > pass && !map.open.has(x + ',' + y)
  }
  if (x > pass - 4 && x < village - 2) return true
  return x <= pass && y < 4
}

function cellOf(map, noise) {
  return (x, y) => {
    const n = noise(x, y)
    if (x < 6 + Math.round(Math.sin(y / 4)) && y >= 4) return x < -9 ? (n > 0.6 ? ',' : '`') : '~'
    if (isHill(map, x, y)) return ':'
    if (!inside(map, x, y)) {
      if (x > map.places.village) return n < 0.3 ? 'T' : n > 0.6 ? ',' : '`'
      return n > 0.7 ? '"' : n > 0.4 ? ',' : '`'
    }
    const ch = map.rows[y][x]
    if (ch === ':' || ch === '<' || ch === '=') return '.'
    if (map.rows[y + 1][x] === ':' && x < map.places.village) return '.'
    if ('Hpc'.includes(ch)) return '.'
    if (ch === 'K') return '`'
    if ('na~T'.includes(ch)) return ch === 'a' ? '.' : ch
    return ch === ',' || ch === '"' ? ch : '`'
  }
}

/** Las celdas a las que se llega caminando desde la entrada. */
function openCells(map) {
  const { arrival } = map.places
  const seen = new Set([arrival.x + ',' + arrival.y])
  const queue = [arrival]
  while (queue.length) {
    const { x, y } = queue.pop()
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const next = { x: x + dx, y: y + dy }
      const id = next.x + ',' + next.y
      const row = map.rows[next.y]
      if (!row || seen.has(id) || map.solid.has(row[next.x] || '#')) continue
      seen.add(id)
      queue.push(next)
    }
  }
  return seen
}

/** El mapa como lo pide la pagina (tripo-heroe.html northData). */
export function placeData({ maps, channel, noise }, { few = false } = {}) {
  const map = { ...maps.valle, open: openCells(maps.valle) }
  const draw = cellOf(map, noise)
  return {
    id: 'norte-valle',
    kind: 'map',
    name: map.name,
    width: map.width,
    height: map.height,
    rows: map.rows.map((row, y) =>
      row
        .split('')
        .map((ch, x) => ('Hpcna<'.includes(ch) ? ch : isHill(map, x, y) ? 'Q' : draw(x, y)))
        .join('')
    ),
    tiles: TILES,
    npcs: [],
    air: 'valle-noche',
    far: 300,
    build: (data, extras) => buildValle(map, channel, noise, extras, few)
  }
}

// --- El cerro -------------------------------------------------------------------------

/**
 * La ladera a los dos lados de la cuesta: sube con la distancia a lo que se camina,
 * con vetas de colores por altura. Una sola malla.
 */
function hillGeometry(map, noise, toWorld) {
  const [x0, x1] = [-PAD.west, map.width + 6]
  const [y0, y1] = [-PAD.north, map.height + PAD.south]
  const [w, h] = [x1 - x0, y1 - y0]
  const far = new Float32Array(w * h).fill(99)
  const hill = (x, y) => isHill(map, x, y)
  for (let i = 0; i < w * h; i++) {
    if (!hill((i % w) + x0, Math.floor(i / w) + y0)) far[i] = 0
  }
  // La distancia en metros a lo mas cerca que se pisa, en dos pasadas.
  const pass = (x, y, steps) => {
    const i = y * w + x
    for (const [dx, dy, d] of steps) {
      const [nx, ny] = [x + dx, y + dy]
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      far[i] = Math.min(far[i], far[ny * w + nx] + d)
    }
  }
  const [side, down, cross] = [CX, 1, Math.hypot(CX, 1)]
  const before = [
    [-1, 0, side],
    [0, -1, down],
    [-1, -1, cross],
    [1, -1, cross]
  ]
  const after = before.map(([dx, dy, d]) => [-dx, -dy, d])
  for (let i = 0; i < w * h; i++) pass(i % w, Math.floor(i / w), before)
  for (let i = w * h - 1; i >= 0; i--) pass(i % w, Math.floor(i / w), after)
  // Una punta suelta en medio del camino no es ladera: queda una piedra grande.
  const seen = new Uint8Array(w * h)
  const loose = []
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || !far[i]) continue
    const patch = [i]
    seen[i] = 1
    for (const at of patch) {
      for (const j of [at - 1, at + 1, at - w, at + w]) {
        if (j < 0 || j >= w * h || seen[j] || !far[j]) continue
        seen[j] = 1
        patch.push(j)
      }
    }
    const small = Math.max(...patch.slice(0, 400).map((at) => far[at])) < 1.6 && patch.length < 40
    for (const at of patch) {
      // Tambien hay piedras al pie de la ladera, donde se junta con el pasto.
      const foot = far[at] <= 1 && rnd(at, 3) > 0.62
      if (small || foot) loose.push({ x: (at % w) + x0, y: Math.floor(at / w) + y0, small })
      if (small) far[at] = 0
    }
  }
  const wave = (x, y, k) => {
    const [ix, iy] = [Math.floor(x / k), Math.floor(y / k)]
    const [fx, fy] = [smooth(0, 1, x / k - ix), smooth(0, 1, y / k - iy)]
    const n = (a, b) => noise(a + 900, b + 400)
    const top = n(ix, iy) + (n(ix + 1, iy) - n(ix, iy)) * fx
    const low = n(ix, iy + 1) + (n(ix + 1, iy + 1) - n(ix, iy + 1)) * fx
    return top + (low - top) * fy
  }
  const heights = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = far[y * w + x]
      if (!d) continue
      // Del lado sur sube menos: desde ahi mira la camara.
      const south = y + y0 > 21 ? 0.62 : 1
      const rough = 0.55 + wave(x, y * 2, 9) * 0.7 + wave(x, y * 2, 3.4) * 0.28
      heights[y * w + x] = Math.min(15, Math.pow(d, 1.12) * 1.05) * rough * south
    }
  }
  const layers = [0x9c5a3e, 0xb4704a, 0xc48a5e, 0xa04c3a, 0xcaa078, 0x8c6a5a, 0xb86a48].map(
    (hex) => new THREE.Color(hex)
  )
  const position = []
  const color = []
  const p = new THREE.Vector3()
  const corner = (x, y) => {
    const [cx, cy] = [clamp(x, 0, w - 1), clamp(y, 0, h - 1)]
    const high = heights[cy * w + cx]
    p.copy(toWorld(cx + x0, cy + y0))
    const shake = high > 0.4 ? 0.34 : 0
    p.x += (rnd(cx, cy + 77) - 0.5) * shake
    p.z += (rnd(cx + 77, cy) - 0.5) * shake * 1.6
    p.y = high ? high : -0.3
    return [p.x, p.y, p.z]
  }
  const paint = (a, b, c) => {
    const y = (a[1] + b[1] + c[1]) / 3
    const band = (y + wave(a[0] * 2 + 50, a[2] * 2 + 50, 7) * 1.8) / 1.35
    const tone = layers[Math.floor(Math.abs(band)) % layers.length]
    const k = 0.88 + rnd(Math.round(a[0] * 7), Math.round(b[2] * 9)) * 0.22
    for (const q of [a, b, c]) {
      position.push(...q)
      color.push(tone.r * k, tone.g * k, tone.b * k)
    }
  }
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const i = y * w + x
      if (!heights[i] && !heights[i + 1] && !heights[i + w] && !heights[i + w + 1]) continue
      const [a, b, c, d] = [corner(x, y), corner(x + 1, y), corner(x + 1, y + 1), corner(x, y + 1)]
      if ((x + y) % 2) {
        paint(a, d, b)
        paint(b, d, c)
      } else {
        paint(a, d, c)
        paint(a, c, b)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.computeVertexNormals()
  const heightAt = (x, y) => heights[(y - y0) * w + (x - x0)] || 0
  return { geometry: g, heightAt, loose }
}

// --- Las cosas del lugar -----------------------------------------------------------------

/** Un cardon: una columna acanalada, a veces con brazos. */
function cactusGeometry(arms) {
  const kit = new Kit()
  const green = [0x5f7a44, 0x546e3e]
  const column = (x, z, y0, y1, r) => {
    kit.cyl(r * 0.92, r, y1 - y0, 9, x, (y0 + y1) / 2, z, green[0])
    kit.ball(r * 0.92, x, y1, z, green[1], { detail: 1, sy: 0.8 })
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.17
      kit.box(
        0.035,
        y1 - y0,
        0.035,
        x + Math.cos(a) * r,
        (y0 + y1) / 2,
        z + Math.sin(a) * r,
        0xc8c08a,
        {
          ry: -a
        }
      )
    }
  }
  column(0, 0, 0, 3.1, 0.24)
  for (let i = 0; i < arms; i++) {
    const a = i * 2.3 + 0.4
    const [x, z] = [Math.cos(a) * 0.52, Math.sin(a) * 0.52]
    const y = 1.2 + i * 0.35
    kit.stick([0, y - 0.1, 0], [x, y + 0.12, z], 0.14, green[1], { segments: 7 })
    column(x, z, y, y + 1.15 - i * 0.2, 0.15)
  }
  kit.ball(0.09, 0.08, 3.32, 0.04, 0xf0e2c0, { detail: 0 })
  return kit.geometry()
}

/** Una mata de canas altas. */
function caneGeometry() {
  const kit = new Kit()
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4
    const [x, z] = [Math.cos(a) * 0.2, Math.sin(a) * 0.42]
    const tall = 1.75 + rnd(i, 5) * 0.75
    const tip = [x + Math.cos(a) * 0.14, tall, z + Math.sin(a) * 0.16]
    kit.stick([x, 0, z], tip, 0.028, i % 2 ? 0x9a9a4e : 0x84924a, { tip: 0.014, segments: 4 })
    for (let k = 0; k < 4; k++) {
      const y = tall * (0.4 + k * 0.17)
      const b = a + k * 2.1
      const leaf = [x + Math.cos(b) * 0.3, y + 0.16, z + Math.sin(b) * 0.3]
      kit.stick([x, y, z], leaf, 0.03, k % 2 ? 0x7f9046 : 0xa3a658, { tip: 0.004, segments: 3 })
    }
    kit.ball(0.05, tip[0], tall + 0.1, tip[2], 0xd8c79a, { detail: 0, sy: 2.6 })
  }
  return kit.geometry()
}

/** Una casa de adobe con techo de torta: la puerta, al sur. */
function houseGeometry(seed) {
  const walls = new Kit()
  const [w, d, h] = [4.4, 2.7, 2.35]
  const clay = [0xb98a60, 0xae7f58, 0xc4966a][seed % 3]
  // La pared del frente va en tres partes, para dejar el hueco de la puerta.
  walls.box(w, h, 0.28, 0, h / 2, -d / 2, clay)
  for (const side of [-1, 1]) {
    walls.box(0.28, h, d, side * (w / 2 - 0.14), h / 2, 0, clay)
    walls.box(w / 2 - 0.5, h, 0.28, side * (w / 4 + 0.25), h / 2, d / 2, clay)
  }
  walls.box(1.05, h - 1.8, 0.28, 0, 1.8 + (h - 1.8) / 2, d / 2, clay)
  walls.box(w + 0.35, 0.2, d + 0.4, 0, h + 0.08, 0, 0x8d6a48)
  walls.box(w + 0.1, 0.12, d + 0.15, 0, h + 0.22, 0, 0xa07c56)
  const trim = new Kit()
  for (let i = -3; i <= 3; i++) {
    trim.stick(
      [i * 0.62, h - 0.08, d / 2 - 0.2],
      [i * 0.62, h - 0.08, d / 2 + 0.42],
      0.06,
      0x5a4028
    )
  }
  trim.box(0.94, 1.74, 0.08, 0, 0.88, d / 2 + 0.02, 0x6b4a2c)
  for (const y of [0.45, 1.25]) trim.box(0.86, 0.08, 0.05, 0, y, d / 2 + 0.08, 0x4a3220)
  trim.box(1.14, 0.12, 0.14, 0, 1.82, d / 2 + 0.06, 0x4f3724)
  return { walls: walls.geometry(), trim: trim.geometry(), size: { w, d, h } }
}

/** Una llama cargada, en partes que se mueven. */
function llama(group) {
  const root = new THREE.Group()
  const wool = C.plain({ roughness: 1 })
  const cream = 0xe6d6b8
  const wear = (kit, parent, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(kit.geometry(), wool)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }
  const body = new Kit()
  body.ball(0.34, 0, 1.02, 0, cream, { detail: 2, sy: 0.92, sz: 1.75 })
  body.ball(0.12, 0, 1.18, -0.6, cream, { detail: 1 })
  wear(body, root)
  const bags = new Kit()
  for (const side of [-1, 1]) {
    bags.ball(0.25, side * 0.34, 1.06, -0.04, 0x9a7a52, { detail: 1, sy: 1.05, sz: 1.35 })
  }
  bags.box(0.62, 0.06, 0.62, 0, 1.34, -0.04, 0x8a6a48)
  const pack = wear(bags, root)
  const neck = new THREE.Group()
  neck.position.set(0, 1.12, 0.46)
  root.add(neck)
  const head = new Kit()
  head.stick([0, 0, 0], [0, 0.78, 0.16], 0.15, cream, { tip: 0.11, segments: 8 })
  head.ball(0.14, 0, 0.84, 0.22, cream, { detail: 2, sz: 1.2 })
  head.ball(0.08, 0, 0.8, 0.38, 0xcdb898, { detail: 1 })
  for (const x of [-0.07, 0.07]) {
    head.cone(0.035, 0.2, 5, x, 1.03, 0.17, cream, { rz: x * -1.5 })
    head.ball(0.02, x * 1.5, 0.88, 0.32, 0x1a120c, { detail: 0 })
  }
  wear(head, neck)
  const legs = []
  for (const z of [0.36, -0.36]) {
    for (const x of [-0.17, 0.17]) {
      const leg = new Kit()
      leg.cyl(0.09, 0.05, 0.8, 7, 0, -0.38, 0, cream)
      leg.box(0.09, 0.07, 0.13, 0, -0.8, 0.02, 0x4a3a2c)
      legs.push(wear(leg, root, x, 0.86, z))
    }
  }
  root.visible = false
  group.add(root)
  const state = { at: null, yaw: Math.PI / 2, stride: 0, go: 0 }
  const last = new THREE.Vector3()
  function step(dt, goal, time, loaded) {
    root.visible = true
    pack.visible = loaded
    if (!state.at || state.at.distanceTo(goal) > 10) state.at = goal.clone()
    last.copy(state.at)
    state.at.lerp(goal, ease(dt, 4))
    const far = last.distanceTo(state.at)
    state.stride += far * 4.6
    const going = far / Math.max(dt, 1e-3) > 0.3
    state.go += ((going ? 1 : 0) - state.go) * ease(dt, 8)
    if (going) {
      const to = Math.atan2(goal.x - last.x, goal.z - last.z)
      state.yaw = turnTo(state.yaw, to, ease(dt, 5))
    }
    root.position.set(state.at.x, Math.abs(Math.sin(state.stride)) * 0.04 * state.go, state.at.z)
    root.rotation.y = state.yaw
    legs.forEach((leg, i) => {
      const way = i % 3 === 0 ? 1 : -1
      leg.rotation.x = Math.sin(state.stride) * 0.5 * way * state.go
    })
    // Quieta, de a ratos baja la cabeza a pastar.
    const graze = (1 - state.go) * smooth(0.2, 0.7, Math.sin(time * 0.5))
    neck.rotation.x +=
      (graze * 1.75 + Math.sin(state.stride * 2) * 0.05 - neck.rotation.x) * ease(dt, 3)
  }
  return { root, step }
}

/** La acequia: una zanja con bordes de piedra y el agua, que avanza por su largo. */
function channelMeshes(channel, toWorld, clock) {
  const points = channel.map((cell) => toWorld(cell.x, cell.y))
  // Se suaviza: por celdas queda en escalones.
  for (let k = 0; k < 3; k++) {
    for (let i = 1; i < points.length - 1; i++) {
      points[i].lerp(
        points[i - 1]
          .clone()
          .add(points[i + 1])
          .multiplyScalar(0.5),
        0.5
      )
    }
  }
  const ribbon = (half, y) => {
    const position = []
    const along = []
    const index = []
    points.forEach((p, i) => {
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]]
      const [dx, dz] = [b.x - a.x, b.z - a.z]
      const long = Math.hypot(dx, dz) || 1
      for (const side of [-1, 1]) {
        position.push(p.x - (dz / long) * half * side, y, p.z + (dx / long) * half * side)
        along.push(i, side)
      }
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    g.setAttribute('along', new THREE.Float32BufferAttribute(along, 2))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
  }
  const mud = new THREE.MeshStandardMaterial({
    color: 0x5c4230,
    roughness: 1,
    side: THREE.DoubleSide
  })
  const front = { value: 0 }
  const water = new THREE.MeshStandardMaterial({
    color: 0x5fa3b4,
    roughness: 0.16,
    metalness: 0.1,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide
  })
  water.onBeforeCompile = (shader) => {
    shader.uniforms.front = front
    shader.uniforms.clock = clock
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 along;\nvarying vec2 vAlong;'
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlong = along;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vAlong;\nuniform float front;\nuniform float clock;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if ( vAlong.x > front + 0.4 * sin( vAlong.y * 4.0 ) ) discard;
        float run = sin( vAlong.x * 2.4 - clock * 7.0 + vAlong.y * 1.6 ) * sin( vAlong.x * 0.9 - clock * 4.0 );
        diffuseColor.rgb += 0.16 * smoothstep( 0.45, 1.0, run );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.94, 0.95 ),
          smoothstep( front - 1.3, front, vAlong.x ) * 0.7 );`
      )
  }
  water.customProgramCacheKey = () => 'runa-norte-acequia'
  return {
    points,
    bed: new THREE.Mesh(ribbon(0.46, 0.035), mud),
    water: new THREE.Mesh(ribbon(0.36, 0.06), water),
    front
  }
}

// --- El valle armado ------------------------------------------------------------------------

function buildValle(map, channel, noise, extras, few) {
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
  const stone = C.surface('stone')
  const adobe = C.see(C.surface('adobe'))

  const hills = hillGeometry(map, noise, toWorld)
  add(hills.geometry, C.see(C.surface('stone')))

  const fallen = hills.loose.map(({ x, y, small }) => {
    const p = toWorld(x, y)
    return {
      x: p.x + (rnd(x, y) - 0.5) * 0.4,
      y: 0.12,
      z: p.z + (rnd(y, x) - 0.5) * 0.5,
      ry: rnd(x + 5, y) * 6.3,
      s: (small ? 0.75 : 0.45) + rnd(x, y + 5) * 0.6
    }
  })
  C.scatter(
    group,
    C.boulder(9, 0.42, 0.34, 0.5, 0xa8644a, { detail: 1 }),
    C.surface('stone'),
    fallen
  )

  // Cardones donde el mapa los pone y algunos mas arriba, en la ladera.
  const tall = [[], [], []]
  const reeds = []
  const pebbles = []
  for (let y = -12; y < map.height + 12; y++) {
    for (let x = -4; x < map.width + 2; x++) {
      const p = toWorld(x, y)
      const n = noise(x + 71, y + 33)
      const real = inside(map, x, y)
      const ch = real ? map.rows[y][x] : ''
      const up = hills.heightAt(x, y)
      const wild = up > 0.8 && up < 6 && n > 0.962
      const beyond = !real && x < places.pass && x > 8 && n > 0.95
      if ((ch === 'K' && !isHill(map, x, y)) || wild || beyond) {
        tall[Math.floor(noise(y, x) * 3)].push({
          x: p.x,
          y: up ? up - 0.25 : 0,
          z: p.z,
          ry: noise(x, y + 5) * 6.3,
          s: 0.62 + noise(y + 3, x) * 0.5
        })
      }
      if (ch === 'c') {
        reeds.push({
          x: p.x + (n - 0.5) * 0.2,
          z: p.z + (noise(y, x + 9) - 0.5) * 0.4,
          ry: n * 6.3,
          s: 0.85 + noise(x + 2, y) * 0.3
        })
      }
      if (ch !== 'p') continue
      // La piedra seca: hiladas de lajas, un poco corridas.
      for (let k = 0; k < 9; k++) {
        const row = Math.floor(k / 3)
        pebbles.push({
          x: p.x + (rnd(x * 9 + k, y) - 0.5) * 0.3,
          y: 0.15 + row * 0.27,
          z: p.z + ((k % 3) - 1) * 0.3 + (rnd(x, y * 9 + k) - 0.5) * 0.12,
          ry: rnd(x + k, y + k) * 6.3,
          s: 0.85 + rnd(k, x + y) * 0.35
        })
      }
    }
  }
  tall.forEach((list, i) => C.scatter(group, cactusGeometry(i), C.see(C.plain()), list))
  C.scatter(group, caneGeometry(), C.see(C.plain()), reeds)
  C.scatter(group, C.boulder(5, 0.29, 0.17, 0.24, 0xa08468, { detail: 1 }), stone, pebbles)

  // Las tres casas del pueblo del llano. La puerta se abre cuando las golpean.
  const glows = places.houses.map((door, i) => {
    const { walls, trim, size } = houseGeometry(i)
    const p = toWorld(door.x, door.y - 2)
    const root = new THREE.Group()
    root.position.copy(p)
    group.add(root)
    add(walls, adobe, 0, 0, 0, root)
    add(trim, C.see(C.plain()), 0, 0, 0, root)
    const warm = new THREE.MeshBasicMaterial({ color: 0xffb45a, transparent: true })
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.42), warm)
    pane.position.set(-1.45, 1.35, size.d / 2 + 0.155)
    root.add(pane)
    const spill = new THREE.Mesh(
      new THREE.CircleGeometry(1.7, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: dot,
        color: 0xff9a3a,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    )
    spill.position.set(-0.6, 0.05, size.d / 2 + 1)
    root.add(spill)
    blocks.push({
      x0: p.x - size.w / 2,
      x1: p.x + size.w / 2,
      z0: p.z - size.d / 2,
      z1: p.z + size.d / 2,
      top: size.h + 0.4
    })
    return { warm, spill, on: 1 }
  })

  // La acequia y sus tapones.
  const ditch = channelMeshes(channel, toWorld, clock)
  ditch.bed.receiveShadow = true
  group.add(ditch.bed, ditch.water)
  const rims = []
  ditch.points.forEach((p, i) => {
    if (i % 2) return
    for (const side of [-1, 1]) {
      rims.push({
        x: p.x + side * (0.5 + rnd(i, side + 3) * 0.08),
        y: 0.05,
        z: p.z + (rnd(i, side + 7) - 0.5) * 0.5,
        ry: rnd(i, side) * 6.3,
        s: 0.42 + rnd(side + 5, i) * 0.25
      })
    }
  })
  C.scatter(group, C.boulder(6, 0.29, 0.2, 0.26, 0x94806a, { detail: 1 }), stone, rims)
  const legOf = channel.map((cell) => cell.leg)
  const plugs = places.blocks.map((at, i) => {
    const heap = []
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4
      const r = 0.12 + (k / 9) * 0.5
      heap.push(
        C.moved(
          C.boulder(200 + i * 10 + k, 0.27, 0.2, 0.25, [0x9a8268, 0x857060, 0xaa9276][k % 3], {
            detail: 1
          }),
          Math.cos(a) * r,
          0.42 - (k / 9) * 0.3,
          Math.sin(a) * r
        )
      )
    }
    const mesh = add(C.join(heap), stone)
    mesh.position.copy(toWorld(at.x, at.y))
    return { mesh, gone: 0 }
  })

  // Los andenes: tierra removida, borde de piedra y surcos.
  const soil = new Kit()
  const edges = []
  const plants = places.terraces.map((at) => {
    const p = toWorld(at.x, at.y)
    soil.box(4.5, 0.07, 2.9, p.x, 0.03, p.z, 0x7a4f34)
    for (let row = 0; row < 5; row++) {
      soil.box(4.3, 0.09, 0.22, p.x, 0.09, p.z - 1.15 + row * 0.58, row % 2 ? 0x8a5c3e : 0x82553a)
    }
    for (let i = 0; i < 30; i++) {
      const long = i < 20
      const k = long ? (Math.floor(i / 2) + 0.5) / 10 : (Math.floor((i - 20) / 2) + 0.5) / 5
      const side = i % 2 ? 1 : -1
      edges.push({
        x: p.x + (long ? (k - 0.5) * 4.7 : side * 2.36),
        y: 0.07,
        z: p.z + (long ? side * 1.55 : (k - 0.5) * 3.1),
        ry: rnd(i, at.x) * 6.3,
        s: 0.75 + rnd(at.y, i) * 0.3
      })
    }
    const spots = []
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i < 9; i++) {
        spots.push({
          x: p.x - 1.95 + i * 0.49 + (rnd(i, row) - 0.5) * 0.12,
          y: 0.1,
          z: p.z - 1.15 + row * 0.58,
          ry: rnd(row, i) * 6.3,
          s: 0.85 + rnd(i + at.x, row) * 0.3
        })
      }
    }
    // Las mazorcas van aparte: recien sembrado no hay.
    const [mesh, cobs] = [stalkGeometry(), cobGeometry()].map((one) => {
      const made = C.scatter(group, one, matte, spots)
      made.frustumCulled = false
      made.visible = false
      return made
    })
    return { mesh, cobs, size: 0 }
  })
  add(soil.geometry(), matte)
  C.scatter(group, C.boulder(7, 0.25, 0.17, 0.2, 0xa28a70, { detail: 1 }), stone, edges)

  // La carga, al lado de los andenes, y la bolsa que se lleva el heroe.
  const cargo = toWorld(places.load.x, places.load.y)
  const sacks = new Kit()
  for (const [x, z, s] of [
    [0.9, -0.7, 1],
    [1.45, -0.45, 0.85],
    [1.1, -0.15, 0.75]
  ]) {
    sacks.ball(0.33 * s, x, 0.27 * s, z, 0xc2a274, { detail: 2, sy: 0.95 })
    sacks.cyl(0.07 * s, 0.13 * s, 0.14, 7, x, 0.58 * s, z, 0x9a7a52)
  }
  const pile = add(sacks.geometry(), matte, cargo.x, 0, cargo.z)
  const bag = new Kit()
  bag.ball(0.26, 0, 0, 0, 0xd0b080, { detail: 2 })
  bag.cyl(0.06, 0.1, 0.14, 7, 0, 0.27, 0, 0x9a7a52)
  for (let i = 0; i < 3; i++) {
    bag.stick([i * 0.07 - 0.07, 0.25, 0], [i * 0.13 - 0.13, 0.5, 0.03], 0.05, 0xf0c040, {
      tip: 0.03
    })
  }
  const held = add(bag.geometry(), matte)

  // --- La gente --------------------------------------------------------------------------

  // Los seis de la caravana: ropa lisa y un atado en la espalda.
  const LOOKS = [
    { cloth: 0x9a4a3a, under: 0x4a3428, skirt: true, long: true, pack: 0xc2a274 },
    { cloth: 0xb89a6a, under: 0x5a4636, pack: 0x7a5a44, size: 1.04 },
    { cloth: 0x5a6a7a, under: 0x3c3440, skirt: true, long: true, pack: 0xa8845a, size: 0.94 },
    { cloth: 0xc4803a, under: 0x5e4a3a, skirt: true, long: true, size: 0.72 },
    { cloth: 0x6f7a4a, under: 0x4a3c30, pack: 0x9a7a52, size: 1.02 },
    { cloth: 0xd2c0a0, under: 0x6a5040, size: 0.76 }
  ]
  const folk = LOOKS.map((look) => C.person(group, look))
  const beast = llama(group)
  const guards = [0, 1].map(() => {
    const one = C.person(group, { cloth: 0x343a52, under: 0x2a2834, size: 1.06 })
    const extra = new Kit()
    // Sombrero de ala y capa corta, y el farol en la mano derecha.
    extra.cyl(0.3, 0.32, 0.035, 14, 0, 1.92, 0, 0x1c1a20)
    extra.cyl(0.14, 0.165, 0.17, 12, 0, 2, 0, 0x1c1a20)
    extra.cyl(0.21, 0.36, 0.72, 10, 0, 1.16, -0.05, 0x272b3e, { sz: 0.8 })
    add(extra.geometry(), matte, 0, 0, 0, one.body)
    const lantern = new Kit()
    lantern.stick([0, -0.62, 0.03], [0, -0.62, 0.42], 0.02, 0x4a3a2c)
    lantern.cyl(0.09, 0.09, 0.03, 8, 0, -0.7, 0.42, 0x2a2420)
    lantern.cyl(0.09, 0.09, 0.03, 8, 0, -0.96, 0.42, 0x2a2420)
    const { arm } = one.limbs[1]
    add(lantern.geometry(), matte, 0, 0, 0, arm)
    const flameBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd890 })
    )
    flameBall.position.set(0, -0.83, 0.42)
    arm.add(flameBall)
    // Lo que alumbra: ahi no hay que pisar.
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: dot,
        color: 0xffb04a,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    )
    pool.renderOrder = 2
    const edge = new THREE.Mesh(
      new THREE.RingGeometry(0.965, 1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffc060,
        transparent: true,
        opacity: 0.75,
        depthWrite: false
      })
    )
    edge.renderOrder = 2
    group.add(pool, edge)
    const lamp = few ? null : new THREE.PointLight(0xffa040, 0, 11, 1.4)
    if (lamp) group.add(lamp)
    return { one, pool, edge, lamp, at: null }
  })

  // El viento: rayas que corren cuesta abajo, y el reparo de cada pirca.
  const GUSTS = few ? 50 : 110
  const wind = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.018, 0.018),
    new THREE.MeshBasicMaterial({
      color: 0xe8dcc8,
      transparent: true,
      opacity: 0,
      depthWrite: false
    }),
    GUSTS
  )
  wind.frustumCulled = false
  wind.visible = false
  group.add(wind)
  const shelters = places.pircas.map((at) => {
    const p = toWorld(at.x, at.y)
    const disc = new THREE.Mesh(
      new THREE.RingGeometry(0.97, 1, 72).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x9fe08a,
        transparent: true,
        opacity: 0,
        depthWrite: false
      })
    )
    disc.position.set(p.x, 0.07, p.z)
    disc.renderOrder = 2
    group.add(disc)
    return disc
  })
  const mark = C.guide(group, toWorld)
  const dust = C.burst(group, dot, few ? 18 : 34, 0xb08a66, 1.5)
  const splash = C.burst(group, dot, few ? 14 : 28, 0xbfe2ea, 0.6)

  // --- El movimiento -------------------------------------------------------------------------

  let view = null
  let last = null
  let front = null
  let dawn = null
  let blowing = 0
  const hero = new THREE.Vector3()
  const goal = new THREE.Vector3()
  const M = new THREE.Matrix4()
  const Q = new THREE.Quaternion()
  const P = new THREE.Vector3()
  const S = new THREE.Vector3()
  const HOURS = { aviso: 0, cuesta: 0.16, agua: 0.36, siembra: 0.55, fin: 1 }

  function play(next) {
    const cues = []
    const before = view
    view = next
    if (dawn === null) dawn = HOURS[next.stage]
    const air = ['valle-noche', 'valle-dia', dawn]
    if (!before) return { cues, focus: null, air }
    if (next.caught < before.caught) cues.push({ sound: 'whiff' }, { sound: 'telegraph' })
    if (next.called.length > before.called.length) cues.push({ sound: 'block', share: 0.5 })
    if (next.gust.phase !== before.gust.phase) {
      if (next.gust.phase === 'aviso') cues.push({ sound: 'telegraph', share: 0.7 })
      if (next.gust.phase === 'sopla') cues.push({ sound: 'whiff', share: 1, shake: 0.35 })
    }
    if (next.opened > before.opened) {
      const p = plugs[before.opened].mesh.position
      dust.fire(p.x, 0.4, p.z, { spread: 3, up: 2.4, last: 0.8 })
      splash.fire(p.x, 0.3, p.z, { spread: 2.4, up: 3.6, last: 0.8, fall: 9 })
      cues.push({ sound: 'block', share: 0.8, shake: 0.25 })
    }
    if (next.carrying && !before.carrying) cues.push({ sound: 'coin' })
    if (next.sown.length > before.sown.length) cues.push({ sound: 'hit', share: 0.25 })
    if (next.stage !== before.stage) cues.push({ sound: next.stage === 'fin' ? 'levelup' : 'coin' })
    return { cues, focus: null, air }
  }

  function moveGuards(dt, time) {
    guards.forEach((guard, i) => {
      const now = view.patrols[i]
      const on = view.step <= 2
      const { one, pool, edge, lamp } = guard
      for (const part of [pool, edge]) part.visible = on
      if (lamp) lamp.intensity = 0
      if (!on) {
        one.root.visible = false
        return
      }
      const { at } = one.step(dt, goal.copy(toWorld(now.x, now.y)), { rate: 5 })
      one.limbs[1].arm.rotation.x = -0.55
      const lit = toWorld(now.light.x, now.light.y)
      if (!guard.at || guard.at.distanceTo(lit) > 12) guard.at = lit.clone()
      guard.at.lerp(lit, ease(dt, 5))
      const size = view.light * CX
      pool.position.set(guard.at.x, 0.055, guard.at.z)
      edge.position.set(guard.at.x, 0.065, guard.at.z)
      pool.scale.setScalar(size * 1.12)
      edge.scale.setScalar(size)
      pool.material.opacity = 0.5 + 0.08 * Math.sin(time * 9 + i * 3)
      if (lamp) {
        lamp.position.set(at.x * 0.6 + guard.at.x * 0.4, 1.5, at.z * 0.6 + guard.at.z * 0.4)
        lamp.intensity = 14 * C.flicker(time + i)
      }
    })
  }

  function moveFolk(dt, time) {
    folk.forEach((one, i) => {
      const now = view.people[i]
      if (!now) {
        one.root.visible = false
        return
      }
      goal.copy(toWorld(now.x, now.y))
      // En fila, cada uno un poco corrido del paso del de adelante.
      if (view.step <= 2) goal.z += (rnd(i, 9) - 0.5) * 0.7
      const busy = view.stage === 'agua' || view.stage === 'siembra'
      const work = busy && i !== 0 ? 0.55 + 0.45 * Math.sin(time * 2.2 + i * 1.3) : 0
      const glad = view.stage === 'fin' ? Math.abs(Math.sin(time * 3 + i)) * 0.06 : 0
      one.step(dt, goal, { face: hero, work, hop: glad, rate: 4.5 })
    })
    const { people } = view
    if (!people.length) {
      beast.root.visible = false
      return
    }
    const settled = view.step > 2
    const tail = people[people.length - 1]
    if (settled) goal.copy(cargo)
    else goal.copy(toWorld(tail.x, tail.y)).add(P.set(1.5, 0, 0.3))
    beast.step(dt, goal, time, !settled)
    pile.visible = settled
  }

  function moveWater(dt) {
    // Llega hasta el tapon que falta sacar, y se la ve correr.
    let to = legOf.length + 2
    if (Number.isFinite(view.wet)) to = legOf.findIndex((leg) => leg > view.wet)
    if (front === null) front = to
    front += clamp(to - front, -dt * 40, dt * 9)
    ditch.front.value = front
    plugs.forEach((plug, i) => {
      plug.gone = clamp(plug.gone + (i < view.opened ? dt * 3 : -dt * 9))
      plug.mesh.visible = plug.gone < 1
      plug.mesh.scale.setScalar(1 - plug.gone * 0.7)
      plug.mesh.position.y = -plug.gone * 0.3
    })
  }

  function movePlants(dt) {
    plants.forEach((bed, i) => {
      const to = view.stage === 'fin' ? 0.2 + 0.8 * view.grown : view.sown.includes(i) ? 0.2 : 0
      bed.size += (to - bed.size) * ease(dt, 2.2)
      bed.mesh.visible = bed.size > 0.02
      bed.mesh.scale.y = Math.max(0.01, bed.size)
      bed.cobs.visible = bed.size > 0.75
      bed.cobs.scale.y = bed.mesh.scale.y
    })
    held.visible = !!view.carrying
    held.position.set(hero.x, 2.45, hero.z)
    held.rotation.y += dt * 0.9
  }

  function moveWind(dt, time) {
    const { phase, charge } = view.gust
    const want = phase === 'sopla' ? 1 : phase === 'aviso' ? 0.12 + charge * 0.25 : 0
    blowing += (want - blowing) * ease(dt, phase === 'sopla' ? 7 : 3)
    wind.visible = blowing > 0.02
    wind.material.opacity = blowing * 0.5
    if (wind.visible) {
      for (let i = 0; i < GUSTS; i++) {
        const wide = 26
        const run = (rnd(i, 1) * wide + time * (9 + rnd(i, 2) * 9)) % wide
        const y = 0.25 + rnd(i, 3) * 2.8 + Math.sin(time * 3 + i) * 0.12
        P.set(hero.x - wide / 2 + run, y, hero.z - 8 + rnd(i, 4) * 16)
        S.set(0.7 + rnd(i, 5) * 1.7 * blowing, 1, 1)
        wind.setMatrixAt(i, M.compose(P, Q.identity(), S))
      }
      wind.instanceMatrix.needsUpdate = true
    }
    shelters.forEach((disc) => {
      const on = phase === 'calma' ? 0 : 0.85
      disc.material.opacity += (on - disc.material.opacity) * ease(dt, 6)
      disc.visible = disc.material.opacity > 0.02
      disc.scale.setScalar(view.cover * CX * (1 + 0.012 * Math.sin(time * 5)))
    })
  }

  function update(time, info = {}) {
    if (base.update) base.update(time, info)
    clock.value = time
    if (info.hero) hero.copy(info.hero)
    const dt = last === null ? 0.016 : Math.min(0.1, Math.max(0, time - last))
    last = time
    dust.step(dt)
    splash.step(dt)
    if (!view) return
    dawn += clamp(HOURS[view.stage] - dawn, -dt * 0.3, dt * 0.09)
    glows.forEach((house, i) => {
      // La casa que ya salio apaga su luz.
      house.on += ((view.called.includes(i) ? 0 : 1) - house.on) * ease(dt, 1.5)
      const night = 1 - dawn
      house.warm.opacity = 0.12 + 0.88 * house.on
      house.warm.color.setRGB(0.12 + 0.88 * house.on, 0.1 + 0.36 * house.on, 0.08 + 0.05 * house.on)
      house.spill.material.opacity = 0.5 * house.on * night
    })
    moveGuards(dt, time)
    moveFolk(dt, time)
    moveWater(dt)
    movePlants(dt)
    moveWind(dt, time)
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

/** Una planta de maiz crecida: recien sembrada se la dibuja achatada. */
function stalkGeometry() {
  const kit = new Kit()
  kit.stick([0, 0, 0], [0.03, 1.65, 0], 0.032, 0x7fa03e, { tip: 0.016, segments: 5 })
  for (let i = 0; i < 6; i++) {
    const a = i * 2.6
    const y = 0.3 + i * 0.2
    const mid = [Math.cos(a) * 0.2, y + 0.24, Math.sin(a) * 0.2]
    const tip = [Math.cos(a) * 0.44, y + 0.08, Math.sin(a) * 0.44]
    kit.stick([0, y, 0], mid, 0.045, i % 2 ? 0x6f9638 : 0x86ac46, { tip: 0.04, segments: 3 })
    kit.stick(mid, tip, 0.04, 0x7da240, { tip: 0.004, segments: 3 })
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6
    kit.stick([0.03, 1.62, 0], [Math.cos(a) * 0.1, 1.86, Math.sin(a) * 0.1], 0.012, 0xd8c07a, {
      segments: 3
    })
  }
  return kit.geometry()
}

function cobGeometry() {
  const kit = new Kit()
  for (const [x, y] of [
    [0.09, 0.95],
    [-0.08, 1.12]
  ]) {
    kit.ball(0.062, x, y, 0.02, 0xf0c23a, { detail: 1, sy: 2.1 })
  }
  return kit.geometry()
}
