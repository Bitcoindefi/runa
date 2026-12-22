// El validador de direcciones de la pagina (scripts/navegador/strkey.js) contra
// stellar-base, que es a quien reemplaza en el paquete.

const { test } = require('brittle')
require('../lib/stellar.js')
const base = require('../vendor/stellar-base.bundle.js')
const chico = require('../scripts/navegador/strkey.js')

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

test('strkey: contesta lo mismo que stellar-base', (t) => {
  const samples = ['', 'G', null, undefined, 7, 'g'.repeat(56), 'A'.repeat(56), 'G'.repeat(56)]
  for (let i = 0; i < 40; i++) {
    const pair = base.Keypair.random()
    const account = pair.publicKey()
    const contract = base.StrKey.encodeContract(pair.rawPublicKey())
    for (const good of [account, contract]) {
      const at = (i * 7) % 56
      const other = LETTERS[(LETTERS.indexOf(good[at]) + 1 + (i % 30)) % 32]
      samples.push(good, good.toLowerCase(), good + 'A', good.slice(1), ' ' + good)
      samples.push(good.slice(0, at) + other + good.slice(at + 1))
      samples.push(good.slice(0, 20) + good[21] + good[20] + good.slice(22))
    }
    samples.push(pair.secret())
  }
  let accounts = 0
  let contracts = 0
  let wrong = 0
  for (const text of samples) {
    const account = base.StrKey.isValidEd25519PublicKey(text)
    const contract = base.StrKey.isValidContract(text)
    if (account) accounts++
    if (contract) contracts++
    if (chico.StrKey.isValidEd25519PublicKey(text) !== account) wrong++
    if (chico.StrKey.isValidContract(text) !== contract) wrong++
  }
  t.is(wrong, 0, `${samples.length} textos, las mismas respuestas`)
  t.ok(accounts >= 40 && contracts >= 40, 'con direcciones buenas de los dos tipos')
})

test('strkey: pedirle otra cosa falla y lo dice', (t) => {
  t.exception(() => chico.Keypair, /no va entera en la pagina: falta Keypair/)
  t.exception(() => new chico.TransactionBuilder(), /TransactionBuilder/)
})
