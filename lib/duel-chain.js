'use strict'

const { Chain, loadBase, scVal, sha256 } = require('./stellar.js')

function bytes32(value, label) {
  const bytes = Buffer.from(value)
  if (bytes.length !== 32) throw new Error(label + ' debe tener 32 bytes')
  return scVal(bytes, 'bytes')
}

function signedXdr(value) {
  if (typeof value === 'string') return value
  if (value && typeof value.signedTxXdr === 'string') return value.signedTxXdr
  if (value && typeof value.xdr === 'string') return value.xdr
  throw new Error('el firmante no devolvio XDR firmado')
}

/** Wallet-safe client for contracts/duel-arena. */
class DuelChain {
  constructor(opts = {}) {
    this.chain = opts.chain || new Chain()
    this.wallet = opts.wallet
    this.contractId = opts.contractId || ''
  }

  get ready() {
    const wallet = this.wallet
    return !!(
      wallet &&
      wallet.linked &&
      (wallet.canSign || wallet.signsExternally) &&
      this.contractId
    )
  }

  hashScript(script) {
    return sha256(script)
  }

  /**
   * Prepara, hace firmar y envia una llamada. Si se corta despues de enviar, el
   * error lleva `unsure`: la transaccion puede haber entrado igual.
   */
  async invoke(method, args) {
    if (!this.ready) throw new Error('falta contrato o firmante externo')
    const xdr = await this.chain.prepareInvocation({
      source: this.wallet.address,
      contractId: this.contractId,
      method,
      args
    })
    // Cosmos Wallet (SEP-7) firma y envia por su cuenta: el juego no ve el XDR
    // firmado ni el hash, y el resultado hay que leerlo despues en la cadena.
    if (this.wallet.signsExternally) {
      const handed = await this.wallet.signExternally(xdr, {
        networkPassphrase: this.chain.net.passphrase,
        address: this.wallet.address
      })
      return { status: 'EXTERNAL', mode: handed && handed.mode, uri: handed && handed.uri }
    }
    const signed = signedXdr(
      await this.wallet.sign(xdr, {
        networkPassphrase: this.chain.net.passphrase,
        address: this.wallet.address
      })
    )
    const sent = await unsure(() => this.chain.sendSigned(signed))
    if (!sent || sent.status !== 'PENDING' || !sent.hash) {
      throw new Error((sent && sent.errorResultXdr) || 'Stellar rechazo la transaccion')
    }
    const result = await unsure(() => this.chain.waitForTransaction(sent.hash))
    if (!result || result.status !== 'SUCCESS') {
      throw new Error((result && result.resultXdr) || 'la transaccion Stellar fallo')
    }
    return { ...result, hash: sent.hash }
  }

  /** El reto con la apuesta depositada. `stake` va en stroops. */
  async create({ nonce, opponent, stake, script, engineVersion, contentHash }) {
    await loadBase()
    return this.invoke('create_duel', [
      scVal(BigInt(nonce), 'u64'),
      scVal(this.wallet.address, 'address'),
      scVal(opponent, 'address'),
      scVal(BigInt(stake), 'i128'),
      bytes32(this.hashScript(script), 'scriptHash'),
      scVal(String(engineVersion), 'string'),
      bytes32(contentHash, 'contentHash')
    ])
  }

  async accept(nonce, script) {
    await loadBase()
    return this.invoke('accept_duel', [
      scVal(BigInt(nonce), 'u64'),
      bytes32(this.hashScript(script), 'scriptHash'),
      scVal(this.wallet.address, 'address')
    ])
  }

  async reveal(nonce, script, challenger) {
    await loadBase()
    return this.invoke(challenger ? 'reveal_challenger' : 'reveal_opponent', [
      scVal(BigInt(nonce), 'u64'),
      scVal(String(script), 'string')
    ])
  }

  async publishResult(nonce, winner) {
    await loadBase()
    return this.invoke('publish_result', [scVal(BigInt(nonce), 'u64'), scVal(winner, 'address')])
  }

  /** El que perdio firma la derrota y el contrato le paga al rival en el acto. */
  async concede(nonce) {
    await loadBase()
    return this.invoke('concede', [
      scVal(BigInt(nonce), 'u64'),
      scVal(this.wallet.address, 'address')
    ])
  }

  /** El retador retira su apuesta mientras nadie la acepto. */
  async cancel(nonce) {
    await loadBase()
    return this.invoke('cancel_duel', [scVal(BigInt(nonce), 'u64')])
  }

  /** Vencido el plazo, cada apuesta vuelve a su dueno. */
  async refund(nonce) {
    await loadBase()
    return this.invoke('refund', [scVal(BigInt(nonce), 'u64')])
  }

  /** Cobrar un reclamo que nadie discutio, vencido su plazo. */
  async settle(nonce) {
    await loadBase()
    return this.invoke('settle', [scVal(BigInt(nonce), 'u64')])
  }

  /** El duelo como esta en el contrato, o null si no existe. No firma nada. */
  async read(nonce) {
    await loadBase()
    try {
      return await this.chain.readContract({
        source: this.wallet.address,
        contractId: this.contractId,
        method: 'duel',
        args: [scVal(BigInt(nonce), 'u64')]
      })
    } catch (error) {
      if (/Error\(Contract, #1\)/.test(String(error && error.message))) return null
      throw error
    }
  }
}

/** Marca el error de un paso que pudo haber llegado a la red. */
async function unsure(step) {
  try {
    return await step()
  } catch (error) {
    error.unsure = true
    throw error
  }
}

module.exports = { DuelChain, signedXdr }
