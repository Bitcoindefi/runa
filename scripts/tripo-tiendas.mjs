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
  // `float`: el centro de lo que gira, sobre la tapa.
  pedestal: { x: 0.45, z: 1.0, top: 0.4, float: 0.4 }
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
  rack: { y: 1.85, size: 1.25, out: 0.16 },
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
 * El lugar fijo de cada boton: 'main', 'extra' (vender, u otro temple: esta
 * segun lo elegido), 'talk' o 'leave'. Asi ninguno cambia de sitio porque otro
 * aparezca o se vaya.
 */
export function spotOf(action) {
  if (action.main) return 'main'
  return action.id === 'sell' || action.id === 'other' ? 'extra' : action.id
}

/**
 * Que lugares se guardan en esta tienda (o pestana de la herreria), haga falta
 * o no el boton con lo elegido ahora: { extra, talk }.
 */
export function spotsOf(model) {
  const smith = model && model.smith
  if (smith) return { extra: smith.tab === 'templar', talk: !!smith.talk }
  return { extra: true, talk: !!(model && model.talk) }
}

// Lo que puede ir al pedestal, de peor a mejor: el repuesto hecho a mano (si el
// modelo no cargo), la copia de la pared y el modelo entero.
export const RANK = { spare: 1, copy: 2, full: 3 }

/**
 * Lo que va al pedestal: primero la copia liviana de la pared, que ya esta, y
 * despues el modelo entero, que puede tardar o no llegar. `next()` empieza con
 * otro objeto y da su turno; `offer(turn, rank)` dice que hacer con un modelo
 * que llego: 'enter' (el primero: entra creciendo), 'swap' (uno mejor: ocupa su
 * lugar sin entrar de nuevo) o null (es de otro objeto o ya hay uno mejor).
 */
export function pedestalTurns() {
  let turn = 0
  let best = 0
  return {
    next() {
      best = 0
      return ++turn
    },
    offer(of, rank) {
      if (of !== turn || rank <= best) return null
      const first = !best
      best = rank
      return first ? 'enter' : 'swap'
    }
  }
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
 * se aleja lo justo para que entren quien atiende y todo lo que se vende. No
 * depende de lo elegido: la sala no se corre bajo el dedo al elegir otra cosa.
 * `top` y `bottom` son la parte del alto que ocupan el titulo con una etiqueta
 * debajo y la tira. Si en lo libre no entran la pared y el pedestal (la herreria en
 * un telefono chico) se abre mas la lente, y `shift` es lo que baja la imagen (parte
 * del alto) para que no queden tapados. Devuelve { fov, pos: [x, y, z], look: [x, y, z], shift }.
 */
export function frameFor(aspect, { top = 0, bottom = 0, room = ROOM } = {}) {
  const a = Math.max(0.3, Math.min(3, Number(aspect) || 1))
  // Que entren el fondo de punta a punta y el pedestal.
  const half = room.width / 2 - 0.2
  const look = [0.05, 1.25, -1.1]
  const most = 64
  const degrees = (tan) => (2 * Math.atan(tan) * 180) / Math.PI
  let x = look[0]
  let z = look[2] + 6.6
  let fov = degrees(half / (6.6 * a))
  if (fov > most) {
    fov = most
    // Quien atiende esta mas cerca que la pared: la camara se corre hacia el. A la
    // derecha, lo ultimo es un maniqui, que se adelanta de la pared.
    const left = room.keeper.x - 0.3
    const right = room.goods.to + 0.6
    const last = room.back + PLACES.stand.out
    const wide = a * Math.tan(((most / 2) * Math.PI) / 180)
    z = Math.max(z, ((right - left) / wide + last + room.keeper.z) / 2)
    x = Math.min(x, left + wide * (z - room.keeper.z))
  }
  // De mas lejos se mira de mas arriba: el pedestal queda lejos de la pared. Pero
  // por debajo de las vigas del techo: desde encima taparian toda la sala.
  const y = Math.min(room.height - 0.5, 1.8 + Math.max(0, z - 5.5) * 0.5)
  // De la punta de las armas, en la pared, al borde de la tapa del pedestal.
  const tall = (2.55 - y) / (z - room.back) + (y - room.pedestal.top) / (z - room.pedestal.z - 0.4)
  const need = degrees(tall / Math.max(0.2, 1 - top - bottom) / 2)
  const fixed = (n) => Number(n.toFixed(3))
  const frame = {
    fov: Number(Math.max(38, fov, need).toFixed(2)),
    pos: [fixed(x), fixed(y), fixed(z)],
    look: [fixed(x), look[1], look[2]]
  }
  // Lo que le falta bajar a la punta de las armas y lo que puede bajar el pedestal.
  const lack = top - pointOn(frame, a, 1, [x, 2.55, room.back])[1]
  const edge = [x, room.pedestal.top, room.pedestal.z + 0.4]
  const spare = 1 - bottom - pointOn(frame, a, 1, edge)[1]
  const shift = lack > spare ? (lack + spare) / 2 : Math.max(lack, Math.min(spare, 0))
  return { ...frame, shift: fixed(shift) }
}

// --- Las etiquetas de la sala ----------------------------------------------------

/**
 * Donde cae un punto de la sala en un lienzo de w por h px, con la camara de
 * frameFor: [x, y, px por metro a esa distancia].
 */
export function pointOn(frame, w, h, point) {
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]]
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
  const unit = (p) => p.map((n) => n / Math.hypot(...p))
  const front = unit(sub(frame.look, frame.pos))
  const side = unit([-front[2], 0, front[0]])
  const up = [
    side[1] * front[2] - side[2] * front[1],
    side[2] * front[0] - side[0] * front[2],
    side[0] * front[1] - side[1] * front[0]
  ]
  const to = sub(point, frame.pos)
  const k = h / 2 / Math.tan((frame.fov * Math.PI) / 360) / dot(to, front)
  return [w / 2 + dot(to, side) * k, h * (0.5 + (frame.shift || 0)) - dot(to, up) * k, k]
}

// La mitad de ancho de lo exhibido, en metros (medido en la sala), y los que se
// salen de lo comun.
const HALF = { rack: 0.2, wall: 0.36, stand: 0.34, head: 0.24, floor: 0.25, shelf: 0.15 }
const HALF_OF = { warhammer: 0.31, crossbow: 0.36, plate: 0.48 }
// Hasta donde llega lo exhibido, desde `y`: [abajo, arriba].
const SPAN = {
  rack: [-0.62, 0.62],
  wall: [-0.36, 0.36],
  stand: [0, 1.76],
  head: [-0.23, 0.23],
  floor: [-0.21, 0.21],
  shelf: [-0.2, 0.2]
}
// Lo que mide lo mas largo de cada cosa sobre el pedestal.
const TURNING = { rack: 0.9, stand: 0.78, shelf: 0.42 }

/** El tamano de lo elegido sobre el pedestal, en metros. */
export function turningSize(mount) {
  return TURNING[mount] || 0.62
}

// El borde de la etiqueta que toca al objeto: debajo, o arriba (`over`) si abajo
// la taparia lo que gira en el pedestal o el palo del maniqui. La de un yelmo va
// debajo, y arriba (`other`) si asi entran todas.
const EDGE = {
  rack: { at: -0.69 },
  wall: { at: -0.41 },
  stand: { at: 1.92, over: true },
  head: { at: -0.31, other: 0.29 },
  floor: { at: 0.28, over: true },
  shelf: { at: -0.265 }
}
const OUT = 0.25 // cuanto se adelanta la etiqueta
const LETTER = 0.0958 // lo que mide su letra en la sala, en metros

// La etiqueta se dibuja en 256 x 96 con letra de 40, y la placa mide 76 de alto.
export const TAG = { width: 256, height: 96, font: 40, plate: 76, char: 24, pad: 22, least: 116 }

/** El ancho de la placa de una etiqueta, en las unidades de TAG. */
export function plateOf(text) {
  const wide = String(text).length * TAG.char + TAG.pad * 2
  return Math.max(TAG.least, Math.min(TAG.width - 12, wide))
}

const overlap = (a, b, gap = 0) =>
  a.left < b.right + gap &&
  b.left < a.right + gap &&
  a.top < b.bottom + gap &&
  b.top < a.bottom + gap

/**
 * Las etiquetas de lo exhibido, legibles en un lienzo de w por h px. Van todas
 * si entran con letra de 13 px (con las palabras largas o con las cortas) sin
 * pisarse, sin tapar otra cosa y sin que lo que gira en el pedestal les tape el
 * texto. Si no: en la compu, las que entran y siempre la de lo elegido (se
 * esconden las que toque); en un telefono solo la de lo elegido, mas grande y en
 * el aire libre sobre lo exhibido, que la tira de abajo ya lista el resto. El
 * lugar de cada una no depende de lo elegido, asi no se corren al elegir.
 *
 * `spots` es layoutGoods(), `words` [{ long, short }] y `top` y `bottom` los px
 * que ocupan el titulo y la tira. Devuelve { tags, seen }: `seen[i]` son las que
 * se ven con lo `i` elegido, y cada una es { text, font, x, y, z, scale: [ancho,
 * alto], mark, box, letters }: el centro y el tamano del cartel entero en metros,
 * la altura de la flecha (null: no entra) y, en px, la letra, la placa y lo escrito.
 */
export function tagPlan({ spots, words, frame, w, h, top = 0, bottom = 0 }) {
  const half = (spot) => HALF_OF[spot.id] || HALF[spot.mount]
  const roof = (spot) => spot.y + SPAN[spot.mount][1]
  // La caja en px de algo de `wide` por `high` metros con el centro en (x, y, z).
  const box = (x, y, z, wide, high) => {
    const [px, py, k] = pointOn(frame, w, h, [x, y, z])
    return {
      left: px - (wide * k) / 2,
      right: px + (wide * k) / 2,
      top: py - (high * k) / 2,
      bottom: py + (high * k) / 2
    }
  }
  // Lo exhibido. Un maniqui es ancho arriba, en los hombros, y angosto abajo.
  const goods = spots.map((spot) => {
    const [low, high] = SPAN[spot.mount]
    const part = (from, to, wide) =>
      box(spot.x, spot.y + (from + to) / 2, spot.z, wide * 2, to - from)
    if (spot.mount !== 'stand') return [part(low, high, half(spot))]
    return [part(1.35, high, half(spot)), part(0.9, 1.35, 0.3)]
  })
  // Lo que ocupa cada cosa cuando gira en el pedestal, adelante de la pared.
  const turning = spots.map((spot) => {
    const { x, z, top: lid, float } = ROOM.pedestal
    const [low, high] = SPAN[spot.mount]
    const size = turningSize(spot.mount)
    const wide = (half(spot) * size) / (high - low)
    return box(x, lid + float + 0.04, z + wide, wide * 2, size)
  })
  // Una etiqueta con el borde de abajo (`over`) o el de arriba en `edge`. La letra
  // nunca es menor que `least` px; en un lienzo grande queda la de siempre.
  const make = (spot, text, least, edge, over, x = spot.x) => {
    const z = spot.z + OUT
    const k = pointOn(frame, w, h, [x, edge, z])[2]
    const font = Math.max(least, LETTER * k)
    const unit = font / TAG.font / k // metros por unidad del dibujo
    const high = TAG.plate * unit
    const y = edge + ((over ? 1 : -1) * high) / 2
    return {
      text,
      font,
      x,
      y,
      z,
      scale: [TAG.width * unit, TAG.height * unit],
      mark: Math.max(roof(spot), over ? edge + high : -Infinity) + 0.2,
      box: box(x, y, z, plateOf(text) * unit, high),
      letters: box(x, y, z, text.length * TAG.char * unit, TAG.font * 0.75 * unit)
    }
  }
  // Si una etiqueta sirve en ese lugar, sin mirar a las otras.
  const clear = ({ box: one, letters }, i) =>
    one.left >= 4 &&
    one.right <= w - 4 &&
    one.top >= top &&
    one.bottom <= h - bottom &&
    goods.every((parts, j) => j === i || !parts.some((part) => overlap(one, part))) &&
    !turning.some((piece) => overlap(letters, piece, 3))
  const apart = (one, other) => !overlap(one.box, other.box, 5)
  // Arriba de todo lo que tenga debajo, y entera adentro del lienzo.
  const above = (spot, text, least) => {
    const own = roof(spot)
    const { left, right } = make(spot, text, least, own, true).box
    const [middle, , k] = pointOn(frame, w, h, [spot.x, own, spot.z + OUT])
    const reach = (right - left) / 2 + 8
    const at = Math.max(reach, Math.min(w - reach, middle))
    const x = spot.x + (at - middle) / k
    const under = spots.filter((_, j) =>
      goods[j].some((part) => part.left < at + reach && at - reach < part.right)
    )
    const floor = Math.max(own, ...under.map(roof))
    // La flecha va entre el objeto y su etiqueta; si asi no entra bajo el titulo (y
    // 2 px, que la camara respira), va pegada al objeto y sin flecha.
    const high = make(spot, text, least, Math.max(own + 0.34, floor + 0.08), true, x)
    if (high.box.top >= top + 2) return { ...high, mark: own + 0.17 }
    const over = Math.max(0, top + 2 - make(spot, text, least, floor + 0.08, true, x).box.top)
    return { ...make(spot, text, least, floor + 0.08 - over / k, true, x), mark: null }
  }
  // Con una sola cosa hay lugar de sobra: va grande, como la de lo elegido.
  const least = spots.length > 1 ? 13 : 15
  let best = null
  for (const [size, up] of [
    ['long', false],
    ['long', true],
    ['short', false],
    ['short', true]
  ]) {
    const tags = spots.map((spot, i) => {
      const { at, over, other } = EDGE[spot.mount]
      const flip = up && other !== undefined
      return make(spot, words[i][size], least, spot.y + (flip ? other : at), over || flip)
    })
    // De izquierda a derecha, las que sirven y no se pisan.
    const fit = []
    tags.forEach((one, i) => {
      if (clear(one, i) && fit.every((j) => apart(one, tags[j]))) fit.push(i)
    })
    if (!best || fit.length > best.fit.length) best = { tags, fit }
  }
  let { tags, fit } = best
  if (fit.length < spots.length) {
    // Un telefono: ahi a la letra de siempre hay que agrandarla al doble o mas, y
    // tantas asi tapan la pared.
    const usual = LETTER * pointOn(frame, w, h, [frame.look[0], 1.2, ROOM.back + OUT])[2]
    const small = usual < least / 2
    if (small) fit = []
    tags = tags.map((one, i) => {
      if (small) return above(spots[i], words[i].long, 15)
      return clear(one, i) ? one : above(spots[i], one.text, 13)
    })
  }
  const seen = tags.map((one, i) => [i, ...fit.filter((j) => j !== i && apart(one, tags[j]))])
  return { tags, seen }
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

/**
 * Todo lo que puede mostrar la pestana abierta de la herreria: un
 * Runa.smithyModel() por objeto y, templando un arma, por temple. La ficha
 * guarda el alto del mas grande. Se lee con un cursor aparte, heredado del
 * juego: el juego no cambia.
 */
export function smithyChoices(runa) {
  const now = runa.smithyModel()
  const out = []
  const read = (cursor, temper) => {
    const other = Object.create(runa)
    other.smithyCursor = cursor
    other.smithyTemper = temper
    other.smithyConfirm = false
    return other.smithyModel()
  }
  for (let i = 0; i < now.rows.length; i++) {
    const one = read(i, null)
    out.push(one)
    if (now.tab !== 'templar' || !one.pick || !one.pick.temper.weapon) continue
    for (const option of one.pick.temper.options) {
      if (option.id !== one.pick.temper.choice) out.push(read(i, option.id))
    }
  }
  return out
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
