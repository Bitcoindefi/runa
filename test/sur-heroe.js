'use strict'

// Un heroe que juega el capitulo del sur solo con las teclas, para las pruebas y
// para mirar cuadros. No conoce el encuentro por dentro: lee snapshot().

const { PLACES, isWalkable, tileAt } = require('../lib/sur/costa.js')
const { RULES, vdist } = require('../lib/sur/sinulu.js')

function press(game, name) {
  return game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })
}

/** El camino mas corto, de a una celda en cruz, a una celda que cumpla `goal`. */
function route(game, goal) {
  const field = game.field
  const from = { x: field.player.x, y: field.player.y }
  const free = (x, y) =>
    isWalkable(x, y) &&
    tileAt(x, y) !== 'B' &&
    !field.sinulu.occupies(x, y) &&
    !field.guides.some((one) => one.x === x && one.y === y)
  const seen = new Map([[from.x + ',' + from.y, null]])
  const queue = [from]
  while (queue.length) {
    const at = queue.shift()
    if (goal(at.x, at.y)) {
      let step = at
      for (let back = seen.get(step.x + ',' + step.y); back; ) {
        if (back.x === from.x && back.y === from.y) return step
        step = back
        back = seen.get(step.x + ',' + step.y)
      }
      return null
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const next = { x: at.x + dx, y: at.y + dy }
      const id = next.x + ',' + next.y
      if (seen.has(id) || !free(next.x, next.y)) continue
      seen.set(id, at)
      queue.push(next)
    }
  }
  return null
}

const KEYS = { '1,0': 'right', '-1,0': 'left', '0,1': 'down', '0,-1': 'up' }

/** Un paso con la tecla que toca. Devuelve false si ya llego. */
function walkTo(game, goal) {
  const step = route(game, goal)
  if (!step) return false
  const { x, y } = game.field.player
  press(game, KEYS[`${step.x - x},${step.y - y}`])
  return true
}

const near = (place, range) => (x, y) => vdist(x, y, place.x, place.y) <= range
const away = (place, range) => (x, y) => vdist(x, y, place.x, place.y) > range

/** Lo que decide el heroe en un cuadro: a lo sumo una tecla. */
function think(game) {
  const field = game.field
  const snap = field.snapshot().sinulu
  const { x, y } = field.player
  const { thorns, fire, hut } = PLACES
  const danger = snap.marks.filter((mark) => mark.glyph === '!').length > 0
  const him = { x: snap.x, y: snap.y }

  if (snap.stage === 'espina') {
    // Se deja ver y se pone del otro lado de las espinas.
    const spot = { x: thorns.left - 5, y: Math.round((thorns.top + thorns.bottom) / 2) }
    if (danger && vdist(x, y, him.x, him.y) <= RULES.stompRadius + 1) {
      return walkTo(game, away(him, RULES.stompRadius + 1))
    }
    return walkTo(game, near(spot, 1))
  }
  if (snap.stage === 'alesna' || snap.stage === 'fuego') {
    if (snap.pose !== 'acostado' || snap.burning) return walkTo(game, away(him, 16))
    const goal = snap.carrying ? him : fire
    if (snap.carrying && snap.sleep !== 'duerme') return walkTo(game, away(him, 11))
    if (walkTo(game, near(goal, snap.carrying ? 6 : 4))) return true
    return press(game, 'e')
  }
  if (snap.stage === 'picaflor') {
    if (snap.bird) return walkTo(game, away(him, 14))
    if (snap.sleep !== 'duerme') return walkTo(game, away(him, 11))
    if (walkTo(game, near(him, 6))) return true
    return press(game, 'e')
  }
  if (snap.stage === 'ojos') {
    if (danger) return walkTo(game, away(him, RULES.stompRadius + 1))
    return walkTo(game, near(him, RULES.stompRange - 1))
  }
  if (snap.stage === 'pedazos') {
    if (snap.carrying) return walkTo(game, near(hut, RULES.fireRadius))
    const loose = snap.pieces.filter((one) => one.state === 'suelo')
    if (!loose.length) return false
    return walkTo(game, (cx, cy) =>
      loose.some((one) => Math.max(Math.abs(one.x - cx), Math.abs(one.y - cy)) <= 1)
    )
  }
  if (snap.stage === 'corazon') return walkTo(game, away(hut, 50))
  return false
}

/** Juega hasta la etapa pedida (o el final), a lo sumo `limit` cuadros. */
function playUntil(game, stage, limit = 6000, watch = null) {
  for (let i = 0; i < limit; i++) {
    if (game.field.sinulu.stage === stage) return i
    // Una tecla cada dos cuadros: unos siete pasos por segundo.
    if (i % 2 === 0) think(game)
    if (!game.field || game.field.mode !== 'sur') return -1
    game.update({ type: 'tick' })
    if (watch) watch(game, i)
  }
  return -1
}

module.exports = { press, walkTo, route, near, away, think, playUntil }
