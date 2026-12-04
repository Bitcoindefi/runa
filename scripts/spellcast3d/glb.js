'use strict'

// Spellcast3D import: the pure part, shared by scripts/spellcast3d/import.js
// (Node) and test/spellcast3d.test.js (Bare). It only uses Uint8Array and
// DataView: Bare has no Buffer or TextDecoder.
//
//   parseGlb / writeGlb   read and write a binary glTF
//   inspect               triangles, meshes, skins, animations, textures, size
//   checkTools            which Spellcast3D stages may ship in Runa
//   normalize             stand the model on y = 0, centred, at a given height

const GLB_MAGIC = 0x46546c67 // 'glTF'
const CHUNK_JSON = 0x4e4f534a // 'JSON'
const CHUNK_BIN = 0x004e4942 // 'BIN\0'

// Pack and model names: the same shape the viewer accepts for assets/cc0.
const NAME = /^[a-z0-9-]+$/

// The tools each Spellcast3D stage can use, and whether their output may ship
// in Runa. From the project's README - LICENSE.txt (2026-12-03); not legal
// advice: read each tool's own licence before shipping.
const TOOLS = {
  image: {
    'qwen-image-2.1': { ok: true, note: 'generations usable commercially' },
    'flux.3-klein': {
      ok: false,
      gate: 'allowFlux',
      note: 'FLUX Kommunity License: commercial only under US$5 million yearly revenue'
    },
    forge: {
      ok: false,
      gate: 'allowForge',
      note: 'depends on the image model loaded in Forge Neo'
    },
    none: { ok: true, note: 'own reference images' }
  },
  model: {
    pixal3d: { ok: true, note: 'MIT; some downloaded parts have their own licences' },
    hi3d: { ok: true, note: 'Hi3D Open License Agreement' }
  },
  retopo: {
    'instant-meshes': { ok: true, note: 'BSD-3-Clause' },
    'lato.2': { ok: true, note: 'MIT' },
    triflow: { ok: false, note: 'ADPNCL 1.0: non-commercial only, never ship it' }
  }
}

// What a browser prop should stay under. The page also makes 1024 and 512 px
// copies of textures (scripts/glb-ligero.js), so 2048 is the ceiling here.
const BUDGET = { triangles: 20000, texture: 2048 }

function utf8Decode(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; ) {
    const a = bytes[i++]
    let code = a
    if (a >= 0xf0) {
      code =
        ((a & 0x07) << 18) |
        ((bytes[i++] & 0x3f) << 12) |
        ((bytes[i++] & 0x3f) << 6) |
        (bytes[i++] & 0x3f)
    } else if (a >= 0xe0) {
      code = ((a & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
    } else if (a >= 0xc0) {
      code = ((a & 0x1f) << 6) | (bytes[i++] & 0x3f)
    }
    out += String.fromCodePoint(code)
  }
  return out
}

function utf8Encode(text) {
  const out = []
  for (const char of text) {
    const code = char.codePointAt(0)
    if (code < 0x80) out.push(code)
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    else if (code < 0x10000) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      )
    }
  }
  return Uint8Array.from(out)
}

/**
 * @param {Uint8Array} bytes
 * @returns {{ json: object, bin: Uint8Array }}
 */
function parseGlb(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error('not a GLB file')
  }
  if (view.getUint32(4, true) !== 2) throw new Error('only glTF 2.0 GLB files are supported')
  let offset = 12
  let json = null
  let bin = new Uint8Array(0)
  while (offset + 8 <= bytes.byteLength) {
    const length = view.getUint32(offset, true)
    const type = view.getUint32(offset + 4, true)
    const chunk = bytes.subarray(offset + 8, offset + 8 + length)
    if (type === CHUNK_JSON) json = JSON.parse(utf8Decode(chunk))
    else if (type === CHUNK_BIN) bin = chunk
    offset += 8 + length
  }
  if (!json) throw new Error('GLB has no JSON chunk')
  return { json, bin }
}

/**
 * @param {object} json
 * @param {Uint8Array} bin
 * @returns {Uint8Array}
 */
function writeGlb(json, bin) {
  const text = utf8Encode(JSON.stringify(json))
  const jsonLength = Math.ceil(text.length / 4) * 4
  const binLength = Math.ceil(bin.length / 4) * 4
  const total = 12 + 8 + jsonLength + (binLength ? 8 + binLength : 0)
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  view.setUint32(0, GLB_MAGIC, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, total, true)
  view.setUint32(12, jsonLength, true)
  view.setUint32(16, CHUNK_JSON, true)
  out.set(text, 20)
  out.fill(0x20, 20 + text.length, 20 + jsonLength) // JSON pads with spaces
  if (binLength) {
    const at = 20 + jsonLength
    view.setUint32(at, binLength, true)
    view.setUint32(at + 4, CHUNK_BIN, true)
    out.set(bin, at + 8) // the rest stays zero, as the BIN chunk requires
  }
  return out
}

// 4x4 column-major matrices, as glTF stores them.
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

function multiply(a, b) {
  const out = new Array(16)
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k]
      out[col * 4 + row] = sum
    }
  }
  return out
}

function localMatrix(node) {
  if (node.matrix) return node.matrix.slice()
  const [tx, ty, tz] = node.translation || [0, 0, 0]
  const [x, y, z, w] = node.rotation || [0, 0, 0, 1]
  const [sx, sy, sz] = node.scale || [1, 1, 1]
  return [
    (1 - 2 * (y * y + z * z)) * sx,
    2 * (x * y + z * w) * sx,
    2 * (x * z - y * w) * sx,
    0,
    2 * (x * y - z * w) * sy,
    (1 - 2 * (x * x + z * z)) * sy,
    2 * (y * z + x * w) * sy,
    0,
    2 * (x * z + y * w) * sz,
    2 * (y * z - x * w) * sz,
    (1 - 2 * (x * x + y * y)) * sz,
    0,
    tx,
    ty,
    tz,
    1
  ]
}

function transformPoint(m, [x, y, z]) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14]
  ]
}

function corners(min, max) {
  const out = []
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) out.push([x, y, z])
    }
  }
  return out
}

function sceneRoots(json) {
  const scene = json.scenes && json.scenes[json.scene || 0]
  if (scene && scene.nodes) return scene.nodes
  const children = new Set()
  for (const node of json.nodes || []) for (const child of node.children || []) children.add(child)
  return (json.nodes || []).map((_, i) => i).filter((i) => !children.has(i))
}

/**
 * World-space bounding box of every mesh, from the POSITION accessors' min/max
 * (glTF requires them) and the node transforms. Corners are transformed, so a
 * rotated node gives a box that is conservative, never too small.
 */
function bounds(json) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const visit = (index, parent) => {
    const node = json.nodes[index]
    const world = multiply(parent, localMatrix(node))
    if (node.mesh !== undefined) {
      for (const primitive of json.meshes[node.mesh].primitives) {
        const accessor = json.accessors[primitive.attributes.POSITION]
        if (!accessor || !accessor.min || !accessor.max) {
          throw new Error(`mesh ${node.mesh} has no POSITION min/max`)
        }
        for (const corner of corners(accessor.min, accessor.max)) {
          const p = transformPoint(world, corner)
          for (let i = 0; i < 3; i++) {
            min[i] = Math.min(min[i], p[i])
            max[i] = Math.max(max[i], p[i])
          }
        }
      }
    }
    for (const child of node.children || []) visit(child, world)
  }
  for (const root of sceneRoots(json)) visit(root, IDENTITY)
  if (min[0] === Infinity) throw new Error('the GLB has no mesh in its scene')
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] }
}

// Width and height from a PNG or JPEG header, or null for anything else.
function imageSize(bytes) {
  if (bytes.length > 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    return [view.getUint32(16), view.getUint32(20)]
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null
      const marker = bytes[i + 1]
      const length = (bytes[i + 2] << 8) | bytes[i + 3]
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        return [(bytes[i + 7] << 8) | bytes[i + 8], (bytes[i + 5] << 8) | bytes[i + 6]]
      }
      i += 2 + length
    }
  }
  return null
}

/**
 * @param {{ json: object, bin: Uint8Array }} glb
 */
function inspect({ json, bin }) {
  let triangles = 0
  for (const mesh of json.meshes || []) {
    for (const primitive of mesh.primitives) {
      const mode = primitive.mode === undefined ? 4 : primitive.mode
      const count =
        primitive.indices !== undefined
          ? json.accessors[primitive.indices].count
          : json.accessors[primitive.attributes.POSITION].count
      if (mode === 4) triangles += Math.floor(count / 3)
      else if (mode === 5 || mode === 6) triangles += Math.max(0, count - 2)
    }
  }
  const textures = []
  for (const image of json.images || []) {
    let size = null
    if (image.bufferView !== undefined) {
      const view = json.bufferViews[image.bufferView]
      const start = view.byteOffset || 0
      size = imageSize(bin.subarray(start, start + view.byteLength))
    }
    textures.push({ mimeType: image.mimeType || null, size })
  }
  return {
    triangles,
    meshes: (json.meshes || []).length,
    skins: (json.skins || []).length,
    animations: (json.animations || []).length,
    textures,
    extensionsRequired: json.extensionsRequired || [],
    bounds: bounds(json)
  }
}

/**
 * Which tools a model went through, checked against TOOLS.
 * @param {{ image: string, model: string, retopo: string }} tools
 * @param {{ allowFlux?: boolean, allowForge?: boolean }} [allow]
 * @returns {{ ok: boolean, problems: string[], notes: string[] }}
 */
function checkTools(tools, allow = {}) {
  const problems = []
  const notes = []
  for (const stage of ['image', 'model', 'retopo']) {
    const name = tools[stage]
    const entry = TOOLS[stage][name]
    if (!entry) {
      problems.push(
        `${stage}: unknown tool "${name}" (known: ${Object.keys(TOOLS[stage]).join(', ')})`
      )
      continue
    }
    notes.push(`${stage}: ${name} (${entry.note})`)
    if (!entry.ok && !(entry.gate && allow[entry.gate])) {
      problems.push(
        `${stage}: ${name} cannot ship in Runa: ${entry.note}` +
          (entry.gate
            ? ` (pass --${entry.gate === 'allowFlux' ? 'allow-flux' : 'allow-forge'} after checking)`
            : '')
      )
    }
  }
  return { ok: problems.length === 0, problems, notes }
}

/**
 * Problems that keep a model out of the page, and warnings worth reading.
 * @param {ReturnType<typeof inspect>} info
 * @param {{ triangles?: number, texture?: number }} [budget]
 */
function checkModel(info, budget = BUDGET) {
  const problems = []
  const warnings = []
  const supported = [
    'KHR_materials_emissive_strength',
    'KHR_texture_transform',
    'KHR_mesh_quantization'
  ]
  for (const ext of info.extensionsRequired) {
    if (!supported.includes(ext)) problems.push(`requires ${ext}, which the page cannot decode`)
  }
  if (info.skins || info.animations) {
    warnings.push(
      'has a skin or animations: Spellcast3D props are static; rig characters with Tripo'
    )
  }
  if (info.triangles > (budget.triangles || BUDGET.triangles)) {
    problems.push(
      `${info.triangles} triangles, over the ${budget.triangles || BUDGET.triangles} budget: retopologise lower`
    )
  }
  for (const texture of info.textures) {
    const side = texture.size ? Math.max(...texture.size) : 0
    if (side > (budget.texture || BUDGET.texture)) {
      problems.push(
        `a ${side} px texture, over ${budget.texture || BUDGET.texture} px: export smaller`
      )
    }
  }
  if (Math.min(...info.bounds.size) <= 0) problems.push('the model is flat or empty')
  return { ok: problems.length === 0, problems, warnings }
}

/**
 * Wraps the scene's root nodes in one new root that turns the model by yaw
 * degrees about +y, scales it to height metres and stands it centred on
 * y = 0. The vertices are not touched.
 * @param {object} json   modified in place and returned
 * @param {{ height: number, yaw?: number, name?: string }} options
 */
function normalize(json, { height, yaw = 0, name = 'spellcast3d-root' }) {
  if (!(height > 0)) throw new Error('height must be a positive number of metres')
  const box = bounds(json)
  const scale = height / box.size[1]
  const angle = (yaw * Math.PI) / 180
  const rotation = [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]
  const turn = localMatrix({ rotation, scale: [scale, scale, scale] })
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const corner of corners(box.min, box.max)) {
    const p = transformPoint(turn, corner)
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p[i])
      max[i] = Math.max(max[i], p[i])
    }
  }
  const translation = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2].map((v) =>
    Math.abs(v) < 1e-9 ? 0 : v
  )
  const roots = sceneRoots(json)
  const root = { name, children: roots, translation, scale: [scale, scale, scale] }
  if (yaw) root.rotation = rotation
  json.nodes.push(root)
  const index = json.nodes.length - 1
  if (!json.scenes) json.scenes = [{ nodes: [] }]
  json.scenes[json.scene || 0].nodes = [index]
  return json
}

module.exports = {
  NAME,
  TOOLS,
  BUDGET,
  parseGlb,
  writeGlb,
  inspect,
  bounds,
  imageSize,
  checkTools,
  checkModel,
  normalize
}
