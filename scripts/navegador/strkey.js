'use strict'

// Lo unico que la pagina 2.5D le pide hoy a vendor/stellar-base.bundle.js: saber
// si una direccion de Stellar esta bien escrita. La libreria entera son 458 KB,
// un tercio del juego, y en un telefono se nota al arrancar; build-juego.js la
// cambia por esto. La terminal y las pruebas siguen usando la de verdad.
//
// Quien necesite firmar, armar transacciones o verificar recibos en la pagina
// tiene que cargar la libreria completa en ese momento, con loadWhole() (lo hace
// lib/stellar.js loadBase): es cadena.js, al lado de juego.js, y se baja una sola
// vez. Pedirle algo mas a esta falla con un error que lo dice, en vez de seguir
// con algo a medias.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
// El primer byte dice que es: G una cuenta, C un contrato.
const ACCOUNT = 6 << 3
const CONTRACT = 2 << 3

// CRC16-XModem, la suma que cierra cada direccion.
function crc16(bytes) {
  let crc = 0
  for (const byte of bytes) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1
    crc &= 0xffff
  }
  return crc
}

// 56 letras en base32 son 35 bytes justos: tipo, clave de 32 y suma de 2.
function valid(text, kind) {
  if (typeof text !== 'string' || text.length !== 56) return false
  const bytes = []
  let bits = 0
  let held = 0
  for (const letter of text) {
    const value = ALPHABET.indexOf(letter)
    if (value === -1) return false
    held = (held << 5) | value
    bits += 5
    if (bits < 8) continue
    bits -= 8
    bytes.push((held >> bits) & 0xff)
    held &= (1 << bits) - 1
  }
  if (bytes[0] !== kind) return false
  return crc16(bytes.slice(0, 33)) === (bytes[33] | (bytes[34] << 8))
}

const only = {
  StrKey: {
    isValidEd25519PublicKey: (text) => valid(text, ACCOUNT),
    isValidContract: (text) => valid(text, CONTRACT)
  },
  // La direccion es relativa a juego.js: build-juego.js la deja sin empaquetar.
  loadWhole: () => import('./cadena.js').then((whole) => whole.default)
}

module.exports = new Proxy(only, {
  get(target, name) {
    if (name in target || typeof name === 'symbol' || name === '__esModule') return target[name]
    throw new Error(`stellar-base no va entera en la pagina: falta ${name} (navegador/strkey.js)`)
  }
})
