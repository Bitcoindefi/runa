'use strict'

let isPublicAddress = () => false
try {
  isPublicAddress = require('./stellar.js').isPublicAddress || isPublicAddress
} catch {}

// La wallet externa que firma afuera y envia ella misma (Cosmos por SEP-7).
const EXTERNAL_WALLET = 'cosmos'

/**
 * Wallet identity kept by the terminal game.
 *
 * A public address is safe to persist. Signing authority is deliberately an
 * injected adapter: the game never asks for, receives or saves a secret seed.
 *
 * Two kinds of adapter:
 * - `signer` (Freighter): signTransaction(xdr) hands the signed XDR back and
 *   the game submits it. That is `mode === 'sign'`.
 * - `external` (Cosmos Wallet through SEP-7): signExternally(xdr) opens the
 *   transaction in the wallet, which signs and submits it by itself. Nothing
 *   signed comes back to the game. That is `mode === 'external'`, and canSign
 *   stays false in it.
 */
class WalletSession {
  constructor(opts = {}) {
    this.address = null
    this.signer = opts.signer || null
    this.external = opts.external || null
    // Que wallet vinculo la direccion: 'freighter', 'cosmos' o null (pegada a mano).
    this.kind = null
    this.error = ''
    this.pending = null
    // Freighter se vuelve a conectar con C; solo Cosmos se recuerda al cargar.
    const kind = opts.kind === EXTERNAL_WALLET ? EXTERNAL_WALLET : null
    if (opts.address) this.link(opts.address, kind)
  }

  get linked() {
    return this.address !== null
  }

  get canSign() {
    const signer = this.signer
    if (!signer || typeof signer.signTransaction !== 'function') return false
    // Con Cosmos vinculada la firma es de Cosmos, que no devuelve el XDR firmado.
    if (this.kind === EXTERNAL_WALLET) return false
    // Un adaptador que se conecta (Freighter en la pagina) solo firma despues de
    // conectarse, y solo por la cuenta que el mismo entrego.
    if (signer.connected === undefined) return true
    return !!(signer.connected && (!signer.address || signer.address === this.address))
  }

  /** A SEP-7 wallet (Cosmos) can be linked by its public address. */
  get canLinkExternal() {
    return !!(this.external && typeof this.external.signExternally === 'function')
  }

  /** The linked address belongs to the SEP-7 wallet and it can be reached. */
  get signsExternally() {
    return this.linked && this.kind === EXTERNAL_WALLET && this.canLinkExternal
  }

  /**
   * 'none' sin direccion, 'sign' si el adaptador devuelve el XDR firmado,
   * 'external' si la wallet firma y envia por su cuenta, 'identity' si no hay
   * con que firmar.
   */
  get mode() {
    if (!this.linked) return 'none'
    if (this.signsExternally) return 'external'
    if (this.canSign) return 'sign'
    return 'identity'
  }

  /** The injected adapter can be connected from the wallet screen. */
  get canConnect() {
    return !!(this.signer && typeof this.signer.connect === 'function')
  }

  /**
   * Ask the external adapter for its account. The adapter keeps the secret; the
   * session only receives and links the public address it returns.
   */
  async connectSigner() {
    if (!this.canConnect) throw new Error('no hay una wallet externa para conectar')
    let result
    try {
      result = await this.signer.connect()
    } catch (error) {
      this.error = (error && error.message) || 'no se pudo conectar la wallet'
      throw error
    }
    const address = result && typeof result === 'object' ? result.address : result
    if (!this.link(address, 'freighter')) {
      if (typeof this.signer.disconnect === 'function') this.signer.disconnect()
      throw new Error(this.error)
    }
    return this.address
  }

  /**
   * Vincula la direccion publica que muestra Cosmos Wallet. No hay conexion que
   * pedir: Cosmos no habla con la pagina. Freighter, si estaba conectada, se
   * desconecta para que no quede firmando por otra cuenta.
   */
  linkExternal(value) {
    if (!this.canLinkExternal) {
      this.error = 'no hay una wallet SEP-7 para vincular'
      return false
    }
    if (!this.link(value, EXTERNAL_WALLET)) return false
    this.disconnectSigner()
    return true
  }

  disconnectSigner() {
    if (this.signer && typeof this.signer.disconnect === 'function') {
      try {
        this.signer.disconnect()
      } catch {}
    }
  }

  get short() {
    return this.address ? this.address.slice(0, 6) + '...' + this.address.slice(-6) : null
  }

  link(value, kind = null) {
    const address = String(value || '').trim()
    if (!isPublicAddress(address)) {
      this.error = 'la direccion publica no es valida'
      return false
    }
    this.address = address
    this.kind = kind
    this.error = ''
    return true
  }

  disconnect() {
    this.disconnectSigner()
    this.address = null
    this.kind = null
    this.error = ''
    this.pending = null
  }

  /** Queue XDR for the external signer; never signs inside the save layer. */
  sign(xdr, options = {}) {
    if (this.kind === EXTERNAL_WALLET) {
      return Promise.reject(
        new Error('Cosmos Wallet firma y envia ella misma: Runa no recibe el XDR firmado')
      )
    }
    if (!this.canSign) return Promise.reject(new Error('no hay un firmante externo conectado'))
    return Promise.resolve(this.signer.signTransaction(xdr, options))
  }

  /**
   * Hand the XDR to the SEP-7 wallet. It signs and submits on its own, so this
   * resolves to { mode: 'external-submit', uri } and never to a signed XDR.
   */
  signExternally(xdr, options = {}) {
    if (!this.signsExternally) {
      return Promise.reject(new Error('no hay una wallet SEP-7 vinculada'))
    }
    if (options.address && options.address !== this.address) {
      return Promise.reject(new Error('la transaccion es de otra cuenta'))
    }
    try {
      return Promise.resolve(
        this.external.signExternally(xdr, { ...options, address: this.address })
      )
    } catch (error) {
      return Promise.reject(error)
    }
  }

  toJSON() {
    if (!this.address) return null
    return this.kind === EXTERNAL_WALLET
      ? { address: this.address, wallet: EXTERNAL_WALLET }
      : { address: this.address }
  }
}

module.exports = { WalletSession, EXTERNAL_WALLET }
