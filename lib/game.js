/** @typedef {import('pear-interface')} */ /* global Pear, Bare */
'use strict'

/**
 * runa: the game loop.
 *
 * Two layers, and keeping them apart is the whole design. Walking is played
 * with the keyboard and doors activate on contact. Combat advances on explicit
 * input, while the strategy file decides what the character does each turn.
 *
 * bare-tui is Elm-shaped, so everything that happens arrives at `update` as a
 * message and `view` only ever renders. Nothing here does IO inside `view`.
 *
 * A third layer sits on top of walking and is optional in the strongest sense:
 * presence. Other people show up on the same map, they are drawn, and that is
 * all. Nothing about them is saved and nothing about them is agreed on, so
 * there is no state to reconcile and no failure worth recovering from. If the
 * network is missing or breaks, presence turns itself off and the game is the
 * single player game it already was.
 */

const { quit, every, key, textinput } = require('bare-tui')
const fs = require('bare-fs')

const { Walker, MAPS, TILES } = require('./map.js')
const { NOX_BUILDINGS } = require('./nox.js')
const { Player, shops, browse, consumables, EQUIPMENT_SLOTS } = require('./shop.js')
const { SLOT_COUNT } = require('./saves.js')
const { Field, Y_SCALE, WORLD_BOSS_PORTAL_CLEARANCE, vdist } = require('./field.js')
const { Dungeon } = require('./dungeon.js')
const { BossZone } = require('./boss-zone.js')
const { BarbarianCamp, standingBarbarians } = require('./barbarian-camp.js')
const { WORLD_BOSS } = require('./world-boss.js')
const {
  QUESTS,
  STORY,
  STORY_HINT,
  questState,
  questText,
  nextQuest,
  currentQuest,
  questUnlocked,
  storyStatus
} = require('./quests.js')
const render = require('./render.js')
const { t, withLanguage, normalizeLanguage } = require('./locale.js')
const { parse } = require('./script.js')
const portraits = require('./portraits.js')
const { ARENA, TPS } = require('./world.js')
const { Paseos } = require('./paseos.js')
const {
  CHOICES,
  answer,
  asides,
  choices,
  greeting,
  metFrom,
  payment,
  questStatus,
  questWords,
  talkState,
  talks
} = require('./hablar.js')
const { validarLook } = require('./cosmeticos.js')
const { CUERPOS, DE_SIEMPRE, cuerpoDe, leerCuerpo, validarCuerpo } = require('./cuerpos.js')
const {
  COMBAT_RULES,
  playTurn,
  turnLimit,
  guardLimit,
  gameTicks,
  skillBlow
} = require('./combat-rules.js')
const {
  SKILLS,
  SKILL_IDS,
  ACTIVE_IDS,
  MAX_RANK,
  rankOf,
  canLearn,
  respecCost,
  windHeal,
  activeName,
  familyOf,
  effectText,
  quickPct
} = require('./skills.js')
const {
  MATERIALS,
  MATERIAL_IDS,
  EVENT_MATS,
  TEMPERS,
  TEMPER_IDS,
  MAX_PLUS,
  forgedItem,
  forgeLabel,
  entryOf,
  matsText,
  isWeapon,
  temperBlock
} = require('./forge.js')
const { Duel, DuelCombat } = require('./duel.js')
const party = require('./party.js')
const { ADVENTURERS, BUSY } = require('./aventureros.js')
const { WalletSession } = require('./wallet.js')
// La apuesta de un duelo (lib/stake.js): sin la cadena, los duelos de siempre.
let Stakes = null
try {
  Stakes = require('./stake.js').Stakes
} catch {
  Stakes = require('./stake-off.js').Stakes
}
// El contrato de duelos desplegado en testnet y su red (docs/wallet.md).
const STELLAR_TESTNET = require('./stellar-testnet.json')
// Para quien no tiene wallet: la extension y el Lab, que fondea con Friendbot.
const STELLAR_TX = 'https://stellar.expert/explorer/testnet/tx/'
const WALLET_GUIDE = {
  freighter: 'https://www.freighter.app',
  lab: 'https://lab.stellar.org/account/create'
}
const {
  WAYSTONES,
  TRAVEL_FEE,
  homeWaystone,
  nearWaystone,
  waystoneById,
  travelBlocked,
  travelCheck
} = require('./discovery.js')
const CONTENT = require('./content.js')
// Capitulo Cero (Tripothon S1.5): Hiperborea y la torre de babel.
const chapterZero = require('./chapter-zero/index.js')
const sur = require('./sur/index.js')
const norte = require('./norte/index.js')

/**
 * The swarm, if there is one.
 *
 * Required behind a guard because playing alone is the common case, not the
 * degraded one: net.js may not be installed, and it may fail to load when a
 * dependency is missing. Either way this require is the only place that has to
 * know, and everything below is written to work with `Presence` being null.
 */
let Presence = null
try {
  Presence = require('./net.js').Presence || null
} catch {
  Presence = null
}

/**
 * La cadena, si es que hay.
 *
 * Detras del mismo guardia que la presencia y por el mismo motivo: arrastra
 * criptografia empaquetada que en algun build podria no estar. Jugar sin cadena
 * es el caso comun, no el degradado, y todo lo de abajo esta escrito para que
 * `Chain` sea null sin que nada se entere.
 */
let Chain = null
try {
  Chain = require('./stellar.js').Chain || null
} catch {
  Chain = null
}

/**
 * La version sin wallet (la de Steam, ver scripts/build-juego.js) recibe un
 * stellar.js que dice `disabled`: la pantalla de la V queda solo para el PvP,
 * sin vincular direcciones ni nombrar la red.
 */
let WALLET = true
try {
  WALLET = !require('./stellar.js').disabled
} catch {
  WALLET = true
}

/** Simulation rate. Rendering follows the same clock; at this size it is cheap. */
const TICK_MS = 1000 / 15

/**
 * Ticks del mundo que resolvia cada tecla con el turno fijo de antes. Con
 * COMBAT_RULES.turnUntilBlow (L3) el turno corre hasta el proximo golpe.
 */
const COMBAT_TURN_TICKS = COMBAT_RULES.turnTicks

/**
 * Las teclas de las acciones de la pelea ademas de atacar (L2, L4, L5) y las
 * tres activas (L8): la tecnica del arma, el golpe de escudo y el segundo
 * aliento.
 */
const COMBAT_KEYS = Object.freeze({
  potion: 'p',
  guard: 'g',
  retreat: 'b',
  tech: '1',
  bash: '2',
  wind: '3'
})

/** La tecla que abre la pantalla de habilidades, fuera de la pelea. */
const SKILLS_KEY = 'c'

/** La tecla del grupo: contratar, ver y despedir al companero (lib/party.js). */
const PARTY_KEY = 'u'

/** El bote al capitulo del sur (lib/sur), si la partida lo tiene prendido. */
const BOAT_KEY = 'b'
/** El camino al capitulo del norte (lib/norte), si la partida lo tiene prendido. */
const ROAD_KEY = 'n'

/** Hablar con quien atiende, dentro de su tienda o de su herreria. */
const TALK_KEY = 'p'
/** Las celdas que el companero va detras del heroe. */
const FOLLOW = 5

/** Los herreros que reasignan las habilidades: Sira en RUNA y Theryn en NOX. */
const RESPEC_SMITHS = Object.freeze(['sira', 'nox-smith'])

/** Las pestanas de la herreria (Sira y Theryn), en orden. */
const SMITHY_TABS = Object.freeze(['mejorar', 'templar', 'desguazar'])

/**
 * Lo forjado de los items que se anuncian en un duelo, por id: solo los que
 * tienen algo. Los items ya vienen resueltos (Player.item).
 * @param {object[]} items
 * @returns {object}
 */
function duelForge(items) {
  const out = {}
  for (const item of items) {
    if (item.plus || item.temper) {
      out[item.id] = { plus: item.plus || 0, temper: item.temper || null }
    }
  }
  return out
}

/**
 * El arma que anuncia un rival en su desafio, con lo forjado: "espada +3
 * rapida". '' si no anuncia ninguna.
 * @param {object} stats las de lib/net.js duelStats
 * @returns {string}
 */
function duelGearLabel(stats) {
  const ids = (stats && Array.isArray(stats.items) && stats.items) || []
  const id = ids.find((one) => CONTENT.items[one] && CONTENT.items[one].kind === 'weapon')
  if (!id) return ''
  return forgeLabel(CONTENT.items[id].name, stats.forge && stats.forge[id])
}

/** Where the player's strategy lives. */
const SCRIPT_PATH = 'script.txt'

const LEGACY_DEFAULT_SCRIPT = [
  '// tu estrategia. se relee sola mientras peleas.',
  '// probá cambiarla en medio de una pelea y mirá qué pasa.',
  '',
  '?hp < 8',
  ' use potion',
  ':?foe.dist >= 5',
  ' equip crossbow',
  ':',
  ' equip sword',
  ''
].join('\n')

const DEFAULT_SCRIPT = [
  '// tu estrategia. se relee sola mientras peleas.',
  '// el combate usa el arma que equipaste con I.',
  '// agrega "equip ..." solo si queres cambiar a otro objeto que poseas.',
  '',
  '?hp < 8',
  ' use potion',
  ''
].join('\n')

/** Recognise and migrate the strategy shipped before equipped gear won. */
function isLegacyDefaultScript(source) {
  const commands = String(source || '')
    .split(/\r?\n/)
    .map((line) => line.split('//')[0].trim())
    .filter(Boolean)
  const legacyCommands = LEGACY_DEFAULT_SCRIPT.split(/\r?\n/)
    .map((line) => line.split('//')[0].trim())
    .filter(Boolean)
  return JSON.stringify(commands) === JSON.stringify(legacyCommands)
}

/** Shown to other players when nobody picked a name. */
const DEFAULT_NAME = 'viajero'

/**
 * The map announced while the player is off in the field.
 *
 * Presence only ever talks about a map and a position, so leaving town has to
 * be said in that language: announce a map nobody draws and you are off every
 * other player's screen without inventing a message for it.
 */
const AWAY_MAP = 'field'

/** Las regiones que entiende un mapa o un listado de jugadores (ver net.regionOf). */
const REGIONS = new Set(['town', 'field', 'crypt', 'camp', 'boss'])

/** Fuera de la ciudad la posicion sale con el paso del campo, a 4 Hz como mucho. */
const AWAY_ANNOUNCE_MS = 250

/** Volver a desafiar al mismo jugador espera esto. */
const CHALLENGE_COOLDOWN_MS = 20000

/** Desafios entrantes de un mismo jugador que se aceptan por minuto. */
const CHALLENGES_PER_MINUTE = 3
const CHALLENGE_WINDOW_MS = 60000

/**
 * El mapa que se anuncia desde una zona fuera de la ciudad: la pradera es
 * `field`, cada piso de la cripta `crypt<piso>`, cada asentamiento
 * `camp-<id>` y la zona del Coloso `boss`. Nadie los dibuja en la ciudad, asi
 * que salir sigue sacando al jugador del mapa de los demas, pero ahora un
 * minimapa o un listado saben a donde fue.
 *
 * @param {object} field
 * @returns {string}
 */
function awayMapId(field) {
  if (!field) return AWAY_MAP
  if (field.mode === 'boss') return 'boss'
  if (chapterZero.owns(field)) return chapterZero.mapId(field)
  if (sur.owns(field)) return 'sur'
  if (norte.owns(field)) return 'norte-' + field.place
  if (field.mode === 'dungeon') return 'crypt' + (Math.floor(Number(field.floor)) || 1)
  if (field.mode === 'barbarian-camp' && field.camp && field.camp.id) return 'camp-' + field.camp.id
  return AWAY_MAP
}

/** How many arrivals may pile up between two ticks before the oldest drop. */
const QUEUE_MAX = 20

/**
 * Duel traffic waits in a deeper queue. The host orders one step per tick and a
 * dropped step can never be replayed, so a slow tick must not thin it out.
 */
const DUEL_QUEUE_MAX = 512

/**
 * Guest ticks without an ordered step before the duel is called off: as long
 * as presence waits before it forgets a silent peer (three seconds, 45 ticks,
 * unless the presence says otherwise; the browser one waits longer). It only
 * ends a duel; the host's steps stay the only clock that moves one forward.
 */
const DUEL_SILENCE_TICKS = 45

/** Drawn for another player when they do not offer a glyph of their own. */
const OTHER_GLYPH = 'o'

/** Persistent terminal button used to open the controls overlay. */
const CONTROLS_BUTTON = '[? CONTROLES]'
const INVENTORY_BUTTON = '[I INVENTARIO]'
const INVENTORY_CLOSE_BUTTON = '[I / ESC CERRAR]'

/**
 * La barra de carga de la terminal: la recarga como una barrita de texto, llena
 * cuando el golpe esta listo ([######]).
 * @param {{ left: number, max: number }} charge
 * @returns {string}
 */
function chargeBar(charge) {
  const max = Math.max(1, Number(charge && charge.max) || 1)
  const left = Math.max(0, Math.min(max, Number(charge && charge.left) || 0))
  return render.bar(max - left, max, CHARGE_BAR_CELLS + 2, { empty: '.' })
}

/** Las celdas de la barra de carga de la terminal, entre los corchetes. */
const CHARGE_BAR_CELLS = 6

/**
 * El companero en el cartel de la pelea: su vida y, con un `<`, si el proximo golpe
 * del monstruo es para el (World.target).
 * @param {object} world
 * @returns {string}
 */
function allyCaption(world) {
  const { ally } = world
  if (!ally) return ''
  const mark = world.target() === 'ally' ? ' <' : ''
  return ` | ${ally.name} ${Math.max(0, Math.ceil(ally.hp))}/${ally.base.hp}${mark}`
}

const SHOP_KEYS = 'arriba/abajo elegir | enter comprar/equipar | x quitar | v vender | esc salir'
const SHOP_KEYS_SHORT = 'enter comprar/equipar | v vender | esc salir'
const TALK_FOOTER = 'arriba/abajo elegir | enter decir | esc irse'

/**
 * Enter apretado se repite solo, y la terminal no avisa que es repeticion. En una charla,
 * otro Enter antes de este tiempo no cuenta: el sistema que mas tarda en empezar a
 * repetir espera 660 ms. Asi nadie acepta una mision por dejar el dedo.
 */
const HELD_MS = 700

function controlsFooter(text) {
  return `${CONTROLS_BUTTON} | ${text}`
}

/**
 * El primer pie que entra entero en `width` columnas, ya traducido (el pie se
 * dibuja con un espacio adelante). Si ninguno entra, el ultimo, que es el mas
 * corto y el que se recorta.
 * @param {number} width
 * @param {string[]} options del mas completo al mas corto
 * @returns {string}
 */
function fitFooter(width, options) {
  const room = Math.max(0, (Number(width) || 0) - 1)
  return options.find((text) => t(text).length <= room) || options[options.length - 1]
}

function gameplayFooter(text) {
  return `${INVENTORY_BUTTON} ${CONTROLS_BUTTON} | ${text}`
}

function inventoryFooter(text) {
  return `${INVENTORY_CLOSE_BUTTON} ${CONTROLS_BUTTON} | ${text}`
}

const REALMS = Object.freeze([
  Object.freeze({ id: 'runa', name: 'RUNA', about: 'reino del alba', mapId: 'city' }),
  Object.freeze({ id: 'nox', name: 'NOX', about: 'reino enemigo', mapId: 'nox' })
])

function normalizeRealm(value) {
  const id = String(value || '').toLowerCase()
  return REALMS.some((realm) => realm.id === id) ? id : 'runa'
}

function realmDefinition(value) {
  const id = normalizeRealm(value)
  return REALMS.find((realm) => realm.id === id) || REALMS[0]
}

/**
 * Cut a name down to something a pane can draw.
 *
 * Names come off the wire, which makes them the one string in this file that
 * is not ours. The screen is ASCII only, so anything outside it is dropped
 * rather than replaced: a name of question marks is worse than a short name.
 *
 * @param {string} raw
 * @returns {string}
 */
function cleanName(raw) {
  let out = ''
  for (const ch of String(raw === null || raw === undefined ? '' : raw)) {
    const cp = ch.codePointAt(0)
    if (cp >= 32 && cp <= 126) out += ch
    if (out.length >= 16) break
  }
  out = out.trim()
  return out || DEFAULT_NAME
}

function nameInitial(raw) {
  const match = cleanName(raw).match(/[A-Za-z0-9]/)
  return match ? match[0].toUpperCase() : 'V'
}

function clampNumber(value, lo, hi) {
  const number = Math.floor(Number(value))
  if (!Number.isFinite(number)) return lo
  return number < lo ? lo : number > hi ? hi : number
}

/** Where a resident stands, by id, so a quest tracker can point back to them. */
function findNpc(id) {
  for (const map of Object.values(MAPS)) {
    const npc = ((map && map.npcs) || []).find((candidate) => candidate.id === id)
    if (npc) return { id: npc.id, name: npc.name, map: map.id, x: npc.x, y: npc.y }
  }
  return null
}

function barbarianProgress(raw = {}) {
  const cleared = Array.isArray(raw.cleared) ? [...new Set(raw.cleared.map(String))] : []
  const camps = {}
  if (raw.camps && typeof raw.camps === 'object') {
    for (const [id, state] of Object.entries(raw.camps)) {
      camps[String(id)] = state && typeof state === 'object' ? { ...state } : {}
    }
  }
  return { cleared, camps }
}

function emptySlots() {
  return Array.from({ length: SLOT_COUNT }, (_, index) => ({
    slot: index + 1,
    empty: true,
    corrupt: false
  }))
}

/**
 * One printable character for another player.
 *
 * Space is excluded on purpose: an actor drawn as a space is an actor that is
 * not drawn at all, and a peer should not be able to make itself invisible.
 *
 * @param {string} [raw]
 * @returns {string}
 */
function cleanGlyph(raw) {
  const ch = String(raw === null || raw === undefined ? '' : raw)[0]
  if (!ch) return OTHER_GLYPH
  const cp = ch.codePointAt(0)
  return cp >= 33 && cp <= 126 ? ch : OTHER_GLYPH
}

/**
 * Read the command line, which under Bare hangs off the Bare global because
 * there is no process to ask.
 *
 * @returns {{ name: string|null, solo: boolean, language: string|null }}
 */
function argFlags() {
  let argv = []
  try {
    argv = (typeof Bare !== 'undefined' && Bare.argv) || []
  } catch {
    argv = []
  }

  let name = null
  let solo = false
  let language = null
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i])
    if (a === '--solo' || a === '--no-presence') solo = true
    else if (a === '--name' && i + 1 < argv.length) name = String(argv[++i])
    else if (a.slice(0, 7) === '--name=') name = a.slice(7)
    else if (a === '--lang' && i + 1 < argv.length) language = String(argv[++i])
    else if (a.slice(0, 7) === '--lang=') language = a.slice(7)
  }
  return { name, solo, language }
}

/**
 * A default nobody has to type, with enough tail on it that two people who
 * never picked a name are still two people in the log.
 *
 * @returns {string}
 */
function anonName() {
  const tail = Math.floor(Math.random() * 46656).toString(36)
  return DEFAULT_NAME + '-' + ('000' + tail).slice(-3)
}

/**
 * Lo que distingue a una partida de otra con el mismo nombre (lib/saves.js lo
 * compara antes de pisar una ranura). No es secreto ni unico en el mundo: solo
 * tiene que no repetirse entre dos partidas del mismo navegador.
 *
 * @returns {string}
 */
function newHeroId() {
  const part = () => Math.floor(Math.random() * 2176782336).toString(36)
  return Date.now().toString(36) + '-' + part() + part()
}

const tick = every(TICK_MS, () => ({ type: 'tick' }))

class Runa {
  /**
   * @param {object} [opts]
   * @param {string} [opts.name] - what other players see
   * @param {boolean} [opts.presence] - false plays alone no matter what
   * @param {object} [opts.saves] - persistent slot store
   * @param {boolean} [opts.sur] - trae el capitulo del sur (docs/sur.md)
   * @param {boolean} [opts.norte] - trae el del norte (docs/norte.md)
   */
  constructor(opts = {}) {
    this.width = 80
    this.height = 24

    this.walker = new Walker('city')
    this.dungeonReturn = null
    this.castleReturn = null
    this.player = new Player()
    this.field = null
    this.meadowField = null
    this.meadowReturn = null
    this.dungeonState = null
    this.worldBossState = null
    this.barbarianState = barbarianProgress()
    this.chapterZero = chapterZero.emptyState()
    this.chapterZeroReturn = null
    this.sur = sur.emptyState()
    this.surEnabled = false
    /** La pantalla de fuentes del capitulo del sur (lib/sur/relato.js): `{ offset }` o null. */
    this.surPage = null
    this.norte = norte.emptyState()
    this.norteEnabled = false
    /** Elegir el lugar del norte o leer sus fuentes (lib/norte/index.js `page`), o null. */
    this.nortePage = null
    this.duel = null
    this.duelCombat = null
    this.lastDuelResult = null
    this.duelInvite = null
    this.duelNetwork = null
    this.duelMessages = []
    this.shop = null
    this.cursor = 0
    this.inventoryOpen = false
    this.inventoryHome = false
    this.inventoryTab = 'carried'
    this.inventoryCursor = 0
    this.rankingOpen = false
    this.rankingPlace = null
    this.rankingTab = 'level'
    this.travelOpen = false
    this.travelCursor = 0
    /** La pantalla de habilidades (tecla c): abierta, la fila y si x pide confirmar. */
    this.skillsOpen = false
    this.skillsCursor = 0
    this.skillsConfirm = false
    /**
     * La herreria de Sira o Theryn: `{ id, name, tier }` o null. La pestana
     * (SMITHY_TABS), la fila, el temple propuesto ('' es sin temple, null el de
     * siempre) y si la x de desguazar pide confirmar.
     */
    this.smithy = null
    this.smithyTab = 0
    this.smithyCursor = 0
    this.smithyTemper = null
    this.smithyConfirm = false
    /**
     * El grupo (tecla u): abierto, la fila y que espera confirmar ('hire:dara',
     * 'dismiss' o ''). `trail` son las ultimas celdas del heroe, para el que lo
     * sigue: nunca se guarda.
     */
    this.partyOpen = false
    this.partyCursor = 0
    this.partyConfirm = ''
    this.trail = []
    /** La charla abierta (openTalk), o null. No se guarda. */
    this.talk = null
    /** Lo ultimo que dijo el que se contrata o se va: { id, name, text, n }. */
    this.partySaid = null
    /**
     * La ultima caida del heroe: { at, gold, potions }, o null. `at` es donde desperto
     * (church, waystone, floor), `gold` lo que perdio y `potions` las que gasto en esa
     * pelea. La pagina lo cuenta en su cartel. No se guarda.
     */
    this.lastFall = null
    /** La ultima celda que ya despejo la niebla: explore() no repite el trabajo. */
    this.exploredAt = ''
    this.controlsOpen = false
    this.animationTick = 0
    this.quests = questState()
    this.meetAgain()
    this.title = true
    this.naming = false
    this.nameError = ''
    this.realm = 'runa'
    this.realmCursor = 0
    // Como se ve el heroe para los demas (lib/cosmeticos.js): lo pone la pagina
    // con setLook desde lo equipado en el armario. No entra en la partida.
    this.look = {}
    // El cuerpo del heroe (lib/cuerpos.js), que se elige al empezar y se cambia
    // cuando se quiera. Este si va en la partida.
    this.cuerpo = DE_SIEMPRE
    this.saves = opts.saves || null
    this.slots = emptySlots()
    this.menuPage = 'main'
    this.menuCursor = 0
    this.slotCursor = 0
    this.activeSlot = null
    this.pendingSlot = null
    this.namingReturnPage = 'main'
    this.replacing = ''
    this.menuMessage = ''
    this.saveFailure = ''
    // Otra pestana o ventana guardo esta ranura: desde aca ya no se autoguarda
    // (lib/saves.js SaveConflictError, y en la pagina el evento storage).
    this.saveLocked = false
    // Dos wallets en la pagina: Freighter (devuelve el XDR firmado) y Cosmos por
    // SEP-7 (firma y envia ella misma). Ver docs/wallet.md.
    this.wallet = new WalletSession({ signer: opts.walletSigner, external: opts.walletExternal })
    this.walletOpen = false
    this.walletEditing = false
    this.walletError = ''
    // Conectando la wallet externa (Freighter en la pagina) y la guia para crear
    // una cuenta de testnet.
    this.walletBusy = false
    this.walletGuide = false
    // Que se vincula con el campo abierto: 'cosmos' o null (direccion a mano).
    this.walletLinking = null
    this.walletInput = textinput.create({ value: '', placeholder: 'G...', charLimit: 56 })
    // Las apuestas de los duelos (lib/stake.js), siempre en testnet.
    this.bets = new Stakes(this, opts.stakes)

    this.log = []
    this.seen = new Set()
    this.encounter = null
    /** What the field rolled for the kill being settled this tick. */
    this.earned = null
    this.pending = null
    this.scriptSource = ''
    this.scriptMtime = 0
    this.scriptErrors = []

    // Presence is built here and started in init(). A constructor that opens a
    // socket is a class that cannot be built in a test, and every test in this
    // repo builds a Runa.
    const args = argFlags()
    this.surEnabled = sur.AVAILABLE && opts.sur === true
    if (this.surEnabled) sur.prepare()
    this.norteEnabled = norte.AVAILABLE && opts.norte === true
    if (this.norteEnabled) norte.prepare()
    this.language = normalizeLanguage(opts.language || args.language)
    const requestedName = opts.name || args.name || ''
    this.requestedName = requestedName
    this.name = cleanName(requestedName || anonName())
    // '' hasta que empiece una partida nueva o se cargue una que lo tenga.
    this.heroId = ''
    this.nameInput = textinput
      .create({
        value: requestedName,
        placeholder: this.language === 'en' ? 'your name' : 'tu nombre',
        charLimit: 16
      })
      .focus()
    this.online = opts.presence !== false && args.solo === false && Presence !== null
    this.presence = null
    this.presenceStarted = false
    this.arrivals = []
    // El reloj de la red (anuncios y desafios), para que las pruebas lo muevan.
    this.now = typeof opts.now === 'function' ? opts.now : Date.now
    // Cuando fue el ultimo Enter: ver HELD_MS.
    this.enterAt = -Infinity
    // Donde anda cada vecino (lib/paseos.js): sale de la hora, no se guarda.
    this.paseos = new Paseos()
    this.awayAnnouncedAt = -Infinity
    /** @type {Map<string, number>} cuando se desafio por ultima vez a cada peer */
    this.challengedAt = new Map()
    /** @type {Map<string, number[]>} los desafios recibidos de cada peer en el ultimo minuto */
    this.challengesIn = new Map()

    // La semilla del dia. Se pide una sola vez al entrar y no se espera nunca:
    // hasta que llegue, el campo se siembra con lo local.
    this.chain = Chain ? new Chain() : null
    this.daySeed = null
    this.dayNumber = null

    if (this.online) {
      try {
        this.attachPresence(new Presence({ name: this.name }))
      } catch {
        this.dropPresence()
      }
    }

    this.refreshSlots()
    this.loadScript(true)
  }

  // -------------------------------------------------------------------------

  /** Wire all network events through queues owned by the update loop. */
  attachPresence(presence) {
    this.presence = presence
    if (presence && typeof presence.setLook === 'function') presence.setLook(this.look)
    if (presence && typeof presence.setCuerpo === 'function') presence.setCuerpo(this.cuerpo)
    if (!presence || typeof presence.on !== 'function') return presence
    // A presence that was replaced or stopped may still have news in flight;
    // only the attached one speaks for this game.
    const current = () => this.presence === presence
    presence.on('join', (who) => current() && this.noteLater('llego ' + cleanName(who)))
    presence.on('leave', (who) => current() && this.noteLater('se fue ' + cleanName(who)))
    presence.on('full', () => current() && this.noteLater('la sala esta llena'))
    presence.on('duel', (message) => {
      if (!current()) return
      this.duelMessages.push(message)
      if (this.duelMessages.length > DUEL_QUEUE_MAX) this.duelMessages.shift()
    })
    presence.on('peer-leave', (peer) => {
      if (!current()) return
      this.duelMessages.push({ kind: 'peer-leave', ...peer })
      if (this.duelMessages.length > DUEL_QUEUE_MAX) this.duelMessages.shift()
    })
    return presence
  }

  /**
   * Read the strategy file if it changed.
   *
   * Polling a stat is deliberate: file watching under Bare is one more thing
   * that can behave differently per platform, and at 15 ticks a second a stat
   * costs nothing. Re-reading on every tick would be the wasteful version.
   *
   * @param {boolean} [force]
   * @returns {boolean} whether it reloaded
   */
  loadScript(force = false) {
    let stat = null
    try {
      stat = fs.statSync(SCRIPT_PATH)
    } catch {
      if (force) {
        try {
          fs.writeFileSync(SCRIPT_PATH, DEFAULT_SCRIPT)
          stat = fs.statSync(SCRIPT_PATH)
        } catch {
          return false
        }
      } else {
        return false
      }
    }

    const mtime = stat.mtimeMs || (stat.mtime && stat.mtime.getTime()) || 0
    if (!force && mtime === this.scriptMtime) return false
    this.scriptMtime = mtime

    try {
      this.scriptSource = fs.readFileSync(SCRIPT_PATH, 'utf8')
      if (isLegacyDefaultScript(this.scriptSource)) {
        this.scriptSource = DEFAULT_SCRIPT
        fs.writeFileSync(SCRIPT_PATH, this.scriptSource)
        stat = fs.statSync(SCRIPT_PATH)
        this.scriptMtime = stat.mtimeMs || (stat.mtime && stat.mtime.getTime()) || 0
      }
    } catch {
      return false
    }

    const { errors } = parse(this.scriptSource)
    this.scriptErrors = errors
    if (errors.length) {
      this.say(`script: ${errors[0].message} (linea ${errors[0].line})`)
    } else {
      // Both paths say it now. The guard used to silence exactly the wrong one:
      // the automatic reload nobody asked for announced itself, and pressing
      // `r` on purpose did its work in complete silence, which is
      // indistinguishable from a key that does nothing.
      this.say('script recargado')
    }
    if (this.field) this.field.setScript(this.scriptSource)
    return true
  }

  /**
   * News from the updater, shown as something that happened in the world.
   *
   * An update landing is not maintenance chatter here, it is the premise: the
   * content is data, so a new release can change what lives in the field while
   * someone is already playing.
   *
   * @param {string} text
   */
  world(text) {
    this.say(text)
  }

  /** @param {string} text */
  say(text) {
    this.log.push(text)
    if (this.log.length > 40) this.log.shift()
  }

  /**
   * Una ayuda que no cambia nada ("aca no hay nada", una pared): apretar otra vez
   * no la repite. Los golpes van por say(): dos iguales seguidos son dos golpes.
   * @param {string} text
   */
  hint(text) {
    if (this.log[this.log.length - 1] !== text) this.say(text)
  }

  /**
   * Que decirle a quien ataca al aire en el campo: que se acerque a un monstruo,
   * o donde esta el Coloso si lo esta buscando y no tiene ninguno cerca.
   */
  strikeHint() {
    const field = this.field
    const quest = QUESTS.colossus_awakening
    const state = this.quests[quest.id]
    const hunting =
      field.mode === 'field' && state && state.status === 'active' && state.progress < quest.count
    const near = (foe) =>
      !foe.dead && vdist(foe.x, foe.y, field.player.x, field.player.y) <= field.zone.aggro
    if (hunting && !field.foes.some(near)) {
      return 'el Coloso esta al otro lado del portal O, al norte del yermo'
    }
    return 'acercate a un monstruo para entrar en combate'
  }

  // -------------------------------------------------------------------------

  /**
   * Park a line from the swarm until the next tick.
   *
   * Join and leave fire whenever the network feels like it, which includes the
   * middle of a render. `view` has to stay pure, so nothing arriving from
   * outside is allowed to touch the log on the spot: it waits in a queue that
   * the tick drains, where every other mutation in this class already happens.
   *
   * @param {string} text
   */
  noteLater(text) {
    this.arrivals.push(text)
    // Ten people joining at once must not grow a queue without bound.
    if (this.arrivals.length > QUEUE_MAX) this.arrivals.shift()
  }

  /** Move whatever the swarm parked into the log. Called from the tick only. */
  drainArrivals() {
    if (this.arrivals.length === 0) return
    const queued = this.arrivals
    this.arrivals = []
    for (const text of queued) this.say(text)
  }

  /**
   * Join the swarm. Called from init(), never from the constructor.
   *
   * @returns {boolean} whether presence came up
   */
  /**
   * Con que numero se dibuja el campo.
   *
   * Con la semilla del dia si llego, y si no con algo derivado del jugador. Lo
   * segundo no es un capricho: sin eso el campo sale siempre identico, que es
   * justo lo que reporta la issue #3.
   */
  fieldSeed() {
    if (this.daySeed !== null) return this.daySeed
    const xp = this.player ? this.player.xp || 0 : 0
    const gold = this.player ? this.player.gold || 0 : 0
    return (Math.imul(xp + 1, 2654435761) ^ Math.imul(gold + 1, 40503)) >>> 0
  }

  /**
   * Pedirle a la cadena la semilla del dia.
   *
   * No devuelve nada y nadie la espera. El campo de hoy es el mismo para todos
   * los que jueguen hoy, y eso es lo unico que la cadena aporta aca: un numero
   * publico que ningun jugador y ningun dueno puede mover. Si no hay linea, el
   * campo se siembra con lo local y el juego no cambia en nada mas.
   */
  startChain() {
    if (!this.chain || !this.chain.available) return
    this.chain
      .dailySeed()
      .then((d) => {
        if (!d) return
        this.daySeed = d.seed
        this.dayNumber = d.day
        this.noteLater('el campo de hoy es el dia ' + d.day + ', igual para todos')
      })
      .catch(() => {})
  }

  startPresence() {
    if (!this.presence || this.presenceStarted) return this.presenceStarted
    try {
      this.presence.start()
      this.presenceStarted = true
      // Greet first, announce second. If the very first announcement is the
      // thing that fails, its line has to read after the greeting, not before.
      this.say('sos ' + this.name + ', mirando quien mas anda por el pueblo')
      this.announce()
      return true
    } catch {
      this.dropPresence()
      this.say('sin red, caminas solo')
      return false
    }
  }

  /** Leave the swarm. Safe to call on a game that never had one. */
  stopPresence() {
    const p = this.presence
    this.dropPresence()
    if (!p) return
    try {
      p.stop()
    } catch {
      // Leaving is best effort. The process is on its way out either way.
    }
  }

  /**
   * Forget the network and go back to being a single player game.
   *
   * There is nothing to salvage when presence breaks, because presence never
   * held anything: no score, no inventory, no position anyone else needs. So
   * it is dropped whole rather than retried.
   */
  dropPresence() {
    // Leaving with a duel open gives it up: this side takes the loss and says
    // so on the way out, so the one who stays is the one who wins.
    if (this.duelNetwork && this.duel) this.concedeDuel()
    this.presence = null
    this.presenceStarted = false
    this.online = false
    this.arrivals = []
    this.duelMessages = []
    const invite = this.duelInvite
    this.duelInvite = null
    this.bets.left(invite)
  }

  /**
   * Say where we are, if anyone is listening.
   *
   * Sent after something moves the walker rather than on every tick: the
   * position only changes on a key, and repeating it fifteen times a second is
   * traffic that carries no news.
   */
  announce() {
    if (!this.presence || !this.presenceStarted) return
    // Salir de la ciudad saca al jugador del mapa de los demas, y lo que se
    // publica es la region y la posicion de verdad: la del campo, no la
    // ultima casilla de la ciudad.
    const away = this.field && this.field.player
    const mapId = this.field ? awayMapId(this.field) : this.walker.mapId
    const x = away ? away.x : this.walker.x
    const y = away ? away.y : this.walker.y
    try {
      const stats = this.player.snapshot()
      this.presence.update(mapId, x, y, {
        level: stats.level,
        wins: (stats.pvp && stats.pvp.wins) || 0,
        losses: (stats.pvp && stats.pvp.losses) || 0,
        look: this.look,
        cuerpo: this.cuerpo
      })
    } catch {
      this.dropPresence()
      this.say('se corto la red, seguis solo')
    }
  }

  /**
   * Lo que se pone el heroe (ids de lib/cosmeticos.js por ranura). Solo se ve:
   * no toca la partida ni el combate. Sale en el proximo latido.
   *
   * @param {object} look
   */
  setLook(look) {
    this.look = validarLook(look)
    if (this.presence && typeof this.presence.setLook === 'function') {
      try {
        this.presence.setLook(this.look)
      } catch {}
    }
  }

  /**
   * Cambia el cuerpo del heroe (el texto de lib/cuerpos.js). Es como se ve: el
   * combate no lo lee. Queda en la partida y sale en el proximo latido.
   *
   * @param {string} text
   */
  setCuerpo(text) {
    this.cuerpo = validarCuerpo(text)
    if (this.presence && typeof this.presence.setCuerpo === 'function') {
      try {
        this.presence.setCuerpo(this.cuerpo)
      } catch {}
    }
    return this.cuerpo
  }

  /** El cuerpo del heroe para mostrarlo: { id, nombre, nota } en el idioma del juego. */
  cuerpoFicha() {
    const { id, nombre, nota } = cuerpoDe(leerCuerpo(this.cuerpo).id)
    const lang = normalizeLanguage(this.language)
    return { id, nombre: nombre[lang], nota: nota[lang] }
  }

  /** En la partida nueva: el cuerpo de al lado, con sus colores de fabrica. */
  turnCuerpo(step) {
    const at = CUERPOS.findIndex((one) => one.id === leerCuerpo(this.cuerpo).id)
    this.setCuerpo(CUERPOS[(at + step + CUERPOS.length) % CUERPOS.length].id)
  }

  /** El anuncio desde el paso del campo, a AWAY_ANNOUNCE_MS como mucho. */
  announceAway() {
    if (!this.field || !this.presence || !this.presenceStarted) return false
    const now = this.now()
    if (now - this.awayAnnouncedAt < AWAY_ANNOUNCE_MS && now >= this.awayAnnouncedAt) return false
    this.awayAnnouncedAt = now
    this.announce()
    return true
  }

  /**
   * The other players standing on the map about to be drawn.
   *
   * Called from `view`, so it reads and does nothing else: it does not start,
   * stop or repair anything, and a bad read is an empty town for one frame,
   * which is what a single player sees anyway. Everything is checked again
   * here because these coordinates came off the wire and land in a pane.
   *
   * @param {string} mapId
   * @returns {Array<{x: number, y: number, glyph: string, name: string}>}
   */
  others(mapId) {
    if (!this.presence) return []

    let list = null
    try {
      list = this.presence.others(mapId)
    } catch {
      return []
    }

    const out = []
    for (const o of list || []) {
      if (!o) continue
      const x = Math.round(Number(o.x))
      const y = Math.round(Number(o.y))
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      out.push({
        id: String(o.id || ''),
        mapId: typeof o.mapId === 'string' ? o.mapId : '',
        region: REGIONS.has(o.region) ? o.region : 'town',
        x,
        y,
        glyph: cleanGlyph(o.glyph),
        name: cleanName(o.name),
        level: clampNumber(o.level, 1, 999),
        wins: clampNumber(o.wins, 0, 0x7fffffff),
        losses: clampNumber(o.losses, 0, 0x7fffffff),
        // La pose para la pagina 3D (net.cleanPose), ya limpia: {} sin ella.
        pose: o.pose && typeof o.pose === 'object' ? { ...o.pose } : {},
        look: validarLook(o.look),
        cuerpo: validarCuerpo(o.cuerpo)
      })
    }
    return out
  }

  /**
   * Whoever an `e` would talk to in the open country: a guide or one of the
   * adventurers of lib/patrullas.js. Null in a fight.
   */
  fieldPerson() {
    const field = this.field
    if (!field || field.combat || !field.player || typeof field.personNear !== 'function') {
      return null
    }
    if (field.mode !== 'field' && !field.interactive) return null
    return field.personNear(field.player.x, field.player.y)
  }

  /** The residents of this town where they are right now. */
  residents() {
    // Lo que ya paso en esta partida: de eso no hablan mas entre ellos.
    return this.paseos.residents(MAPS[this.walker.mapId], this.now(), {
      colossus: this.worldBossDown(),
      hunt: questStatus(QUESTS.mosquito_hunt, this.quests) === 'done'
    })
  }

  /** La gente de un campo con el companero, para la terminal. */
  withCompanion(people) {
    const mate = this.companion()
    if (!mate) return people
    const world = this.field && this.field.combat && this.field.combat.world
    const swings = world ? world.log.filter((line) => line.by === 'ally').length : 0
    const fight = world && world.ally && world.ally.alive ? { swings } : null
    return [...(people || []), { ...mate, kind: 'adventurer', fight }]
  }

  /** El companero en un mapa de la terminal, como un actor mas. */
  companionActor() {
    const mate = this.companion()
    if (!mate || this.trail.length < 2) return []
    const sprite = render.adventurerArt(mate)
    return [{ ...mate, sprite, anchorY: sprite.length - 1, color: 'green' }]
  }

  /** What two residents say to each other within earshot, or null. */
  overheard() {
    const patrols = this.field && this.field.patrols
    if (this.field && !patrols) return null
    const hero = this.field ? this.field.player : this.walker
    const near = (npc) => Math.abs(npc.x - hero.x) <= 24 && Math.abs(npc.y - hero.y) <= 10
    const people = patrols ? patrols.people() : this.residents()
    const npc = people.find((one) => one.say && near(one))
    if (!npc) return null
    // La terminal es ASCII: sin tildes ni signos de apertura.
    const text = (this.language === 'en' ? npc.say.en : npc.say.es)
      .normalize('NFD')
      .replace(/[\u0300-\u036f\u00a1\u00bf]/g, '')
    return { name: npc.name, text }
  }

  /**
   * Resident occupying one logical city tile. Someone walking by does not
   * count: they would stop the hero in a narrow street.
   */
  npcAt(x, y) {
    if (this.field) return null
    for (const npc of this.residents()) {
      if (npc.x === x && npc.y === y && !npc.passing) return npc
    }
    return null
  }

  /** Nearest resident available for an `e` interaction. */
  nearbyNpc(range = 1) {
    if (this.field) return null
    let nearest = null
    let best = Infinity
    for (const npc of this.residents()) {
      const distance = Math.max(Math.abs(npc.x - this.walker.x), Math.abs(npc.y - this.walker.y))
      if (distance > range || distance >= best) continue
      nearest = npc
      best = distance
    }
    // Un vecino de paso no le gana a otro jugador que esta al lado.
    if (nearest && nearest.passing && this.nearbyPlayer()) return null
    return nearest
  }

  nearbyLandmark(range = 1) {
    if (this.field) return null
    const map = MAPS[this.walker.mapId]
    for (const landmark of (map && map.landmarks) || []) {
      const b = landmark.bounds
      const dx = Math.max(b.x1 - this.walker.x, 0, this.walker.x - b.x2)
      const dy = Math.max(b.y1 - this.walker.y, 0, this.walker.y - b.y2)
      if (Math.max(dx, dy) <= range) return landmark
    }
    return null
  }

  /**
   * Lo que atiende la E en la ciudad: primero lo que esta pegado al heroe y despues
   * lo que esta a dos celdas. El cartel de arriba (view) y la tecla (enter) preguntan
   * aca los dos, asi lo que se ofrece es siempre lo que pasa (#8).
   */
  reach() {
    for (const range of [1, 2]) {
      const npc = this.nearbyNpc(range)
      if (npc) return { npc }
      const landmark = this.nearbyLandmark(range)
      if (landmark && landmark.action && landmark.action.kind === 'ranking') return { landmark }
      const waystone = this.nearbyWaystone()
      if (waystone) return { waystone }
      const peer = this.nearbyPlayer(range)
      if (peer) return { peer }
    }
    return {}
  }

  openRanking(place = null) {
    this.rankingOpen = true
    // El monumento que se consulta: la estatua en RUNA, el obelisco en NOX.
    this.rankingPlace = place
    this.rankingTab = 'level'
    return true
  }

  rankingEntries() {
    const entries = new Map()
    for (const slot of this.slots || []) {
      if (!slot || slot.empty || slot.corrupt) continue
      entries.set('slot:' + slot.slot, {
        id: 'slot:' + slot.slot,
        name: cleanName(slot.name),
        level: clampNumber(slot.level, 1, 999),
        wins: clampNumber(slot.pvp && slot.pvp.wins, 0, 0x7fffffff),
        losses: clampNumber(slot.pvp && slot.pvp.losses, 0, 0x7fffffff),
        source: 'local'
      })
    }
    const current = this.player.snapshot()
    entries.set('slot:' + (this.activeSlot || 'current'), {
      id: 'slot:' + (this.activeSlot || 'current'),
      name: this.name,
      level: current.level,
      wins: current.pvp.wins,
      losses: current.pvp.losses,
      source: 'vos'
    })
    for (const peer of this.others()) {
      entries.set('peer:' + peer.id, { ...peer, source: 'online' })
    }
    return [...entries.values()]
  }

  /** A quien ya conocio este heroe (se guarda) y lo hablado en esta sesion (no). */
  meetAgain(met) {
    this.met = metFrom(met)
    this.turns = new Map()
    this.spoken = null
  }

  talkState(id) {
    return talkState({
      sheet: this.player.snapshot(),
      ally: this.player.ally,
      realm: this.realm,
      quests: this.quests,
      colossus: this.worldBossDown(),
      tower: chapterZero.capture(this).babel,
      first: !this.met.has(id)
    })
  }

  /** Lo que dice alguien ahora (lib/dialogos.js), en castellano como todo el registro. */
  lineOf(npc) {
    const { id } = npc
    const state = this.talkState(id)
    const due =
      npc.action && npc.action.kind === 'quest' && currentQuest(npc.action.quest, this.quests)
    const words = due && this.paysNow(due) ? questWords(id, due.id) : null
    const paid =
      words &&
      (questStatus(due, this.quests) === 'ready' ? payment(id, due.id, state) : words.already)
    const one = paid || greeting(id, state, this.turns.get(id) || 0)
    if (!one) return npc.line
    // Conocido es quien ya dijo su presentacion: a un herido se lo atiende primero.
    if (one.when && one.when.first) this.met.add(id)
    if (one.turn) this.turns.set(id, (this.turns.get(id) || 0) + 1)
    return one.own ? npc.line : one.es
  }

  /** Talk to a resident, then perform the service their role provides. */
  interactNpc(npc) {
    if (!npc) return false
    this.paseos.listen(npc.id, this.now())
    // Antes del servicio: la hermana ve la herida y despues la cura.
    const line = this.lineOf(npc)
    this.spoken = { id: npc.id, line }
    this.say(`${npc.name}, ${npc.role}: ${line}`)
    const action = npc.action
    if (!action) return true

    if (action.kind === 'shop') {
      const s = shops[action.shop]
      if (!s) return true
      this.shop = action.shop
      this.cursor = 0
      return true
    }
    if (action.kind === 'church') {
      if (!this.needsRest()) return this.openTalk(npc)
      this.player.hp = this.player.maxHp
      this.say(`${npc.name} cura todas tus heridas`)
      this.healAlly()
      return true
    }
    if (action.kind === 'smithy') return this.openSmithy(npc)
    if (action.kind === 'tavern') {
      if (!this.player.ally) {
        this.hint(`${npc.name} conoce aventureros que se contratan: pulsa u`)
      }
      if (this.needsRest() && this.restAtTavern()) return true
      return this.openTalk(npc)
    }
    if (action.kind === 'quest') return this.handleQuest(npc, line)
    return true
  }

  /** Si al heroe o a su companero le falta vida. */
  needsRest() {
    const { ally } = this.player
    return this.player.hp < this.player.maxHp || (!!ally && ally.hp < ally.maxhp)
  }

  /**
   * Abrir la charla con alguien que conversa (lib/dialogos.js): lo que acaba de decir
   * y lo que el heroe le puede contestar. Con los demas no hace nada.
   *
   * @param {object} npc
   * @param {object} [how]
   * @param {string[]} [how.lines] - lo que dijo, en castellano como todo el registro
   * @param {boolean} [how.shop] - si se le habla en su mostrador: la charla vuelve ahi
   * @returns {boolean}
   */
  openTalk(npc, { lines = [this.spoken.line], shop = false } = {}) {
    if (!talks(npc.id) || (this.duel && this.duel.active)) return false
    const chain = npc.action && npc.action.kind === 'quest' ? npc.action.quest : null
    this.talk = {
      id: npc.id,
      name: npc.name,
      role: npc.role,
      chain,
      shop,
      lines,
      note: '',
      asked: new Set(),
      choices: [],
      cursor: 0
    }
    const quest = this.talkQuest()
    if (quest) {
      const status = questStatus(quest, this.quests)
      if (status === 'available') {
        if (quest.intro) this.talk.lines = [...lines, quest.intro]
        this.talk.note = questText.offer(quest)
      } else if (status === 'active') {
        this.talk.note = `${quest.label} ${this.quests[quest.id].progress}/${quest.count}`
      }
    }
    this.refreshTalk()
    return true
  }

  closeTalk() {
    this.talk = null
  }

  /** La mision en juego de con quien se habla, o null. */
  talkQuest() {
    return this.talk.chain ? currentQuest(this.talk.chain, this.quests) : null
  }

  /** @param {number} [cursor] - la respuesta que queda marcada */
  refreshTalk(cursor = 0) {
    const { id, shop, asked } = this.talk
    const quest = this.talkQuest()
    this.talk.choices = choices(id, this.talkState(id), {
      quest: quest && quest.id,
      status: quest ? questStatus(quest, this.quests) : '',
      shop,
      asked
    })
    this.talk.cursor = Math.min(cursor, this.talk.choices.length - 1)
  }

  /**
   * Decir una de las respuestas. Una pregunta se contesta y sale de la lista; las demas
   * cierran la charla.
   * @param {number} [index]
   * @returns {boolean} si esa respuesta existe
   */
  chooseTalk(index = this.talk.cursor) {
    const { talk } = this
    const pick = talk.choices[index]
    if (!pick) return false
    const quest = this.talkQuest()
    const said = answer(pick, this.talkState(talk.id))
    if (said) {
      this.spoken = { id: talk.id, line: said.es }
      this.say(`${talk.name}, ${talk.role}: ${said.es}`)
    }
    if (pick.kind === 'ask') {
      talk.asked.add(pick.key)
      talk.lines = said ? [said.es] : []
      talk.note = ''
      // Queda en la pregunta que sigue: volver al principio seria marcar el si.
      this.refreshTalk(index)
      return true
    }
    this.closeTalk()
    if (pick.kind === 'accept') this.acceptQuest(quest)
    return true
  }

  /**
   * @param {object} msg
   * @param {boolean} [held] - si es un Enter que se repite solo
   */
  talkKey(msg, held = false) {
    const total = this.talk.choices.length
    const number = ['1', '2', '3', '4']
      .slice(0, CHOICES)
      .findIndex((name) => key.matches(msg, name))
    if (key.matches(msg, 'escape', 'e')) this.closeTalk()
    else if (key.matches(msg, 'up', 'left', 'w', 'a', 'k')) {
      this.talk.cursor = (this.talk.cursor + total - 1) % total
    } else if (key.matches(msg, 'down', 'right', 's', 'd', 'j')) {
      this.talk.cursor = (this.talk.cursor + 1) % total
    } else if (key.matches(msg, 'enter', 'space')) {
      if (!held) this.chooseTalk()
    } else if (number >= 0) this.chooseTalk(number)
    // Como la U de siempre: con un desafio en el aire no se abre el grupo.
    else if (key.matches(msg, PARTY_KEY) && !this.duelInvite && this.partySpot()) {
      this.closeTalk()
      this.openParty()
    }
    return null
  }

  /** Quien atiende la tienda o la herreria abierta, si con esa persona se conversa. */
  keeper() {
    const npcs = (this.walker && this.walker.map && this.walker.map.npcs) || []
    const at = ({ id, action }) =>
      this.smithy
        ? id === this.smithy.id
        : !!action && action.kind === 'shop' && action.shop === this.shop
    return npcs.find((npc) => at(npc) && talks(npc.id)) || null
  }

  /** P en el mostrador: hablar con quien atiende, y despues volver a la tienda. */
  talkToKeeper() {
    const npc = this.keeper()
    if (!npc) return false
    // Vender o desguazar pide apretar dos veces seguidas: una charla en el medio lo corta.
    this.shopConfirm = null
    this.smithyConfirm = null
    // Lo que dice ahora: lo de la entrada puede haber cambiado con una compra.
    this.spoken = { id: npc.id, line: this.lineOf(npc) }
    return this.openTalk(npc, { shop: true })
  }

  /** La charla para dibujarla, en la terminal y en la pagina. */
  talkModel() {
    if (!this.talk) return null
    const { id, name, role, lines, note, cursor } = this.talk
    return {
      id,
      name,
      role,
      lines,
      note,
      cursor,
      choices: this.talk.choices.map(({ kind, es }) => ({ kind, text: es }))
    }
  }

  /**
   * Talk to a quest giver about the chain their action starts: pay the link in play
   * once its goal is met, report on it while it runs, and leave the rest to the talk,
   * where the hero accepts the next one or says no.
   */
  handleQuest(npc, line) {
    const quest = currentQuest(npc.action.quest, this.quests)
    if (!quest) return false
    const lines = [line]
    if (this.paysNow(quest)) {
      this.openQuest(quest)
      const closing = this.completeQuest(quest, npc)
      if (closing) lines.push(closing)
    } else if (questStatus(quest, this.quests) === 'active') {
      this.say(questText.progress(quest, this.quests[quest.id].progress, npc.name))
    }
    return this.openTalk(npc, { lines })
  }

  /**
   * Whether talking to the giver pays this link right now: its goal is met, or
   * the world already ran out of what it asks for, and then it is never offered.
   */
  paysNow(quest) {
    const status = questStatus(quest, this.quests)
    if (status !== 'available') return status === 'ready'
    return questUnlocked(quest, this.quests) && this.questSupply(quest) <= 0
  }

  /** The hero said yes. */
  acceptQuest(quest) {
    if (!quest || !this.openQuest(quest)) return false
    this.say(questText.accepted(quest, this.quests[quest.id].progress))
    return true
  }

  /** Start a link from zero, crediting what the world can no longer offer. */
  openQuest(quest) {
    const state = this.quests[quest.id]
    if (!state || state.status !== 'available' || !questUnlocked(quest, this.quests)) return false
    state.status = 'active'
    state.progress = 0
    this.settleQuest(quest)
    return true
  }

  /**
   * Pay a link whose goal is met. A next link the world already finished is paid
   * in the same breath, and the payout is a single line: the browser log keeps
   * four, so a chain of rewards must not push its first one out unread. Any other
   * next link waits for the hero to accept it.
   * @returns {string} what the giver says as the chain closes, or ''
   */
  completeQuest(quest, npc) {
    const reward = { gold: 0, xp: 0 }
    let link = quest
    let last = quest
    let more = false
    while (link) {
      const state = this.quests[link.id]
      state.status = 'completed'
      state.progress = link.count
      reward.gold += link.reward.gold
      reward.xp += link.reward.xp
      last = link
      const next = nextQuest(link.id)
      const follows = !!next && next.giver === last.giver
      link = follows && this.paysNow(next) && this.openQuest(next) ? next : null
      more = follows && !link
    }
    this.player.gainGold(reward.gold)
    const up = this.player.gainXp(reward.xp)
    this.say(questText.reward(reward))
    if (up.levels > 0) this.say('subiste a nivel ' + this.player.snapshot().level)
    if (more) return ''
    const { epilogue } = questWords(npc.id, last.id) || {}
    const closing = (epilogue && epilogue.es) || last.epilogue || ''
    if (closing) this.say(`${npc.name}: ${closing}`)
    return closing
  }

  recordQuestKill(kind) {
    this.recordQuestEvent('kill', kind)
  }

  /** One kill or hit landed: count it for every running quest that wants it. */
  recordQuestEvent(kind, target) {
    for (const quest of Object.values(QUESTS)) {
      const state = this.quests[quest.id]
      if (!state || state.status !== 'active' || quest.kind !== kind) continue
      if (quest.target !== target || state.progress >= quest.count) continue
      state.progress++
      this.noteQuestProgress(quest)
    }
  }

  noteQuestProgress(quest) {
    const progress = this.quests[quest.id].progress
    if (progress >= quest.count) this.say(questText.ready(quest))
    else if (progress === 1 || progress % quest.every === 0) {
      this.say(questText.note(quest, progress))
    }
  }

  /**
   * Credit what the world can no longer offer. Camp barbarians and the
   * Colossus never come back, so a goal asking for more than is left would
   * hang forever on a save that beat them before the quest was handed out.
   *
   * @returns {boolean} whether the progress moved
   */
  settleQuest(quest) {
    const state = this.quests[quest.id]
    if (!state || state.status !== 'active' || state.progress >= quest.count) return false
    const floor = quest.count - this.questSupply(quest)
    if (state.progress >= floor) return false
    state.progress = floor
    return true
  }

  /**
   * Called when the Colossus falls (boss-win), for the running quests that
   * still wanted hits on it.
   */
  settleQuests() {
    for (const quest of Object.values(QUESTS)) {
      if (this.settleQuest(quest)) this.noteQuestProgress(quest)
    }
  }

  /**
   * How many more kills or hits the world can still produce for a quest.
   * Givers stand in towns and the Colossus falls in its ruins, never inside a
   * camp, so the saved frontier is current whenever this runs.
   */
  questSupply(quest) {
    if (quest.kind === 'hit') return this.worldBossDown() ? 0 : Infinity
    const def = CONTENT.foes[quest.target]
    if (!def || def.zone !== 'barbarian-camp') return Infinity
    return standingBarbarians(quest.target, this.barbarianState)
  }

  /**
   * Read the way BossZone reads it when it rebuilds the ruins. The Colossus
   * still lives in each save; docs/world-boss.md moves its life to one shared
   * event, and this is the read to switch when that lands (docs/story.md).
   */
  worldBossDown() {
    const state =
      this.field && this.field.mode === 'boss' ? this.field.toJSON() : this.worldBossState
    if (!state || typeof state !== 'object') return false
    const hp = Number(state.hp)
    return !!state.defeated || (Number.isFinite(hp) && hp < 1)
  }

  /** The tavern is a small, explicit gold sink and a full heal. */
  restAtTavern() {
    const price = 3
    // Habla el posadero del mapa actual: Bruno en RUNA, Nym en NOX.
    const host = ((this.walker && this.walker.map && this.walker.map.npcs) || []).find(
      (npc) => npc.action && npc.action.kind === 'tavern'
    )
    const keeper = host ? host.name : 'el posadero'
    const { ally } = this.player
    const hurt = !!ally && ally.hp < ally.maxhp
    if (this.player.hp >= this.player.maxHp && !hurt) {
      this.say(`${keeper}: ya estas descansado`)
      return false
    }
    if (this.player.gold < price) {
      this.say(`${keeper}: necesitas ${price} monedas para una cama`)
      return false
    }
    this.player.gold -= price
    this.player.hp = this.player.maxHp
    this.say(`descansas en la taberna por ${price} monedas`)
    this.healAlly()
    return true
  }

  /** Donde se cura el heroe, tambien el companero. */
  healAlly() {
    if (this.player.healParty()) this.say(`${this.player.ally.name} recupera toda la vida`)
  }

  /**
   * Handle the field's structured events. These are control signals, not text:
   * the prose lives in the field's own news feed and is pulled separately, so
   * one loud fight does not drown the log in duplicated lines.
   * @param {object[]} events
   */
  drain(events) {
    for (const e of events || []) {
      if (!e || !e.type) continue
      if (chapterZero.handle(this, e) || sur.handle(this, e) || norte.handle(this, e)) continue
      switch (e.type) {
        case 'town':
          this.field = null
          this.meadowField = null
          this.meadowReturn = null
          this.dungeonState = null
          this.walker.travel('city')
          this.announce()
          this.say('volves a la ciudad')
          break
        case 'nox':
          if (!this.field || this.field.mode !== 'field') break
          this.field = null
          this.meadowField = null
          this.meadowReturn = null
          this.dungeonState = null
          if (MAPS.nox.arrivals && MAPS.nox.arrivals.meadow) {
            this.walker.placeAt('nox', MAPS.nox.arrivals.meadow.x, MAPS.nox.arrivals.meadow.y)
          } else this.walker.travel('nox')
          this.announce()
          // Con t se vuelve sin caminar: se aparece en la puerta sur, no en el porton.
          this.say(
            e.via === 'key'
              ? 'volves a NOX por su puerta sur'
              : 'atravesas el porton oriental y entras al reino oscuro de NOX'
          )
          break
        case 'barbarian-enter': {
          if (!this.field || this.field.mode !== 'field') break
          const settlement = this.field.settlementAt
            ? this.field.settlementAt(this.field.player.x, this.field.player.y)
            : null
          if (!settlement || settlement.id !== e.campId) break
          this.meadowField = this.field
          this.meadowReturn = {
            x: Math.max(1, settlement.x - 2),
            y: settlement.y
          }
          this.field = new BarbarianCamp({
            campId: settlement.id,
            player: this.player,
            script: this.scriptSource,
            seed: this.fieldSeed(),
            state: this.barbarianState.camps[settlement.id]
          })
          this.seen = new Set()
          this.say(`atravesas la empalizada de ${settlement.name}`)
          break
        }
        case 'barbarian-exit': {
          if (!this.field || this.field.mode !== 'barbarian-camp') break
          const camp = this.field.camp
          this.barbarianState.camps[camp.id] = this.field.toJSON()
          const wasCleared = this.barbarianState.cleared.includes(camp.id)
          if (e.cleared && !wasCleared) {
            this.barbarianState.cleared.push(camp.id)
            this.player.gainGold(camp.reward)
            this.sayMats(this.player.gainMats(EVENT_MATS.camp))
          }
          const back = this.meadowReturn
          const restored =
            this.meadowField ||
            new Field({
              player: this.player,
              seed: this.fieldSeed(),
              script: this.scriptSource,
              clearedSettlements: this.barbarianState.cleared
            })
          if (e.cleared) restored.clearSettlement(camp.id)
          restored.player.hp = this.player.hp
          restored.player.maxhp = this.player.maxHp
          restored.player.potions = this.player.potions
          restored.player.x = back ? back.x : Math.max(1, camp.x - 2)
          restored.player.y = back ? back.y : camp.y
          this.field = restored
          this.meadowField = null
          this.meadowReturn = null
          this.seen = new Set()
          if (e.cleared) {
            this.say(`asentamiento ${camp.name} eliminado: +${wasCleared ? 0 : camp.reward} oro`)
          } else {
            this.say(`abandonas ${camp.name}; quedan barbaros y la empalizada permanece`)
          }
          break
        }
        case 'dungeon-enter':
          if (!this.field || this.field.mode === 'dungeon') break
          this.meadowField = this.field
          this.meadowReturn = {
            x: Math.max(1, this.field.dungeonEntrance.x - 3),
            y: this.field.dungeonEntrance.y
          }
          this.dungeonState = null
          this.openDungeonFloor(1, 'down')
          this.say('cruzas la entrada de piedra y bajas al nivel 1 de la mazmorra')
          break
        case 'dungeon-floor':
          this.openDungeonFloor(e.floor, e.direction)
          this.say(
            e.direction === 'up'
              ? `subis a la mazmorra nivel ${e.floor}`
              : `bajas a la mazmorra nivel ${e.floor}`
          )
          break
        case 'dungeon-exit': {
          const back = this.meadowReturn
          const restored =
            this.meadowField ||
            new Field({
              player: this.player,
              seed: this.fieldSeed(),
              script: this.scriptSource,
              clearedSettlements: this.barbarianState.cleared
            })
          restored.player.hp = this.player.hp
          restored.player.maxhp = this.player.maxHp
          restored.player.potions = this.player.potions
          restored.player.x = back ? back.x : Math.max(1, restored.dungeonEntrance.x - 3)
          restored.player.y = back ? back.y : restored.dungeonEntrance.y
          this.field = restored
          this.meadowField = null
          this.meadowReturn = null
          this.dungeonState = null
          this.seen = new Set()
          this.say('salis de la cripta y volves a la pradera')
          break
        }
        case 'boss-enter':
          if (!this.field || this.field.mode !== 'field') break
          this.meadowField = this.field
          this.meadowReturn = {
            x: Math.max(1, this.field.worldBossPortal.x - WORLD_BOSS_PORTAL_CLEARANCE + 1),
            y: this.field.worldBossPortal.y
          }
          this.field = new BossZone({
            player: this.player,
            script: this.scriptSource,
            seed: this.fieldSeed(),
            state: this.worldBossState
          })
          this.seen = new Set()
          this.say('el portal te lleva a las ruinas volcanicas del Coloso')
          if (this.player.ally) this.say(`${this.player.ally.name} te espera afuera del portal`)
          break
        case 'boss-exit': {
          this.worldBossState = this.field && this.field.toJSON ? this.field.toJSON() : null
          const back = this.meadowReturn
          const restored =
            this.meadowField ||
            new Field({
              player: this.player,
              seed: this.fieldSeed(),
              script: this.scriptSource,
              clearedSettlements: this.barbarianState.cleared
            })
          restored.player.hp = this.player.hp
          restored.player.maxhp = this.player.maxHp
          restored.player.potions = this.player.potions
          restored.player.x = back
            ? back.x
            : Math.max(1, restored.worldBossPortal.x - WORLD_BOSS_PORTAL_CLEARANCE + 1)
          restored.player.y = back ? back.y : restored.worldBossPortal.y
          this.field = restored
          this.meadowField = null
          this.meadowReturn = null
          this.seen = new Set()
          this.say('atravesas el portal y reapareces en el yermo')
          break
        }
        case 'busy':
          this.say('estas en contacto: pulsa f, espacio o avanza contra el monstruo')
          break
        case 'win':
          // Hold the roll the field made so settle() can bank that exact
          // number. The event arrives on the same tick the fight ends, just
          // before the settling below, so it is always the right kill.
          this.earned = { gold: e.gold, xp: e.xp, kind: e.kind }
          break
        case 'boss-hit':
          this.player.hp = e.hp
          if (e.text) this.say(e.text)
          break
        case 'boss-damaged':
          this.say(`golpeas al Coloso: -${e.damage} (${e.hp}/${e.maxhp})`)
          this.recordQuestEvent('hit', WORLD_BOSS.id)
          break
        case 'boss-win': {
          this.player.gainGold(e.gold)
          const up = this.player.gainXp(e.xp)
          if (this.field) {
            this.field.player.hp = this.player.hp
            this.field.player.maxhp = this.player.maxHp
          }
          this.say(e.text || 'el Coloso cae')
          this.say(`recompensa mundial: +${e.gold} oro, +${e.xp} exp`)
          this.sayMats(this.player.gainMats(EVENT_MATS.boss))
          if (up.levels > 0) this.say('subiste a nivel ' + this.player.snapshot().level)
          // The Colossus falls once per save: no hits are left to land.
          this.settleQuests()
          if (this.field && this.field.borealGate) {
            this.say('el Coloso cayo: la puerta boreal H se abre al noreste de las ruinas')
          }
          break
        }
        case 'boss-death':
          this.worldBossState = this.field && this.field.toJSON ? this.field.toJSON() : null
          this.player.hp = 0
          this.say(e.text || 'el Coloso te derriba')
          this.say('te despertas en la iglesia')
          this.fell('church', this.player.die())
          this.wakeInChurch()
          this.field = null
          this.meadowField = null
          this.meadowReturn = null
          this.dungeonState = null
          this.announce()
          break
        default:
          if (e.text) this.hint(e.text)
      }
    }
  }

  /**
   * Copy anything new out of the field's news feed.
   *
   * Tracked by index rather than by clearing the feed, because the field owns
   * it and other views read it too. Re-reading from a mark is the only way to
   * take each line exactly once without mutating something that is not ours.
   */
  drainNews() {
    if (!this.field) return
    const news = this.field.snapshot().news || []
    for (const n of news) {
      const stamp = (n.time || 0) + ':' + (n.text || '')
      if (this.seen.has(stamp)) continue
      this.seen.add(stamp)
      this.say(n.text)
    }
    if (this.seen.size > 300) this.seen = new Set([...this.seen].slice(-150))
  }

  // -------------------------------------------------------------------------

  refreshSlots() {
    if (!this.saves || typeof this.saves.list !== 'function') {
      this.slots = emptySlots()
      if (this.title && this.menuPage === 'main') this.menuCursor = 1
      return this.slots
    }

    try {
      const found = this.saves.list()
      this.slots = emptySlots().map((fallback, index) => {
        const slot = Array.isArray(found) ? found[index] : null
        return slot && slot.slot === index + 1 ? slot : fallback
      })
      this.menuMessage = ''
    } catch (err) {
      this.slots = emptySlots()
      this.menuMessage = `no se pudieron leer las partidas: ${err.message}`
    }
    if (this.title && this.menuPage === 'main') {
      this.menuCursor = this.playableSlots().length > 0 ? 0 : 1
    }
    return this.slots
  }

  playableSlots() {
    return this.slots.filter((slot) => slot && !slot.empty && !slot.corrupt && !slot.newer)
  }

  latestSlot() {
    const playable = this.playableSlots()
    if (playable.length === 0) return null
    return playable
      .slice()
      .sort((a, b) => String(b.savedAt || '').localeCompare(a.savedAt || ''))[0]
  }

  firstEmptySlot() {
    return this.slots.find((slot) => slot && slot.empty) || null
  }

  selectedSlot() {
    return this.slots[this.slotCursor] || this.slots[0]
  }

  beginNewFromMenu() {
    const empty = this.firstEmptySlot()
    if (empty) {
      this.slotCursor = empty.slot - 1
      this.startNaming(empty.slot)
      return true
    }

    this.menuPage = 'slots'
    // La de un build mas nuevo no se ofrece primero: reemplazarla perderia una
    // partida que este build ni siquiera sabe leer.
    this.slotCursor = Math.max(
      0,
      this.slots.findIndex((slot) => slot && !slot.newer)
    )
    this.menuMessage = 'las tres ranuras estan ocupadas: elegi cual reemplazar con N'
    return false
  }

  activateMainMenu() {
    switch (this.menuCursor) {
      case 0: {
        const latest = this.latestSlot()
        if (latest) return this.loadSlot(latest.slot)
        this.menuMessage = 'todavia no hay una partida para continuar'
        return false
      }
      case 1:
        return this.beginNewFromMenu()
      case 2:
        if (this.playableSlots().length === 0) {
          this.menuMessage = 'todavia no hay partidas guardadas'
          return false
        }
        this.menuPage = 'slots'
        this.slotCursor = Math.max(0, (this.latestSlot() || { slot: 1 }).slot - 1)
        this.menuMessage = ''
        return true
      case 3:
        this.controlsOpen = true
        return true
      default:
        this.stopPresence()
        return quit
    }
  }

  startNaming(slot = this.slotCursor + 1) {
    this.namingReturnPage = this.menuPage
    this.pendingSlot = clampNumber(slot, 1, SLOT_COUNT)
    const selected = this.slots[this.pendingSlot - 1]
    this.replacing = selected && !selected.empty ? selected.name || `ranura ${slot}` : ''
    const suggested = this.requestedName || ''
    this.requestedName = ''
    this.nameInput = textinput
      .create({
        value: suggested,
        placeholder: this.language === 'en' ? 'your name' : 'tu nombre',
        charLimit: 16
      })
      .focus()
    this.naming = true
    this.nameError = ''
    this.realmCursor = 0
    this.setCuerpo(DE_SIEMPRE)
    this.menuMessage = ''
  }

  saveState() {
    const player = this.player.toJSON()
    const combat = this.field && this.field.combat && this.field.combat.world
    if (combat) {
      player.hp = Math.max(0, Math.ceil(Number(combat.hero.hp) || 0))
      player.potions = Math.max(0, Math.floor(Number(combat.potions) || 0))
      const crew = combat.ally && player.party.find((one) => one.id === combat.ally.id)
      if (crew) crew.hp = Math.max(0, Math.ceil(combat.ally.hp))
    }

    let location = null
    let place = 'ciudad'
    if (this.field) {
      const field = this.field.snapshot()
      location =
        chapterZero.saveLocation(this) ||
        sur.saveLocation(this) ||
        norte.saveLocation(this) ||
        (field.mode === 'boss'
          ? {
              kind: 'boss',
              x: field.player.x,
              y: field.player.y,
              state: this.field.toJSON(),
              meadowReturn: this.meadowReturn ? { ...this.meadowReturn } : null
            }
          : field.mode === 'barbarian-camp'
            ? {
                kind: 'barbarian-camp',
                campId: field.camp.id,
                x: field.player.x,
                y: field.player.y,
                state: this.field.toJSON(),
                meadowReturn: this.meadowReturn ? { ...this.meadowReturn } : null
              }
            : field.mode === 'dungeon'
              ? {
                  kind: 'dungeon',
                  floor: field.floor,
                  x: field.player.x,
                  y: field.player.y,
                  state: this.field.toJSON(),
                  meadowReturn: this.meadowReturn ? { ...this.meadowReturn } : null
                }
              : {
                  kind: 'field',
                  x: field.player.x,
                  y: field.player.y
                })
      place = field.zone || 'pradera'
    } else if (this.duel && this.duel.active && this.duel.from) {
      // An autosave during PvP must never reload into an orphaned session.
      // The duel itself is ephemeral; the safe persistent location is the one
      // captured before entering the Coliseum.
      const from = this.duel.from
      const map = MAPS[from.mapId] || MAPS.city
      location = {
        kind: 'map',
        mapId: map.id,
        x: from.x,
        y: from.y
      }
      place = map.name || map.id
    } else {
      const map = MAPS[this.walker.mapId] || MAPS.city
      location = {
        kind: 'map',
        mapId: map.id,
        x: this.walker.x,
        y: this.walker.y
      }
      place = map.name || map.id
    }

    const barbarianState = barbarianProgress(this.barbarianState)
    if (this.field && this.field.mode === 'barbarian-camp') {
      barbarianState.camps[this.field.camp.id] = this.field.toJSON()
    }

    return {
      name: this.name,
      ...(this.heroId ? { heroId: this.heroId } : {}),
      realm: this.realm,
      cuerpo: this.cuerpo,
      wallet: this.wallet.toJSON(),
      ...(this.bets.open.length ? { bets: this.bets.toJSON() } : {}),
      player,
      location,
      dungeonReturn: this.dungeonReturn ? { ...this.dungeonReturn } : null,
      castleReturn: this.castleReturn ? { ...this.castleReturn } : null,
      worldBossState:
        this.field && this.field.mode === 'boss' ? this.field.toJSON() : this.worldBossState,
      barbarianState,
      chapterZero: chapterZero.saveState(this),
      sur: sur.saveState(this),
      norte: norte.saveState(this),
      quests: questState(this.quests),
      met: [...this.met],
      summary: {
        level: this.player.snapshot().level,
        pvp: { ...this.player.snapshot().pvp },
        realm: this.realm,
        cuerpo: this.cuerpo,
        place
      }
    }
  }

  saveCurrent() {
    if (!this.saves || !this.activeSlot || this.title || this.saveLocked) return false
    try {
      const saved = this.saves.save(this.activeSlot, this.saveState())
      this.slots[this.activeSlot - 1] = saved
      this.saveFailure = ''
      return true
    } catch (err) {
      if (err && err.code === 'ESAVECONFLICT') {
        this.lockSaves()
        return false
      }
      const message = `no se pudo guardar la ranura ${this.activeSlot}: ${err.message}`
      if (message !== this.saveFailure) this.say(message)
      this.saveFailure = message
      return false
    }
  }

  /**
   * Dejar de autoguardar: otra pestana o ventana escribio la ranura que se esta
   * jugando, y seguir guardando desde aca borraria lo que hizo esa. El jugador
   * sigue jugando, pero se le dice que recargue para retomar lo ultimo.
   * @returns {boolean} si recien se bloqueo
   */
  lockSaves() {
    if (this.saveLocked || !this.activeSlot) return false
    this.saveLocked = true
    this.say(
      'este heroe se guardo desde otra pestana o ventana: aca ya no se autoguarda para no pisarlo. recarga para seguir desde lo ultimo.'
    )
    return true
  }

  loadSlot(slot = this.slotCursor + 1) {
    if (!this.saves || typeof this.saves.load !== 'function') return false
    const number = clampNumber(slot, 1, SLOT_COUNT)

    try {
      // claim: lo que hay ahora en la ranura es lo que esta partida reemplaza.
      const saved = this.saves.load(number, { claim: true })
      const location = saved.location || {}
      this.name = cleanName(saved.name)
      // Una ficha de antes del heroId sigue sin el: saves.js la reconoce por el nombre.
      this.heroId = typeof saved.heroId === 'string' ? saved.heroId.slice(0, 64) : ''
      this.realm = normalizeRealm(saved.realm || (saved.summary && saved.summary.realm))
      this.realmCursor = Math.max(
        0,
        REALMS.findIndex((realm) => realm.id === this.realm)
      )
      // Las partidas de antes de los cuerpos siguen con el de siempre.
      this.setCuerpo(saved.cuerpo)
      // El reino le dice a un guardado de antes de las piedras de viaje cual
      // conoce de entrada: la de la plaza de su capital.
      this.player = Player.fromJSON(saved.player, { realm: this.realm })
      this.walker = new Walker(realmDefinition(this.realm).mapId)
      this.dungeonReturn = saved.dungeonReturn || null
      this.castleReturn = saved.castleReturn || null
      this.field = null
      this.meadowField = null
      this.meadowReturn = null
      this.dungeonState = null
      this.worldBossState = saved.worldBossState || null
      this.barbarianState = barbarianProgress(saved.barbarianState)
      this.duel = null
      this.duelCombat = null
      this.lastDuelResult = null
      this.duelInvite = null
      this.duelNetwork = null
      this.duelMessages = []
      this.shop = null
      this.cursor = 0
      this.inventoryOpen = false
      this.inventoryHome = false
      this.inventoryTab = 'carried'
      this.inventoryCursor = 0
      this.rankingOpen = false
      this.rankingPlace = null
      this.rankingTab = 'level'
      this.travelOpen = false
      this.travelCursor = 0
      this.closeSkills()
      this.closeSmithy()
      this.closeParty()
      this.closeTalk()
      this.trail = []
      this.exploredAt = ''
      this.quests = questState(saved.quests)
      this.meetAgain(saved.met)
      this.log = []
      this.seen = new Set()
      this.encounter = null
      this.earned = null
      this.pending = null
      this.wallet = new WalletSession({
        address: saved.wallet && saved.wallet.address,
        kind: saved.wallet && saved.wallet.wallet,
        signer: this.wallet.signer,
        external: this.wallet.external
      })
      this.bets.restore(saved.bets)
      this.walletOpen = false
      this.walletEditing = false
      this.walletError = ''

      // Los tres leen su progreso; abre campo solo el del lugar guardado.
      const northern = norte.restore(this, saved)
      if (chapterZero.restore(this, saved)) {
        // Hiperborea o un piso de la torre: chapter-zero/index.js abrio el campo.
      } else if (sur.restore(this, saved)) {
        // La costa del sur: lib/sur/index.js abrio el campo.
      } else if (northern) {
        // El monte o el valle: lib/norte/index.js abrio el campo.
      } else if (location.kind === 'boss') {
        this.field = new BossZone({
          script: this.scriptSource,
          player: this.player,
          seed: this.fieldSeed(),
          state: location.state,
          x: location.x,
          y: location.y
        })
        this.worldBossState = this.field.toJSON()
        this.meadowReturn = location.meadowReturn || null
      } else if (location.kind === 'barbarian-camp') {
        this.field = new BarbarianCamp({
          campId: location.campId,
          script: this.scriptSource,
          player: this.player,
          seed: this.fieldSeed(),
          state: location.state || this.barbarianState.camps[location.campId],
          x: location.x,
          y: location.y
        })
        this.barbarianState.camps[this.field.camp.id] = this.field.toJSON()
        this.meadowReturn = location.meadowReturn || null
      } else if (location.kind === 'dungeon') {
        this.field = new Dungeon({
          floor: location.floor,
          script: this.scriptSource,
          player: this.player,
          seed: this.fieldSeed(),
          state: location.state,
          x: location.x,
          y: location.y
        })
        this.dungeonState = this.field.state
        this.meadowReturn = location.meadowReturn || null
      } else if (location.kind === 'field') {
        this.field = new Field({
          script: this.scriptSource,
          player: this.player,
          seed: this.fieldSeed(),
          clearedSettlements: this.barbarianState.cleared
        })
        this.field.player.x = clampNumber(location.x, 0, this.field.width - 1)
        this.field.player.y = clampNumber(location.y, 0, this.field.height - 1)
      } else {
        const fallbackMap = realmDefinition(this.realm).mapId
        const mapId = MAPS[location.mapId] ? location.mapId : fallbackMap
        this.walker = new Walker(mapId)
        const map = MAPS[mapId]
        const x = clampNumber(location.x, 0, map.width - 1)
        const y = clampNumber(location.y, 0, map.height - 1)
        const tile = TILES[map.rows[y][x]]
        if (!tile || !tile.solid) this.walker.placeAt(mapId, x, y)
      }

      this.activeSlot = number
      this.pendingSlot = null
      this.replacing = ''
      this.title = false
      this.naming = false
      this.nameError = ''
      this.menuMessage = ''

      if (this.online && Presence) {
        try {
          this.attachPresence(new Presence({ name: this.name }))
        } catch {
          this.dropPresence()
        }
      }

      this.saveLocked = false
      this.say(`partida ${number} cargada. bienvenido otra vez, ${this.name}.`)
      // lib/saves.js: otro build sin revision escribio la ranura (pestana o terminal).
      if (saved.restored) {
        this.say(
          'una version vieja del juego piso esta ranura con su estado de antes: se recupero lo ultimo que guardo esta version, y lo que escribio la vieja quedo guardado aparte. cerra la version vieja.'
        )
      } else if (saved.overwritten && saved.overwritten.newHero) {
        this.say(
          'otra copia del juego (otra ventana, la terminal u otro build) empezo una partida nueva en esta ranura: se sigue con ese heroe, y el anterior de esta version quedo guardado aparte.'
        )
      } else if (saved.overwritten) {
        this.say(
          'otra copia del juego (otra ventana, la terminal u otro build) guardo esta ranura despues: se sigue desde ahi, y lo anterior de esta version quedo guardado aparte.'
        )
      }
      this.hintStory()
      sur.invite(this)
      norte.invite(this)
      this.explore()
      this.startPresence()
      this.startChain()
      this.announce()
      return true
    } catch (err) {
      const message = `no se pudo cargar la ranura ${number}: ${err.message}`
      this.refreshSlots()
      this.menuMessage = message
      return false
    }
  }

  init() {
    // `s` walks down. It was in this line for a while promising to open the
    // script, which is the one key the sentence had no business naming: the
    // player pressed it, walked a step, and learned the game lies about itself
    // before touching anything else.
    return tick
  }

  beginNewGame() {
    const typed = String(this.nameInput.value || '').trim()
    if (!typed) {
      this.nameError = 'escribi un nombre para comenzar'
      return false
    }

    this.name = cleanName(typed)
    this.heroId = newHeroId()
    this.realmCursor = clampNumber(this.realmCursor, 0, REALMS.length - 1)
    this.realm = REALMS[this.realmCursor].id
    this.activeSlot = this.pendingSlot || this.slotCursor + 1
    // Elegir la ranura ya es decidir reemplazarla, la haya cambiado otro o no.
    if (this.saves && typeof this.saves.forget === 'function') this.saves.forget(this.activeSlot)
    this.saveLocked = false
    this.player = new Player()
    // La piedra de la plaza de su capital se conoce de entrada: siempre hay a
    // donde volver. Las demas se descubren caminando.
    this.player.atlas.discover(homeWaystone(this.realm))
    this.walker = new Walker(REALMS[this.realmCursor].mapId)
    this.dungeonReturn = null
    this.castleReturn = null
    this.quests = questState()
    this.meetAgain()
    this.field = null
    this.meadowField = null
    this.meadowReturn = null
    this.dungeonState = null
    this.worldBossState = null
    this.barbarianState = barbarianProgress()
    this.chapterZero = chapterZero.emptyState()
    this.chapterZeroReturn = null
    this.sur = sur.emptyState()
    this.surPage = null
    this.norte = norte.emptyState()
    this.nortePage = null
    this.shop = null
    this.cursor = 0
    this.inventoryOpen = false
    this.inventoryHome = false
    this.inventoryTab = 'carried'
    this.inventoryCursor = 0
    this.travelOpen = false
    this.travelCursor = 0
    this.closeSkills()
    this.closeSmithy()
    this.closeParty()
    this.closeTalk()
    this.trail = []
    this.exploredAt = ''
    this.log = []
    this.seen = new Set()
    this.encounter = null
    this.earned = null
    this.pending = null
    this.duel = null
    this.duelCombat = null
    this.duelInvite = null
    this.duelNetwork = null
    this.duelMessages = []
    this.wallet = new WalletSession({ signer: this.wallet.signer, external: this.wallet.external })
    this.bets.restore(null)
    this.walletOpen = false
    this.walletEditing = false
    this.walletError = ''
    this.title = false
    this.naming = false
    this.nameError = ''
    this.pendingSlot = null
    this.replacing = ''
    this.menuMessage = ''

    // Presence has not started while the menu is open, so it is safe to build
    // it again with the name the player actually chose.
    if (this.online && Presence) {
      try {
        this.attachPresence(new Presence({ name: this.name }))
      } catch {
        this.dropPresence()
      }
    }

    const frontierHint =
      this.realm === 'nox'
        ? 'la frontera hacia RUNA queda al oeste.'
        : 'la frontera hacia el reino enemigo de NOX queda al este.'
    this.say(
      `bienvenido, ${this.name} de ${REALMS[this.realmCursor].name}. usa wasd o flechas; ${frontierHint}`
    )
    this.hintStory()
    sur.invite(this)
    norte.invite(this)
    this.explore()
    this.startPresence()
    this.saveCurrent()
    return true
  }

  update(msg) {
    switch (msg.type) {
      case 'resize':
        this.width = msg.width
        this.height = msg.height
        return [this, null]

      case 'tick':
        this.onTick()
        return [this, tick]

      case 'key': {
        const command = this.onKey(msg)
        if (!this.title) {
          // Una tecla puede mover al heroe sin pasar por move() (volver con T,
          // retirarse): la niebla y las piedras se miran antes de guardar.
          this.explore()
          this.saveCurrent()
        }
        return [this, command]
      }

      default:
        return [this, null]
    }
  }

  /** Guest ticks of host silence a duel tolerates, from the presence's window. */
  duelSilenceTicks() {
    const goneMs = this.presence && this.presence.goneMs
    return goneMs > 0 ? Math.round(goneMs / TICK_MS) : DUEL_SILENCE_TICKS
  }

  onTick() {
    this.animationTick = (this.animationTick + 1) % 0x7fffffff
    // Whatever the swarm said since the last tick becomes log now, on the
    // update side of the loop, where writing to the log is allowed.
    this.drainArrivals()
    this.processDuelMessages()

    // The strategy is re-read while a fight is running, which is the point: the
    // player fixes a rule and sees it take effect without restarting anything.
    this.loadScript(false)

    // PvP cooldowns share the visible game clock, but attacks never happen by
    // themselves: every damaging action still comes from an ordered input.
    if (this.duel && this.duel.active && this.duelCombat) {
      if (!this.duelNetwork) this.tickDuel()
      else if (this.presence && this.duelNetwork.hostId === this.presence.id) {
        this.authorizeDuelStep(this.duel.self, { tick: true })
      } else if (++this.duelNetwork.quiet > this.duelSilenceTicks()) {
        // The host orders a step on every one of its ticks. This much silence
        // is a host that never entered or lost the thread: nobody wins it.
        this.abortDuel('sin respuesta')
      }
    }

    // Exploration keeps moving on the clock. Combat does not: once a fight
    // exists it remains frozen until the player asks to resolve another turn.
    if (this.field && !this.field.combat) this.stepField()
    // Los vecinos caminan solos; esto es quien le da paso al heroe.
    if (!this.title && !this.field) {
      this.paseos.step(MAPS[this.walker.mapId], this.walker, this.now())
    }
    // Lo que movio al heroe en este tick (una muerte, una retirada) tambien
    // despeja la niebla; si no se movio, explore() no hace nada.
    if (!this.title) this.explore()
  }

  /**
   * Advance the field once and settle either edge of a fight.
   *
   * Exploration calls this from the clock. Manual combat calls it from a key,
   * which keeps one settlement path for rewards, death and encounter setup.
   */
  stepField() {
    if (!this.field) return

    // The field keeps its own bookkeeping for the excursion; the persistent
    // sheet is this.player. outfit() pushes the sheet into a fight as it
    // starts and settle() banks the result when it ends, so gold, xp and death
    // all land on the one object that survives the walk home.
    const wasFighting = !!this.field.combat
    this.drain(this.field.tick())
    this.drainNews()
    this.syncCombat(wasFighting)
    this.announceAway()
  }

  /** Prepare or settle a combat transition, regardless of what triggered it. */
  syncCombat(wasFighting) {
    const nowFighting = !!(this.field && this.field.combat)
    if (!wasFighting && nowFighting) {
      // There is no encounter card or arena transition. Outfit the simulation
      // behind the same field frame, then wait for a deliberate attack input.
      this.player.outfit(this.field.combat.world)
      this.pending = this.field.combat.world
      // Con un monstruo encima no se negocia un contrato ni se charla.
      this.closeParty()
      this.closeTalk()
    } else if (wasFighting && !nowFighting && this.pending) {
      // `earned` no longer decides the payout, only which foe the line names.
      const earned = this.earned
      const carried = this.player.potions
      const res = this.player.settle(this.pending)
      const drunk = Math.max(0, carried - this.player.potions)
      this.pending = null
      this.earned = null
      this.encounter = null
      if (res.settled && res.won) {
        const def = (earned && CONTENT.foes[earned.kind]) || {}
        if (earned) this.recordQuestKill(earned.kind)
        this.say(
          'cae el ' + (def.name || 'enemigo') + ': +' + res.gold + ' oro, +' + res.xp + ' exp'
        )
        this.sayMats(res.mats)
        if (res.levels > 0) this.say('subiste a nivel ' + this.player.snapshot().level)
        this.sayParty(res.party)
      } else if (res.settled && res.fled) this.sayParty(res.party)
      else if (res.settled && !res.fled && chapterZero.respawn(this)) {
        // Caer en Hiperborea o en la torre despierta en la ultima piedra de
        // viaje o al pie del piso, no en la iglesia. Una retirada (fled) no.
        this.fell(this.field.mode === 'babel' ? 'floor' : 'waystone', res.death, drunk)
        this.sayParty(res.party, true)
        this.announce()
      } else if (res.settled && !res.fled) {
        if (this.field && this.field.mode === 'barbarian-camp') {
          this.barbarianState.camps[this.field.camp.id] = this.field.toJSON()
        }
        this.say('caiste. te despertas en la iglesia.')
        this.fell('church', res.death, drunk)
        this.sayParty(res.party, true)
        this.wakeInChurch()
        this.field = null
        this.meadowField = null
        this.meadowReturn = null
        this.dungeonState = null
        this.announce()
      }
    }
  }

  /**
   * Anota una caida (lastFall) y dice lo que costo, si costo algo.
   * @param {string} at donde despierta: church, waystone o floor
   * @param {{ goldLost: number }} death de Player.die()
   * @param {number} [potions] las pociones que gasto en esa pelea
   */
  fell(at, death, potions = 0) {
    this.lastFall = { at, gold: death.goldLost, potions }
    if (death.goldLost > 0) this.say(`la caida te cuesta ${death.goldLost} de oro`)
  }

  /**
   * Un turno de una pelea del campo (docs/combate.md).
   *
   * L3: el turno corre hasta el proximo golpe de cualquiera de los dos (o una
   * pocion), con un tope de COMBAT_RULES.turnCap ticks; con turnUntilBlow
   * apagado es el turno fijo de COMBAT_TURN_TICKS. `action` es lo que hace el
   * heroe con el turno:
   *
   *  - 'attack' pega apenas el arma esta cargada y al alcance.
   *  - 'potion' (L2) toma la pocion y espera sin pegar.
   *  - 'guard' (L4) espera sin pegar ni recargar y achica el proximo golpe.
   *  - 'retreat' (L5) sale de la pelea, ver retreatCombat().
   *  - 'tech', 'bash' y 'wind' (L8) usan una activa, ver World.useSkill().
   *
   * @param {string} [action]
   * @returns {boolean} whether a turn was played
   */
  advanceCombat(action = 'attack') {
    if (!this.field || !this.field.combat) return false
    if (action === 'retreat') return this.retreatCombat()

    this.loadScript(false)
    const world = this.field.combat.world
    if (action === 'potion') {
      if (!COMBAT_RULES.manualPotion) return false
      const drunk = world.drink()
      if (!drunk.ok) {
        this.say(drunk.reason)
        return false
      }
      // La linea de la pocion llega al registro con el turno, como un golpe.
      world.stance = 'hold'
    } else if (action === 'guard') {
      if (!COMBAT_RULES.guard) return false
      world.stance = 'guard'
      world.event({ type: 'guard', by: 'hero' }, 'te cubris')
    } else if (action === 'tech' || action === 'bash' || action === 'wind') {
      // L8: la tecnica y el escudo quedan armados y el turno ataca; el aliento
      // cura ya y el turno espera sin pegar, como la pocion.
      const used = world.useSkill(action)
      if (!used.ok) {
        this.say(used.reason)
        return false
      }
      world.stance = action === 'wind' ? 'hold' : 'attack'
    } else world.stance = 'attack'

    const cap = action === 'guard' ? guardLimit(world) : turnLimit()
    playTurn(
      world,
      () => {
        this.stepField()
        return !!(this.field && this.field.combat && this.field.combat.world === world)
      },
      COMBAT_RULES,
      cap
    )
    world.stance = 'attack'
    return true
  }

  /** L5: salir de la pelea. El campo mueve al heroe y la cierra. */
  retreatCombat() {
    if (!COMBAT_RULES.retreat || !this.field || !this.field.combat) return false
    if (typeof this.field.retreat !== 'function') return false
    this.drain(this.field.retreat())
    this.drainNews()
    this.syncCombat(true)
    this.announceAway()
    return true
  }

  // --- El grupo (lib/party.js) -------------------------------------------------

  /**
   * Como quedo el contrato despues de una pelea. `woke` si el heroe cayo: los dos se
   * curaron donde despierta.
   * @param {object|null} crew de Player.settle()
   * @param {boolean} [woke]
   */
  sayParty(crew, woke = false) {
    if (!crew) return
    if (crew.gone) {
      this.say(`${crew.name} cumplio su contrato y sigue su camino`)
      this.partySays(crew.id, 'bye')
      return
    }
    if (crew.hp <= 0 && crew.fought && !woke) {
      this.say(`${crew.name} necesita curarse: la iglesia o la taberna`)
    }
    if (crew.left === 3 || crew.left === 1) {
      const fights = crew.left === 1 ? 'le queda 1 pelea' : 'le quedan 3 peleas'
      this.say(`${crew.name}: ${fights} de contrato`)
    }
  }

  /** El que se contrata acepta (`yes`) o se despide (`bye`), con sus palabras. */
  partySays(id, which) {
    const { name, [which]: text } = party.adventurer(id)
    this.say(`${name}: ${text}`)
    this.partySaid = { id, name, text, n: (this.partySaid ? this.partySaid.n : 0) + 1 }
  }

  /**
   * Con quien se puede contratar aca: el posadero, que avisa a cualquiera, o el
   * aventurero que esta al lado en la pradera. Null si no hay nadie.
   * @returns {{ kind: string, name: string, ids: string[], busy: boolean }|null}
   */
  partySpot() {
    if (this.title || (this.duel && this.duel.active)) return null
    if (this.field) {
      const one = this.fieldPerson()
      if (!one || one.kind !== 'adventurer') return null
      return { kind: 'field', name: one.name, ids: [one.id], busy: !!one.fight }
    }
    const npc = this.nearbyNpc(2)
    if (!npc || !npc.action || npc.action.kind !== 'tavern') return null
    return { kind: 'tavern', name: npc.name, ids: ADVENTURERS.map((who) => who.id), busy: false }
  }

  /** Abrir el grupo (U). En una pelea o un duelo, no. */
  openParty() {
    if (this.field && this.field.combat) {
      this.say('en la pelea no se negocia: el grupo se arma fuera')
      return false
    }
    if (this.duel && this.duel.active) {
      this.say('el duelo es de a dos: el grupo se arma fuera')
      return false
    }
    const spot = this.partySpot()
    const { ally } = this.player
    const first = spot && spot.kind === 'field' ? spot.ids[0] : ally ? ally.id : null
    if (first) this.partyCursor = ADVENTURERS.findIndex((who) => who.id === first)
    // El de la pradera se queda a escuchar la oferta.
    if (spot && spot.kind === 'field' && !spot.busy) this.field.patrols.talk(spot.ids[0])
    this.partyOpen = true
    this.partyConfirm = ''
    return true
  }

  closeParty() {
    this.partyOpen = false
    this.partyConfirm = ''
  }

  /** @param {object} msg */
  partyKey(msg) {
    if (key.matches(msg, 'escape', PARTY_KEY, 'e')) {
      this.closeParty()
      return null
    }
    const total = ADVENTURERS.length
    if (key.matches(msg, 'up', 'w', 'k')) {
      this.partyCursor = (this.partyCursor + total - 1) % total
      this.partyConfirm = ''
      return null
    }
    if (key.matches(msg, 'down', 's', 'j')) {
      this.partyCursor = (this.partyCursor + 1) % total
      this.partyConfirm = ''
      return null
    }
    if (key.matches(msg, 'enter', 'space')) this.hireAdventurer(ADVENTURERS[this.partyCursor].id)
    else if (key.matches(msg, 'x')) this.dismissAlly()
    return null
  }

  /**
   * Por que no se puede contratar a uno desde aca, o '' si se puede.
   * @param {string} id
   * @param {object|null} spot partySpot()
   * @returns {string}
   */
  hireBlocked(id, spot = this.partySpot()) {
    const { name } = party.adventurer(id)
    const { ally } = this.player
    if (!ally || ally.id !== id) {
      if (!spot || !spot.ids.includes(id)) {
        return `${name} anda por la pradera; en la taberna le avisan`
      }
      if (spot.busy) return `${name}: ${BUSY}`
    }
    return this.player.canHire(id).reason
  }

  /**
   * Contratar: la primera vez dice el precio, la segunda paga.
   * @param {string} id
   * @returns {boolean}
   */
  hireAdventurer(id) {
    if (!party.adventurer(id)) return false
    const reason = this.hireBlocked(id)
    if (reason) {
      this.partyConfirm = ''
      this.say(reason)
      return false
    }
    const { price, deal } = this.player.canHire(id)
    if (this.partyConfirm !== 'hire:' + id) {
      this.partyConfirm = 'hire:' + id
      this.say(`${deal.name} pide ${price} oro por ${deal.fights} peleas; pulsa enter otra vez`)
      return false
    }
    this.closeParty()
    this.player.hire(id)
    this.say(`${deal.name} va con vos por ${deal.fights} peleas (-${price} oro)`)
    this.partySays(id, 'yes')
    return true
  }

  /**
   * Despedir al companero: la primera X avisa, la segunda lo hace.
   * @returns {boolean}
   */
  dismissAlly() {
    const { ally } = this.player
    if (!ally) {
      this.say('no va nadie con vos')
      return false
    }
    if (this.partyConfirm !== 'dismiss') {
      this.partyConfirm = 'dismiss'
      this.say(`lo pagado no vuelve; pulsa x otra vez para despedir a ${ally.name}`)
      return false
    }
    this.closeParty()
    this.player.dismiss()
    this.say(`${ally.name} se despide y sigue su camino`)
    this.partySays(ally.id, 'bye')
    return true
  }

  /**
   * Lo que muestran la pantalla del grupo y el panel de la pagina: quien va con el
   * heroe y, de cada aventurero, lo que ofrece y si se lo puede contratar aca.
   * @returns {object}
   */
  partyModel() {
    const spot = this.partySpot()
    const { ally, level, gold } = this.player
    const rows = ADVENTURERS.map((who) => {
      const reason = this.hireBlocked(who.id, spot)
      const hired = !!ally && ally.id === who.id
      return {
        // El que ya va con el heroe no sube de nivel con el: vale lo del contrato.
        ...party.terms(who.id, hired ? ally.level : level),
        craft: who.craft,
        hired,
        here: !!spot && spot.ids.includes(who.id),
        ok: !reason,
        reason
      }
    })
    return {
      level,
      gold,
      ally,
      rows,
      cursor: this.partyCursor,
      confirm: this.partyConfirm,
      spot: spot && { kind: spot.kind, name: spot.name }
    }
  }

  /**
   * El companero que se ve al lado del heroe, o null: no entra al Coliseo ni a las
   * ruinas del Coloso. `x` e `y` son la celda por la que paso el heroe hace FOLLOW
   * pasos.
   * @returns {object|null}
   */
  companion() {
    const { ally } = this.player
    if (this.title || !ally || (this.duel && this.duel.active)) return null
    if (this.field && this.field.mode === 'boss') return null
    if (sur.owns(this.field) || norte.owns(this.field)) return null
    const at = this.trail[this.trail.length - 1] || this.whereabouts()
    return { ...ally, x: at.x, y: at.y }
  }

  // --- Habilidades (L8, lib/skills.js) ----------------------------------------

  /**
   * El estado de las activas contra el Coloso: vive en la sesion del jefe (la
   * zona del Coloso), separado de las peleas del campo. Morir o salir de las
   * ruinas arma una zona nueva, y con ella el segundo aliento vuelve.
   * @returns {object|null}
   */
  bossSkillState() {
    const field = this.field
    if (!field || field.mode !== 'boss' || !field.boss) return null
    if (!field.skillState) {
      field.skillState = { armed: null, wait: { tech: 0, bash: 0 }, windUsed: false }
    }
    return field.skillState
  }

  /** Lo que skillBlow necesita del Coloso. */
  bossSkillContext() {
    const field = this.field
    const boss = field.boss
    const right = this.player.item(this.player.equipped.right_hand)
    return {
      weapon: this.player.item(this.player.equipped.left_hand),
      shield: !!(right && right.kind === 'shield'),
      foeHp: boss.hp,
      foeMaxHp: boss.maxhp,
      dist: boss.distanceToBody(field.player.x, field.player.y),
      boss: true
    }
  }

  /**
   * Una activa contra el Coloso. La tecnica queda armada para el proximo golpe
   * con F; el golpe de escudo no lo frena (lo avisa); el aliento cura ya, una
   * vez por vida en las ruinas.
   * @param {string} id
   * @returns {boolean}
   */
  useBossSkill(id) {
    const state = this.bossSkillState()
    if (!state || !COMBAT_RULES.skills) return false
    const field = this.field
    const rank = rankOf(this.player.skills, id)
    const weapon = this.player.item(this.player.equipped.left_hand)
    const name = activeName(id, weapon)
    if (field.boss.defeated) {
      this.say('el altar esta en silencio')
      return false
    }
    if (!rank) {
      this.say(`no aprendiste ${SKILLS[id].name}: pulsa c fuera de la pelea`)
      return false
    }
    if (id === 'wind') {
      const max = this.player.maxHp
      if (state.windUsed) {
        this.say('ya usaste el segundo aliento en esta vida')
        return false
      }
      if (field.player.hp >= max) {
        this.say('ya tenes la vida llena')
        return false
      }
      const before = field.player.hp
      field.player.hp = Math.min(max, field.player.hp + windHeal(rank))
      this.player.hp = field.player.hp
      state.windUsed = true
      this.say(`segundo aliento: recuperas ${Math.round(field.player.hp - before)} de vida`)
      return true
    }
    if (state.wait[id] > 0) {
      const n = state.wait[id]
      this.say(`${name}: faltan ${n} golpe${n === 1 ? '' : 's'}`)
      return false
    }
    const check = skillBlow(id, rank, this.bossSkillContext())
    if (!check.ok) {
      this.say(check.reason)
      return false
    }
    state.armed = { id, rank }
    this.say(`${name}: sale con tu proximo golpe (f)`)
    return true
  }

  /**
   * Las tres activas de la pelea en curso (World.skillBar), o las del Coloso,
   * o null fuera de una pelea. La terminal y la pagina leen esto mismo.
   * @returns {object[]|null}
   */
  skillBar() {
    if (this.duel && this.duel.active && this.duelCombat) return this.duelSkillBar()
    const world = this.field && this.field.combat && this.field.combat.world
    if (world) return world.skillBar()
    const state = this.bossSkillState()
    if (!state || this.field.boss.defeated) return null
    const weapon = this.player.item(this.player.equipped.left_hand)
    return ACTIVE_IDS.map((id) => {
      const rank = rankOf(this.player.skills, id)
      const name = activeName(id, weapon)
      const base = { id, key: SKILLS[id].key, name, rank, wait: 0, reason: '' }
      if (!rank || !COMBAT_RULES.skills) return { ...base, state: 'locked' }
      if (id === 'wind') {
        if (state.windUsed) return { ...base, state: 'used' }
        return this.field.player.hp >= this.player.maxHp
          ? { ...base, state: 'blocked', reason: 'vida llena' }
          : { ...base, state: 'ready' }
      }
      if (state.armed && state.armed.id === id) return { ...base, state: 'armed' }
      if (state.wait[id] > 0) return { ...base, state: 'wait', wait: state.wait[id] }
      const check = skillBlow(id, rank, this.bossSkillContext())
      return check.ok
        ? { ...base, state: 'ready' }
        : { ...base, state: 'blocked', reason: check.reason }
    })
  }

  /** El herrero que reasigna, si hay uno al lado (Sira o Theryn). */
  respecSmith() {
    if (this.field || (this.duel && this.duel.active)) return null
    const npc = this.nearbyNpc(2)
    return npc && RESPEC_SMITHS.includes(npc.id) ? npc : null
  }

  /** Abrir la pantalla de habilidades (C). En una pelea o un duelo, no. */
  openSkills() {
    if (this.field && this.field.combat) {
      this.say('en la pelea usa 1, 2 y 3; las habilidades se aprenden fuera')
      return false
    }
    if (this.duel && this.duel.active) {
      this.say('en el duelo no se aprenden habilidades')
      return false
    }
    this.skillsOpen = true
    this.skillsCursor = Math.max(0, Math.min(SKILL_IDS.length - 1, this.skillsCursor))
    this.skillsConfirm = false
    return true
  }

  closeSkills() {
    this.skillsOpen = false
    this.skillsConfirm = false
  }

  /** @param {object} msg */
  skillsKey(msg) {
    if (key.matches(msg, 'escape', SKILLS_KEY, 'e')) {
      this.closeSkills()
      return null
    }
    if (key.matches(msg, 'up', 'w', 'k')) {
      this.skillsCursor = (this.skillsCursor + SKILL_IDS.length - 1) % SKILL_IDS.length
      this.skillsConfirm = false
      return null
    }
    if (key.matches(msg, 'down', 's', 'j')) {
      this.skillsCursor = (this.skillsCursor + 1) % SKILL_IDS.length
      this.skillsConfirm = false
      return null
    }
    if (key.matches(msg, 'enter', 'space')) {
      this.skillsConfirm = false
      this.learnSkill(SKILL_IDS[this.skillsCursor])
      return null
    }
    if (key.matches(msg, 'x')) this.respecSkills()
    return null
  }

  /**
   * Aprender el proximo rango de una habilidad: la pantalla (Enter) y la pagina
   * lo piden igual.
   * @param {string} id
   * @returns {boolean}
   */
  learnSkill(id) {
    const def = SKILLS[id]
    if (!def) return false
    const res = this.player.learnSkill(id)
    if (!res.ok) {
      this.say(res.reason)
      return false
    }
    // Piel dura cambia la vida maxima de la excursion en curso.
    this.syncFieldHp()
    this.say(`aprendiste ${def.name} rango ${res.rank}`)
    return true
  }

  /**
   * La vida maxima de la excursion en curso sigue a la ficha: piel dura (L8) y
   * la armadura forjada (lib/forge.js) la cambian.
   */
  syncFieldHp() {
    if (!this.field || !this.field.player) return
    this.field.player.maxhp = this.player.maxHp
    this.field.player.hp = Math.min(this.field.player.hp, this.player.maxHp)
  }

  /**
   * Reasignar con un herrero al lado: la primera X avisa el costo, la segunda
   * paga y devuelve todos los puntos.
   * @returns {boolean}
   */
  respecSkills() {
    const smith = this.respecSmith()
    if (!smith) {
      this.say('reasignar se hace con Sira en RUNA o con Theryn en NOX')
      return false
    }
    const cost = respecCost(this.player.level)
    if (!this.skillsConfirm) {
      this.skillsConfirm = true
      this.say(`${smith.name}: reasignar cuesta ${cost} oro; pulsa x otra vez`)
      return false
    }
    this.skillsConfirm = false
    const res = this.player.respecSkills()
    if (!res.ok) {
      this.say(res.reason)
      return false
    }
    this.say(`${smith.name} te devuelve todos los puntos (-${res.cost} oro)`)
    return true
  }

  /**
   * Lo que muestran la pantalla de habilidades y el panel de la pagina: los
   * puntos libres, cada habilidad con su rango y lo que da el siguiente, y si
   * hay un herrero para reasignar.
   * @returns {object}
   */
  skillsModel() {
    const player = this.player
    const level = player.level
    const weapon = player.item(player.equipped.left_hand)
    const family = familyOf(weapon)
    const smith = this.respecSmith()
    const rows = SKILL_IDS.map((id) => {
      const def = SKILLS[id]
      const rank = rankOf(player.skills, id)
      const check = canLearn(player.skills, level, id)
      const name = id === 'tech' && family ? `${def.name}: ${activeName(id, weapon)}` : def.name
      return {
        id,
        kind: def.kind,
        key: def.key || '',
        name,
        family: id === 'tech' ? family : null,
        rank,
        max: MAX_RANK,
        now: rank ? effectText(id, rank, weapon) : '',
        next: rank < MAX_RANK ? effectText(id, rank + 1, weapon) : '',
        about: def.about,
        ok: check.ok,
        reason: check.reason
      }
    })
    return {
      level,
      free: player.skillPoints,
      gold: player.gold,
      cursor: this.skillsCursor,
      rows,
      respec: {
        cost: respecCost(level),
        smith: smith ? smith.name : '',
        confirm: !!this.skillsConfirm
      }
    }
  }

  /**
   * Los materiales que entraron, en una linea del registro: "materiales: +1
   * hueso". Nada si no entro nada.
   * @param {object} mats id -> cantidad
   */
  sayMats(mats) {
    const text = matsText(mats)
    if (text) this.say('materiales: +' + text.replace(/, /g, ', +'))
  }

  /**
   * Los materiales de la ficha, en el orden de lib/forge.js, para la herreria,
   * el inventario y la pagina.
   * @returns {{ id: string, name: string, short: string, glyph: string, have: number }[]}
   */
  matsModel() {
    return MATERIAL_IDS.map((id) => ({
      id,
      name: MATERIALS[id].name,
      short: MATERIALS[id].short,
      glyph: MATERIALS[id].glyph,
      have: this.player.mats[id] || 0
    }))
  }

  /**
   * Abrir la herreria de Sira (hasta +3) o de Theryn (hasta +5). En el campo,
   * en un duelo o con un desafio pendiente, no: el desafio ya lleva los
   * numeros de antes y N tiene que poder cancelarlo.
   * @param {object} npc con `action: { kind: 'smithy', tier }`
   * @returns {boolean}
   */
  openSmithy(npc) {
    const action = npc && npc.action
    if (!action || action.kind !== 'smithy') return false
    if (this.field || this.duelInvite || (this.duel && this.duel.active)) return false
    const tier = Math.max(1, Math.min(MAX_PLUS, Math.floor(Number(action.tier) || 3)))
    this.smithy = { id: npc.id, name: npc.name, tier }
    this.smithyTab = 0
    this.smithyCursor = 0
    this.smithyTemper = null
    this.smithyConfirm = false
    return true
  }

  closeSmithy() {
    this.smithy = null
    this.smithyTemper = null
    this.smithyConfirm = false
  }

  /**
   * Lo que se puede llevar a la herreria: lo que se lleva y lo del deposito,
   * en el orden del inventario.
   * @returns {{ item: object, where: string }[]}
   */
  smithyItems() {
    return [
      ...this.inventoryItems('carried').map((item) => ({ item, where: 'carried' })),
      ...this.inventoryItems('stored').map((item) => ({ item, where: 'stored' }))
    ]
  }

  /** La fila elegida de la herreria, o null. */
  smithyPick() {
    const list = this.smithyItems()
    if (!list.length) return null
    this.smithyCursor = Math.max(0, Math.min(list.length - 1, this.smithyCursor))
    return list[this.smithyCursor]
  }

  /**
   * Los temples que se pueden pedir para un arma, en orden, y '' (sin
   * temple) al final. Los que temperBlock prohibe (la daga rapida, la pesada
   * que pasaria de MAX_HIT) no se ofrecen. Una armadura recibe la lista
   * entera: la pestana dice que solo las armas se templan.
   * @param {object} base el item de content.js
   * @returns {string[]}
   */
  temperOrder(base) {
    const all = [...TEMPER_IDS, '']
    if (!isWeapon(base)) return all
    return all.filter((id) => !id || !temperBlock(base, id))
  }

  /**
   * El temple que propone la pestana Templar: el elegido con t (o en la
   * pagina) y, si no, el primero permitido distinto del que ya tiene. '' es
   * sin temple.
   * @param {object} base el item de content.js
   * @param {string|null} current
   * @returns {string}
   */
  proposedTemper(base, current) {
    const order = this.temperOrder(base)
    if (this.smithyTemper !== null && order.includes(this.smithyTemper)) return this.smithyTemper
    return order.find((id) => id !== (current || '')) || ''
  }

  /** @param {object} msg */
  smithyKey(msg) {
    if (key.matches(msg, 'escape', 'e')) {
      this.closeSmithy()
      return null
    }
    const fresh = () => {
      this.smithyTemper = null
      this.smithyConfirm = false
    }
    const tabs = SMITHY_TABS.length
    if (key.matches(msg, 'left', 'a', 'h')) {
      this.smithyTab = (this.smithyTab + tabs - 1) % tabs
      fresh()
      return null
    }
    if (key.matches(msg, 'right', 'd', 'l', 'tab')) {
      this.smithyTab = (this.smithyTab + 1) % tabs
      fresh()
      return null
    }
    const count = this.smithyItems().length
    if (key.matches(msg, 'up', 'w', 'k')) {
      this.smithyCursor = Math.max(0, this.smithyCursor - 1)
      fresh()
      return null
    }
    if (key.matches(msg, 'down', 's', 'j')) {
      this.smithyCursor = Math.min(Math.max(0, count - 1), this.smithyCursor + 1)
      fresh()
      return null
    }
    if (key.matches(msg, TALK_KEY)) {
      this.talkToKeeper()
      return null
    }
    // C: las habilidades, donde se reasignan con el herrero al lado.
    if (key.matches(msg, SKILLS_KEY)) {
      this.closeSmithy()
      this.openSkills()
      return null
    }
    const pick = this.smithyPick()
    if (!pick) return null
    const tab = SMITHY_TABS[this.smithyTab]
    if (tab === 'templar' && key.matches(msg, 't')) {
      const base = CONTENT.items[pick.item.id]
      const order = this.temperOrder(base)
      const current = entryOf(this.player, pick.item.id).temper || ''
      if (!order.some((id) => id !== current)) return null
      let next = this.proposedTemper(base, current)
      do next = order[(order.indexOf(next) + 1) % order.length]
      while (next === current)
      this.smithyTemper = next
      return null
    }
    if (key.matches(msg, 'enter', 'space') || (tab === 'desguazar' && key.matches(msg, 'x'))) {
      if (tab === 'mejorar') this.smithyUpgrade(pick.item.id)
      else if (tab === 'templar') this.smithyTemperItem(pick.item.id)
      else this.smithySalvage(pick.item.id)
    }
    return null
  }

  /** Mejorar un + con el herrero de al lado: la tecla Enter y la pagina. */
  smithyUpgrade(id) {
    if (!this.smithy) return false
    const res = this.player.upgradeItem(id, this.smithy.tier)
    if (!res.ok) {
      this.say(res.reason)
      return false
    }
    const label = forgeLabel(CONTENT.items[id].name, this.player.forge[id])
    const paid = matsText(res.cost.mats)
    this.say(`forjado: ${label} (-${res.cost.gold} oro, -${paid})`)
    return true
  }

  /** Templar con el temple propuesto (o quitarlo). */
  smithyTemperItem(id) {
    if (!this.smithy) return false
    const current = entryOf(this.player, id).temper
    const want = this.proposedTemper(CONTENT.items[id], current) || null
    const res = this.player.temperItem(id, want)
    if (!res.ok) {
      this.say(res.reason)
      return false
    }
    const name = CONTENT.items[id].name
    this.smithyTemper = null
    this.say(
      want
        ? `templado: ${name} ${want} (-${res.cost.gold} oro, -${matsText(res.cost.mats)})`
        : `sin temple: ${name}`
    )
    return true
  }

  /** Desguazar: la primera x (o Enter) avisa lo que devuelve, la segunda lo hace. */
  smithySalvage(id) {
    if (!this.smithy) return false
    const check = this.player.canSalvage(id)
    if (!check.ok) {
      this.smithyConfirm = false
      this.say(check.reason)
      return false
    }
    const label = forgeLabel(CONTENT.items[id].name, this.player.forge[id])
    const back = [`${check.gold} oro`, matsText(check.mats)].filter(Boolean).join(', ')
    if (!this.smithyConfirm) {
      this.smithyConfirm = true
      this.say(`desguazar ${label} devuelve ${back}; pulsa x otra vez`)
      return false
    }
    this.smithyConfirm = false
    const res = this.player.salvageItem(id)
    if (!res.ok) {
      this.say(res.reason)
      return false
    }
    this.say(`desguazado: ${label} (+${back})`)
    this.smithyCursor = Math.max(0, Math.min(this.smithyCursor, this.smithyItems().length - 1))
    return true
  }

  /**
   * Lo que muestran la pantalla de la herreria y el panel de la pagina: el
   * herrero y hasta donde llega, los materiales, los items con lo forjado y,
   * para el elegido, lo que cuesta y lo que cambia en cada pestana.
   * @returns {object}
   */
  smithyModel() {
    const player = this.player
    const smith = this.smithy || { id: '', name: '', tier: 0 }
    const quick = quickPct(player.skills)
    const list = this.smithyItems()
    const pick = this.smithyPick()
    const stats = (item) =>
      item.kind === 'weapon'
        ? { weapon: true, hit: 1 + (item.atk || 0), cooldown: item.cooldown, reach: item.reach }
        : { weapon: false, hp: item.hpBonus || 0, defense: item.defense || 0 }
    const costOf = (cost) =>
      cost
        ? {
            gold: cost.gold,
            mats: MATERIAL_IDS.filter((id) => cost.mats[id]).map((id) => ({
              id,
              name: MATERIALS[id].name,
              need: cost.mats[id],
              have: player.mats[id] || 0
            }))
          }
        : null
    const rows = list.map(({ item, where }) => {
      const entry = entryOf(player, item.id)
      return {
        id: item.id,
        name: item.name,
        glyph: item.glyph || '',
        kind: item.kind,
        slot: item.slot,
        label: forgeLabel(item.name, entry),
        plus: entry.plus,
        temper: entry.temper,
        where,
        equipped: player.isEquipped(item.id)
      }
    })
    let detail = null
    if (pick) {
      const id = pick.item.id
      const base = CONTENT.items[id]
      const entry = entryOf(player, id)
      const now = stats(player.item(id))
      const up = entry.plus >= MAX_PLUS ? null : player.canUpgrade(id, smith.tier)
      const choice = this.proposedTemper(base, entry.temper)
      const tempered = player.canTemperItem(id, choice || null)
      const scrap = player.canSalvage(id)
      detail = {
        id,
        label: forgeLabel(base.name, entry),
        now,
        upgrade: up
          ? {
              ok: up.ok,
              reason: up.reason,
              plus: up.plus,
              cost: costOf(up.cost),
              after: stats(forgedItem(base, { ...entry, plus: up.plus }, quick))
            }
          : {
              ok: false,
              reason: `${base.name} ya esta a +${MAX_PLUS}`,
              plus: MAX_PLUS,
              cost: null
            },
        temper: {
          weapon: base.kind === 'weapon',
          current: entry.temper,
          choice,
          options: [...TEMPER_IDS, ''].map((one) => ({
            id: one,
            name: one ? TEMPERS[one].name : 'sin temple',
            about: one ? TEMPERS[one].about : 'vuelve al arma de siempre, gratis'
          })),
          ok: tempered.ok,
          reason: tempered.reason,
          cost: tempered.ok || tempered.cost.gold ? costOf(tempered.cost) : null,
          after: stats(forgedItem(base, { ...entry, temper: choice || null }, quick))
        },
        salvage: {
          ok: scrap.ok,
          reason: scrap.reason,
          gold: scrap.gold,
          mats: MATERIAL_IDS.filter((mat) => scrap.mats[mat]).map((mat) => ({
            id: mat,
            name: MATERIALS[mat].name,
            n: scrap.mats[mat]
          })),
          confirm: !!this.smithyConfirm
        }
      }
    }
    return {
      smith: smith.name,
      id: smith.id,
      tier: smith.tier,
      tab: SMITHY_TABS[this.smithyTab] || SMITHY_TABS[0],
      tabs: [...SMITHY_TABS],
      cursor: this.smithyCursor,
      gold: player.gold,
      level: player.level,
      tps: TPS,
      mats: this.matsModel(),
      rows,
      pick: detail,
      respec: { cost: respecCost(player.level) },
      talk: !!this.keeper()
    }
  }

  /**
   * La recarga de los dos en una pelea del campo, para las barras de carga: los
   * ticks que faltan y la recarga entera, del mundo mismo.
   * @returns {{ hero: { left: number, max: number }, foe: { left: number, max: number } }}
   */
  fightCharge() {
    const world = this.field && this.field.combat && this.field.combat.world
    if (!world) return { hero: { left: 0, max: 1 }, foe: { left: 0, max: 1 } }
    const mine = world.hero.derive(Object.values(world.held))
    return {
      hero: { left: Math.max(0, world.hero.cooldownLeft), max: mine.cooldown },
      foe: { left: Math.max(0, world.foe.cooldownLeft), max: world.foe.derive([]).cooldown }
    }
  }

  /**
   * Equipment-derived stats shared by the field and Coliseum rules.
   * @param {object} [snapshot]
   * @param {object} [opts]
   * @param {boolean} [opts.field] - los numeros del campo (el inventario): con
   *   rapida y pesada, que en el duelo no cuentan
   */
  duelStats(snapshot = this.player.snapshot(), opts = {}) {
    const equipped = snapshot.equipped || {}
    // El item como lo lleva la ficha: mano rapida (L8) ya esta en su recarga.
    // De lo forjado cuentan la mejora y larga; rapida y pesada no, porque
    // contra la defensa del rival dejan de conservar el dano (docs/forja.md).
    // El inventario pide los del campo, que es donde pega lo que se pago.
    const items = Object.values(equipped)
      .map((id) => (opts.field ? this.player.item(id) : this.player.fairItem(id)))
      .filter(Boolean)
    let atk = 1
    let defense = 0
    let reach = 1
    let cooldown = 30
    for (const item of items) {
      atk += item.atk || 0
      defense += item.defense || 0
      reach = Math.max(reach, item.reach || 0)
      if (item.cooldown) cooldown = item.cooldown
    }
    return {
      hp: snapshot.hp,
      maxHp: snapshot.maxhp,
      atk,
      defense,
      reach,
      // El duelo va con el reloj del juego: los mismos segundos que en el campo.
      cooldown: gameTicks(cooldown),
      // L7: se le ofrece al rival y vale solo si los dos coinciden.
      windup: COMBAT_RULES.duelWindup,
      items: items.map((item) => item.id),
      // La herreria (docs/forja.md): lo forjado ya esta en los numeros de
      // arriba, como las pasivas. Esto solo lo muestra: el rival ve "espada +3
      // larga" antes de aceptar, solo lo que vale en el duelo. Un par viejo lo
      // descarta y pelea igual.
      forge: duelForge(items),
      // L8 (fase 2): los rangos de la tecnica y el golpe de escudo. Valen solo
      // si el rival tambien los anuncia (agreedSkills); el aliento nunca.
      ...(COMBAT_RULES.skills
        ? {
            skills: {
              tech: rankOf(this.player.skills, 'tech'),
              bash: rankOf(this.player.skills, 'bash')
            }
          }
        : {})
    }
  }

  /**
   * Las activas en el duelo (tecla 1 y 2), como las de la pelea del campo: el
   * estado de cada una para la linea de la terminal y la pagina. Sin acuerdo
   * con el rival quedan todas 'locked' con la razon.
   * @returns {object[]}
   */
  duelSkillBar() {
    const combat = this.duelCombat
    const self = combat.fighter(this.duel.self)
    return ACTIVE_IDS.map((id) => {
      // Sin acuerdo el duelo no lleva rangos: la barra muestra los de la ficha.
      let rank = 0
      if (id !== 'wind') {
        rank = combat.skillsAgreed ? self.skills[id] || 0 : rankOf(this.player.skills, id)
      }
      const name = activeName(id, self.weapon)
      const base = { id, key: SKILLS[id].key, name, rank, wait: 0, reason: '' }
      if (id === 'wind') return { ...base, state: 'locked', reason: 'el aliento no va en el duelo' }
      if (!combat.skillsAgreed) {
        return { ...base, state: 'locked', reason: 'habilidades apagadas en este duelo' }
      }
      if (!rank) return { ...base, state: 'locked' }
      if (self.armed && self.armed.id === id) return { ...base, state: 'armed' }
      if (self.skillWait[id] > 0) return { ...base, state: 'wait', wait: self.skillWait[id] }
      const check = skillBlow(id, rank, combat.skillContext(self))
      return check.ok
        ? { ...base, state: 'ready' }
        : { ...base, state: 'blocked', reason: check.reason }
    })
  }

  nearbyPlayer(range = 2) {
    if (this.field || !this.presence) return null
    let nearest = null
    let best = Infinity
    for (const peer of this.others(this.walker.mapId)) {
      if (!peer.id) continue
      const distance = Math.max(Math.abs(peer.x - this.walker.x), Math.abs(peer.y - this.walker.y))
      if (distance > range || distance >= best) continue
      nearest = peer
      best = distance
    }
    return nearest
  }

  /** El desafio abierto en una linea: quien, por cuanto y que se espera. */
  inviteLine() {
    const { direction, name, bet, deal } = this.duelInvite
    if (deal) {
      const step = {
        check: 'comprobando el deposito en la cadena',
        'my-deposit': 'firma tu deposito en la wallet',
        'rival-deposit': `esperando el deposito de ${name}`,
        start: 'los dos depositaron: empieza el duelo'
      }[deal.step]
      return `apuesta de ${bet.stake} XLM | ${step} | n cancelar`
    }
    if (direction === 'out') return `esperando respuesta de ${name}`
    const what = bet ? `${name} te desafia por ${bet.stake} XLM` : `${name} te desafia`
    return `${what} | enter aceptar / n rechazar`
  }

  challengePlayer(peer = this.nearbyPlayer()) {
    if (!peer || !peer.id || !this.presence || typeof this.presence.sendDuel !== 'function') {
      this.say('acercate a otro jugador para desafiarlo')
      return false
    }
    if (this.duelInvite || (this.duel && this.duel.active)) return false
    const now = this.now()
    const last = this.challengedAt.get(peer.id)
    if (last !== undefined && now - last < CHALLENGE_COOLDOWN_MS && now >= last) {
      const wait = Math.ceil((CHALLENGE_COOLDOWN_MS - (now - last)) / 1000)
      this.say(`espera ${wait} s para volver a desafiar a ${cleanName(peer.name)}`)
      return false
    }
    const duelId = [this.presence.id, peer.id, now.toString(36)].join(':')
    // Lo que se anuncia es lo que se pelea: el duelo usa estas mismas stats de
    // este lado (L7 y L8 solo valen si los dos lados ven lo mismo).
    const stats = this.duelStats()
    const bet = this.bets.offer()
    if (!this.presence.sendDuel('challenge', peer.id, { duelId, stats, ...(bet ? { bet } : {}) })) {
      this.say('el desafio no pudo salir por la red')
      return false
    }
    this.challengedAt.set(peer.id, now)
    this.duelInvite = { direction: 'out', duelId, peerId: peer.id, name: peer.name, mine: stats }
    if (bet) this.duelInvite.bet = bet
    this.say(
      bet
        ? `desafiaste a ${peer.name} por ${bet.stake} XLM de prueba; esperando respuesta`
        : `desafiaste a ${peer.name}; esperando respuesta`
    )
    return true
  }

  answerDuel(accept) {
    const invite = this.duelInvite
    if (!invite || invite.direction !== 'in' || !this.presence) return false
    if (!accept) {
      this.presence.sendDuel('decline', invite.peerId, {
        duelId: invite.duelId,
        reason: 'rechazado'
      })
      this.say(`rechazaste el duelo de ${invite.name}`)
      this.duelInvite = null
      return true
    }
    // Con apuesta nadie entra al Coliseo hasta que los dos depositaron. Quien no
    // tiene una wallet que firme acepta igual, sin apuesta.
    if (invite.bet && this.bets.canBet) return this.bets.agree(invite)
    // Enter first and promise second: an accept the rival acts on must be true.
    const mine = this.duelStats()
    const started = this.startNetworkDuel(invite, invite.stats, mine)
    this.duelInvite = null
    if (!started) {
      this.presence.sendDuel('decline', invite.peerId, { duelId: invite.duelId, reason: 'ocupado' })
      return false
    }
    this.presence.sendDuel('accept', invite.peerId, {
      duelId: invite.duelId,
      stats: mine
    })
    return true
  }

  startNetworkDuel(invite, rivalStats, selfStats) {
    const selfId = this.presence && this.presence.id
    if (!selfId || !invite || !invite.peerId) return false
    const started = this.startDuel(
      { id: invite.peerId, name: invite.name },
      { selfId, rivalId: invite.peerId, rivalStats, selfStats }
    )
    if (!started) return false
    this.duelNetwork = {
      duelId: invite.duelId,
      rivalId: invite.peerId,
      rivalName: invite.name,
      hostId: [selfId, invite.peerId].sort()[0],
      localSeq: 0,
      remoteSeq: 0,
      nextOrder: 0,
      expectedOrder: 1,
      quiet: 0
    }
    return started
  }

  /**
   * Give up a network duel on the way out: this side loses and says so.
   *
   * The host concedes with an ordered step like any other, so the guest replays
   * the same ending. The guest cannot order steps: it closes its own side and
   * sends the verdict naming itself the loser, the one claim a rival can always
   * take at its word. Nothing waits for an answer.
   */
  concedeDuel() {
    const network = this.duelNetwork
    if (!network || !this.duel || !this.duel.active || !this.duelCombat) return false
    if (this.presence && network.hostId === this.presence.id) {
      return this.authorizeDuelStep(this.duel.self, { surrender: true })
    }
    const result = this.duelCombat.surrender(this.duel.self)
    return this.finishDuel(result.reason)
  }

  /** End a network duel with no winner, and ask the rival to do the same. */
  abortDuel(reason) {
    const network = this.duelNetwork
    if (!network || !this.duel) return false
    if (this.presence) {
      this.presence.sendDuel('decline', network.rivalId, { duelId: network.duelId, reason })
    }
    this.say(
      reason === 'desincronizado'
        ? 'se perdio un paso del duelo: duelo sin resultado'
        : `${network.rivalName} no responde: duelo sin resultado`
    )
    return this.finishDuel(reason, { broadcast: false })
  }

  processDuelMessages() {
    if (!this.duelMessages.length) return
    const messages = this.duelMessages
    this.duelMessages = []
    // Without presence there is nobody left to answer or to fight.
    if (!this.presence) return
    for (const message of messages) this.handleDuelMessage(message)
  }

  /**
   * Anota un desafio entrante de `peerId` y dice si ya pasa el cupo del minuto.
   *
   * @param {string} peerId
   * @returns {boolean}
   */
  challengeFlood(peerId) {
    const now = this.now()
    const fresh = (at) => now - at < CHALLENGE_WINDOW_MS && now >= at
    const recent = (this.challengesIn.get(peerId) || []).filter(fresh)
    recent.push(now)
    this.challengesIn.set(peerId, recent)
    // Que el Map no crezca con cada peer que alguna vez desafio.
    if (this.challengesIn.size > 64) {
      for (const [id, times] of this.challengesIn) {
        if (!times.some(fresh)) this.challengesIn.delete(id)
      }
    }
    return recent.length > CHALLENGES_PER_MINUTE
  }

  handleDuelMessage(message) {
    if (!message || !message.kind) return false
    if (message.kind === 'peer-leave') {
      if (this.duelInvite && this.duelInvite.peerId === message.id) {
        this.say(`${cleanName(message.name)} se desconecto antes del duelo`)
        const invite = this.duelInvite
        this.duelInvite = null
        this.bets.left(invite)
      }
      if (this.duelNetwork && this.duelNetwork.rivalId === message.id) {
        // Silence does not say who lost the line, and both sides can hear it,
        // so it ends the duel unscored. Leaving on purpose concedes first.
        this.say(`${cleanName(message.name)} se desconecto: duelo sin resultado`)
        this.finishDuel('desconexion', { broadcast: false })
      }
      return true
    }

    if (message.kind === 'challenge') {
      // Mas de CHALLENGES_PER_MINUTE desafios del mismo peer en un minuto es
      // insistir: se rechazan solos, sin abrir otro cartel.
      if (this.challengeFlood(message.from)) {
        this.presence.sendDuel('decline', message.from, {
          duelId: message.duelId,
          reason: 'demasiados desafios'
        })
        return false
      }
      if (
        this.field ||
        this.shop ||
        this.travelOpen ||
        this.skillsOpen ||
        this.partyOpen ||
        this.smithy ||
        this.duel ||
        this.duelInvite
      ) {
        this.presence.sendDuel('decline', message.from, {
          duelId: message.duelId,
          reason: 'ocupado'
        })
        return false
      }
      const peer = this.others(this.walker.mapId).find((candidate) => candidate.id === message.from)
      if (!peer) return false
      this.duelInvite = {
        direction: 'in',
        duelId: message.duelId,
        peerId: message.from,
        name: message.fromName,
        stats: message.stats,
        // El Enter que iba para la charla no puede aceptar un duelo.
        since: this.talk ? this.now() : 0
      }
      this.closeTalk()
      const bet = message.bet
      if (bet && WALLET) {
        this.duelInvite.bet = bet
        this.say(`${message.fromName} te desafia por ${bet.stake} XLM de prueba`)
        this.say(
          this.bets.canBet
            ? 'enter acepta la apuesta, n rechaza'
            : this.wallet.canConnect
              ? 'c conecta tu wallet para apostar, enter acepta sin apuesta, n rechaza'
              : 'enter acepta sin apuesta, n rechaza'
        )
      } else this.say(`${message.fromName} te desafia: enter acepta, n rechaza`)
      // Lo forjado se ve antes de aceptar (docs/forja.md, el duelo).
      const gear = duelGearLabel(message.stats)
      if (gear) this.say(`${message.fromName} llega al duelo con ${gear}`)
      return true
    }

    const invite = this.duelInvite
    const network = this.duelNetwork
    if (message.kind === 'accept') {
      if (
        !invite ||
        invite.direction !== 'out' ||
        invite.duelId !== message.duelId ||
        invite.peerId !== message.from
      ) {
        // The rival already walked into the Coliseum for a challenge this side
        // no longer holds: send it back instead of leaving it there alone.
        if (!network || network.duelId !== message.duelId) {
          this.presence.sendDuel('decline', message.from, {
            duelId: message.duelId,
            reason: 'cancelado'
          })
        }
        return false
      }
      if (invite.bet && message.bet) {
        if (invite.deal) return false
        if (this.field || this.shop) return this.bets.callOff(invite, 'ocupado')
        this.bets.deposit(invite, message)
        return true
      }
      if (invite.bet) this.say(`${invite.name} no tiene una wallet que firme: duelo sin apuesta`)
      const started = this.startNetworkDuel(invite, message.stats, invite.mine)
      this.duelInvite = null
      if (!started) {
        this.presence.sendDuel('decline', message.from, {
          duelId: message.duelId,
          reason: 'ocupado'
        })
        this.say(`${invite.name} acepto, pero estabas ocupado: duelo cancelado`)
      }
      return !!started
    }
    if (message.kind === 'decline') {
      // After the accept, a decline calls the duel off: nobody wins it.
      if (network && network.duelId === message.duelId && network.rivalId === message.from) {
        this.say(`${network.rivalName} cancelo el duelo: duelo sin resultado`)
        return this.finishDuel('cancelado', { broadcast: false })
      }
      if (!invite || invite.duelId !== message.duelId || invite.peerId !== message.from) {
        return false
      }
      this.say(
        invite.direction === 'in'
          ? `${invite.name} retiro el desafio`
          : `${invite.name} no acepto el duelo`
      )
      this.duelInvite = null
      this.bets.left(invite)
      return true
    }
    if (message.kind === 'bet') return this.bets.receive(message)

    if (!network || network.duelId !== message.duelId || network.rivalId !== message.from) {
      return false
    }
    if (message.kind === 'result') {
      // Two verdicts count: the host's, which orders the duel, and a rival
      // conceding its own defeat. A guest never declares itself the winner.
      const fighters = [this.duel.self, this.duel.rival]
      const valid =
        fighters.includes(message.winner) &&
        fighters.includes(message.loser) &&
        message.winner !== message.loser
      if (!valid || (message.from !== network.hostId && message.loser !== message.from)) {
        return false
      }
      this.duelCombat.surrender(message.loser, message.reason)
      return this.finishDuel(message.reason, { broadcast: false })
    }
    if (message.kind === 'intent') {
      if (network.hostId !== this.presence.id || message.seq <= network.remoteSeq) return false
      network.remoteSeq = message.seq
      return this.authorizeDuelStep(message.from, message.input)
    }
    if (message.kind === 'step') {
      if (message.from !== network.hostId || network.hostId === this.presence.id) return false
      if (message.order < network.expectedOrder) return false
      // A step that never arrived cannot be replayed: stop rather than drift.
      if (message.order > network.expectedOrder) return this.abortDuel('desincronizado')
      network.expectedOrder++
      network.quiet = 0
      this.duelInput(message.actor, message.input)
      return true
    }
    return false
  }

  authorizeDuelStep(actor, input) {
    const network = this.duelNetwork
    if (!network || !this.presence || network.hostId !== this.presence.id) return false
    const order = ++network.nextOrder
    const duelId = network.duelId
    const rivalId = network.rivalId
    // The step leaves before its result, so the guest replays the closing blow.
    this.presence.sendDuel('step', rivalId, { duelId, order, actor, input })
    this.duelInput(actor, input)
    return true
  }

  sendDuelInput(input) {
    const network = this.duelNetwork
    if (!network || !this.presence) return this.duelInput(this.duel.self, input)
    if (network.hostId === this.presence.id) return this.authorizeDuelStep(this.duel.self, input)
    return this.presence.sendDuel('intent', network.rivalId, {
      duelId: network.duelId,
      seq: ++network.localSeq,
      input
    })
  }

  /**
   * Enter a duel accepted by the multiplayer/contract layer.
   *
   * This deliberately takes plain ids and stat snapshots. Network negotiation
   * and Soroban settlement can call it without becoming part of rendering or
   * persistent save data.
   */
  startDuel(rival, options = {}) {
    if (this.title || this.field || this.shop || (this.duel && this.duel.active)) return false
    const rivalName = cleanName(rival && rival.name ? rival.name : rival)
    const selfId = String(options.selfId || (this.presence && this.presence.id) || this.name)
    let rivalId = String(options.rivalId || (rival && rival.id) || rivalName)
    if (rivalId === selfId) rivalId += ':rival'

    const session = new Duel({ arena: MAPS.coliseum, self: selfId, rival: rivalId })
    const from = { mapId: this.walker.mapId, x: this.walker.x, y: this.walker.y }
    const spawn = session.begin(from)
    const selfStats = options.selfStats || this.duelStats()
    const combat = new DuelCombat({
      session,
      selfStats,
      rivalStats: options.rivalStats || selfStats
    })

    this.duel = session
    this.duelCombat = combat
    this.walletOpen = false
    this.travelOpen = false
    this.closeSkills()
    this.closeSmithy()
    this.closeParty()
    this.closeTalk()
    this.duelNames = { [selfId]: this.name, [rivalId]: rivalName }
    this.lastDuelResult = null
    this.walker.placeAt(spawn.mapId, spawn.x, spawn.y)
    this.say(`duelo contra ${rivalName}: acercate, mira tu alcance y ataca con f`)
    this.announce()
    return combat.snapshot(selfId)
  }

  duelName(identity) {
    return (this.duelNames && this.duelNames[identity]) || cleanName(identity)
  }

  /** Apply an ordered local or remote input to the deterministic duel state. */
  duelInput(identity, input = {}) {
    if (!this.duel || !this.duel.active || !this.duelCombat) return null
    let fighter = null
    try {
      fighter = this.duelCombat.fighter(identity)
    } catch {
      // The transport boundary is public input. An unknown peer is ignored;
      // malformed traffic must not end a real duel or crash the game loop.
      return null
    }
    if (input.dx || input.dy) {
      const dx = Math.sign(Number(input.dx) || 0)
      const dy = Math.sign(Number(input.dy) || 0)
      this.duelCombat.place(identity, fighter.x + dx, fighter.y + dy)
      if (String(identity) === this.duel.self) {
        const self = this.duelCombat.fighter(identity)
        this.walker.placeAt('coliseum', self.x, self.y)
        this.announce()
      }
    }
    if (input.tick) return this.tickDuel()
    if (input.surrender) {
      const result = this.duelCombat.surrender(identity)
      this.finishDuel(result.reason)
      return { type: 'duel-over', result }
    }
    // L8: armar la tecnica o el golpe de escudo (sin acuerdo no hace nada).
    if (input.skill) return this.duelEvent(this.duelCombat.useSkill(identity, input.skill))
    if (!input.attack) return this.duelCombat.snapshot(this.duel.self)

    return this.duelEvent(this.duelCombat.attack(identity))
  }

  /**
   * Un tick ordenado del reloj del duelo. El golpe preparado antes (L7) cae
   * aca, en el mismo tick en los dos pares.
   */
  tickDuel() {
    const snap = this.duelCombat.tick()
    for (const event of snap.events || []) {
      if (!this.duel) break
      this.duelEvent(event)
    }
    return this.duel && this.duelCombat ? this.duelCombat.snapshot(this.duel.self) : snap
  }

  /** Dice lo que hizo una accion del duelo y lo cierra si lo decidio. */
  duelEvent(event) {
    const mine = String(event.by) === String(this.duel && this.duel.self)
    if (event.type === 'duel-hit') {
      // Con una activa (L8): su nombre, el de la tecnica del arma de quien pega.
      const skill = event.skill
        ? ` (${activeName(event.skill, this.duelCombat.fighter(event.by).weapon)})`
        : ''
      this.say(
        `${this.duelName(event.by)} golpea a ${this.duelName(event.target)} por ${event.damage}${skill}`
      )
    } else if (event.type === 'duel-skill') {
      const name = activeName(event.id, this.duelCombat.fighter(event.by).weapon)
      this.say(
        mine
          ? `${name}: sale con tu proximo golpe (f)`
          : `${this.duelName(event.by)} prepara ${name}`
      )
    } else if (event.type === 'duel-skill-no') {
      // La razon solo la ve el que apreto.
      if (mine) this.say(event.reason)
    } else if (event.type === 'duel-miss') {
      // Lo que falla el rival no es de tu arma.
      if (mine) this.hint(`fuera de alcance: ${event.distance}, tu arma llega ${event.reach}`)
      else this.say(`${this.duelName(event.by)} pega al aire`)
    } else if (event.type === 'duel-cooldown') {
      if (mine) this.hint('arma recargando')
    }
    if (event.result) this.finishDuel(event.result.reason)
    return event
  }

  finishDuel(reason = 'termino', options = {}) {
    if (!this.duel) return false
    const result = this.duelCombat && this.duelCombat.result
    const network = this.duelNetwork
    if (
      options.broadcast !== false &&
      result &&
      network &&
      this.presence &&
      typeof this.presence.sendDuel === 'function'
    ) {
      this.presence.sendDuel('result', network.rivalId, {
        duelId: network.duelId,
        winner: result.winner,
        loser: result.loser,
        reason: result.reason
      })
    }
    const won = result && result.winner === this.duel.self
    const back = this.duel.end(reason)
    this.lastDuelResult = result ? { ...result } : null
    if (result) {
      this.player.recordDuel(result.winner === this.duel.self)
      this.say(`duelo terminado: gana ${this.duelName(result.winner)}`)
      this.wallet.pending = {
        kind: 'duel-result',
        duelId: network ? network.duelId : null,
        winner: result.winner,
        loser: result.loser,
        reason: result.reason
      }
    } else this.say('duelo terminado')
    this.duelCombat = null
    this.duelNames = null
    this.duel = null
    this.duelNetwork = null
    if (back && MAPS[back.mapId]) this.walker.placeAt(back.mapId, back.x, back.y)
    else this.walker.travel('city')
    this.announce()
    if (network && network.bet) {
      this.bets.finished(network.bet, result ? (won ? 'won' : 'lost') : 'draw')
    }
    return true
  }

  surrenderDuel() {
    if (!this.duel || !this.duel.active || !this.duelCombat) return false
    const result = this.duelCombat.surrender(this.duel.self)
    return this.finishDuel(result.reason)
  }

  /** Attack the world boss while preserving free movement for dodging powers. */
  attackWorldBoss() {
    if (!this.field || this.field.combat || this.field.mode !== 'boss') return false
    const equipped = this.player.snapshot().equipped || {}
    // Rapida y pesada no cuentan contra el Coloso: su golpe escalado y su
    // defensa rompen la cuenta que conserva el dano (docs/forja.md).
    const weapon = this.player.fairItem(equipped.left_hand)
    // L8: la tecnica armada suma al golpe antes de escalarlo, con la misma
    // regla que en el campo (Remate mira la vida del Coloso).
    const state = this.bossSkillState()
    const armed = state && state.armed
    const blow = armed ? skillBlow(armed.id, armed.rank, this.bossSkillContext()) : null
    const bonus = blow && blow.ok ? blow.bonus : 0
    const cdMul = blow && blow.ok ? blow.cdMul : 1
    const weaponCd = weapon && weapon.cooldown ? weapon.cooldown : 30
    // L6: el golpe del heroe (1 + el arma) escalado para un jefe que se pelea a
    // ritmo humano, y la recarga del arma en el reloj del juego. Apagado, cada
    // tecla es un golpe del atk del arma, como antes.
    const paced = COMBAT_RULES.bossCooldown
    const attack = {
      damage: paced
        ? Math.round((1 + (weapon ? weapon.atk : 0) + bonus) * COMBAT_RULES.bossStrikeScale)
        : (weapon ? weapon.atk : 1) + bonus,
      reach: weapon ? weapon.reach : 1,
      cooldown: paced ? gameTicks(Math.max(1, Math.round(weaponCd * cdMul))) : 0
    }
    const events = this.field.attackBoss(attack)
    // Un golpe que pego cuenta para las esperas, y gasta la tecnica armada.
    if (state && events.some((event) => event.type === 'boss-damaged')) {
      for (const id of Object.keys(state.wait)) {
        if (state.wait[id] > 0) state.wait[id]--
      }
      if (blow && blow.ok) {
        state.armed = null
        state.wait[armed.id] = blow.wait
        this.say(`${activeName(armed.id, weapon)}: +${bonus} al golpe`)
      }
    }
    this.drain(events)
    this.drainNews()
    return true
  }

  /** Capitulo Cero: volver por la puerta boreal a las ruinas volcanicas, o al reino si nunca se cruzaron. */
  leaveChapterZero() {
    const back = this.chapterZeroReturn
    if (chapterZero.portalLeadsHome(this)) {
      // A hero who started straight in Chapter Zero never crossed the ruins:
      // behind the portal the Colossus would still stand, with the boreal gate
      // sealed. The portal takes them home to their capital instead.
      const home = MAPS[realmDefinition(this.realm).mapId] || MAPS.city
      this.field = null
      this.meadowField = null
      this.meadowReturn = null
      this.dungeonState = null
      this.walker.travel(home.id)
      this.announce()
      this.seen = new Set()
      this.say('atraviesas el portal del arribo y vuelves a tu reino')
      return
    }
    this.field = new BossZone({
      player: this.player,
      script: this.scriptSource,
      seed: this.fieldSeed(),
      state: this.worldBossState,
      x: back && back.x,
      y: back && back.y
    })
    if (!back) {
      this.field.player.x = this.field.borealGate.x
      this.field.player.y = this.field.borealGate.y + 2
    }
    this.worldBossState = this.field.toJSON()
    this.seen = new Set()
    this.say('atraviesas la puerta boreal y vuelves a las ruinas volcanicas')
  }

  /** Swap dungeon floors while carrying the same run, player sheet and corpses. */
  openDungeonFloor(floor, direction = 'down') {
    if (this.field && this.field.mode === 'dungeon') this.dungeonState = this.field.state
    const next = new Dungeon({
      floor,
      player: this.player,
      script: this.scriptSource,
      seed: this.fieldSeed(),
      state: this.dungeonState
    })
    this.dungeonState = next.state
    if (direction === 'up' && next.layout.down) {
      next.player.x = next.layout.down.x - 2
      next.player.y = next.layout.down.y
    }
    this.field = next
    this.seen = new Set()
    return next
  }

  // --- Descubrir y viajar (lib/discovery.js) ---------------------------------

  /**
   * La region y la celda del heroe, con los ids de region de la pagina
   * (tripo-estado.js regionOf), y las medidas de ese mapa para la niebla.
   * @returns {{region: string, x: number, y: number, width: number, height: number}}
   */
  whereabouts() {
    const field = this.field
    if (field && field.player) {
      let region = 'field'
      if (field.mode === 'dungeon') region = 'crypt-' + (Math.floor(Number(field.floor)) || 1)
      else if (field.mode === 'barbarian-camp' && field.camp) region = 'camp:' + field.camp.id
      else if (field.mode === 'boss') region = 'boss'
      else if (chapterZero.owns(field)) region = chapterZero.region(field)
      else if (sur.owns(field)) region = 'sur'
      else if (norte.owns(field)) region = 'norte-' + field.place
      return {
        region,
        x: field.player.x,
        y: field.player.y,
        width: field.width,
        height: field.height
      }
    }
    const map = this.walker.map
    return {
      region: this.walker.mapId,
      x: this.walker.x,
      y: this.walker.y,
      width: map.width,
      height: map.height
    }
  }

  /**
   * Despejar la niebla donde esta el heroe y descubrir la piedra de viaje que
   * tenga al lado. Se llama despues de cada paso, tecla y tick: si la celda no
   * cambio no hace nada.
   * @returns {object|null} la piedra recien descubierta
   */
  explore() {
    if (this.title || !this.player || !this.player.atlas) return null
    const at = this.whereabouts()
    const key = `${at.region}:${at.x}:${at.y}`
    if (key === this.exploredAt) return null
    this.exploredAt = key
    // Por donde pasa el que lo sigue. Un salto (una puerta, un viaje) empieza de nuevo.
    const last = this.trail[0]
    const near = last && last.region === at.region
    if (!near || Math.max(Math.abs(last.x - at.x), Math.abs(last.y - at.y)) > 2) this.trail = []
    this.trail.unshift({ region: at.region, x: at.x, y: at.y })
    if (this.trail.length > FOLLOW) this.trail.length = FOLLOW
    this.player.atlas.reveal(at.region, at.x, at.y, at.width, at.height)
    const stone = nearWaystone(at.region, at.x, at.y)
    if (!stone || !this.player.atlas.discover(stone.id)) return null
    this.say(`descubriste una piedra de viaje: ${stone.name}. pulsa m para viajar`)
    return stone
  }

  /**
   * Las piedras de viaje de una region como celdas para la terminal: (*) en
   * cian si ya se descubrio, (?) en gris si todavia no.
   * @param {string} region
   * @returns {Array<{x: number, y: number, glyph: string, color: string}>}
   */
  waystoneMarks(region) {
    const marks = []
    for (const stone of WAYSTONES) {
      if (stone.region !== region) continue
      const known = !!(this.player && this.player.atlas && this.player.atlas.knows(stone.id))
      const color = known ? 'cyan' : 'gray'
      marks.push(
        { x: stone.x - 1, y: stone.y, glyph: '(', color },
        { x: stone.x, y: stone.y, glyph: known ? '*' : '?', color },
        { x: stone.x + 1, y: stone.y, glyph: ')', color }
      )
    }
    return marks
  }

  /** La piedra de viaje junto al heroe, o null. */
  nearbyWaystone() {
    if (this.title) return null
    const at = this.whereabouts()
    return nearWaystone(at.region, at.x, at.y)
  }

  /** Desde donde se viajaria, como lo piden las reglas de lib/discovery.js. */
  travelSpot() {
    const at = this.whereabouts()
    return {
      knows: (id) => this.player.atlas.knows(id),
      region: at.region,
      x: at.x,
      y: at.y,
      fighting: !!(this.field && this.field.combat),
      duel: !!(this.duel && this.duel.active),
      challenge: !!this.duelInvite,
      gold: this.player.gold
    }
  }

  /** Por que no se puede viajar desde aca ({ reason, text }), o null. */
  travelBlocked() {
    if (this.title) return { ok: false, reason: 'title', text: '' }
    return travelBlocked(this.travelSpot())
  }

  /**
   * Todas las piedras, en el orden de WAYSTONES: si se conoce, si es en la que
   * esta parado y si se puede viajar ahora (con el motivo si no).
   */
  travelList() {
    const spot = this.travelSpot()
    // Las piedras de Hiperborea no se cuentan hasta pisar el continente: la
    // lista no le adelanta el Capitulo Cero a quien no paso la puerta boreal.
    const far = !(this.chapterZero && this.chapterZero.visited)
    const stones = WAYSTONES.filter(
      (stone) => !far || stone.region !== 'hyperborea' || spot.knows(stone.id)
    )
    return stones.map((stone) => {
      const check = travelCheck(spot, stone.id)
      return {
        id: stone.id,
        name: stone.name,
        region: stone.region,
        x: stone.x,
        y: stone.y,
        known: spot.knows(stone.id),
        here: check.reason === 'here',
        ok: check.ok,
        reason: check.reason
      }
    })
  }

  /**
   * Abrir la lista de piedras (M, o E parado en una). Si desde aca no se puede
   * viajar, no se abre: el registro dice por que.
   * @returns {boolean}
   */
  openTravel() {
    const blocked = this.travelBlocked()
    if (blocked) {
      if (blocked.text) this.say(blocked.text)
      return false
    }
    const list = this.travelList()
    const first = list.findIndex((stone) => stone.known && stone.ok)
    this.travelCursor = Math.max(0, first === -1 ? list.findIndex((stone) => stone.known) : first)
    this.travelOpen = true
    return true
  }

  /** @param {object} msg */
  travelKey(msg) {
    if (key.matches(msg, 'escape', 'm', 'e')) {
      this.travelOpen = false
      return null
    }
    const list = this.travelList()
    const known = list.map((stone, index) => (stone.known ? index : -1)).filter((i) => i >= 0)
    const at = Math.max(0, known.indexOf(this.travelCursor))
    if (key.matches(msg, 'up', 'w', 'k')) {
      this.travelCursor = known[Math.max(0, at - 1)] ?? this.travelCursor
      return null
    }
    if (key.matches(msg, 'down', 's', 'j')) {
      this.travelCursor = known[Math.min(known.length - 1, at + 1)] ?? this.travelCursor
      return null
    }
    if (key.matches(msg, 'enter', 'space')) {
      const pick = list[this.travelCursor]
      if (pick && pick.known) this.fastTravel(pick.id)
    }
    return null
  }

  /**
   * Viajar a una piedra de viaje ya descubierta.
   *
   * Las reglas son las de lib/discovery.js travelCheck: no en un combate, un
   * duelo o con un desafio pendiente, no desde la cripta, un campamento o las
   * ruinas del Coloso, y no a la piedra donde ya se esta. A la pradera se llega
   * con el mismo campo si ya se estaba en ella; a un mapa fijo, en la celda de
   * la piedra. Despues se anuncia la posicion nueva a los demas.
   *
   * @param {string} id
   * @returns {{ok: boolean, reason: string|null, text: string}}
   */
  fastTravel(id) {
    if (this.title) return { ok: false, reason: 'title', text: '' }
    const check = travelCheck(this.travelSpot(), id)
    if (!check.ok) {
      this.say(check.text)
      return check
    }
    const stone = waystoneById(id)
    if (check.fee > 0) this.player.gold -= check.fee
    this.travelOpen = false
    // Lo andado en Hiperborea queda en su estado antes de cambiar de campo.
    if (chapterZero.owns(this.field)) chapterZero.capture(this)
    if (stone.region === 'hyperborea') {
      chapterZero.travel(this, stone)
    } else if (stone.region === 'field') {
      if (!this.field || this.field.mode !== 'field') {
        // Del lado de NOX se entra por su porton, como caminando.
        this.field = new Field({
          player: this.player,
          seed: this.fieldSeed(),
          script: this.scriptSource,
          clearedSettlements: this.barbarianState.cleared,
          arrival: stone.kingdom === 'nox' ? 'nox' : 'runa'
        })
      }
      this.field.player.x = stone.x
      this.field.player.y = stone.y
    } else {
      this.field = null
      this.walker.placeAt(stone.region, stone.x, stone.y)
    }
    // Lo que se recordaba para volver por una puerta ya no vale: se llego de otro lado.
    this.meadowField = null
    this.meadowReturn = null
    this.dungeonState = null
    this.castleReturn = null
    this.dungeonReturn = null
    this.seen = new Set()
    this.say(
      check.fee > 0
        ? `viaje rapido: ${stone.name} (-${check.fee} oro)`
        : `viaje rapido: ${stone.name}`
    )
    this.explore()
    this.announce()
    return { ok: true, reason: null, text: '', id: stone.id }
  }

  /** Return from the field with one explicit key when no fight is active. */
  returnToCity() {
    if (!this.field) return false
    if (this.field.combat) {
      this.say('no podes volver a tu reino durante un combate')
      return false
    }
    const chapterZeroBlocked =
      chapterZero.returnBlocked(this.field) ||
      sur.returnBlocked(this.field) ||
      norte.returnBlocked(this.field)
    if (chapterZeroBlocked) {
      this.say(chapterZeroBlocked)
      return false
    }
    if (this.field.mode === 'dungeon') {
      this.say('en la mazmorra debes volver por las escaleras marcadas con ^')
      return false
    }
    if (this.field.mode === 'barbarian-camp') {
      this.say('debes salir del asentamiento por la puerta marcada con U')
      return false
    }
    if (this.field.mode === 'boss') {
      this.say('debes volver al yermo atravesando el portal marcado con O')
      return false
    }
    // Cada heroe vuelve a su capital: un ciudadano de NOX no cae en RUNA.
    this.drain([{ type: realmDefinition(this.realm).mapId === 'nox' ? 'nox' : 'town', via: 'key' }])
    return true
  }

  /** The local name of a service building, when the current map renames it. */
  serviceName(id) {
    if (!this.walker || this.walker.mapId !== 'nox') return null
    const building = NOX_BUILDINGS.find((b) => b.id === id)
    return building ? building.name : null
  }

  walletKey(msg) {
    if (!WALLET) {
      if (key.matches(msg, 'escape', 'v')) this.walletOpen = false
      return null
    }
    if (this.walletEditing) {
      if (key.matches(msg, 'escape')) {
        this.walletEditing = false
        this.walletError = ''
      } else if (key.matches(msg, 'enter')) {
        const cosmos = this.walletLinking === 'cosmos'
        const linked = cosmos
          ? this.wallet.linkExternal(this.walletInput.value)
          : this.wallet.link(this.walletInput.value)
        if (linked) {
          this.walletEditing = false
          this.walletLinking = null
          this.walletError = ''
          this.say(
            `${cosmos ? 'Cosmos Wallet vinculada' : 'wallet vinculada'}: ${this.wallet.short}`
          )
        } else {
          this.walletError = this.wallet.error
        }
      } else {
        const updated = this.walletInput.update(msg)
        this.walletInput = updated[0]
      }
      return null
    }
    if (key.matches(msg, 'escape', 'v')) {
      this.walletOpen = false
      return null
    }
    if (key.matches(msg, 'c') && this.wallet.canConnect && !this.walletBusy) {
      this.connectWallet()
      return null
    }
    // Mientras Freighter contesta no se edita ni se desvincula: la respuesta
    // vincularia su cuenta encima de lo que el jugador acaba de hacer.
    if (this.walletBusy && key.matches(msg, 'enter', 'a', 'x', 'k')) return null
    if (key.matches(msg, 'n')) {
      this.walletGuide = !this.walletGuide
      return null
    }
    // Cosmos Wallet: se pega la direccion G... que muestra la app. Cosmos no
    // habla con la pagina, asi que no hay nada que conectar.
    const cosmos = key.matches(msg, 'k') && this.wallet.canLinkExternal
    if (cosmos || key.matches(msg, 'enter', 'a')) {
      this.walletInput = textinput
        .create({ value: this.wallet.address || '', placeholder: 'G...', charLimit: 56 })
        .focus()
      this.walletEditing = true
      this.walletLinking = cosmos ? 'cosmos' : null
      this.walletError = ''
      return null
    }
    // La apuesta del proximo desafio, y lo que falte de una ya jugada.
    if (key.matches(msg, 'b')) this.bets.raise()
    else if (key.matches(msg, 'p')) this.bets.resolve()
    if (key.matches(msg, 'x') && this.wallet.linked && !this.bets.busy) {
      this.wallet.disconnect()
      this.bets.amount = 0
      this.say('wallet desvinculada')
    }
    return null
  }

  /**
   * Conecta el firmante externo. La espera no frena el cuadro: la pantalla dice
   * "conectando" hasta que la wallet contesta.
   */
  connectWallet() {
    this.walletBusy = true
    this.walletError = ''
    return this.wallet.connectSigner().then(
      () => {
        this.walletBusy = false
        this.walletGuide = false
        this.say(`firma externa conectada: ${this.wallet.short}`)
      },
      (error) => {
        this.walletBusy = false
        this.walletError = (error && error.message) || 'no se pudo conectar la wallet'
        // Conectando desde el cartel de un desafio, la pantalla de la V no esta.
        if (!this.walletOpen) this.say(this.walletError)
      }
    )
  }

  /** Leer de donde sale el relato: arriba y abajo corren el texto. */
  surPageKey(msg) {
    if (key.matches(msg, 'escape', 'e', 'enter')) {
      this.surPage = null
      return null
    }
    const by = key.matches(msg, 'down', 's', 'j') ? 1 : key.matches(msg, 'up', 'w', 'k') ? -1 : 0
    const last = withLanguage(this.language, () =>
      render.sourceOverflow(sur.page(), this.width, this.height)
    )
    this.surPage.offset = clampNumber(this.surPage.offset + by, 0, last)
    return null
  }

  /** La encrucijada del norte y sus fuentes: elegir con arriba y abajo, o leer. */
  nortePageKey(msg) {
    const move = key.matches(msg, 'down', 's', 'j') ? 1 : key.matches(msg, 'up', 'w', 'k') ? -1 : 0
    const last = withLanguage(this.language, () =>
      render.sourceOverflow(norte.page(this.nortePage), this.width, this.height)
    )
    const press = {
      move,
      ok: key.matches(msg, 'e', 'enter', 'space'),
      close: key.matches(msg, 'escape')
    }
    if (norte.pageKey(this, press, last)) {
      this.explore()
      this.announceAway()
    }
    return null
  }

  rankingKey(msg) {
    if (key.matches(msg, 'escape', 'e')) this.rankingOpen = false
    else if (key.matches(msg, 'left', 'a', 'h', 'right', 'd', 'l', 'tab')) {
      this.rankingTab = this.rankingTab === 'level' ? 'pvp' : 'level'
    }
    return null
  }

  /**
   * @param {object} msg
   * @returns {object|null} a Cmd
   */
  onKey(msg) {
    const enter = key.matches(msg, 'enter', 'space')
    const held = enter && this.now() - this.enterAt < HELD_MS
    if (enter) this.enterAt = this.now()
    if (key.matches(msg, 'ctrl+c')) {
      this.stopPresence()
      return quit
    }
    if (this.controlsOpen) {
      if (key.matches(msg, 'escape', '?', 'enter', 'space')) this.controlsOpen = false
      return null
    }
    if (!this.naming && !this.walletEditing && key.matches(msg, '?')) {
      this.controlsOpen = true
      return null
    }
    if (this.title) {
      if (this.naming) {
        if (key.matches(msg, 'escape')) {
          this.naming = false
          this.nameError = ''
          this.pendingSlot = null
          this.replacing = ''
          this.menuPage = this.namingReturnPage || 'main'
        } else if (key.matches(msg, 'enter')) {
          this.beginNewGame()
        } else if (key.matches(msg, 'left')) {
          this.realmCursor = (this.realmCursor + REALMS.length - 1) % REALMS.length
          this.nameError = ''
        } else if (key.matches(msg, 'right', 'tab')) {
          this.realmCursor = (this.realmCursor + 1) % REALMS.length
          this.nameError = ''
        } else if (key.matches(msg, 'up')) {
          this.turnCuerpo(-1)
        } else if (key.matches(msg, 'down')) {
          this.turnCuerpo(1)
        } else {
          this.nameError = ''
          const updated = this.nameInput.update(msg)
          this.nameInput = updated[0]
        }
        return null
      }
      if (key.matches(msg, 'q')) {
        this.stopPresence()
        return quit
      }

      if (this.menuPage === 'main') {
        if (key.matches(msg, 'l')) {
          this.language = this.language === 'en' ? 'es' : 'en'
          return null
        }
        if (key.matches(msg, 'up', 'w', 'k')) {
          this.menuCursor = (this.menuCursor + 4) % 5
          this.menuMessage = ''
          return null
        }
        if (key.matches(msg, 'down', 's', 'j')) {
          this.menuCursor = (this.menuCursor + 1) % 5
          this.menuMessage = ''
          return null
        }
        if (key.matches(msg, 'n')) {
          this.beginNewFromMenu()
          return null
        }
        if (key.matches(msg, 'enter', 'space')) {
          const result = this.activateMainMenu()
          return result && result !== true ? result : null
        }
        return null
      }

      if (key.matches(msg, 'escape')) {
        this.menuPage = 'main'
        this.menuCursor = this.playableSlots().length > 0 ? 0 : 1
        this.menuMessage = ''
        return null
      }
      if (key.matches(msg, 'up', 'w', 'k')) {
        this.slotCursor = (this.slotCursor + SLOT_COUNT - 1) % SLOT_COUNT
        this.menuMessage = ''
        return null
      }
      if (key.matches(msg, 'down', 's', 'j')) {
        this.slotCursor = (this.slotCursor + 1) % SLOT_COUNT
        this.menuMessage = ''
        return null
      }
      if (key.matches(msg, 'n')) {
        this.startNaming()
        return null
      }
      if (key.matches(msg, 'enter', 'space')) {
        const selected = this.selectedSlot()
        if (selected && selected.newer) {
          this.menuMessage =
            'esa partida la guardo una version mas nueva del juego: actualizalo para abrirla'
        } else if (selected && !selected.empty && !selected.corrupt) {
          this.loadSlot(selected.slot)
        } else {
          this.menuMessage = 'esa ranura esta vacia: pulsa N para crear una partida ahi'
        }
      }
      return null
    }

    if (this.inventoryOpen) return this.inventoryKey(msg)
    if (this.walletOpen) return this.walletKey(msg)
    if (this.rankingOpen) return this.rankingKey(msg)
    if (this.surPage) return this.surPageKey(msg)
    if (this.nortePage) return this.nortePageKey(msg)
    if (this.travelOpen) return this.travelKey(msg)
    if (this.skillsOpen) return this.skillsKey(msg)
    if (this.partyOpen) return this.partyKey(msg)
    if (this.talk) return this.talkKey(msg, held)
    if (this.smithy) return this.smithyKey(msg)

    // Con los depositos en marcha solo se espera, o se cancela.
    if (this.duelInvite && this.duelInvite.deal) {
      if (key.matches(msg, 'n', 'escape')) this.bets.callOff(this.duelInvite, 'cancelado')
      return null
    }

    if (key.matches(msg, 'v') && !this.duel && !this.field && !this.shop) {
      this.walletOpen = true
      this.walletError = ''
      this.walletGuide = false
      return null
    }

    if (key.matches(msg, 'q')) {
      this.stopPresence()
      return quit
    }

    if (this.shop) return this.shopKey(msg)

    if (key.matches(msg, 'i') && !this.duel && !(this.field && this.field.combat)) {
      this.openInventory(false)
      return null
    }

    // C abre las habilidades fuera de la pelea (L8).
    if (key.matches(msg, SKILLS_KEY) && !this.duelInvite) {
      this.openSkills()
      return null
    }

    // U abre el grupo fuera de la pelea.
    if (key.matches(msg, PARTY_KEY) && !this.duelInvite) {
      this.openParty()
      return null
    }

    if (this.duelInvite && this.duelInvite.direction === 'in') {
      if (key.matches(msg, 'c') && this.duelInvite.bet && !this.bets.canBet) {
        if (this.wallet.canConnect && !this.walletBusy) this.connectWallet()
        return null
      }
      const early = this.duelInvite.since && this.now() - this.duelInvite.since < HELD_MS
      if (key.matches(msg, 'enter', 'space') && (held || early)) return null
      if (key.matches(msg, 'enter', 'space', 'y')) this.answerDuel(true)
      else if (key.matches(msg, 'n', 'escape')) this.answerDuel(false)
      return null
    }
    if (this.duelInvite && this.duelInvite.direction === 'out' && key.matches(msg, 'n', 'escape')) {
      const invite = this.duelInvite
      this.presence.sendDuel('decline', invite.peerId, {
        duelId: invite.duelId,
        reason: 'cancelado'
      })
      this.duelInvite = null
      this.say('cancelaste el desafio')
      return null
    }

    if (this.duel && this.duel.active) {
      if (key.matches(msg, 'r', 'escape')) {
        this.sendDuelInput({ surrender: true })
        return null
      }
      if (key.matches(msg, 'space', 'enter', 'f')) {
        this.sendDuelInput({ attack: true })
        return null
      }
      // L8 (fase 2): 1 y 2 arman la tecnica y el golpe de escudo, si los dos
      // lados las acordaron; el segundo aliento nunca va en el duelo.
      if (key.matches(msg, COMBAT_KEYS.wind)) {
        this.say('el segundo aliento no va en el duelo')
        return null
      }
      if (key.matches(msg, COMBAT_KEYS.tech, COMBAT_KEYS.bash)) {
        const id = key.matches(msg, COMBAT_KEYS.tech) ? 'tech' : 'bash'
        const skill = this.duelSkillBar().find((one) => one.id === id)
        if (skill.state === 'ready') this.sendDuelInput({ skill: id })
        else if (skill.state === 'wait') {
          this.say(`${skill.name}: faltan ${skill.wait} golpe${skill.wait === 1 ? '' : 's'}`)
        } else if (skill.state === 'armed') this.say(`${skill.name}: ya esta armada`)
        else if (skill.reason) this.say(skill.reason)
        else this.say(`no aprendiste ${SKILLS[id].name}: pulsa c fuera del duelo`)
        return null
      }
    }

    // M abre las piedras de viaje (en la pagina, M abre el mapa con lo mismo).
    // En un combate, un duelo o un lugar cerrado solo dice por que no se puede.
    if (key.matches(msg, 'm')) {
      this.openTravel()
      return null
    }

    if (key.matches(msg, 'r')) {
      this.loadScript(true)
      return null
    }

    if (this.field && this.field.combat) {
      if (key.matches(msg, 'space', 'enter', 'f')) this.advanceCombat()
      else if (key.matches(msg, COMBAT_KEYS.potion)) this.advanceCombat('potion')
      else if (key.matches(msg, COMBAT_KEYS.guard)) this.advanceCombat('guard')
      else if (key.matches(msg, COMBAT_KEYS.retreat)) this.advanceCombat('retreat')
      else if (key.matches(msg, COMBAT_KEYS.tech)) this.advanceCombat('tech')
      else if (key.matches(msg, COMBAT_KEYS.bash)) this.advanceCombat('bash')
      else if (key.matches(msg, COMBAT_KEYS.wind)) this.advanceCombat('wind')
      else if (key.matches(msg, 't')) this.returnToCity()
      else if (
        key.matches(msg, 'up', 'w', 'k', 'down', 's', 'j', 'left', 'a', 'h', 'right', 'd', 'l')
      ) {
        // Pressing toward the occupied hitbox is also an attack. It keeps the
        // direct contact readable for players who never reach for a second key.
        this.advanceCombat()
      }
      return null
    }

    if (key.matches(msg, 't')) {
      this.returnToCity()
      return null
    }

    // Contra el Coloso las activas van fuera del combate rigido (L8, L6).
    if (this.field && this.field.mode === 'boss') {
      for (const id of ACTIVE_IDS) {
        if (key.matches(msg, COMBAT_KEYS[id])) {
          this.useBossSkill(id)
          return null
        }
      }
    }

    if (key.matches(msg, 'f') && this.field) {
      if (this.field.mode === 'boss') this.attackWorldBoss()
      else if (sur.owns(this.field)) sur.strike(this)
      else if (norte.owns(this.field)) norte.strike(this)
      else this.hint(this.strikeHint())
      return null
    }

    if (key.matches(msg, BOAT_KEY) && sur.enabled(this) && !this.field && !this.shop) {
      sur.start(this)
      this.explore()
      this.announceAway()
      return null
    }

    if (key.matches(msg, ROAD_KEY) && norte.enabled(this) && !this.field && !this.shop) {
      norte.start(this)
      return null
    }

    // Arrows and WASD both walk. Binding only the arrows costs nothing to
    // implement and quietly excludes everyone who reaches for WASD first.
    const step = [
      [['up', 'w', 'k'], 0, -1],
      [['down', 's', 'j'], 0, 1],
      [['left', 'a', 'h'], -1, 0],
      [['right', 'd', 'l'], 1, 0]
    ]
    for (const [names, dx, dy] of step) {
      if (key.matches(msg, ...names)) {
        this.move(dx, dy)
        return null
      }
    }

    if (key.matches(msg, 'e', 'enter', 'space')) {
      if (
        this.field &&
        (this.field.mode === 'field' || this.field.interactive) &&
        typeof this.field.interact === 'function'
      ) {
        // La guia gana; sin nadie cerca, la piedra de viaje abre la lista. Los
        // campos del Capitulo Cero (interactive) hablan y viajan igual.
        const { x, y } = this.field.player
        const near = typeof this.field.personNear === 'function' && this.field.personNear(x, y)
        // Un aventurero que pasa no le gana a la piedra que el heroe tiene al lado.
        if ((!near || near.passing) && this.nearbyWaystone()) {
          this.openTravel()
          return null
        }
        const events = this.field.interact({
          line: (npc) => this.lineOf(npc),
          asides: (id) => asides(id, this.talkState(id)).map((one) => one.es)
        })
        const said = events.find((event) => event.type === 'field-guide')
        if (said) this.spoken = { id: said.id, line: said.line }
        this.drain(events)
        if (said && near) this.openTalk(near)
        return null
      }
      this.enter()
      return null
    }

    return null
  }

  move(dx, dy) {
    this.stepOnce(dx, dy)
    this.explore()
  }

  /** Un paso, sin mirar la niebla: move() la despeja despues. */
  stepOnce(dx, dy) {
    if (this.duelInvite && this.duelInvite.deal) return
    if (this.field) {
      const wasFighting = !!this.field.combat
      this.drain(this.field.walk(dx, dy))
      this.drainNews()
      this.syncCombat(wasFighting)
      return
    }
    if (this.duel && this.duel.active && this.duelCombat) {
      if (this.duelNetwork) {
        this.sendDuelInput({ dx, dy })
        return
      }
      const next = this.duel.clamp(this.walker.x + dx, this.walker.y + dy)
      if (next.x === this.walker.x && next.y === this.walker.y) return
      const stepX = next.x - this.walker.x
      const stepY = next.y - this.walker.y
      if (this.walker.peek(stepX, stepY).solid) return
      const moved = this.duelCombat.place(this.duel.self, next.x, next.y)
      if (moved.moved) {
        this.walker.placeAt('coliseum', moved.x, moved.y)
        this.announce()
      }
      return
    }
    const npc = this.npcAt(this.walker.x + dx, this.walker.y + dy)
    if (npc) {
      this.hint(`${npc.name}, ${npc.role}. pulsa e para hablar`)
      return
    }
    // Doors and map exits activate on contact. Announcing the landed cell
    // first keeps presence honest even when that step immediately opens a UI.
    if (this.walker.move(dx, dy).moved) {
      this.announce()
      if (this.walker.action()) this.enter()
    }
  }

  /** Act on whatever the player is standing on. */
  enter() {
    if (this.field) return

    const action = this.walker.action()
    if (!action) {
      const { npc, landmark, waystone, peer } = this.reach()
      if (npc) this.interactNpc(npc)
      else if (landmark) this.openRanking(landmark.name)
      // Parado en una piedra de viaje, E abre la lista de piedras.
      else if (waystone) this.openTravel()
      else if (peer) this.challengePlayer(peer)
      else this.hint('aca no hay nada')
      return
    }

    switch (action.kind) {
      case 'travel':
        if (this.duel && this.duel.blocksExit()) {
          this.say('el porton queda cerrado durante el duelo; pulsa r para rendirte')
          break
        }
        if (action.to === 'field') {
          const fromNox = this.walker.mapId === 'nox'
          this.field = new Field({
            player: this.player,
            seed: this.fieldSeed(),
            clearedSettlements: this.barbarianState.cleared,
            arrival: fromNox ? 'nox' : 'runa'
          })
          this.field.setScript(this.scriptSource)
          this.say(
            fromNox
              ? 'salis por la puerta sur de NOX a la pradera: RUNA queda al oeste'
              : 'entras a la pradera: RUNA queda en el borde oeste y NOX en el extremo este'
          )
        } else if (action.to === 'castle') {
          this.castleReturn = {
            mapId: this.walker.mapId,
            x: this.walker.x,
            y: Math.min(this.walker.map.height - 2, this.walker.y + 1)
          }
          this.walker.travel('castle')
          this.say('entras al gran salon del castillo')
        } else if (action.to === 'dungeon') {
          this.dungeonReturn = {
            mapId: this.walker.mapId,
            x: this.walker.x,
            y: Math.min(this.walker.map.height - 2, this.walker.y + 1)
          }
          this.walker.travel('dungeon')
          this.say('bajas a las ruinas bajo el castillo')
        } else if (action.returnTo === 'dungeon' && this.dungeonReturn) {
          const back = this.dungeonReturn
          this.walker.placeAt(back.mapId, back.x, back.y)
          this.dungeonReturn = null
          this.say('subis de las ruinas y volves al castillo')
        } else if (action.returnTo === 'castle' && this.castleReturn) {
          const back = this.castleReturn
          this.walker.placeAt(back.mapId, back.x, back.y)
          this.castleReturn = null
          this.say('salis del castillo y volves a la ciudad')
        } else if (action.arrival && MAPS[action.to] && MAPS[action.to].arrivals) {
          const arrival = MAPS[action.to].arrivals[action.arrival]
          if (arrival) this.walker.placeAt(action.to, arrival.x, arrival.y)
          else this.walker.travel(action.to)
          // Para un ciudadano de NOX, la ciudad de enfrente es el reino rival.
          const rival = realmDefinition(this.realm).mapId === 'nox' && action.to === 'city'
          this.say(
            rival
              ? 'cruzas la frontera hacia RUNA, el reino rival'
              : `cruzas la frontera hacia ${MAPS[action.to].name}`
          )
        } else {
          this.walker.travel(action.to)
          if (action.to === 'nox') {
            this.say(
              realmDefinition(this.realm).mapId === 'nox'
                ? 'volves a NOX, tu reino'
                : 'cruzas la frontera hacia el reino enemigo de nox'
            )
          }
        }
        this.announce()
        break

      case 'shop': {
        const s = shops[action.shop]
        if (!s) {
          this.say('esa tienda no abre')
          break
        }
        this.shop = action.shop
        this.cursor = 0
        this.say(`entras a ${this.serviceName(action.shop) || s.name || action.shop}`)
        break
      }

      case 'church':
        this.player.hp = this.player.maxHp
        this.say(
          this.serviceName('church')
            ? `descansas en el ${this.serviceName('church')}, vida al maximo`
            : 'descansas en la iglesia, vida al maximo'
        )
        this.healAlly()
        break

      case 'home':
        this.openInventory(true)
        this.say('abris el cofre de tu hogar')
        break

      case 'tavern':
        this.restAtTavern()
        break

      default:
        this.say('no se que es esto')
    }
  }

  /** @param {object} msg */
  inventoryKey(msg) {
    if (key.matches(msg, 'escape', 'e', 'i')) {
      this.inventoryOpen = false
      this.inventoryHome = false
      return null
    }

    if (this.inventoryHome && key.matches(msg, 'left', 'right', 'tab', 'a', 'd', 'h', 'l')) {
      this.inventoryTab = this.inventoryTab === 'carried' ? 'stored' : 'carried'
      this.inventoryCursor = 0
      return null
    }

    const list = this.inventoryItems(this.inventoryTab)
    if (key.matches(msg, 'up', 'w', 'k')) {
      this.inventoryCursor = Math.max(0, this.inventoryCursor - 1)
      return null
    }
    if (key.matches(msg, 'down', 's', 'j')) {
      this.inventoryCursor = Math.min(Math.max(0, list.length - 1), this.inventoryCursor + 1)
      return null
    }

    const item = list[this.inventoryCursor]
    if (!item) return null

    if (this.inventoryHome && key.matches(msg, 'enter', 'space')) {
      const result =
        this.inventoryTab === 'stored'
          ? this.player.withdraw(item.id)
          : this.player.deposit(item.id)
      this.say(
        result.ok
          ? this.inventoryTab === 'stored'
            ? `retiraste ${item.name} del deposito`
            : `depositaste ${item.name} en tu hogar`
          : result.reason
      )
      const remaining = this.inventoryItems(this.inventoryTab)
      this.inventoryCursor = Math.min(this.inventoryCursor, Math.max(0, remaining.length - 1))
      return null
    }

    if (this.inventoryTab === 'carried' && key.matches(msg, 'enter', 'space')) {
      const result = this.player.equip(item.id)
      this.say(result.ok ? `equipaste ${item.name}` : result.reason)
      this.syncFieldHp()
      return null
    }

    if (this.inventoryTab === 'carried' && key.matches(msg, 'x')) {
      const equipped = this.player.isEquipped(item.id)
      const result = equipped ? this.player.unequip(item.id) : this.player.equip(item.id)
      this.say(result.ok ? `${equipped ? 'quitaste' : 'equipaste'} ${item.name}` : result.reason)
      this.syncFieldHp()
      return null
    }
    return null
  }

  openInventory(home = false) {
    this.inventoryOpen = true
    this.inventoryHome = !!home
    this.inventoryTab = 'carried'
    this.inventoryCursor = 0
    return true
  }

  inventoryItems(tab = this.inventoryTab) {
    const source = tab === 'stored' ? this.player.storage : this.player.items
    const order = new Map(EQUIPMENT_SLOTS.map((slot, index) => [slot, index]))
    return [...source]
      .map((id) => this.player.item(id))
      .filter(Boolean)
      .sort(
        (a, b) =>
          (order.get(a.slot) ?? 99) - (order.get(b.slot) ?? 99) || a.name.localeCompare(b.name)
      )
  }

  /** @param {object} msg */
  shopKey(msg) {
    const list = (browse(this.shop, this.player) || {}).lines || []

    if (key.matches(msg, 'escape', 'e')) {
      this.shop = null
      this.shopConfirm = null
      return null
    }
    // Arriba y abajo en la lista; en la tienda 3D de la pagina los objetos van
    // en fila, asi que izquierda y derecha tambien.
    if (key.matches(msg, 'up', 'left', 'w', 'a', 'k', 'h')) {
      this.cursor = Math.max(0, this.cursor - 1)
      this.shopConfirm = null
      return null
    }
    if (key.matches(msg, 'down', 'right', 's', 'd', 'j', 'l')) {
      this.cursor = Math.min(Math.max(0, list.length - 1), this.cursor + 1)
      this.shopConfirm = null
      return null
    }
    if (key.matches(msg, TALK_KEY)) {
      this.talkToKeeper()
      return null
    }
    // V vende lo elegido a la mitad de su precio (Player.sell).
    if (key.matches(msg, 'v')) {
      const pick = list[this.cursor]
      if (pick) this.shopSell(pick.id)
      return null
    }
    if (key.matches(msg, 'enter', 'space')) {
      const pick = list[this.cursor]
      if (!pick) return null
      const id = pick.id || pick.goodId || pick
      if (this.player.owns(id)) {
        const res = this.player.equip(id)
        this.say(res.ok ? `equipaste ${res.item.name}` : res.reason)
      } else {
        const res = this.player.buy(id, this.shop)
        if (!res.ok) this.say(res.reason)
        else if (res.good.stack) this.say(`compraste ${res.good.name}`)
        else this.say(`compraste y equipaste ${res.good.name}`)
      }
      this.shopConfirm = null
      return null
    }
    if (key.matches(msg, 'x')) {
      const pick = list[this.cursor]
      if (!pick) return null
      const res = this.player.unequip(pick.id)
      this.say(res.ok ? `quitaste ${res.item.name}` : res.reason)
      this.shopConfirm = null
      return null
    }
    return null
  }

  /**
   * Vender en la tienda abierta: la tecla V y la tienda 3D de la pagina. Un
   * objeto mejorado en la herreria pide una segunda V, porque lo forjado se va
   * con el (Player.sell) y la tienda paga lo mismo que por uno a +0.
   * @param {string} id
   * @returns {boolean} si se vendio
   */
  shopSell(id) {
    if (!this.shop) return false
    const deal = this.player.canSell(id, this.shop)
    if (!deal.ok) {
      this.shopConfirm = null
      this.say(deal.reason)
      return false
    }
    const entry = this.player.forge[id]
    const forged = !!(entry && (entry.plus > 0 || entry.temper))
    if (forged && this.shopConfirm !== id) {
      this.shopConfirm = id
      const label = forgeLabel(CONTENT.items[id].name, entry)
      this.say(`v otra vez para vender ${label} por ${deal.paid} de oro: lo forjado se pierde`)
      return false
    }
    this.shopConfirm = null
    const name = (CONTENT.items[id] || consumables[id] || { name: id }).name
    const res = this.player.sell(id, this.shop)
    if (!res.ok) {
      this.say(res.reason)
      return false
    }
    this.say(`vendiste ${name} por ${res.paid} de oro`)
    return true
  }

  /**
   * La tienda abierta tal como la muestran la terminal y la tienda 3D de la
   * pagina (scripts/tripo-tiendas.js): lo que vende con lo que puede el
   * jugador (lib/shop.js browse), el cursor, lo que lleva puesto en cada ranura
   * y el oro. Solo lee. Null sin tienda abierta.
   * @returns {object|null}
   */
  shopModel() {
    if (!this.shop) return null
    const cat = browse(this.shop, this.player)
    if (!cat) return null
    const lines = cat.lines
    const cursor = Math.max(0, Math.min(lines.length - 1, Math.floor(Number(this.cursor) || 0)))
    const worn = {}
    for (const slot of EQUIPMENT_SLOTS) {
      const id = this.player.equipped[slot]
      const item = id ? this.player.item(id) : null
      worn[slot] = item ? { ...item, label: forgeLabel(item.name, entryOf(this.player, id)) } : null
    }
    const mapId = this.walker ? this.walker.mapId : ''
    return {
      id: cat.id,
      name: this.serviceName(this.shop) || cat.name,
      keeper: cat.keeper,
      about: cat.about,
      mapId,
      gold: this.player.gold,
      level: this.player.level,
      potions: this.player.potions,
      potionCap: this.player.econ.potionCap,
      sellRate: this.player.econ.sellRate,
      lines,
      cursor,
      pick: lines[cursor] || null,
      worn,
      confirm: this.shopConfirm || null,
      talk: !!this.keeper()
    }
  }

  // -------------------------------------------------------------------------

  /**
   * Shape the running fight the way the arena wants to draw it.
   *
   * World tracks positions and held objects; arenaPane wants glyphs and
   * coordinates. Neither is wrong, so the translation lives here rather than
   * bending one module to the other.
   *
   * @returns {object|null}
   */
  /**
   * One line for the title screen about who else is out there.
   *
   * The swarm is the part of this game a player cannot see working. Two copies
   * find each other with no server in the middle, and the whole thing happens
   * in complete silence: nothing on screen ever admitted the network existed
   * until somebody happened to walk past you in town. If nobody ever walks
   * past, and on most nights nobody will, the feature may as well not be there.
   *
   * The title is the cheapest honest place to say it, because it is the one
   * screen every player looks at and it costs the game nothing to draw. And it
   * stays honest when the answer is nobody: "buscando jugadores" is a true
   * sentence about a swarm that has found no peers, which is not the same
   * claim as being offline, and the difference is worth showing.
   *
   * @returns {string}
   */
  presenceLine() {
    if (!this.online || !this.presence) return 'modo un jugador'
    if (!this.presenceStarted) return this.title ? 'la red se conecta al comenzar' : 'jugando solo'

    const peers = this.presence.others().length
    if (peers === 1) return '1 jugador mas en linea'
    if (peers > 1) return peers + ' jugadores mas en linea'

    // Connected to somebody who has not said where they are yet. A real state,
    // and a short one, but collapsing it into "buscando" would be a small lie
    // on exactly the screen that is meant to stop the lying.
    const conns = this.presence.conns ? this.presence.conns.size : 0
    if (conns > 0) return 'conectando...'

    return 'buscando jugadores...'
  }

  /**
   * Put the player at the church door after dying.
   *
   * The log said "you wake up in the church" and `walker.travel('city')` left
   * you on `MAPS.city.arrive`, which is the cobble one cell above the gate out
   * to the field. Eleven rows from the church, standing on the doorstep of the
   * thing that just killed you. The healing was real, only the place was wrong,
   * which is the kind of detail that makes a world feel like scenery.
   *
   * The door is found by scanning for its tile rather than by remembering a
   * coordinate, so whoever redraws the town moves the church and this follows
   * it. If the art ever ships without a church, this falls back to the normal
   * arrival instead of dropping the player into a wall.
   */
  wakeInChurch() {
    const homeRealm = realmDefinition(this.realm)
    const city = MAPS[homeRealm.mapId] || MAPS.city
    for (let y = 0; y < city.rows.length; y++) {
      for (let x = 0; x < city.rows[y].length; x++) {
        const tile = TILES[city.rows[y][x]]
        if (tile && tile.enter && tile.enter.kind === 'church') {
          this.walker.placeAt(city.id, x, y)
          return
        }
      }
    }
    this.walker.travel(city.id)
  }

  /**
   * Stable map coordinates for reporting places outside the game.
   * Labels stay deliberately short so X and Y are never clipped by the HUD.
   */
  coordinates() {
    if (this.field) {
      const snap = this.field.snapshot()
      const area =
        chapterZero.area(snap) ||
        sur.area(snap) ||
        norte.area(snap) ||
        (snap.mode === 'dungeon'
          ? `dungeon N${snap.floor}`
          : snap.mode === 'barbarian-camp'
            ? `campamento ${snap.camp.name}`
            : snap.mode === 'boss'
              ? 'world boss'
              : snap.zone || 'pradera')
      return {
        x: Math.round(Number(snap.player.x) || 0),
        y: Math.round(Number(snap.player.y) || 0),
        area
      }
    }

    const labels = {
      city: 'RUNA',
      nox: 'NOX',
      castle: 'castillo',
      dungeon: 'ruinas',
      coliseum: 'coliseo'
    }
    return {
      x: Math.round(Number(this.walker.x) || 0),
      y: Math.round(Number(this.walker.y) || 0),
      area: labels[this.walker.mapId] || this.walker.mapId
    }
  }

  /**
   * Adapt the player snapshot to the names the character sheet actually reads.
   *
   * Three fields were being read under names the snapshot never carried, and
   * because a missing field is `undefined` rather than an error, all three
   * failed quietly and in different ways.
   *
   * `xpNext` never existed, so the experience bar divided by 1. After a single
   * kill it read `18/1` and sat permanently full, and that is the first number
   * a new player ever watches change. The snapshot calls the same quantity
   * `xpneed`, and it also carries `xpinto`, the progress into the current
   * level, which is what a bar drawn between two levels is supposed to show.
   *
   * `left` and `right` never existed either, so both equipment rows read `-`
   * forever. Not only in town: mid fight, with a crossbow in hand and
   * `alcance 14` printed on the arena directly beside them. Two panels on one
   * screen contradicting each other about your gear reads worse than having no
   * panel, because it looks like the game lost track of what you bought.
   *
   * During a fight the truth is the world's `held`. The script picks what to
   * wield and may swap between swings, so the sheet has to follow the fight
   * rather than the persistent record. Out of a fight nothing is in hand at
   * all, so the rows fall back to what the player owns, grouped by the hand
   * each item declares in content.js. Both weapons declare the left hand, so
   * that side can hold two names at once; `row()` truncates, so a long list
   * cannot break the frame.
   *
   * @returns {object} the snapshot, plus the fields statsPanel expects
   */
  sheet() {
    const persistent = this.player.snapshot ? this.player.snapshot() : this.player
    const combat = this.field && this.field.combat
    const duel =
      this.duel && this.duel.active && this.duelCombat
        ? this.duelCombat.snapshot(this.duel.self)
        : null
    const held = combat && combat.world ? combat.world.held : null
    const stats = combat
      ? {
          ...persistent,
          hp: Math.max(0, Math.ceil(combat.world.hero.hp)),
          maxhp: combat.world.hero.base.hp,
          potions: combat.world.potions
        }
      : duel
        ? {
            ...persistent,
            hp: duel.self.hp,
            maxhp: duel.self.maxHp
          }
        : persistent

    let left = null
    let right = null
    let chest = null
    let head = null
    let boots = null

    if (held) {
      left = held.left
      right = held.right
      chest = held.chest
      head = held.head
      boots = held.boots
    } else {
      const worn = stats.equipped || {}
      left = this.player.item(worn.left_hand)
      right = this.player.item(worn.right_hand)
      chest = this.player.item(worn.chest)
      head = this.player.item(worn.head)
      boots = this.player.item(worn.boots)
    }

    const story = this.storySummary()
    return {
      ...stats,
      name: this.name,
      coordinates: this.coordinates(),
      xp: stats.xpinto === undefined ? stats.xp : stats.xpinto,
      xpNext: stats.xpneed || 1,
      left,
      right,
      chest,
      head,
      boots,
      ally: this.allySheet(),
      quest: this.questSummary(),
      // Lo que sigue se ofrece, no arranca solo: la fila avisa que el rey espera.
      story:
        story && story.status !== 'done' && (story.chapter > 1 || story.status !== 'available')
          ? story
          : null
    }
  }

  /** El companero con la vida de ahora: la de la pelea, si hay una. */
  allySheet() {
    const { ally } = this.player
    const world = this.field && this.field.combat && this.field.combat.world
    if (!ally || !world || !world.ally || world.ally.id !== ally.id) return ally
    const hp = Math.max(0, Math.ceil(world.ally.hp))
    return { ...ally, hp, out: hp <= 0 }
  }

  /** The first running side quest; the story has a row of its own. */
  questSummary() {
    for (const quest of Object.values(QUESTS)) {
      const state = this.quests[quest.id]
      if (STORY.includes(quest.id) || !state || state.status !== 'active') continue
      return {
        label: quest.label,
        progress: state.progress,
        count: quest.count,
        ready: state.progress >= quest.count
      }
    }
    return null
  }

  /**
   * The story chapter in play, for the sheet and for the browser tracker:
   * storyStatus() in lib/quests.js plus where the giver stands.
   */
  storySummary() {
    const story = storyStatus(this.quests)
    return story ? { ...story, giver: findNpc(QUESTS[story.id].giver) } : null
  }

  /**
   * Send a hero the king is waiting for to the throne, on a new game and on a
   * load. The story starts at RUNA's throne: heroes born in NOX can still take
   * it, but their own kingdom does not send them there until they do.
   */
  hintStory() {
    const story = storyStatus(this.quests)
    if (!story || story.status !== 'available') return
    if (this.realm === 'runa' || story.chapter > 1) this.say(STORY_HINT)
  }

  arena() {
    const c = this.field && this.field.combat
    if (!c || !c.world) return null
    const w = c.world
    const held = Object.values(w.held)
    const d = w.hero.derive(held)
    const def = CONTENT.foes[w.foeDef.id] || {}
    const heldItems = held.filter(Boolean).map((item) => item.id)
    const visibleItems = heldItems
    const turn = Math.floor(w.tick / COMBAT_TURN_TICKS) + 1

    return {
      span: ARENA,
      over: w.over,
      turn,
      turnTicks: COMBAT_TURN_TICKS,
      hero: {
        glyph: 'o',
        sprite: render.heroSprite({
          frame: turn,
          items: visibleItems,
          initial: nameInitial(this.name)
        }),
        name: 'vos',
        x: Math.round(w.hero.x),
        hp: Math.ceil(w.hero.hp),
        maxhp: w.hero.base.hp,
        reach: d.reach,
        cooldown: w.hero.cooldownLeft,
        cooldownMax: d.cooldown
      },
      foe: {
        glyph: def.glyph || '?',
        portrait: portraits.portraitOf(w.foeDef.id).lines,
        name: w.foe.name,
        x: Math.round(w.foe.x),
        hp: Math.ceil(w.foe.hp),
        maxhp: w.foe.base.hp
      }
    }
  }

  /** La parte de las apuestas en la pantalla de la wallet. */
  betLines(lines, addWrapped) {
    const bets = this.bets
    addWrapped(
      bets.amount
        ? `apuesta del proximo desafio: ${bets.amount} XLM de prueba`
        : 'apuesta del proximo desafio: ninguna'
    )
    lines.push('  B  cambiar la apuesta')
    lines.push('')
    if (bets.open.length) {
      for (const line of bets.lines()) addWrapped(line)
      lines.push('  P  resolver la primera')
      lines.push('')
    }
    if (bets.busy) addWrapped(bets.busy)
    if (bets.error) addWrapped('ERROR: ' + bets.error)
    if (bets.receipt) {
      addWrapped(bets.receipt.text)
      if (bets.receipt.hash) addWrapped(STELLAR_TX + bets.receipt.hash)
    }
    if (bets.busy || bets.error || bets.receipt) lines.push('')
  }

  walletPane(width) {
    if (!WALLET) {
      return [
        '',
        '  PVP',
        '',
        '  para un duelo en linea: O (o pausa, En linea): sala publica o un codigo',
        '  en el Coliseo, E desafia al rival y R te rinde'
      ]
        .map((line) => t(line))
        .join('\n')
    }
    const lines = ['', '  WALLET Y PVP', '  red: Stellar TESTNET', '']
    // Las envueltas ya salen traducidas y no se traducen otra vez al final: " a "
    // es un fragmento de la tabla, y "through a SEP-7" quedaba "through at".
    const done = new Set()
    const addWrapped = (text) => {
      for (const line of render.wrap(t(text), Math.max(1, width - 4))) {
        done.add(lines.length)
        lines.push('  ' + line)
      }
    }
    const finish = () => lines.map((line, i) => (done.has(i) ? line : t(line))).join('\n')
    if (this.walletEditing) {
      if (this.walletLinking === 'cosmos') {
        lines.push('  COSMOS WALLET (TESTNET)')
        addWrapped('Copia la direccion G... que muestra Cosmos y pegala aca.')
      } else {
        lines.push('  pega tu direccion publica (empieza con G):')
      }
      lines.push('')
      lines.push('  ' + this.walletInput.view())
      lines.push('')
      if (this.walletError) addWrapped('ERROR: ' + this.walletError)
      lines.push('  nunca pegues una clave secreta que empieza con S')
      return finish()
    }
    const contract = STELLAR_TESTNET.duelArena.contractId
    if (this.walletGuide) {
      lines.push('  CREAR UNA WALLET DE TESTNET')
      lines.push('')
      addWrapped('1. Instala Freighter: ' + WALLET_GUIDE.freighter)
      addWrapped('2. En Freighter elegi la red TESTNET y crea una cuenta.')
      addWrapped('3. Fondeala con Friendbot (boton en Freighter o ' + WALLET_GUIDE.lab + ').')
      addWrapped('4. Volve aca y conecta con C.')
      if (this.wallet.canLinkExternal) {
        addWrapped('O con Cosmos Wallet: elegi TESTNET, copia tu direccion G... y vinculala con K.')
      }
      lines.push('')
      addWrapped('Runa no genera claves: la secreta queda en tu wallet.')
      return finish()
    }
    // Envueltas, como el error: en un telefono el panel tiene unas 30 columnas.
    if (this.walletBusy) {
      addWrapped('conectando la wallet... acepta en Freighter')
      lines.push('')
    }
    if (this.walletError) {
      addWrapped('ERROR: ' + this.walletError)
      lines.push('')
    }
    const cosmosOption = this.wallet.canLinkExternal && !this.walletBusy
    if (this.wallet.linked) {
      const mode = this.wallet.mode
      // Envuelto: en el telefono "(TESTNET)" quedaba cortado.
      addWrapped(
        mode === 'external'
          ? 'estado: Cosmos Wallet vinculada (TESTNET)'
          : mode === 'sign'
            ? 'estado: firma externa conectada (TESTNET)'
            : 'firma externa: no configurada (solo identidad)'
      )
      lines.push('  direccion vinculada: ' + this.wallet.short)
      addWrapped(this.wallet.address)
      lines.push('')
      if (mode === 'external') {
        // Sin disimulo: Cosmos firma y envia sola, y Runa no ve lo firmado.
        addWrapped('Firma en Cosmos por un enlace SEP-7: la wallet firma y envia la transaccion.')
        addWrapped('Runa no recibe el XDR firmado ni ve la red de Cosmos: el enlace pide TESTNET.')
        addWrapped('Limite: Cosmos todavia no firma transacciones SEP-7 (tx), solo pagos.')
        lines.push('')
      }
      if (mode === 'sign') this.betLines(lines, addWrapped)
      if (!this.wallet.canSign && this.wallet.canConnect && !this.walletBusy) {
        lines.push('  C  conectar wallet (testnet)')
      }
      if (mode !== 'external' && cosmosOption) lines.push('  K  vincular Cosmos Wallet (testnet)')
      lines.push('  X  desvincular direccion')
    } else {
      addWrapped('estado: sin wallet')
      lines.push('')
      if (this.wallet.canConnect && !this.walletBusy) lines.push('  C  conectar wallet (testnet)')
      if (cosmosOption) lines.push('  K  vincular Cosmos Wallet (testnet)')
      lines.push('  N  crear wallet de testnet')
      lines.push('  ENTER / A  vincular direccion publica')
      lines.push('')
      lines.push('  La clave secreta nunca se guarda ni se escribe aca.')
    }
    addWrapped('contrato de duelos: ' + contract.slice(0, 6) + '...' + contract.slice(-6))
    lines.push('')
    lines.push('  Los duelos sin apuesta funcionan por P2P.')
    addWrapped('Con apuesta, los dos depositan en el contrato y el que pierde firma el pago.')
    addWrapped(
      'Apostar requiere firmar con una wallet externa en TESTNET: XLM de prueba, sin valor.'
    )
    return finish()
  }

  view() {
    return withLanguage(this.language, () => this.localizedView())
  }

  localizedView() {
    if (this.controlsOpen) {
      return render.controlsScreen({
        wallet: WALLET,
        width: this.width,
        height: this.height,
        footer: 'ESC / ? / ENTER volver'
      })
    }
    if (this.naming) {
      return render.newGameScreen(
        this.width,
        this.height,
        this.nameInput.view(),
        nameInitial(this.nameInput.value),
        this.nameError,
        {
          slot: this.pendingSlot || this.slotCursor + 1,
          replacing: this.replacing,
          realms: REALMS,
          realmCursor: this.realmCursor,
          cuerpo: this.cuerpoFicha(),
          frame: Math.floor((this.animationTick * TICK_MS) / 125)
        }
      )
    }
    if (this.title) {
      return render.titleScreen(this.width, this.height, this.presenceLine(), {
        page: this.menuPage,
        slots: this.slots,
        cursor: this.menuPage === 'slots' ? this.slotCursor : this.menuCursor,
        message: this.menuMessage,
        language: this.language,
        frame: Math.floor((this.animationTick * TICK_MS) / 125)
      })
    }

    if (this.width < render.MIN_WIDTH || this.height < render.MIN_HEIGHT) {
      return render.tooSmall(this.width, this.height)
    }

    const base = {
      width: this.width,
      height: this.height,
      stats: this.sheet(),
      log: this.log
    }
    const autosave = !this.activeSlot
      ? ''
      : this.saveLocked
        ? `sin autoguardado R${this.activeSlot} | `
        : `autoguardado R${this.activeSlot} | `

    if (this.walletOpen) {
      return render.compose({
        ...base,
        title: 'runa',
        subtitle: !WALLET ? 'pvp' : this.wallet.linked ? this.wallet.short : 'sin wallet',
        mainCaption: WALLET ? t('wallet y pvp') : 'pvp',
        main: (w) => this.walletPane(w),
        footer: !WALLET
          ? controlsFooter('v / esc volver')
          : this.walletEditing
            ? controlsFooter('enter vincular | esc cancelar | solo direccion publica G...')
            : this.walletGuide
              ? controlsFooter('n volver | v / esc cerrar')
              : controlsFooter(
                  (this.wallet.canConnect ? 'c conectar | ' : '') +
                    (this.wallet.canLinkExternal ? 'k cosmos | ' : '') +
                    (this.bets.canBet ? 'b apuesta | ' : '') +
                    (this.bets.open.length ? 'p resolver | ' : '') +
                    'n crear | a vincular | x desvincular | v / esc volver'
                )
      })
    }

    if (this.rankingOpen) {
      return render.rankingScreen({
        ...base,
        tab: this.rankingTab,
        place: this.rankingPlace,
        entries: this.rankingEntries(),
        footer: controlsFooter('izquierda/derecha o tab cambiar ranking | e / esc volver')
      })
    }

    if (this.surPage) {
      return render.sourceScreen({
        ...base,
        ...sur.page(),
        offset: this.surPage.offset,
        footer: controlsFooter('arriba/abajo leer | e / esc volver')
      })
    }

    if (this.nortePage) {
      const page = norte.page(this.nortePage)
      return render.sourceScreen({
        ...base,
        ...page,
        offset: this.nortePage.offset,
        footer: controlsFooter(page.footer)
      })
    }

    if (this.travelOpen) {
      const here = this.nearbyWaystone()
      const blocked = this.travelBlocked()
      return render.travelScreen({
        ...base,
        entries: this.travelList(),
        cursor: this.travelCursor,
        place: here ? here.name : '',
        blocked: blocked ? blocked.text : '',
        fee: TRAVEL_FEE,
        footer: controlsFooter('arriba/abajo elegir | enter viajar | m / esc cerrar')
      })
    }

    if (this.smithy && !this.talk) {
      const model = this.smithyModel()
      // El pie mas completo que entra entero en el ancho de ahora, medido ya
      // traducido: con el autoguardado, sin el o el corto, que entra en las 64
      // columnas minimas (render.MIN_WIDTH; el telefono abre con 64). Un corte
      // fijo en 90 columnas recortaba el pie largo entre 90 y 95.
      const long = {
        mejorar: 'izq/der pestana | enter mejorar | c habilidades | esc salir',
        templar: 'izq/der pestana | t temple | enter templar | esc salir',
        desguazar: 'izq/der pestana | x desguazar | esc salir'
      }[model.tab]
      const short = {
        mejorar: 'izq/der pestana | enter mejorar | esc salir',
        templar: 'izq/der pestana | t temple | enter templar',
        desguazar: 'izq/der pestana | x desguazar | esc salir'
      }[model.tab]
      return render.smithyScreen({
        ...base,
        smithy: model,
        footer: fitFooter(this.width, [
          ...(this.keeper() ? [controlsFooter('p hablar | ' + long)] : []),
          autosave + controlsFooter(long),
          controlsFooter(long),
          controlsFooter(short)
        ])
      })
    }

    if (this.skillsOpen) {
      const model = this.skillsModel()
      return render.skillsScreen({
        ...base,
        skills: model,
        footer: controlsFooter(
          model.respec.smith
            ? 'arriba/abajo elegir | enter aprender | x reasignar | c / esc cerrar'
            : 'arriba/abajo elegir | enter aprender | c / esc cerrar'
        )
      })
    }

    if (this.partyOpen) {
      const model = this.partyModel()
      return render.partyScreen({
        ...base,
        party: model,
        footer: controlsFooter(
          model.ally
            ? 'arriba/abajo elegir | enter contratar | x despedir | u / esc cerrar'
            : 'arriba/abajo elegir | enter contratar | u / esc cerrar'
        )
      })
    }

    if (this.inventoryOpen) {
      const equipment = {}
      for (const slot of EQUIPMENT_SLOTS) {
        equipment[slot] = this.player.item(this.player.equipped[slot])
      }
      const items = this.inventoryItems(this.inventoryTab).map((item) => ({
        ...item,
        equipped: this.player.isEquipped(item.id)
      }))
      return render.inventoryScreen({
        ...base,
        home: this.inventoryHome,
        tab: this.inventoryTab,
        cursor: this.inventoryCursor,
        equipment,
        items,
        combat: this.duelStats(this.player.snapshot(), { field: true }),
        mats: this.matsModel(),
        frame: Math.floor((this.animationTick * TICK_MS) / 125),
        footer: this.inventoryHome
          ? inventoryFooter(
              autosave + 'izq/der mochila/deposito | ENTER transferir | X equipar/quitar'
            )
          : inventoryFooter(
              autosave + 'arriba/abajo elegir | ENTER equipar arma/armadura | X quitar'
            )
      })
    }

    if (this.shop && !this.talk) {
      const cat = browse(this.shop, this.player) || { name: this.shop, lines: [] }
      const label = this.serviceName(this.shop) || cat.name
      return render.shopScreen({
        ...base,
        place: label,
        shop: {
          title: label,
          about: cat.about,
          // Brom y la forja umbria venden; mejorar y templar es del herrero.
          hint:
            this.shop === 'weapons'
              ? this.walker.mapId === 'nox'
                ? 'Theryn mejora y templa, hasta +5'
                : 'Sira mejora y templa, hasta +3; +4 y +5 en NOX'
              : '',
          gold: this.player.gold,
          items: cat.lines || [],
          cursor: this.cursor,
          frame: Math.floor((this.animationTick * TICK_MS) / 125),
          loadout: {
            left: this.player.item(this.player.equipped.left_hand),
            right: this.player.item(this.player.equipped.right_hand),
            chest: this.player.item(this.player.equipped.chest),
            head: this.player.item(this.player.equipped.head),
            boots: this.player.item(this.player.equipped.boots)
          }
        },
        footer: fitFooter(this.width, [
          ...(this.keeper()
            ? [
                autosave + controlsFooter('p hablar | ' + SHOP_KEYS),
                controlsFooter('p hablar | ' + SHOP_KEYS)
              ]
            : []),
          autosave + controlsFooter(SHOP_KEYS),
          ...(this.keeper() ? [controlsFooter('p hablar | ' + SHOP_KEYS_SHORT)] : []),
          controlsFooter(SHOP_KEYS),
          controlsFooter(SHOP_KEYS_SHORT)
        ])
      })
    }

    const talk = this.talkModel()
    if (this.field) {
      const snap = this.field.snapshot()
      // The field paints its own grid: terrain speckle, foes and the hero all
      // come back already composited, so it goes straight into the pane rather
      // than through mapPane, which expects a static tile map.
      let nearest = null
      for (const foe of snap.foes || []) {
        const dx = foe.x - snap.player.x
        const dy = (foe.y - snap.player.y) * Y_SCALE
        const distance = Math.round(Math.hypot(dx, dy))
        if (!nearest || distance < nearest.distance) nearest = { ...foe, distance }
      }
      const overheard = snap.people && !snap.combat ? this.overheard() : null
      const nearbyGuide = (snap.guides || [])
        .map((guide) => ({
          ...guide,
          distance: Math.round(
            Math.hypot(guide.x - snap.player.x, (guide.y - snap.player.y) * Y_SCALE)
          )
        }))
        .sort((a, b) => a.distance - b.distance)[0]
      // A quien le hablaria la E ahora mismo: el cartel no ofrece a otro.
      const person = this.fieldPerson()
      const nearbySettlement = (snap.settlements || [])
        .map((settlement) => ({
          ...settlement,
          distance: Math.round(
            Math.hypot(settlement.x - snap.player.x, (settlement.y - snap.player.y) * Y_SCALE)
          )
        }))
        .sort((a, b) => a.distance - b.distance)[0]
      const charge = this.fightCharge()
      // L8: las tres activas, una linea bajo el campo en la pelea y contra el
      // Coloso, solo si se aprendio alguna.
      const bar = this.skillBar()
      const skillBar = bar && bar.some((skill) => skill.state !== 'locked') ? bar : null
      const waystone =
        (snap.mode === 'field' || snap.mode === 'hyperborea') && !snap.combat
          ? this.nearbyWaystone()
          : null
      const borealGate =
        snap.mode === 'boss' &&
        snap.borealGate &&
        Math.hypot(
          snap.borealGate.x - snap.player.x,
          (snap.borealGate.y - snap.player.y) * Y_SCALE
        ) <= 8
      const chapterCaption = chapterZero.caption(snap) || sur.caption(snap) || norte.caption(snap)
      const chapterFooter = chapterZero.footer(snap, this) || sur.footer(snap) || norte.footer(snap)
      const fieldCaption = snap.combat
        ? // Primero la barra del heroe: un panel angosto corta la del monstruo.
          `en combate | vos ${snap.combat.hp}/${snap.combat.maxhp} ${chargeBar(charge.hero)} ${charge.hero.left > 0 ? 'recarga' : 'listo'} | ${snap.combat.foe.name} ${snap.combat.foe.hp}/${snap.combat.foe.maxhp} ${chargeBar(charge.foe)}${allyCaption(this.field.combat.world)}`
        : waystone
          ? `PIEDRA DE VIAJE | ${waystone.name} | e viajar`
          : chapterCaption
            ? chapterCaption
            : borealGate && !(snap.boss && snap.boss.defeated)
              ? 'PUERTA BOREAL | sellada hasta que caiga el Coloso'
              : snap.mode === 'dungeon'
                ? snap.completed
                  ? `MAZMORRA NIVEL ${snap.floor} | rey esqueleto derrotado`
                  : `MAZMORRA NIVEL ${snap.floor} | quedan ${snap.remaining} monstruos | ^ subir${snap.stairs.down ? ' | v bajar' : ''}`
                : snap.mode === 'barbarian-camp'
                  ? snap.completed
                    ? `ASENTAMIENTO ${snap.camp.name.toUpperCase()} LIMPIO | U salir y cobrar ${snap.camp.reward} oro`
                    : `ASENTAMIENTO ${snap.camp.name.toUpperCase()} | quedan ${snap.remaining} barbaros | U salir`
                  : snap.mode === 'boss' && snap.boss && snap.boss.defeated
                    ? 'RUINAS VOLCANICAS | el Coloso ha sido derrotado | H puerta boreal | O volver'
                    : snap.gate &&
                        Math.hypot(
                          snap.gate.x - snap.player.x,
                          (snap.gate.y - snap.player.y) * Y_SCALE
                        ) <= 18
                      ? 'PUERTA DE RUNA | cruza el porton < del borde oeste'
                      : snap.noxGate &&
                          Math.hypot(
                            snap.noxGate.x - snap.player.x,
                            (snap.noxGate.y - snap.player.y) * Y_SCALE
                          ) <= 18
                        ? 'FRONTERA DE NOX | cruza el porton N del borde este'
                        : snap.dungeonEntrance &&
                            Math.hypot(
                              snap.dungeonEntrance.x - snap.player.x,
                              (snap.dungeonEntrance.y - snap.player.y) * Y_SCALE
                            ) <= 14
                          ? 'CRIPTA DE LA PRADERA | entra por la puerta X'
                          : snap.worldBossPortal &&
                              Math.hypot(
                                snap.worldBossPortal.x - snap.player.x,
                                (snap.worldBossPortal.y - snap.player.y) * Y_SCALE
                              ) <= 14
                            ? 'PORTAL DEL COLOSO | entra por el nucleo O'
                            : snap.boss && snap.boss.active && !snap.boss.defeated
                              ? `JEFE MUNDIAL | ${snap.boss.name} ${snap.boss.hp}/${snap.boss.maxhp} hp | ${snap.boss.phase}`
                              : person && person.role
                                ? person.kind === 'adventurer'
                                  ? // Las teclas van antes del oficio: a 80 columnas se corta el final.
                                    `${person.name} | E hablar | U contratar | ${person.role}`
                                  : `${person.name}, ${person.role} | E hablar`
                                : nearbyGuide && nearbyGuide.distance <= 6
                                  ? `${nearbyGuide.name}, ${nearbyGuide.role} | E hablar`
                                  : overheard
                                    ? [`${snap.zone}`, ` | ${overheard.name}: ${overheard.text}`]
                                    : nearbySettlement && nearbySettlement.distance <= 18
                                      ? `EMPALIZADA ${nearbySettlement.name.toUpperCase()} | J entrar | botin ${nearbySettlement.reward} oro`
                                      : nearest
                                        ? `${snap.zone} | ${nearest.name} a ${nearest.distance} pasos`
                                        : snap.zone || 'el campo'
      const equipment = this.player.snapshot().equipped
      const combatItems = snap.combat
        ? [
            snap.combat.left,
            snap.combat.right,
            snap.combat.chest,
            snap.combat.head,
            snap.combat.boots
          ].filter(Boolean)
        : []
      const playerItems = Object.values(equipment || {}).filter(Boolean)

      return render.compose({
        width: this.width,
        height: this.height,
        title: 'runa',
        mainCaption: fieldCaption,
        sidebar: talk ? render.talkSide(this.width) : undefined,
        // Two things this line has to get right, both of which it used to get
        // wrong and neither of which crashed.
        //
        // render() hands back one string per row and compose() wants a single
        // string. Passing the array straight through meant box() stringified
        // it, the rows were joined by commas into one line, and the pane showed
        // a single stripe of terrain with the hero nowhere on it. Nothing
        // threw. The field was simply invisible, which is exactly the kind of
        // bug that survives all the way into a demo.
        //
        // And the width is the whole pane, not the pane divided by CELL_W.
        // mapPane does that division itself and then paints each tile that many
        // columns wide; the field paints one column per cell, because Y_SCALE
        // already pays for the 1:2 aspect of a terminal cell in the distance
        // maths. Dividing here too drew the world at half scale into half a box.
        main: (w, h) =>
          render.withTalk(talk, w, h, (free) =>
            render.withSkillLine(skillBar, w, free, (rows) =>
              render.fieldPane(
                {
                  // fieldPane paints the detailed actors itself, so it needs the
                  // untouched terrain beneath their transparent sprite cells.
                  rows: this.field.render(
                    w,
                    rows,
                    false,
                    snap.mode === 'field' ? this.waystoneMarks('field') : []
                  ),
                  mode: snap.mode,
                  width: snap.width,
                  height: snap.height,
                  player: {
                    ...snap.player,
                    sprite: render.heroSprite({
                      frame: snap.player.x + snap.player.y,
                      items: snap.combat ? combatItems : playerItems,
                      initial: nameInitial(this.name)
                    })
                  },
                  foes: snap.foes,
                  guides: snap.guides,
                  people: this.withCompanion(snap.people),
                  boss: snap.boss,
                  marks: snap.marks,
                  actors: snap.actors
                },
                w,
                rows
              )
            )
          ),
        stats: base.stats,
        log: base.log,
        footer: talk
          ? controlsFooter(TALK_FOOTER)
          : snap.combat
            ? autosave + controlsFooter('f / espacio atacar | p pocion | g guardia | b retirada')
            : chapterFooter
              ? gameplayFooter(autosave + chapterFooter)
              : snap.mode === 'dungeon'
                ? gameplayFooter(
                    autosave + 'wasd mover | toca monstruo | ^ subir | v bajar al limpiar el nivel'
                  )
                : snap.mode === 'barbarian-camp'
                  ? gameplayFooter(
                      autosave + 'wasd mover | toca barbaro | U salir | limpia todo para cobrar'
                    )
                  : snap.mode === 'boss'
                    ? gameplayFooter(
                        autosave + 'wasd mover/esquivar | f atacar Coloso | O volver al yermo'
                      )
                    : snap.boss && snap.boss.active && !snap.boss.defeated
                      ? gameplayFooter(
                          autosave + 'wasd esquivar poderes | f atacar jefe | O volver al yermo'
                        )
                      : gameplayFooter(
                          autosave +
                            't volver a la ciudad | e hablar | m viajar | < RUNA | N NOX | X cripta | O portal'
                        )
      })
    }

    const city = MAPS[this.walker.mapId]
    const duel =
      this.duel && this.duel.active && this.duelCombat
        ? this.duelCombat.snapshot(this.duel.self)
        : null
    const { npc: nearby, landmark, waystone, peer: nearbyOnline } = duel ? {} : this.reach()
    const overheard = this.overheard()
    const rivalName = duel ? this.duelName(duel.rival.id) : ''
    const rivalDirection = duel ? (duel.rival.x < duel.self.x ? 'oeste' : 'este') : ''
    // L7: con la carga del golpe, "preparando" hasta que cae; despues la barra
    // de la recarga (la misma que la del campo).
    const duelReady = duel
      ? duel.self.winding > 0
        ? 'preparando el golpe'
        : `${chargeBar({ left: duel.self.cooldownLeft, max: duel.self.cooldown })} ${
            duel.self.cooldownLeft > 0 ? 'recarga' : 'listo'
          }`
      : ''
    const peers = this.others(this.walker.mapId).filter((peer) => !duel || peer.name !== rivalName)
    if (duel) {
      peers.push({
        x: duel.rival.x,
        y: duel.rival.y,
        anchorY: 2,
        color: 'red',
        name: rivalName,
        sprite: render.heroSprite({
          frame: duel.tick + duel.rival.swinging,
          items: duel.rival.items,
          initial: nameInitial(rivalName)
        })
      })
    }
    return render.mapScreen({
      ...base,
      talk,
      place: duel
        ? `COLISEO | ${rivalName} ${duel.rival.hp}/${duel.rival.maxHp} hp al ${rivalDirection} | vos ${duel.self.hp}/${duel.self.maxHp} hp | alcance ${duel.distance}/${duel.self.reach} | ${duelReady}`
        : nearby
          ? nearby.action && nearby.action.kind === 'tavern'
            ? `${nearby.name} | e hablar | u contratar | ${nearby.role} | ${city.name}`
            : `${city.name} | ${nearby.name}, ${nearby.role} | e hablar`
          : landmark
            ? `${city.name} | ${landmark.name} | e consultar ranking`
            : waystone && !this.duelInvite
              ? `${city.name} | piedra de viaje ${waystone.name} | e viajar`
              : this.duelInvite && this.duelInvite.direction === 'in'
                ? `${city.name} | ${this.inviteLine()}`
                : this.duelInvite
                  ? `${city.name} | ${this.inviteLine()}`
                  : nearbyOnline
                    ? `${city.name} | ${nearbyOnline.name}, jugador | e desafiar`
                    : city && overheard
                      ? [city.name, ` | ${overheard.name}: ${overheard.text}`]
                      : city
                        ? city.name
                        : this.walker.mapId,
      // Un tile por columna: el arte detallado esta dibujado asumiendo
      // ancho 1, y a ancho 2 se le mete un espacio entre cada caracter.
      cellW: 1,
      footer: talk
        ? controlsFooter(TALK_FOOTER)
        : duel
          ? autosave +
            // L8: si las activas del duelo quedaron acordadas con el rival.
            controlsFooter(
              duel.skillsAgreed
                ? 'wasd mover | f atacar | r rendirse | 1-2 habilidades: acordadas'
                : 'wasd mover | f atacar | r rendirse | habilidades: apagadas'
            )
          : this.duelInvite && this.duelInvite.direction === 'in'
            ? autosave +
              controlsFooter(
                this.duelInvite.deal
                  ? 'n cancelar la apuesta'
                  : 'enter aceptar duelo | n rechazar | q salir'
              )
            : gameplayFooter(
                autosave + 'wasd o flechas | e hablar | m viajar | v wallet | q salir'
              ),
      map: {
        tiles: city ? city.rows : [],
        // Las piedras de viaje van como una animacion de un solo cuadro: celdas
        // pintadas encima del arte, sin tocar el mapa.
        animations: [
          ...((city && city.animations) || []),
          { frames: [duel ? [] : this.waystoneMarks(this.walker.mapId)] }
        ],
        frame: this.animationTick,
        hero: {
          x: this.walker.x,
          y: this.walker.y,
          sprite: render.heroSprite({
            frame: this.walker.x + this.walker.y + (duel ? duel.self.swinging : 0),
            items: duel
              ? duel.self.items
              : Object.values(this.player.snapshot().equipped || {}).filter(Boolean),
            initial: nameInitial(this.name)
          })
        },
        // Residents and network players share the actor layer. The hero is
        // still painted last, so a remote update cannot hide local movement.
        actors: [...(duel ? [] : this.residents()), ...this.companionActor(), ...peers]
      }
    })
  }
}

module.exports = {
  Runa,
  TICK_MS,
  COMBAT_TURN_TICKS,
  COMBAT_KEYS,
  SCRIPT_PATH,
  DEFAULT_SCRIPT,
  LEGACY_DEFAULT_SCRIPT,
  isLegacyDefaultScript,
  DEFAULT_NAME,
  QUESTS,
  REALMS,
  normalizeRealm,
  nameInitial,
  WALLET,
  awayMapId,
  CHALLENGE_COOLDOWN_MS,
  CHALLENGES_PER_MINUTE
}
