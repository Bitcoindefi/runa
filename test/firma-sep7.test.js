const { test } = require('brittle')
const { textinput } = require('bare-tui')
const { Chain } = require('../lib/stellar.js')
const { WalletSession } = require('../lib/wallet.js')
const { DuelChain } = require('../lib/duel-chain.js')
const { Runa } = require('../lib/game.js')
const { withLanguage } = require('../lib/locale.js')
const {
  Sep7Signer,
  buildTxUri,
  TESTNET_PASSPHRASE,
  MODE
} = require('../scripts/navegador/firma-sep7.js')
const { FreighterSigner } = require('../scripts/navegador/firma-freighter.js')

const PUBLIC_PASSPHRASE = 'Public Global Stellar Network ; September 2015'
// Un XDR con los tres signos de base64 que hay que codificar: + / =
const XDR = 'AAAAAgAAAAB+/xyz+ab/cd=='

function key(name) {
  return { type: 'key', is: (...keys) => keys.includes(name) }
}

function account() {
  const secret = new Chain().create()
  return { secret, address: new Chain({ secret }).address }
}

// Lo que el jugador pega en el campo abierto.
function typed(game, text) {
  game.walletInput = textinput.create({ value: text, placeholder: 'G...', charLimit: 56 }).focus()
}

// Un firmante SEP-7 que guarda los enlaces en vez de abrirlos.
function fakeSep7() {
  const opened = []
  const signer = new Sep7Signer({ open: (uri) => opened.push(uri) })
  return { signer, opened }
}

function query(uri) {
  const [scheme, rest] = uri.split('?')
  const params = {}
  for (const pair of rest.split('&')) {
    const [name, value] = pair.split('=')
    params[name] = decodeURIComponent(value)
  }
  return { scheme, params, raw: rest }
}

test('sep7: el enlace tx lleva el XDR y la red de testnet bien codificados', (t) => {
  const { address } = account()
  const uri = buildTxUri({ xdr: XDR, pubkey: address, msg: 'Runa: duelo' })
  const { scheme, params, raw } = query(uri)
  t.is(scheme, 'web+stellar:tx')
  t.is(params.xdr, XDR, 'el XDR vuelve igual al decodificar')
  t.is(params.network_passphrase, TESTNET_PASSPHRASE)
  t.is(params.pubkey, address)
  t.is(params.msg, 'Runa: duelo')
  t.ok(raw.includes('xdr=AAAAAgAAAAB%2B%2Fxyz%2Bab%2Fcd%3D%3D'), '+ / = codificados')
  t.ok(raw.includes('network_passphrase=Test%20SDF%20Network%20%3B%20September%202015'))
  t.absent(/[ ;]/.test(raw), 'sin espacios ni punto y coma crudos')
  t.absent(raw.includes('callback'), 'sin callback: Runa no recibe el XDR firmado')

  const long = query(buildTxUri({ xdr: XDR, msg: 'x'.repeat(400) }))
  t.is(long.params.msg.length, 300, 'msg se corta en el maximo de SEP-7')
  // Un emoji justo en el corte no queda partido (encodeURIComponent tiraria).
  const emoji = query(buildTxUri({ xdr: XDR, msg: 'x'.repeat(299) + '\u{1F5E1}\u{1F5E1}' }))
  t.is(Array.from(emoji.params.msg).length, 300, 'el corte cuenta letras, no mitades')
})

test('sep7: rechaza otra red, un XDR roto y una cuenta mal escrita', (t) => {
  const { signer, opened } = fakeSep7()
  try {
    signer.signExternally(XDR, { networkPassphrase: PUBLIC_PASSPHRASE })
    t.fail('no deberia armar un enlace para la red publica')
  } catch (error) {
    t.is(error.code, 'wrong-network')
  }
  t.exception(() => signer.signExternally(''), /XDR valido/)
  t.exception(() => signer.signExternally('no es base64!'), /XDR valido/)
  t.exception(() => signer.signExternally(XDR, { address: 'SABC' }), /no es valida/)
  t.is(opened.length, 0, 'nada se abrio fuera de testnet o con datos rotos')
})

test('sep7: firma afuera y no devuelve un XDR firmado', async (t) => {
  const { address } = account()
  const { signer, opened } = fakeSep7()
  const wallet = new WalletSession({ external: signer })

  t.ok(wallet.canLinkExternal)
  t.is(wallet.mode, 'none')
  t.ok(wallet.linkExternal(address))
  t.is(wallet.kind, 'cosmos')
  t.is(wallet.mode, 'external')
  t.absent(wallet.canSign, 'canSign no finge una firma que vuelve')
  t.is(typeof signer.signTransaction, 'undefined')
  await t.exception(wallet.sign(XDR), /Runa no recibe el XDR firmado/)

  const handed = await wallet.signExternally(XDR, { networkPassphrase: TESTNET_PASSPHRASE })
  t.is(handed.mode, MODE)
  t.is(handed.mode, 'external-submit')
  t.absent('signedTxXdr' in handed)
  t.is(opened.length, 1)
  t.is(opened[0], handed.uri)
  t.is(query(handed.uri).params.pubkey, address, 'el enlace pide firmar con la cuenta vinculada')

  await t.exception(
    wallet.signExternally(XDR, { address: account().address }),
    /otra cuenta/,
    'una transaccion de otra cuenta no se abre'
  )
  await t.exception(wallet.signExternally(XDR, { networkPassphrase: PUBLIC_PASSPHRASE }), /TESTNET/)
  t.is(opened.length, 1)

  t.alike(wallet.toJSON(), { address, wallet: 'cosmos' })
  const restored = new WalletSession({ address, kind: 'cosmos', external: signer })
  t.is(restored.mode, 'external', 'la partida guardada vuelve con Cosmos')
  t.alike(Object.keys(wallet.toJSON()).sort(), ['address', 'wallet'], 'ni rastros de una seed')

  wallet.disconnect()
  t.is(wallet.kind, null)
  t.is(wallet.mode, 'none')
})

test('sep7: vincular Cosmos desconecta Freighter y una seed no entra', async (t) => {
  const { secret, address } = account()
  const other = account().address
  const freighter = {
    connected: false,
    address: null,
    connect() {
      this.connected = true
      this.address = other
      return Promise.resolve({ address: other })
    },
    signTransaction: () => Promise.resolve({ signedTxXdr: 'firmado' }),
    disconnect() {
      this.connected = false
      this.address = null
    }
  }
  const { signer } = fakeSep7()
  const wallet = new WalletSession({ signer: freighter, external: signer })
  await wallet.connectSigner()
  t.is(wallet.mode, 'sign')
  t.is(wallet.kind, 'freighter')

  t.absent(wallet.linkExternal(secret), 'una clave secreta nunca se vincula')
  t.is(wallet.address, other)
  t.ok(wallet.linkExternal(address))
  t.absent(freighter.connected, 'Freighter dejo de firmar')
  t.is(wallet.mode, 'external')

  const plain = new WalletSession()
  t.absent(plain.linkExternal(address), 'sin adaptador SEP-7 no hay Cosmos')
  t.ok(/SEP-7/.test(plain.error))
})

test('sep7: DuelChain entrega la transaccion a Cosmos y no espera la firma', async (t) => {
  const { address } = account()
  const { signer, opened } = fakeSep7()
  const wallet = new WalletSession({ external: signer })
  wallet.linkExternal(address)
  let sent = false
  const chain = {
    net: { passphrase: TESTNET_PASSPHRASE },
    prepareInvocation: () => Promise.resolve(XDR),
    sendSigned() {
      sent = true
    }
  }
  const duel = new DuelChain({ chain, wallet, contractId: 'C' + 'A'.repeat(55) })
  t.ok(duel.ready)
  const result = await duel.publishResult(1, address)
  t.is(result.status, 'EXTERNAL')
  t.is(result.mode, 'external-submit')
  t.is(result.uri, opened[0])
  t.absent(sent, 'Runa no envia nada: lo envia la wallet')
})

test('la pantalla de la wallet ofrece Cosmos y explica su limite', (t) => {
  const { address } = account()
  const { signer } = fakeSep7()
  const game = new Runa({
    presence: false,
    walletSigner: new FreighterSigner({ api: {} }),
    walletExternal: signer
  })
  game.walletOpen = true

  let screen = game.walletPane(90)
  t.ok(screen.includes('C  conectar wallet (testnet)'))
  t.ok(screen.includes('K  vincular Cosmos Wallet (testnet)'))
  game.walletKey(key('n'))
  t.ok(game.walletPane(90).includes('vinculala con K'))
  game.walletKey(key('n'))

  game.walletKey(key('k'))
  t.ok(game.walletEditing)
  t.is(game.walletLinking, 'cosmos')
  t.ok(game.walletPane(90).includes('COSMOS WALLET (TESTNET)'))
  typed(game, address)
  game.walletKey(key('enter'))
  t.absent(game.walletEditing)
  t.is(game.wallet.address, address)
  t.is(game.wallet.mode, 'external')

  screen = game.walletPane(90)
  t.ok(screen.includes('estado: Cosmos Wallet vinculada (TESTNET)'))
  t.ok(screen.includes('Runa no recibe el XDR firmado'))
  t.ok(screen.includes('Cosmos todavia no firma transacciones SEP-7 (tx)'))
  t.absent(screen.includes('K  vincular Cosmos'), 'ya vinculada no se ofrece otra vez')
  t.absent(screen.includes('firma externa conectada'), 'no dice que Runa puede firmar')

  const english = withLanguage('en', () => game.walletPane(90))
  t.ok(english.includes('status: Cosmos Wallet linked (TESTNET)'))
  t.ok(english.includes('Runa never gets the signed XDR'))
  t.ok(english.includes('Limit: Cosmos does not sign SEP-7 transactions (tx) yet'))
  // Las lineas envueltas no se traducen dos veces (" a " pasaba a " at ").
  t.ok(english.includes('through a SEP-7 link'), english)
  t.absent(english.includes('through at'))

  // A 64 columnas (un telefono) nada se sale del cuadro, en los dos idiomas.
  game.update({ type: 'resize', width: 64, height: 40 })
  for (const language of ['es', 'en']) {
    const pane = withLanguage(language, () => game.walletPane(60))
    for (const line of pane.split('\n')) {
      if (line.length > 60) t.fail(`${language}: linea de ${line.length}: ${line}`)
    }
    game.language = language
    const view = game.view()
    for (const line of view.split('\n')) {
      // eslint-disable-next-line no-control-regex
      const plain = line.replace(/\x1b\[[0-9;]*m/g, '')
      if (plain.length > 64) t.fail(`${language}: vista de ${plain.length}: ${plain}`)
    }
  }
  game.language = 'es'

  const saved = game.wallet.toJSON()
  t.alike(saved, { address, wallet: 'cosmos' })
  game.walletKey(key('x'))
  t.absent(game.wallet.linked)
})

test('sin adaptador SEP-7 la pantalla no ofrece Cosmos', (t) => {
  const game = new Runa({ presence: false })
  game.walletOpen = true
  t.absent(game.walletPane(90).includes('Cosmos'))
  game.walletKey(key('k'))
  t.absent(game.walletEditing, 'K no hace nada sin Cosmos')
})
