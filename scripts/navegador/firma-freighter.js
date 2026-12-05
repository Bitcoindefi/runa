'use strict'

// La firma externa de la pagina: Freighter, la extension de Stellar, por su API
// oficial (@stellar/freighter-api 6.0.1, copiada en vendor/freighter). Es el
// adaptador que espera WalletSession (lib/wallet.js): connect() entrega la
// direccion publica y signTransaction(xdr) devuelve el XDR firmado. La clave
// secreta queda en la extension; aca no entra nunca, ni al guardado.
//
// Solo TESTNET: si Freighter esta en otra red, no se conecta ni se firma nada.
// La red se vuelve a mirar antes de cada firma, porque el jugador puede
// cambiarla en la extension con la partida abierta.

const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015'

/** Un error con codigo, para que la pantalla y las pruebas distingan el caso. */
function walletError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function errorMessage(error) {
  if (!error) return ''
  if (typeof error === 'string') return error
  return String(error.message || error.error || '')
}

// Freighter avisa el rechazo del jugador con un mensaje ("The user rejected
// this request."), no con un codigo fijo entre versiones.
function isRejection(error) {
  return /reject|declin|denied|cancel/i.test(errorMessage(error))
}

// El paquete de vendor/ se pide recien al conectar: las pruebas pasan uno falso
// y la version sin wallet no lo usa.
function loadFreighter() {
  const api = require('../../vendor/freighter/freighter-api.min.js')
  return api && api.default ? api.default : api
}

class FreighterSigner {
  /**
   * @param {object} [opts]
   * @param {object} [opts.api] la API de Freighter, o una falsa en las pruebas
   * @param {Function} [opts.load] como cargar la API si no viene
   */
  constructor(opts = {}) {
    this.api = opts.api || null
    this.load = opts.load || loadFreighter
    this.passphrase = TESTNET_PASSPHRASE
    this.address = null
    this.connected = false
    this.network = null
  }

  freighter() {
    if (!this.api) this.api = this.load()
    return this.api
  }

  async checkNetwork(api) {
    const details = await api.getNetworkDetails()
    if (!details || details.error) {
      throw walletError(
        'network',
        'Freighter no dijo su red: ' + (errorMessage(details && details.error) || 'sin respuesta')
      )
    }
    if (details.networkPassphrase !== TESTNET_PASSPHRASE) {
      throw walletError(
        'wrong-network',
        'Freighter esta en ' + (details.network || 'otra red') + ': cambia a TESTNET'
      )
    }
    return details
  }

  /** Pide acceso a Freighter y devuelve { address, network: 'TESTNET' }. */
  async connect() {
    let api
    try {
      api = this.freighter()
    } catch {
      throw walletError('no-extension', 'no se pudo cargar la API de Freighter')
    }
    const status = await api.isConnected()
    if (!status || status.error || !status.isConnected) {
      throw walletError('no-extension', 'no se encontro Freighter: instalala desde freighter.app')
    }
    const access = await api.requestAccess()
    if (!access || access.error || !access.address) {
      const error = access && access.error
      if (isRejection(error)) throw walletError('rejected', 'rechazaste la conexion en Freighter')
      throw walletError(
        'access',
        'Freighter no dio acceso: ' + (errorMessage(error) || 'sin direccion')
      )
    }
    await this.checkNetwork(api)
    this.address = access.address
    this.connected = true
    this.network = 'TESTNET'
    return { address: this.address, network: this.network }
  }

  /** Firma el XDR en Freighter; nunca fuera de TESTNET ni por otra cuenta. */
  async signTransaction(xdr, opts = {}) {
    if (!this.connected) throw walletError('disconnected', 'Freighter no esta conectada')
    if (opts.networkPassphrase && opts.networkPassphrase !== TESTNET_PASSPHRASE) {
      throw walletError('wrong-network', 'solo se firma en TESTNET')
    }
    if (opts.address && opts.address !== this.address) {
      throw walletError('wrong-account', 'la transaccion es de otra cuenta')
    }
    const api = this.freighter()
    await this.checkNetwork(api)
    const result = await api.signTransaction(String(xdr), {
      networkPassphrase: TESTNET_PASSPHRASE,
      address: this.address
    })
    if (!result || result.error || !result.signedTxXdr) {
      const error = result && result.error
      if (isRejection(error)) throw walletError('rejected', 'rechazaste la firma en Freighter')
      throw walletError('sign', 'Freighter no firmo: ' + (errorMessage(error) || 'sin XDR'))
    }
    if (result.signerAddress && result.signerAddress !== this.address) {
      throw walletError('wrong-account', 'Freighter firmo con otra cuenta')
    }
    return { signedTxXdr: result.signedTxXdr }
  }

  disconnect() {
    this.address = null
    this.connected = false
    this.network = null
  }
}

function createFreighterSigner(opts) {
  return new FreighterSigner(opts)
}

module.exports = { FreighterSigner, createFreighterSigner, TESTNET_PASSPHRASE }
