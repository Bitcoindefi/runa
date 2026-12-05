'use strict'

let isPublicAddress = () => false
try {
  isPublicAddress = require('./stellar.js').isPublicAddress || isPublicAddress
} catch {}

/**
 * Wallet identity kept by the terminal game.
 *
 * A public address is safe to persist. Signing authority is deliberately an
 * injected adapter: the game never asks for, receives or saves a secret seed.
 */
class WalletSession {
  constructor(opts = {}) {
    this.address = null
    this.signer = opts.signer || null
    this.error = ''
    this.pending = null
    if (opts.address) this.link(opts.address)
  }

  get linked() {
    return this.address !== null
  }

  get canSign() {
    const signer = this.signer
    if (!signer || typeof signer.signTransaction !== 'function') return false
    // Un adaptador que se conecta (Freighter en la pagina) solo firma despues de
    // conectarse, y solo por la cuenta que el mismo entrego.
    if (signer.connected === undefined) return true
    return !!(signer.connected && (!signer.address || signer.address === this.address))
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
    if (!this.link(address)) {
      if (typeof this.signer.disconnect === 'function') this.signer.disconnect()
      throw new Error(this.error)
    }
    return this.address
  }

  get short() {
    return this.address ? this.address.slice(0, 6) + '...' + this.address.slice(-6) : null
  }

  link(value) {
    const address = String(value || '').trim()
    if (!isPublicAddress(address)) {
      this.error = 'la direccion publica no es valida'
      return false
    }
    this.address = address
    this.error = ''
    return true
  }

  disconnect() {
    if (this.signer && typeof this.signer.disconnect === 'function') {
      try {
        this.signer.disconnect()
      } catch {}
    }
    this.address = null
    this.error = ''
    this.pending = null
  }

  /** Queue XDR for the external signer; never signs inside the save layer. */
  sign(xdr, options = {}) {
    if (!this.canSign) return Promise.reject(new Error('no hay un firmante externo conectado'))
    return Promise.resolve(this.signer.signTransaction(xdr, options))
  }

  toJSON() {
    return this.address ? { address: this.address } : null
  }
}

module.exports = { WalletSession }
