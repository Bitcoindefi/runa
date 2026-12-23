// Las tiendas del pueblo en 3D, sin three.js: como se ve cada una, donde va cada
// objeto, que botones muestra y que paso entre un cuadro y el siguiente. Lo usa
// tripo-tiendas.js (la escena) y lo prueba test/tiendas.test.js en Bare.
//
// Las reglas siguen siendo las del juego: lo que se vende, el precio, si se
// puede comprar y cuanto paga la tienda salen de Runa.shopModel() (lib/game.js,
// que lee lib/shop.js browse). Aca solo se decide como mostrarlo.

// Quien atiende cada tienda: el tipo de NPC de vecinos.js (como se viste).
export const KEEPER_KIND = {
  weapons: 'smith',
  armor: 'armorer',
  potions: 'alchemist',
  smithy: 'smith'
}

// La sala, en metros: el fondo esta en z = back y la camara mira desde la
// puerta (+z). Lo que se vende va en la pared del fondo, entre goods.from y
// goods.to; el mostrador corre a lo largo de la sala a la izquierda, con quien
// atiende detras, y el pedestal de lo elegido queda adelante en el medio, bajo:
// lo que gira encima queda debajo de la linea de la pared y no tapa nada.
export const ROOM = {
  width: 8.4,
  height: 3.8,
  back: -3.2,
  front: 3.2,
  goods: { from: -1.5, to: 3.3 },
  counter: { x: -2.35, z: -0.5, length: 2.4, width: 0.8 },
  keeper: { x: -3.1, z: -0.5 },
  pedestal: { x: 0.45, z: 1.0, top: 0.45 }
}

// Cada tienda con su clima. `wall` y `floor` son colores; `stone` dice si la
// pared es de piedra (la herreria) o de madera y revoque; `light` la luz de las
// lamparas y `glow` la del fuego (la fragua o el caldero). `props` son modelos
// libres de assets/cc0 que ya usan la cripta y los campamentos.
const THEMES = {
  weapons: {
    wall: 0x5a4636,
    trim: 0x2e2118,
    floor: 0x4a3524,
    stone: true,
    light: 0xffc27a,
    glow: 0xff6a1e,
    hearth: 'forge',
    fog: 0x120c08,
    props: [
      { file: 'kaykit-dungeon/barrel_large.gltf.glb', at: [-3.5, 0, 1.6], size: 1.05, yaw: 0.3 },
      { file: 'kaykit-dungeon/crates_stacked.gltf.glb', at: [3.5, 0, 0.6], size: 1.2, yaw: -0.4 },
      { file: 'kaykit-dungeon/torch_mounted.gltf.glb', at: [-2.2, 2.2, -3.1], size: 0.7 },
      { file: 'kaykit-dungeon/torch_mounted.gltf.glb', at: [3.6, 2.2, -3.1], size: 0.7 },
      { file: 'kaykit-dungeon/banner_red.gltf.glb', at: [0.7, 3.0, -3.12], size: 1.0 }
    ]
  },
  armor: {
    wall: 0x6a5a48,
    trim: 0x3a2c20,
    floor: 0x54402c,
    stone: false,
    light: 0xffe2b0,
    glow: 0xffa040,
    hearth: 'brazier',
    fog: 0x100c0a,
    props: [
      { file: 'kaykit-dungeon/chest.glb', at: [-3.4, 0, 1.6], size: 0.95, yaw: 0.6 },
      {
        file: 'kaykit-dungeon/barrel_small_stack.gltf.glb',
        at: [3.5, 0, 0.5],
        size: 1.0,
        yaw: -0.3
      },
      { file: 'kaykit-dungeon/banner_shield_white.gltf.glb', at: [-0.6, 3.0, -3.12], size: 1.0 },
      { file: 'kaykit-dungeon/banner_shield_white.gltf.glb', at: [2.0, 3.0, -3.12], size: 1.0 },
      { file: 'kaykit-dungeon/candle_triple.gltf.glb', at: [-2.6, 1.04, 0.45], size: 0.32 }
    ]
  },
  potions: {
    wall: 0x3e4a3a,
    trim: 0x26301f,
    floor: 0x3a3024,
    stone: false,
    light: 0xd8ffc0,
    glow: 0x7cff8a,
    hearth: 'cauldron',
    fog: 0x0a100a,
    props: [
      { file: 'kaykit-dungeon/keg_decorated.gltf.glb', at: [-3.5, 0, 1.6], size: 1.0, yaw: 0.4 },
      { file: 'kaykit-dungeon/barrel_small.gltf.glb', at: [3.5, 0, 0.6], size: 0.8 },
      { file: 'kaykit-dungeon/candle_lit.gltf.glb', at: [-2.6, 1.04, 0.45], size: 0.28 },
      { file: 'kaykit-dungeon/candle_triple.gltf.glb', at: [-2.6, 1.04, -1.4], size: 0.3 },
      { file: 'kaykit-dungeon/banner_patternA_blue.gltf.glb', at: [0.7, 3.0, -3.12], size: 1.0 }
    ]
  }
}

// NOX: la misma sala con su luz fria y sus piedras violetas.
const NOX = {
  wall: 0x3a3450,
  trim: 0x1e1a2e,
  floor: 0x2a2638,
  light: 0xc8b8ff,
  fog: 0x0a0812
}

/** El clima de una tienda en un mapa (`nox` cambia los colores). */
export function themeOf(shopId, mapId) {
  const base = THEMES[shopId] || THEMES.weapons
  const theme = { ...base, props: base.props.map((prop) => ({ ...prop })) }
  if (mapId === 'nox') {
    Object.assign(theme, NOX)
    if (shopId === 'weapons') theme.glow = 0x9a6aff
  }
  return theme
}

// Como se exhibe cada cosa: las armas colgadas del soporte de la pared, el
// escudo clavado en la pared, el pecho en un maniqui, lo de la cabeza en un
// busto, las botas sobre un cajon y las pociones en un estante.
const MOUNTS = {
  weapon: 'rack',
  shield: 'wall',
  armor: 'stand',
  helmet: 'head',
  boots: 'floor',
  consumable: 'shelf'
}

/** Donde se exhibe un renglon de la tienda (lib/shop.js browse). */
export function mountOf(line) {
  if (!line) return 'shelf'
  if (line.kind && MOUNTS[line.kind]) return MOUNTS[line.kind]
  if (line.slot === 'left_hand') return 'rack'
  if (line.slot === 'right_hand') return 'wall'
  if (line.slot === 'chest') return 'stand'
  if (line.slot === 'head') return 'head'
  if (line.slot === 'boots') return 'floor'
  return 'shelf'
}

// La altura del centro de cada exhibicion, lo que mide lo mas largo del objeto,
// y cuanto se separa de la pared.
const PLACES = {
  rack: { y: 1.75, size: 1.25, out: 0.16 },
  wall: { y: 1.95, size: 0.72, out: 0.12 },
  stand: { y: 0, size: 1.55, out: 0.75 },
  head: { y: 1.32, size: 0.46, out: 0.7 },
  floor: { y: 0.98, size: 0.5, out: 0.5 },
  shelf: { y: 1.42, size: 0.34, out: 0.26 }
}

/**
 * Donde va cada renglon de la tienda en la sala: en fila sobre la pared del
 * fondo, de izquierda a derecha en el orden del juego (el cursor sube y baja
 * por la lista, y en 3D va de un lado al otro). Devuelve [{ id, index, mount,
 * x, y, z, size }] en metros.
 */
export function layoutGoods(lines, room = ROOM) {
  const list = Array.isArray(lines) ? lines : []
  const n = list.length
  if (!n) return []
  const usable = room.goods.to - room.goods.from
  const mid = (room.goods.to + room.goods.from) / 2
  const gap = n > 1 ? Math.min(1.15, usable / (n - 1)) : 0
  const span = gap * (n - 1)
  return list.map((line, index) => {
    const mount = mountOf(line)
    const place = PLACES[mount]
    return {
      id: line.id,
      index,
      mount,
      x: Number((mid - span / 2 + gap * index).toFixed(3)),
      y: place.y,
      z: Number((room.back + place.out).toFixed(3)),
      size: place.size
    }
  })
}

// Los numeros de un objeto (lib/content.js) y hacia donde es mejor cada uno: la
// recarga va en segundos (30 ticks por segundo, lib/world.js TPS) y menos es
// mejor; el resto suma. Como el inventario de la pagina (tripo-inventario.js).
export const STATS = [
  { id: 'atk', name: ['Attack', 'Ataque'], better: 1, sign: true },
  { id: 'defense', name: ['Defense', 'Defensa'], better: 1, sign: true },
  { id: 'reach', name: ['Reach', 'Alcance'], better: 1 },
  {
    id: 'cooldown',
    name: ['Cooldown', 'Recarga'],
    better: -1,
    scale: 1 / 30,
    decimals: 1,
    unit: ' s'
  },
  { id: 'speed', name: ['Speed', 'Velocidad'], better: 1, sign: true, decimals: 2 },
  { id: 'hpBonus', name: ['Max HP', 'Vida max.'], better: 1, sign: true }
]

const num = (value) => Number(value) || 0

/**
 * La comparacion con lo que se lleva puesto en esa ranura. `item` es el objeto
 * de la tienda y `worn` el de la ranura (o null). Devuelve solo los numeros que
 * importan (alguno de los dos no es cero): [{ id, name, now, then, diff,
 * better }] con `better` true si cambiar mejora, false si empeora y null si da
 * igual. `now` y `then` ya vienen en su unidad (la recarga en segundos).
 */
export function statRows(item, worn) {
  if (!item) return []
  const rows = []
  for (const stat of STATS) {
    const scale = stat.scale || 1
    const then = num(item[stat.id]) * scale
    const now = num(worn && worn[stat.id]) * scale
    if (!then && !now) continue
    const diff = then - now
    const same = Math.abs(diff) < 1e-9
    rows.push({
      id: stat.id,
      name: stat.name,
      now,
      then,
      diff: same ? 0 : diff,
      better: same ? null : diff * stat.better > 0
    })
  }
  return rows
}

/** Un numero de statRows como se escribe: "+4", "1.2 s", "-0.08". */
export function statText(value, id) {
  const stat = STATS.find((one) => one.id === id) || {}
  const n = num(value)
  const text =
    (stat.decimals ? n.toFixed(stat.decimals) : String(Math.round(n))) + (stat.unit || '')
  return stat.sign && n > 0 ? '+' + text : text
}

/**
 * Los botones de lo elegido, con la tecla del juego que aprietan (Enter, X, V y
 * Esc, como en la terminal). `model` es Runa.shopModel(). Cada boton: { id,
 * key, ok, main, price, paid, reason, confirm }. `main` es el que hace el doble
 * clic y el que va grande en el telefono.
 */
export function actionsOf(model) {
  const leave = [...talkOf(model), { id: 'leave', key: 'escape', ok: true, main: false }]
  const pick = model && model.pick
  if (!pick) return leave
  const sale = pick.sell || { ok: false, paid: 0, reason: '' }
  const sell = {
    id: 'sell',
    key: 'v',
    ok: !!sale.ok,
    main: false,
    paid: num(sale.paid),
    reason: sale.reason || '',
    confirm: !!(model.confirm && model.confirm === pick.id)
  }
  const out = []
  if (pick.kind === 'consumable') {
    out.push({
      id: 'buy',
      key: 'enter',
      ok: !!pick.ok,
      main: true,
      price: num(pick.price),
      reason: pick.reason || ''
    })
    out.push(sell)
  } else if (pick.owned) {
    if (pick.equipped) out.push({ id: 'remove', key: 'x', ok: true, main: true })
    else out.push({ id: 'equip', key: 'enter', ok: true, main: true })
    out.push(sell)
  } else {
    out.push({
      id: 'buy',
      key: 'enter',
      ok: !!pick.ok,
      main: true,
      price: num(pick.price),
      reason: pick.reason || ''
    })
  }
  out.push(...leave)
  return out
}

/** Hablar con quien atiende (P), si con esa persona se conversa. */
function talkOf(model) {
  return model && model.talk ? [{ id: 'talk', key: 'p', ok: true, main: false }] : []
}

/**
 * Lo que dice la etiqueta de un renglon en la sala y en la lista: 'equipped',
 * 'owned', 'stored', 'locked' (falta nivel), 'poor' (falta oro), 'full' (no
 * entran mas pociones) o 'buy'.
 */
export function tagOf(line, model) {
  if (!line) return 'buy'
  if (line.equipped) return 'equipped'
  if (line.owned) return 'owned'
  if (line.stored) return 'stored'
  const level = num(model && model.level)
  if (line.minLevel && level < line.minLevel) return 'locked'
  const full = line.kind === 'consumable' && model && num(model.potions) >= num(model.potionCap)
  if (full) return 'full'
  if (model && num(model.gold) < num(line.price)) return 'poor'
  return 'buy'
}

/**
 * Quien atiende: el NPC del mapa cuya accion es esta tienda. La forja umbria de
 * NOX vende armas por la puerta y Theryn, su herrero, atiende la herreria
 * (smithy): tambien vale. Devuelve { id, name, role } o null.
 */
export function keeperOf(npcs, shopId) {
  const list = Array.isArray(npcs) ? npcs : []
  const shop = list.find(
    (npc) => npc.action && npc.action.kind === 'shop' && npc.action.shop === shopId
  )
  // La herreria (smithy) la atiende el herrero; la puerta de armas de NOX tambien.
  const smith =
    shopId === 'weapons' || shopId === 'smithy'
      ? list.find((npc) => npc.action && npc.action.kind === 'smithy')
      : null
  const found = shop || smith
  return found ? { id: found.id, name: found.name, role: found.role || '' } : null
}

/**
 * Que paso entre dos lecturas de la tienda (Runa.shopModel), para el festejo de
 * la sala: 'bought', 'sold', 'equipped', 'removed' o null. Mira el oro, las
 * pociones y lo que se tiene y lleva puesto de cada renglon.
 */
export function eventOf(before, after) {
  if (!before || !after || before.id !== after.id) return null
  const gold = num(after.gold) - num(before.gold)
  const potions = num(after.potions) - num(before.potions)
  const was = new Map((before.lines || []).map((line) => [line.id, line]))
  let gained = false
  let lost = false
  let equipped = false
  let removed = false
  for (const line of after.lines || []) {
    const old = was.get(line.id)
    if (!old) continue
    if (line.owned && !old.owned) gained = true
    if (!line.owned && old.owned) lost = true
    if (line.equipped && !old.equipped) equipped = true
    if (!line.equipped && old.equipped && line.owned) removed = true
  }
  if (gold < 0 && (gained || potions > 0)) return 'bought'
  if (gold > 0 && (lost || potions < 0)) return 'sold'
  if (equipped) return 'equipped'
  if (removed) return 'removed'
  return null
}

/**
 * Donde va la camara para que entre la sala en un lienzo de `aspect` (ancho
 * sobre alto): desde la puerta, a la altura de los ojos, mirando al mostrador.
 * En un lienzo angosto (el telefono parado) se abre la lente y, si no alcanza,
 * se aleja. Devuelve { fov, pos: [x, y, z], look: [x, y, z] }.
 */
export function frameFor(aspect, room = ROOM) {
  const a = Math.max(0.3, Math.min(3, Number(aspect) || 1))
  // Que entren el fondo de punta a punta y el pedestal.
  const half = room.width / 2 - 0.2
  const look = [0.05, 1.25, -1.1]
  let distance = 6.6
  const most = 64
  let fov = (2 * Math.atan(half / (distance * a)) * 180) / Math.PI
  if (fov > most) {
    fov = most
    distance = half / (a * Math.tan(((most / 2) * Math.PI) / 180))
  }
  fov = Math.max(38, fov)
  const z = look[2] + distance
  return {
    fov: Number(fov.toFixed(2)),
    pos: [
      0.05,
      Number((1.8 + Math.max(0, distance - 6.6) * 0.12).toFixed(3)),
      Number(z.toFixed(3))
    ],
    look
  }
}

// --- La herreria ---------------------------------------------------------------
// Sira (hasta +3) y Theryn (hasta +5) mejoran, templan y desguazan en la misma
// sala que la tienda de armas (lib/forge.js, Runa.smithyModel en lib/game.js).

/**
 * La herreria como la muestra la sala: lo que se lleva y lo del cofre en fila,
 * como los renglones de una tienda, con el cursor del juego. `sm` es
 * Runa.smithyModel(). Devuelve el modelo de la sala ({ id: 'smithy', lines,
 * cursor, pick, smith, ... }).
 */
export function smithyView(sm, extra = {}) {
  const rows = (sm && Array.isArray(sm.rows) && sm.rows) || []
  const lines = rows.map((row) => ({
    id: row.id,
    name: row.name,
    label: row.label || row.name,
    kind: row.kind || null,
    slot: row.slot || null,
    plus: num(row.plus),
    temper: row.temper || null,
    where: row.where || 'carried',
    equipped: !!row.equipped,
    owned: row.where !== 'stored',
    stored: row.where === 'stored',
    price: 0
  }))
  const cursor = Math.max(0, Math.min(lines.length - 1, Math.floor(num(sm && sm.cursor))))
  return {
    id: 'smithy',
    mapId: extra.mapId || '',
    name: (sm && sm.smith) || '',
    keeper: (sm && sm.smith) || '',
    gold: num(sm && sm.gold),
    level: num(sm && sm.level),
    potions: num(extra.potions),
    potionCap: num(extra.potionCap),
    lines,
    cursor: lines.length ? cursor : 0,
    pick: lines[cursor] || null,
    worn: {},
    confirm: null,
    smith: sm || null
  }
}

/** La etiqueta de un objeto en la herreria: 'equipped', 'stored' o 'owned'. */
export function forgeTagOf(line) {
  if (!line) return 'owned'
  if (line.equipped) return 'equipped'
  if (line.stored) return 'stored'
  return 'owned'
}

/**
 * Los botones de la herreria, con la tecla del juego (Runa.smithyKey): Enter
 * hace lo de la pestana (mejorar, templar o desguazar; desguazar pide dos), T
 * cambia el temple propuesto (solo templando un arma) y Esc sale.
 */
export function forgeActionsOf(sm) {
  const leave = [...talkOf(sm), { id: 'leave', key: 'escape', ok: true, main: false }]
  const pick = sm && sm.pick
  if (!pick) return leave
  const out = []
  if (sm.tab === 'mejorar') {
    const up = pick.upgrade || {}
    out.push({ id: 'upgrade', key: 'enter', ok: !!up.ok, main: true, reason: up.reason || '' })
  } else if (sm.tab === 'templar') {
    const temper = pick.temper || {}
    out.push({
      id: 'temper',
      key: 'enter',
      ok: !!temper.ok,
      main: true,
      reason: temper.reason || ''
    })
    if (temper.weapon) out.push({ id: 'other', key: 't', ok: true, main: false })
  } else {
    const scrap = pick.salvage || {}
    out.push({
      id: 'scrap',
      key: 'enter',
      ok: !!scrap.ok,
      main: true,
      confirm: !!scrap.confirm,
      reason: scrap.reason || ''
    })
  }
  out.push(...leave)
  return out
}

// Los numeros de la herreria (smithyModel: { weapon, hit, cooldown, reach } o
// { hp, defense }) y hacia donde es mejor cada uno. La recarga va en ticks.
const FORGE_STATS = [
  { id: 'hit', name: ['Hit', 'Golpe'], better: 1 },
  { id: 'cooldown', name: ['Cooldown', 'Recarga'], better: -1, ticks: true },
  { id: 'reach', name: ['Reach', 'Alcance'], better: 1 },
  { id: 'hp', name: ['Max HP', 'Vida max.'], better: 1, sign: true },
  { id: 'defense', name: ['Defense', 'Defensa'], better: 1, sign: true }
]

/**
 * Lo que cambia con la herreria: [{ id, name, now, then, diff, better }] como
 * statRows, de `now` (como esta) a `after` (como quedaria). La recarga pasa a
 * segundos con `tps` (los ticks por segundo de la pelea).
 */
export function forgeRows(now, after, tps = 30) {
  if (!now) return []
  const rows = []
  for (const stat of FORGE_STATS) {
    if (!(stat.id in now) && !(after && stat.id in after)) continue
    const scale = stat.ticks ? 1 / (num(tps) || 30) : 1
    const a = num(now[stat.id]) * scale
    const b = after ? num(after[stat.id]) * scale : a
    if (!a && !b) continue
    const diff = b - a
    const same = Math.abs(diff) < 1e-9
    rows.push({
      id: stat.id,
      name: stat.name,
      now: a,
      then: b,
      diff: same ? 0 : diff,
      better: same ? null : diff * stat.better > 0
    })
  }
  return rows
}

/** Un numero de forgeRows como se escribe: "1.2 s", "+3", "5". */
export function forgeText(value, id) {
  const n = num(value)
  if (id === 'cooldown') return n.toFixed(1) + ' s'
  const stat = FORGE_STATS.find((one) => one.id === id) || {}
  const text = String(Math.round(n * 100) / 100)
  return stat.sign && n > 0 ? '+' + text : text
}

/**
 * Que paso en la herreria entre dos lecturas: 'forged' (se pago una mejora o
 * un temple), 'scrapped' (entro oro de un desguace) o null.
 */
export function forgeEventOf(before, after) {
  if (!before || !after || before.id !== 'smithy' || after.id !== 'smithy') return null
  const gold = num(after.gold) - num(before.gold)
  const labels = (m) => m.lines.map((line) => line.id + ':' + line.label).join(',')
  if (gold > 0) return 'scrapped'
  if (labels(before) !== labels(after)) return 'forged'
  if (gold < 0) return 'forged'
  return null
}
