const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file))
const plants = read('scripts/tripo-plantas.js').toString()

// El nombre en el codigo y en el archivo de cada forma (NAMES en tripo-plantas.js).
const NAMES = Object.fromEntries(
  [...plants.match(/const NAMES = \{([^}]+)\}/)[1].matchAll(/(\w+): '([\w-]+)'/g)].map((m) =>
    m.slice(1)
  )
)

function readPlants() {
  const data = read(plants.match(/PLANTS_FILE = '([^']+)'/)[1])
  const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString())
  const shapes = json.meshes.map(({ name, primitives }) => [
    name,
    { primitives, faces: json.accessors[primitives[0].indices].count / 3 }
  ])
  return { bytes: data.length, json, shapes: Object.fromEntries(shapes) }
}

test('the painted plants file holds every shape the page asks for', (t) => {
  const { json, shapes, bytes } = readPlants()
  t.is(Object.keys(NAMES).length, 16)
  t.alike(Object.keys(shapes).sort(), Object.values(NAMES).sort())
  for (const [name, { primitives }] of Object.entries(shapes)) {
    const own = Object.keys(primitives[0].attributes).sort()
    t.is(primitives.length, 1, `${name} es una sola malla`)
    t.alike(own, ['COLOR_0', 'NORMAL', 'POSITION', 'TEXCOORD_0', '_TINT'], name)
  }
  t.is(json.materials.length, 1, 'todas comparten la pintura')
  t.alike(
    json.images.map((image) => image.mimeType),
    ['image/webp']
  )
  t.ok(bytes < 600 * 1024, 'baja antes que el primer mapa')
})

test('the lighter plants really are lighter', (t) => {
  const { shapes } = readPlants()
  const faces = (key) => shapes[NAMES[key]].faces
  const table = plants.match(/const LIGHTER = \{([^}]+)\}/)[1]
  const rows = [...table.matchAll(/(\w+): \[([^\]]+)\]/g)]
  t.is(rows.length, 4)
  for (const [, key, list] of rows) {
    const steps = [key, ...[...list.matchAll(/'(\w+)'/g)].map((m) => m[1])].map(faces)
    for (let i = 1; i < steps.length; i++) {
      t.ok(steps[i] <= steps[i - 1] * 0.45, `${key}: ${steps.join(' > ')}`)
    }
  }
  // Un bosque entero, que antes iba con robles de 92 caras.
  t.ok(faces('midOak') <= 110)
  t.ok(faces('farOak') <= 40)
})

test('leaving a map keeps the plants, that every map shares', (t) => {
  const world = read('scripts/tripo-mundo.js').toString()
  t.ok(world.includes('if (own(node.geometry)) node.geometry.dispose()'))
  t.ok(world.includes('if (own(mat.map) && mat.map !== atlas) mat.map.dispose()'))
  t.ok(plants.includes('painted = shared(kit)'))
  t.ok(plants.includes('simple = shared({'))
})

test('the viewer, the site and the page carry the plants', (t) => {
  const viewer = read('scripts/tripo-viewer.js').toString()
  t.ok(viewer.includes("'plantas.js': path.join(__dirname, 'tripo-plantas.js')"))
  t.ok(viewer.includes('NATURALEZA_FILE.test('))
  t.ok(read('scripts/build-web.js').toString().includes('write(`assets/naturaleza/${name}`'))
  const page = read('scripts/tripo-heroe.html').toString()
  t.ok(page.includes('plantsReady.then(() => findMap(id))'), 'antes que el primer mapa')
})
