const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')

const read = (file) => fs.readFileSync(path.join(__dirname, '..', 'scripts', file)).toString()
const paint = read('tripo-pintura.js')

test('every painted material has a size and a drawing', (t) => {
  const kinds = [...paint.match(/MATERIAL = \{([^}]+)\}/)[1].matchAll(/(\w+): (\d+)/g)]
  t.alike(
    kinds.map((m) => Number(m[2])),
    kinds.map((_, i) => i),
    'numerados de corrido: el shader los compara en orden'
  )
  const sizes = paint.match(/const MEDIDA = \[([\s\S]*?)\n\]/)[1].match(/\[[^\]]+\]/g)
  t.is(sizes.length, kinds.length)
  const names = kinds.map((m) => m[1])
  for (const file of ['mundo', 'pradera', 'campamento', 'cripta', 'tiendas']) {
    const code = read(`tripo-${file}.js`)
    const used = [...code.matchAll(/\bMATERIAL\.(\w+)|\b(?:esDe|paintedMaterial)\('(\w+)'/g)].map(
      (m) => m[1] || m[2]
    )
    for (const name of new Set(used)) t.ok(names.includes(name), `${file}: ${name}`)
  }
})

test('the houses, the windows and the signs are painted, and walls still open up', (t) => {
  const world = read('tripo-mundo.js')
  t.ok(/conPintura\(shader\)\s+seeThrough\(shader\)/.test(world))
  t.ok(world.includes('conPintura(shader, { piso: false })'))
  t.ok(world.includes('if (spec.board) conPintura(shader)'))
  t.ok(world.includes("g.setAttribute('paint'") && world.includes("g.setAttribute('rim'"))
  const walls = read('tripo-murallas.js')
  const sign = world.match(/sign: \{[^}]*color: (0x\w+)/)[1]
  t.ok(walls.includes(`board: c(${sign})`), 'la tabla entre palabras, del color de las letras')
})
