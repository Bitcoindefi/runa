// Lo que la ciudad ofrece y lo que la E hace son lo mismo (#8), y el arte cierra (#12).
const test = require('brittle')
const { style } = require('bare-tui')
const { Runa } = require('../lib/game')
const { MAPS } = require('../lib/map')
const render = require('../lib/render')

const plain = (text) => style.stripAnsi(text)

function inCity(x, y) {
  const game = new Runa({ presence: false, name: 'Ada' })
  game.title = false
  game.width = 140
  game.height = 40
  game.walker.placeAt('city', x, y)
  return game
}

/** Un vecino de puesto fijo con una celda libre a dos pasos y nadie mas cerca. */
function twoAway() {
  for (const npc of MAPS.city.npcs) {
    for (const [dx, dy] of [
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2]
    ]) {
      const game = inCity(npc.x + dx, npc.y + dy)
      if (game.walker.action() || game.nearbyNpc(1) || game.nearbyWaystone()) continue
      if (game.nearbyLandmark(1)) continue
      const found = game.nearbyNpc(2)
      if (found && found.id === npc.id) return { game, npc }
    }
  }
  return null
}

test('ciudad: la E le habla al vecino que el cartel ofrece a dos celdas', (t) => {
  const { game, npc } = twoAway()
  t.ok(plain(game.view()).includes('e hablar'), 'el cartel lo ofrece')
  t.is(game.reach().npc.id, npc.id)
  game.enter()
  t.absent(game.log.some((line) => plain(String(line)).includes('aca no hay nada')))
  t.is(game.spoken && game.spoken.id, npc.id, 'y contesta el')
})

test('ciudad: lo que esta pegado gana a lo que esta a dos celdas', (t) => {
  const game = inCity(160, 160)
  const far = { id: 'lejos', name: 'Lejos', role: 'vecino', x: 162, y: 160 }
  game.residents = () => [far]
  t.is(game.nearbyNpc(2), far)
  t.is(game.reach().landmark.id, 'hero-statue', 'la estatua, que esta al lado')
  t.ok(plain(game.view()).includes('e consultar ranking'), 'y el cartel dice lo mismo')
  game.enter()
  t.ok(game.rankingOpen)

  const peer = { id: 'b', name: 'Beto', x: 101, y: 100, map: 'city' }
  const open = inCity(100, 100)
  open.presence = { sendDuel: () => {}, peers: () => [] }
  open.nearbyLandmark = () => null
  open.nearbyWaystone = () => null
  open.residents = () => [{ ...far, x: 102, y: 100 }]
  open.others = () => [peer]
  t.is(open.reach().peer, peer, 'el jugador de al lado')
  peer.x = 98
  t.is(open.reach().npc.id, 'lejos', 'a la misma distancia, el vecino')
  open.residents = () => []
  t.is(open.reach().peer, peer)
  peer.x = 97
  t.alike(open.reach(), {})
})

test('ciudad: el vitral de la iglesia cierra', (t) => {
  const { rows } = MAPS.city
  const y = rows.findIndex((row) => row.includes('.-====-.'))
  const x = rows[y].indexOf('.-====-.')
  const rose = rows.slice(y, y + 3).map((row) => row.slice(x, x + 8))
  t.alike(rose, ['.-====-.', '| \\++/ |', "'-====-'"])
})

test('ciudad: las letras del titulo no se corren entre filas', (t) => {
  const letters = [
    '  ____  _   _ _   _    _',
    ' |  _ \\| | | | \\ | |  / \\',
    ' | |_) | | | |  \\| | / _ \\'
  ]
  const starts = (screen) => {
    const lines = plain(screen).split('\n')
    return letters.map((row) => {
      const line = lines.find((one) => one.includes(row.trim()))
      return line.indexOf(row.trim()) - row.indexOf(row.trim())
    })
  }
  for (const [w, h] of [
    [80, 30],
    [101, 40],
    [80, 14]
  ]) {
    const [a, b, c] = starts(render.titleScreen(w, h))
    t.ok(a === b && b === c, `${w}x${h}: ${a}, ${b}, ${c}`)
  }
})
