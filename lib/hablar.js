'use strict'

/**
 * Que dice una persona ahora: las reglas de lib/dialogos.js. Funciones sin estado; lo
 * que se recuerda (a quien ya conocio el heroe, que linea toca) lo guarda lib/game.js.
 */

const { DIALOGOS } = require('./dialogos.js')
const { QUESTS, storyStatus } = require('./quests.js')

/** Vida bajo la que alguien le dice al heroe que esta mal herido. */
const HURT = 0.35

/** Cuantas respuestas se muestran a la vez: entran en la terminal mas chica. */
const CHOICES = 4

const HUNT = QUESTS.mosquito_hunt

/** El capitulo de la historia: `{ chapter, status }`, o `{ not }` para cualquier otro. */
function storyIs(story, want) {
  if (want.not) return story.status !== want.not
  return (
    (!want.chapter || story.chapter === want.chapter) &&
    (!want.status || story.status === want.status)
  )
}

/** Cada condicion que puede llevar un `when`: (estado, lo que pide) => si se cumple. */
const CONDITIONS = {
  // Todavia no se presento.
  first: (s, want) => s.first === want,
  // El reino del heroe.
  realm: (s, want) => s.realm === want,
  story: (s, want) => storyIs(s.story, want),
  // La caza de Cedric, y los mosquitos que lleva contados.
  hunt: (s, want) => (want.not ? s.hunt !== want.not : s.hunt === want),
  huntUnder: (s, want) => s.hunted < want,
  // El heroe: mal herido, o con algo de vida de menos.
  hurt: (s, want) => s.hurt === want,
  wounded: (s, want) => s.wounded === want,
  ally: (s, want) => s.ally === want,
  allyHurt: (s, want) => s.allyHurt === want,
  // Lo que lleva puesto.
  unarmed: (s, want) => !s.weapon === want,
  weapon: (s, want) => s.weapon === want,
  forged: (s, want) => s.forged === want,
  plusFrom: (s, want) => s.plus >= want,
  plusUnder: (s, want) => s.plus < want,
  noArmor: (s, want) => s.noArmor === want,
  noShield: (s, want) => s.noShield === want,
  fullSet: (s, want) => s.fullSet === want,
  // Lo que lleva encima.
  levelUnder: (s, want) => s.level < want,
  goldUnder: (s, want) => s.gold < want,
  potionsUnder: (s, want) => s.potions < want,
  potionsFrom: (s, want) => s.potions >= want,
  bonesUnder: (s, want) => s.bones < want,
  shard: (s, want) => s.shard === want,
  // Lo que paso en esta partida.
  colossus: (s, want) => s.colossus === want,
  summit: (s, want) => s.summit === want,
  doorkeeper: (s, want) => s.doorkeeper === want
}

/** Como esta una mision: available, active, ready (falta cobrarla) o done. */
function questStatus(quest, state) {
  const { status = 'available', progress = 0 } = (state && state[quest.id]) || {}
  if (status === 'completed') return 'done'
  if (status !== 'active') return 'available'
  return progress >= quest.count ? 'ready' : 'active'
}

/**
 * Lo que las condiciones miran de una partida.
 *
 * @param {object} seen
 * @param {object} seen.sheet - Player.snapshot()
 * @param {object|null} seen.ally - el companero, con hp y maxhp
 * @param {string} seen.realm
 * @param {object} seen.quests
 * @param {boolean} seen.colossus - si el Coloso ya cayo
 * @param {object} [seen.tower] - lo hecho en la torre de babel
 * @param {boolean} seen.first - si esta persona todavia no se presento
 */
function talkState({ sheet, ally, realm, quests, colossus, tower, first }) {
  const { equipped, mats } = sheet
  const weapon = equipped.left_hand
  const work = (weapon && sheet.forge[weapon]) || {}
  const floor = (tower && tower.defeated && tower.defeated[6]) || []
  return {
    first,
    realm,
    story: storyStatus(quests),
    hunt: questStatus(HUNT, quests),
    hunted: (quests[HUNT.id] && quests[HUNT.id].progress) || 0,
    hurt: sheet.hp < sheet.maxhp * HURT,
    wounded: sheet.hp < sheet.maxhp,
    ally: !!ally,
    allyHurt: !!ally && ally.hp < ally.maxhp,
    weapon,
    forged: !!(work.plus || work.temper),
    plus: work.plus || 0,
    noArmor: !equipped.chest,
    noShield: !equipped.right_hand,
    fullSet: !!(equipped.chest && equipped.head && equipped.boots && equipped.right_hand),
    level: sheet.level,
    gold: sheet.gold,
    potions: sheet.potions,
    bones: mats.bone || 0,
    shard: !!mats.shard,
    colossus,
    summit: !!(tower && tower.complete),
    doorkeeper: floor.includes('b6-guardian') ? 'down' : 'up'
  }
}

function holds(when, state) {
  return Object.entries(when || {}).every(([key, want]) => CONDITIONS[key](state, want))
}

/** Las lineas que se turnan y hoy se cumplen: primero las que piden algo. */
function asides(id, state) {
  const { greet = [] } = DIALOGOS[id] || {}
  const list = greet.filter((one) => one.turn && holds(one.when, state))
  return [...list.filter((one) => one.when), ...list.filter((one) => !one.when)]
}

/**
 * El saludo que toca. Sin azar: `turn` es cuantas de las que se turnan ya dijo.
 * @returns {object|null} null si no tiene nada propio que decir
 */
function greeting(id, state, turn = 0) {
  const { greet = [] } = DIALOGOS[id] || {}
  const fixed = greet.find((one) => !one.turn && holds(one.when, state))
  if (fixed) return fixed
  const list = asides(id, state)
  return list.length ? list[turn % list.length] : null
}

/** Lo que `id` tiene escrito para una mision suya, o null. */
function questWords(id, quest) {
  const { quests = {} } = DIALOGOS[id] || {}
  return quests[quest] || null
}

/** Lo que dice quien paga una mision, o null. */
function payment(id, quest, state) {
  const words = questWords(id, quest)
  return (words && words.paid.find((one) => holds(one.when, state))) || null
}

/** Si con esta persona se conversa; los demas dicen una linea por vez. */
function talks(id) {
  return !!(DIALOGOS[id] && DIALOGOS[id].bye)
}

/**
 * Lo que el heroe puede decir ahora, en el orden en que se muestra: aceptar (o volver
 * al mostrador), las preguntas que falten y la despedida (o el no). Nunca mas de
 * CHOICES.
 *
 * @param {string} id
 * @param {object} state - talkState()
 * @param {object} [at]
 * @param {string|null} [at.quest] - la mision en juego de esta persona
 * @param {string} [at.status] - questStatus() de esa mision
 * @param {boolean} [at.shop] - si la charla empezo en su mostrador
 * @param {Set<string>} [at.asked] - las `key` ya preguntadas en esta charla
 * @returns {{ kind: string, key: string, en: string, es: string }[]} `kind` es accept,
 *   decline, ask, shop o bye
 */
function choices(id, state, { quest = null, status = '', shop = false, asked = new Set() } = {}) {
  const who = DIALOGOS[id]
  const words = questWords(id, quest)
  const offered = !!words && status === 'available'
  const scope = offered ? 'offer' : words && status === 'active' ? 'active' : 'topics'
  const list = (scope === 'topics' ? who.topics : words[scope]) || []
  const first = offered ? ['accept', words.accept] : shop && who.shop ? ['shop', who.shop] : null
  const last = offered ? ['decline', words.decline] : ['bye', who.bye]
  const asks = list
    .map((one) => ['ask', one, `${scope}.${one.id}`])
    .filter(([, one, key]) => holds(one.when, state) && !asked.has(key))
    .slice(0, CHOICES - (first ? 2 : 1))
  return [...(first ? [first] : []), ...asks, last].map(([kind, one, key = kind]) => ({
    ...one,
    kind,
    key
  }))
}

/** Lo que contesta a una pregunta, o a un si o un no. */
function answer(choice, state) {
  if (choice.answer) return choice.answer
  return (choice.answers || []).find((one) => holds(one.when, state)) || null
}

/** A quienes ya conocio, de un guardado: solo gente que existe. */
function metFrom(list) {
  const known = Array.isArray(list) ? list : []
  return new Set(known.filter((id) => typeof id === 'string' && Object.hasOwn(DIALOGOS, id)))
}

module.exports = {
  CHOICES,
  CONDITIONS,
  HURT,
  answer,
  asides,
  choices,
  greeting,
  holds,
  metFrom,
  payment,
  questStatus,
  questWords,
  talkState,
  talks
}
