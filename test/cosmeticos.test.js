const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const {
  CATALOGO,
  ITEMS,
  LOOK_SLOTS,
  MAX_ID,
  item,
  validarLook,
  precioVigente,
  usd
} = require('../lib/cosmeticos.js')
const CONTENT = require('../lib/content.js')

// Las claves de un objeto literal de la pagina (SKINS, ARMOR), leidas del HTML.
function pageKeys(name) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'tripo-heroe.html'), 'utf8')
  const start = html.indexOf(`const ${name} = {`)
  if (start < 0) return []
  const end = html.indexOf('\n      }\n', start)
  const body = html.slice(start, end)
  return [...body.matchAll(/^\s{8}(\w+):/gm)].map((match) => match[1])
}

test('cosmeticos: ids unicos, cortos, en ascii y en una ranura del look', (t) => {
  const ids = CATALOGO.map((entry) => entry.id)
  t.is(new Set(ids).size, ids.length, 'sin ids repetidos')
  for (const entry of CATALOGO) {
    t.ok(entry.id.length <= MAX_ID, `${entry.id} entra en el memo R1:<id>`)
    t.ok(/^[a-z0-9_]+$/.test(entry.id), `${entry.id} es ascii en minusculas`)
    t.ok(LOOK_SLOTS.includes(entry.slot), `${entry.id} va en una ranura conocida`)
    t.ok(
      entry.nombre && entry.nombre.es && entry.nombre.en,
      `${entry.id} tiene nombre en los dos idiomas`
    )
    t.is(ITEMS[entry.id], entry)
  }
  t.is(item('nada'), null)
  t.is(item('toString'), null, 'una clave heredada no es un item')
})

test('cosmeticos: ningun id pisa un item del juego ni un modelo de la pagina', (t) => {
  const skins = pageKeys('SKINS')
  const armor = pageKeys('ARMOR')
  t.ok(skins.includes('iron_helmet') && armor.includes('plate'), 'se leyeron SKINS y ARMOR')
  const taken = new Set([...skins, ...armor, ...Object.keys(CONTENT.items || {})])
  for (const entry of CATALOGO) t.absent(taken.has(entry.id), `${entry.id} es solo cosmetico`)
})

test('cosmeticos: precios con historial, minimo 1.99 USD, usdc con 7 decimales', (t) => {
  const want = {
    capa_runa: 299,
    capa_nox: 299,
    estandarte: 199,
    aureola: 399,
    tinte_brasa: 199,
    tinte_escarcha: 199,
    marco_oro: 199,
    aura_runa: 299,
    titulo_peregrino: 199
  }
  for (const [id, cents] of Object.entries(want)) {
    const price = precioVigente(id, '2026-12-08')
    t.ok(price, `${id} tiene precio`)
    t.is(price.usdCents, cents, `${id} cuesta ${usd(cents)}`)
    t.is(price.usdc, (cents / 100).toFixed(7), `${id} en usdc`)
    t.ok(/^\d+\.\d{7}$/.test(price.usdc))
    t.is(price.desde, '2026-12-08')
  }
  for (const entry of CATALOGO) {
    if (entry.gratis) {
      t.is(entry.precios.length, 0, `${entry.id} es gratis`)
      t.ok(entry.reino === 'runa' || entry.reino === 'nox', `${entry.id} es la cresta de un reino`)
      continue
    }
    for (const price of entry.precios) {
      t.ok(price.usdCents >= 199, `${entry.id} paga la comision de la tarjeta`)
      t.is(Number(price.usdc) * 100, price.usdCents, `${entry.id} vale lo mismo en las dos monedas`)
    }
  }
  t.is(usd(299), '2.99')
})

test('cosmeticos: el precio vigente es el de la fecha del pago', (t) => {
  const entry = {
    id: 'prueba',
    precios: [
      { desde: '2026-12-08', usdc: '1.9900000', usdCents: 199 },
      { desde: '2027-02-01', usdc: '2.9900000', usdCents: 299 }
    ]
  }
  t.is(precioVigente(entry, '2026-12-07'), null, 'antes del lanzamiento no hay precio')
  t.is(precioVigente(entry, '2026-12-08').usdCents, 199)
  t.is(
    precioVigente(entry, '2027-01-31T23:59:59Z').usdCents,
    199,
    'una compra vieja guarda su precio'
  )
  t.is(precioVigente(entry, '2027-02-01').usdCents, 299, 'la suba vale desde su fecha')
  t.is(precioVigente(entry, new Date('2027-03-01T00:00:00Z')).usdCents, 299)
  t.is(precioVigente(entry, 'pronto'), null, 'una fecha que no se lee no tiene precio')
  t.is(precioVigente('cresta_runa', '2026-12-08'), null, 'lo gratis no tiene precio')
})

test('cosmeticos: validarLook deja solo ids del catalogo en su ranura', (t) => {
  t.alike(
    validarLook({
      s: 'tinte_brasa',
      f: 'cresta_nox',
      a: 'aura_runa',
      t: 'titulo_peregrino',
      e: 'capa_runa',
      c: 'aureola'
    }),
    {
      s: 'tinte_brasa',
      f: 'cresta_nox',
      a: 'aura_runa',
      t: 'titulo_peregrino',
      e: 'capa_runa',
      c: 'aureola'
    }
  )
  t.alike(validarLook({ s: 'aureola', e: 'tinte_brasa' }), {}, 'un id en otra ranura se cae')
  t.alike(
    validarLook({ s: '#ff0000', c: 'https://x/y.glb', x: 'capa_runa' }),
    {},
    'ni colores ni URLs'
  )
  t.alike(validarLook({ e: 'estandarte', f: { id: 'marco_oro' } }), { e: 'estandarte' })
  t.alike(validarLook(null), {})
  t.alike(validarLook('capa_runa'), {})
  t.alike(validarLook(['capa_runa']), {})
  t.alike(validarLook({ s: 'constructor' }), {}, 'una clave heredada no pasa')
})

test('cosmeticos: las piezas 3D cuelgan de un hueso del heroe y su GLB esta', (t) => {
  const pieces = CATALOGO.filter((entry) => entry.modelo)
  t.alike(pieces.map((entry) => entry.id).sort(), [
    'aureola',
    'capa_nox',
    'capa_runa',
    'estandarte'
  ])
  for (const entry of pieces) {
    t.ok(['e', 'c'].includes(entry.slot), `${entry.id} va en la espalda o la cabeza`)
    t.is(entry.modelo.hueso, entry.slot === 'c' ? 'Head' : 'Spine02')
    const file = path.join(__dirname, '..', 'assets', 'cosmeticos', entry.modelo.file)
    t.ok(fs.existsSync(file), `${entry.modelo.file} esta en assets/cosmeticos`)
  }
})
