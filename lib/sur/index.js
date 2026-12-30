'use strict'

/**
 * El capitulo del sur: Sinulu, el hombre de piedra (relato yagan).
 *
 * Un capitulo aparte: no toca los reinos, las misiones ni al Coloso. Todo lo que
 * lib/game.js necesita esta aca, como en lib/chapter-zero/index.js.
 *
 * Existe en una partida abierta con `new Runa({ sur: true })`, como las de la
 * terminal y la pagina. Un paquete armado con RUNA_SUR=0 no lo lleva:
 * scripts/build-juego.js lo cambia por navegador/sin-sur.js.
 */

const { extend } = require('../locale.js')
const { CostaSur } = require('./zona.js')
const { clampStage } = require('./sinulu.js')
const { SOURCE, TALE, ADDED } = require('./relato.js')
const vista = require('./vista.js')

/** El paquete de verdad: el que lo reemplaza con RUNA_SUR=0 dice false. */
const AVAILABLE = true

/** De donde sale el bote: las dos capitales. */
const HARBORS = new Set(['city', 'nox'])

/** Experiencia por terminar, una sola vez. Sin oro: el relato no se cobra. */
const REWARD_XP = 60

function owns(field) {
  return !!field && field.mode === 'sur'
}

function enabled(game) {
  return !!(game && game.surEnabled)
}

function normal(state) {
  const source = state && typeof state === 'object' ? state : {}
  return { stage: clampStage(source.stage), rewarded: !!source.rewarded, seen: !!source.seen }
}

function emptyState() {
  return normal(null)
}

function capture(game) {
  const before = normal(game.sur)
  game.sur = owns(game.field) ? { ...before, ...game.field.toJSON() } : before
  return game.sur
}

function open(game, at) {
  const progress = capture(game)
  // Terminado, el bote vuelve al principio: el relato se puede jugar otra vez.
  if (!at && progress.stage === 'fin') progress.stage = 'espina'
  game.field = new CostaSur({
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

/** Entrar al capitulo desde donde este el heroe. La primera vez abre las fuentes. */
function start(game) {
  if (!enabled(game) || game.field) return false
  if (!HARBORS.has(game.walker.mapId)) {
    game.hint('el bote al sur sale desde tu ciudad')
    return false
  }
  open(game)
  game.say('un bote te deja en una costa del sur')
  if (!game.sur.seen) {
    game.sur.seen = true
    game.surPage = { offset: 0 }
  } else game.say('las mujeres del fogon te esperan al este')
  return true
}

/** El ingles del capitulo entra al traductor solo si la partida lo prende. */
let spoken = false
function prepare() {
  if (!spoken) extend(require('./en.json'))
  spoken = true
  return true
}

/** Al empezar o cargar una partida con el capitulo prendido, como se llega. */
function invite(game) {
  if (!enabled(game) || owns(game.field)) return false
  game.say('nuevo capitulo, la costa del sur: en tu ciudad, tecla b o el menu')
  return true
}

/** De vuelta adonde se tomo el bote: el capitulo queda como estaba. */
function leave(game) {
  capture(game)
  game.field = null
  game.meadowField = null
  game.meadowReturn = null
  game.seen = new Set()
  game.announce()
  game.say('subis al bote y volves a tu reino')
}

/** Los eventos del capitulo. Devuelve true si el evento era de aca. */
function handle(game, e) {
  if (!e || !String(e.type).startsWith('sur-')) return false
  switch (e.type) {
    case 'sur-exit':
      leave(game)
      return true
    case 'sur-page':
      game.surPage = { offset: 0 }
      return true
    case 'sur-hint':
    case 'sur-windup':
      game.hint(e.text)
      return true
    case 'sur-hit':
      game.player.hp = e.hp
      game.say(e.text)
      return true
    case 'sur-down':
      game.say(e.text)
      game.player.hp = game.player.maxHp
      game.field.recover(game.player.maxHp)
      return true
    case 'sur-win': {
      game.say(e.text)
      game.say('las piedras redondas de la orilla son los pedazos que volaron lejos')
      if (!game.field.rewarded) {
        game.field.rewarded = true
        const up = game.player.gainXp(REWARD_XP)
        game.field.player.hp = game.player.hp
        game.field.player.maxhp = game.player.maxHp
        game.say(`terminaste el relato: +${REWARD_XP} exp`)
        if (up.levels > 0) game.say('subiste a nivel ' + game.player.snapshot().level)
      }
      capture(game)
      return true
    }
    default:
      if (e.type === 'sur-stage') capture(game)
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
  return { kind: 'sur', x: game.field.player.x, y: game.field.player.y }
}

function saveState(game) {
  return capture(game)
}

/**
 * Retoma el capitulo de un guardado. Con el capitulo apagado no abre nada: el
 * heroe aparece en su capital y el progreso queda guardado igual.
 */
function restore(game, saved) {
  game.sur = normal(saved && saved.sur)
  game.surPage = null
  const location = (saved && saved.location) || {}
  if (location.kind !== 'sur' || !enabled(game)) return false
  open(game, { x: location.x, y: location.y })
  return true
}

function area(snap) {
  return snap.mode === 'sur' ? 'el sur' : null
}

const GOALS = Object.freeze({
  espina: 'atraelo hasta las espinas x',
  alesna: 'horqueta y alesna, mientras duerme',
  picaflor: 'llama al picaflor (e)',
  ojos: 'esquiva el pisoton',
  fuego: 'lleva fuego del fogon a la choza',
  pedazos: 'los pedazos O al fuego',
  corazon: 'aguanta los latidos',
  fin: 'fin del relato | B volver'
})

function caption(snap) {
  if (snap.mode !== 'sur') return null
  const { stage, step, steps, left, eyes } = snap.sinulu
  if (stage === 'fin') return `EL SUR | ${GOALS.fin}`
  const extra =
    stage === 'pedazos' ? ` | quedan ${left}` : stage === 'ojos' ? ` | ojos ${eyes}/2` : ''
  return `SINULU ${step}/${steps} | ${GOALS[stage]}${extra}`
}

function footer(snap) {
  if (snap.mode !== 'sur') return null
  const { carrying } = snap.sinulu
  const load = carrying ? `llevas: ${carrying} | ` : ''
  return load + 'wasd mover | e usar / hablar | f golpear | B bote'
}

function returnBlocked(field) {
  return owns(field) ? 'para volver, subi al bote B en la orilla del oeste' : null
}

/** La pantalla de fuentes: que cuenta el relato, quien lo escribio y que puso el juego. */
function page() {
  return {
    title: 'de donde viene este relato',
    lines: [
      { text: `pueblo ${SOURCE.people}, ${SOURCE.place}: ${SOURCE.tale}`, strong: true },
      { text: `fuente: ${SOURCE.record}` },
      { text: 'los yaganes viven hoy en Argentina y en Chile: no son un pueblo del pasado' },
      { text: '' },
      { text: 'lo que agrega el juego', strong: true },
      ...ADDED.map((text) => ({ text: '- ' + text })),
      { text: '' },
      { text: 'lo que cuenta la fuente (te adelanta el final)', strong: true },
      ...TALE.map((text) => ({ text: '- ' + text }))
    ]
  }
}

/** El lugar y el momento para la pagina en 3D (scripts/sur/costa-3d.js). */
function scene() {
  return vista.scene()
}

function view(game) {
  return game && owns(game.field) ? vista.view(game.field) : null
}

module.exports = {
  AVAILABLE,
  REWARD_XP,
  GOALS,
  owns,
  enabled,
  emptyState,
  capture,
  prepare,
  start,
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
  scene,
  view
}
