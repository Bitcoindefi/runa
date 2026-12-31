// La apuesta de un duelo (lib/stake.js), con dos partidas de verdad unidas por
// una red de mentira y un contrato de mentira que hace lo mismo que
// contracts/duel-arena. Ni una prueba de aca sale a la red.

const { test } = require('brittle')
const { Presence, normalizeDuelMessage } = require('../lib/net.js')
const { Chain, sha256 } = require('../lib/stellar.js')
const { Runa } = require('../lib/game.js')
const stake = require('../lib/stake.js')
const { inviteOf } = require('../scripts/tripo-estado.js')

const HOUR = 3600
const hex = (bytes) => Buffer.from(bytes).toString('hex')
const newAddress = () => new Chain({ secret: new Chain().create() }).address
const key = (name) => ({ type: 'key', is: (...keys) => keys.includes(name) })
/** Deja correr las promesas pendientes. */
const settle = async () => {
  for (let i = 0; i < 60; i++) await Promise.resolve()
}

/** El contrato: las mismas reglas que contracts/duel-arena, en memoria. */
class Ledger {
  constructor() {
    this.duels = new Map()
    this.money = new Map()
    this.clock = 1000000
    this.txs = 0
    this.fail = null
  }

  balance(who) {
    return this.money.has(who) ? this.money.get(who) : 100
  }

  move(who, xlm) {
    this.money.set(who, this.balance(who) + xlm)
  }

  client(wallet) {
    const me = () => wallet.address
    const get = (nonce) => {
      const duel = this.duels.get(String(nonce))
      if (!duel) throw new Error('HostError: Error(Contract, #1)')
      return duel
    }
    const tx = async (name, work) => {
      await wallet.sign('xdr de ' + name)
      if (this.fail === name) {
        const error = new Error('la transaccion sigue pendiente')
        error.unsure = true
        work()
        throw error
      }
      work()
      return { status: 'SUCCESS', hash: String(++this.txs).padStart(64, '0') }
    }
    const pay = (duel, winner) => {
      duel.settled = true
      duel.winner = winner
      this.move(winner, (Number(duel.stake) / stake.STROOPS) * 2)
    }
    const back = (duel) => {
      duel.settled = true
      this.move(duel.challenger, Number(duel.stake) / stake.STROOPS)
      if (duel.script_hash_o) this.move(duel.opponent, Number(duel.stake) / stake.STROOPS)
    }
    return {
      create: (d) =>
        tx('create', () => {
          if (this.balance(me()) < d.stake / stake.STROOPS) {
            throw new Error('HostError: Error(Contract, #10)')
          }
          this.move(me(), -d.stake / stake.STROOPS)
          this.duels.set(d.nonce, {
            challenger: me(),
            opponent: d.opponent,
            stake: BigInt(d.stake),
            script_hash_c: sha256(d.script),
            script_hash_o: null,
            engine_version: d.engineVersion,
            content_hash: d.contentHash,
            accept_deadline: BigInt(this.clock + HOUR),
            settled: false,
            winner: null
          })
        }),
      accept: (nonce, script) =>
        tx('accept', () => {
          const duel = get(nonce)
          if (duel.opponent !== me()) throw new Error('HostError: Error(Contract, #4)')
          this.move(me(), -Number(duel.stake) / stake.STROOPS)
          duel.script_hash_o = sha256(script)
          duel.reveal_deadline = BigInt(this.clock + HOUR)
        }),
      concede: (nonce) =>
        tx('concede', () => {
          const duel = get(nonce)
          pay(duel, duel.challenger === me() ? duel.opponent : duel.challenger)
        }),
      cancel: (nonce) => tx('cancel', () => back(get(nonce))),
      refund: (nonce) =>
        tx('refund', () => {
          const duel = get(nonce)
          if (this.clock <= Number(duel.reveal_deadline)) {
            throw new Error('HostError: Error(Contract, #6)')
          }
          back(duel)
        }),
      reveal: (nonce, script, challenger) =>
        tx('reveal', () => {
          const duel = get(nonce)
          const hash = challenger ? duel.script_hash_c : duel.script_hash_o
          if (hex(sha256(script)) !== hex(hash)) throw new Error('HostError: Error(Contract, #5)')
          duel[challenger ? 'revealed_c' : 'revealed_o'] = script
        }),
      publishResult: (nonce, winner) =>
        tx('claim', () => {
          const duel = get(nonce)
          if (duel.claim && duel.claim !== winner) duel.contested = true
          else if (!duel.claim) {
            duel.claim = winner
            duel.settle_deadline = BigInt(this.clock + 600)
          }
        }),
      settle: (nonce) => tx('settle', () => pay(get(nonce), get(nonce).claim)),
      read: (nonce) => Promise.resolve(this.duels.get(String(nonce)) || null)
    }
  }
}

function fakeConn() {
  const handlers = {}
  return {
    destroyed: false,
    peer: null,
    on(event, listener) {
      ;(handlers[event] ||= []).push(listener)
    },
    emit(event, value) {
      for (const listener of handlers[event] || []) listener(value)
    },
    write(value) {
      if (this.peer && !this.peer.destroyed) this.peer.emit('data', value)
    },
    destroy() {
      this.destroyed = true
      this.emit('close')
    }
  }
}

/** Dos partidas en la misma ciudad, cada una con su wallet si `wallets` lo dice. */
function pair({ wallets = [true, true], challengerHosts = true } = {}) {
  const ledger = new Ledger()
  // El ganador que espera mirando la cadena no gira solo: cada vuelta la da la prueba.
  const waiting = []
  const stakes = {
    chain: (wallet) => ledger.client(wallet),
    pause: () => new Promise((resolve) => waiting.push(resolve)),
    now: () => ledger.clock * 1000
  }
  const make = (name, signs) => {
    const address = newAddress()
    const signer = {
      asked: [],
      refuse: false,
      signTransaction(xdr) {
        this.asked.push(xdr)
        if (this.refuse) throw new Error('rechazaste la firma en Freighter')
        return 'firmado'
      }
    }
    const game = new Runa({
      presence: false,
      name,
      walletSigner: signs ? signer : null,
      stakes
    })
    game.title = false
    if (signs) game.wallet.link(address)
    const presence = new Presence({ name, offline: true })
    game.attachPresence(presence)
    game.presenceStarted = true
    return { game, presence, signer, address }
  }
  const a = make('Ana', wallets[0])
  let b = make('Beto', wallets[1])
  // El de id menor ordena los pasos del duelo: se elige quien.
  while (a.presence.id < b.presence.id !== challengerHosts) b = make('Beto', wallets[1])
  a.presence.update('city', a.game.walker.x, a.game.walker.y)
  b.presence.update('city', b.game.walker.x + 1, b.game.walker.y)
  const [ca, cb] = [fakeConn(), fakeConn()]
  ca.peer = cb
  cb.peer = ca
  b.presence.onConnection(cb)
  a.presence.onConnection(ca)
  a.presence.beat()
  b.presence.beat()
  const s = { ana: a, beto: b, ledger, waiting }
  /** Un par de vueltas del juego en los dos lados, con sus promesas. */
  s.turn = async (times = 3) => {
    for (let i = 0; i < times; i++) {
      a.game.onTick()
      await settle()
      b.game.onTick()
      await settle()
    }
  }
  s.challenge = async (xlm) => {
    while (a.game.bets.canBet && a.game.bets.amount !== xlm) a.game.walletKey(key('b'))
    a.game.challengePlayer(a.game.others('city')[0])
    b.game.onTick()
  }
  return s
}

const said = (player, text) => player.game.log.some((line) => line.includes(text))

for (const challengerHosts of [true, false]) {
  test(`apuesta: los dos depositan, pelean y el que pierde le paga al otro (${challengerHosts ? 'ordena el retador' : 'ordena el rival'})`, async (t) => {
    const s = pair({ challengerHosts })
    await s.challenge(5)
    const card = inviteOf(s.beto.game)
    t.alike(card.bet, { stake: 5, ready: true, step: '' }, 'el cartel dice cuanto')
    t.ok(said(s.beto, 'Ana te desafia por 5 XLM de prueba'))

    s.beto.game.answerDuel(true)
    t.absent(s.beto.game.duel, 'aceptar no entra al Coliseo: faltan los depositos')
    await s.turn()

    t.ok(s.ana.game.duel && s.beto.game.duel, 'con los dos depositos, los dos entran')
    t.is(s.ledger.balance(s.ana.address), 95)
    t.is(s.ledger.balance(s.beto.address), 95)
    const [nonce, duel] = [...s.ledger.duels][0]
    t.is(duel.challenger, s.ana.address)
    t.is(duel.opponent, s.beto.address)
    t.is(duel.stake, 50000000n, 'cinco XLM en stroops')
    t.is(s.ana.game.duelNetwork.bet.nonce, nonce)
    t.is(s.ana.game.duelNetwork.duelId, s.beto.game.duelNetwork.duelId)

    s.beto.game.sendDuelInput({ surrender: true })
    await s.turn()
    t.absent(s.ana.game.duel)
    t.absent(s.beto.game.duel)
    t.is(s.ledger.balance(s.ana.address), 105, 'la ganadora cobro el pozo')
    t.is(s.ledger.balance(s.beto.address), 95)
    t.is(s.beto.signer.asked.length, 2, 'el que pierde firma su deposito y la derrota')
    t.is(s.ana.signer.asked.length, 1, 'la que gana, solo su deposito')
    t.ok(said(s.beto, 'pagaste el pozo de 10 XLM a Ana'))
    t.ok(said(s.ana, 'cobraste 10 XLM de prueba'), 'el aviso llega sin que ella toque nada')
    t.is(s.ana.game.bets.open.length, 0)
    t.is(s.beto.game.bets.open.length, 0)
    t.is(s.ana.game.bets.receipt.hash, s.beto.game.bets.receipt.hash, 'el mismo comprobante')
  })
}

for (const late of [true, false]) {
  test(`apuesta: la que gana ve el enlace del pago aunque la cadena se lo cuente ${late ? 'antes que' : 'a la vez que'} el rival`, async (t) => {
    const s = pair()
    await s.challenge(5)
    s.beto.game.answerDuel(true)
    await s.turn()
    // El aviso del pago queda en el camino.
    const held = []
    const send = s.beto.presence.sendDuel.bind(s.beto.presence)
    s.beto.presence.sendDuel = (kind, to, data) =>
      data.phase === 'paid' ? held.push(() => send(kind, to, data)) : send(kind, to, data)
    s.beto.game.sendDuelInput({ surrender: true })
    await s.turn()
    t.is(held.length, 1)
    t.is(s.ana.game.bets.open.length, 1, 'ella todavia no lo sabe')

    for (const look of s.waiting.splice(0)) look()
    if (late) {
      await settle()
      t.ok(said(s.ana, 'cobraste 10 XLM de prueba'), 'lo vio en la cadena')
      t.is(s.ana.game.bets.receipt.hash, '')
    }
    held[0]()
    await s.turn()
    t.is(s.ana.game.bets.open.length, 0)
    t.is(s.ana.game.bets.receipt.hash.length, 64)
    t.is(s.ana.game.bets.receipt.hash, s.beto.game.bets.receipt.hash, 'el mismo comprobante')
  })
}

test('apuesta: sin wallet que firme se acepta igual y el duelo es el de siempre', async (t) => {
  const s = pair({ wallets: [true, false] })
  await s.challenge(1)
  t.alike(inviteOf(s.beto.game).bet, { stake: 1, ready: false, step: '' })
  t.ok(said(s.beto, 'enter acepta sin apuesta'))
  s.beto.game.answerDuel(true)
  await s.turn()
  t.ok(s.ana.game.duel && s.beto.game.duel)
  t.is(s.ledger.duels.size, 0, 'nadie deposito')
  t.ok(said(s.ana, 'Beto no tiene una wallet que firme: duelo sin apuesta'))
  s.beto.game.sendDuelInput({ surrender: true })
  await s.turn()
  t.is(s.ana.signer.asked.length, 0)
  t.is(s.ana.game.bets.open.length, 0)
})

test('apuesta: sin wallet no hay apuesta que ofrecer ni tecla que la suba', async (t) => {
  const s = pair({ wallets: [false, true] })
  s.ana.game.walletKey(key('b'))
  t.is(s.ana.game.bets.amount, 0)
  await s.challenge(0)
  t.is(inviteOf(s.beto.game).bet, null)
})

test('apuesta: si el retador no firma, no queda nada abierto en ningun lado', async (t) => {
  const s = pair()
  await s.challenge(10)
  s.ana.signer.refuse = true
  s.beto.game.answerDuel(true)
  await s.turn()
  t.is(s.ledger.duels.size, 0)
  t.is(s.ana.game.duelInvite, null)
  t.is(s.beto.game.duelInvite, null)
  t.is(s.ana.game.bets.open.length, 0)
  t.ok(said(s.ana, 'apuesta cancelada: rechazaste la firma en Freighter'))
  t.absent(said(s.ana, 'quedo en el contrato'))
})

test('apuesta: si el rival no deposita, el retador recupera lo suyo', async (t) => {
  const s = pair()
  await s.challenge(10)
  s.beto.signer.refuse = true
  s.beto.game.answerDuel(true)
  await s.turn()
  t.absent(s.ana.game.duel)
  t.is(s.ledger.balance(s.ana.address), 90, 'su deposito esta en el contrato')
  t.ok(said(s.ana, 'tu apuesta quedo en el contrato'))
  t.is(s.beto.game.bets.open.length, 0, 'el rival no tiene nada que recuperar')
  t.alike(s.ana.game.bets.lines(), ['10 XLM contra Beto: depositada, sin duelo'])

  s.ana.game.walletKey(key('p'))
  await settle()
  t.is(s.ledger.balance(s.ana.address), 100, 'la retira ella sola, sin esperar')
  t.is(s.ana.game.bets.open.length, 0)
  t.ok(said(s.ana, 'volvieron tus 10 XLM'))
})

test('apuesta: cancelar con el deposito ya firmado avisa y no entra a pelear', async (t) => {
  const s = pair()
  await s.challenge(5)
  s.beto.game.answerDuel(true)
  s.ana.game.onTick()
  // Ana esta firmando; se arrepiente antes de que la wallet conteste.
  s.ana.game.onKey(key('n'))
  t.is(s.ana.game.duelInvite, null)
  await s.turn()
  t.absent(s.ana.game.duel)
  t.absent(s.beto.game.duel)
  t.is(s.beto.game.duelInvite, null)
  t.is(s.ana.game.bets.open.length, 1)
  t.ok(said(s.ana, 'tu apuesta quedo en el contrato'))
})

test('apuesta: mientras se deposita nadie camina ni abre otra cosa', async (t) => {
  const s = pair()
  await s.challenge(5)
  s.beto.game.answerDuel(true)
  const { x, y } = s.beto.game.walker
  s.beto.game.move(1, 0)
  s.beto.game.move(0, 1)
  t.alike([s.beto.game.walker.x, s.beto.game.walker.y], [x, y])
  s.beto.game.onKey(key('i'))
  t.absent(s.beto.game.inventoryOpen)
  t.is(inviteOf(s.beto.game).bet.step, 'rival-deposit')
  t.ok(s.beto.game.inviteLine().includes('esperando el deposito de Ana'))
})

for (const [name, spoil, reason] of [
  ['el monto', (duel) => (duel.stake = 10n), 'el monto de la cadena no es el del desafio'],
  ['la ficha', (duel) => (duel.script_hash_c = sha256('otra')), 'la ficha del rival no es'],
  ['las reglas', (duel) => (duel.content_hash = sha256('otras')), 'otra version de las reglas'],
  ['la wallet', (duel) => (duel.challenger = newAddress()), 'es de otras wallets']
]) {
  test(`apuesta: el rival no firma si en la cadena cambia ${name}`, async (t) => {
    const s = pair()
    await s.challenge(5)
    s.beto.game.answerDuel(true)
    s.ana.game.onTick()
    await settle()
    spoil([...s.ledger.duels.values()][0])
    await s.turn()
    t.is(s.beto.signer.asked.length, 0, 'no se le pide ninguna firma')
    t.absent(s.beto.game.duel)
    t.absent(s.ana.game.duel)
    t.ok(said(s.beto, reason))
  })
}

test('apuesta: el retador no entra si el rival firmo otra ficha', async (t) => {
  const s = pair()
  await s.challenge(5)
  s.beto.game.answerDuel(true)
  s.ana.game.onTick()
  await settle()
  s.beto.game.onTick()
  await settle()
  const duel = [...s.ledger.duels.values()][0]
  t.ok(duel.script_hash_o)
  duel.script_hash_o = sha256('una ficha mejor')
  await s.turn()
  t.absent(s.ana.game.duel)
  t.ok(said(s.ana, 'la ficha del rival no es la que firmo'))
})

test('apuesta: si el que pierde no firma, el que gana reclama y cobra igual', async (t) => {
  const s = pair()
  await s.challenge(5)
  s.beto.game.answerDuel(true)
  await s.turn()
  s.beto.signer.refuse = true
  s.beto.game.sendDuelInput({ surrender: true })
  await s.turn()
  t.ok(said(s.beto, 'el pago quedo pendiente'))
  t.is(s.beto.game.bets.lines()[0], '5 XLM contra Ana: perdiste, falta tu firma para pagar')
  t.is(s.ledger.balance(s.ana.address), 95)

  const press = async () => {
    s.ana.game.walletKey(key('p'))
    await settle()
  }
  await press()
  await press()
  await press()
  const duel = [...s.ledger.duels.values()][0]
  t.is(duel.claim, s.ana.address, 'con las dos fichas a la vista, reclama')
  await press()
  t.ok(s.ana.game.bets.error.includes('faltan 10 minutos'), s.ana.game.bets.error)
  s.ledger.clock += 601
  await press()
  t.is(s.ledger.balance(s.ana.address), 105)
  t.is(s.ana.game.bets.open.length, 0)

  s.beto.signer.refuse = false
  s.beto.game.walletKey(key('p'))
  await settle()
  t.is(s.beto.game.bets.open.length, 0, 'y al otro se le cierra sola')
  t.is(s.ledger.balance(s.beto.address), 95)
})

test('apuesta: con plata en juego se le aguanta mas silencio al rival, y despues no', async (t) => {
  const s = pair()
  const usual = s.ana.presence.goneMs
  await s.challenge(5)
  s.beto.game.answerDuel(true)
  await s.turn()
  t.ok(stake.BET_GONE_MS > 2 * usual)
  t.is(s.ana.presence.goneMs, stake.BET_GONE_MS)
  t.is(s.beto.presence.goneMs, stake.BET_GONE_MS)
  // El invitado cuenta sus ticks sin noticias del host con la misma paciencia.
  const quiet = s.beto.game.duelSilenceTicks()
  t.ok(quiet > 300 && quiet < 512, `${quiet} pasos, que entran en la cola`)
  for (let i = 0; i < 200; i++) s.beto.game.onTick()
  t.ok(s.beto.game.duel, 'trece segundos callado no cortan la pelea')
  await s.turn()
  s.beto.game.sendDuelInput({ surrender: true })
  await s.turn()
  t.absent(s.ana.game.duel)
  t.is(s.ana.presence.goneMs, usual)
  t.is(s.beto.presence.goneMs, usual)
})

test('apuesta: un duelo cortado no tiene ganador y cada uno recupera lo suyo', async (t) => {
  const s = pair()
  await s.challenge(5)
  s.beto.game.answerDuel(true)
  await s.turn()
  s.ana.game.abortDuel('sin respuesta')
  await s.turn()
  t.is(s.ana.game.bets.open[0].result, 'draw')
  t.is(s.beto.game.bets.open[0].result, 'draw')
  s.ana.game.walletKey(key('p'))
  await settle()
  t.ok(s.ana.game.bets.error.includes('faltan 60 minutos'))
  s.ledger.clock += HOUR + 1
  s.ana.game.walletKey(key('p'))
  await settle()
  s.beto.game.walletKey(key('p'))
  await settle()
  t.is(s.ledger.balance(s.ana.address), 100)
  t.is(s.ledger.balance(s.beto.address), 100, 'una sola firma devuelve las dos')
  t.is(s.beto.signer.asked.length, 1)
  t.is(s.ana.game.bets.open.length + s.beto.game.bets.open.length, 0)
})

test('apuesta: un envio sin respuesta queda anotado y se resuelve mirando la cadena', async (t) => {
  const s = pair()
  await s.challenge(5)
  s.ledger.fail = 'create'
  s.beto.game.answerDuel(true)
  await s.turn()
  s.ledger.fail = null
  t.is(s.ana.game.bets.open.length, 1, 'puede haber entrado: no se olvida')
  s.ana.game.walletKey(key('p'))
  await settle()
  t.is(s.ledger.balance(s.ana.address), 100)
})

test('apuesta: lo pendiente sobrevive al guardado, sin nada que firme', async (t) => {
  const s = pair()
  await s.challenge(5)
  s.beto.game.answerDuel(true)
  await s.turn()
  s.beto.signer.refuse = true
  s.beto.game.sendDuelInput({ surrender: true })
  await s.turn()
  const saved = JSON.parse(JSON.stringify(s.beto.game.saveState()))
  t.is(saved.bets.length, 1)
  t.alike(Object.keys(saved.bets[0]).sort(), [
    'at',
    'me',
    'name',
    'nonce',
    'result',
    'rival',
    'sheets',
    'stake'
  ])
  const again = pair().beto.game
  again.bets.restore(saved.bets)
  t.is(again.bets.open[0].result, 'lost')
  t.is(await again.bets.resolve(), false)
  t.ok(again.bets.error.startsWith('conecta la wallet G'), 'pide la wallet que aposto')
  again.bets.restore([{ nonce: 'x' }, null, { ...saved.bets[0], stake: 77 }])
  t.is(again.bets.open.length, 0, 'un guardado raro no entra')
  t.absent('bets' in s.ana.game.saveState() && !s.ana.game.bets.open.length)
})

test('apuesta: que se puede hacer sale de la cadena, no del juego', (t) => {
  const me = 'yo'
  const now = 5000 * 1000
  const base = { challenger: me, opponent: 'el', script_hash_o: 'x', reveal_deadline: 9000n }
  const act = (bet, duel) => stake.nextStep({ me, result: '', at: 0, ...bet }, duel, now).act
  t.is(act({}, null), 'gone')
  t.is(act({ at: now - 1000 }, null), 'wait', 'recien enviada: todavia puede aparecer')
  t.is(act({}, { ...base, script_hash_o: null }), 'cancel')
  t.is(act({}, { ...base, challenger: 'el', script_hash_o: null }), 'gone')
  t.is(act({ result: 'lost' }, base), 'concede')
  t.is(act({ result: 'won' }, base), 'reveal-c')
  t.is(act({ result: 'won' }, { ...base, revealed_c: 'a' }), 'reveal-o')
  t.is(act({ result: 'won' }, { ...base, revealed_c: 'a', revealed_o: 'b' }), 'claim')
  t.is(act({ result: 'draw' }, base), 'wait')
  t.is(act({ result: 'draw' }, { ...base, reveal_deadline: 4000n }), 'refund')
  const claimed = { ...base, claim: me, settle_deadline: 6000n }
  t.is(act({ result: 'won' }, claimed), 'wait')
  t.is(act({ result: 'won' }, { ...claimed, settle_deadline: 4000n }), 'settle')
  t.is(act({ result: 'won' }, { ...claimed, claim: 'el' }), 'dispute', 'el rival miente')
  t.is(act({ result: 'draw' }, { ...claimed, claim: 'el' }), 'dispute')
  t.is(act({ result: 'won' }, { ...claimed, claim: 'el', settle_deadline: 4000n }), 'late')
  t.is(act({}, { ...claimed, contested: true, settle_deadline: 4000n }), 'refund')
  t.is(act({}, { ...base, settled: true, winner: me }), 'collected')
  t.is(act({}, { ...base, settled: true, winner: 'el' }), 'paid')
  t.is(act({}, { ...base, settled: true, winner: null }), 'returned')
})

test('apuesta: una oferta mal escrita no viaja', (t) => {
  const raw = (bet, kind = 'challenge') =>
    normalizeDuelMessage({
      type: 'duel',
      kind,
      messageId: 'a:1',
      from: 'a',
      to: 'b',
      duelId: 'd',
      stats: {},
      bet
    })
  const address = newAddress()
  const good = { stake: 5, nonce: '123', address }
  t.alike(raw({ ...good, extra: 'x' }).bet, good)
  for (const bad of [
    { ...good, stake: 0 },
    { ...good, stake: 1.5 },
    { ...good, stake: '5' },
    { ...good, stake: 1e9 },
    { ...good, nonce: '01' },
    { ...good, nonce: 123 },
    { ...good, address: 'S' + address.slice(1) },
    { ...good, address: address + '\n' },
    'nada',
    null
  ]) {
    t.absent('bet' in raw(bad), JSON.stringify(bad))
  }
  t.alike(raw({ address, stake: 5 }, 'accept').bet, { address })
  t.absent('bet' in raw({ address: 'x' }, 'accept'))
  const step = (extra) =>
    normalizeDuelMessage({
      type: 'duel',
      kind: 'bet',
      messageId: 'a:1',
      from: 'a',
      to: 'b',
      duelId: 'd',
      ...extra
    })
  t.is(step({ phase: 'robar', nonce: '1' }), null)
  t.is(step({ phase: 'paid' }), null)
  t.absent('hash' in step({ phase: 'paid', nonce: '1', hash: '<b>' }))
  t.is(step({ phase: 'paid', nonce: '1', hash: 'a'.repeat(64) }).hash.length, 64)
})

test('apuesta: la ficha es la misma de los dos lados y el numero entra justo', (t) => {
  const game = new Runa({ presence: false, name: 'Ana' })
  const mine = game.duelStats()
  const theirs = JSON.parse(JSON.stringify(mine))
  t.is(stake.sheetOf(mine), stake.sheetOf(theirs))
  t.is(stake.canonical({ b: 1, a: [2, { d: 3, c: undefined }] }), '{"a":[2,{"d":3}],"b":1}')
  t.is(stake.rulesText(), stake.rulesText())
  t.ok(/^[1-9]\d{0,15}$/.test(stake.newNonce(() => 0)))
  t.is(BigInt(stake.newNonce(() => 1 - 2 ** -53)) <= BigInt(Number.MAX_SAFE_INTEGER), true)
})

test('apuesta: la pantalla de la wallet dice cuanto, que falta y donde verlo', (t) => {
  const { withLanguage } = require('../lib/locale.js')
  const s = pair()
  const game = s.ana.game
  t.ok(game.walletPane(100).includes('apuesta del proximo desafio: ninguna'))
  game.walletKey(key('b'))
  t.ok(game.walletPane(100).includes('apuesta del proximo desafio: 1 XLM de prueba'))
  const english = withLanguage('en', () => game.walletPane(100))
  t.ok(english.includes('stake for your next challenge: 1 test XLM'), english)
  t.ok(english.includes('B  change the stake'))
  game.bets.receipt = { text: 'cobraste 10 XLM de prueba: le ganaste a Beto', hash: 'f'.repeat(64) }
  const paid = withLanguage('en', () => game.walletPane(100))
  t.ok(paid.includes('you collected 10 test XLM: you beat Beto'), paid)
  t.ok(paid.includes('https://stellar.expert/explorer/testnet/tx/' + 'f'.repeat(20)))
})
