'use strict'

/**
 * La herreria (docs/forja.md): mejorar de +1 a +5, templar y desguazar, con
 * materiales fijos que dejan los monstruos.
 *
 * Todo es datos y funciones puras, como lib/skills.js: lo forjado se guarda en
 * la ficha (lib/shop.js Player.forge, `{ [id]: { plus, temper } }`) y los
 * materiales en Player.mats. Los stats de un item forjado nunca se guardan: los
 * calcula forgedItem() desde content.js cada vez.
 *
 * Tres reglas sostienen el balance:
 *
 *  1. La mejora acelera el arma y no agranda el golpe: 5 % menos de recarga
 *     por cada +, junto con mano rapida (L8) y con tope de 30 %. La armadura
 *     mejorada da vida maxima, no defensa.
 *  2. Nada cae de un golpe: ningun golpe forjado pasa de MAX_HIT, la vida mas
 *     chica de un monstruo menos uno, calculada desde content.js. La
 *     tecnica (L8) suma arriba, pero nunca sale contra la vida llena
 *     (combat-rules.js skillBlow), asi que no abre un golpe que mate de una.
 *  3. Los temples cambian el estilo y conservan el dano por segundo contra
 *     los monstruos comunes (menos de 5 % de diferencia, por los ticks
 *     enteros): rapida pega 1 menos y recarga en proporcion, pesada al reves,
 *     larga suma alcance y recarga 10 % mas. Contra una defensa (el duelo) o
 *     un golpe escalado (el Coloso) esa cuenta no se sostiene, asi que ahi
 *     rapida y pesada no cuentan: fairEntry().
 */

const CONTENT = require('./content.js')
const { FAMILY, QUICK_CAP } = require('./skills.js')

/** Los materiales, con su nombre y su glifo. Tope de 99 cada uno. */
const MATERIALS = Object.freeze({
  bone: Object.freeze({ id: 'bone', name: 'hueso', short: 'hueso', glyph: '%' }),
  iron: Object.freeze({ id: 'iron', name: 'hierro', short: 'hierro', glyph: '=' }),
  steel: Object.freeze({ id: 'steel', name: 'acero barbaro', short: 'acero', glyph: '/' }),
  // El corto va en plural: "runa" sola es el nombre del juego en la pantalla.
  rune: Object.freeze({ id: 'rune', name: 'runa de cripta', short: 'runas', glyph: '*' }),
  shard: Object.freeze({ id: 'shard', name: 'esquirla de Coloso', short: 'esquirla', glyph: '&' })
})
const MATERIAL_IDS = Object.freeze(Object.keys(MATERIALS))
const MATERIAL_CAP = 99

/**
 * Los materiales que no salen de un monstruo: el campamento barbaro limpio y
 * la caida del Coloso.
 */
const EVENT_MATS = Object.freeze({
  camp: Object.freeze({ steel: 2 }),
  boss: Object.freeze({ shard: 1 })
})

/** La mejora mas alta. */
const MAX_PLUS = 5
/** Cuanto acelera cada + el arma, en %. */
const PLUS_PCT = 5

/**
 * Cada mejora: el + al que lleva, lo que cuesta, el nivel minimo y el herrero
 * que llega (`tier` 3 Sira, 5 Theryn). El exito es seguro.
 */
const FORGE = Object.freeze(
  [
    { plus: 1, gold: 20, mats: { bone: 3 }, minLevel: 1, tier: 3 },
    { plus: 2, gold: 40, mats: { bone: 3, iron: 2 }, minLevel: 3, tier: 3 },
    { plus: 3, gold: 70, mats: { iron: 4, steel: 2 }, minLevel: 5, tier: 3 },
    { plus: 4, gold: 110, mats: { steel: 3, rune: 2 }, minLevel: 7, tier: 5 },
    { plus: 5, gold: 160, mats: { rune: 3, shard: 1 }, minLevel: 9, tier: 5 }
  ].map((step) => Object.freeze({ ...step, mats: Object.freeze(step.mats) }))
)

/** Los temples de un arma, uno por item. */
const TEMPERS = Object.freeze({
  rapida: Object.freeze({
    id: 'rapida',
    name: 'rapida',
    about: 'golpe -1, recarga en proporcion'
  }),
  pesada: Object.freeze({
    id: 'pesada',
    name: 'pesada',
    about: 'golpe +1, recarga en proporcion'
  }),
  larga: Object.freeze({
    id: 'larga',
    name: 'larga',
    about: 'alcance +1 cuerpo a cuerpo y +2 a distancia, recarga +10 %'
  })
})
const TEMPER_IDS = Object.freeze(Object.keys(TEMPERS))
/** Lo que cuesta cada temple. Volver a "sin temple" es gratis. */
const TEMPER_COST = Object.freeze({ gold: 30, mats: Object.freeze({ iron: 2 }) })

/** La vida maxima que suma cada + de una armadura, por ranura. */
const ARMOR_HP = Object.freeze({ chest: 2, right_hand: 2, head: 1, boots: 1 })

/** La vida mas chica de un monstruo: el golpe que nunca hay que alcanzar. */
function minFoeHp() {
  return Math.min(...Object.values(CONTENT.foes).map((foe) => foe.stats.hp))
}

/** El golpe mas grande que se puede forjar: la vida mas chica menos uno. */
function maxHit() {
  return minFoeHp() - 1
}

const isWeapon = (base) => !!base && base.kind === 'weapon'
const ranged = (base) => FAMILY[base.id] === 'distancia'

/** Un numero de la herreria: entero, entre lo y hi. */
function whole(value, lo, hi) {
  const n = Math.floor(Number(value) || 0)
  return Math.max(lo, Math.min(hi, n))
}

/** Una division redondeada con .5 hacia arriba, sin errores de coma flotante. */
function ratio(value, num, den) {
  return Math.round((value * num) / den)
}

/**
 * El golpe mas chico de un arma rapida. Con menos, la recarga en proporcion
 * queda tan corta que una mejora no le saca un tick entero: la daga rapida
 * pagaba el +3 sin ganar nada.
 */
const MIN_QUICK_HIT = 3

/**
 * Si un temple vale para un item. Pesada no puede pasar de MAX_HIT y rapida
 * no puede bajar de MIN_QUICK_HIT.
 * @param {object} base el item de content.js
 * @param {string} temper
 * @returns {string} '' si vale, o la razon
 */
function temperBlock(base, temper) {
  if (!TEMPERS[temper]) return `no conozco el temple "${temper}"`
  if (!isWeapon(base)) return 'solo las armas se templan'
  if (temper === 'pesada' && 1 + (base.atk || 0) + 1 > maxHit()) {
    return 'ya es lo mas pesado que se puede forjar'
  }
  if (temper === 'rapida' && (base.atk || 0) < MIN_QUICK_HIT) {
    return 'ya es lo mas liviano que se puede forjar'
  }
  return ''
}

/**
 * Lo forjado que vale en un duelo y contra el Coloso: la mejora y larga si,
 * rapida y pesada no. Contra una defensa (max(1, golpe - defensa)) o un golpe
 * escalado con defensa, cambiar golpe por recarga mueve el dano por segundo
 * entre 25 y 50 %, y un temple cambia el estilo, no la fuerza.
 * @param {{ plus?: number, temper?: string|null }} [entry]
 * @returns {{ plus: number, temper: string|null }}
 */
function fairEntry(entry) {
  return {
    plus: whole(entry && entry.plus, 0, MAX_PLUS),
    temper: entry && entry.temper === 'larga' ? 'larga' : null
  }
}

/**
 * La recarga de un arma (ya templada) con su mejora y mano rapida.
 *
 * Cada + suma un 5 % junto con mano rapida, con tope total de QUICK_CAP. Al
 * llegar al tope el + siguiente ya no tenia por ciento que sumar (con mano
 * rapida 3, el +5 de la daga quedaba en 17 ticks como el +4) y se pagaba
 * entero sin ganar nada. Por eso cada + que se paga baja la recarga al menos
 * un tick respecto del + anterior: el tope cede ese tick y nada mas.
 * @param {number} cooldown la recarga templada, en ticks
 * @param {number} plus de 0 a MAX_PLUS
 * @param {number} [quick] el % de mano rapida (L8)
 * @returns {number}
 */
function plusCooldown(cooldown, plus, quick = 0) {
  const extra = Math.max(0, Number(quick) || 0)
  const cut = (p) => {
    const pct = Math.min(QUICK_CAP, PLUS_PCT * p + extra)
    return pct ? Math.max(1, ratio(cooldown, 100 - pct, 100)) : cooldown
  }
  let cd = cut(0)
  for (let p = 1; p <= plus; p++) cd = Math.max(1, Math.min(cut(p), cd - 1))
  return cd
}

/**
 * Un item como sale de la herreria: el de content.js con el temple y la
 * mejora aplicados, mas mano rapida (`quick`, en %). Copia congelada.
 *
 * El temple va antes que el %: primero cambia el estilo, despues acelera.
 * @param {object} base el item de content.js
 * @param {{ plus?: number, temper?: string|null }} [entry] lo forjado
 * @param {number} [quick] el % de mano rapida (L8)
 * @returns {object}
 */
function forgedItem(base, entry, quick = 0) {
  const plus = whole(entry && entry.plus, 0, MAX_PLUS)
  const asked = entry && entry.temper
  const temper = asked && !temperBlock(base, asked) ? asked : null
  let atk = base.atk || 0
  let cooldown = base.cooldown || 0
  let reach = base.reach || 0
  if (temper) {
    const hit = 1 + atk
    if (temper === 'rapida') {
      atk -= 1
      cooldown = ratio(cooldown, hit - 1, hit)
    } else if (temper === 'pesada') {
      atk += 1
      cooldown = ratio(cooldown, hit + 1, hit)
    } else if (temper === 'larga') {
      reach += ranged(base) ? 2 : 1
      cooldown = ratio(cooldown, 110, 100)
    }
  }
  if (cooldown) cooldown = plusCooldown(cooldown, plus, quick)
  const hpBonus = isWeapon(base) ? 0 : (ARMOR_HP[base.slot] || 0) * plus
  return Object.freeze({ ...base, atk, cooldown, reach, hpBonus, plus, temper })
}

/** El nombre de un item con lo forjado: "espada +2 rapida". */
function forgeLabel(name, entry) {
  const plus = whole(entry && entry.plus, 0, MAX_PLUS)
  const temper = entry && TEMPERS[entry.temper] ? entry.temper : ''
  return [name, plus ? `+${plus}` : '', temper].filter(Boolean).join(' ')
}

/**
 * La vida maxima que suma la armadura puesta.
 * @param {object} equipped ranura -> id
 * @param {object} forge id -> { plus, temper }
 * @returns {number}
 */
function armorHp(equipped, forge) {
  let hp = 0
  for (const [slot, id] of Object.entries(equipped || {})) {
    const base = id && CONTENT.items[id]
    const entry = forge && forge[id]
    if (!base || !entry || isWeapon(base) || base.slot !== slot) continue
    hp += (ARMOR_HP[slot] || 0) * whole(entry.plus, 0, MAX_PLUS)
  }
  return hp
}

/**
 * Los materiales de un guardado: enteros de 0 a 99, solo los que existen.
 * @param {object} raw
 * @returns {object}
 */
function cleanMats(raw) {
  const out = {}
  for (const id of MATERIAL_IDS) out[id] = whole(raw && raw[id], 0, MATERIAL_CAP)
  return out
}

/**
 * Lo forjado de un guardado: solo items que se tienen, con una mejora entera
 * de 0 a 5 y un temple que vale para ese item (pesada prohibida y temples de
 * armadura se descartan). Lo demas se borra.
 * @param {object} raw
 * @param {string[]} owned
 * @returns {object}
 */
function cleanForge(raw, owned) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const id of owned) {
    const entry = raw[id]
    const base = CONTENT.items[id]
    if (!entry || typeof entry !== 'object' || !base) continue
    const plus = whole(entry.plus, 0, MAX_PLUS)
    const temper = entry.temper && !temperBlock(base, entry.temper) ? entry.temper : null
    if (plus || temper) out[id] = { plus, temper }
  }
  return out
}

/** Sumar materiales con el tope. Devuelve lo que entro de verdad. */
function addMats(mats, gain) {
  const got = {}
  for (const id of MATERIAL_IDS) {
    const n = whole(gain && gain[id], 0, MATERIAL_CAP)
    if (!n) continue
    const before = whole(mats[id], 0, MATERIAL_CAP)
    mats[id] = Math.min(MATERIAL_CAP, before + n)
    if (mats[id] > before) got[id] = mats[id] - before
  }
  return got
}

/** "3 hueso, 2 hierro". */
function matsText(mats) {
  return MATERIAL_IDS.filter((id) => mats && mats[id] > 0)
    .map((id) => `${mats[id]} ${MATERIALS[id].name}`)
    .join(', ')
}

/** Lo que dice una falta de materiales, o '' si alcanzan. */
function missing(have, need) {
  for (const id of MATERIAL_IDS) {
    const lack = (need[id] || 0) - (have[id] || 0)
    if (lack > 0) return `te faltan ${lack} ${MATERIALS[id].name}`
  }
  return ''
}

function pay(sheet, cost) {
  sheet.gold -= cost.gold
  for (const [id, n] of Object.entries(cost.mats)) sheet.mats[id] = (sheet.mats[id] || 0) - n
}

/** Lo forjado de un item en una ficha, siempre con la forma completa. */
function entryOf(sheet, id) {
  const entry = sheet.forge && sheet.forge[id]
  return {
    plus: whole(entry && entry.plus, 0, MAX_PLUS),
    temper: entry && TEMPERS[entry.temper] ? entry.temper : null
  }
}

function store(sheet, id, entry) {
  if (entry.plus || entry.temper) sheet.forge[id] = { plus: entry.plus, temper: entry.temper }
  else delete sheet.forge[id]
}

/**
 * Lo comun a las tres operaciones: el item existe y es de la ficha.
 * @returns {{ base: object|null, reason: string }}
 */
function owned(sheet, id) {
  const base = CONTENT.items[id]
  if (!base) return { base: null, reason: `no existe "${id}"` }
  if (!sheet.hasItem(id)) return { base: null, reason: `no tenes ${base.name}` }
  return { base, reason: '' }
}

/**
 * Se puede mejorar este item con este herrero, y si no, por que.
 *
 * `sheet` es una ficha (lib/shop.js Player): gold, level, mats, forge y
 * hasItem(id). `tier` es lo que llega el herrero: 3 Sira, 5 Theryn.
 * @returns {{ ok: boolean, reason: string, plus: number, cost: object|null }}
 */
function canUpgrade(sheet, id, tier = MAX_PLUS) {
  const own = owned(sheet, id)
  if (!own.base) return { ok: false, reason: own.reason, plus: 0, cost: null }
  const now = entryOf(sheet, id).plus
  if (now >= MAX_PLUS) {
    return { ok: false, reason: `${own.base.name} ya esta a +${MAX_PLUS}`, plus: now, cost: null }
  }
  const step = FORGE[now]
  const no = (reason) => ({ ok: false, reason, plus: step.plus, cost: step })
  if (step.tier > tier) return no('eso se forja en NOX')
  if (sheet.level < step.minLevel) return no(`falta nivel ${step.minLevel}`)
  if (sheet.gold < step.gold) return no(`te faltan ${step.gold - sheet.gold} de oro`)
  const lack = missing(sheet.mats, step.mats)
  if (lack) return no(lack)
  return { ok: true, reason: '', plus: step.plus, cost: step }
}

/** Mejorar un +. Nunca tira: leer `.ok` y mostrar `.reason`. */
function upgrade(sheet, id, tier = MAX_PLUS) {
  const deal = canUpgrade(sheet, id, tier)
  if (!deal.ok) return deal
  pay(sheet, deal.cost)
  store(sheet, id, { ...entryOf(sheet, id), plus: deal.plus })
  return deal
}

/**
 * Se puede templar este arma asi. `temper` null vuelve a "sin temple", gratis.
 * @returns {{ ok: boolean, reason: string, temper: string|null, cost: object }}
 */
function canTemper(sheet, id, temper) {
  const want = temper || null
  const free = { gold: 0, mats: {} }
  const own = owned(sheet, id)
  if (!own.base) return { ok: false, reason: own.reason, temper: want, cost: free }
  if (!isWeapon(own.base)) {
    return { ok: false, reason: 'solo las armas se templan', temper: want, cost: free }
  }
  const now = entryOf(sheet, id).temper
  if (!want) {
    return now
      ? { ok: true, reason: '', temper: null, cost: free }
      : { ok: false, reason: 'no tiene temple', temper: null, cost: free }
  }
  const no = (reason) => ({ ok: false, reason, temper: want, cost: TEMPER_COST })
  const block = temperBlock(own.base, want)
  if (block) return no(block)
  if (now === want) return no(`ya esta templada ${want}`)
  if (sheet.gold < TEMPER_COST.gold) return no(`te faltan ${TEMPER_COST.gold - sheet.gold} de oro`)
  const lack = missing(sheet.mats, TEMPER_COST.mats)
  if (lack) return no(lack)
  return { ok: true, reason: '', temper: want, cost: TEMPER_COST }
}

/** Templar (o quitar el temple). Nunca tira. */
function temper(sheet, id, want) {
  const deal = canTemper(sheet, id, want)
  if (!deal.ok) return deal
  pay(sheet, deal.cost)
  store(sheet, id, { ...entryOf(sheet, id), temper: deal.temper })
  return deal
}

/**
 * Lo que se gasto en un item, segun lo que tiene hoy: sus mejoras y su temple
 * actual. Sale de lo guardado, sin otro numero que mantener.
 */
function spentOn(entry) {
  const mats = {}
  let gold = 0
  const steps = FORGE.slice(0, whole(entry && entry.plus, 0, MAX_PLUS))
  if (entry && TEMPERS[entry.temper]) steps.push(TEMPER_COST)
  for (const step of steps) {
    gold += step.gold
    for (const [id, n] of Object.entries(step.mats)) mats[id] = (mats[id] || 0) + n
  }
  return { gold, mats }
}

/**
 * Se puede desguazar: no puesto, en la mochila o el deposito, y no la ultima
 * arma. Devuelve lo que pagaria la tienda por el (`paid`, lib/shop.js lo saca
 * de sellRate) y la mitad, redondeada para abajo, de cada material gastado en
 * el.
 * @returns {{ ok: boolean, reason: string, gold: number, mats: object }}
 */
function canSalvage(sheet, id, paid = 0) {
  const own = owned(sheet, id)
  if (!own.base) return { ok: false, reason: own.reason, gold: 0, mats: {} }
  const spent = spentOn(entryOf(sheet, id))
  const mats = {}
  for (const [mat, n] of Object.entries(spent.mats)) {
    if (Math.floor(n / 2) > 0) mats[mat] = Math.floor(n / 2)
  }
  const gold = Math.floor(Math.max(0, Number(paid) || 0))
  const no = (reason) => ({ ok: false, reason, gold, mats })
  if (sheet.isEquipped(id)) return no(`primero sacate ${own.base.name}`)
  if (isWeapon(own.base)) {
    const others = [...sheet.items, ...sheet.storage].filter(
      (other) => other !== id && isWeapon(CONTENT.items[other])
    )
    if (!others.length) return no('es tu ultima arma')
  }
  return { ok: true, reason: '', gold, mats }
}

/** Desguazar: el item se va y lo forjado con el. Nunca tira. */
function salvage(sheet, id, paid = 0) {
  const deal = canSalvage(sheet, id, paid)
  if (!deal.ok) return deal
  sheet.items.delete(id)
  sheet.storage.delete(id)
  delete sheet.forge[id]
  sheet.gold += deal.gold
  addMats(sheet.mats, deal.mats)
  return deal
}

module.exports = {
  MATERIALS,
  MATERIAL_IDS,
  MATERIAL_CAP,
  EVENT_MATS,
  MAX_PLUS,
  PLUS_PCT,
  QUICK_CAP,
  FORGE,
  TEMPERS,
  TEMPER_IDS,
  TEMPER_COST,
  ARMOR_HP,
  MIN_QUICK_HIT,
  minFoeHp,
  maxHit,
  isWeapon,
  temperBlock,
  fairEntry,
  plusCooldown,
  forgedItem,
  forgeLabel,
  armorHp,
  cleanMats,
  cleanForge,
  addMats,
  matsText,
  entryOf,
  canUpgrade,
  upgrade,
  canTemper,
  temper,
  spentOn,
  canSalvage,
  salvage
}
