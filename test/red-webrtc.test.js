const { test } = require('brittle')
const red = require('../scripts/navegador/red-webrtc.js')
const chat = require('../lib/chat.js')
const { Runa, TICK_MS } = require('../lib/game.js')

/**
 * Trystero in memory: rooms by appId and roomId, one action per name, and
 * synchronous delivery. A message for a peer whose action is not set up yet is
 * lost, as on a channel that just opened; the presence beat repeats it.
 */
function fakeTrystero() {
  const rooms = new Map()
  let next = 0
  const joinRoom = (config, roomId) => {
    const key = config.appId + '/' + roomId
    const members = rooms.get(key) || new Set()
    rooms.set(key, members)
    const selfId = 'peer-' + ++next
    let onPeerJoin = null
    const room = {
      selfId,
      peers: new Map(),
      actions: {},
      left: false,
      onPeerLeave: null,
      makeAction(name) {
        const action = {
          onMessage: null,
          send(data, { target } = {}) {
            const other = room.peers.get(target)
            const handler = other && !other.left && other.actions[name]
            if (handler && handler.onMessage) handler.onMessage(data, { peerId: selfId })
            return Promise.resolve()
          }
        }
        room.actions[name] = action
        return action
      },
      leave() {
        room.left = true
        members.delete(room)
        for (const other of members) {
          other.peers.delete(selfId)
          if (other.onPeerLeave) other.onPeerLeave(selfId)
        }
        return Promise.resolve()
      }
    }
    // Como Trystero: asignar onPeerJoin avisa enseguida a los que ya estan.
    Object.defineProperty(room, 'onPeerJoin', {
      get: () => onPeerJoin,
      set(listener) {
        onPeerJoin = listener
        if (listener) for (const id of room.peers.keys()) listener(id)
      }
    })
    for (const other of members) {
      room.peers.set(other.selfId, other)
      other.peers.set(selfId, room)
      if (other.onPeerJoin) other.onPeerJoin(selfId)
    }
    members.add(room)
    return room
  }
  return { joinRoom, rooms }
}

function presence(net, name, room = 'TEST') {
  return new red.Presence({ name, room, joinRoom: net.joinRoom })
}

test('dos paginas en la misma sala se ven y se mandan duelos dirigidos', (t) => {
  const net = fakeTrystero()
  const ana = presence(net, 'Ana')
  const beto = presence(net, 'Beto')
  t.teardown(() => {
    ana.stop()
    beto.stop()
  })
  t.ok(ana.start())
  t.ok(beto.start())
  ana.beat()
  beto.beat()
  t.alike(
    ana.others().map((peer) => peer.name),
    ['Beto']
  )
  t.alike(
    beto.others().map((peer) => peer.name),
    ['Ana']
  )
  t.is(ana.topicName, 'runa:arena:TEST', 'la sala es el topic de la presencia')

  const received = []
  beto.on('duel', (message) => received.push(message))
  t.ok(ana.sendDuel('challenge', beto.id, { duelId: 'd1', stats: { hp: 999 } }))
  t.is(received.length, 1)
  t.is(received[0].from, ana.id, 'llega con el id de presencia, no el de Trystero')
  t.is(received[0].stats.hp, 20, 'saneado por net.js como en la terminal')
})

test('un codigo distinto es otra sala', (t) => {
  const net = fakeTrystero()
  const ana = presence(net, 'Ana', 'uno')
  const beto = presence(net, 'Beto', 'dos!')
  t.teardown(() => {
    ana.stop()
    beto.stop()
  })
  ana.start()
  beto.start()
  ana.beat()
  beto.beat()
  t.is(ana.others().length, 0)
  t.is(ana.room, 'UNO')
  t.is(beto.room, 'DOS', 'el codigo queda en mayusculas, letras y numeros')
  t.is(presence(net, 'Cele', '').room, 'RUNA1', 'sin codigo, la primera sala publica')
})

test('quien deja la sala se avisa enseguida y una sola vez', (t) => {
  const net = fakeTrystero()
  const ana = presence(net, 'Ana')
  const beto = presence(net, 'Beto')
  t.teardown(() => ana.stop())
  ana.start()
  beto.start()
  ana.beat()
  beto.beat()
  const gone = []
  ana.on('peer-leave', (peer) => gone.push(peer.name))
  beto.stop()
  t.alike(gone, ['Beto'], 'sin esperar el silencio')
  t.is(ana.others().length, 0)
  t.is(ana.conns.size, 0)
  ana.reap()
  t.alike(gone, ['Beto'], 'el barrido no lo cuenta otra vez')
})

/** Ana desafia a Beto en la misma sala y los dos entran al Coliseo. */
function duelOverWebRtc(t) {
  const net = fakeTrystero()
  const ana = new Runa({ presence: false, name: 'Ana' })
  const beto = new Runa({ presence: false, name: 'Beto' })
  ana.title = false
  beto.title = false
  const pa = presence(net, 'Ana')
  const pb = presence(net, 'Beto')
  ana.attachPresence(pa)
  beto.attachPresence(pb)
  t.teardown(() => {
    ana.stopPresence()
    beto.stopPresence()
  })
  ana.startPresence()
  beto.startPresence()
  pa.beat()
  pb.beat()
  const home = { mapId: beto.walker.mapId, x: beto.walker.x, y: beto.walker.y }

  t.ok(ana.challengePlayer(ana.nearbyPlayer()), 'Ana desafia a Beto con E')
  beto.onTick()
  t.is(beto.duelInvite && beto.duelInvite.direction, 'in')
  t.ok(beto.answerDuel(true))
  ana.onTick()
  t.ok(ana.duel && ana.duel.active && beto.duel && beto.duel.active, 'los dos en el Coliseo')
  t.is(ana.walker.mapId, 'coliseum')
  return { ana, beto, home }
}

test('un duelo por WebRTC: el que cierra la pagina lo pierde y el otro vuelve ganador', (t) => {
  const { ana, beto, home } = duelOverWebRtc(t)

  // Ana cierra la pagina en pleno duelo.
  ana.stopPresence()
  beto.onTick()
  t.absent(beto.duel, 'Beto sale del Coliseo')
  t.alike({ mapId: beto.walker.mapId, x: beto.walker.x, y: beto.walker.y }, home)
  t.alike(beto.player.snapshot().pvp, { wins: 1, losses: 0 }, 'el que se queda gana')
  t.alike(ana.player.snapshot().pvp, { wins: 0, losses: 1 }, 'el que se va pierde')
})

test('una pagina congelada unos segundos sigue en la sala', (t) => {
  const net = fakeTrystero()
  const ana = presence(net, 'Ana')
  const beto = presence(net, 'Beto')
  t.teardown(() => {
    ana.stop()
    beto.stop()
  })
  ana.start()
  beto.start()
  ana.beat()
  beto.beat()
  t.is(ana.goneMs, red.WEB_GONE_MS)
  const gone = []
  ana.on('peer-leave', (peer) => gone.push(peer.name))
  const peer = ana.peers.get(beto.id)
  peer.seen -= 5000
  ana.reap()
  t.alike(gone, [], 'cinco segundos sin latir no alcanzan, como al armar el Coliseo')
  peer.seen -= red.WEB_GONE_MS
  ana.reap()
  t.alike(gone, ['Beto'], 'el silencio largo si')
})

test('en un duelo por WebRTC el invitado espera al host tanto como la sala', (t) => {
  const { ana, beto } = duelOverWebRtc(t)
  const guest = ana.duelNetwork.hostId === ana.presence.id ? beto : ana
  const ticks = Math.round(red.WEB_GONE_MS / TICK_MS)
  t.is(guest.duelSilenceTicks(), ticks)
  // El host deja de ordenar pasos: su pagina quedo congelada. Si el invitado es
  // Ana, ya conto un tick de silencio al entrar.
  for (let i = guest.duelNetwork.quiet; i < ticks; i++) guest.onTick()
  t.ok(guest.duel && guest.duel.active, 'diez segundos de margen')
  guest.onTick()
  t.absent(guest.duel, 'despues sale del Coliseo')
  t.alike(guest.player.snapshot().pvp, { wins: 0, losses: 0 }, 'sin ganador')
})

test('las salas publicas se numeran y se reconocen', (t) => {
  t.is(red.publicCode(1), 'RUNA1')
  t.is(red.publicCode(12), 'RUNA12')
  t.is(red.shardOf(red.publicCode(7)), 7, 'ida y vuelta')
  t.is(red.shardOf('runa-3'), 3, 'el guion no cuenta')
  t.is(red.shardOf('RUNA'), 0, 'RUNA sola no es una sala publica numerada')
  t.is(red.shardOf('RUNA0'), 0)
  t.is(red.shardOf('ABCD'), 0, 'un codigo privado')
  t.ok(red.reservedCode('public'))
  t.ok(red.reservedCode('RUNA'))
  t.ok(red.reservedCode('runa-2'))
  t.absent(red.reservedCode('AMIGOS'))
  t.is(red.DEFAULT_ROOM, 'RUNA1')
})

test('el veredicto de sala publica: solo se mudan los recien llegados que sobran', (t) => {
  const peers = (n, fresh = []) =>
    Array.from({ length: n }, (_, i) => ({ id: 'p' + i, fresh: fresh.includes(i) ? 1 : 0 }))
  t.is(red.shardVerdict({ selfId: 'z', fresh: true, others: peers(7) }), 'stay', '8 caben')
  t.is(
    red.shardVerdict({ selfId: 'z', fresh: false, others: peers(12) }),
    'stay',
    'un asentado no se va'
  )
  // 9 en total, 2 recien llegados: se va solo el de id mas alto.
  const nine = peers(7).concat({ id: 'q', fresh: 1 })
  t.is(red.shardVerdict({ selfId: 'r', fresh: true, others: nine }), 'leave')
  const nineLow = peers(7).concat({ id: 'r', fresh: 1 })
  t.is(red.shardVerdict({ selfId: 'q', fresh: true, others: nineLow }), 'stay')
  // 10 en total, 3 recien llegados: se van los dos mas altos.
  const base = peers(7)
  const verdict = (self, rest) =>
    red.shardVerdict({
      selfId: self,
      fresh: true,
      others: base.concat(rest.map((id) => ({ id, fresh: 1 })))
    })
  t.is(verdict('x', ['y', 'z']), 'stay')
  t.is(verdict('y', ['x', 'z']), 'leave')
  t.is(verdict('z', ['x', 'y']), 'leave')
})

test('fresh viaja en la linea y falta en las paginas viejas', (t) => {
  const net = fakeTrystero()
  const ana = new red.Presence({ name: 'Ana', room: 'X', fresh: true, joinRoom: net.joinRoom })
  const beto = presence(net, 'Beto', 'X')
  t.teardown(() => {
    ana.stop()
    beto.stop()
  })
  ana.start()
  beto.start()
  ana.beat()
  beto.beat()
  t.is(beto.others()[0].fresh, 1, 'Ana llega recien llegada')
  t.is(ana.others()[0].fresh, 0, 'Beto no lo pidio')
  ana.settle()
  ana.beat()
  t.is(beto.others()[0].fresh, 0, 'al asentarse deja de serlo')
  beto.receive(JSON.stringify({ id: 'viejo', name: 'Viejo' }))
  t.is(beto.others().find((peer) => peer.id === 'viejo').fresh, 0, 'sin el campo, asentado')
})

test('nueve recien llegados en RUNA1 terminan en 8 y 1', (t) => {
  const net = fakeTrystero()
  const all = []
  t.teardown(() => {
    for (const p of all) p.stop()
  })
  const join = (name, n) => {
    const p = new red.Presence({
      name,
      room: red.publicCode(n),
      fresh: true,
      joinRoom: net.joinRoom
    })
    p.start()
    return p
  }
  let current = []
  for (let i = 0; i < 9; i++) current.push(join('J' + i, 1))
  all.push(...current)
  for (const p of current) p.beat()
  const leavers = current.filter(
    (p) => red.shardVerdict({ selfId: p.id, fresh: true, others: p.others() }) === 'leave'
  )
  t.is(leavers.length, 1, 'se va uno solo')
  for (const p of leavers) p.stop()
  const moved = leavers.map((p) => join(p.name, 2))
  all.push(...moved)
  current = current.filter((p) => !leavers.includes(p))
  for (const p of current.concat(moved)) p.beat()
  t.is(current[0].others().length + 1, 8, 'RUNA1 queda con 8')
  t.is(moved[0].others().length + 1, 1, 'RUNA2 con 1')
  t.is(moved[0].room, 'RUNA2')
})

test('una sala privada no pasa de 12: el que sobra queda afuera con room full', (t) => {
  const net = fakeTrystero()
  const all = []
  t.teardown(() => {
    for (const p of all) p.stop()
  })
  for (let i = 0; i < red.PRIVATE_CAP; i++) {
    const p = presence(net, 'P' + i, 'AMIGOS')
    all.push(p)
    p.start()
  }
  for (const p of all) p.beat()
  t.ok(
    all.every((p) => p.others().length === red.PRIVATE_CAP - 1),
    'los doce se ven entre todos'
  )

  // Uno de adentro al que el barrido le borro a todos (una pagina congelada)
  // sigue siendo de la sala: no se declara el que sobra.
  all[0].peers.clear()

  const key = red.APP_ID + '/' + red.ROOM_TOPIC + 'AMIGOS'
  const late = presence(net, 'Tarde', 'AMIGOS')
  const full = []
  late.on('full', (info) => full.push(info))
  t.ok(late.start(), 'la sala se abre igual')
  const lateId = late.channel.selfId
  for (const p of all.concat(late)) p.beat()
  t.absent(late.full, 'no decide en el momento del enlace de mas')
  t.ok(late.fullTimer, 'espera a ver si alguien le habla')
  t.ok(late.checkFull(), 'nadie le hablo: es el que sobra')
  t.is(late.error, red.ROOM_FULL)
  t.is(late.error, 'room full')
  t.ok(late.full)
  t.is(full.length, 1, 'avisa una sola vez')
  t.is(late.others().length, 0, 'no ve a nadie')
  t.is(late.links.size, 0, 'y no queda enlazado a nadie')
  t.absent(late.online, 'queda fuera de linea')
  t.absent(late.channel, 'y fuera de la sala de Trystero')
  t.is(net.rooms.get(key).size, red.PRIVATE_CAP, 'la malla sigue de doce')
  t.ok(
    [...net.rooms.get(key)].every((room) => !room.peers.has(lateId)),
    'ninguno de adentro conserva una conexion con el que sobra'
  )
  t.ok(
    all.every((p) => p.links.size === red.PRIVATE_CAP - 1 && !p.error && !p.full),
    'los de adentro siguen igual y sin error'
  )
  t.absent(late.checkFull(), 'una segunda vez no hace nada')
  t.is(full.length, 1)
  all.push(late)
})

test('un recien llegado al que alguien le hablo no se declara afuera', (t) => {
  const net = fakeTrystero()
  const all = []
  t.teardown(() => {
    for (const p of all) p.stop()
  })
  for (let i = 0; i < red.PRIVATE_CAP; i++) {
    const p = presence(net, 'P' + i, 'MEZCLA')
    all.push(p)
    p.start()
  }
  for (const p of all) p.beat()
  // P0 hace de pagina vieja, sin tope: acepta al que llega y le habla.
  all[0].room = red.publicCode(1)

  const late = presence(net, 'Tarde', 'MEZCLA')
  all.push(late)
  late.start()
  for (const p of all) p.beat()
  t.ok(late.heard)
  t.absent(late.checkFull(), 'alguien lo acepto: se queda')
  t.absent(late.full)
  t.is(late.error, '')
  t.ok(late.online)
  t.alike(
    late.others().map((peer) => peer.name),
    ['P0'],
    'malla parcial con la pagina vieja, tolerada'
  )
})

test('la pagina ve la sala llena por el camino real del juego', async (t) => {
  const net = fakeTrystero()
  const all = []
  const os = require('bare-os')
  const path = require('bare-path')
  const bfs = require('bare-fs')
  const dir = path.join(os.tmpdir(), 'runa-sala-llena-' + Date.now())
  const juego = require('../scripts/tripo-juego.js')
  const game = juego.start({ saves: dir, joinRoom: net.joinRoom })
  t.teardown(async () => {
    for (const p of all) p.stop()
    await game.quit()
    bfs.rmSync(dir, { recursive: true, force: true })
  })
  for (let i = 0; i < red.PRIVATE_CAP; i++) {
    const p = presence(net, 'P' + i, 'LLENA')
    all.push(p)
    p.start()
  }
  t.ok(game.begin({ name: 'Tarde' }))
  for (let i = 0; i < 50 && (game.runa.title || game.runa.naming); i++) {
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  t.absent(game.runa.title, 'la partida empezo')
  t.ok(game.online('LLENA'), 'la sala se abre igual')
  const late = game.runa.presence
  for (const p of all.concat(late)) p.beat()
  t.absent(game.room().full, 'todavia no sabe si sobra')
  t.ok(late.checkFull(), 'nadie le hablo: es el que sobra')
  const room = game.room()
  t.ok(room && room.full, 'la pagina la ve llena')
  t.is(room.code, 'LLENA')
  t.is(room.error, red.ROOM_FULL)
})

test('la sala llena se anota en el registro del juego', (t) => {
  const game = new Runa({ presence: false, name: 'Tarde' })
  const fake = new (require('bare-events'))()
  game.attachPresence(fake)
  fake.emit('full', { room: 'AMIGOS', cap: 12 })
  game.onTick()
  t.ok(game.log.some((line) => String(line).includes('la sala esta llena')))
})

test('el tope de 12 no toca las salas publicas', (t) => {
  const net = fakeTrystero()
  const all = []
  t.teardown(() => {
    for (const p of all) p.stop()
  })
  for (let i = 0; i < red.PRIVATE_CAP + 1; i++) {
    const p = presence(net, 'P' + i, red.publicCode(7))
    all.push(p)
    p.start()
  }
  for (const p of all) p.beat()
  t.ok(all.every((p) => !p.full && p.others().length === red.PRIVATE_CAP))
})

test('el chat escrito va por su accion, con el nombre de la sala y sin inundar', (t) => {
  const net = fakeTrystero()
  let now = 1000
  const ana = new red.Presence({
    name: 'Ana',
    room: 'CHAT',
    joinRoom: net.joinRoom,
    now: () => now
  })
  const beto = new red.Presence({
    name: 'Beto',
    room: 'CHAT',
    joinRoom: net.joinRoom,
    now: () => now
  })
  t.teardown(() => {
    ana.stop()
    beto.stop()
  })
  t.alike(ana.say('antes'), { ok: false, reason: 'offline', text: '' }, 'sin sala no sale')
  ana.start()
  beto.start()
  ana.beat()
  beto.beat()
  const heard = []
  const said = []
  beto.on('chat', (entry) => heard.push(entry))
  ana.on('chat', (entry) => said.push(entry))

  const out = ana.say('hola Beto, sos un pelotudo')
  t.ok(out.ok)
  t.is(out.text, 'hola Beto, sos un ********', 'sale tapado')
  t.is(said.length, 1, 'la linea propia tambien sale')
  t.is(said[0].self, true)
  t.is(heard.length, 1)
  t.is(heard[0].name, 'Ana', 'el nombre de la sala')
  t.is(heard[0].from, ana.id, 'con el id de presencia')
  t.is(heard[0].text, 'hola Beto, sos un ********')

  // Una pagina tocada que no limita al mandar: el que recibe corta igual.
  const [link] = ana.links.keys()
  for (let i = 0; i < 30; i++) ana.talk.send({ text: 'flood ' + i, name: 'Rey' }, { target: link })
  const flood = heard.filter((entry) => entry.text.startsWith('flood'))
  t.is(flood.length, chat.RECEIVE_BURST - 1, 'la inundacion se corta en el cupo que quedaba')
  t.ok(
    flood.every((entry) => entry.name === 'Ana'),
    'nadie habla por otro'
  )

  // Silenciado: no entra nada mas suyo.
  now += 60000
  beto.chat.mute(ana.id)
  const before = heard.length
  ana.talk.send({ text: 'silenciada' }, { target: link })
  t.is(heard.length, before)
  t.absent(
    beto.chat.log().some((entry) => entry.from === ana.id),
    'ni lo de antes'
  )

  // Un peer que todavia no dijo quien es no habla.
  t.is(beto.hear('peer-desconocido', { text: 'hola' }), null)
})

test('Mundo: una sala de chat aparte que cruza las salas del Coliseo', (t) => {
  const net = fakeTrystero()
  const now = 1000
  const clock = () => now
  // Ana en la sala UNO, Beto en DOS y Caro en ninguna: los tres en Mundo.
  const ana = new red.Presence({ name: 'Ana', room: 'UNO', joinRoom: net.joinRoom, now: clock })
  const beto = new red.Presence({ name: 'Beto', room: 'DOS', joinRoom: net.joinRoom, now: clock })
  const worlds = ['Ana', 'Beto', 'Caro'].map(
    (name) => new red.WorldChat({ name, joinRoom: net.joinRoom, now: clock })
  )
  const [wa, wb, wc] = worlds
  t.teardown(() => {
    for (const p of [ana, beto, ...worlds]) p.stop()
  })
  t.alike(wa.say('antes'), { ok: false, reason: 'offline', text: '' }, 'sin entrar no sale')
  ana.start()
  beto.start()
  for (const w of worlds) t.ok(w.start())
  t.ok(net.rooms.has(red.WORLD_APP_ID + '/' + red.WORLD_TOPIC), 'la sala de Mundo es una sola')
  t.not(red.WORLD_APP_ID, red.APP_ID, 'con su propio appId: no comparte el enlace del duelo')
  t.is(wa.count(), 2, 'Ana escucha a los otros dos')

  const heard = { room: [], world: [] }
  beto.on('chat', (entry) => heard.room.push(entry))
  wb.on('chat', (entry) => heard.world.push(entry))
  const caro = []
  wc.on('chat', (entry) => caro.push(entry))

  const out = wa.say('hola mundo, pelotudo')
  t.ok(out.ok)
  t.is(out.text, 'hola mundo, ********', 'sale tapado')
  t.is(heard.world.length, 1, 'Beto, en otra sala, lo lee en Mundo')
  t.is(heard.world[0].channel, 'world')
  t.is(heard.world[0].name, 'Ana')
  t.is(caro.length, 1, 'Caro, sin sala, tambien')
  t.is(heard.room.length, 0, 'en la sala de Beto no aparece')
  t.is(beto.chat.log().length, 0)

  // Lo de una sala no sale a Mundo.
  ana.say('solo la sala')
  t.is(heard.world.length, 1)
  t.is(caro.length, 1)
})

test('Mundo: el nombre lo pone el enlace, con ritmo, silencio y tope de peers', (t) => {
  const net = fakeTrystero()
  let now = 1000
  const clock = () => now
  const listen = new red.WorldChat({ name: 'Oye', joinRoom: net.joinRoom, now: clock, peers: 2 })
  const ana = new red.WorldChat({ name: 'Ana', joinRoom: net.joinRoom, now: clock })
  const beto = new red.WorldChat({ name: 'Beto', joinRoom: net.joinRoom, now: clock })
  const caro = new red.WorldChat({ name: 'Caro', joinRoom: net.joinRoom, now: clock })
  t.teardown(() => {
    for (const w of [listen, ana, beto, caro]) w.stop()
  })
  for (const w of [listen, ana, beto, caro]) w.start()
  const heard = []
  listen.on('chat', (entry) => heard.push(entry))
  t.is(listen.count(), 2, 'escucha a dos, el tope')
  t.is(listen.roster.refused, 1, 'el tercero no')
  caro.say('no me oye')
  t.is(heard.length, 0, 'del que sobra no llega nada')

  // Un mensaje que dice ser de otro sigue siendo de quien lo mando.
  const anaId = [...listen.roster.peers.keys()].find((id) => listen.roster.name(id) === 'Ana')
  t.ok(anaId)
  const toListen = [...ana.roster.peers.keys()].find((id) => ana.roster.name(id) === 'Oye')
  ana.talk.send({ text: 'soy Beto', name: 'Beto' }, { target: toListen })
  t.is(heard[0].name, 'Ana', 'nadie habla por otro')
  // Decir otro nombre despues tampoco cambia nada.
  ana.hi.send({ name: 'Rey' }, { target: toListen })
  ana.talk.send({ text: 'y ahora?' }, { target: toListen })
  t.is(heard[1].name, 'Ana')

  // La inundacion se corta por peer.
  now += 60000
  heard.length = 0
  for (let i = 0; i < 30; i++) ana.talk.send({ text: 'flood ' + i }, { target: toListen })
  t.is(heard.length, chat.RECEIVE_BURST, 'pasa la rafaga y nada mas')
  t.ok(listen.chat.dropped >= 25)

  // Lo enorme ni se mira.
  now += 60000
  heard.length = 0
  ana.talk.send({ text: 'x'.repeat(chat.CHAT_RAW_MAX + 1) }, { target: toListen })
  ana.talk.send('texto suelto', { target: toListen })
  t.is(heard.length, 0)

  // Silenciar: lo de antes y lo nuevo no se ven.
  ana.talk.send({ text: 'antes' }, { target: toListen })
  listen.chat.mute(anaId)
  ana.talk.send({ text: 'despues' }, { target: toListen })
  t.absent(
    listen.chat.log().some((entry) => entry.from === anaId),
    'nada de Ana en el registro'
  )

  // Uno que se va libera el lugar y su cubo.
  ana.stop()
  t.is(listen.count(), 1)
  t.absent(listen.chat.inbox.has(anaId), 'se olvida su cubo')
  t.ok(listen.roster.add('nuevo'), 'hay lugar para otro')
})

test('Mundo: el historial tiene tope, se sale limpio y un mundo aparte no se cruza', (t) => {
  const net = fakeTrystero()
  let now = 1000
  const clock = () => now
  const a = new red.WorldChat({ name: 'A', joinRoom: net.joinRoom, now: clock })
  const b = new red.WorldChat({ name: 'B', joinRoom: net.joinRoom, now: clock })
  const apart = new red.WorldChat({ name: 'C', world: 'prueba-1', joinRoom: net.joinRoom })
  t.teardown(() => {
    for (const w of [a, b, apart]) w.stop()
  })
  t.is(red.worldTopic(''), red.WORLD_TOPIC)
  t.is(red.worldTopic('prueba-1'), red.WORLD_TOPIC + ':PRUEBA1')
  a.start()
  b.start()
  apart.start()
  t.is(apart.count(), 0, 'el mundo aparte esta solo')
  for (let i = 0; i < chat.WORLD_HISTORY + 15; i++) {
    now += chat.SEND_EVERY_MS
    t.ok(a.say('n' + i).ok)
  }
  t.is(b.chat.log().length, chat.WORLD_HISTORY, 'guarda las ultimas WORLD_HISTORY')
  t.is(a.chat.log().length, chat.WORLD_HISTORY)
  a.stop()
  t.absent(a.online)
  t.is(a.count(), 0)
  t.is(b.count(), 0, 'el otro ve que se fue')
  t.alike(a.say('ya no'), { ok: false, reason: 'offline', text: '' })
  t.ok(a.start(), 'se puede volver a entrar')
  t.is(b.count(), 1)
})

test('Mundo: si Trystero falla al entrar queda afuera con el error', (t) => {
  const broken = new red.WorldChat({
    name: 'X',
    joinRoom: () => {
      throw new Error('sin red')
    }
  })
  t.absent(broken.start())
  t.is(broken.error, 'sin red')
  t.absent(broken.online)
  t.alike(broken.say('hola'), { ok: false, reason: 'offline', text: '' })
})

test('la partida entra a Mundo y separa sus lineas de las de la sala', async (t) => {
  const net = fakeTrystero()
  const os = require('bare-os')
  const path = require('bare-path')
  const bfs = require('bare-fs')
  const dir = path.join(os.tmpdir(), 'runa-mundo-' + Date.now())
  const juego = require('../scripts/tripo-juego.js')
  const lines = []
  const game = juego.start({ saves: dir, joinRoom: net.joinRoom, onChat: (e) => lines.push(e) })
  const other = new red.WorldChat({ name: 'Lejos', joinRoom: net.joinRoom })
  t.teardown(async () => {
    other.stop()
    await game.quit()
    bfs.rmSync(dir, { recursive: true, force: true })
  })
  t.absent(game.world.join(), 'en el titulo no se entra')
  t.ok(game.begin({ name: 'Mira' }))
  for (let i = 0; i < 50 && (game.runa.title || game.runa.naming); i++) {
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  other.start()
  t.ok(game.world.join(), 'con el heroe nacido, si')
  t.ok(game.world.online())
  t.ok(game.world.join(), 'entrar de nuevo no hace otra')
  t.is(game.world.peers(), 1)
  t.ok(game.online('SALA1'), 'y tambien una sala')
  other.say('hola desde lejos')
  t.ok(game.room() && game.room().id)
  t.is(lines.length, 1)
  t.is(lines[0].channel, 'world')
  t.is(game.world.log().length, 1)
  t.is(game.chat.log().length, 0, 'la sala no lo tiene')
  t.ok(game.world.say('hola mundo').ok)
  t.is(other.chat.log().length, 2, 'lo propio sale a Mundo')
  t.is(lines[1].channel, 'world')
  t.is(lines[1].self, true)
  t.is(game.chat.say('hola sala').ok, true)
  t.is(lines[2].channel, 'room')
  t.is(other.chat.log().length, 2, 'lo de la sala no sale a Mundo')
  const from = game.world.log()[0].from
  t.ok(game.world.mute(from))
  t.ok(game.world.muted(from))
  t.is(game.world.mutedCount(), 1)
  t.is(game.chat.mutedCount(), 0, 'cada canal silencia lo suyo')
  t.is(game.world.unmuteAll(), 1)
  t.ok(game.world.leave())
  t.absent(game.world.online())
  t.is(other.count(), 0, 'salir avisa')
  t.alike(game.world.say('x'), { ok: false, reason: 'offline', text: '' })
  t.alike(game.world.log(), [])
  t.ok(juego.chatTools && typeof juego.chatTools.pickChannel === 'function')
})
