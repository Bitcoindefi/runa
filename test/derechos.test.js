const { test } = require('brittle')
const fs = require('bare-fs')
const os = require('bare-os')
const path = require('bare-path')
const derechos = require('../lib/derechos.js')
const { ITEMS } = require('../lib/cosmeticos.js')

// El bundle de stellar-base pide `self`, TextEncoder y crypto fuera del
// navegador: lib/stellar.js los pone antes de cargarlo.
require('../lib/stellar.js')
const { Keypair } = require('../vendor/stellar-base.bundle.js')

// Lo que hara el servidor: firma Ed25519 del JSON canonico, en base64.
function firmar(keypair, recibo) {
  const sig = keypair.sign(Buffer.from(derechos.canonico(recibo))).toString('base64')
  return { ...recibo, sig }
}

// Lo que inyecta la pagina: Keypair.verify con la clave publica del build.
function verificar(mensaje, firma, clave) {
  return Keypair.fromPublicKey(clave).verify(Buffer.from(mensaje), Buffer.from(firma, 'base64'))
}

function recibo(item = 'capa_runa', extra = {}) {
  return {
    v: 1,
    net: 'stripe_test',
    item,
    owner: 'COMPRADOR2345ABCDEFGHIJKLM',
    ref: 'cs_test_abc123',
    monto: 299,
    moneda: 'usd',
    fecha: '2026-12-08T12:00:00Z',
    ...extra
  }
}

function tmpDir(t) {
  const dir = path.join(
    os.tmpdir(),
    'runa-derechos-' + Date.now() + '-' + Math.random().toString(16).slice(2)
  )
  fs.mkdirSync(dir, { recursive: true })
  t.teardown(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('derechos: un recibo con firma valida, y nada de lo alterado', (t) => {
  const clave = Keypair.random()
  const otra = Keypair.random()
  const ctx = { net: 'stripe_test', clave: clave.publicKey(), verificar }
  const bueno = firmar(clave, recibo())
  t.ok(derechos.verificarRecibo(bueno, ctx), 'firmado con la clave del build')
  t.absent(derechos.verificarRecibo({ ...bueno, item: 'aureola' }, ctx), 'otro item')
  t.absent(derechos.verificarRecibo({ ...bueno, monto: 1 }, ctx), 'otro monto')
  t.absent(
    derechos.verificarRecibo(firmar(clave, recibo('capa_runa', { net: 'stripe_live' })), ctx),
    'un recibo real no vale en el build de prueba'
  )
  t.absent(
    derechos.verificarRecibo({ ...bueno, net: 'stripe_live' }, { ...ctx, net: 'stripe_live' }),
    'la red va firmada'
  )
  t.absent(
    derechos.verificarRecibo(firmar(clave, recibo('capa_runa', { v: 2 })), ctx),
    'una version desconocida'
  )
  t.absent(derechos.verificarRecibo(firmar(otra, recibo()), ctx), 'firmado con otra clave')
  t.absent(
    derechos.verificarRecibo(firmar(clave, recibo('cresta_runa')), ctx),
    'lo gratis no se compra'
  )
  t.absent(
    derechos.verificarRecibo(firmar(clave, recibo('nada')), ctx),
    'un item fuera del catalogo'
  )
  t.absent(derechos.verificarRecibo({ ...bueno, sig: '' }, ctx), 'sin firma')
  t.absent(
    derechos.verificarRecibo(bueno, { ...ctx, verificar: null }),
    'sin verificador ningun recibo vale'
  )
  t.absent(derechos.verificarRecibo(bueno, { ...ctx, clave: '' }), 'sin clave tampoco')
  t.absent(
    derechos.verificarRecibo(bueno, {
      ...ctx,
      verificar: () => {
        throw new Error('roto')
      }
    }),
    'un verificador que falla no da el item'
  )
})

test('derechos: el JSON canonico ordena las claves y deja afuera la firma', (t) => {
  t.is(
    derechos.canonico({ b: 1, a: [2, { d: 1, c: 'x' }], sig: 'z' }),
    '{"a":[2,{"c":"x","d":1}],"b":1}'
  )
  t.is(derechos.canonico({ a: { sig: 'adentro' } }), '{"a":{"sig":"adentro"}}', 'solo la de arriba')
})

test('derechos: lo gratis por reino y lo propio por recibo', (t) => {
  const clave = Keypair.random()
  const cache = derechos.vacia()
  const runa = { reino: 'runa', net: 'stripe_test', clave: clave.publicKey(), verificar }
  const nox = { ...runa, reino: 'nox' }
  t.ok(derechos.posee(cache, 'cresta_runa', runa), 'la cresta de RUNA para un heroe de RUNA')
  t.absent(derechos.posee(cache, 'cresta_nox', runa), 'la de NOX no')
  t.ok(derechos.posee(cache, 'cresta_nox', nox))
  t.absent(derechos.posee(cache, 'cresta_runa', {}), 'sin reino (en el titulo) ninguna cresta')
  t.absent(derechos.posee(cache, 'capa_runa', runa), 'lo pago no es propio sin compra')
  t.absent(derechos.posee(cache, 'nada', runa))
  t.alike(derechos.propios(cache, runa), ['cresta_runa'])

  t.ok(derechos.agregarRecibo(cache, firmar(clave, recibo()), runa))
  t.absent(
    derechos.agregarRecibo(cache, firmar(clave, recibo()), runa),
    'un codigo de compra vale una vez'
  )
  t.absent(
    derechos.agregarRecibo(
      cache,
      firmar(Keypair.random(), recibo('aureola', { ref: 'cs_test_2' })),
      runa
    ),
    'uno falso no entra'
  )
  t.ok(derechos.posee(cache, 'capa_runa', runa))
  t.absent(
    derechos.posee(cache, 'capa_runa', { ...runa, net: 'stripe_live' }),
    'en otra red no vale'
  )

  t.ok(
    derechos.agregarPagoStellar(cache, 'testnet', 'GCUENTA', { id: 'aureola', tx: 'a'.repeat(64) })
  )
  t.absent(
    derechos.agregarPagoStellar(cache, 'testnet', 'GOTRA', {
      id: 'estandarte',
      tx: 'a'.repeat(64)
    }),
    'un hash vale una vez'
  )
  t.ok(derechos.posee(cache, 'aureola', { ...runa, red: 'testnet' }))
  t.absent(
    derechos.posee(cache, 'aureola', { ...runa, red: 'public' }),
    'un pago de testnet no vale en otra red'
  )
})

test('derechos: equipar solo lo propio, y el look sigue al reino', (t) => {
  const cache = derechos.vacia()
  const runa = { reino: 'runa' }
  t.absent(derechos.equipar(cache, 'capa_runa', runa), 'lo pago sin compra no se pone')
  t.absent(derechos.equipar(cache, 'cresta_nox', runa), 'la cresta ajena tampoco')
  t.ok(derechos.equipar(cache, 'cresta_runa', runa))
  t.alike(cache.equipado, { f: 'cresta_runa' })
  t.alike(derechos.lookDe(cache, runa), { f: 'cresta_runa' })
  t.alike(derechos.lookDe(cache, { reino: 'nox' }), {}, 'en un heroe de NOX no se ve')
  cache.equipado.e = 'capa_runa'
  t.alike(
    derechos.lookDe(cache, runa),
    { f: 'cresta_runa' },
    'algo equipado que no es propio no se ve'
  )
  t.ok(derechos.quitar(cache, 'f'))
  t.absent(derechos.quitar(cache, 'f'), 'no habia nada')
  t.absent(derechos.quitar(cache, 'zz'))
})

test('derechos: la caché va aparte de las partidas', (t) => {
  const dir = tmpDir(t)
  const archivo = dir + '/entitlements.json'
  const random = (n) => new Uint8Array(n).fill(7)
  const cache = derechos.cargar(fs, { archivo, random })
  t.is(cache.v, 1)
  t.ok(/^[A-Z2-7]{26}$/.test(cache.comprador), '16 bytes en base32: ' + cache.comprador)
  t.ok(fs.existsSync(archivo), 'la caché nueva se guarda enseguida')
  t.ok(derechos.equipar(cache, 'cresta_nox', { reino: 'nox' }))
  t.ok(derechos.guardar(fs, cache, archivo))
  const again = derechos.cargar(fs, { archivo, random: () => new Uint8Array(16) })
  t.is(again.comprador, cache.comprador, 'el comprador no cambia al releer')
  t.alike(again.equipado, { f: 'cresta_nox' })
})

test('derechos: el armario de la pagina, y lo equipado sobrevive a una partida nueva', async (t) => {
  const dir = tmpDir(t)
  const juego = require('../scripts/tripo-juego.js')
  const wait = async (game) => {
    for (let i = 0; i < 50 && (game.runa.title || game.runa.naming); i++) {
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  const first = juego.start({ saves: dir + '/saves' })
  t.ok(first.begin({ name: 'Ilse', realm: 'nox' }))
  await wait(first)
  t.absent(first.runa.title, 'la partida empezo')
  const model = first.armario.modelo()
  t.is(model.reino, 'nox')
  const crests = model.slots.find((slot) => slot.slot === 'f').items
  const byId = Object.fromEntries(crests.map((entry) => [entry.id, entry]))
  t.ok(byId.cresta_nox.propio, 'la cresta de su reino es propia')
  t.absent(byId.cresta_runa.propio, 'la del otro reino no')
  t.ok(byId.marco_oro, 'el paquete con tienda muestra lo pago')
  t.absent(byId.marco_oro.propio, 'pero no se puede poner')
  t.is(byId.marco_oro.precio, '1.99')
  t.absent(first.armario.equipar('marco_oro'), 'lo pago no se equipa sin compra')
  t.ok(first.armario.equipar('cresta_nox'))
  t.alike(first.state().look, { f: 'cresta_nox' }, 'el juego la lleva puesta')
  t.alike(first.runa.look, { f: 'cresta_nox' })
  // En la pagina va en /runa/entitlements.json; con otra carpeta (las pruebas),
  // dentro de ella. Nunca dentro de una ranura.
  t.ok(fs.existsSync(dir + '/saves/entitlements.json'), 'un archivo aparte de las ranuras')
  await first.quit()

  // Otra pagina, otra partida (de RUNA): lo equipado sigue en la caché, pero
  // la cresta de NOX no se ve en un heroe de RUNA.
  const second = juego.start({ saves: dir + '/saves' })
  t.ok(second.begin({ name: 'Oren', realm: 'runa' }))
  await wait(second)
  t.alike(second.state().look, {}, 'la cresta ajena no se ve')
  t.alike(derechos.cargar(fs, { archivo: dir + '/saves/entitlements.json' }).equipado, {
    f: 'cresta_nox'
  })
  t.ok(second.armario.equipar('cresta_runa'))
  t.alike(second.state().look, { f: 'cresta_runa' })
  t.ok(second.armario.quitar('f'))
  t.alike(second.state().look, {})
  await second.quit()
})

test('derechos: lo leido se sanea', (t) => {
  const random = (n) => new Uint8Array(n).fill(1)
  t.alike(derechos.limpiar(null, random).equipado, {})
  t.is(derechos.limpiar({ v: 9, comprador: 'X' }, random).v, 1, 'otra version empieza de cero')
  const raw = {
    v: 1,
    comprador: 'AAAAAAAAAAAAAAAAAAAAAAAAAA',
    equipado: { e: 'capa_runa', s: 'https://x', c: 'tinte_brasa' },
    stellar: {
      testnet: {
        G1: { cursor: 5, items: [{ id: 'aureola', tx: 'h' }, { id: 'nada', tx: 'h2' }, 'x'] }
      }
    },
    recibos: [{ v: 1 }, 'basura']
  }
  const clean = derechos.limpiar(raw, random)
  t.is(clean.comprador, raw.comprador)
  t.alike(clean.equipado, { e: 'capa_runa' }, 'solo ids del catalogo en su ranura')
  t.alike(clean.stellar.testnet.G1, { cursor: '5', items: [{ id: 'aureola', tx: 'h' }] })
  t.is(clean.recibos.length, 1)
  t.ok(ITEMS.capa_runa)
})
