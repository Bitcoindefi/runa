const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const tienda = require('../scripts/navegador/tienda.js')
const sinTienda = require('../scripts/navegador/sin-tienda.js')

const root = path.join(__dirname, '..')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

test('tienda: la version sin wallet no trae tienda', (t) => {
  t.is(sinTienda.disabled, true)
  t.is(Object.keys(sinTienda).length, 1, 'nada mas que el aviso')
  t.is(tienda.disabled, false)
  // build-juego.js la cambia igual que stellar.js y las firmas.
  const build = read('scripts/build-juego.js')
  t.ok(build.includes("path.join(SHIMS, 'sin-tienda.js')"), 'sin-tienda.js es el reemplazo')
  t.ok(/RUNA_SIN_WALLET \? path\.join\(SHIMS, 'sin-tienda\.js'\)/.test(build), 'solo sin wallet')
  t.ok(
    build.includes('/^\\.\\/navegador\\/tienda\\.js$/'),
    'se cambia el require de tripo-juego.js'
  )
  t.ok(read('scripts/tripo-juego.js').includes("require('./navegador/tienda.js')"))
  t.absent(sinTienda.salud, 'sin la ruta de la tienda en el paquete')
  t.absent(read('scripts/navegador/sin-tienda.js').includes('api/tienda'))
})

test('tienda: la salud del sitio, o null si no tiene tienda', async (t) => {
  // Un fetch falso: el de verdad devuelve promesas.
  const answer = (status, body) => (url, opts) => {
    t.is(url, 'api/tienda/salud')
    t.is(opts.cache, 'no-store')
    return Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) })
  }
  t.alike(await tienda.salud(answer(200, { ok: true, stripe: 'test', red: 'testnet' })), {
    stripe: true,
    red: 'testnet'
  })
  t.alike(await tienda.salud(answer(200, { ok: true, stripe: false })), { stripe: false, red: '' })
  t.is(await tienda.salud(answer(404, null)), null, 'GitHub Pages: no hay /api')
  t.is(await tienda.salud(answer(200, { ok: false })), null)
  t.is(await tienda.salud(() => Promise.reject(new Error('sin red'))), null)
  t.is(await tienda.salud(null), null)
})

test('tienda: los defines del paquete', (t) => {
  // El paquete define la tienda, la red y la clave de los recibos junto a Mundo.
  const build = read('scripts/build-juego.js')
  for (const name of ['__RUNA_TIENDA__', '__RUNA_RED__', '__RUNA_RECIBO_PUB__']) {
    t.ok(build.includes(`'globalThis.${name}'`), `${name} se define`)
    t.ok(read('scripts/tripo-juego.js').includes(`globalThis.${name}`), `${name} se lee`)
  }
  t.ok(build.includes('String(!env.RUNA_SIN_WALLET)'), 'sin wallet no hay tienda')
  t.ok(build.includes("const REDES = ['testnet']"), 'solo testnet hasta el PR de mainnet')
})

test('tienda: ningun secreto en el codigo que va al paquete ni al sitio', (t) => {
  const files = [
    'lib/cosmeticos.js',
    'lib/derechos.js',
    'scripts/navegador/tienda.js',
    'scripts/navegador/sin-tienda.js',
    'scripts/tripo-armario.js',
    'scripts/tripo-juego.js',
    'scripts/build-juego.js'
  ]
  for (const file of files) {
    const text = read(file)
    t.absent(/sk_(test|live)_/.test(text), `${file} sin claves de Stripe`)
    t.absent(/whsec_/.test(text), `${file} sin secretos de webhook`)
    t.absent(/\bS[A-Z2-7]{55}\b/.test(text), `${file} sin semillas de Stellar`)
  }
})
