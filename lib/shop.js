'use strict'

/**
 * Shops, money, levels, and the save file.
 *
 * This is the layer that survives a fight. `world.js` owns one battle and
 * forgets it; everything a player keeps between battles lives here.
 *
 * Three rules hold it together, and they are the same three the rest of the
 * engine already follows:
 *
 *  1. Derived numbers are never stored as truth. Level is a function of
 *     lifetime xp, max hp is a function of level. A save that recorded both
 *     `level` and `xp` would let them disagree, and the disagreement would only
 *     surface days later inside someone else's save file. Store the one number
 *     that cannot be recomputed, recompute the rest on every read.
 *
 *  2. Prices, curves, and the death penalty are data, not literals buried in
 *     code. `ECONOMY` and `shops` are plain objects, so rebalancing the game is
 *     an over-the-air data update rather than a new build, exactly like adding
 *     a foe to `content.js`.
 *
 *  3. Nothing throws at the player. `buy` and `sell` return a result with a
 *     reason in it, the way `readIntent` returns problems instead of blowing up
 *     mid-tick. The only thing that throws is loading a save this build cannot
 *     understand, because there, silently continuing would destroy progress.
 */

const CONTENT = require('./content.js')
const { RETREAT } = require('./combat-rules.js')
const { Atlas, homeWaystone } = require('./discovery.js')
const {
  emptySkills,
  cleanSkills,
  freePoints,
  learn,
  respecCost,
  quickPct,
  quickened,
  toughHp
} = require('./skills.js')
const forge = require('./forge.js')
const party = require('./party.js')

/** Bumped whenever the save shape changes. See MIGRATIONS. */
const SAVE_VERSION = 9

const EQUIPMENT_SLOTS = Object.freeze(['left_hand', 'right_hand', 'chest', 'head', 'boots'])

function emptyEquipment() {
  return {
    left_hand: null,
    right_hand: null,
    chest: null,
    head: null,
    boots: null
  }
}

/**
 * Every tunable number in the economy, in one place.
 *
 * A `Player` takes a copy of this at construction and can be handed an
 * override, so a test, a hard mode, or an OTA rebalance changes behaviour
 * without touching a line of code below.
 */
const ECONOMY = {
  // xp needed to leave level n is xpBase * n * n. Quadratic on purpose: the
  // early levels arrive fast enough to teach, the late ones slow enough to earn.
  xpBase: 12,
  // Past this the curve stops, though xp keeps accumulating. It also bounds the
  // loop in levelFor(), so no save, however corrupt, can make it spin.
  levelCap: 30,

  // Max hp is hpBase + hpPerLevel * (level - 1). Never stored, always this.
  hpBase: 20,
  hpPerLevel: 6,
  // Levelling up heals. It is the reward that is legible without opening a menu.
  healOnLevel: true,

  // Selling returns this share of the shop price, rounded down.
  sellRate: 0.5,
  // Potions are one digit on the status bar, so cap them at one digit.
  potionCap: 9,

  startGold: 30,
  startPotions: 2,
  // Nadie sale a la pradera a mano limpia: a mano limpia (atk 1 cada 30 ticks)
  // el heroe pierde contra todo menos el slime. La daga es el arma mas barata
  // de la herreria; la partida nueva la trae puesta y un guardado sin ningun
  // arma la recibe una sola vez, al migrar a la version 5.
  starterWeapon: 'dagger',

  death: {
    // Share of gold lost on death.
    goldLoss: 0.25,
    // The penalty never takes you below this. A player who cannot afford a
    // single potion is stuck, and stuck is worse than punished.
    goldFloor: 10,
    // Share of the current level's xp progress lost. Zero by default: losing a
    // level reads as the game taking something back, and this game wants you to
    // redo the fight, not resent it. It lives here so it can be tuned, not
    // rediscovered in a diff.
    xpLoss: 0,
    // Where you wake up.
    at: 'church'
  }
}

/**
 * Goods that are not equipment.
 *
 * Potions live here rather than in `content.js` because they are a counter on
 * `World`, not an item with a hand and a reach. Same shape as an item where it
 * matters, so a shop never has to care which table a good came from.
 */
const consumables = {
  potion: {
    id: 'potion',
    name: 'pocion',
    glyph: '!',
    stack: true,
    about: 'te cura 8 en el acto'
  }
}

/**
 * The shops, as data.
 *
 * A shop is an id, a name, and a list of things it sells with a price. That is
 * the whole schema. `minLevel` is optional and gates the two goods that change
 * how a fight is fought, so a new player is not handed the answer before they
 * have met the question.
 */
const shops = {
  potions: {
    id: 'potions',
    name: 'botica',
    keeper: 'la boticaria',
    glyph: '&',
    about: 'pociones, y consejos que no pediste',
    sells: [{ id: 'potion', price: 10 }]
  },

  weapons: {
    id: 'weapons',
    name: 'herreria',
    keeper: 'el herrero',
    glyph: '/',
    about: 'con que pegar',
    sells: [
      { id: 'dagger', price: 15 },
      { id: 'sword', price: 25 },
      { id: 'spear', price: 45, minLevel: 2 },
      { id: 'crossbow', price: 60, minLevel: 2 },
      { id: 'warhammer', price: 85, minLevel: 4 },
      { id: 'longbow', price: 100, minLevel: 5 }
    ]
  },

  armor: {
    id: 'armor',
    name: 'armeria',
    keeper: 'la maestra armera',
    glyph: '0',
    about: 'escudos y proteccion para pecho, cabeza y pies',
    sells: [
      { id: 'leather', price: 15 },
      { id: 'leather_cap', price: 20 },
      { id: 'shield', price: 30 },
      { id: 'boots', price: 45, minLevel: 2 },
      { id: 'chainmail', price: 65, minLevel: 3 },
      { id: 'iron_helmet', price: 75, minLevel: 3 },
      { id: 'plate', price: 110, minLevel: 5 }
    ]
  }
}

/**
 * Resolve a good by id: equipment first, consumables second.
 * @param {string} id
 * @returns {object|null}
 */
function good(id) {
  return CONTENT.items[id] || consumables[id] || null
}

/**
 * Find the entry that prices a good, and the shop it belongs to.
 *
 * A price is written down exactly once, in the shop that sells the thing.
 * Selling reads the same number buying does, so a discount can never
 * desynchronise from the buyback value.
 *
 * @param {string} goodId
 * @param {string} [shopId] - restrict the search to one shop
 * @returns {{ shop: object, entry: object }|null}
 */
function offerOf(goodId, shopId) {
  const list = shopId ? [shops[shopId]] : Object.values(shops)
  for (const shop of list) {
    if (!shop) continue
    for (const entry of shop.sells) {
      if (entry.id === goodId) return { shop, entry }
    }
  }
  return null
}

/**
 * What a foe is worth.
 *
 * Derived from the foe's own stats, so a foe shipped over the air pays out the
 * moment it lands with no second table to keep in sync.
 *
 * There is a `drop` table in content.js and this deliberately does not read it,
 * which is worth writing down because it looks like a bug and was "fixed" once.
 *
 * The story: this used to test `def.drops` while content.js has always written
 * `drop`, so the table never applied and every foe in the game was paid by the
 * formula below. Renaming it to match looked obviously right and made the game
 * worse immediately. The table pays a mosquito 3 xp where the formula paid 18,
 * so levelling went from one kill to four, and the crossbow from five kills to
 * fifteen. Nothing about the table was wrong; it had simply never been played,
 * and every price, every xp curve and every fight length in this game was tuned
 * against these numbers without anybody noticing which of the two was live.
 *
 * So the formula is the balance, and the table is dead weight kept only because
 * field.js still rolls it for flavour. Retuning the economy is a real thing
 * somebody might want to do one day. It is not a rename.
 *
 * The forge materials are the exception: `mats` in content.js is fixed, like
 * the xp of the table, and this reads it as is (lib/forge.js). So is `pay`: a
 * foe whose stats were retuned keeps paying what it did, because an easier
 * fight is not a change of the economy.
 *
 * @param {string} foeId
 * @returns {{ xp: number, gold: number, mats: object }}
 */
function reward(foeId) {
  const def = CONTENT.foes[foeId]
  if (!def) return { xp: 0, gold: 0, mats: {} }

  const s = def.stats
  const pay = def.pay || {}
  return {
    xp: pay.xp ?? Math.round(s.hp * 0.6 + s.atk * 2),
    gold: pay.gold ?? Math.round(s.hp * 0.5 + s.atk),
    mats: { ...(def.mats || {}) }
  }
}

/**
 * xp needed to leave `level`.
 * @param {number} level
 * @param {object} [econ]
 * @returns {number} Infinity at the level cap
 */
function xpToLeave(level, econ = ECONOMY) {
  if (level >= econ.levelCap) return Infinity
  return econ.xpBase * level * level
}

/**
 * Level for a lifetime xp total.
 *
 * Walked rather than solved in closed form because the curve is data: replace
 * `xpToLeave` with anything monotonic and this keeps working. The walk is
 * bounded by `levelCap`, so no input can make it run long.
 *
 * @param {number} xp
 * @param {object} [econ]
 * @returns {{ level: number, into: number, need: number }}
 */
function levelFor(xp, econ = ECONOMY) {
  let level = 1
  let left = Math.max(0, Number(xp) || 0)

  while (level < econ.levelCap) {
    const need = xpToLeave(level, econ)
    if (left < need) break
    left -= need
    level++
  }

  return { level, into: left, need: xpToLeave(level, econ) }
}

// Un 1e999 en el JSON llega como Infinity y se guardaria como null: vale 0.
function wholeNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
}

// Solo los ids que existen en content.js.
function knownItems(list) {
  const ids = list && typeof list !== 'string' && typeof list[Symbol.iterator] === 'function'
  return ids ? [...list].filter((id) => Object.hasOwn(CONTENT.items, id)) : []
}

/**
 * Everything that survives a fight.
 *
 * Truth is: gold, lifetime xp, current hp, potions, and which equipment is
 * owned. Level and max hp are getters over that truth, recomputed on every
 * read, which is the only reason they cannot drift apart from it.
 */
class Player {
  /**
   * @param {object} [opts]
   * @param {object} [opts.econ] - overrides merged over ECONOMY
   * @param {number} [opts.gold]
   * @param {number} [opts.xp] - lifetime xp
   * @param {number} [opts.potions]
   * @param {string[]} [opts.items] - owned equipment ids
   * @param {number} [opts.hp] - defaults to full
   * @param {object} [opts.atlas] - piedras de viaje y niebla (lib/discovery.js)
   */
  constructor(opts = {}) {
    const over = opts.econ || {}
    /** Tuning ships with the build, never with the save. */
    this.econ = { ...ECONOMY, ...over, death: { ...ECONOMY.death, ...(over.death || {}) } }

    // Un guardado editado a mano (o de otro build) puede traer oro en texto o
    // negativo, pociones de mas o ids que ya no existen: se acomodan al cargar.
    this.gold = wholeNumber(opts.gold ?? this.econ.startGold)
    this.xp = wholeNumber(opts.xp ?? 0)
    this.potions = Math.min(
      this.econ.potionCap,
      wholeNumber(opts.potions ?? this.econ.startPotions)
    )
    // Una partida nueva (sin items guardados) arranca con el arma de inicio.
    const fresh = opts.items === undefined && opts.equipped === undefined
    const starter = CONTENT.items[this.econ.starterWeapon] ? this.econ.starterWeapon : null
    this.items = new Set(knownItems(opts.items || (fresh && starter ? [starter] : [])))
    this.storage = new Set(knownItems(opts.storage || []))
    for (const id of this.items) this.storage.delete(id)
    this.pvp = {
      wins: Math.max(0, Math.floor(Number(opts.pvp && opts.pvp.wins) || 0)),
      losses: Math.max(0, Math.floor(Number(opts.pvp && opts.pvp.losses) || 0))
    }
    this.equipped = emptyEquipment()
    const savedEquipment = opts.equipped || (fresh && starter ? { left_hand: starter } : {})
    const legacy = { left_hand: savedEquipment.left, right_hand: savedEquipment.right }
    for (const slot of EQUIPMENT_SLOTS) {
      const id = savedEquipment[slot] || legacy[slot]
      const item = CONTENT.items[id]
      if (item && item.slot === slot && this.items.has(id)) this.equipped[slot] = id
    }

    // Lo que el jugador ya vio del mundo: las piedras de viaje que descubrio y
    // la niebla de cada region. Viaja con la ficha porque se gana caminando.
    this.atlas = Atlas.from(opts.atlas)

    // L8: los rangos de las habilidades (lib/skills.js). Los puntos salen del
    // nivel y nunca se guardan; un guardado que trae mas rangos que puntos
    // vuelve a cero sin cobrar.
    this.skills = cleanSkills(opts.skills, this.level)
    // Lo de la herreria (lib/forge.js): la mejora y el temple de cada item, y
    // los materiales. Lo forjado de un item que ya no se tiene se borra.
    this.forge = forge.cleanForge(opts.forge, [...this.items, ...this.storage])
    this.mats = forge.cleanMats(opts.mats)
    // El aventurero contratado (lib/party.js): id, nivel, vida y peleas que quedan.
    this.party = party.cleanParty(opts.party)
    // Los items ya resueltos (forja y mano rapida), por id, mejora, temple y %.
    this._resolved = new Map()

    // Seeded through the accessor so it is clamped to this level's max from the
    // very first assignment.
    this._hp = this.maxHp
    if (opts.hp !== undefined) this.hp = opts.hp
  }

  /** @returns {number} derived from lifetime xp, never stored */
  get level() {
    return levelFor(this.xp, this.econ).level
  }

  /** @returns {number} xp earned inside the current level */
  get xpInto() {
    return levelFor(this.xp, this.econ).into
  }

  /** @returns {number} what the current level costs to leave, Infinity at cap */
  get xpNeed() {
    return levelFor(this.xp, this.econ).need
  }

  /**
   * Derived from level, piel dura (L8) and the forged armour worn
   * (lib/forge.js), never stored.
   * @returns {number}
   */
  get maxHp() {
    const base = this.econ.hpBase + this.econ.hpPerLevel * (this.level - 1)
    return base + toughHp(this.skills) + forge.armorHp(this.equipped, this.forge)
  }

  /**
   * Un item como lo lleva este heroe: el de content.js con lo forjado (mejora
   * y temple, lib/forge.js) y la recarga del arma acortada por mano rapida
   * (L8). Sin nada que cambiar es el mismo objeto de content.js. Es el unico
   * lugar que resuelve los stats de un item: la pelea, el duelo, el Coloso y
   * las pantallas lo leen de aca.
   * @param {string} id
   * @returns {object|null}
   */
  item(id) {
    const base = CONTENT.items[id]
    if (!base) return null
    const pct = base.cooldown ? quickPct(this.skills) : 0
    const entry = this.forge[id]
    if (!entry && !pct) return base
    const key = entry ? `${id}:${pct}:${entry.plus}:${entry.temper || ''}` : `${id}:${pct}`
    let made = this._resolved.get(key)
    if (!made) {
      made = entry
        ? forge.forgedItem(base, entry, pct)
        : Object.freeze({ ...base, cooldown: quickened(base.cooldown, pct) })
      this._resolved.set(key, made)
    }
    return made
  }

  /**
   * El item como cuenta en un duelo y contra el Coloso (lib/forge.js
   * fairEntry): la mejora, larga y mano rapida si; rapida y pesada no, porque
   * contra una defensa dejan de conservar el dano por segundo.
   * @param {string} id
   * @returns {object|null}
   */
  fairItem(id) {
    const entry = this.forge[id]
    const base = CONTENT.items[id]
    if (!base || !entry || !entry.temper || entry.temper === 'larga') return this.item(id)
    const pct = base.cooldown ? quickPct(this.skills) : 0
    const key = `${id}:${pct}:${entry.plus}:justo`
    let made = this._resolved.get(key)
    if (!made) {
      made = forge.forgedItem(base, forge.fairEntry(entry), pct)
      this._resolved.set(key, made)
    }
    return made
  }

  /**
   * Materiales nuevos, con el tope de 99 cada uno.
   * @param {object} gain id -> cantidad
   * @returns {object} lo que entro de verdad
   */
  gainMats(gain) {
    return forge.addMats(this.mats, gain)
  }

  /** Se puede mejorar un item con un herrero, y si no, por que. */
  canUpgrade(id, tier) {
    return forge.canUpgrade(this, id, tier)
  }

  /** Se puede templar un arma asi, y si no, por que. */
  canTemperItem(id, temper) {
    return forge.canTemper(this, id, temper)
  }

  /**
   * Mejorar un item un + con un herrero (`tier` 3 Sira, 5 Theryn).
   * @returns {{ ok: boolean, reason: string, plus: number, cost: object|null }}
   */
  upgradeItem(id, tier) {
    return forge.upgrade(this, id, tier)
  }

  /**
   * Templar un arma, o quitarle el temple con `temper` null.
   * @returns {{ ok: boolean, reason: string, temper: string|null, cost: object }}
   */
  temperItem(id, temper) {
    return forge.temper(this, id, temper)
  }

  /** Lo que pagaria la tienda por un item (sellRate), 0 si nadie lo compra. */
  sellValue(id) {
    const found = offerOf(id)
    return found ? Math.floor(found.entry.price * this.econ.sellRate) : 0
  }

  /** Lo que daria desguazar un item, y si se puede. */
  canSalvage(id) {
    return forge.canSalvage(this, id, this.sellValue(id))
  }

  /**
   * Desguazar: lo que pagaria la tienda y la mitad de los materiales gastados
   * en el. El item se va y despues se compra de nuevo a +0.
   * @returns {{ ok: boolean, reason: string, gold: number, mats: object }}
   */
  salvageItem(id) {
    return forge.salvage(this, id, this.sellValue(id))
  }

  /** La vida que quedo por encima del maximo (se saco una armadura) se pierde. */
  clampHp() {
    this._hp = Math.min(this._hp, this.maxHp)
  }

  /** @returns {number} puntos de habilidad sin gastar */
  get skillPoints() {
    return freePoints(this.level, this.skills)
  }

  /**
   * Aprender el proximo rango de una habilidad (L8).
   * @param {string} id
   * @returns {{ ok: boolean, reason: string, rank: number }}
   */
  learnSkill(id) {
    return learn(this.skills, this.level, id)
  }

  /**
   * Reasignar: devuelve todos los puntos por 10 de oro por nivel. Lo ofrecen
   * los herreros (Sira en RUNA, Theryn en NOX).
   * @returns {{ ok: boolean, reason: string, cost: number }}
   */
  respecSkills() {
    const cost = respecCost(this.level)
    const used = Object.values(this.skills).some((rank) => rank > 0)
    if (!used) return { ok: false, reason: 'no tenes puntos gastados', cost }
    if (this.gold < cost) return { ok: false, reason: `te faltan ${cost - this.gold} de oro`, cost }
    this.gold -= cost
    this.skills = emptySkills()
    // La vida que daba piel dura se va con ella.
    this._hp = Math.min(this._hp, this.maxHp)
    return { ok: true, reason: '', cost }
  }

  /** El que va con el heroe, como lo muestran las pantallas, o null. */
  get ally() {
    return this.party.length ? party.describe(this.party[0]) : null
  }

  /**
   * Si se puede contratar a ese aventurero, y si no, por que no.
   * @param {string} id
   * @returns {{ ok: boolean, reason: string, price: number, deal: object|null }}
   */
  canHire(id) {
    const deal = party.terms(id, this.level)
    if (!deal) return { ok: false, reason: `no existe "${id}"`, price: 0, deal: null }
    const no = (reason) => ({ ok: false, reason, price: deal.price, deal })
    const { ally } = this
    if (ally && ally.id === deal.id) return no(`${deal.name} ya va con vos`)
    if (this.party.length >= party.PARTY_MAX) {
      return no(`${ally.name} ya va con vos: entra uno solo`)
    }
    if (this.gold < deal.price) return no(`te faltan ${deal.price - this.gold} de oro`)
    return { ok: true, reason: '', price: deal.price, deal }
  }

  /**
   * Contratar: paga por adelantado y el aventurero entra al grupo con la vida llena.
   * @param {string} id
   * @returns {{ ok: boolean, reason: string, price: number, deal: object|null }}
   */
  hire(id) {
    const check = this.canHire(id)
    if (!check.ok) return check
    this.gold -= check.price
    this.party.push(party.contract(id, this.level))
    return check
  }

  /**
   * Despedir al que va con el heroe. Lo pagado no vuelve.
   * @returns {object|null} el que se fue
   */
  dismiss() {
    const { ally } = this
    this.party = []
    return ally
  }

  /** La iglesia y la taberna curan tambien al companero. Devuelve si hacia falta. */
  healParty() {
    let healed = false
    for (const one of this.party) {
      const full = party.allyLife(one.level)
      if (one.hp >= full) continue
      one.hp = full
      healed = true
    }
    return healed
  }

  /**
   * Current hp, clamped to the derived max on the way in and on the way out.
   *
   * The clamp on read matters as much as the one on write: a save written by a
   * build with a fatter hp curve would otherwise load a hero standing above
   * their own maximum.
   * @returns {number}
   */
  get hp() {
    return Math.min(this._hp, this.maxHp)
  }

  set hp(v) {
    const n = Number(v)
    this._hp = Math.max(0, Math.min(Number.isFinite(n) ? n : 0, this.maxHp))
  }

  /** @returns {boolean} */
  get alive() {
    return this.hp > 0
  }

  /**
   * The flat read-only view, same idea as `World.snapshot`: named after things
   * in the game rather than after the code, so it can go straight to the TUI.
   * @returns {object}
   */
  snapshot() {
    const lv = levelFor(this.xp, this.econ)
    return {
      gold: this.gold,
      level: lv.level,
      xp: this.xp,
      xpinto: lv.into,
      xpneed: lv.need === Infinity ? 0 : lv.need,
      hp: Math.ceil(this.hp),
      maxhp: this.maxHp,
      potions: this.potions,
      items: [...this.items],
      storage: [...this.storage],
      equipped: { ...this.equipped },
      pvp: { ...this.pvp },
      skills: { ...this.skills },
      skillPoints: this.skillPoints,
      forge: forge.cleanForge(this.forge, [...this.items, ...this.storage]),
      mats: { ...this.mats },
      party: this.party.map((one) => ({ ...one }))
    }
  }

  /**
   * @param {string} id
   * @returns {boolean}
   */
  owns(id) {
    return this.items.has(id)
  }

  /** True whether the item is carried or safely stored at home. */
  hasItem(id) {
    return this.items.has(id) || this.storage.has(id)
  }

  stored(id) {
    return this.storage.has(id)
  }

  /** Equip one carried item in the exact body slot declared by content. */
  equip(id) {
    const item = CONTENT.items[id]
    if (!item) return { ok: false, reason: `no existe "${id}"` }
    if (!this.owns(id)) return { ok: false, reason: `no tenes ${item.name}` }
    const slot = item.slot
    if (!EQUIPMENT_SLOTS.includes(slot)) {
      return { ok: false, reason: `${item.name} no se puede equipar` }
    }
    this.equipped[slot] = id
    // Cambiar una armadura +N por otra menor achica la vida maxima.
    this.clampHp()
    return { ok: true, reason: '', id, slot, item }
  }

  /** Remove an item from its slot without removing it from the inventory. */
  unequip(idOrSlot) {
    const item = CONTENT.items[idOrSlot]
    const aliases = { left: 'left_hand', right: 'right_hand' }
    const requested = aliases[idOrSlot] || idOrSlot
    const slot = EQUIPMENT_SLOTS.includes(requested) ? requested : item && item.slot
    if (!slot || !this.equipped[slot]) return { ok: false, reason: 'eso no esta equipado' }
    const id = this.equipped[slot]
    if (item && id !== idOrSlot) return { ok: false, reason: `${item.name} no esta equipado` }
    this.equipped[slot] = null
    // La vida de la armadura forjada se va con ella.
    this.clampHp()
    return { ok: true, reason: '', id, slot, item: CONTENT.items[id] }
  }

  isEquipped(id) {
    return Object.values(this.equipped).includes(id)
  }

  /** Move carried equipment into the persistent chest at home. */
  deposit(id) {
    const item = CONTENT.items[id]
    if (!item) return { ok: false, reason: `no existe "${id}"` }
    if (!this.owns(id)) return { ok: false, reason: `no llevas ${item.name}` }
    if (this.isEquipped(id)) this.unequip(id)
    this.items.delete(id)
    this.storage.add(id)
    return { ok: true, reason: '', id, item }
  }

  /** Return equipment from the home chest to the carried inventory. */
  withdraw(id) {
    const item = CONTENT.items[id]
    if (!item) return { ok: false, reason: `no existe "${id}"` }
    if (!this.storage.has(id)) return { ok: false, reason: `${item.name} no esta depositado` }
    this.storage.delete(id)
    this.items.add(id)
    return { ok: true, reason: '', id, item }
  }

  recordDuel(won) {
    if (won) this.pvp.wins++
    else this.pvp.losses++
    return { ...this.pvp }
  }

  /**
   * @param {number} n
   * @returns {number} gold after the gain
   */
  gainGold(n) {
    this.gold += Math.max(0, Math.floor(Number(n) || 0))
    return this.gold
  }

  /**
   * Award xp and report what it did.
   *
   * Levels are counted by comparing the derived level before and after, not by
   * a loop that subtracts and increments a stored one. One definition of what a
   * level is, and it stays right when a single kill crosses two of them.
   *
   * @param {number} n
   * @returns {{ gained: number, level: number, levels: number, maxHp: number }}
   */
  gainXp(n) {
    const add = Math.max(0, Math.floor(Number(n) || 0))
    const before = this.level
    this.xp += add
    const after = this.level

    if (after > before && this.econ.healOnLevel) this._hp = this.maxHp

    return { gained: add, level: after, levels: after - before, maxHp: this.maxHp }
  }

  /**
   * Can this be bought, and if not, why not.
   *
   * Every refusal carries a sentence the player can read. A "no" with no reason
   * is the single most common way a shop screen wastes someone's afternoon.
   *
   * @param {string} goodId
   * @param {string} [shopId] - restrict to one shop
   * @returns {{ ok: boolean, reason: string, price: number, shop: string, good: object|null }}
   */
  canBuy(goodId, shopId) {
    const found = offerOf(goodId, shopId)
    const no = (reason, price = 0, shop = shopId || '') => {
      return { ok: false, reason, price, shop, good: good(goodId) }
    }

    if (!found) {
      if (!good(goodId)) return no(`no existe "${goodId}"`)
      return no(shopId ? 'aca no venden eso' : 'eso no se vende en ninguna tienda')
    }

    const { shop, entry } = found
    const def = good(goodId)
    if (!def) return no('eso no existe', entry.price, shop.id)

    if (entry.minLevel && this.level < entry.minLevel) {
      return no(`necesitas nivel ${entry.minLevel}`, entry.price, shop.id)
    }
    if (!def.stack && this.hasItem(goodId)) {
      return no(
        this.stored(goodId) ? `${def.name} esta en tu deposito` : `ya tenes ${def.name}`,
        entry.price,
        shop.id
      )
    }
    if (def.stack && this.potions >= this.econ.potionCap) {
      return no(`no te entran mas de ${this.econ.potionCap} pociones`, entry.price, shop.id)
    }
    if (this.gold < entry.price) {
      return no(`te faltan ${entry.price - this.gold} de oro`, entry.price, shop.id)
    }

    return { ok: true, reason: '', price: entry.price, shop: shop.id, good: def }
  }

  /**
   * Buy one. Never throws: read `.ok`, and show `.reason` when it is false.
   * @param {string} goodId
   * @param {string} [shopId]
   * @returns {{ ok: boolean, reason: string, price: number, shop: string, good: object|null }}
   */
  buy(goodId, shopId) {
    const deal = this.canBuy(goodId, shopId)
    if (!deal.ok) return deal

    this.gold -= deal.price
    if (deal.good.stack) this.potions++
    else {
      this.items.add(goodId)
      this.equip(goodId)
    }

    return deal
  }

  /**
   * Sell one back, at `sellRate` of the price the shop asks for it.
   * @param {string} goodId
   * @param {string} [shopId]
   * @returns {{ ok: boolean, reason: string, price: number, paid: number, shop: string }}
   */
  sell(goodId, shopId) {
    const deal = this.canSell(goodId, shopId)
    if (!deal.ok) return deal

    const { paid } = deal
    const def = good(goodId)
    const stack = !!(def && def.stack)
    if (stack) this.potions--
    else {
      if (this.isEquipped(goodId)) this.unequip(goodId)
      this.items.delete(goodId)
      // Lo forjado se va con el item: comprarlo de nuevo lo trae a +0.
      delete this.forge[goodId]
    }
    this.gold += paid

    return deal
  }

  /**
   * Can this be sold here, and for how much. Only asks, like canBuy: the 3D
   * shop shows the price on its Sell button before anything changes hands.
   * @param {string} goodId
   * @param {string} [shopId]
   * @returns {{ ok: boolean, reason: string, price: number, paid: number, shop: string }}
   */
  canSell(goodId, shopId) {
    const found = offerOf(goodId, shopId)
    if (!found) {
      return { ok: false, reason: 'nadie te compra eso', price: 0, paid: 0, shop: shopId || '' }
    }

    const { shop, entry } = found
    const def = good(goodId)
    const stack = !!(def && def.stack)

    if (stack && this.potions <= 0) {
      return { ok: false, reason: 'no tenes pociones', price: entry.price, paid: 0, shop: shop.id }
    }
    if (!stack && !this.owns(goodId)) {
      const name = def ? def.name : goodId
      return { ok: false, reason: `no tenes ${name}`, price: entry.price, paid: 0, shop: shop.id }
    }

    const paid = Math.floor(entry.price * this.econ.sellRate)
    return { ok: true, reason: '', price: entry.price, paid, shop: shop.id }
  }

  /**
   * Die, pay for it, and wake up at the church with full hp.
   *
   * The penalty is read out of `econ.death` every time rather than baked in,
   * and it refuses to leave the player under `goldFloor`: dying should be a
   * setback, never a hole whose only exit is dying again.
   *
   * @returns {{ at: string, goldLost: number, xpLost: number, gold: number, hp: number }}
   */
  die() {
    const rule = this.econ.death

    let goldLost = Math.floor(this.gold * rule.goldLoss)
    if (this.gold - goldLost < rule.goldFloor) {
      goldLost = Math.max(0, this.gold - rule.goldFloor)
    }
    this.gold -= goldLost

    let xpLost = 0
    if (rule.xpLoss > 0) {
      xpLost = Math.floor(this.xpInto * rule.xpLoss)
      this.xp = Math.max(0, this.xp - xpLost)
    }

    this._hp = this.maxHp
    // El companero tambien se cura donde despierta el heroe.
    this.healParty()

    return { at: rule.at, goldLost, xpLost, gold: this.gold, hp: this.hp }
  }

  /**
   * Push persistent state into a fresh `World` before the fight starts.
   *
   * Writes base hp, never a derived stat: `World` recomputes reach, speed and
   * the rest from base plus loadout on every tick, and handing it a
   * precomputed number would be the exact drift both files exist to avoid.
   *
   * @param {object} world - a World from world.js
   * @returns {object} the same world, for chaining
   */
  outfit(world) {
    world.hero.base.hp = this.maxHp
    world.hero.hp = this.hp
    world.potions = this.potions
    world.held.left = this.item(this.equipped.left_hand)
    world.held.right = this.item(this.equipped.right_hand)
    world.held.chest = this.item(this.equipped.chest)
    world.held.head = this.item(this.equipped.head)
    world.held.boots = this.item(this.equipped.boots)
    // El guion vuelve a pedir el arma en cada tick: que la reciba como la lleva
    // este heroe, no la de content.js.
    world.resolve = (id) => this.item(id)
    // L8: los rangos que lee la pelea (las activas y buen trago).
    world.skills = {
      tech: this.skills.tech,
      bash: this.skills.bash,
      wind: this.skills.wind,
      drink: this.skills.drink
    }
    // L9: el contratado, si puede pelear.
    if (typeof world.join === 'function') world.join(party.fighter(this.party[0]))
    return world
  }

  /**
   * Pull a finished fight back into persistent state.
   *
   * Safe to call on a fight still in progress: it reports `settled: false` and
   * touches nothing, so callers do not have to guard it.
   *
   * @param {object} world - a World from world.js, once `world.over` is set
   * Con un companero, `party` cuenta como quedo su contrato (settleParty).
   * @returns {{ settled: boolean, won: boolean, xp: number, gold: number, levels: number, death: object|null, party?: object|null }}
   */
  settle(world) {
    if (!world || !world.over) {
      return { settled: false, won: false, xp: 0, gold: 0, levels: 0, death: null }
    }

    this.potions = Math.min(world.potions, this.econ.potionCap)
    this.hp = Math.max(0, world.hero.hp)
    const crew = this.settleParty(world)

    // Retirarse (L5, docs/combate.md) guarda la vida y las pociones, sin premio
    // y sin morir.
    if (world.over === RETREAT) {
      return {
        settled: true,
        won: false,
        fled: true,
        xp: 0,
        gold: 0,
        levels: 0,
        death: null,
        party: crew
      }
    }

    if (world.over !== 'ganaste') {
      return {
        settled: true,
        won: false,
        xp: 0,
        gold: 0,
        levels: 0,
        death: this.die(),
        party: crew
      }
    }

    // What the fight is worth is decided here and nowhere else, and whoever
    // announces it reads it back off the return value. That is what stopped the
    // log saying `+5 oro` while the purse went up by 12: there is one number.
    const drop = reward(world.foeDef.id)
    this.gainGold(drop.gold)
    const up = this.gainXp(drop.xp)
    const mats = this.gainMats(drop.mats)

    return {
      settled: true,
      won: true,
      xp: drop.xp,
      gold: drop.gold,
      mats,
      levels: up.levels,
      death: null,
      party: crew
    }
  }

  /**
   * El companero despues de una pelea: la vida con que quedo y una pelea menos en el
   * contrato si termino (la retirada no cuenta). Al llegar a cero se va. La pelea que
   * paso fuera de combate tambien cuenta: el contrato es por peleas.
   * @param {object} world
   * @returns {{ id: string, name: string, left: number, hp: number, fought: boolean, gone: boolean }|null}
   */
  settleParty(world) {
    const one = this.party[0]
    if (!one) return null
    const { name } = party.adventurer(one.id)
    const fought = !!world.ally && world.ally.id === one.id
    if (fought) one.hp = Math.max(0, Math.ceil(world.ally.hp))
    if (world.over !== RETREAT) one.left--
    const gone = one.left <= 0
    if (gone) this.party = []
    return { id: one.id, name, left: one.left, hp: one.hp, fought, gone }
  }

  /**
   * The save.
   *
   * Only what cannot be recomputed. No level, no max hp: writing those would be
   * writing a second copy of the truth into a file that outlives the build that
   * wrote it, which is how a rebalance quietly breaks everybody's save.
   *
   * @returns {object}
   */
  toJSON() {
    return {
      version: SAVE_VERSION,
      gold: this.gold,
      xp: this.xp,
      hp: this.hp,
      potions: this.potions,
      items: [...this.items],
      storage: [...this.storage],
      equipped: { ...this.equipped },
      pvp: { ...this.pvp },
      atlas: this.atlas.toJSON(),
      skills: { ...this.skills },
      forge: forge.cleanForge(this.forge, [...this.items, ...this.storage]),
      mats: { ...this.mats },
      party: this.party.map((one) => ({ ...one }))
    }
  }

  /**
   * Load a save, migrating it forward if it is old.
   *
   * `opts.realm` is the kingdom the save belongs to: a save from before the
   * waystones starts knowing the one in that kingdom's plaza.
   *
   * @param {object|string} raw - the parsed save, or its JSON text
   * @param {object} [opts] - passed on to the constructor, e.g. `{ econ }`
   * @returns {Player}
   * @throws {SaveError} if the save is unreadable or comes from a newer build
   */
  static fromJSON(raw, opts = {}) {
    const data = migrate(typeof raw === 'string' ? JSON.parse(raw) : raw, { realm: opts.realm })
    return new Player({
      ...opts,
      gold: data.gold,
      xp: data.xp,
      hp: data.hp,
      potions: data.potions,
      items: data.items,
      storage: data.storage,
      equipped: data.equipped,
      pvp: data.pvp,
      atlas: data.atlas,
      skills: data.skills,
      forge: data.forge,
      mats: data.mats,
      party: data.party
    })
  }
}

// The names the design doc uses, pointed at the same functions. One
// implementation, two ways to spell it.
Player.prototype.comprar = Player.prototype.buy
Player.prototype.vender = Player.prototype.sell
Player.prototype.ganarXp = Player.prototype.gainXp
Player.prototype.ganarOro = Player.prototype.gainGold
Player.prototype.morir = Player.prototype.die

class SaveError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SaveError'
  }
}

/**
 * The migration chain, one step per version bump.
 *
 * It exists on day one with a step already in it, and that is the point. A save
 * format without a version is a save format that can only be changed once, and
 * the first change always arrives sooner than anyone plans for. The step is
 * real work rather than a placeholder: pre-version saves stored `level` next to
 * a per-level `xp`, this build stores lifetime xp only, so the two have to be
 * folded back into one number.
 *
 * To add a version: bump SAVE_VERSION, push `{ from, to, up }` here, and never
 * edit a step that has already shipped. Someone out there has a file that only
 * the old step understands.
 */
const MIGRATIONS = [
  {
    from: 0,
    to: 1,
    /**
     * v0 to v1: fold `level` plus per-level `xp` into lifetime xp.
     * @param {object} d
     * @returns {object}
     */
    up(d) {
      const level = Math.max(1, Math.min(Number(d.level) || 1, ECONOMY.levelCap))
      let xp = Math.max(0, Number(d.xp) || 0)
      for (let n = 1; n < level; n++) xp += xpToLeave(n, ECONOMY)

      return {
        version: 1,
        gold: Math.max(0, Number(d.gold) || 0),
        xp,
        hp: d.hp,
        potions: Math.max(0, Number(d.potions) || 0),
        items: Array.isArray(d.items) ? d.items : []
      }
    }
  },
  {
    from: 1,
    to: 2,
    up(d) {
      return { ...d, version: 2, equipped: { left: null, right: null } }
    }
  },
  {
    from: 2,
    to: 3,
    up(d) {
      return { ...d, version: 3, pvp: { wins: 0, losses: 0 } }
    }
  },
  {
    from: 3,
    to: 4,
    up(d) {
      const old = d.equipped || {}
      const equipped = emptyEquipment()
      if (CONTENT.items[old.left] && CONTENT.items[old.left].slot === 'left_hand') {
        equipped.left_hand = old.left
      }
      if (CONTENT.items[old.right]) {
        const slot = CONTENT.items[old.right].slot
        if (EQUIPMENT_SLOTS.includes(slot)) equipped[slot] = old.right
      }
      return { ...d, version: 4, equipped, storage: [] }
    }
  },
  {
    from: 4,
    to: 5,
    up(d) {
      // Un guardado sin ningun arma (ni en la mochila ni guardada) recibe la de
      // inicio, puesta si la mano esta libre. Pasa una sola vez: venderla
      // despues no la devuelve.
      const starter = ECONOMY.starterWeapon
      const owned = [...(d.items || []), ...(d.storage || [])]
      const armed = owned.some((id) => CONTENT.items[id] && CONTENT.items[id].kind === 'weapon')
      if (armed || !CONTENT.items[starter]) return { ...d, version: 5 }
      const equipped = { ...emptyEquipment(), ...(d.equipped || {}) }
      if (!equipped.left_hand) equipped.left_hand = starter
      return { ...d, version: 5, items: [...(d.items || []), starter], equipped }
    }
  },
  {
    from: 5,
    to: 6,
    up(d, context = {}) {
      // Las piedras de viaje y la niebla. Un guardado viejo conoce solo la piedra
      // de la plaza de su reino; RUNA y NOX no tienen niebla, asi que ya se ven
      // enteras, y la pradera, la cripta y los campamentos empiezan sin explorar.
      return {
        ...d,
        version: 6,
        atlas: { waystones: [homeWaystone(context.realm)], fog: {} }
      }
    }
  },
  {
    from: 6,
    to: 7,
    up(d) {
      // Las habilidades (L8) y la herreria en un solo paso: el guardado viejo
      // empieza sin rangos gastados (los puntos salen del nivel), sin nada
      // forjado y sin materiales.
      return { ...d, version: 7, forge: {}, mats: {}, skills: {} }
    }
  },
  {
    from: 7,
    to: 8,
    up(d) {
      // El Capitulo Cero: la ficha no cambia, pero el guardado puede llevar
      // hiperborea y babel al lado. Subir la version hace que un build sin el
      // capitulo rechace el archivo en vez de abrirlo en la ciudad y borrar
      // el progreso al guardar encima.
      return { ...d, version: 8 }
    }
  },
  {
    from: 8,
    to: 9,
    up(d) {
      // El grupo (lib/party.js): el guardado viejo empieza sin nadie contratado.
      return { ...d, version: 9, party: [] }
    }
  }
]

/**
 * Walk a save forward to SAVE_VERSION.
 *
 * A save with no `version` is version 0, which is what lets the chain reach
 * back past the day versioning was added. A save from the future throws instead
 * of being guessed at: refusing to open it leaves the file intact for the build
 * that can read it, while opening it half-understood would overwrite it with
 * less than it held.
 *
 * @param {object} raw
 * @param {object} [context] - lo que un paso necesita y la ficha no guarda,
 *   como el reino de la partida (`realm`)
 * @returns {object} a save at SAVE_VERSION
 * @throws {SaveError}
 */
function migrate(raw, context = {}) {
  if (!raw || typeof raw !== 'object') throw new SaveError('el guardado no se entiende')

  let data = { ...raw }
  let v = Number(data.version) || 0

  if (v > SAVE_VERSION) {
    throw new SaveError(`el guardado es version ${v} y este build llega hasta ${SAVE_VERSION}`)
  }

  while (v < SAVE_VERSION) {
    const step = MIGRATIONS.find((m) => m.from === v)
    if (!step) throw new SaveError(`no se como migrar un guardado version ${v}`)
    data = step.up(data, context || {})
    v = step.to
  }

  data.version = SAVE_VERSION
  return data
}

/**
 * Drop the equip commands that ask for something the player does not own.
 *
 * `World.readIntent` resolves items straight out of `content.js` and knows
 * nothing about an inventory, which is the right call: the arena should not
 * depend on the economy to run a fight. So ownership is enforced one step
 * earlier, here, between `run()` and `readIntent()`:
 *
 *   const { actions } = run(nodes, world.snapshot())
 *   const gated = ownedOnly(player, actions)
 *   world.readIntent(gated.actions)
 *
 * Without this the inventory is decorative, because a script can name any item
 * in the game and the world will hand it over.
 *
 * The script is re-read every tick, so a rejected line reports the same problem
 * thirty times a second. Show the latest, never append to a list.
 *
 * @param {Player} player
 * @param {{cmd: string, args: string[]}[]} actions
 * @returns {{ actions: object[], problems: string[] }}
 */
function ownedOnly(player, actions) {
  const kept = []
  const problems = []

  for (const a of actions) {
    if (a.cmd === 'equip' || a.cmd === 'equipl' || a.cmd === 'equipr') {
      const id = a.args[0]
      if (!player.owns(id)) {
        const def = good(id)
        problems.push(`no tenes ${def ? def.name : id}`)
        continue
      }
    }
    kept.push(a)
  }

  return { actions: kept, problems }
}

/**
 * A shop's window, priced against a given player.
 *
 * Everything the TUI needs to draw a row and grey out what it must, computed
 * here so that the view stays pure: no shop screen should be working out what a
 * player can afford while it is in the middle of drawing.
 *
 * @param {string} shopId
 * @param {Player} [player]
 * @returns {{ id: string, name: string, about: string, lines: object[] }|null}
 */
function browse(shopId, player) {
  const shop = shops[shopId]
  if (!shop) return null

  const lines = shop.sells.map((entry) => {
    const def = good(entry.id)
    const deal = player ? player.canBuy(entry.id, shopId) : { ok: true, reason: '' }
    const sale = player ? player.canSell(entry.id, shopId) : null
    return {
      id: entry.id,
      name: def ? def.name : entry.id,
      glyph: def ? def.glyph : '?',
      about: def ? def.about : '',
      slot: (def && def.slot) || null,
      kind: (def && def.kind) || (def && def.stack ? 'consumable' : null),
      price: entry.price,
      minLevel: entry.minLevel || 0,
      ok: deal.ok,
      reason: deal.reason,
      owned: player ? player.owns(entry.id) : false,
      stored: player ? player.stored(entry.id) : false,
      equipped: player ? player.isEquipped(entry.id) : false,
      // Lo que pagaria la tienda si se lo vendes ahora (la mitad del precio).
      sell: sale ? { ok: sale.ok, paid: sale.paid, reason: sale.reason } : null
    }
  })

  return { id: shop.id, name: shop.name, keeper: shop.keeper, about: shop.about, lines }
}

module.exports = {
  Player,
  SaveError,
  shops,
  consumables,
  ECONOMY,
  SAVE_VERSION,
  EQUIPMENT_SLOTS,
  MIGRATIONS,
  migrate,
  browse,
  ownedOnly,
  good,
  offerOf,
  reward,
  levelFor,
  xpToLeave
}
