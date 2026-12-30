'use strict'

/**
 * El capitulo del norte: el monte (el Carancho, relato pilaga) y el valle (la vuelta
 * a casa de los pueblos calchaquies). Un capitulo aparte, como el del sur: no toca
 * los reinos, las misiones ni al Coloso. Todo lo que lib/game.js necesita esta aca.
 *
 * Existe en una partida abierta con `new Runa({ norte: true })`, como las de la
 * terminal y la pagina. Un paquete armado con RUNA_NORTE=0 no lo lleva:
 * scripts/build-juego.js lo cambia por navegador/sin-norte.js.
 */

const { extend } = require('../locale.js')
const { Norte, SCENES } = require('./zona.js')
const { STAGES: MONTE } = require('./monte.js')
const { STAGES: VALLE } = require('./valle.js')
const { STORIES } = require('./relato.js')
const vista = require('./vista.js')

/** El paquete de verdad: el que lo reemplaza con RUNA_NORTE=0 dice false. */
const AVAILABLE = true

const PLACES = Object.freeze(['monte', 'valle'])
const STAGES = Object.freeze({ monte: MONTE, valle: VALLE })

/** De donde sale el camino: las dos capitales. */
const GATES = new Set(['city', 'nox'])

/** Experiencia por terminar cada lugar, una sola vez. Sin oro: esto no se cobra. */
const REWARD_XP = 60

function owns(field) {
  return !!field && field.mode === 'norte'
}

function enabled(game) {
  return !!(game && game.norteEnabled)
}

function normalPlace(place, state) {
  const source = state && typeof state === 'object' ? state : {}
  const stage = STAGES[place].includes(source.stage) ? source.stage : STAGES[place][0]
  return { stage, rewarded: !!source.rewarded, seen: !!source.seen }
}

function normal(state) {
  const source = state && typeof state === 'object' ? state : {}
  return Object.fromEntries(PLACES.map((place) => [place, normalPlace(place, source[place])]))
}

function emptyState() {
  return normal(null)
}

function capture(game) {
  game.norte = normal(game.norte)
  if (owns(game.field)) Object.assign(game.norte[game.field.place], game.field.toJSON())
  return game.norte
}

function open(game, place, at) {
  const progress = capture(game)[place]
  // Terminado, el camino vuelve al principio: se puede jugar otra vez.
  if (!at && progress.stage === 'fin') progress.stage = STAGES[place][0]
  game.field = new Norte({
    place,
    player: game.player,
    script: game.scriptSource,
    seed: game.fieldSeed(),
    state: progress,
    x: at && at.x,
    y: at && at.y
  })
  game.seen = new Set()
  return game.field
}

/** La encrucijada: elegir a cual de los dos lugares ir. */
function start(game) {
  if (!enabled(game) || game.field) return false
  if (!GATES.has(game.walker.mapId)) {
    game.hint('el camino al norte sale desde tu ciudad')
    return false
  }
  game.nortePage = { choose: true, cursor: 0, offset: 0 }
  return true
}

function go(game, place) {
  open(game, place)
  game.nortePage = null
  game.say(place === 'monte' ? 'el camino te deja en el monte' : 'llegas de noche a un pueblo')
  const progress = game.norte[place]
  if (!progress.seen) {
    progress.seen = true
    game.nortePage = { place, offset: 0 }
  }
  return true
}

/** El ingles del capitulo entra al traductor solo si la partida lo prende. */
let spoken = false
function prepare() {
  if (!spoken) extend(require('./en.json'))
  spoken = true
  return true
}

function invite(game) {
  if (!enabled(game) || owns(game.field)) return false
  game.say('nuevo capitulo, el camino al norte: en tu ciudad, tecla n o el menu')
  return true
}

function leave(game) {
  capture(game)
  game.field = null
  game.meadowField = null
  game.meadowReturn = null
  game.seen = new Set()
  game.announce()
  game.say('volves a tu reino por el camino del norte')
}

/** Los eventos del capitulo. Devuelve true si el evento era de aca. */
function handle(game, e) {
  if (!e || !String(e.type).startsWith('norte-')) return false
  switch (e.type) {
    case 'norte-exit':
      leave(game)
      return true
    case 'norte-page':
      game.nortePage = { place: game.field.place, offset: 0 }
      return true
    case 'norte-hint':
    case 'norte-windup':
      game.hint(e.text)
      return true
    case 'norte-hit':
      game.player.hp = e.hp
      game.say(e.text)
      return true
    case 'norte-down':
      game.say(e.text)
      game.player.hp = game.player.maxHp
      game.field.recover(game.player.maxHp)
      return true
    case 'norte-win':
      game.say(e.text)
      game.say(
        game.field.place === 'monte'
          ? 'el Carancho sube y sube, hasta que no se lo ve mas'
          : 'unos se quedan y otros van y vienen por el cerro: los dos lados son su casa'
      )
      if (!game.field.rewarded) {
        game.field.rewarded = true
        const up = game.player.gainXp(REWARD_XP)
        game.field.player.hp = game.player.hp
        game.field.player.maxhp = game.player.maxHp
        game.say(`terminaste el camino: +${REWARD_XP} exp`)
        if (up.levels > 0) game.say('subiste a nivel ' + game.player.snapshot().level)
      }
      capture(game)
      return true
    default:
      if (e.type === 'norte-stage') capture(game)
      if (e.text) game.say(e.text)
      return true
  }
}

function strike(game) {
  const weapon = game.player.item(game.player.equipped.left_hand)
  game.drain(game.field.strike(weapon ? weapon.reach : 1))
  return true
}

function saveLocation(game) {
  if (!owns(game.field)) return null
  const { place, player } = game.field
  return { kind: 'norte', place, x: player.x, y: player.y }
}

function saveState(game) {
  return capture(game)
}

/** Con el capitulo apagado no abre nada: el progreso queda guardado igual. */
function restore(game, saved) {
  game.norte = normal(saved && saved.norte)
  game.nortePage = null
  const location = (saved && saved.location) || {}
  if (location.kind !== 'norte' || !enabled(game) || !PLACES.includes(location.place)) return false
  open(game, location.place, { x: location.x, y: location.y })
  return true
}

function area(snap) {
  return snap.mode === 'norte' ? 'el norte' : null
}

function caption(snap) {
  if (snap.mode !== 'norte') return null
  const { place, stage, step, steps, count } = snap.norte
  const words = vista.TASKS[place]
  if (stage === 'fin') return words.fin
  const extra = count ? ` | ${count.done}/${count.of}` : ''
  return `${step}/${steps} | ${words[stage]}${extra}`
}

function footer(snap) {
  if (snap.mode !== 'norte') return null
  const { carrying } = snap.norte
  const load = carrying ? `llevas: ${carrying} | ` : ''
  return load + 'wasd mover | e usar / hablar | f golpear | < volver'
}

function returnBlocked(field) {
  return owns(field) ? 'para volver, segui el camino hasta la salida <' : null
}

// --- Las pantallas de texto: elegir el lugar y de donde viene cada uno -------------

function page(state) {
  if (state && state.choose) {
    return {
      title: 'el camino al norte',
      footer: 'arriba/abajo elegir | e ir | esc volver',
      lines: [
        { text: 'dos lugares, dos pueblos distintos. por cual vas?', strong: true },
        { text: '' },
        ...PLACES.flatMap((place, i) => [
          { text: (i === state.cursor ? '> ' : '  ') + STORIES[place].title, strong: true },
          { text: STORIES[place].head },
          { text: '' }
        ])
      ]
    }
  }
  const story = STORIES[state.place]
  const list = (items) => items.map((text) => ({ text: '- ' + text }))
  return {
    title: 'de donde viene esto',
    footer: 'arriba/abajo leer | e / esc volver',
    lines: [
      { text: story.head, strong: true },
      ...story.sources.map((text) => ({ text })),
      { text: story.today },
      { text: '' },
      { text: 'lo que agrega el juego', strong: true },
      ...list(story.added),
      { text: '' },
      { text: story.tellsTitle, strong: true },
      ...list(story.tells)
    ]
  }
}

/**
 * Una tecla en esas pantallas: `move` es -1, 0 o 1; `last`, hasta donde baja el
 * texto. Al elegir un lugar abre sus fuentes la primera vez.
 */
function pageKey(game, { move = 0, ok = false, close = false }, last = 0) {
  const state = game.nortePage
  if (!state) return false
  if (state.choose) {
    if (close) game.nortePage = null
    else if (ok) return go(game, PLACES[state.cursor])
    else state.cursor = (state.cursor + move + PLACES.length) % PLACES.length
    return false
  }
  if (close || ok) game.nortePage = null
  else state.offset = Math.min(last, Math.max(0, state.offset + move))
  return false
}

function scene() {
  return vista.scene()
}

function view(game) {
  return game && owns(game.field) ? vista.view(game.field) : null
}

module.exports = {
  AVAILABLE,
  PLACES,
  REWARD_XP,
  SCENES,
  STAGES,
  owns,
  enabled,
  emptyState,
  capture,
  prepare,
  start,
  go,
  invite,
  leave,
  handle,
  strike,
  saveLocation,
  saveState,
  restore,
  area,
  caption,
  footer,
  returnBlocked,
  page,
  pageKey,
  scene,
  view
}
