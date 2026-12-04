'use strict'

/**
 * Chapter Zero: Hyperborea and the tower of Babel.
 *
 * Everything the game loop (lib/game.js) needs to know about the new level
 * lives here, behind a handful of functions it calls at its existing extension
 * points: events, saving, loading, fast travel, the hud caption, the footer and
 * defeat. The game keeps owning the player sheet, the atlas, the save slot and
 * the screen; this module only decides what happens inside the new continent.
 */

const { Hyperborea, normalState, legacyWaystones } = require('./hyperborea.js')
const { BabelFloor, BABEL, normalBabel } = require('./babel.js')
const { HYPERBOREA, ARRIVAL, TOWER_DOOR, WAYSTONES } = require('./continent.js')

const MODES = new Set(['hyperborea', 'babel'])

/** Is this field part of Chapter Zero. */
function owns(field) {
  return !!field && MODES.has(field.mode)
}

/** Fresh, empty progress for a new game. */
function emptyState() {
  return { hyperborea: normalState(null), babel: normalBabel(null), visited: false, kit: false }
}

function normal(state) {
  const source = state && typeof state === 'object' ? state : {}
  return {
    hyperborea: normalState(source.hyperborea),
    babel: normalBabel(source.babel),
    visited: !!source.visited,
    kit: !!source.kit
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
  // Through the boreal gate the arrival stone is the first thing in sight: it
  // is known from the start, so the way home by fast travel is always there.
  const atlas = game.player && game.player.atlas
  if (!at && atlas && atlas.discover(WAYSTONES[0].id)) {
    game.say(`descubriste una piedra de viaje: ${WAYSTONES[0].name}. pulsa m para viajar`)
  }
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
 * Fast travel to a Hyperborea waystone (Runa.fastTravel, after the shared
 * rules of lib/discovery.js allowed it). From inside the continent the same
 * field moves; from anywhere else the continent opens at the stone.
 * @param {object} game
 * @param {{id: string}} stone
 * @returns {object} the field
 */
function travel(game, stone) {
  if (!game.field || game.field.mode !== 'hyperborea') {
    capture(game)
    enterHyperborea(game)
  }
  game.field.arriveAt(stone.id)
  game.chapterZero.hyperborea = game.field.toJSON()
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
      game.say(
        e.direction === 'up' ? `subis al piso ${e.floor} de 7` : `bajas al piso ${e.floor} de 7`
      )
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
  // The way back from the ruins to the meadow survives a save made up here.
  const meadowReturn = game.meadowReturn ? { ...game.meadowReturn } : null
  return snap.mode === 'babel'
    ? { kind: 'babel', floor: snap.floor, x: snap.player.x, y: snap.player.y, meadowReturn }
    : { kind: 'hyperborea', x: snap.player.x, y: snap.player.y, meadowReturn }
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
 *
 * A save written before the waystones joined the shared travel system kept its
 * attuned stones in chapterZero.hyperborea.waystones: they are handed to the
 * atlas here, so nothing a player found is lost.
 */
function restore(game, saved) {
  const source = (saved && saved.chapterZero) || null
  game.chapterZero = normal(source)
  game.chapterZeroReturn = source && source.back ? { ...source.back } : null
  const atlas = game.player && game.player.atlas
  if (atlas) for (const id of legacyWaystones(source && source.hyperborea)) atlas.discover(id)
  const location = (saved && saved.location) || {}
  if (location.kind !== 'hyperborea' && location.kind !== 'babel') return false
  game.meadowReturn = location.meadowReturn || null
  if (location.kind === 'hyperborea') {
    enterHyperborea(game, { x: location.x, y: location.y })
    return true
  }
  game.field = new BabelFloor({
    ...common(game),
    floor: location.floor,
    state: game.chapterZero.babel,
    x: location.x,
    y: location.y
  })
  return true
}

/** What a traveller starting straight in Chapter Zero carries. */
const KIT = Object.freeze({
  items: ['sword', 'shield', 'leather', 'leather_cap', 'boots'],
  xp: 60,
  potions: 4,
  gold: 60
})

/**
 * Start a fresh character directly at the boreal gate of Hyperborea, with a
 * traveller's kit so a new hero can face the continent. Used by the "Chapter
 * Zero" entry of the browser menu; the rest of the world stays one portal away.
 */
function startChapterZero(game) {
  const player = game.player
  for (const id of KIT.items) {
    player.items.add(id)
    player.equip(id)
  }
  if (player.xp < KIT.xp) player.gainXp(KIT.xp - player.xp)
  player.potions = Math.max(player.potions, KIT.potions)
  player.gold = Math.max(player.gold, KIT.gold)
  player.hp = player.maxHp
  game.chapterZero = normal(game.chapterZero)
  game.chapterZero.kit = true
  game.chapterZeroReturn = null
  enterHyperborea(game)
  if (typeof game.explore === 'function') game.explore()
  game.say('capitulo cero: llegas a hiperborea con un equipo de viajero')
  game.say('la torre de babel se alza al noreste. sigue el camino')
  return game.field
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

/** The region id of a Chapter Zero field (tripo-estado.js regionOf), or null. */
function region(field) {
  if (!owns(field)) return null
  return field.mode === 'babel' ? 'babel-' + field.floor : 'hyperborea'
}

/** The map id other players see (lib/game.js awayMapId), or null. */
function mapId(field) {
  if (!owns(field)) return null
  return field.mode === 'babel' ? 'babel' + field.floor : 'hyperborea'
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
      (snap.guardian.down ? 'escalera abierta: ^ subir' : `guardian: ${snap.guardian.name}`) +
      ' | v bajar'
    )
  }
  if (snap.mode === 'hyperborea') {
    const km = (n) => (n / 1000).toFixed(2)
    return (
      `HIPERBOREA | ${snap.zone} | ${km(snap.metres.x)} x ${km(snap.metres.y)} km | ` +
      `torre de babel: ${snap.tower.distance} m ${snap.tower.bearing}`
    )
  }
  return null
}

/**
 * Whether the arrival portal takes the hero home to their capital instead of
 * back to the volcanic ruins (Runa.leaveChapterZero): a hero who started
 * straight in Chapter Zero has no way back through the ruins, and while the
 * Colossus stands the boreal gate behind the portal is sealed.
 * @param {object} game
 */
function portalLeadsHome(game) {
  if (!game || game.chapterZeroReturn) return false
  const ruins = game.worldBossState
  return !(ruins && (ruins.defeated || Number(ruins.hp) === 0))
}

/**
 * Footer hint, or null when not ours. In Hyperborea it names where the arrival
 * portal goes, so `game` (the Runa instance) is needed there; without it the
 * portal is described as the way back to the ruins.
 * @param {object} snap
 * @param {object} [game]
 */
function footer(snap, game) {
  if (snap.mode === 'babel') {
    return 'wasd mover | toca monstruo | ^ subir al vencer al guardian | v bajar'
  }
  if (snap.mode === 'hyperborea') {
    return game && portalLeadsHome(game)
      ? 'wasd mover | e hablar | m viajar | B entra a la torre | P vuelve a tu reino'
      : 'wasd mover | e hablar | m viajar | B entra a la torre | P vuelve a las ruinas'
  }
  return null
}

/** Why T cannot take the player home from here, or null. */
function returnBlocked(field) {
  if (!owns(field)) return null
  return field.mode === 'babel'
    ? 'en la torre se baja por las escaleras marcadas con v'
    : 'para volver, cruza la puerta boreal P o viaja con m a una piedra de viaje'
}

module.exports = {
  HYPERBOREA,
  ARRIVAL,
  WAYSTONES,
  MODES,
  owns,
  emptyState,
  capture,
  enterHyperborea,
  startChapterZero,
  KIT,
  openBabel,
  travel,
  handle,
  saveLocation,
  saveState,
  restore,
  respawn,
  region,
  mapId,
  area,
  caption,
  footer,
  portalLeadsHome,
  returnBlocked
}
