'use strict'

/**
 * runa: la apuesta de un duelo.
 *
 * La pelea sigue siendo la de siempre, de juego a juego y sin servidor. Lo que
 * agrega este archivo es el pozo: los dos depositan lo mismo en el contrato
 * duel-arena de Stellar TESTNET (contracts/duel-arena) antes de entrar al
 * Coliseo y el contrato se lo paga a quien gana.
 *
 * El orden, y por que es ese:
 *
 *  1. El desafio lleva el monto, un numero de duelo al azar y la direccion del
 *     retador. El rival lo ve antes de aceptar y contesta con la suya.
 *  2. El retador deposita (`create_duel`) con el nombre del rival, el monto y el
 *     hash de la ficha con la que pelea.
 *  3. El rival lee ese duelo en la cadena, comprueba que diga lo mismo que el
 *     desafio y deposita (`accept_duel`). No le cree al mensaje: le cree al
 *     contrato.
 *  4. El retador comprueba el deposito del rival y recien ahi empieza el duelo.
 *  5. Al terminar, el que perdio firma la derrota (`concede`) y el contrato paga
 *     en el acto. Es el unico veredicto que nadie puede inventar: solo le cuesta
 *     plata a quien lo firma.
 *
 * Si algo se corta, la plata no queda trabada: `nextStep` lee el duelo en la
 * cadena y dice que se puede hacer (retirar, pagar, reclamar, recuperar). Por
 * eso lo unico que se guarda en la partida es la lista de apuestas abiertas.
 *
 * Nada de esto corre sin una wallet que firme, y nunca pide una clave.
 */

const { Chain, loadBase, sha256 } = require('./stellar.js')
const { DuelChain } = require('./duel-chain.js')
const { COMBAT_RULES } = require('./combat-rules.js')
const { SKILLS } = require('./skills.js')
const CONTENT = require('./content.js')
const { duelArena } = require('./stellar-testnet.json')

// Sin red no hay duelo que apostar: la falta de net.js no es un error.
let cardOf = (stats) => stats
try {
  cardOf = require('./net.js').cardOf || cardOf
} catch {}

/** Lo que se puede apostar, en XLM de prueba. El 0 es el duelo de siempre. */
const STAKES = Object.freeze([0, 1, 5, 10])
const STROOPS = 10000000
/** La version de las reglas del duelo que firma cada lado. */
const ENGINE = 'runa-duel/1'
/** Cuantas apuestas abiertas recuerda una partida. */
const MAX_OPEN = 8
/** Cuanto se le insiste a la cadena con un deposito recien hecho. */
const READ_TRIES = 8
const READ_EVERY_MS = 1500
/** Cuanto espera el ganador, mirando solo, a que el otro firme. */
const WATCH_TRIES = 45
const WATCH_EVERY_MS = 4000
/**
 * Cuanto silencio del rival aguanta un duelo con apuesta. Cortarlo deja los dos
 * depositos quietos una hora, y una compu sin placa de video se congela mas de
 * diez segundos al armar el Coliseo. Los pasos de ese rato (15 por segundo)
 * entran en la cola del duelo (DUEL_QUEUE_MAX en lib/game.js).
 */
const BET_GONE_MS = 25000
/** Lo que vive una transaccion enviada: antes de eso, que no este no dice nada. */
const IN_FLIGHT_MS = 5 * 60000

/** El mismo texto en las dos maquinas: claves en orden y nada de funciones. */
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined && typeof value[key] !== 'function')
      .sort()
    return (
      '{' + keys.map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
    )
  }
  if (typeof value === 'function' || value === undefined) return 'null'
  return JSON.stringify(value)
}

/** La ficha de un luchador como la ve el rival por la red. */
function sheetOf(stats) {
  return canonical(cardOf(stats))
}

/** Las reglas y los numeros con los que se pelea: su hash queda en el duelo. */
function rulesText() {
  return canonical({ rules: COMBAT_RULES, skills: SKILLS, items: CONTENT.items })
}

const hex = (bytes) => (bytes ? Buffer.from(bytes).toString('hex') : '')

/** Un numero de duelo que entra justo en un entero de JavaScript. */
function newNonce(random = Math.random) {
  return String(Math.floor(random() * 0x1fffffffffffff) + 1)
}

/**
 * Que se puede hacer con una apuesta segun lo que dice la cadena.
 *
 * @param {{me: string, result: string, at?: number}} bet `result`: 'won', 'lost',
 *   'draw' o ''; `at`, cuando se anoto
 * @param {object|null} duel el duelo como lo devuelve el contrato
 * @param {number} now en milisegundos
 * @returns {{act: string, until?: number}}
 */
function nextStep(bet, duel, now) {
  const landed = (Number(bet.at) || 0) + IN_FLIGHT_MS
  const gone = now > landed ? { act: 'gone' } : { act: 'wait', until: landed }
  if (!duel) return gone
  if (duel.settled) {
    if (!duel.winner) return { act: 'returned' }
    return { act: duel.winner === bet.me ? 'collected' : 'paid' }
  }
  if (!duel.script_hash_o) return duel.challenger === bet.me ? { act: 'cancel' } : gone
  if (bet.result === 'lost') return { act: 'concede' }
  const at = (seconds) => Number(seconds) * 1000
  if (duel.claim) {
    const until = at(duel.settle_deadline)
    const over = now > until
    if (duel.contested) return over ? { act: 'refund' } : { act: 'wait', until }
    if (duel.claim === bet.me) return over ? { act: 'settle' } : { act: 'wait', until }
    // El rival dice que gano y este lado no perdio: se le discute a tiempo.
    return over ? { act: 'late' } : { act: 'dispute', until }
  }
  const until = at(duel.reveal_deadline)
  if (now > until) return { act: 'refund' }
  if (bet.result !== 'won') return { act: 'wait', until }
  if (!duel.revealed_c) return { act: 'reveal-c' }
  if (!duel.revealed_o) return { act: 'reveal-o' }
  return { act: 'claim' }
}

/** Los errores del contrato (contracts/duel-arena, enum Error) en castellano. */
const CONTRACT_ERRORS = {
  1: 'ese duelo no esta en el contrato',
  2: 'ese numero de duelo ya se uso: desafia de nuevo',
  3: 'el duelo ya paso a otra etapa',
  4: 'esa wallet no es de este duelo',
  6: 'todavia no vence el plazo del contrato',
  7: 'esa apuesta ya se cerro',
  // El mismo numero usa el token para el saldo; una apuesta de cero no sale de aca.
  10: 'no te alcanza el saldo de prueba: pedile XLM a Friendbot',
  11: 'los dos juegan con la misma wallet',
  12: 'se paso el plazo del contrato'
}

function explain(error) {
  const text = String((error && error.message) || error || '')
  const code = /Error\(Contract, #(\d+)\)/.exec(text)
  if (code && CONTRACT_ERRORS[code[1]]) return CONTRACT_ERRORS[code[1]]
  return text.split('\n')[0].slice(0, 120) || 'la transaccion Stellar fallo'
}

const BET_FIELDS = ['nonce', 'stake', 'me', 'rival', 'name', 'result', 'at', 'sheets']

class Stakes {
  /**
   * @param {object} game la partida (lib/game.js Runa)
   * @param {object} [opts]
   * @param {(wallet: object) => object} [opts.chain] el cliente del contrato (uno falso en las pruebas)
   * @param {(ms: number) => Promise<void>} [opts.pause]
   * @param {() => number} [opts.now]
   */
  constructor(game, opts = {}) {
    this.game = game
    this.makeChain =
      opts.chain ||
      ((wallet) => new DuelChain({ chain: new Chain(), wallet, contractId: duelArena.contractId }))
    this.pause = opts.pause || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
    this.now = opts.now || Date.now
    this.amount = 0
    /** Las apuestas con plata en el contrato, o que podrian tenerla. */
    this.open = []
    /** Lo que se esta firmando o esperando, para la pantalla de la wallet. */
    this.busy = ''
    this.error = ''
    /** El ultimo pago: `{ text, hash }` y, al cerrar una apuesta, `nonce` y `peerId`. */
    this.receipt = null
  }

  /** Con wallet que firme y lugar para anotar otra apuesta. */
  get canBet() {
    return this.game.wallet.canSign && this.open.length < MAX_OPEN
  }

  chain() {
    return this.makeChain(this.game.wallet)
  }

  /** Pasa a la apuesta siguiente: 0, 1, 5, 10 y otra vez 0. */
  raise() {
    if (!this.canBet) return false
    this.amount = STAKES[(STAKES.indexOf(this.amount) + 1) % STAKES.length]
    return true
  }

  /** Lo que viaja en el desafio, o null si es un duelo de los de siempre. */
  offer() {
    if (!this.canBet || !this.amount) return null
    return { stake: this.amount, nonce: newNonce(), address: this.game.wallet.address }
  }

  // --- Antes del duelo ---------------------------------------------------------

  /** El rival acepta apostar: contesta con su direccion y espera el deposito. */
  agree(invite) {
    const { game } = this
    if (invite.deal) return false
    if (invite.bet.address === game.wallet.address) {
      return this.callOff(invite, CONTRACT_ERRORS[11])
    }
    invite.mine = game.duelStats()
    invite.deal = { step: 'rival-deposit' }
    game.presence.sendDuel('accept', invite.peerId, {
      duelId: invite.duelId,
      stats: invite.mine,
      bet: { address: game.wallet.address }
    })
    game.say(`aceptaste apostar ${invite.bet.stake} XLM: falta el deposito de ${invite.name}`)
    return true
  }

  record(invite, rival, sheets) {
    const bet = {
      nonce: invite.bet.nonce,
      stake: invite.bet.stake,
      me: this.game.wallet.address,
      rival,
      name: invite.name,
      result: '',
      at: this.now(),
      sheets,
      duelId: invite.duelId,
      peerId: invite.peerId
    }
    this.open.push(bet)
    this.game.saveCurrent()
    return bet
  }

  drop(bet) {
    this.open = this.open.filter((one) => one !== bet)
    this.game.saveCurrent()
  }

  /** El que reto deposita primero, contra la direccion que mando el rival. */
  async deposit(invite, message) {
    const { game } = this
    if (message.bet.address === game.wallet.address) {
      return this.callOff(invite, CONTRACT_ERRORS[11])
    }
    const sheets = { c: sheetOf(invite.mine), o: sheetOf(message.stats) }
    const bet = this.record(invite, message.bet.address, sheets)
    invite.deal = { step: 'my-deposit', bet, stats: message.stats }
    game.say(`${invite.name} acepto apostar ${bet.stake} XLM: firma tu deposito en la wallet`)
    const sent = await this.sign(invite, bet, (chain) =>
      chain.create({
        nonce: bet.nonce,
        opponent: bet.rival,
        stake: bet.stake * STROOPS,
        script: sheets.c,
        engineVersion: ENGINE,
        contentHash: sha256(rulesText())
      })
    )
    if (!sent) return false
    invite.deal.step = 'rival-deposit'
    game.say(`tu deposito esta en el contrato: falta el de ${invite.name}`)
    return this.tell(invite, 'created')
  }

  /** El rival comprueba en la cadena el duelo que le ofrecen, y deposita. */
  async match(invite) {
    const { game } = this
    if (!invite.deal || invite.deal.step !== 'rival-deposit' || invite.deal.bet) return false
    invite.deal.step = 'check'
    const sheets = { c: sheetOf(invite.stats), o: sheetOf(invite.mine) }
    let problem = ''
    try {
      const duel = await this.look(invite.bet.nonce, (one) => !!one)
      problem = this.mismatch(invite, duel, sheets)
    } catch (error) {
      problem = explain(error)
    }
    if (game.duelInvite !== invite) return false
    if (problem) return this.callOff(invite, problem)
    const bet = this.record(invite, invite.bet.address, sheets)
    invite.deal = { step: 'my-deposit', bet }
    game.say(`${invite.name} ya deposito: firma tus ${bet.stake} XLM en la wallet`)
    const sent = await this.sign(invite, bet, (chain) => chain.accept(bet.nonce, sheets.o))
    if (!sent) return false
    invite.deal.step = 'start'
    return this.tell(invite, 'funded')
  }

  /** Que tiene de distinto el duelo de la cadena con el que ofrecieron, o ''. */
  mismatch(invite, duel, sheets) {
    if (!duel) return 'el deposito del rival no aparece en la cadena'
    if (duel.settled || duel.script_hash_o) return CONTRACT_ERRORS[3]
    if (duel.challenger !== invite.bet.address || duel.opponent !== this.game.wallet.address) {
      return 'el duelo de la cadena es de otras wallets'
    }
    if (BigInt(duel.stake) !== BigInt(invite.bet.stake * STROOPS)) {
      return 'el monto de la cadena no es el del desafio'
    }
    if (hex(duel.script_hash_c) !== hex(sha256(sheets.c))) {
      return 'la ficha del rival no es la que firmo'
    }
    if (duel.engine_version !== ENGINE || hex(duel.content_hash) !== hex(sha256(rulesText()))) {
      return 'el rival juega con otra version de las reglas'
    }
    return ''
  }

  /** Con los dos depositos comprobados, empieza el duelo en los dos lados. */
  async begin(invite) {
    const { game } = this
    const deal = invite.deal
    if (!deal || deal.step !== 'rival-deposit' || !deal.bet) return false
    deal.step = 'check'
    let problem = ''
    try {
      const duel = await this.look(deal.bet.nonce, (one) => one && one.script_hash_o)
      if (!duel || !duel.script_hash_o) problem = 'el deposito del rival no aparece en la cadena'
      else if (hex(duel.script_hash_o) !== hex(sha256(deal.bet.sheets.o))) {
        problem = 'la ficha del rival no es la que firmo'
      }
    } catch (error) {
      problem = explain(error)
    }
    if (game.duelInvite !== invite) return false
    if (problem) return this.callOff(invite, problem)
    if (!this.enter(invite, deal.stats)) return this.callOff(invite, 'ocupado')
    return this.tell(invite, 'start')
  }

  /** El rival entra cuando el retador avisa: ya comprobo los dos depositos. */
  enter(invite, stats) {
    const { game } = this
    if (!game.startNetworkDuel(invite, stats, invite.mine)) return false
    game.duelInvite = null
    game.duelNetwork.bet = invite.deal.bet
    game.presence.patience(BET_GONE_MS)
    game.say(`en juego: ${invite.deal.bet.stake * 2} XLM de prueba`)
    return true
  }

  /** Un mensaje de la apuesta en curso (lib/net.js, kind 'bet'). */
  receive(message) {
    const { game } = this
    if (message.phase === 'paid') {
      const { receipt } = this
      // `watch` pudo ver el pago en la cadena antes que este aviso: falta el enlace.
      if (receipt && receipt.nonce === message.nonce && receipt.peerId === message.from) {
        receipt.hash ||= message.hash || ''
        return true
      }
      const bet = this.open.find((one) => one.nonce === message.nonce && one.result === 'won')
      if (!bet || bet.peerId !== message.from) return false
      // Queda en la apuesta: si `watch` la cierra mientras tanto, no se pierde.
      bet.hash = message.hash
      this.check(bet)
      return true
    }
    const invite = game.duelInvite
    if (
      !invite ||
      !invite.deal ||
      invite.duelId !== message.duelId ||
      invite.peerId !== message.from ||
      invite.bet.nonce !== message.nonce
    ) {
      return false
    }
    const mine = invite.direction === 'out'
    if (message.phase === 'created' && !mine) this.match(invite)
    else if (message.phase === 'funded' && mine) this.begin(invite)
    else if (message.phase === 'start' && !mine && invite.deal.step === 'start') {
      if (!this.enter(invite, invite.stats)) this.callOff(invite, 'ocupado')
    } else return false
    return true
  }

  tell(invite, phase, extra = {}) {
    const { presence } = this.game
    if (!presence) return false
    const nonce = invite.bet ? invite.bet.nonce : invite.nonce
    const data = { duelId: invite.duelId, phase, nonce, ...extra }
    return presence.sendDuel('bet', invite.peerId, data)
  }

  /** Firma y envia una transaccion de la apuesta, o la cancela diciendo por que. */
  async sign(invite, bet, call) {
    const { game } = this
    this.busy = 'firma en tu wallet...'
    this.error = ''
    try {
      await loadBase()
      await call(this.chain())
    } catch (error) {
      this.busy = ''
      this.error = explain(error)
      // Sin saber si entro, la apuesta queda anotada: `nextStep` lo mira despues.
      if (!error.unsure) this.drop(bet)
      if (game.duelInvite === invite) this.callOff(invite, this.error)
      else game.say(this.error)
      return false
    } finally {
      this.busy = ''
    }
    if (game.duelInvite === invite) return true
    this.stranded()
    return false
  }

  /** Cancela el desafio en los dos lados. La plata depositada se recupera aparte. */
  callOff(invite, reason) {
    const { game } = this
    if (game.presence) {
      game.presence.sendDuel('decline', invite.peerId, { duelId: invite.duelId, reason })
    }
    if (game.duelInvite === invite) game.duelInvite = null
    game.say(`apuesta cancelada: ${reason}`)
    this.left(invite)
    return false
  }

  /** El desafio se cayo: si habia un deposito, dice como recuperarlo. */
  left(invite) {
    const bet = invite && invite.deal && invite.deal.bet
    // Firmando todavia: `sign` avisa cuando termine.
    if (bet && this.open.includes(bet) && !this.busy) this.stranded()
  }

  stranded() {
    this.game.say('tu apuesta quedo en el contrato: abri la wallet (v) y recuperala con p')
  }

  // --- Despues del duelo ---------------------------------------------------------

  /** Termino un duelo con apuesta. @param {'won'|'lost'|'draw'} result */
  finished(bet, result) {
    const { game } = this
    if (game.presence) game.presence.patience()
    bet.result = result
    game.saveCurrent()
    if (result === 'lost') {
      game.say(`perdiste ${bet.stake} XLM: firma el pago a ${bet.name} en tu wallet`)
      return this.resolve(bet).then((paid) => {
        if (!paid) game.say('el pago quedo pendiente: abri la wallet (v) y firmalo con p')
        return paid
      })
    }
    if (result === 'won') {
      game.say(`ganaste el pozo de ${bet.stake * 2} XLM: falta la firma de ${bet.name}`)
      return this.watch(bet)
    }
    game.say('sin ganador, cada apuesta vuelve a su dueno en una hora: wallet (v), p')
    return Promise.resolve(false)
  }

  /** El ganador mira la cadena hasta que le paguen, sin tocar nada. */
  async watch(bet) {
    for (let i = 0; i < WATCH_TRIES && this.open.includes(bet); i++) {
      await this.pause(WATCH_EVERY_MS)
      if (await this.check(bet)) return true
    }
    if (this.open.includes(bet)) {
      this.game.say(`${bet.name} todavia no firmo: reclama el pozo en la wallet (v) con p`)
    }
    return false
  }

  /** Si la apuesta ya se cerro en la cadena, lo cuenta y la saca de la lista. */
  async check(bet) {
    try {
      const step = nextStep(bet, await this.chain().read(bet.nonce), this.now())
      return this.closed(bet, step.act)
    } catch {
      return false
    }
  }

  closed(bet, act, hash = bet.hash || '') {
    const pot = bet.stake * 2
    const text = {
      collected: `cobraste ${pot} XLM de prueba: le ganaste a ${bet.name}`,
      paid: `pagaste el pozo de ${pot} XLM a ${bet.name}`,
      returned: `volvieron tus ${bet.stake} XLM`,
      gone: 'esa apuesta nunca llego al contrato'
    }[act]
    if (!text || !this.open.includes(bet)) return false
    this.drop(bet)
    this.receipt = { text, hash, nonce: bet.nonce, peerId: bet.peerId }
    this.game.say(text)
    return true
  }

  /**
   * Hace lo que falte con una apuesta abierta (la primera si no se dice cual):
   * lee el duelo en la cadena y firma un solo paso.
   */
  async resolve(bet = this.open[0]) {
    const { game } = this
    if (!bet || this.busy) return false
    this.error = ''
    if (!game.wallet.canSign || game.wallet.address !== bet.me) {
      this.error = `conecta la wallet ${bet.me.slice(0, 6)}...${bet.me.slice(-6)} para resolver la apuesta`
      return false
    }
    this.busy = 'leyendo el contrato...'
    try {
      const chain = this.chain()
      const step = nextStep(bet, await chain.read(bet.nonce), this.now())
      if (this.closed(bet, step.act)) return true
      if (step.act === 'late') {
        this.error = 'el rival reclamo el pozo y se paso el plazo para discutirlo'
        return false
      }
      if (step.act === 'wait') {
        const minutes = Math.max(1, Math.ceil((step.until - this.now()) / 60000))
        this.error = `todavia no se puede: faltan ${minutes} minutos del plazo del contrato`
        return false
      }
      this.busy = 'firma en tu wallet...'
      const sent = await this.act(chain, bet, step.act)
      const hash = (sent && sent.hash) || ''
      const over = {
        concede: 'paid',
        cancel: 'returned',
        refund: 'returned',
        settle: 'collected'
      }[step.act]
      if (over) {
        this.closed(bet, over, hash)
        if (step.act === 'concede' && bet.peerId) this.tell(bet, 'paid', { hash })
        return true
      }
      this.receipt = { text: `paso firmado: ${STEP_TEXT[step.act]}`, hash }
      return true
    } catch (error) {
      this.error = explain(error)
      game.say(this.error)
      return false
    } finally {
      this.busy = ''
    }
  }

  act(chain, bet, act) {
    switch (act) {
      case 'concede':
        return chain.concede(bet.nonce)
      case 'cancel':
        return chain.cancel(bet.nonce)
      case 'refund':
        return chain.refund(bet.nonce)
      case 'settle':
        return chain.settle(bet.nonce)
      case 'reveal-c':
        return chain.reveal(bet.nonce, bet.sheets.c, true)
      case 'reveal-o':
        return chain.reveal(bet.nonce, bet.sheets.o, false)
      default:
        return chain.publishResult(bet.nonce, bet.me)
    }
  }

  /** Lee un duelo hasta que cumpla `ready`: el nodo tarda en ver lo recien escrito. */
  async look(nonce, ready) {
    let duel = null
    for (let i = 0; i < READ_TRIES; i++) {
      if (i) await this.pause(READ_EVERY_MS)
      duel = await this.chain().read(nonce)
      if (ready(duel)) return duel
    }
    return duel
  }

  /** Lo que se guarda en la partida. Sin claves: direcciones, numeros y fichas. */
  toJSON() {
    return this.open.map((bet) => {
      const out = {}
      for (const field of BET_FIELDS) out[field] = bet[field]
      return out
    })
  }

  restore(saved) {
    this.busy = ''
    this.error = ''
    this.receipt = null
    this.open = (Array.isArray(saved) ? saved : [])
      .filter((bet) => bet && /^\d{1,16}$/.test(bet.nonce) && STAKES.includes(bet.stake))
      .filter((bet) => bet.stake && /^G[A-Z2-7]{55}$/.test(bet.me) && bet.sheets)
      .slice(-MAX_OPEN)
      .map((bet) => ({
        nonce: String(bet.nonce),
        stake: bet.stake,
        me: bet.me,
        rival: String(bet.rival || ''),
        name: String(bet.name || 'rival').slice(0, 12),
        result: ['won', 'lost', 'draw'].includes(bet.result) ? bet.result : '',
        at: Number(bet.at) || 0,
        sheets: { c: String(bet.sheets.c || ''), o: String(bet.sheets.o || '') }
      }))
  }

  /** Una linea por apuesta abierta, para la pantalla de la wallet. */
  lines() {
    return this.open.map((bet) => `${bet.stake} XLM contra ${bet.name}: ${RESULT_TEXT[bet.result]}`)
  }
}

const RESULT_TEXT = {
  '': 'depositada, sin duelo',
  lost: 'perdiste, falta tu firma para pagar',
  won: 'ganaste, falta cobrar',
  draw: 'sin ganador, vuelve a cada uno'
}

const STEP_TEXT = {
  'reveal-c': 'tu reclamo, 1 de 3',
  'reveal-o': 'tu reclamo, 2 de 3',
  claim: 'tu reclamo, 3 de 3: se cobra en 10 minutos',
  dispute: 'discutiste el reclamo del rival'
}

module.exports = {
  Stakes,
  STAKES,
  STROOPS,
  ENGINE,
  BET_GONE_MS,
  canonical,
  sheetOf,
  rulesText,
  newNonce,
  nextStep,
  explain
}
