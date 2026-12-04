'use strict'

// Spellcast3D import: the pure part, shared by scripts/spellcast3d/import.js
// (Node) and test/spellcast3d.test.js (Bare). It only uses Uint8Array and
// DataView: Bare has no Buffer or TextDecoder.
//
//   parseGlb / writeGlb   read (and check) and write a binary glTF
//   inspect               triangles, meshes, skins, animations, textures, size
//   checkTools            which Spellcast3D stages may ship in Runa
//   normalize             stand the model on y = 0, centred, at a given height
//
// Every check throws or reports a plain message: the files come from outside,
// so a broken or hostile GLB must give "not imported: ...", never a hang or a
// stack trace.

const GLB_MAGIC = 0x46546c67 // 'glTF'
const CHUNK_JSON = 0x4e4f534a // 'JSON'
const CHUNK_BIN = 0x004e4942 // 'BIN\0'

// Pack and model names: the same shape the viewer accepts for assets/cc0.
const NAME = /^[a-z0-9-]+$/

// The tallest prop --height accepts, in metres.
const MAX_HEIGHT = 1000

// Licence switches. Leonardo has not decided on these two yet. Until one is
// true, a prop that used that tool is refused unless its --allow flag is
// passed. Set it to true, after reading the licence, to let it pass alone.
const CLEARED = {
  // Qwen RESEARCH LICENSE AGREEMENT: research or evaluation use only. The
  // only support for selling its outputs is a public X post by Qwen, which
  // Spellcast3D's README links to; the licence text itself does not say so.
  // https://huggingface.co/Qwen/Qwen-Image-2.1/blob/d26bb61231c349cf6b7896fa83353113880e1ba3/LICENSE
  // https://x.com/QwenDevs/status/2101917379785838660
  qwen: false,
  // Pixal3D is MIT, but it downloads RMBG-2.0 (CC BY-NC 4.0, non-commercial)
  // and nvdiffrast and nvdiffrec (NVIDIA Source Code License, non-commercial).
  // https://github.com/IgorAherne/Pixal3D/blob/master/LICENSE
  // https://huggingface.co/briaai/RMBG-2.0
  // https://github.com/NVlabs/nvdiffrast/blob/main/LICENSE.txt
  // https://github.com/NVlabs/nvdiffrec/blob/main/LICENSE.txt
  pixal3d: false
}

const QWEN_NOTE =
  'Qwen RESEARCH LICENSE: research or evaluation only; selling outputs rests only on a public X post by Qwen'
const PIXAL3D_NOTE =
  'Pixal3D is MIT, but it downloads RMBG-2.0 (CC BY-NC 4.0) and nvdiffrast (NVIDIA, non-commercial)'

// The tools each Spellcast3D stage can use, and whether their output may ship
// in Runa. From Spellcast3D's README and README - LICENSE.txt (4538f42,
// 2026-12-03); not legal advice: read each tool's own licence before shipping.
// `gate` names the option that lets a refused tool through (allowQwen is
// --allow-qwen on the command line).
const TOOLS = {
  image: {
    'qwen-image-2.1': { ok: CLEARED.qwen, gate: 'allowQwen', note: QWEN_NOTE },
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
    pixal3d: { ok: CLEARED.pixal3d, gate: 'allowPixal3d', note: PIXAL3D_NOTE },
    // The 3D stage is Pixal3D with Hi3D optionally for the shape, so the
    // Pixal3D downloads run either way.
    hi3d: {
      ok: CLEARED.pixal3d,
      gate: 'allowPixal3d',
      note: 'Hi3D Open License for the shape, inside the Pixal3D stage: ' + PIXAL3D_NOTE
    }
  },
  refine: {
    none: { ok: true, note: 'no 3D-Refine' },
    '3d-refine': { ok: true, note: '3D-Refine runs Hi3D: Hi3D Open License Agreement' }
  },
  texture: {
    none: { ok: true, note: 'no Omni-Texture' },
    // Omni-Texture repaints with Qwen-Image 2.1 and Spellcast3D's albedo LoRA
    // (both Qwen RESEARCH LICENSE), plus 4xNomos2 (CC BY 4.0) or SeedVR2-3B
    // (Apache-2.0) for detail.
    'omni-texture': {
      ok: CLEARED.qwen,
      gate: 'allowQwen',
      note: 'Omni-Texture runs Qwen-Image 2.1 and a LoRA under the ' + QWEN_NOTE
    }
  },
  retopo: {
    'instant-meshes': { ok: true, note: 'BSD-3-Clause' },
    'lato.2': { ok: true, note: 'MIT' },
    triflow: { ok: false, note: 'ADPNCL 1.0: non-commercial only, never ship it' }
  }
}

const STAGES = ['image', 'model', 'refine', 'texture', 'retopo']

// What a browser prop should stay under. The page also makes 1024 and 512 px
// copies of textures (scripts/glb-ligero.js), so 2048 is the ceiling here.
const BUDGET = { triangles: 20000, texture: 2048 }

// Extensions the page's GLTFLoader handles with no extra decoder.
const SUPPORTED = [
  'KHR_materials_emissive_strength',
  'KHR_texture_transform',
  'KHR_mesh_quantization',
  'EXT_mesh_gpu_instancing'
]
// Extensions that make GLTFLoader throw, or drop data, without a decoder the
// page does not load, even when they are only listed in extensionsUsed.
const NEEDS_DECODER = [
  'KHR_draco_mesh_compression',
  'EXT_meshopt_compression',
  'KHR_meshopt_compression'
]

// How many steps bounds() may take before it gives up: a few thousand
// vertices times a few thousand instances is already far past any browser
// prop. sceneWork() counts them from the JSON alone, before any data is read,
// and counts every primitive and every instance as at least one step, so an
// empty POSITION accessor cannot hide a huge node or instance count.
const MAX_WORK = 20e6
// GPU instances drawn in the whole scene. Past the triangle budget anyway
// for any mesh with a triangle, and it keeps the per-instance matrices small.
const MAX_INSTANCES = 65536
// Primitive modes GLTFLoader draws: points, lines, line loop, line strip,
// triangles, triangle strip, triangle fan. Anything else makes it throw.
const MAX_MODE = 6

/**
 * Strict UTF-8 to string: refuses overlong forms, surrogates, code points
 * past U+10FFFF and cut sequences, as TextDecoder with fatal: true does.
 * @param {Uint8Array} bytes
 */
function utf8Decode(bytes) {
  const units = new Uint16Array(bytes.length)
  let n = 0
  const bad = (at) => {
    throw new Error(`the GLB JSON chunk is not valid UTF-8 (byte ${at})`)
  }
  const cont = (at, lo = 0x80, hi = 0xbf) => {
    if (at >= bytes.length || bytes[at] < lo || bytes[at] > hi) bad(at)
    return bytes[at] & 0x3f
  }
  for (let i = 0; i < bytes.length; ) {
    const a = bytes[i]
    if (a < 0x80) {
      units[n++] = a
      i++
    } else if (a >= 0xc2 && a <= 0xdf) {
      units[n++] = ((a & 0x1f) << 6) | cont(i + 1)
      i += 2
    } else if (a >= 0xe0 && a <= 0xef) {
      const lo = a === 0xe0 ? 0xa0 : 0x80
      const hi = a === 0xed ? 0x9f : 0xbf
      units[n++] = ((a & 0x0f) << 12) | (cont(i + 1, lo, hi) << 6) | cont(i + 2)
      i += 3
    } else if (a >= 0xf0 && a <= 0xf4) {
      const lo = a === 0xf0 ? 0x90 : 0x80
      const hi = a === 0xf4 ? 0x8f : 0xbf
      const code =
        (((a & 0x07) << 18) | (cont(i + 1, lo, hi) << 12) | (cont(i + 2) << 6) | cont(i + 3)) -
        0x10000
      units[n++] = 0xd800 | (code >> 10)
      units[n++] = 0xdc00 | (code & 0x3ff)
      i += 4
    } else {
      bad(i)
    }
  }
  let out = ''
  for (let i = 0; i < n; i += 0x2000) {
    out += String.fromCharCode.apply(null, units.subarray(i, Math.min(n, i + 0x2000)))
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
 * Reads a GLB and checks its structure (see validate). Throws a plain
 * message for anything broken or truncated.
 * @param {Uint8Array} bytes
 * @returns {{ json: object, bin: Uint8Array }}
 */
function parseGlb(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.byteLength < 12 || view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error('not a GLB file')
  }
  if (view.getUint32(4, true) !== 2) throw new Error('only glTF 2.0 GLB files are supported')
  const total = view.getUint32(8, true)
  if (total > bytes.byteLength) {
    throw new Error(
      `the GLB header says ${total} bytes but the file has ${bytes.byteLength}: the file is truncated`
    )
  }
  let offset = 12
  let json = null
  let bin = null
  while (offset < total) {
    if (offset + 8 > total) {
      throw new Error('a GLB chunk header is cut short: the file is truncated')
    }
    const length = view.getUint32(offset, true)
    const type = view.getUint32(offset + 4, true)
    const room = total - offset - 8
    if (length > room) {
      throw new Error(
        `a GLB chunk says ${length} bytes but only ${room} remain: the file is truncated`
      )
    }
    const chunk = bytes.subarray(offset + 8, offset + 8 + length)
    if (offset === 12 && type !== CHUNK_JSON) throw new Error('the first GLB chunk is not JSON')
    if (type === CHUNK_JSON) {
      if (json !== null) throw new Error('the GLB has two JSON chunks')
      const text = utf8Decode(chunk)
      try {
        json = JSON.parse(text)
      } catch (err) {
        throw new Error(`the GLB JSON chunk is not valid JSON (${err.message})`)
      }
      if (typeof json !== 'object' || json === null || Array.isArray(json)) {
        throw new Error('the GLB JSON chunk is not a JSON object')
      }
    } else if (type === CHUNK_BIN) {
      if (bin !== null) throw new Error('the GLB has two BIN chunks')
      bin = chunk
    }
    offset += 8 + length
  }
  if (json === null) throw new Error('GLB has no JSON chunk')
  const glb = { json, bin: bin || new Uint8Array(0) }
  validate(glb)
  return glb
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

// ---- structure -------------------------------------------------------------

const COMPONENTS = {
  5120: { size: 1, get: 'getInt8', max: 127 },
  5121: { size: 1, get: 'getUint8', max: 255 },
  5122: { size: 2, get: 'getInt16', max: 32767 },
  5123: { size: 2, get: 'getUint16', max: 65535 },
  5125: { size: 4, get: 'getUint32', max: 4294967295 },
  5126: { size: 4, get: 'getFloat32', max: 0 }
}
const TYPES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }

// An accessor with no bufferView is all zeros: cap it so a tiny file cannot
// ask for a huge allocation.
const MAX_ZERO_ELEMENTS = 1 << 22

function describeUri(uri) {
  if (typeof uri !== 'string') return 'a uri'
  if (uri.startsWith('data:')) return 'a data: URI'
  return `the external file "${uri.slice(0, 80)}"`
}

// glTF says every extension the asset uses is listed in extensionsUsed, and
// GLTFLoader only sets up the extensions listed there: a primitive with
// KHR_draco_mesh_compression that is not listed makes it throw. Walks the
// whole JSON (but not extras, which is free-form) without recursion.
function checkExtensionsListed(json, fail) {
  const used = json.extensionsUsed === undefined ? [] : json.extensionsUsed
  if (!Array.isArray(used) || !used.every((name) => typeof name === 'string')) {
    fail('"extensionsUsed" is not a list of names')
  }
  const required = json.extensionsRequired === undefined ? [] : json.extensionsRequired
  if (!Array.isArray(required) || !required.every((name) => typeof name === 'string')) {
    fail('"extensionsRequired" is not a list of names')
  }
  const listed = new Set(used)
  const stack = [[json, '']]
  while (stack.length) {
    const [value, where] = stack.pop()
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        if (typeof value[i] === 'object' && value[i] !== null) {
          stack.push([value[i], `${where}[${i}]`])
        }
      }
      continue
    }
    for (const key of Object.keys(value)) {
      const child = value[key]
      if (key === 'extras' || typeof child !== 'object' || child === null) continue
      const at = where ? `${where}.${key}` : key
      if (key === 'extensions' && !Array.isArray(child)) {
        for (const name of Object.keys(child)) {
          if (!listed.has(name)) {
            fail(`${at} has ${name}, which "extensionsUsed" does not list`)
          }
        }
      }
      stack.push([child, at])
    }
  }
}

/**
 * Checks what the rest of this file relies on: arrays where glTF says arrays,
 * indices in range, buffer views inside the BIN chunk, everything embedded,
 * and nodes that form a forest (no cycles, one parent each). Throws a plain
 * message on the first problem.
 * @param {{ json: object, bin: Uint8Array }} glb
 */
function validate({ json, bin }) {
  const fail = (message) => {
    throw new Error(message)
  }
  const lists = {}
  const list = (key) => {
    if (lists[key]) return lists[key]
    const value = json[key] === undefined ? [] : json[key]
    if (!Array.isArray(value)) fail(`"${key}" is not a list`)
    for (let i = 0; i < value.length; i++) {
      if (typeof value[i] !== 'object' || value[i] === null || Array.isArray(value[i])) {
        fail(`${key}[${i}] is not an object`)
      }
    }
    lists[key] = value
    return value
  }
  const index = (value, key, where) => {
    if (!Number.isInteger(value) || value < 0 || value >= list(key).length) {
      fail(`${where} points to ${key}[${value}], which does not exist`)
    }
  }
  const count = (value, where) => {
    if (!Number.isInteger(value) || value < 0) fail(`${where} is not a whole number`)
  }
  const numbers = (value, length, where) => {
    if (
      !Array.isArray(value) ||
      value.length !== length ||
      !value.every((v) => typeof v === 'number' && Number.isFinite(v))
    ) {
      fail(`${where} is not ${length} finite numbers`)
    }
  }

  const buffers = list('buffers')
  for (let i = 0; i < buffers.length; i++) {
    const buffer = buffers[i]
    if (buffer.uri !== undefined) {
      fail(
        `buffer ${i} points to ${describeUri(buffer.uri)}: the viewer and the build only serve ` +
          'the GLB itself, so export with everything embedded in it'
      )
    }
    if (i > 0) fail(`buffer ${i} has no data: a GLB only has its own binary chunk`)
    count(buffer.byteLength, `buffers[${i}].byteLength`)
    if (buffer.byteLength > bin.length) {
      fail(
        `buffers[0] says ${buffer.byteLength} bytes but the BIN chunk has ${bin.length}: ` +
          'the file is truncated'
      )
    }
  }
  const bufferViews = list('bufferViews')
  for (let i = 0; i < bufferViews.length; i++) {
    const view = bufferViews[i]
    const where = `bufferViews[${i}]`
    index(view.buffer, 'buffers', where)
    count(view.byteOffset || 0, `${where}.byteOffset`)
    count(view.byteLength, `${where}.byteLength`)
    if ((view.byteOffset || 0) + view.byteLength > buffers[view.buffer].byteLength) {
      fail(`${where} runs past the end of its buffer: the file is truncated`)
    }
    if (view.byteStride !== undefined) {
      count(view.byteStride, `${where}.byteStride`)
      if (view.byteStride < 4 || view.byteStride > 252) fail(`${where}.byteStride is out of range`)
    }
  }
  const accessors = list('accessors')
  for (let i = 0; i < accessors.length; i++) {
    const accessor = accessors[i]
    const where = `accessors[${i}]`
    if (!COMPONENTS[accessor.componentType]) fail(`${where} has an unknown componentType`)
    if (!TYPES[accessor.type]) fail(`${where} has an unknown type`)
    count(accessor.count, `${where}.count`)
    count(accessor.byteOffset || 0, `${where}.byteOffset`)
    if (accessor.bufferView !== undefined) index(accessor.bufferView, 'bufferViews', where)
    if (accessor.sparse !== undefined) {
      const sparse = accessor.sparse
      if (typeof sparse !== 'object' || sparse === null) fail(`${where}.sparse is not an object`)
      count(sparse.count, `${where}.sparse.count`)
      if (!sparse.indices || !sparse.values) fail(`${where}.sparse is incomplete`)
      index(sparse.indices.bufferView, 'bufferViews', `${where}.sparse.indices`)
      index(sparse.values.bufferView, 'bufferViews', `${where}.sparse.values`)
      if (![5121, 5123, 5125].includes(sparse.indices.componentType)) {
        fail(`${where}.sparse.indices has an invalid componentType`)
      }
    }
  }
  const images = list('images')
  for (let i = 0; i < images.length; i++) {
    const image = images[i]
    if (image.uri !== undefined) {
      fail(
        `image ${i} points to ${describeUri(image.uri)}: the viewer and the build only serve ` +
          'the GLB itself, and its size cannot be checked; export with the textures embedded'
      )
    }
    index(image.bufferView, 'bufferViews', `images[${i}]`)
  }
  const meshes = list('meshes')
  for (let i = 0; i < meshes.length; i++) {
    const primitives = meshes[i].primitives
    if (!Array.isArray(primitives) || primitives.length === 0) {
      fail(`meshes[${i}] has no primitives`)
    }
    for (let p = 0; p < primitives.length; p++) {
      const primitive = primitives[p]
      const where = `meshes[${i}].primitives[${p}]`
      if (typeof primitive !== 'object' || primitive === null) fail(`${where} is not an object`)
      if (typeof primitive.attributes !== 'object' || primitive.attributes === null) {
        fail(`${where} has no attributes`)
      }
      index(primitive.attributes.POSITION, 'accessors', `${where}.POSITION`)
      for (const key of ['JOINTS_0', 'WEIGHTS_0']) {
        if (primitive.attributes[key] !== undefined) {
          index(primitive.attributes[key], 'accessors', `${where}.${key}`)
        }
      }
      if (primitive.indices !== undefined) index(primitive.indices, 'accessors', where)
      if (
        primitive.mode !== undefined &&
        !(Number.isInteger(primitive.mode) && primitive.mode >= 0 && primitive.mode <= MAX_MODE)
      ) {
        fail(
          `${where}.mode is ${JSON.stringify(primitive.mode)}, not a glTF primitive mode (0 to 6)`
        )
      }
    }
  }
  const skins = list('skins')
  for (let i = 0; i < skins.length; i++) {
    const skin = skins[i]
    if (!Array.isArray(skin.joints)) fail(`skins[${i}] has no joints`)
    for (const joint of skin.joints) index(joint, 'nodes', `skins[${i}]`)
    if (skin.inverseBindMatrices !== undefined) {
      index(skin.inverseBindMatrices, 'accessors', `skins[${i}]`)
    }
  }
  const nodes = list('nodes')
  const parent = new Array(nodes.length).fill(-1)
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    const where = `nodes[${i}]`
    if (node.mesh !== undefined) index(node.mesh, 'meshes', where)
    if (node.skin !== undefined) index(node.skin, 'skins', where)
    if (node.matrix !== undefined) numbers(node.matrix, 16, `${where}.matrix`)
    if (node.translation !== undefined) numbers(node.translation, 3, `${where}.translation`)
    if (node.rotation !== undefined) numbers(node.rotation, 4, `${where}.rotation`)
    if (node.scale !== undefined) numbers(node.scale, 3, `${where}.scale`)
    if (node.children !== undefined) {
      if (!Array.isArray(node.children)) fail(`${where}.children is not a list`)
      for (const child of node.children) {
        index(child, 'nodes', where)
        if (parent[child] !== -1 || child === i) {
          fail(`node ${child} has more than one parent: glTF nodes must form a tree`)
        }
        parent[child] = i
      }
    }
    const instancing = node.extensions && node.extensions.EXT_mesh_gpu_instancing
    if (instancing) {
      const attributes = instancing.attributes || {}
      let instances = null
      for (const key of ['TRANSLATION', 'ROTATION', 'SCALE']) {
        if (attributes[key] !== undefined) {
          index(attributes[key], 'accessors', `${where} instancing ${key}`)
          const n = accessors[attributes[key]].count
          if (instances !== null && n !== instances) {
            fail(`${where}: EXT_mesh_gpu_instancing attributes have different counts`)
          }
          instances = n
        }
      }
      if (instances > MAX_INSTANCES) {
        fail(`${where} draws ${instances} GPU instances, over ${MAX_INSTANCES}`)
      }
    }
  }
  checkExtensionsListed(json, fail)
  // With one parent each, the nodes form a forest unless some loop back on
  // themselves; a walk from the parentless nodes reaches every node of a
  // forest exactly once, so whatever it misses sits on a cycle.
  let reached = 0
  const stack = []
  for (let i = 0; i < nodes.length; i++) if (parent[i] === -1) stack.push(i)
  while (stack.length) {
    const i = stack.pop()
    reached++
    for (const child of nodes[i].children || []) stack.push(child)
  }
  if (reached !== nodes.length) fail('the node graph has a cycle')

  const scenes = list('scenes')
  if (json.scene !== undefined) index(json.scene, 'scenes', 'scene')
  for (let i = 0; i < scenes.length; i++) {
    const roots = scenes[i].nodes || []
    if (!Array.isArray(roots)) fail(`scenes[${i}].nodes is not a list`)
    for (const root of roots) {
      index(root, 'nodes', `scenes[${i}]`)
      if (parent[root] !== -1) fail(`scenes[${i}] lists node ${root}, which has a parent`)
    }
  }
  return parent
}

// ---- data ------------------------------------------------------------------

// count elements of n components each, starting byteOffset into bufferView.
function readElements(glb, viewIndex, byteOffset, count, n, componentType, normalized, where) {
  const component = COMPONENTS[componentType]
  const view = glb.json.bufferViews[viewIndex]
  const element = component.size * n
  const stride = view.byteStride || element
  if (stride < element) throw new Error(`${where}: its bufferView stride is too small`)
  if (count === 0) return new Float64Array(0)
  if (byteOffset + stride * (count - 1) + element > view.byteLength) {
    throw new Error(`${where} runs past the end of its bufferView: the file is truncated`)
  }
  const data = new DataView(
    glb.bin.buffer,
    glb.bin.byteOffset + (view.byteOffset || 0) + byteOffset,
    stride * (count - 1) + element
  )
  const out = new Float64Array(count * n)
  const scale = normalized && component.max ? component.max : 0
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < n; c++) {
      const value = data[component.get](i * stride + c * component.size, true)
      out[i * n + c] = scale ? Math.max(value / scale, -1) : value
    }
  }
  return out
}

/**
 * An accessor's values as numbers, with normalized integer types (as
 * KHR_mesh_quantization allows) mapped to -1..1 or 0..1, strides and sparse
 * substitutions applied.
 * @returns {{ values: Float64Array, n: number, count: number }}
 */
function readAccessor(glb, index) {
  const accessor = glb.json.accessors[index]
  const where = `accessors[${index}]`
  const n = TYPES[accessor.type]
  const normalized = accessor.normalized === true
  let values
  if (accessor.bufferView !== undefined) {
    values = readElements(
      glb,
      accessor.bufferView,
      accessor.byteOffset || 0,
      accessor.count,
      n,
      accessor.componentType,
      normalized,
      where
    )
  } else {
    if (accessor.count * n > MAX_ZERO_ELEMENTS) throw new Error(`${where} is too large`)
    values = new Float64Array(accessor.count * n)
  }
  const sparse = accessor.sparse
  if (sparse && sparse.count > 0) {
    if (sparse.count > accessor.count) throw new Error(`${where}.sparse has too many entries`)
    const indices = readElements(
      glb,
      sparse.indices.bufferView,
      sparse.indices.byteOffset || 0,
      sparse.count,
      1,
      sparse.indices.componentType,
      false,
      `${where}.sparse.indices`
    )
    const replace = readElements(
      glb,
      sparse.values.bufferView,
      sparse.values.byteOffset || 0,
      sparse.count,
      n,
      accessor.componentType,
      normalized,
      `${where}.sparse.values`
    )
    for (let i = 0; i < sparse.count; i++) {
      const at = indices[i]
      if (at >= accessor.count) throw new Error(`${where}.sparse points past the accessor`)
      for (let c = 0; c < n; c++) values[at * n + c] = replace[i * n + c]
    }
  }
  return { values, n, count: accessor.count }
}

// ---- transforms ------------------------------------------------------------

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

function compose([tx, ty, tz], [x, y, z, w], [sx, sy, sz]) {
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

function localMatrix(node) {
  if (node.matrix) return node.matrix.slice()
  return compose(
    node.translation || [0, 0, 0],
    node.rotation || [0, 0, 0, 1],
    node.scale || [1, 1, 1]
  )
}

// World matrices of every node, parents first, without recursion.
function worldMatrices(json) {
  const nodes = json.nodes || []
  const world = new Array(nodes.length)
  const isChild = new Array(nodes.length).fill(false)
  for (const node of nodes) for (const child of node.children || []) isChild[child] = true
  const stack = []
  for (let i = 0; i < nodes.length; i++) {
    if (!isChild[i]) stack.push([i, IDENTITY])
  }
  while (stack.length) {
    const [i, parent] = stack.pop()
    world[i] = multiply(parent, localMatrix(nodes[i]))
    for (const child of nodes[i].children || []) stack.push([child, world[i]])
  }
  return world
}

function sceneRoots(json) {
  const scene = json.scenes && json.scenes[json.scene || 0]
  if (scene && scene.nodes) return [...new Set(scene.nodes)]
  const children = new Set()
  for (const node of json.nodes || []) for (const child of node.children || []) children.add(child)
  return (json.nodes || []).map((_, i) => i).filter((i) => !children.has(i))
}

// Every node the scene shows, each once (validate made the nodes a forest).
function sceneNodes(json) {
  const out = []
  const stack = sceneRoots(json)
  while (stack.length) {
    const i = stack.pop()
    out.push(i)
    for (const child of json.nodes[i].children || []) stack.push(child)
  }
  return out
}

// EXT_mesh_gpu_instancing: one matrix per instance, or one identity.
// readAccessor(glb, i), or a cached copy of it.
function instanceMatrices(node, readAccessor) {
  const instancing = node.extensions && node.extensions.EXT_mesh_gpu_instancing
  if (!instancing) return [IDENTITY]
  const attributes = instancing.attributes || {}
  const read = (key) => (attributes[key] === undefined ? null : readAccessor(attributes[key]))
  const t = read('TRANSLATION')
  const r = read('ROTATION')
  const s = read('SCALE')
  const counts = [t, r, s].filter(Boolean).map((a) => a.count)
  if (counts.length === 0) return [IDENTITY]
  const count = counts[0]
  if (!counts.every((c) => c === count)) {
    throw new Error('EXT_mesh_gpu_instancing attributes have different counts')
  }
  const out = []
  for (let i = 0; i < count; i++) {
    out.push(
      compose(
        t ? Array.from(t.values.subarray(i * 3, i * 3 + 3)) : [0, 0, 0],
        r ? Array.from(r.values.subarray(i * 4, i * 4 + 4)) : [0, 0, 0, 1],
        s ? Array.from(s.values.subarray(i * 3, i * 3 + 3)) : [1, 1, 1]
      )
    )
  }
  return out
}

function instanceCount(json, node) {
  const instancing = node.extensions && node.extensions.EXT_mesh_gpu_instancing
  if (!instancing) return 1
  const attributes = instancing.attributes || {}
  for (const key of ['TRANSLATION', 'ROTATION', 'SCALE']) {
    if (attributes[key] !== undefined) return json.accessors[attributes[key]].count
  }
  return 1
}

/**
 * Counts, from the JSON alone, the steps bounds() would take, and throws
 * before any data is read when they pass MAX_WORK or the scene draws more
 * than MAX_INSTANCES instances. Each mesh is costed once, so a scene of many
 * nodes sharing a mesh of many primitives is O(nodes + primitives) here.
 * Every primitive, instance, joint and accessor read counts as at least one
 * step, so empty accessors cannot hide the size of the graph.
 * @param {object} json   checked by validate
 */
function sceneWork(json) {
  const accessors = json.accessors || []
  const meshCost = new Map()
  const skinnedCost = new Map()
  const cost = (mesh, skinned) => {
    const cache = skinned ? skinnedCost : meshCost
    if (cache.has(mesh)) return cache.get(mesh)
    let sum = 0
    for (const primitive of json.meshes[mesh].primitives) {
      const a = primitive.attributes
      sum += Math.max(1, accessors[a.POSITION].count)
      if (skinned && a.JOINTS_0 !== undefined && a.WEIGHTS_0 !== undefined) {
        sum += accessors[a.JOINTS_0].count + accessors[a.WEIGHTS_0].count
      }
    }
    cache.set(mesh, sum)
    return sum
  }
  const skinsSeen = new Set()
  let work = 0
  let instances = 0
  for (const index of sceneNodes(json)) {
    const node = json.nodes[index]
    if (node.mesh === undefined) continue
    const copies = instanceCount(json, node)
    instances += copies
    if (instances > MAX_INSTANCES) {
      throw new Error(`the scene draws more than ${MAX_INSTANCES} mesh instances`)
    }
    const skin = node.skin !== undefined ? json.skins[node.skin] : null
    if (skin) {
      // bounds() builds each skin's joint matrices once, for every node
      // that uses it; a matrix product is worth a few vertex transforms.
      if (!skinsSeen.has(node.skin)) {
        skinsSeen.add(node.skin)
        const inverse = skin.inverseBindMatrices
        work += 8 * skin.joints.length + (inverse !== undefined ? accessors[inverse].count : 0)
      }
      work += 1 + cost(node.mesh, true)
    } else {
      // The instancing accessors are read, and one matrix built per copy.
      work += 1 + copies * (1 + cost(node.mesh, false))
    }
    if (work > MAX_WORK) throw new Error('too many vertices times instances to measure')
  }
}

/**
 * World-space bounding box of what the scene shows, from the vertex
 * positions themselves: node transforms (rotations included), quantized or
 * sparse POSITION accessors, GPU instances, and for skinned meshes the joints
 * and inverse bind matrices instead of the mesh node's own transform, as
 * glTF says.
 * @param {{ json: object, bin: Uint8Array }} glb
 */
function bounds(glb) {
  validate(glb)
  const { json } = glb
  sceneWork(json)
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const world = worldMatrices(json)
  // Each accessor is read once, however many nodes share it.
  const cache = new Map()
  const read = (i) => {
    if (!cache.has(i)) cache.set(i, readAccessor(glb, i))
    return cache.get(i)
  }
  // Joint matrices depend on the skin, not on the node that uses it.
  const skinJoints = new Map()
  let any = false
  const add = (m, values, i) => {
    const x = values[i]
    const y = values[i + 1]
    const z = values[i + 2]
    for (let r = 0; r < 3; r++) {
      const v = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]
      if (v < min[r]) min[r] = v
      if (v > max[r]) max[r] = v
      if (Number.isNaN(v)) min[r] = NaN
    }
    any = true
  }
  for (const index of sceneNodes(json)) {
    const node = json.nodes[index]
    if (node.mesh === undefined) continue
    const skin = node.skin !== undefined ? json.skins[node.skin] : null
    let joints = null
    if (skin && skinJoints.has(node.skin)) {
      joints = skinJoints.get(node.skin)
    } else if (skin) {
      const inverse = skin.inverseBindMatrices !== undefined ? read(skin.inverseBindMatrices) : null
      if (inverse && (inverse.n !== 16 || inverse.count < skin.joints.length)) {
        throw new Error(`skin ${node.skin} has too few inverse bind matrices`)
      }
      joints = skin.joints.map((joint, j) =>
        multiply(
          world[joint],
          inverse ? Array.from(inverse.values.subarray(j * 16, j * 16 + 16)) : IDENTITY
        )
      )
      skinJoints.set(node.skin, joints)
    }
    const instances = skin
      ? [IDENTITY]
      : instanceMatrices(node, read).map((m) => multiply(world[index], m))
    for (const primitive of json.meshes[node.mesh].primitives) {
      const key = primitive.attributes.POSITION
      const { values, count, n } = read(key)
      if (n !== 3) throw new Error(`accessors[${key}] (POSITION) is not VEC3`)
      const skinned =
        joints &&
        primitive.attributes.JOINTS_0 !== undefined &&
        primitive.attributes.WEIGHTS_0 !== undefined
      if (!skinned) {
        for (const m of instances) for (let i = 0; i < count; i++) add(m, values, i * 3)
        continue
      }
      const jointIds = read(primitive.attributes.JOINTS_0)
      const weights = read(primitive.attributes.WEIGHTS_0)
      if (jointIds.count < count || weights.count < count || jointIds.n !== 4 || weights.n !== 4) {
        throw new Error('a skinned primitive has too few joints or weights')
      }
      for (let i = 0; i < count; i++) {
        const w = Array.from(weights.values.subarray(i * 4, i * 4 + 4))
        let sum = w[0] + w[1] + w[2] + w[3]
        // GLTFLoader normalises skin weights; all zero becomes (1, 0, 0, 0).
        if (!(sum > 0)) {
          w[0] = 1
          w[1] = w[2] = w[3] = 0
          sum = 1
        }
        const m = new Array(16).fill(0)
        for (let k = 0; k < 4; k++) {
          if (!w[k]) continue
          const joint = joints[jointIds.values[i * 4 + k]]
          if (!joint) throw new Error('a skinned vertex points to a joint the skin does not have')
          for (let e = 0; e < 16; e++) m[e] += (w[k] / sum) * joint[e]
        }
        add(m, values, i * 3)
      }
    }
  }
  if (!any) throw new Error('the GLB has no mesh in its scene')
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]]
  if (![...min, ...max, ...size].every(Number.isFinite)) {
    throw new Error(
      "the model's size is not a finite number (NaN or Infinity in its positions or transforms)"
    )
  }
  return { min, max, size }
}

// ---- images ----------------------------------------------------------------

// Width and height from a PNG, JPEG, WebP or KTX2 header, or null.
function imageSize(bytes) {
  const be32 = (i) =>
    ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0
  const le32 = (i) =>
    (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0
  const ascii = (i, text) => text.split('').every((c, k) => bytes[i + k] === c.charCodeAt(0))
  // PNG: signature, then the IHDR chunk with width and height.
  if (bytes.length >= 24 && bytes[0] === 0x89 && ascii(1, 'PNG\r\n\x1a\n') && ascii(12, 'IHDR')) {
    return [be32(16), be32(20)]
  }
  // JPEG: walk the segments to the first start-of-frame. A marker may be
  // preceded by any number of 0xFF fill bytes, and some markers have no length.
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2
    while (i < bytes.length) {
      if (bytes[i] !== 0xff) return null
      while (i < bytes.length && bytes[i] === 0xff) i++
      if (i >= bytes.length) return null
      const marker = bytes[i++]
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue
      if (marker === 0xd9 || marker === 0xda) return null
      if (i + 2 > bytes.length) return null
      const length = (bytes[i] << 8) | bytes[i + 1]
      if (length < 2) return null
      const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
      if (frame) {
        if (i + 7 > bytes.length) return null
        return [(bytes[i + 5] << 8) | bytes[i + 6], (bytes[i + 3] << 8) | bytes[i + 4]]
      }
      i += length
    }
    return null
  }
  // WebP: RIFF....WEBP and a VP8, VP8L or VP8X chunk.
  if (bytes.length >= 30 && ascii(0, 'RIFF') && ascii(8, 'WEBP')) {
    if (ascii(12, 'VP8 ')) {
      return [(bytes[26] | (bytes[27] << 8)) & 0x3fff, (bytes[28] | (bytes[29] << 8)) & 0x3fff]
    }
    if (ascii(12, 'VP8L') && bytes[20] === 0x2f) {
      const bits = le32(21)
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]
    }
    if (ascii(12, 'VP8X')) {
      return [
        (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1,
        (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1
      ]
    }
    return null
  }
  // KTX2: identifier, then pixelWidth and pixelHeight.
  if (bytes.length >= 28 && bytes[0] === 0xab && ascii(1, 'KTX 20') && bytes[7] === 0xbb) {
    return [le32(20), le32(24)]
  }
  return null
}

// ---- inspect and checks ----------------------------------------------------

function primitiveTriangles(json, primitive) {
  const mode = primitive.mode === undefined ? 4 : primitive.mode
  const count =
    primitive.indices !== undefined
      ? json.accessors[primitive.indices].count
      : json.accessors[primitive.attributes.POSITION].count
  if (mode === 4) return Math.floor(count / 3)
  if (mode === 5 || mode === 6) return Math.max(0, count - 2)
  return 0
}

/**
 * @param {{ json: object, bin: Uint8Array }} glb
 */
function inspect(glb) {
  validate(glb)
  const { json, bin } = glb
  sceneWork(json)
  // Triangles drawn: each node that shows a mesh, times its GPU instances.
  // Each mesh is counted once, however many nodes show it.
  const meshTriangles = new Map()
  let triangles = 0
  let instances = 0
  for (const index of sceneNodes(json)) {
    const node = json.nodes[index]
    if (node.mesh === undefined) continue
    const copies = instanceCount(json, node)
    instances += copies
    if (!meshTriangles.has(node.mesh)) {
      let sum = 0
      for (const primitive of json.meshes[node.mesh].primitives) {
        sum += primitiveTriangles(json, primitive)
      }
      meshTriangles.set(node.mesh, sum)
    }
    triangles += meshTriangles.get(node.mesh) * copies
  }
  const textures = (json.images || []).map((image, index) => {
    const view = json.bufferViews[image.bufferView]
    const start = view.byteOffset || 0
    return {
      index,
      mimeType: image.mimeType || null,
      size: imageSize(bin.subarray(start, start + view.byteLength))
    }
  })
  return {
    triangles,
    instances,
    meshes: (json.meshes || []).length,
    skins: (json.skins || []).length,
    animations: (json.animations || []).length,
    textures,
    extensionsRequired: Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [],
    extensionsUsed: Array.isArray(json.extensionsUsed) ? json.extensionsUsed : [],
    bounds: bounds(glb)
  }
}

const flagOf = (gate) => '--' + gate.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())

/**
 * Which tools a model went through, checked against TOOLS.
 * @param {{ image: string, model: string, retopo: string, refine?: string, texture?: string }} tools
 * @param {{ allowFlux?: boolean, allowForge?: boolean, allowQwen?: boolean, allowPixal3d?: boolean }} [allow]
 * @returns {{ ok: boolean, problems: string[], notes: string[] }}
 */
function checkTools(tools, allow = {}) {
  const problems = []
  const notes = []
  for (const stage of STAGES) {
    const name = tools[stage] === undefined && TOOLS[stage].none ? 'none' : tools[stage]
    const entry = Object.prototype.hasOwnProperty.call(TOOLS[stage], name)
      ? TOOLS[stage][name]
      : null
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
          (entry.gate ? ` (pass ${flagOf(entry.gate)} only after checking that licence)` : '')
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
  const maxTriangles = budget.triangles || BUDGET.triangles
  const maxTexture = budget.texture || BUDGET.texture
  for (const ext of info.extensionsRequired) {
    if (!SUPPORTED.includes(ext)) problems.push(`requires ${ext}, which the page cannot decode`)
  }
  for (const ext of info.extensionsUsed) {
    if (NEEDS_DECODER.includes(ext) && !info.extensionsRequired.includes(ext)) {
      problems.push(`uses ${ext}, which the page cannot decode: export without compression`)
    }
  }
  if (info.skins || info.animations) {
    warnings.push(
      'has a skin or animations: Spellcast3D props are static; rig characters with Tripo'
    )
  }
  if (info.triangles > maxTriangles) {
    problems.push(
      `${info.triangles} triangles, over the ${maxTriangles} budget: retopologise lower`
    )
  }
  for (const texture of info.textures) {
    if (!texture.size) {
      problems.push(
        `image ${texture.index} (${texture.mimeType || 'no type'}): its size cannot be read, ` +
          'so it cannot be checked against the budget: export PNG or JPEG textures'
      )
      continue
    }
    const side = Math.max(...texture.size)
    if (side > maxTexture) {
      problems.push(`a ${side} px texture, over ${maxTexture} px: export smaller`)
    }
  }
  const size = info.bounds.size
  if (!size.every(Number.isFinite)) problems.push("the model's size is not a finite number")
  else if (!(size[1] > 0)) problems.push('the model has no height (flat along y, or empty)')
  return { ok: problems.length === 0, problems, warnings }
}

/**
 * --height as typed: a finite number of metres above 0 and at most
 * MAX_HEIGHT. Number('1e400') is Infinity and Number('abc') NaN: both throw.
 * @param {string} text
 */
function parseHeight(text) {
  const height = typeof text === 'string' && text.trim() !== '' ? Number(text) : NaN
  if (!(Number.isFinite(height) && height > 0 && height <= MAX_HEIGHT)) {
    throw new Error(
      `--height must be a number of metres above 0 and at most ${MAX_HEIGHT} (got "${text}")`
    )
  }
  return height
}

/**
 * Wraps the scene's root nodes in one new root that turns the model by yaw
 * degrees about +y, scales it to height metres and stands it centred on
 * y = 0, measured from the vertices. The vertices are not touched.
 * @param {{ json: object, bin: Uint8Array }} glb   glb.json is modified in place
 * @param {{ height: number, yaw?: number, name?: string }} options
 * @returns {object} glb.json
 */
function normalize(glb, { height, yaw = 0, name = 'spellcast3d-root' }) {
  if (
    !(typeof height === 'number' && Number.isFinite(height) && height > 0 && height <= MAX_HEIGHT)
  ) {
    throw new Error(`height must be a number of metres above 0 and at most ${MAX_HEIGHT}`)
  }
  if (!(typeof yaw === 'number' && Number.isFinite(yaw))) {
    throw new Error('yaw must be a finite number of degrees')
  }
  const { json } = glb
  const box = bounds(glb)
  if (!(box.size[1] > 0)) throw new Error('the model has no height (flat along y, or empty)')
  const scale = height / box.size[1]
  if (!(Number.isFinite(scale) && scale > 0)) throw new Error('the model is too small to scale')
  const angle = (yaw * Math.PI) / 180
  const roots = sceneRoots(json)
  const root = { name, children: roots, scale: [scale, scale, scale] }
  if (yaw) root.rotation = [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]
  if (!json.nodes) json.nodes = []
  json.nodes.push(root)
  const index = json.nodes.length - 1
  if (!json.scenes) json.scenes = [{ nodes: [] }]
  json.scenes[json.scene || 0].nodes = [index]
  // The new root is the top of the scene, so a translation moves the whole
  // box by exactly that much.
  const placed = bounds(glb)
  root.translation = [
    -(placed.min[0] + placed.max[0]) / 2,
    -placed.min[1],
    -(placed.min[2] + placed.max[2]) / 2
  ].map((v) => (Math.abs(v) < 1e-9 ? 0 : v))
  return json
}

module.exports = {
  NAME,
  MAX_HEIGHT,
  CLEARED,
  TOOLS,
  STAGES,
  BUDGET,
  parseGlb,
  writeGlb,
  validate,
  utf8Decode,
  readAccessor,
  inspect,
  bounds,
  imageSize,
  checkTools,
  checkModel,
  parseHeight,
  normalize
}
