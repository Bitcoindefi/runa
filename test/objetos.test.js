const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file))
const text = (file) => read(file).toString()
const PLACES = ['campamento', 'cripta', 'pradera'].map((name) => text(`scripts/tripo-${name}.js`))

function readObjects() {
  const data = read(text('scripts/tripo-objetos.js').match(/OBJECTS_FILE = '([^']+)'/)[1])
  const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString())
  return { bytes: data.length, json }
}

// Los nombres que piden los lugares: los de prop('...') y los que eligen entre dos.
function asked() {
  const names = new Set()
  for (const code of PLACES) {
    for (const [, args] of code.matchAll(/\b(?:prop|tent)\(([^{(]+)/g)) {
      for (const [, name] of args.matchAll(/'([a-z-]+)'/g)) names.add(name)
    }
    for (const [, list] of code.matchAll(/banners: \[([^\]]*)\]/g)) {
      for (const [, name] of list.matchAll(/'([a-z-]+)'/g)) names.add(name)
    }
  }
  return [...names].sort()
}

test('the painted objects file holds exactly what the places ask for', (t) => {
  const { json, bytes } = readObjects()
  t.alike(json.meshes.map((mesh) => mesh.name).sort(), asked())
  t.alike(json.nodes.map((node) => node.name).sort(), asked(), 'la pagina los busca por el nodo')
  for (const { name, primitives } of json.meshes) {
    const own = Object.keys(primitives[0].attributes).sort()
    t.is(primitives.length, 1, `${name} es una sola malla`)
    t.alike(own, ['NORMAL', 'POSITION', 'TEXCOORD_0', '_TINT'], name)
    const faces = json.accessors[primitives[0].indices].count / 3
    t.ok(faces <= 1700, `${name}: ${faces}`)
  }
  for (const node of json.nodes) {
    t.absent(
      node.matrix || node.translation || node.rotation || node.scale,
      `${node.name} en su eje`
    )
  }
  t.is(json.materials.length, 1, 'todos comparten la pintura')
  t.alike(
    json.images.map((image) => image.mimeType),
    ['image/webp']
  )
  t.ok(bytes < 1200 * 1024)
})

test('leaving a place keeps the objects, that every place shares', (t) => {
  const code = text('scripts/tripo-objetos.js')
  t.ok(code.includes('geometry.userData.shared = true'))
  t.ok(code.includes('kit.map.userData.shared = true'))
  t.ok(code.includes('file.catch(() => (file = null))'), 'si falla, se pide otra vez')
})

test('the viewer and the site carry the objects and the paint', (t) => {
  const viewer = text('scripts/tripo-viewer.js')
  for (const name of ['objetos', 'pintura']) {
    t.ok(viewer.includes(`'${name}.js': path.join(__dirname, 'tripo-${name}.js')`), name)
  }
  t.ok(text('scripts/build-web.js').includes('write(`assets/naturaleza/${name}`'))
})

test('only the open ground leaves out the rubble slabs', (t) => {
  t.ok(text('scripts/tripo-mundo.js').includes("if (data.bare) skip.add('rubble')"))
  const all = ['pradera.js', 'lugares.mjs'].map((name) => text('scripts/tripo-' + name)).join('\n')
  t.is(all.split('bare: true').length - 1, 2, 'la pradera y los campamentos')
})
