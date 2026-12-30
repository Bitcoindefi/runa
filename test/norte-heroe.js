'use strict'

// Un heroe que juega el capitulo del norte solo con las teclas, para las pruebas y
// para mirar cuadros. No conoce los encuentros por dentro: lee norte.view(), lo mismo
// que ve la pagina.

const norte = require('../lib/norte/index.js')
const { vdist } = require('../lib/norte/mapas.js')

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
]
const KEYS = { '1,0': 'right', '-1,0': 'left', '0,1': 'down', '0,-1': 'up' }

function press(game, name) {
  return game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })
}

/** El primer paso del camino mas corto, de a una celda en cruz, hasta `goal`. */
function route(game, goal, avoid = () => false) {
  const { field } = game
  const from = { x: field.player.x, y: field.player.y }
  const free = (x, y) => field.canStand(x, y) && !avoid(x, y)
  const seen = new Map([[from.x + ',' + from.y, null]])
  const queue = [from]
  while (queue.length) {
    const at = queue.shift()
    if (goal(at.x, at.y)) {
      let step = at
      for (let back = seen.get(step.x + ',' + step.y); back; ) {
        if (back === from) return step
        step = back
        back = seen.get(step.x + ',' + step.y)
      }
      return null
    }
    for (const [dx, dy] of STEPS) {
      const next = { x: at.x + dx, y: at.y + dy }
      const id = next.x + ',' + next.y
      if (seen.has(id) || !free(next.x, next.y)) continue
      seen.set(id, at)
      queue.push(next)
    }
  }
  return null
}

/** Un paso con la tecla que toca. Devuelve false si ya llego o no hay por donde. */
function walkTo(game, goal, avoid) {
  const step = route(game, goal, avoid)
  if (!step) return false
  const { x, y } = game.field.player
  press(game, KEYS[`${step.x - x},${step.y - y}`])
  return true
}

const near = (place, range) => (x, y) => vdist(x, y, place.x, place.y) <= range
const away = (place, range) => (x, y) => vdist(x, y, place.x, place.y) > range

/** Hasta la marca del suelo, y la E cuando el cartel dice que sirve. */
function follow(game, view, range = 1, avoid) {
  if (view.near && view.near.kind === 'use') return press(game, 'e')
  if (!view.target) return false
  return walkTo(game, near(view.target, range), avoid)
}

function thinkMonte(game, view) {
  const { player } = game.field
  const [ring] = view.rings
  const foe = view.creature
  if (ring) {
    const out = away(ring, ring.radius + 1)
    // De Frente de hierro hay que salirse sin que lo pierda de vista.
    const goal = view.stage === 'hierro' ? (x, y) => out(x, y) && near(foe, 13)(x, y) : out
    return walkTo(game, goal) || walkTo(game, out)
  }
  if (view.foe) {
    if (walkTo(game, near(foe, 5))) return true
    return press(game, 'f')
  }
  if (view.stage === 'hierro' && !view.target) {
    const far = vdist(player.x, player.y, foe.x, foe.y)
    return far > 12 ? walkTo(game, near(foe, 11)) : false
  }
  return follow(game, view)
}

function thinkValle(game, view) {
  const { player } = game.field
  if (view.stage === 'aviso') {
    const lit = (x, y) =>
      field.tileAt(x, y) !== 'c' &&
      view.patrols.some(
        (one) => near(one.light, view.light + 3)(x, y) || near(one, view.light)(x, y)
      )
    const { field } = game
    if (lit(player.x, player.y)) return walkTo(game, (x, y) => !lit(x, y))
    return follow(game, view, 3, lit)
  }
  if (view.stage === 'cuesta') {
    const covered = game.field.map.places.pircas.some((one) =>
      near(one, view.cover - 1)(player.x, player.y)
    )
    if (covered && view.gust.phase !== 'calma') return false
  }
  return follow(game, view)
}

/** Lo que decide el heroe en un cuadro: a lo sumo una tecla. */
function think(game) {
  const view = norte.view(game)
  if (!view) return false
  return view.place === 'monte' ? thinkMonte(game, view) : thinkValle(game, view)
}

/** Juega hasta la etapa pedida (o el final), a lo sumo `limit` cuadros. */
function playUntil(game, stage, limit = 6000, watch = null) {
  for (let i = 0; i < limit; i++) {
    if (game.field.scene.stage === stage) return i
    // Una tecla cada dos cuadros: unos siete pasos por segundo.
    if (i % 2 === 0) think(game)
    if (!norte.owns(game.field)) return -1
    game.update({ type: 'tick' })
    if (watch) watch(game, i)
  }
  return -1
}

module.exports = { press, walkTo, route, near, away, think, playUntil }
