const { test } = require('brittle')
const {
  CLEARED,
  parseGlb,
  writeGlb,
  utf8Decode,
  inspect,
  bounds,
  imageSize,
  checkTools,
  checkModel,
  parseHeight,
  normalize
} = require('../scripts/spellcast3d/glb.js')

// A PNG header is enough for imageSize: signature, IHDR length and type, then
// width and height as big-endian 32-bit numbers.
function pngHeader(width, height) {
  const bytes = new Uint8Array(32)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

const f32 = (values) => new Uint8Array(new Float32Array(values).buffer)
const align4 = (n) => Math.ceil(n / 4) * 4

// Packs byte arrays into one BIN chunk, one bufferView each.
function pack(parts) {
  const bufferViews = []
  let size = 0
  for (const part of parts) {
    size = align4(size)
    const view = { buffer: 0, byteOffset: size, byteLength: part.bytes.length }
    if (part.stride) view.byteStride = part.stride
    bufferViews.push(view)
    size += part.bytes.length
  }
  const bin = new Uint8Array(align4(size))
  parts.forEach((part, i) => bin.set(part.bytes, bufferViews[i].byteOffset))
  return { bin, bufferViews, buffers: [{ byteLength: bin.length }] }
}

// One mesh of `triangles` triangles spanning min..max (every triangle is
// min, max and (min x, max y, max z)), under a node with an optional
// transform, and optionally one embedded PNG texture.
function makeGlb({
  min = [-1, 0, -0.5],
  max = [1, 4, 0.5],
  triangles = 1,
  node = {},
  texture = null,
  positions = null
} = {}) {
  const points = positions || []
  if (!positions) {
    for (let i = 0; i < triangles; i++) points.push(...min, ...max, min[0], max[1], max[2])
  }
  const parts = [{ bytes: f32(points) }]
  if (texture) parts.push({ bytes: pngHeader(texture, texture) })
  const { bin, bufferViews, buffers } = pack(parts)
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'prop', mesh: 0, ...node }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: points.length / 3, type: 'VEC3' }],
    bufferViews,
    buffers
  }
  if (texture) json.images = [{ bufferView: 1, mimeType: 'image/png' }]
  return writeGlb(json, bin)
}

const close = (a, b, eps = 1e-5) => a.every((v, i) => Math.abs(v - b[i]) < eps)

// Runs fn and returns the message it throws, checking it is a plain Error
// and not a TypeError or RangeError from reading a broken file.
function refusal(fn) {
  try {
    fn()
  } catch (err) {
    return err.constructor === Error ? err.message : `${err.name}: ${err.message}`
  }
  return 'no error'
}

test('spellcast3d: a GLB survives a write and a read', (t) => {
  const bytes = makeGlb({ texture: 1024 })
  t.is(bytes.length % 4, 0, 'chunks are padded to four bytes')
  const { json, bin } = parseGlb(bytes)
  t.is(json.nodes[0].name, 'prop')
  t.is(bin.length % 4, 0)
  t.alike(
    Array.from(parseGlb(writeGlb(json, bin)).bin),
    Array.from(bin),
    'the binary chunk is kept'
  )
  t.exception(() => parseGlb(new Uint8Array(32)), /not a GLB/)
})

test('spellcast3d: inspect counts triangles and reads texture sizes', (t) => {
  const info = inspect(parseGlb(makeGlb({ triangles: 12, texture: 2048 })))
  t.is(info.triangles, 12)
  t.is(info.meshes, 1)
  t.is(info.skins, 0)
  t.alike(info.textures[0].size, [2048, 2048])
  t.alike(info.bounds.size, [2, 4, 1])
  t.alike(imageSize(new Uint8Array([1, 2, 3])), null, 'unknown formats give no size')
})

test('spellcast3d: bounds follow the node transforms', (t) => {
  const box = bounds(parseGlb(makeGlb({ node: { translation: [10, 2, 0], scale: [2, 2, 2] } })))
  t.alike(box.min, [8, 2, -1])
  t.alike(box.max, [12, 10, 1])
})

test('spellcast3d: Qwen-Image and Pixal3D need their flag; TriFlow never ships', (t) => {
  t.is(CLEARED.qwen, false, 'Qwen-Image is not cleared yet')
  t.is(CLEARED.pixal3d, false, 'Pixal3D is not cleared yet')
  const usual = { image: 'qwen-image-2.1', model: 'pixal3d', retopo: 'instant-meshes' }
  const refused = checkTools(usual)
  t.absent(refused.ok, 'Qwen-Image and Pixal3D are refused without a flag')
  t.is(refused.problems.length, 2)
  t.ok(refused.problems[0].includes('--allow-qwen') && refused.problems[0].includes('RESEARCH'))
  t.ok(refused.problems[1].includes('--allow-pixal3d') && refused.problems[1].includes('RMBG-2.0'))
  t.absent(checkTools(usual, { allowQwen: true }).ok, 'one flag is not enough')
  t.ok(checkTools(usual, { allowQwen: true, allowPixal3d: true }).ok)
  t.absent(
    checkTools({ image: 'none', model: 'hi3d', retopo: 'lato.2' }).ok,
    'Hi3D runs inside the Pixal3D stage'
  )
  t.ok(checkTools({ image: 'none', model: 'hi3d', retopo: 'lato.2' }, { allowPixal3d: true }).ok)
  const all = { allowQwen: true, allowPixal3d: true, allowFlux: true, allowForge: true }
  const triflow = checkTools({ ...usual, retopo: 'triflow' }, all)
  t.absent(triflow.ok, 'TriFlow is non-commercial only, whatever the flags')
  t.ok(triflow.problems[0].includes('non-commercial'))
  t.absent(checkTools({ image: 'flux.3-klein', model: 'pixal3d', retopo: 'lato.2' }).ok)
  t.ok(
    checkTools(
      { image: 'flux.3-klein', model: 'pixal3d', retopo: 'lato.2' },
      { allowFlux: true, allowPixal3d: true }
    ).ok,
    'FLUX passes only when the team says it checked the revenue limit'
  )
  t.absent(
    checkTools({ image: 'midjourney', model: 'pixal3d', retopo: 'lato.2' }, all).ok,
    'unknown tools fail'
  )
  t.absent(checkTools({ ...usual, image: 'toString' }, all).ok, 'no prototype names')
})

test('spellcast3d: 3D-Refine and Omni-Texture are checked and noted', (t) => {
  const base = { image: 'none', model: 'pixal3d', retopo: 'lato.2' }
  const allow = { allowPixal3d: true }
  const refine = checkTools({ ...base, refine: '3d-refine' }, allow)
  t.ok(refine.ok, '3D-Refine runs Hi3D')
  t.ok(refine.notes.some((note) => note.startsWith('refine: 3d-refine')))
  const omni = checkTools({ ...base, texture: 'omni-texture' }, allow)
  t.absent(omni.ok, 'Omni-Texture runs Qwen-Image, so it needs --allow-qwen')
  t.ok(omni.problems[0].includes('--allow-qwen'))
  t.ok(checkTools({ ...base, texture: 'omni-texture' }, { ...allow, allowQwen: true }).ok)
  t.ok(checkTools(base, allow).notes.some((note) => note === 'texture: none (no Omni-Texture)'))
})

test('spellcast3d: the browser budget', (t) => {
  t.ok(checkModel(inspect(parseGlb(makeGlb({ texture: 2048 })))).ok)
  const heavy = checkModel(inspect(parseGlb(makeGlb({ triangles: 30, texture: 4096 }))), {
    triangles: 20
  })
  t.is(heavy.problems.length, 2, 'too many triangles and a 4096 px texture')
  const { json, bin } = parseGlb(makeGlb())
  json.extensionsRequired = ['KHR_draco_mesh_compression']
  t.absent(checkModel(inspect({ json, bin })).ok, 'compressed meshes the page cannot decode')
  json.extensionsRequired = []
  json.skins = [{ joints: [0] }]
  t.is(checkModel(inspect({ json, bin })).warnings.length, 1, 'a skin is only a warning')
})

test('spellcast3d: Draco or meshopt in extensionsUsed alone is refused', (t) => {
  for (const ext of ['KHR_draco_mesh_compression', 'EXT_meshopt_compression']) {
    const { json, bin } = parseGlb(makeGlb())
    json.extensionsUsed = [ext]
    const result = checkModel(inspect({ json, bin }))
    t.absent(result.ok, ext)
    t.ok(result.problems[0].includes(ext))
  }
  const { json, bin } = parseGlb(makeGlb())
  json.extensionsUsed = ['KHR_texture_transform']
  t.ok(checkModel(inspect({ json, bin })).ok, 'other used extensions pass')
})

test('spellcast3d: normalize stands the model on y = 0 at its height', (t) => {
  const glb = parseGlb(makeGlb({ min: [3, -2, 5], max: [5, 2, 6] }))
  normalize(glb, { height: 2, name: 'root' })
  const { json } = glb
  t.is(json.scenes[0].nodes.length, 1, 'one new root')
  const root = json.nodes[json.scenes[0].nodes[0]]
  t.is(root.name, 'root')
  t.alike(root.children, [0])
  const box = bounds(glb)
  t.ok(Math.abs(box.size[1] - 2) < 1e-9, 'two metres tall')
  t.ok(Math.abs(box.min[1]) < 1e-9, 'feet on y = 0')
  t.ok(Math.abs(box.min[0] + box.max[0]) < 1e-9, 'centred on x')
  t.ok(Math.abs(box.min[2] + box.max[2]) < 1e-9, 'centred on z')
})

test('spellcast3d: normalize turns the model by yaw', (t) => {
  const glb = parseGlb(makeGlb({ min: [0, 0, 0], max: [4, 1, 1] }))
  normalize(glb, { height: 1, yaw: 90 })
  const box = bounds(glb)
  t.ok(Math.abs(box.size[0] - 1) < 1e-6, 'the long side now runs along z')
  t.ok(Math.abs(box.size[2] - 4) < 1e-6)
  t.exception(() => normalize(glb, { height: 0 }), /height/)
})

test('spellcast3d: bounds come from the vertices, so a rotated node is measured exactly', (t) => {
  // A diamond (0,0) (1,1) (0,2) (-1,1) turned 45 degrees about z: its true
  // height is sqrt(2), while the turned corners of its box would say 2.12.
  const diamond = [0, 0, 0, 1, 1, 0, 0, 2, 0, 0, 0, 0, 0, 2, 0, -1, 1, 0]
  const turn = [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)]
  const glb = parseGlb(makeGlb({ positions: diamond, node: { rotation: turn } }))
  const box = bounds(glb)
  t.ok(Math.abs(box.size[1] - Math.SQRT2) < 1e-5, 'height of the turned diamond')
  t.ok(Math.abs(box.min[1]) < 1e-5)
  normalize(glb, { height: 2 })
  const placed = bounds(glb)
  t.ok(Math.abs(placed.size[1] - 2) < 1e-5, 'exactly the height asked for')
  t.ok(Math.abs(placed.min[1]) < 1e-9, 'and it sits on y = 0')
})

test('spellcast3d: quantized and normalized POSITION accessors', (t) => {
  // KHR_mesh_quantization: unsigned shorts normalized to 0..1, with a stride.
  const raw = new Uint8Array(24)
  const view = new DataView(raw.buffer)
  const points = [
    [0, 0, 0],
    [65535, 65535, 65535],
    [0, 65535, 32768]
  ]
  points.forEach((p, i) => p.forEach((v, c) => view.setUint16(i * 8 + c * 2, v, true)))
  const { bin, bufferViews, buffers } = pack([{ bytes: raw, stride: 8 }])
  const json = {
    asset: { version: '2.0' },
    extensionsUsed: ['KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, scale: [2, 3, 4] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5123, normalized: true, count: 3, type: 'VEC3' }],
    bufferViews,
    buffers
  }
  const glb = parseGlb(writeGlb(json, bin))
  const box = bounds(glb)
  t.ok(close(box.min, [0, 0, 0]))
  t.ok(close(box.max, [2, 3, 4]), 'dequantized, then scaled by the node')
  t.ok(checkModel(inspect(glb)).ok, 'KHR_mesh_quantization is supported')
  // The same bytes read as plain integers: the node scale must undo them.
  glb.json.accessors[0].normalized = false
  t.ok(close(bounds(glb).max, [2 * 65535, 3 * 65535, 4 * 65535]))
})

test('spellcast3d: a skinned mesh ignores its own node transform', (t) => {
  const joints = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  const weights = f32([1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0])
  const { bin, bufferViews, buffers } = pack([
    { bytes: f32([0, 0, 0, 1, 1, 1, 0, 1, 0]) },
    { bytes: joints },
    { bytes: weights }
  ])
  const json = {
    asset: { version: '2.0' },
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { mesh: 0, skin: 0, translation: [100, 100, 100] },
      { name: 'bone', translation: [0, 5, 0] }
    ],
    skins: [{ joints: [1] }],
    meshes: [
      {
        primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }]
      }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5121, count: 3, type: 'VEC4' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC4' }
    ],
    bufferViews,
    buffers
  }
  const glb = parseGlb(writeGlb(json, bin))
  const box = bounds(glb)
  t.ok(close(box.min, [0, 5, 0]), 'the bone moves it, the mesh node does not')
  t.ok(close(box.max, [1, 6, 1]), 'all-zero weights count as the first joint, as GLTFLoader does')
  normalize(glb, { height: 2 })
  const placed = bounds(glb)
  t.ok(Math.abs(placed.size[1] - 2) < 1e-6 && Math.abs(placed.min[1]) < 1e-6)
})

test('spellcast3d: the triangle budget counts every mesh instance', (t) => {
  const { json, bin } = parseGlb(makeGlb({ triangles: 10 }))
  json.nodes.push({ mesh: 0, translation: [5, 0, 0] }, { mesh: 0, translation: [-5, 0, 0] })
  json.scenes[0].nodes = [0, 1, 2]
  t.is(inspect({ json, bin }).triangles, 30, 'three nodes share one mesh')
  t.ok(close(bounds({ json, bin }).size, [12, 4, 1]))

  const offsets = f32([0, 0, 0, 0, 0, 10, 0, 0, 20, 0, 0, 30])
  const packed = pack([{ bytes: f32([0, 0, 0, 1, 1, 1, 0, 1, 0]) }, { bytes: offsets }])
  const instanced = {
    asset: { version: '2.0' },
    extensionsUsed: ['EXT_mesh_gpu_instancing'],
    scenes: [{ nodes: [0] }],
    nodes: [
      {
        mesh: 0,
        extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 1 } } }
      }
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' }
    ],
    bufferViews: packed.bufferViews,
    buffers: packed.buffers
  }
  const info = inspect(parseGlb(writeGlb(instanced, packed.bin)))
  t.is(info.triangles, 4, 'one triangle drawn four times')
  t.ok(close(info.bounds.size, [1, 1, 31]), 'the box covers every instance')
  t.absent(checkModel(info, { triangles: 3 }).ok)
})

test('spellcast3d: a flat sign or banner is fine; only the height must be positive', (t) => {
  const banner = inspect(parseGlb(makeGlb({ min: [-1, 0, 0], max: [1, 2, 0] })))
  t.is(banner.bounds.size[2], 0)
  t.ok(checkModel(banner).ok, 'zero thickness passes')
  const glb = parseGlb(makeGlb({ min: [-1, 0, 0], max: [1, 2, 0] }))
  normalize(glb, { height: 3 })
  t.ok(Math.abs(bounds(glb).size[1] - 3) < 1e-6)
  const floor = checkModel(inspect(parseGlb(makeGlb({ min: [-1, 1, -1], max: [1, 1, 1] }))))
  t.absent(floor.ok)
  t.ok(floor.problems[0].includes('no height'))
  t.exception(
    () => normalize(parseGlb(makeGlb({ min: [-1, 1, -1], max: [1, 1, 1] })), { height: 1 }),
    /no height/
  )
})

test('spellcast3d: NaN sizes and absurd heights are refused', (t) => {
  const nan = parseGlb(makeGlb({ positions: [0, 0, 0, NaN, 1, 0, 0, 1, 1] }))
  t.ok(/finite/.test(refusal(() => bounds(nan))), 'a NaN vertex')
  const huge = parseGlb(makeGlb({ node: { scale: [1e300, 1e300, 1e300] }, max: [1e30, 4, 1] }))
  t.ok(/finite/.test(refusal(() => inspect(huge))), 'an infinite size')
  for (const text of ['Infinity', '1e400', 'NaN', 'abc', '-1', '0', '', ' ', '1001', undefined]) {
    t.ok(/--height must be/.test(refusal(() => parseHeight(text))), `--height ${text}`)
  }
  t.is(parseHeight('1.6'), 1.6)
  t.is(parseHeight('1000'), 1000)
  const glb = parseGlb(makeGlb())
  for (const height of [Infinity, NaN, 1e400, -2, 5000]) {
    t.ok(/height/.test(refusal(() => normalize(glb, { height }))), `normalize ${height}`)
  }
  t.ok(/yaw/.test(refusal(() => normalize(glb, { height: 1, yaw: Infinity }))))
})

test('spellcast3d: truncated or inconsistent GLB files are refused', (t) => {
  const bytes = makeGlb({ triangles: 4 })
  t.ok(/truncated/.test(refusal(() => parseGlb(bytes.subarray(0, bytes.length - 8)))), 'cut')
  const longer = bytes.slice()
  new DataView(longer.buffer).setUint32(8, bytes.length + 100, true)
  t.ok(/header says/.test(refusal(() => parseGlb(longer))), 'header total past the file')
  const chunk = bytes.slice()
  const jsonLength = new DataView(chunk.buffer).getUint32(12, true)
  new DataView(chunk.buffer).setUint32(20 + jsonLength, 1 << 20, true)
  t.ok(/chunk says/.test(refusal(() => parseGlb(chunk))), 'BIN chunk length past the file')
  const { json, bin } = parseGlb(bytes)
  json.buffers[0].byteLength = bin.length + 4
  t.ok(/BIN chunk has/.test(refusal(() => parseGlb(writeGlb(json, bin)))), 'buffer past BIN')
  json.buffers[0].byteLength = bin.length
  json.bufferViews[0].byteLength = bin.length + 4
  t.ok(/past the end/.test(refusal(() => parseGlb(writeGlb(json, bin)))), 'view past buffer')
  json.bufferViews[0].byteLength = bin.length
  json.accessors[0].count = 1000
  t.ok(/past the end/.test(refusal(() => bounds(parseGlb(writeGlb(json, bin))))), 'accessor')
})

test('spellcast3d: node cycles and shared children are refused fast', (t) => {
  const { json, bin } = parseGlb(makeGlb())
  json.nodes.push({ children: [2] }, { children: [1] })
  t.ok(/cycle/.test(refusal(() => parseGlb(writeGlb(json, bin)))), 'a loop')
  json.nodes.length = 1
  json.nodes[0].children = [0]
  t.ok(/parent/.test(refusal(() => parseGlb(writeGlb(json, bin)))), 'a node that is its own child')
  // A tiny file whose 60 levels each point twice at the next would take 2^60
  // steps to walk as a tree.
  const { json: dag } = parseGlb(makeGlb())
  dag.nodes[0] = { children: [1, 1] }
  for (let i = 1; i < 60; i++) dag.nodes.push({ children: [i + 1, i + 1] })
  dag.nodes.push({ mesh: 0 })
  const start = Date.now()
  t.ok(/more than one parent/.test(refusal(() => parseGlb(writeGlb(dag, bin)))))
  // A long chain is fine and does not overflow the stack.
  const { json: chain } = parseGlb(makeGlb())
  chain.nodes[0] = { children: [1] }
  for (let i = 1; i < 50000; i++) chain.nodes.push({ children: [i + 1] })
  chain.nodes.push({ mesh: 0, translation: [0, 1, 0] })
  t.ok(close(bounds(parseGlb(writeGlb(chain, bin))).min, [-1, 1, -0.5]), '50,000 levels deep')
  t.ok(Date.now() - start < 5000, 'quickly')
})

// A scene of `nodes` nodes, each showing mesh 0 (`primitives` primitives on
// an empty POSITION accessor), with `instances` GPU instances each when
// given, from a TRANSLATION accessor that has no bufferView.
function emptyScene({ nodes = 1, primitives = 1, instances = 0 }) {
  const json = {
    asset: { version: '2.0' },
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [{ primitives: [] }],
    accessors: [{ componentType: 5126, count: 0, type: 'VEC3' }]
  }
  for (let i = 0; i < primitives; i++) {
    json.meshes[0].primitives.push({ attributes: { POSITION: 0 } })
  }
  if (instances) {
    json.extensionsUsed = ['EXT_mesh_gpu_instancing']
    json.accessors.push({ componentType: 5126, count: instances, type: 'VEC3' })
  }
  for (let i = 0; i < nodes; i++) {
    const node = { mesh: 0 }
    if (instances) node.extensions = { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 1 } } }
    json.nodes.push(node)
    json.scenes[0].nodes.push(i)
  }
  return writeGlb(json, new Uint8Array(0))
}

test('spellcast3d: empty accessors cannot hide a huge node or instance count', (t) => {
  const timed = (fn) => {
    const start = Date.now()
    const message = refusal(fn)
    return { message, ms: Date.now() - start }
  }
  // 16 nodes, each drawing 1,398,101 instances of an empty mesh: 1.7 KB.
  const many = timed(() => inspect(parseGlb(emptyScene({ nodes: 16, instances: 1398101 }))))
  t.ok(/GPU instances, over 65536/.test(many.message), many.message)
  t.ok(many.ms < 1000, `refused in ${many.ms} ms`)
  // Under the cap per node, but over it for the scene.
  const total = timed(() => inspect(parseGlb(emptyScene({ nodes: 3, instances: 40000 }))))
  t.ok(/more than 65536 mesh instances/.test(total.message), total.message)
  t.ok(total.ms < 1000, `refused in ${total.ms} ms`)
  // 5,000 nodes times a mesh of 5,000 empty primitives.
  const grid = emptyScene({ nodes: 5000, primitives: 5000 })
  const square = timed(() => inspect(parseGlb(grid)))
  t.ok(/too many vertices times instances/.test(square.message), square.message)
  t.ok(square.ms < 2000, `refused in ${square.ms} ms`)
  const measured = timed(() => bounds(parseGlb(grid)))
  t.ok(/too many vertices times instances/.test(measured.message), 'bounds alone too')
  // Many nodes sharing one skin build its joint matrices once.
  const { json } = parseGlb(emptyScene({ nodes: 1 }))
  json.nodes = []
  json.skins = [{ joints: [] }]
  for (let i = 0; i < 2000; i++) {
    json.skins[0].joints.push(i)
    json.nodes.push({})
  }
  json.scenes[0].nodes = json.nodes.map((_, i) => i)
  for (let i = 0; i < 9000; i++) {
    json.scenes[0].nodes.push(json.nodes.length)
    json.nodes.push({ mesh: 0, skin: 0 })
  }
  const skinned = timed(() => inspect(parseGlb(writeGlb(json, new Uint8Array(0)))))
  t.ok(/no mesh in its scene/.test(skinned.message), skinned.message)
  t.ok(skinned.ms < 2000, `measured in ${skinned.ms} ms`)
})

test('spellcast3d: primitive modes GLTFLoader cannot draw are refused', (t) => {
  for (const mode of ['x', 9, 7, -1, 1.5, null]) {
    const { json, bin } = parseGlb(makeGlb())
    json.meshes[0].primitives[0].mode = mode
    const message = refusal(() => parseGlb(writeGlb(json, bin)))
    t.ok(/not a glTF primitive mode/.test(message), `mode ${JSON.stringify(mode)}: ${message}`)
  }
  const { json, bin } = parseGlb(makeGlb({ triangles: 4 }))
  json.meshes[0].primitives[0].mode = 1
  t.is(inspect(parseGlb(writeGlb(json, bin))).triangles, 0, 'lines draw no triangles')
  json.meshes[0].primitives[0].mode = 5
  t.is(inspect(parseGlb(writeGlb(json, bin))).triangles, 10, 'a strip of 12 vertices')
})

test('spellcast3d: extensions must be listed in extensionsUsed', (t) => {
  const draco = { bufferView: 0, attributes: { POSITION: 0 } }
  const { json, bin } = parseGlb(makeGlb())
  json.meshes[0].primitives[0].extensions = { KHR_draco_mesh_compression: draco }
  const message = refusal(() => parseGlb(writeGlb(json, bin)))
  t.ok(/KHR_draco_mesh_compression, which "extensionsUsed" does not list/.test(message), message)
  t.ok(message.includes('meshes[0].primitives[0].extensions'), 'it says where')
  json.extensionsUsed = ['KHR_draco_mesh_compression']
  const listed = checkModel(inspect(parseGlb(writeGlb(json, bin))))
  t.absent(listed.ok, 'listed Draco is refused by the model checks')
  t.ok(listed.problems[0].includes('KHR_draco_mesh_compression'))
  const node = parseGlb(makeGlb())
  node.json.nodes[0].extensions = { EXT_mesh_gpu_instancing: { attributes: {} } }
  t.ok(/does not list/.test(refusal(() => parseGlb(writeGlb(node.json, node.bin)))), 'on a node')
  const extras = parseGlb(makeGlb())
  extras.json.nodes[0].extras = { extensions: { anything: {} } }
  t.ok(inspect(parseGlb(writeGlb(extras.json, extras.bin))).triangles, 'extras are free-form')
  extras.json.extensionsUsed = 'KHR_texture_transform'
  t.ok(/not a list of names/.test(refusal(() => parseGlb(writeGlb(extras.json, extras.bin)))))
})

test('spellcast3d: malformed glTF JSON gives a plain message', (t) => {
  const bytes = makeGlb()
  const { json, bin } = parseGlb(bytes)
  const withJson = (text) => {
    const body = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(0x20)
    for (let i = 0; i < text.length; i++) body[i] = text.charCodeAt(i)
    const out = new Uint8Array(20 + body.length)
    const view = new DataView(out.buffer)
    view.setUint32(0, 0x46546c67, true)
    view.setUint32(4, 2, true)
    view.setUint32(8, out.length, true)
    view.setUint32(12, body.length, true)
    view.setUint32(16, 0x4e4f534a, true)
    out.set(body, 20)
    return out
  }
  t.ok(/not valid JSON/.test(refusal(() => parseGlb(withJson('{"asset": ')))))
  t.ok(/not a JSON object/.test(refusal(() => parseGlb(withJson('[1, 2]')))))
  t.ok(/not a JSON object/.test(refusal(() => parseGlb(withJson('null')))))
  const cases = [
    ['meshes', 'x', /not a list/],
    ['meshes', [{}], /no primitives/],
    ['meshes', [{ primitives: [{}] }], /no attributes/],
    ['meshes', [{ primitives: [{ attributes: { POSITION: 7 } }] }], /does not exist/],
    ['nodes', [{ mesh: 3 }], /does not exist/],
    ['nodes', [null], /not an object/],
    ['nodes', [{ mesh: 0, translation: [1, 2] }], /finite numbers/],
    ['accessors', [{ bufferView: 0, componentType: 1, count: 3, type: 'VEC3' }], /componentType/],
    ['scenes', [{ nodes: [9] }], /does not exist/],
    ['skins', [{ joints: [4] }], /does not exist/]
  ]
  for (const [key, value, pattern] of cases) {
    const broken = JSON.parse(JSON.stringify(json))
    broken[key] = value
    const message = refusal(() => inspect(parseGlb(writeGlb(broken, bin))))
    t.ok(pattern.test(message), `${key}: ${message}`)
  }
})

test('spellcast3d: UTF-8 decoding is strict and fast', (t) => {
  const text = 'Runa: ñandú, € 5, 🗿'
  const { json, bin } = parseGlb(makeGlb())
  json.nodes[0].name = text
  t.is(parseGlb(writeGlb(json, bin)).json.nodes[0].name, text, 'two, three and four byte forms')
  t.is(utf8Decode(new Uint8Array([0xf0, 0x9f, 0x97, 0xbf])), '🗿')
  const invalid = [
    [0xc0, 0x80], // overlong NUL
    [0xe0, 0x80, 0x80], // overlong
    [0xed, 0xa0, 0x80], // a surrogate
    [0xf4, 0x90, 0x80, 0x80], // past U+10FFFF
    [0xe2, 0x82], // cut short
    [0x80], // a lone continuation byte
    [0xff]
  ]
  for (const seq of invalid) {
    t.ok(/not valid UTF-8/.test(refusal(() => utf8Decode(new Uint8Array(seq)))), seq.join(' '))
  }
  const big = new Uint8Array(4 << 20).fill(0x61)
  const start = Date.now()
  t.is(utf8Decode(big).length, big.length)
  t.ok(Date.now() - start < 3000, '4 MB decodes quickly')
})

test('spellcast3d: images and buffers must be embedded', (t) => {
  const { json, bin } = parseGlb(makeGlb({ texture: 512 }))
  const external = JSON.parse(JSON.stringify(json))
  external.images = [{ uri: 'textures/albedo.png' }]
  t.ok(/external file/.test(refusal(() => parseGlb(writeGlb(external, bin)))), 'an image file')
  external.images = [{ uri: 'data:image/png;base64,AAAA' }]
  t.ok(/data: URI/.test(refusal(() => parseGlb(writeGlb(external, bin)))), 'a data URI image')
  const buffer = JSON.parse(JSON.stringify(json))
  buffer.buffers.push({ uri: 'mesh.bin', byteLength: 12 })
  t.ok(/external file/.test(refusal(() => parseGlb(writeGlb(buffer, bin)))), 'a .bin file')
})

test('spellcast3d: texture sizes that cannot be read are refused', (t) => {
  // A JPEG with 0xFF fill bytes before its markers.
  const jpeg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xff, 0xff, 0xc0, 0x00, 0x11, 0x08,
    0x03, 0x00, 0x04, 0x00, 0x03
  ])
  t.alike(imageSize(jpeg), [1024, 768], 'JPEG with fill bytes')
  const webp = new Uint8Array(30)
  webp.set(
    [...'RIFF'].map((c) => c.charCodeAt(0)),
    0
  )
  webp.set(
    [...'WEBPVP8X'].map((c) => c.charCodeAt(0)),
    8
  )
  webp.set([0xff, 0x0f, 0x00, 0xff, 0x07, 0x00], 24)
  t.alike(imageSize(webp), [4096, 2048], 'WebP (VP8X)')
  const ktx = new Uint8Array(28)
  ktx.set([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a])
  new DataView(ktx.buffer).setUint32(20, 256, true)
  new DataView(ktx.buffer).setUint32(24, 128, true)
  t.alike(imageSize(ktx), [256, 128], 'KTX2')
  t.alike(imageSize(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])), null, 'JPEG without a frame')

  const { json, bin } = parseGlb(makeGlb({ texture: 512 }))
  bin.fill(0, json.bufferViews[1].byteOffset)
  const unreadable = checkModel(inspect({ json, bin }))
  t.absent(unreadable.ok, 'an image whose size cannot be read is not skipped')
  t.ok(unreadable.problems[0].includes('cannot be read'))
})
