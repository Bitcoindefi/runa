'use strict'

// La presencia de lib/net.js sobre WebRTC, para jugar el Coliseo en la pagina.
//
// Es la misma Presence: las lineas de estado, el latido, el barrido por
// silencio y los mensajes de duelo dirigidos, saneados y sin repeticion. Solo
// cambia por donde viajan. En la terminal las lleva Hyperswarm; aca las lleva
// Trystero (vendor/trystero), que encuentra a los otros por los trackers
// publicos de BitTorrent y despues habla directo, navegador a navegador, por un
// RTCDataChannel ordenado. Las reglas del duelo siguen en lib/: este archivo
// no sabe que es un duelo.
//
// Cada sala es un codigo corto. Quien escribe el mismo codigo cae en la misma
// sala y solo ve a los de su sala. Un navegador no ve a la terminal.

const net = require('../../lib/net.js')
const chat = require('../../lib/chat.js')

/** La version va en el appId: una pagina vieja no se cruza con una nueva. */
const APP_ID = 'runa-arena-v1'

/** La sala RUNA1 es el topic runa:arena:RUNA1. */
const ROOM_TOPIC = 'runa:arena:'

/** Letras y numeros, hasta 8: un codigo que se dicta en voz alta. */
const ROOM_MAX = 8

// --- Las salas publicas -----------------------------------------------------
// No hay servidor que reparta: cada uno entra a RUNA1, espera a los que ya
// estan y, si sobra gente, el recien llegado de id mas alto se muda a RUNA2, y
// asi. Trystero arma una malla completa (cada uno conectado con todos), por eso
// el tope es chico: 8 son 7 conexiones por telefono.

/** Sala publica: RUNA1, RUNA2... (roomCode le quita el guion a RUNA-1). */
const PUBLIC_PREFIX = 'RUNA'
/** Jugadores por sala publica, contando a uno. */
const PUBLIC_CAP = 8
/** Hasta donde se busca antes de quedarse en la ultima. */
const PUBLIC_SHARDS = 50
/** Lo que se espera a los que ya estan antes de decidir. */
const DISCOVER_MS = 5000
/** Mientras dura, el recien llegado puede mudarse; despues ya es de la sala. */
const SETTLE_MS = 15000

const publicCode = (n) => PUBLIC_PREFIX + Math.max(1, Math.floor(Number(n) || 1))

/** El numero de sala publica de un codigo (RUNA3 es 3), o 0 si es privada. */
function shardOf(code) {
  const match = /^RUNA([1-9]\d?)$/.exec(roomCode(code))
  return match ? Number(match[1]) : 0
}

/** Los codigos que no pueden ser privados: escribirlos lleva a la publica. */
function reservedCode(code) {
  const room = roomCode(code)
  return room === 'PUBLIC' || room === PUBLIC_PREFIX || shardOf(room) > 0
}

/**
 * Quedarse o mudarse de una sala publica. Solo se muda un recien llegado
 * (fresh); los asentados nunca. Si la sala pasa el tope, se van los recien
 * llegados de id mas alto, tantos como sobren: todos calculan lo mismo.
 *
 * @param {object} opts
 * @param {string} opts.selfId el id de presencia propio
 * @param {boolean} opts.fresh si uno todavia es recien llegado
 * @param {Array<{id: string, fresh?: number|boolean}>} opts.others los demas de la sala
 * @param {number} [opts.cap]
 * @returns {'stay'|'leave'}
 */
function shardVerdict({ selfId, fresh, others = [], cap = PUBLIC_CAP }) {
  const total = others.length + 1
  if (!fresh || total <= cap) return 'stay'
  const over = total - cap
  const newest = [selfId, ...others.filter((peer) => peer.fresh).map((peer) => peer.id)]
    .sort()
    .reverse()
  return newest.indexOf(selfId) < over ? 'leave' : 'stay'
}

const DEFAULT_ROOM = publicCode(1)

/**
 * Jugadores por sala privada, contando a uno. La malla completa de Trystero
 * crece al cuadrado: pasado esto cada uno rechaza los enlaces nuevos, y el que
 * llega a una sala llena queda afuera con el aviso "room full".
 */
const PRIVATE_CAP = 12

/** Lo que dice `error` cuando la sala privada ya no tiene lugar. */
const ROOM_FULL = 'room full'

/**
 * Lo que espera el recien llegado que toca el tope antes de darse por el que
 * sobra. Los que lo aceptaron le hablan en el primer latido (cada BEAT_MS);
 * si en este tramo no le hablo ninguno, todos lo rechazaron.
 */
const FULL_WAIT_MS = 3000

/**
 * El silencio que hace falta para dar por ido a alguien. En la terminal son
 * tres segundos; una pagina puede quedarse congelada mas que eso mientras arma
 * un mapa, o un telefono cambiar de app un momento. Una pestana cerrada no
 * espera esto (sale de la sala y Trystero avisa con onPeerLeave); un navegador
 * muerto o una red cortada si: el que se queda sale a los diez segundos.
 */
const GONE_MS = 10000

/** La accion de Trystero de la presencia y el duelo: cada mensaje es una linea. */
const LINE = 'line'

/**
 * La accion del chat escrito, aparte de las lineas: no gasta el cupo del duelo
 * y una pagina sin chat la ignora. Lleva {text}; quien lo dijo sale del enlace
 * por donde llego, nunca del mensaje (lib/chat.js).
 */
const CHAT = 'chat'

function roomCode(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_MAX)
}

// Trystero se carga recien al entrar a una sala: las pruebas le pasan una sala
// falsa y nunca lo tocan. esbuild lo empaqueta igual porque ve el require.
let trystero = null
function joinTrystero(config, roomId, callbacks) {
  if (!trystero) trystero = require('../../vendor/trystero/trystero-torrent.mjs')
  return trystero.joinRoom(config, roomId, callbacks)
}

class WebRtcPresence extends net.Presence {
  /**
   * @param {object} [opts] los de Presence, mas:
   * @param {string} [opts.room] el codigo de la sala (RUNA1 si falta)
   * @param {boolean} [opts.fresh] recien llegado a una sala publica
   * @param {Function} [opts.joinRoom] el joinRoom de Trystero, o uno falso
   */
  constructor(opts = {}) {
    const room = roomCode(opts.room) || DEFAULT_ROOM
    super({ goneMs: GONE_MS, ...opts, topic: ROOM_TOPIC + room })
    this.room = room
    this.joinRoom = opts.joinRoom || joinTrystero
    this.channel = null
    /** @type {Map<string, object>} una conexion por peer de Trystero */
    this.links = new Map()
    /** Lo ultimo que salio mal al entrar o al conectar, para mostrarlo. */
    this.error = ''
    /** Llego a una sala privada llena: no enlaza a nadie mas. */
    this.full = false
    /**
     * Ya le hablo algun enlace: es de la sala y nunca se declara el que
     * sobra, aunque despues se queden callados todos.
     */
    this.heard = false
    this.fullTimer = null
    /** El chat escrito de la sala: lo que se dijo, el ritmo y los silenciados. */
    this.chat = new chat.Chat({ now: () => this.now() })
    this.talk = null
    this.on('peer-leave', (peer) => this.chat.forget(peer && peer.id))
  }

  start() {
    if (this.started) return this.online
    this.started = true
    if (this.offline) return false
    this.full = false
    this.heard = false

    try {
      const channel = this.joinRoom({ appId: APP_ID }, this.topicName, {
        // Sin TURN, dos redes con NAT estricto pueden no llegar a hablarse.
        onJoinError: (details) => {
          this.error = String((details && details.error) || details || 'error')
        }
      })
      const line = channel.makeAction(LINE)
      line.onMessage = (data, { peerId } = {}) => {
        const conn = this.links.get(peerId)
        if (!conn || conn.destroyed) return
        this.heard = true
        conn.emit('data', data)
      }
      const talk = channel.makeAction(CHAT)
      talk.onMessage = (data, { peerId } = {}) => this.hear(peerId, data)
      this.talk = talk
      // onPeerJoin repite enseguida a los que ya estan: va despues de onPeerLeave.
      channel.onPeerLeave = (peerId) => this.unlink(peerId)
      channel.onPeerJoin = (peerId) => this.link(peerId, line)
      this.channel = channel
    } catch (error) {
      this.error = String((error && error.message) || error)
      this.started = false
      return false
    }

    this.online = true
    this.beatTimer = setInterval(() => this.pulse(), net.PULSE_MS)
    this.sweepTimer = setInterval(() => this.reap(), net.SWEEP_MS)
    return true
  }

  stop() {
    if (this.fullTimer) clearTimeout(this.fullTimer)
    this.fullTimer = null
    const channel = this.channel
    this.channel = null
    this.talk = null
    this.links.clear()
    // Cierra las conexiones y olvida a todos sin avisar nada: el que se va es
    // este juego, no los otros.
    super.stop()
    if (!channel) return
    try {
      channel.onPeerJoin = null
      channel.onPeerLeave = null
      const done = channel.leave()
      if (done && typeof done.catch === 'function') done.catch(() => {})
    } catch {
      // Salir es lo ultimo que pasa: no queda nada que arreglar.
    }
  }

  /** Un peer de Trystero como la conexion que espera Presence.onConnection. */
  link(peerId, line) {
    this.unlink(peerId, false)
    if (this.full) return false
    if (!shardOf(this.room) && this.links.size >= PRIVATE_CAP - 1) {
      this.overflow()
      return false
    }
    const handlers = {}
    const conn = {
      destroyed: false,
      // Presence lo completa con el id de presencia de la primera linea.
      peerId: null,
      on(event, listener) {
        ;(handlers[event] ||= []).push(listener)
      },
      emit(event, value) {
        for (const listener of handlers[event] || []) listener(value)
      },
      write(text) {
        if (conn.destroyed) return false
        const sent = line.send(String(text), { target: peerId })
        if (sent && typeof sent.catch === 'function') sent.catch(() => {})
        return true
      },
      destroy() {
        if (conn.destroyed) return
        conn.destroyed = true
        conn.emit('close')
      }
    }
    this.links.set(peerId, conn)
    this.onConnection(conn)
    return true
  }

  /**
   * Un enlace de mas en una sala privada. El que ya es de la sala (le hablo
   * alguien) solo lo rechaza. El que acaba de llegar no decide en el momento:
   * las lineas y los enlaces llegan en paralelo, asi que espera FULL_WAIT_MS
   * y recien ahi mira si alguno de sus enlaces le hablo (ver checkFull).
   *
   * Sin servidor, cada uno cuenta solo sus enlaces. Dos que entran a la vez a
   * una sala de once pueden quedar cada uno con parte de la malla, y en una
   * sala mezclada con paginas viejas (que no tienen tope) el nuevo puede
   * quedar con once de doce: se tolera, porque el APP_ID no cambia y no hay
   * forma de dejar afuera a las viejas.
   */
  overflow() {
    if (this.heard || this.full || this.fullTimer) return
    this.fullTimer = setTimeout(() => {
      this.fullTimer = null
      this.checkFull()
    }, FULL_WAIT_MS)
  }

  /**
   * Pasado FULL_WAIT_MS, el recien llegado al que ninguno le hablo es el que
   * sobra: todos lo rechazaron. Sale de la sala de Trystero (asi se cierran
   * tambien las conexiones que los de adentro tenian con el), queda fuera de
   * linea con `error` en ROOM_FULL y avisa una sola vez.
   *
   * @returns {boolean} si quedo afuera
   */
  checkFull() {
    if (this.fullTimer) clearTimeout(this.fullTimer)
    this.fullTimer = null
    if (this.heard || this.full || !this.channel) return false
    this.full = true
    this.stop()
    this.error = ROOM_FULL
    this.fire('full', { room: this.room, cap: PRIVATE_CAP })
    return true
  }

  /**
   * Un mensaje de chat de un peer de Trystero. Solo de un enlace que ya dijo
   * quien es (su primera linea de estado): el nombre es el de la sala, no uno
   * que venga en el mensaje. Sale como el evento 'chat' si pasa lib/chat.js.
   *
   * @returns {object|null} la linea nueva
   */
  hear(peerId, data) {
    const conn = this.links.get(peerId)
    if (!conn || conn.destroyed || !conn.peerId) return null
    const peer = this.peers.get(conn.peerId)
    if (!peer) return null
    const entry = this.chat.receive(peer.id, peer.name, data)
    if (entry) this.fire('chat', entry)
    return entry
  }

  /**
   * Decir algo en la sala. Sale limpio y tapado a cada enlace, y la linea
   * propia tambien sale como 'chat'. Sin sala, vacio o muy seguido no sale:
   * `reason` es 'offline', 'empty' o 'rate'.
   *
   * @param {string} text
   * @returns {{ok: boolean, reason: string|null, text: string, wait?: number}}
   */
  say(text) {
    if (!this.online || !this.talk) return { ok: false, reason: 'offline', text: '' }
    const out = this.chat.send(this.id, this.name, text)
    if (!out.ok) return out
    for (const [peerId, conn] of this.links) {
      if (conn.destroyed) continue
      try {
        const sent = this.talk.send({ text: out.text }, { target: peerId })
        if (sent && typeof sent.catch === 'function') sent.catch(() => {})
      } catch {
        // Un canal cerrandose: ese no lo lee, los demas si.
      }
    }
    this.fire('chat', out.entry)
    return { ok: true, reason: null, text: out.text }
  }

  /**
   * Se fue un peer de Trystero. WebRTC lo sabe antes que el silencio (deja la
   * sala, cierra la pestana): se avisa ya y una sola vez, y reap() no lo vuelve
   * a contar porque deja de estar en peers.
   */
  unlink(peerId, gone = true) {
    const conn = this.links.get(peerId)
    if (!conn) return
    this.links.delete(peerId)
    const id = conn.peerId
    conn.destroy()
    if (!gone || !id || !this.peers.has(id)) return
    for (const other of this.conns) if (other.peerId === id) return
    const peer = this.peers.get(id)
    this.peers.delete(id)
    this.fire('leave', peer.name)
    this.fire('peer-leave', { id: peer.id, name: peer.name })
  }
}

// --- El chat de Mundo -------------------------------------------------------
// Una sala de Trystero aparte, de todos los que estan en linea, solo para el
// chat: no lleva presencia ni duelos. Se entra tarde (la pagina espera a que el
// juego cargue) y se sale al volver al titulo, al apagar la red o al cerrar.
// Cada peer dice su nombre una vez ('hola'); sus mensajes ('chat') salen con
// ese nombre, atado al enlace (lib/chat.js Roster). Las mismas reglas que la
// sala: texto limpio y tapado, ritmo propio y por peer, silencio y tope.

/**
 * El appId de Mundo, aparte del de las salas: Trystero comparte la conexion
 * con un mismo peer entre las salas de un appId, y asi entrar o salir de
 * Mundo nunca toca el enlace por donde va un duelo.
 */
const WORLD_APP_ID = 'runa-world-v1'

/** La sala de Trystero de Mundo. Un sufijo (pruebas) arma un mundo aparte. */
const WORLD_TOPIC = 'runa:world'

/** La accion con la que cada peer dice su nombre en Mundo. */
const HELLO = 'hola'

/**
 * Lo mas grande que se acepta por enlace en Mundo. Un mensaje del chat ocupa
 * menos de medio KB; lo que pasa de esto corta el enlace en Trystero. Deja
 * lugar a la negociacion de WebRTC, que viaja por el mismo canal.
 */
const WORLD_RECEIVE_BYTES = 64 * 1024

/** El nombre de la sala de Mundo: runa:world, o runa:world:CODIGO aparte. */
function worldTopic(suffix) {
  const code = roomCode(suffix)
  return code ? WORLD_TOPIC + ':' + code : WORLD_TOPIC
}

class WorldChat {
  /**
   * @param {object} [opts]
   * @param {string} [opts.name] el nombre propio
   * @param {string} [opts.world] un mundo aparte (pruebas): runa:world:CODIGO
   * @param {Function} [opts.joinRoom] el joinRoom de Trystero, o uno falso
   * @param {Function} [opts.now] el reloj
   * @param {number} [opts.peers] los peers que se escuchan (WORLD_PEERS)
   * @param {number} [opts.history] las lineas que se guardan (WORLD_HISTORY)
   */
  constructor(opts = {}) {
    this.name =
      Array.from(chat.clean(opts.name || ''))
        .slice(0, chat.NAME_MAX)
        .join('') || '?'
    this.topic = worldTopic(opts.world)
    this.joinRoom = opts.joinRoom || joinTrystero
    this.now = typeof opts.now === 'function' ? opts.now : Date.now
    this.roster = new chat.Roster({ cap: opts.peers || chat.WORLD_PEERS })
    this.chat = new chat.Chat({
      now: () => this.now(),
      channel: 'world',
      history: opts.history || chat.WORLD_HISTORY,
      senders: this.roster.cap * 2
    })
    this.channel = null
    this.talk = null
    this.hi = null
    this.online = false
    this.error = ''
    this.listeners = new Map()
  }

  on(event, listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set())
    this.listeners.get(event).add(listener)
    return this
  }

  fire(event, value) {
    for (const listener of this.listeners.get(event) || []) {
      try {
        listener(value)
      } catch {
        // Un oyente roto no corta a los demas.
      }
    }
  }

  start() {
    if (this.online) return true
    this.error = ''
    try {
      const channel = this.joinRoom(
        { appId: WORLD_APP_ID, maxReceiveBytes: WORLD_RECEIVE_BYTES },
        this.topic,
        {
          onJoinError: (details) => {
            this.error = String((details && details.error) || details || 'error')
          }
        }
      )
      const hi = channel.makeAction(HELLO)
      hi.onMessage = (data, { peerId } = {}) => this.hello(peerId, data)
      const talk = channel.makeAction(CHAT)
      talk.onMessage = (data, { peerId } = {}) => this.hear(peerId, data)
      this.hi = hi
      this.talk = talk
      this.channel = channel
      channel.onPeerLeave = (peerId) => this.drop(peerId)
      channel.onPeerJoin = (peerId) => this.meet(peerId)
    } catch (error) {
      this.error = String((error && error.message) || error)
      this.stop()
      return false
    }
    this.online = true
    return true
  }

  stop() {
    const channel = this.channel
    this.channel = null
    this.talk = null
    this.hi = null
    this.online = false
    this.roster.clear()
    this.chat.inbox.clear()
    if (!channel) return
    try {
      channel.onPeerJoin = null
      channel.onPeerLeave = null
      const done = channel.leave()
      if (done && typeof done.catch === 'function') done.catch(() => {})
    } catch {
      // Salir es lo ultimo: no queda nada que arreglar.
    }
  }

  /**
   * Llego un peer: si hay cupo se lo escucha y se le dice el nombre propio,
   * pidiendo el suyo (ask): si el hola de el salio antes de que este lado
   * estuviera escuchando, se perdio, y asi lo repite una vez.
   */
  meet(peerId) {
    if (!this.roster.add(peerId)) return false
    this.send(this.hi, { name: this.name, ask: true }, peerId)
    this.fire('peers', this.count())
    return true
  }

  drop(peerId) {
    if (!this.roster.remove(peerId)) return
    this.chat.forget(peerId)
    this.fire('peers', this.count())
  }

  hello(peerId, data) {
    if (!this.roster.has(peerId)) return ''
    // Pidio el nombre: se le contesta una sola vez por enlace, sin pedir.
    if (data && data.ask === true && this.roster.answer(peerId)) {
      this.send(this.hi, { name: this.name }, peerId)
    }
    const before = this.roster.name(peerId)
    const name = this.roster.hello(peerId, data)
    if (name && !before) this.fire('peers', this.count())
    return name
  }

  /** Un mensaje de un peer de Mundo: solo de uno escuchado que ya dijo su nombre. */
  hear(peerId, data) {
    const name = this.roster.name(peerId)
    if (!name) return null
    const entry = this.chat.receive(peerId, name, data)
    if (entry) this.fire('chat', entry)
    return entry
  }

  /** Decir algo en Mundo: como say() de la sala, a todos los que se escucha. */
  say(text) {
    if (!this.online || !this.talk) return { ok: false, reason: 'offline', text: '' }
    const out = this.chat.send('', this.name, text)
    if (!out.ok) return out
    for (const peerId of this.roster.named()) this.send(this.talk, { text: out.text }, peerId)
    this.fire('chat', out.entry)
    return { ok: true, reason: null, text: out.text }
  }

  send(action, data, peerId) {
    if (!action) return
    try {
      const sent = action.send(data, { target: peerId })
      if (sent && typeof sent.catch === 'function') sent.catch(() => {})
    } catch {
      // Un canal cerrandose: ese no lo lee, los demas si.
    }
  }

  /** Los de Mundo que ya dijeron su nombre (sin contar a uno). */
  count() {
    return this.roster.named().length
  }
}

module.exports = {
  ...net,
  Presence: WebRtcPresence,
  WebRtcPresence,
  WorldChat,
  APP_ID,
  CHAT,
  HELLO,
  WORLD_APP_ID,
  WORLD_TOPIC,
  WORLD_RECEIVE_BYTES,
  worldTopic,
  WEB_GONE_MS: GONE_MS,
  ROOM_TOPIC,
  DEFAULT_ROOM,
  ROOM_MAX,
  roomCode,
  PUBLIC_PREFIX,
  PUBLIC_CAP,
  PUBLIC_SHARDS,
  DISCOVER_MS,
  SETTLE_MS,
  PRIVATE_CAP,
  ROOM_FULL,
  FULL_WAIT_MS,
  publicCode,
  shardOf,
  reservedCode,
  shardVerdict
}
