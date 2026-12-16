const { test } = require('brittle')
const { Presence } = require('../lib/net.js')
const { Runa } = require('../lib/game.js')
const estado = require('../scripts/tripo-estado.js')
const { CATALOGO, LOOK_SLOTS } = require('../lib/cosmeticos.js')

// El look mas largo que se puede armar: el id mas largo de cada ranura.
function longestLook() {
  const look = {}
  for (const slot of LOOK_SLOTS) {
    const ids = CATALOGO.filter((entry) => entry.slot === slot).map((entry) => entry.id)
    look[slot] = ids.sort((a, b) => b.length - a.length)[0]
  }
  return look
}

test('net: el latido lleva el look saneado y uno vacio no viaja', (t) => {
  const ana = new Presence({ name: 'ana', offline: true })
  t.absent('look' in ana.self, 'sin look no se manda la clave')
  ana.update('city', 3, 4, { level: 2, look: { e: 'capa_runa', s: '#ff0000', z: 'aureola' } })
  t.alike(ana.self.look, { e: 'capa_runa' }, 'solo ids del catalogo en su ranura')
  ana.update('city', 3, 4, { level: 2 })
  t.alike(ana.self.look, { e: 'capa_runa' }, 'un update sin look no lo borra')
  ana.setLook({})
  t.absent('look' in ana.self, 'sacarse todo saca la clave')
  const beto = new Presence({ name: 'beto', offline: true, look: { c: 'aureola' } })
  t.alike(beto.self.look, { c: 'aureola' }, 'tambien desde las opciones')
})

test('net: la lista blanca del receptor conserva el look y descarta basura', (t) => {
  const ana = new Presence({ name: 'ana', offline: true })
  const line = (msg) => ana.receive(JSON.stringify(msg) + '\n')
  line({
    id: 'beto0001',
    name: 'beto',
    mapId: 'city',
    x: 1,
    y: 2,
    look: {
      s: 'tinte_brasa',
      e: 'estandarte',
      c: 'https://evil/x.glb',
      a: { x: 1 },
      q: 'aura_runa'
    }
  })
  const [beto] = ana.others()
  t.alike(beto.look, { s: 'tinte_brasa', e: 'estandarte' })
  line({ id: 'cata0001', name: 'cata', mapId: 'city', x: 1, y: 2, look: 'capa_runa' })
  line({ id: 'dani0001', name: 'dani', mapId: 'city', x: 1, y: 2 })
  const byId = Object.fromEntries(ana.others().map((peer) => [peer.id, peer]))
  t.alike(byId.cata0001.look, {}, 'un look que no es objeto queda vacio')
  t.alike(byId.dani0001.look, {}, 'un cliente viejo sin look se ve sin nada')
})

test('net: el latido con el look mas largo entra en MAX_LINE (512)', (t) => {
  const ana = new Presence({ name: 'abcdefghijkl', offline: true })
  ana.update('m'.repeat(32), -999999, 999999, {
    level: 999,
    wins: 0x7fffffff,
    losses: 0x7fffffff,
    look: longestLook()
  })
  ana.pose({ px: -9999.99, pz: -9999.99, yaw: -3.141, g: 2 })
  ana.self.fresh = 1
  // El reloj y el numero de la pose, en su peor caso (stamp los pone al latir).
  ana.stamp()
  ana.self.t = 0x7fffffff
  ana.self.s = 0x7fffffff
  const look = longestLook()
  t.is(Object.keys(ana.self.look).length, LOOK_SLOTS.length, 'todas las ranuras puestas')
  t.alike(ana.self.look, look)
  const line = JSON.stringify(ana.self) + '\n'
  t.ok(line.length <= 512, `el latido mide ${line.length} bytes`)
  // El que lo recibe lo acepta entero.
  const beto = new Presence({ name: 'beto', offline: true })
  beto.receive(line)
  t.alike(beto.others()[0].look, look)
})

test('net: el juego anuncia su look y la pagina lo lee en playersOf y live', (t) => {
  const presence = new Presence({ name: 'ana', offline: true })
  const runa = new Runa({ presence: false })
  runa.title = false
  runa.attachPresence(presence)
  runa.presenceStarted = true
  runa.setLook({ e: 'capa_nox', f: 'cresta_nox', s: 'nada' })
  t.alike(runa.look, { e: 'capa_nox', f: 'cresta_nox' })
  t.alike(presence.self.look, { e: 'capa_nox', f: 'cresta_nox' }, 'la presencia lo manda ya')
  runa.announce()
  t.alike(presence.self.look, { e: 'capa_nox', f: 'cresta_nox' })
  // Otro jugador en la misma ciudad, con su look.
  presence.receive(
    JSON.stringify({
      id: 'beto0001',
      name: 'beto',
      mapId: runa.walker.mapId,
      x: 2,
      y: 2,
      look: { c: 'aureola' }
    }) + '\n'
  )
  const players = estado.playersOf(runa, null)
  t.is(players.length, 1)
  t.alike(players[0].look, { c: 'aureola' })
  t.alike(estado.lookOf(runa, 'beto0001'), { c: 'aureola' }, 'el rival del duelo se busca por id')
  t.alike(estado.lookOf(runa, 'nadie'), {})
})
