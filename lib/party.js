'use strict'

/**
 * El grupo: el aventurero contratado que sigue al heroe y pelea a su lado
 * (docs/grupo.md). Reglas y numeros, sin nada del juego en marcha.
 *
 * - Va uno por vez. Se le paga por adelantado y el contrato dura CONTRACT peleas
 *   terminadas (ganadas o perdidas); una retirada no cuenta.
 * - En el guardado van solo su id, su nivel, su vida y las peleas que le quedan.
 *   El precio, el dano y la vida maxima salen de aca: se pueden ajustar sin
 *   migrar nada.
 * - Pelea con su propia arma (lib/aventureros.js), a la fuerza de ALLY.share: el
 *   heroe sigue siendo el que pega. Cobra por adelantado, asi que el oro, la
 *   experiencia y los materiales son todos del heroe.
 * - Con 0 de vida queda fuera de combate: sigue al heroe, pero no pelea hasta que
 *   se cure con el en la iglesia o en la taberna.
 */

const CONTENT = require('./content.js')
const { ADVENTURERS } = require('./aventureros.js')

/** Cuantos aventureros van con el heroe a la vez. */
const PARTY_MAX = 1
/** Las peleas terminadas que dura un contrato. */
const CONTRACT = 10
/** Lo que cobra uno de nivel 1 y lo que suma cada nivel (oro). */
const PRICE = Object.freeze({ base: 20, perLevel: 12 })
/** El nivel mas alto con el que puede ir uno. */
const LEVEL_CAP = 30

const ALLY = Object.freeze({
  /** La parte del dano de su arma que pone al lado del heroe. */
  share: 0.5,
  /** La parte de la vida de un heroe de su nivel. */
  life: 0.7,
  /** Con este alcance o mas pelea de lejos, detras del heroe. */
  ranged: 10,
  /** Las celdas que se queda atras el que pelea de lejos. */
  back: 6
})

const byId = new Map(ADVENTURERS.map((who) => [who.id, who]))

/** El aventurero con ese id, o null. */
function adventurer(id) {
  return byId.get(String(id)) || null
}

const whole = (value, low, high) => {
  const n = Math.floor(Number(value))
  return Math.max(low, Math.min(high, Number.isFinite(n) ? n : low))
}

/** Su vida maxima en un nivel. */
function allyLife(level) {
  return Math.round((20 + 6 * (whole(level, 1, LEVEL_CAP) - 1)) * ALLY.life)
}

/** Lo que lleva puesto, como objetos (los suyos o los de las tiendas). */
function gearOf(who) {
  return who.gear
    .map((piece) => (typeof piece === 'string' ? CONTENT.items[piece] : piece))
    .filter(Boolean)
}

/** Su arma. */
function weaponOf(who) {
  return gearOf(who).find((item) => item.kind === 'weapon') || null
}

/** Lo que saca de vida con cada golpe, antes de contar nada del monstruo. */
function allyDamage(who) {
  const atk = 1 + gearOf(who).reduce((sum, item) => sum + (item.atk || 0), 0)
  return Math.max(1, Math.round(atk * ALLY.share))
}

/** Si pelea de lejos. */
function isRanged(who) {
  const weapon = weaponOf(who)
  return !!weapon && weapon.reach >= ALLY.ranged
}

/**
 * Lo que ofrece un aventurero a un heroe de ese nivel: va con el nivel del heroe si
 * es mas alto que el suyo, y cobra por ese nivel.
 * @param {string} id
 * @param {number} heroLevel
 * @returns {object|null}
 */
function terms(id, heroLevel) {
  const who = adventurer(id)
  if (!who) return null
  const level = whole(Math.max(who.level, Number(heroLevel) || 1), 1, LEVEL_CAP)
  const weapon = weaponOf(who)
  return {
    id: who.id,
    name: who.name,
    role: who.role,
    level,
    price: PRICE.base + PRICE.perLevel * level,
    fights: CONTRACT,
    maxhp: allyLife(level),
    damage: allyDamage(who),
    seconds: weapon ? weapon.cooldown / 30 : 1,
    defense: gearOf(who).reduce((sum, item) => sum + (item.defense || 0), 0),
    weapon: weapon ? weapon.name : '',
    ranged: isRanged(who)
  }
}

/**
 * El grupo de un guardado, acomodado: sin ids desconocidos ni repetidos, sin
 * contratos vencidos, y con cada numero en su lugar.
 * @param {unknown} raw
 * @returns {Array<{ id: string, level: number, hp: number, left: number }>}
 */
function cleanParty(raw) {
  const party = []
  for (const one of Array.isArray(raw) ? raw : []) {
    if (party.length >= PARTY_MAX) break
    const who = one && typeof one === 'object' ? adventurer(one.id) : null
    if (!who || party.some((other) => other.id === who.id)) continue
    const left = whole(one.left, 0, CONTRACT)
    if (!left) continue
    const level = whole(one.level, who.level, LEVEL_CAP)
    const full = allyLife(level)
    party.push({
      id: who.id,
      level,
      hp: one.hp === undefined ? full : whole(one.hp, 0, full),
      left
    })
  }
  return party
}

/** Un contrato nuevo, con la vida llena. */
function contract(id, heroLevel) {
  const deal = terms(id, heroLevel)
  return deal && { id: deal.id, level: deal.level, hp: deal.maxhp, left: CONTRACT }
}

/**
 * Un contratado como lo muestran las pantallas.
 * @param {{ id: string, level: number, hp: number, left: number }} one
 * @returns {object}
 */
function describe(one) {
  const who = adventurer(one.id)
  const weapon = weaponOf(who)
  return {
    id: one.id,
    name: who.name,
    role: who.role,
    craft: who.craft,
    elf: !!who.elf,
    level: one.level,
    hp: one.hp,
    maxhp: allyLife(one.level),
    left: one.left,
    total: CONTRACT,
    damage: allyDamage(who),
    weapon: weapon ? weapon.name : '',
    ranged: isRanged(who),
    // Sin vida no pelea hasta curarse.
    out: one.hp <= 0
  }
}

/**
 * Un contratado como lo espera World.join, o null si no puede pelear.
 * @param {{ id: string, level: number, hp: number, left: number }} one
 * @returns {object|null}
 */
function fighter(one) {
  const who = one && adventurer(one.id)
  if (!who || one.hp <= 0) return null
  return {
    id: who.id,
    name: who.name,
    hp: one.hp,
    maxhp: allyLife(one.level),
    held: gearOf(who),
    share: ALLY.share,
    back: isRanged(who) ? ALLY.back : 0
  }
}

module.exports = {
  ALLY,
  CONTRACT,
  PARTY_MAX,
  PRICE,
  adventurer,
  allyDamage,
  allyLife,
  cleanParty,
  contract,
  describe,
  fighter,
  isRanged,
  terms,
  weaponOf
}
