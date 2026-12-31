#!/usr/bin/env node
'use strict'

// Comprueba contra Stellar TESTNET el contrato de duelos que lee el juego
// (lib/stellar-testnet.json), sin firmar nada y sin claves:
//
//  1. lee la instancia del contrato: el wasm desplegado y el token del
//     constructor tienen que ser los que dice la configuracion;
//  2. simula duel(0), un metodo de solo lectura: un duelo que no existe tiene
//     que volver con Error(Contract, #1), NoSuchDuel. Eso prueba que el id
//     responde y que es duel-arena.
//
//   node scripts/duel-arena-testnet.js

// El bundle es el de navegador (vendor/README.md): pide `self` al evaluarse.
if (typeof globalThis.self === 'undefined') globalThis.self = globalThis
const base = require('../vendor/stellar-base.bundle.js')
const config = require('../lib/stellar-testnet.json')

const arena = config.duelArena

async function rpc(method, params) {
  const res = await fetch(config.rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  })
  const body = await res.json()
  if (body.error) throw new Error(method + ': ' + JSON.stringify(body.error))
  return body.result
}

async function readInstance() {
  const key = base.xdr.LedgerKey.contractData(
    new base.xdr.LedgerKeyContractData({
      contract: new base.Address(arena.contractId).toScAddress(),
      key: base.xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: base.xdr.ContractDataDurability.persistent()
    })
  )
  const result = await rpc('getLedgerEntries', { keys: [key.toXDR('base64')] })
  if (!result.entries || !result.entries.length) throw new Error('el contrato no esta en testnet')
  const data = base.xdr.LedgerEntryData.fromXDR(result.entries[0].xdr, 'base64')
  const instance = data.contractData().val().instance()
  const wasmHash = instance.executable().wasmHash().toString('hex')
  let token = null
  for (const entry of instance.storage() || []) {
    // DataKey::Token: un enum de Soroban viaja como un vector con su nombre.
    if (String(base.scValToNative(entry.key())) === 'Token') {
      token = base.Address.fromScVal(entry.val()).toString()
    }
  }
  return { wasmHash, token, ledger: result.latestLedger }
}

function simulateMissingDuel() {
  const source = new base.Account(arena.deployer, '0')
  const tx = new base.TransactionBuilder(source, {
    fee: '100',
    networkPassphrase: config.networkPassphrase
  })
    .addOperation(
      new base.Contract(arena.contractId).call('duel', base.nativeToScVal(0n, { type: 'u64' }))
    )
    .setTimeout(60)
    .build()
  return rpc('simulateTransaction', { transaction: tx.toXDR() })
}

async function main() {
  const instance = await readInstance()
  console.log('contrato ' + arena.contractId + ' (ledger ' + instance.ledger + ')')
  console.log('wasm ' + instance.wasmHash)
  console.log('token ' + instance.token)
  if (instance.wasmHash !== arena.wasmHash) throw new Error('el wasm desplegado no coincide')
  if (instance.token !== arena.token) throw new Error('el token del contrato no coincide')

  const sim = await simulateMissingDuel()
  const error = String(sim.error || '')
  console.log('duel(0): ' + (error.match(/Error\(Contract, #\d+\)/) || [error || 'sin error'])[0])
  if (!error.includes('Error(Contract, #1)')) throw new Error('duel(0) deberia dar NoSuchDuel')
  console.log('ok: duel-arena responde en TESTNET')
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
