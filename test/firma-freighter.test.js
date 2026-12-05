const { test } = require('brittle')
const { Chain } = require('../lib/stellar.js')
const { WalletSession } = require('../lib/wallet.js')
const { Runa } = require('../lib/game.js')
const { FreighterSigner, TESTNET_PASSPHRASE } = require('../scripts/navegador/firma-freighter.js')

const PUBLIC_PASSPHRASE = 'Public Global Stellar Network ; September 2015'

function key(name) {
  return { type: 'key', is: (...keys) => keys.includes(name) }
}

function account() {
  const secret = new Chain().create()
  return { secret, address: new Chain({ secret }).address }
}

// Una Freighter falsa con la forma de @stellar/freighter-api 6: cada llamada
// devuelve un objeto y los fallos van en `error`, no como excepcion.
function fakeFreighter(opts = {}) {
  const calls = []
  const api = {
    calls,
    passphrase: opts.passphrase || TESTNET_PASSPHRASE,
    isConnected() {
      calls.push('isConnected')
      return Promise.resolve({ isConnected: opts.installed !== false })
    },
    requestAccess() {
      calls.push('requestAccess')
      if (opts.rejectAccess) {
        return Promise.resolve({
          address: '',
          error: { code: -4, message: 'The user rejected this request.' }
        })
      }
      return Promise.resolve({ address: opts.address })
    },
    getNetworkDetails() {
      calls.push('getNetworkDetails')
      return Promise.resolve({
        network: api.passphrase === TESTNET_PASSPHRASE ? 'TESTNET' : 'PUBLIC',
        networkUrl: '',
        networkPassphrase: api.passphrase
      })
    },
    signTransaction(xdr, details) {
      calls.push(['signTransaction', xdr, details])
      if (opts.rejectSign) {
        return Promise.resolve({
          signedTxXdr: '',
          signerAddress: '',
          error: { code: -4, message: 'The user rejected this request.' }
        })
      }
      return Promise.resolve({
        signedTxXdr: 'firmado:' + xdr,
        signerAddress: opts.signer || opts.address
      })
    }
  }
  return api
}

test('freighter: conecta en testnet y firma sin tocar la clave secreta', async (t) => {
  const { secret, address } = account()
  const api = fakeFreighter({ address })
  const signer = new FreighterSigner({ api })
  const wallet = new WalletSession({ signer })

  t.ok(wallet.canConnect)
  t.absent(wallet.canSign, 'antes de conectar no se ofrece firma')
  t.is(await wallet.connectSigner(), address)
  t.is(signer.network, 'TESTNET')
  t.ok(wallet.canSign)

  const signed = await wallet.sign('AAAA', { networkPassphrase: TESTNET_PASSPHRASE, address })
  t.alike(signed, { signedTxXdr: 'firmado:AAAA' })
  const call = api.calls.find((c) => Array.isArray(c))
  t.alike(call[2], { networkPassphrase: TESTNET_PASSPHRASE, address })

  const saved = JSON.stringify(wallet.toJSON())
  t.alike(wallet.toJSON(), { address }, 'solo la direccion publica se guarda')
  t.absent(saved.includes(secret))

  wallet.disconnect()
  t.absent(signer.connected)
  t.absent(wallet.canSign)
})

test('freighter: sin la extension el error lo dice y no queda nada vinculado', async (t) => {
  const wallet = new WalletSession({
    signer: new FreighterSigner({ api: fakeFreighter({ installed: false }) })
  })
  await t.exception(wallet.connectSigner(), /no se encontro Freighter/)
  t.absent(wallet.linked)
  t.ok(/Freighter/.test(wallet.error))

  const broken = new FreighterSigner({
    load() {
      throw new Error('sin paquete')
    }
  })
  try {
    await broken.connect()
    t.fail('no deberia conectar')
  } catch (error) {
    t.is(error.code, 'no-extension')
  }
})

test('freighter: rechaza cualquier red que no sea testnet', async (t) => {
  const { address } = account()
  const api = fakeFreighter({ address, passphrase: PUBLIC_PASSPHRASE })
  const signer = new FreighterSigner({ api })
  try {
    await signer.connect()
    t.fail('no deberia conectar en la red publica')
  } catch (error) {
    t.is(error.code, 'wrong-network')
    t.ok(/TESTNET/.test(error.message))
  }
  t.absent(signer.connected)

  // Conectada en testnet, el jugador cambia la red antes de firmar.
  api.passphrase = TESTNET_PASSPHRASE
  await signer.connect()
  api.passphrase = PUBLIC_PASSPHRASE
  await t.exception(signer.signTransaction('AAAA'), /cambia a TESTNET/)
  api.passphrase = TESTNET_PASSPHRASE
  await t.exception(
    signer.signTransaction('AAAA', { networkPassphrase: PUBLIC_PASSPHRASE }),
    /solo se firma en TESTNET/
  )
  t.absent(
    api.calls.some((c) => Array.isArray(c)),
    'Freighter nunca recibio un XDR fuera de testnet'
  )
})

test('freighter: el rechazo del jugador se informa como rechazo', async (t) => {
  const { address } = account()
  const denied = new FreighterSigner({ api: fakeFreighter({ address, rejectAccess: true }) })
  try {
    await denied.connect()
    t.fail('no deberia conectar')
  } catch (error) {
    t.is(error.code, 'rejected')
  }

  const signer = new FreighterSigner({ api: fakeFreighter({ address, rejectSign: true }) })
  await signer.connect()
  try {
    await signer.signTransaction('AAAA')
    t.fail('no deberia firmar')
  } catch (error) {
    t.is(error.code, 'rejected')
    t.ok(/rechazaste la firma/.test(error.message))
  }
})

test('freighter: una firma de otra cuenta no se acepta', async (t) => {
  const { address } = account()
  const other = account().address
  const signer = new FreighterSigner({ api: fakeFreighter({ address, signer: other }) })
  await signer.connect()
  await t.exception(signer.signTransaction('AAAA'), /otra cuenta/)
  await t.exception(signer.signTransaction('AAAA', { address: other }), /otra cuenta/)

  const wallet = new WalletSession({ signer })
  wallet.link(other)
  t.absent(wallet.canSign, 'una direccion distinta de la conectada no firma')
})

test('la pantalla de la wallet ofrece conectar, crear y muestra testnet', async (t) => {
  const { address } = account()
  const game = new Runa({
    presence: false,
    walletSigner: new FreighterSigner({ api: fakeFreighter({ address }) })
  })
  game.update({ type: 'resize', width: 100, height: 30 })
  game.walletOpen = true

  let screen = game.walletPane(90)
  t.ok(screen.includes('C  conectar wallet (testnet)'))
  t.ok(screen.includes('N  crear wallet de testnet'))
  t.ok(screen.includes('contrato de duelos: CDSAWD'))

  game.walletKey(key('n'))
  t.ok(game.walletGuide)
  screen = game.walletPane(90)
  t.ok(screen.includes('freighter.app'))
  t.ok(screen.includes('Friendbot'))
  game.walletKey(key('n'))
  t.absent(game.walletGuide)

  await game.connectWallet()
  screen = game.walletPane(90)
  t.ok(screen.includes('estado: firma externa conectada (TESTNET)'))
  t.is(game.wallet.address, address)
})

test('la pantalla muestra el error si no hay Freighter', async (t) => {
  const game = new Runa({
    presence: false,
    walletSigner: new FreighterSigner({ api: fakeFreighter({ installed: false }) })
  })
  game.walletOpen = true
  await game.connectWallet()
  t.absent(game.walletBusy)
  t.ok(game.walletPane(90).includes('ERROR: no se encontro Freighter'))
  t.ok(game.walletPane(90).includes('estado: sin wallet'))
})
