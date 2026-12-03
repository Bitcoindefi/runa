'use strict'

/**
 * Chapter Zero: Hyperborea and the tower of Babel.
 *
 * Everything the game loop (lib/game.js) needs to know about the new level
 * lives here, behind a handful of functions it calls at its existing extension
 * points: events, saving, loading, the hud caption, the footer and defeat. The
 * game keeps owning the player sheet, the save slot and the screen; this
 * module only decides what happens inside the new continent.
 */

const { Hyperborea, normalState } = require('./hyperborea.js')
const { BabelFloor, BABEL, normalBabel } = require('./babel.js')
const { HYPERBOREA, ARRIVAL, TOWER_DOOR, WAYSTONES } = require('./continent.js')

const MODES = new Set(['hyperborea', 'babel'])

/** Is this field part of Chapter Zero. */
function owns(field) {
  return !!field && MODES.has(field.mode)
}

/** Fresh, empty progress for a new game. */
function emptyState() {
  return { hyperborea: normalState(null), babel: normalBabel(null), visited: false }
}

function normal(state) {
  const source = state && typeof state === 'object' ? state : {}
  return {
    hyperborea: normalState(source.hyperborea),
    babel: normalBabel(source.babel),
    visited: !!source.visited
  }
}

/** Keep the game's copy of the progress in step with the live field. */
function capture(game) {
  game.chapterZero = normal(game.chapterZero)
  if (!game.field) return game.chapterZero
  if (game.field.mode === 'hyperborea') game.chapterZero.hyperborea = game.field.toJSON()
  if (game.field.mode === 'babel') game.chapterZero.babel = game.field.toJSON()
  return game.chapterZero
}

function common(game) {
  return { player: game.player, script: game.scriptSource, seed: game.fieldSeed() }
}

/**
 * Open the continent.
 * @param {object} game - the Runa instance
 * @param {object} [at] - where to stand; defaults to the arrival portal
 */
function enterHyperborea(game, at) {
  const progress = capture(game)
  progress.visited = true
  game.field = new Hyperborea({
    ...common(game),
    state: progress.hyperborea,
    x: at && at.x,
    y: at && at.y
  })
  game.seen = new Set()
  return game.field
}

function openBabel(game, floor, direction) {
  const progress = capture(game)
  game.field = new BabelFloor({
    ...common(game),
    floor,
    state: progress.babel,
    arrive: direction === 'down' ? 'up' : 'down'
  })
  game.chapterZero.babel = game.field.toJSON()
  game.seen = new Set()
  return game.field
}

/**
 * Handle a Chapter Zero event. Returns true when the event was ours.
 * @param {object} game
 * @param {object} e
 */
function handle(game, e) {
  switch (e.type) {
    case 'hyperborea-enter':
      // From the volcanic ruins: remember the way back to the boreal gate.
      if (game.field && game.field.mode === 'boss') {
        game.worldBossState = game.field.toJSON ? game.field.toJSON() : game.worldBossState
        game.chapterZeroReturn = e.back ? { ...e.back } : null
      }
      enterHyperborea(game)
      game.say('la puerta boreal te lleva a hiperborea. la torre de babel se alza al noreste')
      return true
    case 'hyperborea-exit':
      capture(game)
      game.leaveChapterZero()
      return true
    case 'babel-enter':
      openBabel(game, 1, 'up')
      game.say('entras a la torre de babel')
      return true
    case 'babel-floor':
      openBabel(game, e.floor, e.direction)
      game.say(e.direction === 'up' ? `subis al piso ${e.floor}` : `bajas al piso ${e.floor}`)
      return true
    case 'babel-exit':
      capture(game)
      enterHyperborea(game, { x: TOWER_DOOR.x, y: TOWER_DOOR.y + 2 })
      game.say('salis de la torre al camino de hiperborea')
      return true
    case 'babel-complete':
      capture(game)
      game.say(e.text)
      game.say(
        'fin del capitulo cero. lo que hay mas alla de la cima queda para el proximo capitulo'
      )
      return true
    case 'hyperborea-travel':
    case 'hyperborea-waystone':
    case 'hyperborea-blocked':
    case 'babel-wall':
    case 'babel-sealed':
      if (e.text) game.say(e.text)
      return true
    default:
      return false
  }
}

/** The save location for a Chapter Zero field, or null when not ours. */
function saveLocation(game) {
  if (!owns(game.field)) return null
  const snap = game.field.snapshot()
  return snap.mode === 'babel'
    ? { kind: 'babel', floor: snap.floor, x: snap.player.x, y: snap.player.y }
    : { kind: 'hyperborea', x: snap.player.x, y: snap.player.y }
}

/** Persisted progress, for the top level of the save. */
function saveState(game) {
  const progress = capture(game)
  return {
    ...progress,
    back: game.chapterZeroReturn ? { ...game.chapterZeroReturn } : null
  }
}

/**
 * Rebuild the game's Chapter Zero state from a save. Returns true when the
 * saved location was inside Chapter Zero and a field was opened for it.
 */
function restore(game, saved) {
  const source = (saved && saved.chapterZero) || null
  game.chapterZero = normal(source)
  game.chapterZeroReturn = source && source.back ? { ...source.back } : null
  const location = (saved && saved.location) || {}
  if (location.kind === 'hyperborea') {
    enterHyperborea(game, { x: location.x, y: location.y })
    return true
  }
  if (location.kind === 'babel') {
    game.field = new BabelFloor({
      ...common(game),
      floor: location.floor,
      state: game.chapterZero.babel,
      x: location.x,
      y: location.y
    })
    return true
  }
  return false
}

/** Defeat inside Chapter Zero: wake at the last waystone or the foot of the floor. */
function respawn(game) {
  if (!owns(game.field) || typeof game.field.respawn !== 'function') return false
  game.field.respawn()
  game.player.hp = game.player.maxHp
  game.field.player.hp = game.player.maxHp
  game.field.player.maxhp = game.player.maxHp
  game.say(
    game.field.mode === 'babel'
      ? 'caes y despertas al pie del piso, con la vida recuperada'
      : 'caes y despertas junto a la ultima piedra de paso, con la vida recuperada'
  )
  return true
}

/** Short area label for the coordinates line. */
function area(snap) {
  if (snap.mode === 'babel') return `babel P${snap.floor}`
  if (snap.mode === 'hyperborea') return 'hiperborea'
  return null
}

/** One-line status for the hud, or null when not ours. */
function caption(snap) {
  if (snap.mode === 'babel') {
    if (snap.completed && snap.floor === BABEL.floors) {
      return 'CIMA DE BABEL | todas las lenguas son una | v bajar'
    }
    return (
      `TORRE DE BABEL ${snap.floor}/${BABEL.floors} | ${snap.tongue} | ` +
      (snap.guardian.down ? '^ subir' : `guardian: ${snap.guardian.name}`) +
      ' | v bajar'
    )
  }
  if (snap.mode === 'hyperborea') {
    const km = (n) => (n / 1000).toFixed(2)
    return (
      `HIPERBOREA | ${snap.zone} | ${km(snap.metres.x)} x ${km(snap.metres.y)} km | ` +
      `torre ${snap.tower.distance} m ${snap.tower.bearing}`
    )
  }
  return null
}

/** Footer hint, or null when not ours. */
function footer(snap) {
  if (snap.mode === 'babel') {
    return 'wasd mover | toca monstruo | ^ subir al vencer al guardian | v bajar'
  }
  if (snap.mode === 'hyperborea') {
    return 'wasd mover | e hablar o viajar desde una piedra W | B entra a la torre | P vuelve a las ruinas'
  }
  return null
}

/** Why T cannot take the player home from here, or null. */
function returnBlocked(field) {
  if (!owns(field)) return null
  return field.mode === 'babel'
    ? 'en la torre se baja por las escaleras marcadas con v'
    : 'para volver, cruza la puerta boreal P o viaja a la piedra del arribo'
}

module.exports = {
  HYPERBOREA,
  ARRIVAL,
  WAYSTONES,
  MODES,
  owns,
  emptyState,
  enterHyperborea,
  openBabel,
  handle,
  saveLocation,
  saveState,
  restore,
  respawn,
  area,
  caption,
  footer,
  returnBlocked
}
