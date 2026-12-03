'use strict'

/**
 * Las habilidades del heroe (docs/habilidades.md): tres activas en las teclas
 * fijas 1, 2 y 3, y tres pasivas. Cada una tiene tres rangos.
 *
 * Todo es datos y funciones puras, como lib/combat-rules.js: los rangos se
 * guardan en la ficha (lib/shop.js Player.skills), los puntos nunca. Los puntos
 * salen del nivel (uno por nivel despues del primero) menos lo gastado.
 *
 *  - 1, la tecnica del arma: depende de la familia del arma en la mano. Queda
 *    armada y se gasta en el proximo golpe del heroe. Nunca suma dano contra
 *    un rival con la vida llena, asi nada cae de un golpe.
 *  - 2, golpe de escudo: con el escudo puesto, el proximo golpe le suma ticks
 *    de recarga al rival.
 *  - 3, segundo aliento: cura en el acto, una vez por pelea. Usa el turno como
 *    la pocion (L2). Nunca en duelo.
 *  - Piel dura suma vida maxima, mano rapida acorta la recarga del arma y buen
 *    trago hace que la pocion cure mas.
 */

/** El rango maximo de cada habilidad. */
const MAX_RANK = 3

/** El nivel que abre cada rango: el 1 desde el principio, el 2 en el 5, el 3 en el 10. */
const RANK_GATE = Object.freeze([1, 5, 10])

/** La familia de cada arma: decide que hace la tecla 1. */
const FAMILY = Object.freeze({
  dagger: 'hoja',
  sword: 'hoja',
  spear: 'peso',
  warhammer: 'peso',
  crossbow: 'distancia',
  longbow: 'distancia'
})

/**
 * La tecnica de cada familia. `bonus` es lo que suma al golpe por rango,
 * `wait` los golpes propios que hay que esperar despues de usarla y `cdMul`
 * cuanto mas recarga ese golpe. `half` pide al rival con menos de la mitad de
 * la vida y `minDist` una distancia minima.
 */
const TECHNIQUES = Object.freeze({
  hoja: Object.freeze({
    family: 'hoja',
    name: 'doble corte',
    short: 'Corte',
    bonus: Object.freeze([1, 2, 3]),
    wait: 3,
    cdMul: 1,
    half: false,
    minDist: 0
  }),
  peso: Object.freeze({
    family: 'peso',
    name: 'remate',
    short: 'Remate',
    bonus: Object.freeze([3, 5, 7]),
    wait: 4,
    // Plan: x1,5. Con x1,5 el remate de rango 1 del martillo pegaba menos por
    // segundo que un golpe comun (11 en 1,5 recargas contra 8 en una), y las
    // activas no acortaban la pelea del nivel 8: x1,25 deja el remate apenas
    // por encima (test/progression.test.js).
    cdMul: 1.25,
    half: true,
    minDist: 0
  }),
  distancia: Object.freeze({
    family: 'distancia',
    name: 'tiro apuntado',
    short: 'Tiro',
    bonus: Object.freeze([2, 3, 4]),
    wait: 4,
    cdMul: 1,
    half: false,
    minDist: 4
  })
})

/**
 * Las seis habilidades, en el orden de la pantalla. `key` es la tecla de las
 * activas. Los numeros van por rango (indice 0 = rango 1).
 */
const SKILLS = Object.freeze({
  tech: Object.freeze({
    id: 'tech',
    kind: 'active',
    key: '1',
    name: 'tecnica del arma',
    short: 'Tecnica',
    about: 'el proximo golpe pega mas; cambia con el arma'
  }),
  bash: Object.freeze({
    id: 'bash',
    kind: 'active',
    key: '2',
    name: 'golpe de escudo',
    short: 'Escudo',
    delay: Object.freeze([9, 12, 15]),
    wait: 5,
    about: 'con escudo, el proximo golpe frena al rival'
  }),
  wind: Object.freeze({
    id: 'wind',
    kind: 'active',
    key: '3',
    name: 'segundo aliento',
    short: 'Aliento',
    heal: Object.freeze([4, 7, 10]),
    about: 'te curas en el acto, una vez por pelea'
  }),
  tough: Object.freeze({
    id: 'tough',
    kind: 'passive',
    name: 'piel dura',
    short: 'Piel',
    hp: Object.freeze([3, 6, 9]),
    about: 'mas vida maxima'
  }),
  quick: Object.freeze({
    id: 'quick',
    kind: 'passive',
    name: 'mano rapida',
    short: 'Mano',
    pct: Object.freeze([3, 6, 9]),
    about: 'el arma recarga mas rapido'
  }),
  drink: Object.freeze({
    id: 'drink',
    kind: 'passive',
    name: 'buen trago',
    short: 'Trago',
    heal: Object.freeze([2, 4, 6]),
    about: 'la pocion cura mas'
  })
})

/** Los ids en el orden de la pantalla. */
const SKILL_IDS = Object.freeze(['tech', 'bash', 'wind', 'tough', 'quick', 'drink'])

/** Las activas, en el orden de sus teclas. */
const ACTIVE_IDS = Object.freeze(['tech', 'bash', 'wind'])

/** El tope de lo que la recarga del arma puede bajar en total, en %. */
const QUICK_CAP = 30

/** @returns {object} una ficha de habilidades sin nada aprendido */
function emptySkills() {
  const out = {}
  for (const id of SKILL_IDS) out[id] = 0
  return out
}

/** El rango de una habilidad en una ficha, siempre un entero de 0 a 3. */
function rankOf(skills, id) {
  const n = Math.floor(Number(skills && skills[id]) || 0)
  return Math.max(0, Math.min(MAX_RANK, n))
}

/** Los puntos que da un nivel: uno por nivel despues del primero. */
function points(level) {
  return Math.max(0, Math.floor(Number(level) || 1) - 1)
}

/** Los puntos gastados en una ficha. */
function spent(skills) {
  return SKILL_IDS.reduce((sum, id) => sum + rankOf(skills, id), 0)
}

/** Los puntos libres. */
function freePoints(level, skills) {
  return Math.max(0, points(level) - spent(skills))
}

/** El nivel que pide un rango (1 a 3). */
function gateFor(rank) {
  return RANK_GATE[Math.max(1, Math.min(MAX_RANK, rank)) - 1]
}

/**
 * Se puede aprender el proximo rango, y si no, por que.
 * @param {object} skills
 * @param {number} level
 * @param {string} id
 * @returns {{ ok: boolean, reason: string, rank: number }}
 */
function canLearn(skills, level, id) {
  if (!SKILLS[id]) return { ok: false, reason: `no existe la habilidad "${id}"`, rank: 0 }
  const now = rankOf(skills, id)
  if (now >= MAX_RANK) return { ok: false, reason: 'ya esta en el rango maximo', rank: now }
  const next = now + 1
  if (Number(level) < gateFor(next)) {
    return { ok: false, reason: `el rango ${next} pide nivel ${gateFor(next)}`, rank: now }
  }
  if (freePoints(level, skills) <= 0) {
    return { ok: false, reason: 'no tenes puntos libres: subi de nivel', rank: now }
  }
  return { ok: true, reason: '', rank: now }
}

/**
 * Aprender un rango. Cambia `skills` solo si se puede.
 * @returns {{ ok: boolean, reason: string, rank: number }}
 */
function learn(skills, level, id) {
  const check = canLearn(skills, level, id)
  if (!check.ok) return check
  skills[id] = check.rank + 1
  return { ok: true, reason: '', rank: skills[id] }
}

/** Lo que cuesta reasignar todos los puntos: 10 de oro por nivel. */
function respecCost(level) {
  return 10 * Math.max(1, Math.floor(Number(level) || 1))
}

/**
 * Una ficha de habilidades leida de un guardado: rangos enteros de 0 a 3, sin
 * ids desconocidos. Si trae mas rangos que puntos, o un rango por encima de lo
 * que abre el nivel, vuelve a cero sin cobrar nada.
 * @param {object} raw
 * @param {number} level
 * @returns {object}
 */
function cleanSkills(raw, level) {
  const out = emptySkills()
  if (!raw || typeof raw !== 'object') return out
  for (const id of SKILL_IDS) out[id] = rankOf(raw, id)
  const gated = SKILL_IDS.every((id) => out[id] === 0 || Number(level) >= gateFor(out[id]))
  if (!gated || spent(out) > points(level)) return emptySkills()
  return out
}

/** La familia de un arma (id o item), o null sin arma. */
function familyOf(weapon) {
  const id = weapon && typeof weapon === 'object' ? weapon.id : weapon
  return FAMILY[id] || null
}

/** La tecnica de un arma, o null sin arma. */
function techniqueOf(weapon) {
  const family = familyOf(weapon)
  return family ? TECHNIQUES[family] : null
}

/** El % que baja la recarga con mano rapida, con el tope total. */
function quickPct(skills, extra = 0) {
  const rank = rankOf(skills, 'quick')
  const pct = (rank ? SKILLS.quick.pct[rank - 1] : 0) + Math.max(0, Number(extra) || 0)
  return Math.min(QUICK_CAP, pct)
}

/** Una recarga con un % menos, entera y de al menos 1. */
function quickened(cooldown, pct) {
  const cd = Number(cooldown) || 0
  if (!cd || !pct) return cd
  return Math.max(1, Math.round((cd * (100 - pct)) / 100))
}

/** La vida maxima que suma piel dura. */
function toughHp(skills) {
  const rank = rankOf(skills, 'tough')
  return rank ? SKILLS.tough.hp[rank - 1] : 0
}

/** Lo que suma buen trago a cada pocion. */
function drinkBonus(skills) {
  const rank = rankOf(skills, 'drink')
  return rank ? SKILLS.drink.heal[rank - 1] : 0
}

/** Lo que cura el segundo aliento. */
function windHeal(rank) {
  const r = Math.max(0, Math.min(MAX_RANK, Math.floor(Number(rank) || 0)))
  return r ? SKILLS.wind.heal[r - 1] : 0
}

/** Los golpes que hay que esperar despues de usar una activa que pega. */
function waitOf(id, weapon) {
  if (id === 'bash') return SKILLS.bash.wait
  if (id === 'tech') {
    const tech = techniqueOf(weapon)
    return tech ? tech.wait : 0
  }
  return 0
}

/** El nombre corto de una activa, con la tecnica del arma en la mano. */
function activeName(id, weapon) {
  if (id === 'tech') {
    const tech = techniqueOf(weapon)
    return tech ? tech.short : SKILLS.tech.short
  }
  return SKILLS[id] ? SKILLS[id].short : id
}

/**
 * Lo que dice una habilidad en su rango actual y en el que sigue, para las
 * pantallas: "+5 golpe, espera 4" o "cura 7, una vez por pelea".
 * @param {string} id
 * @param {number} rank 1 a 3
 * @param {string|object} [weapon] para la tecnica
 * @returns {string}
 */
function effectText(id, rank, weapon) {
  const r = Math.max(1, Math.min(MAX_RANK, Math.floor(Number(rank) || 1)))
  if (id === 'tech') {
    const tech = techniqueOf(weapon)
    if (!tech) return 'sin arma no hay tecnica'
    const when = tech.half
      ? 'con el rival bajo la mitad'
      : tech.minDist
        ? `a ${tech.minDist} o mas de distancia`
        : 'con el rival herido'
    return `+${tech.bonus[r - 1]} golpe ${when}, espera ${tech.wait}`
  }
  if (id === 'bash') {
    return `rival +${SKILLS.bash.delay[r - 1]} ticks de recarga, espera ${SKILLS.bash.wait}`
  }
  if (id === 'wind') return `cura ${SKILLS.wind.heal[r - 1]}, una vez por pelea`
  if (id === 'tough') return `+${SKILLS.tough.hp[r - 1]} vida maxima`
  if (id === 'quick') return `-${SKILLS.quick.pct[r - 1]}% de recarga`
  if (id === 'drink') return `la pocion cura +${SKILLS.drink.heal[r - 1]}`
  return ''
}

module.exports = {
  MAX_RANK,
  RANK_GATE,
  FAMILY,
  TECHNIQUES,
  SKILLS,
  SKILL_IDS,
  ACTIVE_IDS,
  QUICK_CAP,
  emptySkills,
  rankOf,
  points,
  spent,
  freePoints,
  gateFor,
  canLearn,
  learn,
  respecCost,
  cleanSkills,
  familyOf,
  techniqueOf,
  quickPct,
  quickened,
  toughHp,
  drinkBonus,
  windHeal,
  waitOf,
  activeName,
  effectText
}
