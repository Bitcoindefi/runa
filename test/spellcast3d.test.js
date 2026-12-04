const { test } = require('brittle')
const {
  parseGlb,
  writeGlb,
  inspect,
  bounds,
  imageSize,
  checkTools,
  checkModel,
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

// One mesh of `triangles` triangles spanning min..max, under a node with an
// optional transform, and optionally one embedded PNG texture.
function makeGlb({
  min = [-1, 0, -0.5],
  max = [1, 4, 0.5],
  triangles = 1,
  node = {},
  texture = null
} = {}) {
  const positions = new Float32Array(triangles * 9)
  positions.set([...min, ...max, min[0], max[1], max[2]])
  const image = texture ? pngHeader(texture, texture) : new Uint8Array(0)
  const bin = new Uint8Array(positions.byteLength + image.length)
  bin.set(new Uint8Array(positions.buffer), 0)
  bin.set(image, positions.byteLength)
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'prop', mesh: 0, ...node }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: triangles * 3, type: 'VEC3', min, max }
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }],
    buffers: [{ byteLength: bin.length }]
  }
  if (texture) {
    json.bufferViews.push({ buffer: 0, byteOffset: positions.byteLength, byteLength: image.length })
    json.images = [{ bufferView: 1, mimeType: 'image/png' }]
  }
  return writeGlb(json, bin)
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
  const { json } = parseGlb(makeGlb({ node: { translation: [10, 2, 0], scale: [2, 2, 2] } }))
  const box = bounds(json)
  t.alike(box.min, [8, 2, -1])
  t.alike(box.max, [12, 10, 1])
})

test('spellcast3d: only tools whose output may ship pass', (t) => {
  t.ok(checkTools({ image: 'qwen-image-2.1', model: 'pixal3d', retopo: 'instant-meshes' }).ok)
  t.ok(checkTools({ image: 'none', model: 'hi3d', retopo: 'lato.2' }).ok)
  const triflow = checkTools({ image: 'qwen-image-2.1', model: 'pixal3d', retopo: 'triflow' })
  t.absent(triflow.ok, 'TriFlow is non-commercial only')
  t.ok(triflow.problems[0].includes('non-commercial'))
  t.absent(checkTools({ image: 'flux.3-klein', model: 'pixal3d', retopo: 'lato.2' }).ok)
  t.ok(
    checkTools({ image: 'flux.3-klein', model: 'pixal3d', retopo: 'lato.2' }, { allowFlux: true })
      .ok,
    'FLUX passes only when the team says it checked the revenue limit'
  )
  t.absent(
    checkTools({ image: 'midjourney', model: 'pixal3d', retopo: 'lato.2' }).ok,
    'unknown tools fail'
  )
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

test('spellcast3d: normalize stands the model on y = 0 at its height', (t) => {
  const { json } = parseGlb(makeGlb({ min: [3, -2, 5], max: [5, 2, 6] }))
  normalize(json, { height: 2, name: 'root' })
  t.is(json.scenes[0].nodes.length, 1, 'one new root')
  const root = json.nodes[json.scenes[0].nodes[0]]
  t.is(root.name, 'root')
  t.alike(root.children, [0])
  const box = bounds(json)
  t.ok(Math.abs(box.size[1] - 2) < 1e-9, 'two metres tall')
  t.ok(Math.abs(box.min[1]) < 1e-9, 'feet on y = 0')
  t.ok(Math.abs(box.min[0] + box.max[0]) < 1e-9, 'centred on x')
  t.ok(Math.abs(box.min[2] + box.max[2]) < 1e-9, 'centred on z')
})

test('spellcast3d: normalize turns the model by yaw', (t) => {
  const { json } = parseGlb(makeGlb({ min: [0, 0, 0], max: [4, 1, 1] }))
  normalize(json, { height: 1, yaw: 90 })
  const box = bounds(json)
  t.ok(Math.abs(box.size[0] - 1) < 1e-6, 'the long side now runs along z')
  t.ok(Math.abs(box.size[2] - 4) < 1e-6)
  t.exception(() => normalize(json, { height: 0 }), /height/)
})
