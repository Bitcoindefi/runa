'use strict'

// La segunda wallet de la pagina: Cosmos Wallet (o cualquier wallet SEP-7).
// Cosmos es una app de telefono y una extension sin content scripts, asi que la
// pagina no puede hablarle como a Freighter. Lo que si puede es abrir un enlace
// SEP-7 (web+stellar:tx?xdr=...), que el navegador entrega a la wallet que se
// registro para ese esquema.
//
// Ese camino es distinto de Freighter y aca no se disimula: la wallet firma y
// envia la transaccion por su cuenta, y la pagina no recibe el XDR firmado (eso
// pediria un callback, que Runa no tiene). Por eso este adaptador no tiene
// signTransaction: tiene signExternally, que arma el enlace, lo abre y devuelve
// { mode: 'external-submit', uri }. La clave secreta queda en la wallet.
//
// Solo TESTNET: el enlace lleva la passphrase de testnet y cualquier otra se
// rechaza antes de armarlo. Runa no puede leer la red de Cosmos; el enlace se la
// pide a la wallet.
//
// Estandar: https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0007.md

const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015'
const SCHEME = 'web+stellar:'
// SEP-7 limita msg a 300 caracteres.
const MSG_MAX = 300
const MODE = 'external-submit'
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const PUBLIC_KEY = /^G[A-Z2-7]{55}$/

function walletError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

/**
 * Arma un enlace SEP-7 `tx` para TESTNET. Cada valor va con encodeURIComponent:
 * el XDR en base64 lleva `+`, `/` y `=`, y la passphrase espacios y `;`.
 * @param {object} opts
 * @param {string} opts.xdr la transaccion sin firmar, en base64
 * @param {string} [opts.networkPassphrase] solo se acepta la de testnet
 * @param {string} [opts.pubkey] la cuenta que tiene que firmar
 * @param {string} [opts.msg] un texto para el jugador (300 como maximo)
 * @returns {string}
 */
function buildTxUri(opts = {}) {
  const passphrase = opts.networkPassphrase || TESTNET_PASSPHRASE
  if (passphrase !== TESTNET_PASSPHRASE) {
    throw walletError('wrong-network', 'solo se firma en TESTNET')
  }
  const xdr = String(opts.xdr || '').trim()
  if (!xdr || !BASE64.test(xdr)) throw walletError('xdr', 'la transaccion no es un XDR valido')
  const params = [
    ['xdr', xdr],
    ['network_passphrase', passphrase]
  ]
  if (opts.pubkey) {
    if (!PUBLIC_KEY.test(opts.pubkey)) {
      throw walletError('wrong-account', 'la direccion publica no es valida')
    }
    params.push(['pubkey', opts.pubkey])
  }
  // Por letras y no por unidades UTF-16: cortar un emoji a la mitad deja un
  // sustituto suelto y encodeURIComponent tira URIError.
  if (opts.msg) params.push(['msg', Array.from(String(opts.msg)).slice(0, MSG_MAX).join('')])
  const query = params.map(([name, value]) => name + '=' + encodeURIComponent(value)).join('&')
  return SCHEME + 'tx?' + query
}

// En la pagina, una pestana nueva: el navegador se la pasa a la wallet que
// registro web+stellar (o no hace nada si no hay ninguna). Navegar la pestana
// del juego la sacaria de la partida si el registro es una pagina web.
function openInBrowser(uri) {
  const page = globalThis.window
  if (!page || typeof page.open !== 'function') {
    throw walletError('no-browser', 'no hay navegador para abrir el enlace SEP-7')
  }
  page.open(uri, '_blank', 'noopener')
}

class Sep7Signer {
  /**
   * @param {object} [opts]
   * @param {Function} [opts.open] como abrir el enlace (una falsa en las pruebas)
   * @param {string} [opts.name] el nombre de la wallet para la pantalla
   * @param {string} [opts.msg] el texto que la wallet muestra al firmar
   */
  constructor(opts = {}) {
    this.open = opts.open || openInBrowser
    this.name = opts.name || 'Cosmos Wallet'
    this.msg = opts.msg || 'Runa: transaccion de duelo en Stellar TESTNET'
    this.mode = MODE
    this.network = 'TESTNET'
    this.passphrase = TESTNET_PASSPHRASE
  }

  /**
   * Abre el XDR en la wallet. La wallet firma y envia; aca no vuelve nada firmado.
   * @returns {{ mode: string, uri: string }}
   */
  signExternally(xdr, opts = {}) {
    const uri = buildTxUri({
      xdr,
      networkPassphrase: opts.networkPassphrase,
      pubkey: opts.address,
      msg: opts.msg || this.msg
    })
    this.open(uri)
    return { mode: MODE, uri }
  }
}

function createSep7Signer(opts) {
  return new Sep7Signer(opts)
}

module.exports = { Sep7Signer, createSep7Signer, buildTxUri, TESTNET_PASSPHRASE, MODE }
