'use strict'

// El juego de la terminal, entero, dentro de la pagina 2.5D. Es lib/ sin tocar:
// el mismo Runa en el mismo Program de bare-tui, con sus reglas, sus guardados y
// su pantalla de texto. scripts/build-juego.js lo empaqueta para el navegador y
// solo cambia la plataforma: bare-fs sobre localStorage, la cadena por fetch y
// la presencia P2P sobre WebRTC.
//
// La pagina le manda teclas como KeyMsg, igual que las decodifica la terminal,
// lee del modelo lo que dibuja en 3D (tripo-estado.js live) y muestra el cuadro
// de texto cuando el juego abre una pantalla que el mapa 3D no tiene.
//
// La red es opcional, como en la terminal: se juega solo hasta entrar a una
// sala del Coliseo en linea (online). Los de la misma sala se ven y se
// desafian con E; el duelo lo decide lib/, igual que entre dos terminales.

const { Program, KeyMsg } = require('bare-tui')
const { Runa, TICK_MS, WALLET } = require('../lib/game.js')
// El chat de Mundo va con la wallet salvo que el paquete diga otra cosa:
// build-juego.js define __RUNA_MUNDO__ (RUNA_CON_MUNDO=1 lo deja en una
// version sin wallet, como la de patch.gg). Steam sigue sin Mundo.
const MUNDO = typeof globalThis.__RUNA_MUNDO__ === 'boolean' ? globalThis.__RUNA_MUNDO__ : WALLET
const { SaveStore, backupPath } = require('../lib/saves.js')
const { MAPS } = require('../lib/map.js')
const { t, withLanguage, mapLabels } = require('../lib/locale.js')
const field = require('../lib/field.js')
const CONTENT = require('../lib/content.js')
const fs = require('bare-fs')
const estado = require('./tripo-estado.js')
const red = require('./navegador/red-webrtc.js')
// La firma externa de la pagina: Freighter en TESTNET (docs/wallet.md). La
// version sin wallet la cambia por navegador/sin-firma.js al empaquetar.
const { createFreighterSigner } = require('./navegador/firma-freighter.js')
// La segunda opcion: Cosmos Wallet por un enlace SEP-7 (firma y envia ella misma).
const { createSep7Signer } = require('./navegador/firma-sep7.js')
const chat = require('../lib/chat.js')
// Los cosmeticos: el catalogo (datos puros) y los derechos de quien juega, en
// una caché aparte de las partidas (lib/derechos.js).
const cosmeticos = require('../lib/cosmeticos.js')
const cuerpos = require('../lib/cuerpos.js')
const derechos = require('../lib/derechos.js')
// La tienda de cosmeticos. La version sin wallet (Steam, patch.gg) la cambia
// por navegador/sin-tienda.js al empaquetar: ahi no hay nada que vender.
const tienda = require('./navegador/tienda.js')
const TIENDA =
  (typeof globalThis.__RUNA_TIENDA__ === 'boolean' ? globalThis.__RUNA_TIENDA__ : WALLET) &&
  !tienda.disabled
// La red de Stellar de los pagos y la clave publica de los recibos firmados
// (build-juego.js las define; sin clave ningun recibo vale).
const RED = typeof globalThis.__RUNA_RED__ === 'string' ? globalThis.__RUNA_RED__ : 'testnet'
const RECIBO_PUB =
  typeof globalThis.__RUNA_RECIBO_PUB__ === 'string' ? globalThis.__RUNA_RECIBO_PUB__ : ''
// Capitulo Cero: el continente y los pisos de babel, para la vista 3D.
const continent = require('../lib/chapter-zero/continent.js')
const chapterZeroGame = require('../lib/chapter-zero/index.js')
const babel = require('../lib/chapter-zero/babel.js')
// El capitulo del sur (docs/sur.md): con RUNA_SUR=0, su reemplazo vacio.
const southern = require('../lib/sur/index.js')
// Y el del norte (docs/norte.md), igual con RUNA_NORTE=0.
const northern = require('../lib/norte/index.js')

// La pradera para la vista 3D (tripo-pradera.js): el campo del juego tal cual,
// para armar una sin partida (el recorrido) y para leer el suelo y el arte de
// cada lugar de la que esta en marcha. Solo se lee: las reglas son las de lib/.
const meadow = {
  Field: field.Field,
  groundAt: field.fieldGroundAt,
  camp: field.barbarianSettlementArt,
  art: {
    runa: field.RUNA_GATE_ART,
    nox: field.NOX_GATE_ART,
    crossroads: field.CROSSROADS_ART,
    ranger: field.RANGER_POST_ART,
    crypt: field.DUNGEON_ENTRANCE_ART,
    portal: field.WORLD_BOSS_PORTAL_ART
  },
  foes: CONTENT.foes,
  // Donde anda la gente de un campo (los aventureros y sus charlas).
  folk: estado.meadowFolk,
  // Cuantas veces por segundo avanza el campo: lo que tarda un paso de monstruo.
  tps: 1000 / TICK_MS
}

// Donde quedan las ranuras dentro de localStorage (bare-fs del navegador).
const SAVES = '/runa/saves'

// Lo que begin({ chapterZero: true }) espera a que nazca el heroe.
const CHAPTER_ZERO_WAIT_MS = 5000

// Las teclas con nombre, con los bytes que mandaria una terminal.
const NAMED = {
  up: '\x1b[A',
  down: '\x1b[B',
  right: '\x1b[C',
  left: '\x1b[D',
  enter: '\r',
  escape: '\x1b',
  space: ' ',
  tab: '\t',
  backspace: '\x7f',
  delete: '\x1b[3~',
  home: '\x1b[H',
  end: '\x1b[F'
}

// Como la arma bare-ansi-escapes/key-decoder: Enter se llama 'return', una letra
// lleva su minuscula como nombre y el resto de lo imprimible se llama como es.
function keyMsg(name) {
  if (Object.hasOwn(NAMED, name)) {
    return new KeyMsg({
      name: name === 'enter' ? 'return' : name,
      sequence: NAMED[name],
      ctrl: false,
      meta: false,
      shift: false
    })
  }
  const letter = /^[0-9A-Za-z]$/.test(name)
  return new KeyMsg({
    name: letter ? name.toLowerCase() : name,
    sequence: name,
    ctrl: false,
    meta: false,
    shift: /^[A-Z]$/.test(name)
  })
}

function printable(name) {
  return typeof name === 'string' && name.length === 1 && name >= ' ' && name <= '~'
}

/**
 * Arranca una partida en la pagina.
 *
 * @param {object} [opts]
 * @param {string} [opts.language] - 'en' o 'es'
 * @param {number} [opts.cols] - columnas de la pantalla de texto
 * @param {number} [opts.rows] - filas de la pantalla de texto
 * @param {(view: string) => void} [opts.onFrame] - cada cuadro que dibuja el juego
 * @param {(line: string) => void} [opts.onSay] - cada linea nueva del registro
 * @param {(error?: Error) => void} [opts.onExit] - el juego termino
 * @param {() => void} [opts.onSaveLocked] - otra pestana guardo la ranura y esta
 *   dejo de autoguardar
 * @param {string} [opts.saves] - la carpeta de guardados (las pruebas usan otra)
 * @param {Function} [opts.joinRoom] - el joinRoom de Trystero (uno falso en pruebas)
 * @param {object} [opts.walletSigner] - la firma externa (Freighter si no viene)
 * @param {object} [opts.walletExternal] - la wallet SEP-7 (Cosmos si no viene)
 * @param {(entry: object) => void} [opts.onChat] - cada linea nueva del chat, de
 *   la sala (channel 'room') o de Mundo (channel 'world')
 */
function start(opts = {}) {
  const onFrame = opts.onFrame || (() => {})
  const onSay = opts.onSay || (() => {})
  const onExit = opts.onExit || (() => {})
  const onSaveLocked = opts.onSaveLocked || (() => {})
  const onChat = opts.onChat || (() => {})
  const joinRoom = opts.joinRoom
  const folder = opts.saves || SAVES
  const runa = new Runa({
    presence: false,
    language: opts.language || 'en',
    sur: globalThis.__RUNA_SUR__ === true,
    norte: globalThis.__RUNA_NORTE__ === true,
    saves: new SaveStore(folder),
    walletSigner: WALLET ? opts.walletSigner || createFreighterSigner() : null,
    walletExternal: WALLET ? opts.walletExternal || createSep7Signer() : null
  })
  // El aviso de que otra pestana guardo la ranura sale tambien para la pagina.
  const lockSaves = runa.lockSaves.bind(runa)
  runa.lockSaves = () => {
    const fresh = lockSaves()
    if (fresh) onSaveLocked()
    return fresh
  }
  // Dos pestanas del mismo origen comparten localStorage. Cuando la otra escribe
  // la ranura que se juega aca (otra pestana de este build o la pagina v5, que
  // no relee nada antes de guardar), esta se fija en el acto, sin esperar a su
  // proximo guardado. Lo decide lib/saves.js: si la otra guardo sobre una copia
  // atrasada, esta guarda encima y la otra se bloquea al enterarse; si no, esta
  // deja de guardar. El evento storage solo llega a las demas pestanas, nunca a
  // la que escribio; en la terminal no hay window.
  const win = globalThis.window
  let watching = null
  if (win && typeof win.addEventListener === 'function' && typeof fs.storageKey === 'function') {
    watching = (event) => {
      if (!runa.activeSlot || runa.title || !event || !event.key) return
      if (event.key !== fs.storageKey(`${folder}/slot-${runa.activeSlot}.json`)) return
      runa.saveCurrent()
      program.send({ type: 'redraw' })
    }
    win.addEventListener('storage', watching)
  }
  const unwatch = () => {
    if (watching) win.removeEventListener('storage', watching)
    watching = null
  }
  // Cada linea del registro tambien sale para la pagina: el registro del juego
  // guarda las ultimas 40 y corre, asi que contarlas no alcanza.
  const say = runa.say.bind(runa)
  runa.say = (text) => {
    say(text)
    onSay(String(text))
  }

  const output = { isTTY: false, columns: opts.cols || 100, rows: opts.rows || 32 }
  output.write = () => true
  const program = new Program(runa, { output, altScreen: false })
  // Armar la pantalla de texto cuesta mas que el resto del juego junto, y con el
  // mundo en 3D a la vista nadie la mira: con drawText(false) el programa sigue
  // igual, pero la pantalla queda pendiente y se arma recien si alguien la pide.
  let frame = ''
  let drawing = true
  let stale = false
  const draw = program._view.bind(program)
  program._view = () => {
    stale = !drawing
    return drawing ? draw() : frame
  }
  program.renderer = {
    start() {},
    stop() {},
    clear() {},
    render(view) {
      if (stale) return
      frame = view
      onFrame(view)
    }
  }
  let running = true
  const done = program.run().then(
    () => {
      running = false
      unwatch()
      onExit()
    },
    (error) => {
      running = false
      unwatch()
      onExit(error)
    }
  )

  const tr = (text) => withLanguage(runa.language, () => t(String(text)))

  // Los derechos sobre los cosmeticos, aparte de cada ranura: en la pagina
  // /runa/entitlements.json, al lado de las partidas; con otra carpeta (las
  // pruebas), dentro de ella.
  const derechosPath =
    folder === SAVES ? derechos.ARCHIVO : `${folder.replace(/\/+$/, '')}/entitlements.json`
  const owned = derechos.cargar(fs, { archivo: derechosPath })
  // Con que se decide que es propio: el reino de la partida (las crestas), la
  // red de los pagos y la clave de los recibos. Sin compras en esta version:
  // no hay verificador de firmas todavia, asi que ningun recibo vale.
  const ownCtx = () => ({
    reino: runa.title ? null : runa.realm,
    red: RED,
    net: 'stripe_test',
    clave: RECIBO_PUB,
    verificar: null
  })
  // El look que ve la red: lo equipado que sigue siendo propio. Se recalcula
  // cuando cambia el reino (otra partida) o lo equipado.
  let lookKey = null
  function syncLook(force = false) {
    const key = (runa.title ? '' : runa.realm) + '|' + JSON.stringify(owned.equipado)
    if (!force && key === lookKey) return
    lookKey = key
    runa.setLook(derechos.lookDe(owned, ownCtx()))
  }
  syncLook(true)

  // La sala del Coliseo en linea, si se entro a una: su codigo y su presencia.
  let arena = null
  const joined = () => (arena && arena.presence && runa.presence === arena.presence ? arena : null)

  // El chat de Mundo (red-webrtc.js WorldChat), si se entro: aparte de la sala.
  let worldChat = null
  function leaveWorld() {
    if (!worldChat) return false
    const ending = worldChat
    worldChat = null
    ending.stop()
    return true
  }

  // Salir de la sala. Con un duelo abierto es rendirse (lib/game.js lo concede
  // y avisa), y el resultado queda guardado enseguida.
  function leaveRoom() {
    arena = null
    if (!runa.presence) return false
    try {
      runa.stopPresence()
      runa.saveCurrent()
    } catch {}
    program.send({ type: 'redraw' })
    return true
  }

  return {
    runa,
    program,
    done,
    running: () => running,
    // La pantalla de texto de ahora; si quedo pendiente, se arma en el momento.
    frame() {
      if (stale) {
        stale = false
        frame = draw()
      }
      return frame
    },
    // Si la pagina esta mostrando la pantalla de texto (ver drawing, arriba).
    drawText(on) {
      drawing = !!on
    },
    state: () => {
      syncLook()
      return estado.live(runa)
    },

    // El armario de la pagina (tripo-armario.js): que hay, que es propio y que
    // esta puesto. Sin tienda (Steam, patch.gg) solo va lo gratis.
    armario: {
      modelo() {
        const ctx = ownCtx()
        const look = derechos.lookDe(owned, ctx)
        const today = new Date()
        return {
          tienda: TIENDA,
          reino: ctx.reino,
          slots: cosmeticos.LOOK_SLOTS.map((slot) => ({
            slot,
            nombre: cosmeticos.SLOT_NAMES[slot],
            items: cosmeticos.CATALOGO.filter(
              (entry) => entry.slot === slot && (TIENDA || entry.gratis)
            ).map((entry) => {
              const price = cosmeticos.precioVigente(entry, today)
              return {
                id: entry.id,
                nombre: entry.nombre,
                color: entry.color || null,
                tinte: entry.tinte || null,
                gratis: !!entry.gratis,
                reino: entry.reino || null,
                propio: derechos.posee(owned, entry.id, ctx),
                equipado: look[slot] === entry.id,
                precio: price ? cosmeticos.usd(price.usdCents) : null
              }
            })
          }))
        }
      },
      equipar(id) {
        if (!derechos.equipar(owned, id, ownCtx())) return false
        derechos.guardar(fs, owned, derechosPath)
        syncLook(true)
        return true
      },
      quitar(slot) {
        if (!derechos.quitar(owned, slot)) return false
        derechos.guardar(fs, owned, derechosPath)
        syncLook(true)
        return true
      }
    },

    // El cuerpo del heroe (lib/cuerpos.js), el texto corto. Cambiarlo lo guarda.
    cuerpo: () => runa.cuerpo,
    cambiarCuerpo(text) {
      const done = runa.setCuerpo(text)
      if (!runa.title) runa.saveCurrent()
      program.send({ type: 'redraw' })
      return done
    },
    tr,
    // Un cartel del mapa traducido sin cambiar su largo, como en la terminal.
    sign: (line) => withLanguage(runa.language, () => mapLabels(line)),

    /**
     * Una tecla para el juego: 'up', 'enter', 'escape', una letra...
     * Q y Ctrl+C cierran el juego en la terminal; aca solo se escriben cuando el
     * juego espera texto (un nombre). Salir es cosa del menu de la pagina.
     */
    press(name) {
      if (!running) return false
      const typing = runa.naming || runa.walletEditing
      if (!typing && (name === 'q' || name === 'Q')) return false
      if (!Object.hasOwn(NAMED, name) && !printable(name)) return false
      program.send(keyMsg(name))
      return true
    },

    resize(cols, rows) {
      output.columns = cols
      output.rows = rows
      program.send({ type: 'resize', width: cols, height: rows })
    },

    language(code) {
      runa.language = code === 'es' ? 'es' : 'en'
      program.send({ type: 'redraw' })
    },

    // Las ranuras de esta pagina, para el menu.
    slots() {
      return runa.refreshSlots().map((slot) => ({ ...slot }))
    },

    // Seguir una partida guardada; el resultado lo cuenta el registro del juego.
    load(slot) {
      const ok = runa.loadSlot(slot)
      program.send({ type: 'redraw' })
      return ok
    },

    /**
     * Partida nueva por el mismo camino que el menu de la terminal: la ranura,
     * el nombre en el cuadro de texto, el reino y Enter.
     */
    begin({ name, realm = 'runa', cuerpo, slot = null, chapterZero = false, onStart } = {}) {
      const target = slot || (runa.firstEmptySlot() || {}).slot
      if (!target) return false
      runa.title = true
      runa.requestedName = String(name || '').slice(0, 16)
      runa.startNaming(target)
      runa.realmCursor = realm === 'nox' ? 1 : 0
      runa.setCuerpo(cuerpo)
      program.send(keyMsg('enter'))
      // Capitulo Cero: el Enter lo procesa el programa despues, asi que se
      // espera a que el heroe exista y se lo lleva a la puerta boreal. Con un
      // tope: si en CHAPTER_ZERO_WAIT_MS no nace (otra pantalla, un error), se
      // deja de esperar y onStart(false) lo dice.
      if (chapterZero) {
        const since = Date.now()
        const done = (ok) => {
          clearInterval(wait)
          if (typeof onStart === 'function') onStart(ok)
        }
        const wait = setInterval(() => {
          if (!running) return done(false)
          if (runa.title || runa.naming) {
            if (Date.now() - since > CHAPTER_ZERO_WAIT_MS) done(false)
            return
          }
          chapterZeroGame.startChapterZero(runa)
          runa.saveCurrent()
          program.send({ type: 'redraw' })
          done(true)
        }, 30)
      }
      return true
    },

    // Guardar y salir al menu de la pagina. Primero se deja la sala, para que
    // un rival no espere en el Coliseo a alguien que ya no esta.
    quit() {
      leaveRoom()
      leaveWorld()
      try {
        runa.saveCurrent()
      } catch {}
      program.quit()
      return done
    },

    /**
     * Entrar a la sala `code` del Coliseo en linea (RUNA1 si falta). Los que
     * escriben el mismo codigo se ven en el mapa y se desafian con E. Cambiar
     * de sala en pleno duelo es rendirse en la anterior.
     *
     * @param {object} [opts]
     * @param {boolean} [opts.fresh] recien llegado a una sala publica
     * @returns {boolean} si la sala quedo abierta
     */
    online(code, opts = {}) {
      const room = red.roomCode(code) || red.DEFAULT_ROOM
      if (!running || runa.title || runa.naming) return false
      const current = joined()
      // Recien llegado a una sala publica se vuelve a entrar siempre: la
      // pagina pide fresh cuando empieza a buscar lugar.
      if (current && current.code === room && !opts.fresh) return true
      leaveRoom()
      let presence = null
      try {
        presence = new red.Presence({ name: runa.name, room, fresh: !!opts.fresh, joinRoom })
      } catch {
        return false
      }
      // Cada linea del chat de la sala (lib/chat.js), propia o ajena, sale para
      // la pagina: ya limpia y tapada, para dibujarla como texto plano.
      presence.on('chat', (entry) => {
        if (joined() && joined().presence === presence) onChat({ ...entry })
      })
      runa.attachPresence(presence)
      runa.startPresence()
      if (!presence.online) {
        const error = presence.error
        leaveRoom()
        arena = { code: room, presence: null, error }
        return false
      }
      arena = { code: room, presence, error: '' }
      program.send({ type: 'redraw' })
      return true
    },

    offline: leaveRoom,

    /**
     * La pose del heroe en la vista 3D, para que los demas lo dibujen suave
     * (lib/net.js pose): { map, px, pz, yaw, g }. La pagina la manda cada
     * cuadro y solo vale si `map` es el mapa donde el juego dice que esta el
     * heroe (tripo-estado.js regionOf); si no, o con null, se borra y los
     * demas lo ven por su celda.
     *
     * @param {{map: string, px: number, pz: number, yaw: number, g: number}|null} value
     * @returns {boolean} si quedo puesta
     */
    pose(value) {
      const current = joined()
      if (!current) return false
      const ok = !!value && !runa.title && value.map === estado.regionOf(runa)
      current.presence.pose(ok ? value : null)
      return ok
    },

    // Ya es de la sala publica: no se muda aunque despues llegue mas gente.
    settle() {
      const current = joined()
      if (current) current.presence.settle()
    },
    // Rendirse sin salir todavia de la sala: al cerrar la pagina el aviso al
    // rival tiene que salir antes de que se corten los canales de WebRTC.
    concede: () => {
      if (!(runa.duelNetwork && runa.duel && runa.concedeDuel())) return false
      // La derrota se guarda ya: pagehide llega tarde para escribir.
      try {
        runa.saveCurrent()
      } catch {}
      return true
    },

    /**
     * La sala para la pagina: el codigo, quien mas esta y si esta en el mismo
     * mapa (solo a esos se los puede desafiar). Null fuera de una sala.
     */
    room() {
      const current = joined()
      // full: la sala privada ya tenia su cupo y esta presencia quedo afuera.
      if (!current) {
        if (!arena || !arena.error) return null
        return { code: arena.code, error: arena.error, full: arena.error === red.ROOM_FULL }
      }
      const presence = current.presence
      let all = []
      try {
        all = presence.others()
      } catch {}
      const here = new Set(runa.field ? [] : runa.others(runa.walker.mapId).map((peer) => peer.id))
      return {
        code: current.code,
        id: presence.id,
        error: presence.error || '',
        full: presence.error === red.ROOM_FULL,
        links: presence.conns.size,
        fresh: presence.self.fresh === 1,
        // El numero de sala publica, o 0 si es una privada.
        public: red.shardOf(current.code),
        players: all.map((peer) => ({
          id: peer.id,
          name: peer.name,
          level: peer.level,
          wins: peer.wins,
          losses: peer.losses,
          fresh: peer.fresh,
          // Donde anda: el mapa, su region gruesa y la posicion en ese mapa.
          mapId: peer.mapId,
          region: peer.region,
          x: peer.x,
          y: peer.y,
          here: here.has(peer.id)
        }))
      }
    },

    /**
     * Viajar a una piedra de viaje ya descubierta (lib/game.js fastTravel). Las
     * reglas son las del juego: un combate, un duelo o la cripta lo impiden y
     * el motivo vuelve traducido. La partida se guarda al llegar.
     *
     * @param {string} id
     * @returns {{ok: boolean, reason: string|null, text: string}}
     */
    travel(id) {
      if (!running || runa.title) return { ok: false, reason: 'title', text: '' }
      const result = runa.fastTravel(String(id))
      if (result.ok) {
        try {
          runa.saveCurrent()
        } catch {}
      }
      program.send({ type: 'redraw' })
      return { ok: !!result.ok, reason: result.reason || null, text: tr(result.text || '') }
    },

    // Cerrar la lista de piedras del juego sin mandar teclas: Esc en un duelo
    // seria rendirse.
    travelClose() {
      if (!runa.travelOpen) return false
      runa.travelOpen = false
      program.send({ type: 'redraw' })
      return true
    },

    /**
     * El chat escrito de la sala (lib/chat.js por red-webrtc.js). Fuera de una
     * sala no dice nada: say vuelve {ok: false, reason: 'offline'} y log [].
     */
    chat: {
      say(text) {
        const current = joined()
        if (!current) return { ok: false, reason: 'offline', text: '' }
        return current.presence.say(text)
      },
      log() {
        const current = joined()
        return current ? current.presence.chat.log() : []
      },
      mute(id, on = true) {
        const current = joined()
        return current ? current.presence.chat.mute(id, on) : false
      },
      muted(id) {
        const current = joined()
        return current ? current.presence.chat.isMuted(id) : false
      },
      mutedCount() {
        const current = joined()
        return current ? current.presence.chat.mutedCount() : 0
      },
      unmuteAll() {
        const current = joined()
        return current ? current.presence.chat.unmuteAll() : 0
      },
      limits: { max: chat.CHAT_MAX, burst: chat.SEND_BURST, everyMs: chat.SEND_EVERY_MS }
    },

    /**
     * El chat de Mundo: de todos los que estan en linea, esten en la sala que
     * esten o en ninguna. Es una sala de Trystero aparte, solo de chat, a la
     * que la pagina entra despues de cargar (join) y de la que sale al volver
     * al titulo o al apagar la red (leave). Sin entrar, say vuelve 'offline'.
     */
    world: {
      /**
       * @param {object} [opts]
       * @param {string} [opts.world] un mundo aparte (las pruebas)
       * @returns {boolean} si quedo adentro
       */
      join(opts = {}) {
        // Sin Mundo (Steam) queda inerte.
        if (!MUNDO || !running || runa.title || runa.naming) return false
        if (worldChat && worldChat.online) return true
        leaveWorld()
        const next = new red.WorldChat({ name: runa.name, world: opts.world, joinRoom })
        next.on('chat', (entry) => {
          if (worldChat === next) onChat({ ...entry })
        })
        if (!next.start()) return false
        worldChat = next
        return true
      },
      leave: leaveWorld,
      online: () => !!(worldChat && worldChat.online),
      say(text) {
        return worldChat ? worldChat.say(text) : { ok: false, reason: 'offline', text: '' }
      },
      log: () => (worldChat ? worldChat.chat.log() : []),
      mute: (id, on = true) => (worldChat ? worldChat.chat.mute(id, on) : false),
      muted: (id) => (worldChat ? worldChat.chat.isMuted(id) : false),
      mutedCount: () => (worldChat ? worldChat.chat.mutedCount() : 0),
      unmuteAll: () => (worldChat ? worldChat.chat.unmuteAll() : 0),
      // Los de Mundo que se escuchan, sin contar a uno.
      peers: () => (worldChat ? worldChat.count() : 0),
      limits: { peers: chat.WORLD_PEERS, history: chat.WORLD_HISTORY }
    },

    // Desafiar a alguien de la sala que este en el mismo mapa, sin acercarse.
    challenge(id) {
      if (!joined() || runa.field) return false
      const peer = runa.others(runa.walker.mapId).find((candidate) => candidate.id === id)
      if (!peer) return false
      const sent = runa.challengePlayer(peer)
      program.send({ type: 'redraw' })
      return sent
    },

    // La estrategia de combate (script.txt): el juego la relee sola al cambiar.
    script: {
      read: () => {
        try {
          return fs.readFileSync('script.txt', 'utf8')
        } catch {
          return runa.scriptSource || ''
        }
      },
      write: (text) => fs.writeFileSync('script.txt', String(text)),
      errors: () => runa.scriptErrors.map((error) => ({ ...error }))
    }
  }
}

// Lo que pide la pagina sin abrir una partida: el menu muestra las ranuras antes
// de jugar, y el mapa 3D traduce nombres de NPC y carteles.
function slots() {
  return new SaveStore(SAVES).list()
}

function revisionAt(file) {
  try {
    return Math.max(0, Math.floor(Number(JSON.parse(fs.readFileSync(file, 'utf8')).revision) || 0))
  } catch {
    return 0
  }
}

// Copia una partida (la de la terminal, por ejemplo) a una ranura de la pagina.
// La valida lib/saves.js al cargarla, como a cualquier otra.
function importSave(slot, text) {
  const number = Math.floor(Number(slot))
  if (!(number >= 1 && number <= 3)) throw new Error('esa ranura no existe')
  const data = JSON.parse(String(text))
  if (!data || typeof data !== 'object' || !data.player) {
    throw new Error('no es una partida de Runa')
  }
  // La revision de la terminal cuenta guardados de otra carpeta. La importada va
  // por encima de lo que hay aca: otra pestana que juegue esta ranura la ve como
  // mas nueva y se bloquea en vez de guardar su heroe encima (lib/saves.js).
  data.revision =
    Math.max(revisionAt(`${SAVES}/slot-${number}.json`), revisionAt(backupPath(SAVES, number))) + 1
  fs.writeFileSync(`${SAVES}/slot-${number}.json`, JSON.stringify(data, null, 2) + '\n')
  // La copia de lo ultimo guardado aca era de otro heroe: se descarta.
  try {
    fs.unlinkSync(backupPath(SAVES, number))
  } catch {}
  return slots()[number - 1]
}

function translate(language, text) {
  return withLanguage(language, () => t(String(text)))
}

function signs(language, line) {
  return withLanguage(language, () => mapLabels(line))
}

module.exports = {
  start,
  slots,
  importSave,
  translate,
  signs,
  persistent: () => (typeof fs.persistent === 'function' ? fs.persistent() : false),
  SAVES,
  MAPS,
  meadow,
  // Las salas publicas sin servidor: la pagina las recorre con esto.
  lobby: {
    publicCode: red.publicCode,
    shardOf: red.shardOf,
    reservedCode: red.reservedCode,
    shardVerdict: red.shardVerdict,
    roomCode: red.roomCode,
    PUBLIC_CAP: red.PUBLIC_CAP,
    PUBLIC_SHARDS: red.PUBLIC_SHARDS,
    DISCOVER_MS: red.DISCOVER_MS,
    SETTLE_MS: red.SETTLE_MS
  },
  // false en la version sin wallet (Steam).
  wallet: WALLET,
  // false si el paquete no trae el chat de Mundo (Steam).
  mundo: MUNDO,
  // La tienda de cosmeticos (navegador/tienda.js), o null si este paquete no
  // vende nada (Steam, patch.gg). En esta version todavia no hay compras.
  tienda: TIENDA ? tienda : null,
  // El catalogo de cosmeticos, para dibujar el look de cada uno.
  cosmeticos: {
    CATALOGO: cosmeticos.CATALOGO,
    ITEMS: cosmeticos.ITEMS,
    LOOK_SLOTS: cosmeticos.LOOK_SLOTS,
    validarLook: cosmeticos.validarLook
  },
  // Los cuerpos del heroe y sus colores, para dibujarlos y para el creador.
  cuerpos,
  // Los canales del chat (Mundo y Sala) y sus no leidos, para la pagina.
  chatTools: {
    Unread: chat.Unread,
    pickChannel: chat.pickChannel,
    channels: chat.channels,
    CHANNELS: chat.CHANNELS
  },
  // El lugar del capitulo del sur, o null si este paquete no lo trae.
  sur: southern.scene(),
  norte: northern.scene(),
  // Capitulo Cero (scripts/chapter-zero/hiperborea-3d.js lo dibuja).
  chapterZero: {
    continent: new continent.Continent(),
    HYPERBOREA: continent.HYPERBOREA,
    TILES: continent.TILES,
    TOWER: continent.TOWER,
    TOWER_DOOR: continent.TOWER_DOOR,
    ARRIVAL: continent.ARRIVAL,
    COLOSSUS: continent.COLOSSUS,
    WAYSTONES: continent.WAYSTONES,
    GUIDES: continent.GUIDES,
    // El continente entero a grandes rasgos, para el mapa de la pagina (atlas.js).
    overview: continent.overview,
    floorPlan: babel.floorPlan,
    FLOORS: babel.FLOORS,
    // Adonde lleva el portal del arribo (las ruinas o el reino): la ayuda de la
    // vista 3D dice lo mismo que el pie de la terminal.
    portalLeadsHome: chapterZeroGame.portalLeadsHome
  }
}
