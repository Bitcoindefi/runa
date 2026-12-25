// El minimapa y el mapa de la region de la pagina (tripo-heroe.html).
//
//  - Minimapa: redondo, arriba a la derecha dentro de la zona segura (132 px en
//    la PC, 104 en un telefono). Gira con la camara (adelante queda arriba), la
//    capa de fondo se arma una vez por mapa y se repinta solo si algo cambio, a
//    10 Hz como mucho, con la densidad de pixeles hasta 2. Marca al heroe, los
//    portones, las puertas, los campamentos, los monstruos, los otros jugadores,
//    el objetivo de la historia y, si queda fuera, una flecha en el borde.
//  - Mapa: se abre con M o tocando el minimapa. La pestana Region muestra el
//    mapa entero con el norte arriba (arrastrar, pellizcar o la rueda para el
//    zoom) y una leyenda; la pestana Reino pone cada region en su lugar, con las
//    lineas de los portones de verdad, el camino al objetivo y cuantos jugadores
//    de la sala hay en cada una.
//  - Niebla y piedras de viaje: lo que no se exploro de la pradera, la cripta,
//    los campamentos e Hiperborea queda oscuro en el minimapa y en las dos
//    pestanas, y cada piedra de viaje se marca encendida (descubierta) o
//    apagada. Tocar una descubierta ofrece Viajar; E parado en una piedra abre
//    lo mismo (el juego abre su lista, overlay 'travel', y la pagina la muestra
//    aca; en Hiperborea, que no tiene caja en el Reino, en la pestana Region).
//
// Todo sale del estado del juego (tripo-estado.js atlasOf: la region, los
// portones, el objetivo y el camino) y de los datos del mapa 3D en pantalla
// (rows y tiles, o data.picture en Hiperborea y los pisos de babel, que no
// traen filas). Aca no se decide nada del juego: solo se dibuja.
//
// Sin three.js ni el juego: .mjs para que las pruebas lo carguen en Bare.

// Lo que se ve alrededor del heroe en el minimapa, en metros de radio.
export const MINI_RADIUS = 30
// El repintado del minimapa: como mucho 10 por segundo.
export const MINI_MS = 100
// La densidad de pixeles de los lienzos, como mucho 2.
export const MAX_DPR = 2

// El color de cada celda del fondo, por el id del tile (como los TILES de
// lib/map.js, la pradera, la cripta y los campamentos). En las ruinas del
// Coloso el agua es lava.
const COLORS = {
  road: '#a08c66',
  cobble: '#968a74',
  flagstone: '#8a8274',
  gravel: '#8c7c62',
  bridge: '#9a7a4a',
  lamp: '#8a8274',
  grass: '#4c7038',
  'tall-grass': '#456a32',
  'quiet-ground': '#557a40',
  flower: '#5c7c40',
  tree: '#2a4a24',
  rock: '#5c5c58',
  water: '#2c5c8c',
  rubble: '#6a4c32',
  wall: '#3a3530',
  roof: '#6c4a3a',
  masonry: '#5e5850',
  window: '#5e5850',
  ornament: '#5e5850',
  building: '#5e5850',
  fountain: '#3a6c9c',
  sign: '#7a6a4a',
  pillar: '#3e3a34',
  bones: '#7a7262',
  tomb: '#4e4a44',
  throne: '#f2c94a',
  'stairs.up': '#e8d080',
  'stairs.down': '#e8d080',
  // Hiperborea (lib/chapter-zero/continent.js TILES): la nieve, el musgo y la
  // tundra como en la vista 3D, la torre de babel en ladrillo y lo que brilla
  // (las piedras de paso y el portal) en el celeste de las piedras de viaje.
  snow: '#dfe6ea',
  moss: '#8e9b86',
  tundra: '#9c9a6e',
  ice: '#a9cfe2',
  column: '#4a4f55',
  brick: '#8a6d48',
  ramp: '#8a6d48',
  ledge: '#6f5a40',
  terrace: '#a08860',
  shrine: '#9fd8ff',
  statue: '#bfd6e4',
  waystone: '#6fe3ff',
  portal: '#6fe3ff',
  // Los pisos de babel (hiperborea-3d.js BABEL_TILES).
  floor: '#b79a6c',
  garden: '#6f8a45',
  plank: '#6b4a2e',
  lava: '#c8501e'
}

// El suelo de NOX en los tonos nocturnos de tripo-terreno.js; caminos,
// muros y puertas quedan como en RUNA para que se lean igual.
const NOX_GROUND = {
  grass: '#1f2c2a',
  'tall-grass': '#293838',
  'quiet-ground': '#2a3a3a',
  flower: '#33434a'
}

/**
 * El color de una celda: por el id de su tile, las puertas y portones en oro,
 * y un respaldo para lo que no tiene tile (el espacio es piso).
 * @param {{id?: string, solid?: boolean}|undefined} tile
 * @param {string} ch
 * @param {string} [kind] el tipo del mapa ('boss' pinta la lava)
 * @param {string} [mapId] el id del mapa ('nox' pinta el suelo de noche)
 */
export function tileColor(tile, ch, kind, mapId) {
  if (mapId === 'nox') {
    if (tile && Object.hasOwn(NOX_GROUND, tile.id)) return NOX_GROUND[tile.id]
    if (!tile && (ch === ' ' || ch === undefined) && kind === 'map') return NOX_GROUND.grass
  }
  if (tile && tile.id) {
    if (kind === 'boss' && tile.id === 'water') return '#c8501e'
    if (Object.hasOwn(COLORS, tile.id)) return COLORS[tile.id]
    if (tile.id.startsWith('door.') || tile.id.startsWith('gate.')) return '#d8b450'
    return tile.solid ? '#3a3632' : '#7e7668'
  }
  if (ch === ' ' || ch === undefined) return kind === 'map' ? '#4c7038' : '#6e685c'
  return '#3a3632'
}

// --- La niebla y las piedras de viaje -----------------------------------------
//
// La niebla llega como la guarda el juego (lib/discovery.js encodeFog): las
// medidas en bloques y un bit por bloque en base64, '65x18:BASE64', el primero
// en el bit bajo. Se decodifica aca de nuevo porque este archivo no carga el
// juego; una prueba compara los dos.

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** @returns {{cols: number, rows: number, bits: Uint8Array}|null} */
export function decodeFog(code) {
  const match = /^(\d{1,4})x(\d{1,4}):([A-Za-z0-9+/]*)=*$/.exec(String(code || ''))
  if (!match) return null
  const cols = Number(match[1])
  const rows = Number(match[2])
  const size = Math.ceil((cols * rows) / 8)
  const text = match[3]
  const bits = new Uint8Array(Math.floor((text.length * 3) / 4))
  let acc = 0
  let have = 0
  let at = 0
  for (const ch of text) {
    acc = (acc << 6) | B64.indexOf(ch)
    have += 6
    if (have >= 8) {
      have -= 8
      bits[at++] = (acc >> have) & 255
    }
  }
  if (!cols || !rows || bits.length < size) return null
  return { cols, rows, bits: bits.subarray(0, size) }
}

// --- Los mapas grandes ----------------------------------------------------------
//
// Hiperborea mide 4096 x 2048 celdas y nunca esta entera en memoria: el mapa la
// dibuja con un dibujo grueso del continente (un caracter cada 32 x 32 celdas,
// como los bloques de su niebla: continent.js overview, que cada 16 tarda
// demasiado en un telefono) y, encima, una ventana de detalle alrededor del heroe
// sacada de los mismos trozos que camina el juego. La ventana se rearma solo
// cuando el heroe se acerca a su borde.

// La ventana de detalle, en celdas. El heroe se puede alejar de su centro hasta
// quedar a un cuarto de un borde (64 columnas y 32 filas, mas que el radio del
// minimapa) antes de rearmarla.
export const DETAIL = { w: 256, h: 128 }

/**
 * La ventana de detalle para el heroe en la celda at: la de ahora (win) si el
 * heroe sigue a un cuarto o mas de cada borde, o una nueva centrada en el,
 * dentro del mapa de width x height celdas.
 * @param {{x: number, y: number}} at
 * @param {{x: number, y: number, w: number, h: number}|null} win
 * @param {{width: number, height: number, w?: number, h?: number}} size
 */
export function detailWindow(at, win, { width, height, w = DETAIL.w, h = DETAIL.h }) {
  const ww = Math.max(1, Math.min(w, width))
  const hh = Math.max(1, Math.min(h, height))
  const x = Math.floor(Number(at && at.x) || 0)
  const y = Math.floor(Number(at && at.y) || 0)
  if (win && win.w === ww && win.h === hh) {
    // Contra el borde del mapa la ventana no se puede correr mas: alcanza.
    const left = x - win.x >= ww / 4 || win.x === 0
    const right = win.x + ww - x >= ww / 4 || win.x + ww >= width
    const top = y - win.y >= hh / 4 || win.y === 0
    const bottom = win.y + hh - y >= hh / 4 || win.y + hh >= height
    if (left && right && top && bottom) return win
  }
  const clamp = (n, hi) => Math.max(0, Math.min(hi, n))
  return {
    x: clamp(Math.round(x - ww / 2), width - ww),
    y: clamp(Math.round(y - hh / 2), height - hh),
    w: ww,
    h: hh
  }
}

/**
 * Lo que se dibuja de fondo de un mapa: sus filas si las trae (un caracter por
 * celda), o el dibujo de data.picture (Hiperborea y los pisos de babel, que la
 * pagina no recibe en filas). null si no hay nada que dibujar.
 * @returns {{step: number, rows: string[], tiles: object, detail: Function|null, always: string[]}|null}
 */
export function pictureOf(data) {
  if (!data) return null
  if (Array.isArray(data.rows) && data.rows.length) {
    return { step: 1, rows: data.rows, tiles: data.tiles || {}, detail: null, always: [] }
  }
  const own = data.picture
  const whole = own && typeof own.whole === 'function' ? own.whole() : null
  if (!whole || !Array.isArray(whole.rows) || !whole.rows.length) return null
  return {
    step: Math.max(1, Math.floor(Number(whole.step) || 1)),
    rows: whole.rows,
    tiles: own.tiles || {},
    detail: typeof own.detail === 'function' ? own.detail : null,
    always: Array.isArray(own.always) ? own.always : []
  }
}

/**
 * Cuantos pixeles de lado lleva cada bloque de niebla en su lienzo: uno en la
 * pradera (bloques de 4 celdas); en Hiperborea (32) cuatro, asi el borde
 * suavizado mide unas 8 celdas y no medio minimapa.
 */
export function fogScale(block) {
  return Math.max(1, Math.min(8, Math.round((Number(block) || 1) / 8)))
}

/** Si el bloque (bx, by) de una niebla decodificada ya se vio. */
export function fogSeen(fog, bx, by) {
  if (!fog || bx < 0 || by < 0 || bx >= fog.cols || by >= fog.rows) return false
  const index = by * fog.cols + bx
  return (fog.bits[index >> 3] & (1 << (index & 7))) !== 0
}

// El reino en la pestana Reino: cada region en su lugar (unidades de una caja
// de 100 x 76). La pradera es la franja de abajo, con RUNA al oeste y NOX al
// este; adentro van sus portones donde estan de verdad (celdas de 260 x 72).
export const KINGDOM = {
  width: 100,
  height: 76,
  meadow: { x: 4, y: 36, w: 92, h: 24, cols: 260, rows: 72 },
  boxes: {
    castle: { x: 15, y: 3, w: 18, h: 9 },
    dungeon: { x: 2, y: 3, w: 11, h: 9 },
    city: { x: 10, y: 16, w: 26, h: 14 },
    coliseum: { x: 1, y: 18, w: 7, h: 9 },
    nox: { x: 66, y: 16, w: 26, h: 14 },
    boss: { x: 44, y: 4, w: 18, h: 10 },
    field: { x: 4, y: 36, w: 92, h: 24 },
    'crypt-1': { x: 38, y: 65, w: 15, h: 8 },
    'crypt-2': { x: 57, y: 65, w: 15, h: 8 },
    'crypt-3': { x: 76, y: 65, w: 15, h: 8 }
  }
}

/** Donde cae una celda de la pradera en la pestana Reino. */
export function meadowPoint(x, y) {
  const m = KINGDOM.meadow
  return { x: m.x + ((x + 0.5) / m.cols) * m.w, y: m.y + ((y + 0.5) / m.rows) * m.h }
}

/**
 * La caja de una region en la pestana Reino. Los campamentos son cajas chicas
 * sobre su porton de la pradera (camps: atlas.camps).
 */
export function kingdomBox(id, camps = []) {
  if (Object.hasOwn(KINGDOM.boxes, id)) return KINGDOM.boxes[id]
  if (typeof id === 'string' && id.startsWith('camp:')) {
    const camp = camps.find((c) => 'camp:' + c.id === id)
    if (!camp) return null
    const p = meadowPoint(camp.x, camp.y)
    return { x: p.x - 5, y: p.y - 3, w: 10, h: 6, camp: true }
  }
  return null
}

// Los nombres de las regiones para los carteles (L elige el idioma, tr traduce
// lo que viene del juego en castellano).
export function regionName(id, { L, tr, camps = [] }) {
  const fixed = {
    city: 'RUNA',
    nox: 'NOX',
    castle: L('Castle', 'Castillo'),
    dungeon: L('Ruins', 'Ruinas'),
    coliseum: L('Colosseum', 'Coliseo'),
    field: L('Meadow', 'Pradera'),
    boss: L('Volcanic ruins', 'Ruinas volcanicas'),
    hyperborea: L('Hyperborea', 'Hiperborea')
  }
  if (Object.hasOwn(fixed, id)) return fixed[id]
  const crypt = /^crypt-(\d+)$/.exec(id || '')
  if (crypt) return L('Crypt ', 'Cripta ') + crypt[1]
  const babel = /^babel-(\d+)$/.exec(id || '')
  if (babel) return L('Tower of Babel ', 'Torre de Babel ') + babel[1]
  if (typeof id === 'string' && id.startsWith('camp:')) {
    const camp = camps.find((c) => 'camp:' + c.id === id)
    return camp ? tr(camp.name) : L('Camp', 'Campamento')
  }
  return String(id || '')
}

// Lo que pide el objetivo, en una linea.
export function goalText(target, { L, tr, camps = [] }) {
  if (!target) return ''
  const texts = {
    giver: () => L('Talk to King Aldren in the castle', 'Habla con el rey Aldren en el castillo'),
    ring: () => L('Hunt mosquitoes near the RUNA gate', 'Caza mosquitos cerca del porton de RUNA'),
    camp: () =>
      L('Raid the camp ', 'Asalta el campamento ') +
      regionName('camp:' + target.id, { L, tr, camps }),
    portal: () => L('Cross the portal to the Colossus', 'Cruza el portal hacia el Coloso'),
    boss: () => L('Strike the Colossus', 'Golpea al Coloso')
  }
  return Object.hasOwn(texts, target.kind) ? texts[target.kind]() : ''
}

/**
 * La transformacion de una vista: el centro (metros), la escala (px por metro),
 * el giro (radianes, el yaw de la camara) y el centro en pantalla (px).
 * project(mx, mz) devuelve [px, py] en la pantalla.
 */
export function viewTransform({ cx, cz, k, yaw = 0, ox, oy }) {
  const c = Math.cos(-yaw)
  const s = Math.sin(-yaw)
  return {
    project(mx, mz) {
      const dx = mx - cx
      const dz = mz - cz
      return [ox + (dx * c - dz * s) * k, oy + (dx * s + dz * c) * k]
    },
    unproject(px, py) {
      const rx = (px - ox) / k
      const ry = (py - oy) / k
      return [cx + rx * c + ry * s, cz - rx * s + ry * c]
    }
  }
}

/**
 * El paso de un pellizco: con los dos dedos de antes y de ahora, el zoom nuevo
 * y el punto de la pantalla que tiene que quedar quieto bajo los dedos.
 */
export function pinchStep(before, after, k, { min = 0.2, max = 40 } = {}) {
  const span = (a) => Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y) || 1
  const mid = (a) => ({ x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 })
  const next = Math.min(max, Math.max(min, (k * span(after)) / span(before)))
  return { k: next, from: mid(before), to: mid(after) }
}

// El relleno de los campamentos en la pestana Reino (tambien en su leyenda).
const CAMP_BOX = { camp: 'rgba(120, 40, 30, 0.9)', cleared: 'rgba(90, 86, 78, 0.9)' }

// Los colores de las marcas (tambien en la leyenda).
const MARK = {
  hero: '#ffffff',
  goal: '#ffd84a',
  next: '#ffb030',
  exit: '#e8e0c8',
  shop: '#d8b450',
  camp: '#e07a2a',
  cleared: '#8a8478',
  foe: '#ff3a5a',
  player: '#58b4ff',
  boss: '#ff7a2a',
  way: '#6fe3ff',
  wayOff: '#7c8a8e',
  fog: '#09090c'
}

// Lo oscura que queda la niebla sobre lo que no se exploro (0 a 1).
const FOG_ALPHA = 0.88
// Cuanto mas cerca que entero empieza el mapa grande de un continente.
const BIG_ZOOM = 8
// El radio en px donde un toque elige una piedra: 44 px de diametro.
const HIT_PX = 22

const CSS = `
:root { --mini: calc(132px * var(--hud, 1)); }
@media (pointer: coarse), (max-width: 640px) { :root { --mini: 104px; } }
#minimap {
  position: fixed; top: calc(var(--sat) + 16px * var(--hud, 1)); right: calc(var(--sar) + 16px * var(--hud, 1));
  width: var(--mini); height: var(--mini); padding: 0; margin: 0;
  border-radius: 50%; border: 2px solid var(--ui-edge, #a8843a);
  background: #0d0d0f; box-shadow: 0 2px 8px rgba(0,0,0,.55), inset 0 0 0 1px rgba(0,0,0,.7);
  overflow: hidden; cursor: pointer; pointer-events: auto; touch-action: none;
  -webkit-tap-highlight-color: transparent; z-index: 2;
}
#minimap canvas { display: block; width: 100%; height: 100%; }
#minimap:focus-visible { outline: 2px solid var(--ui-edge-hi, #f0d27a); outline-offset: 2px; }
@media (pointer: coarse) {
  #minimap { top: calc(var(--sat) + var(--gut)); right: calc(var(--sar) + var(--gut)); }
}
@media (pointer: coarse) and (orientation: portrait) {
  body:has(:is(#bossbar, #foebar):not([hidden])) #minimap { top: calc(var(--sat) + var(--gut) + 44px); }
}
@media (pointer: coarse) and (max-height: 520px) {
  body:has(#minimap:not([hidden])) :is(#bossbar, #rivalbar, #foebar) {
    right: calc(var(--sar) + var(--gut) + var(--mini) + var(--gap));
  }
}
/* El aviso de girar va debajo de la ficha (42 px parado, y 22 de la lengueta del oro
   y las pociones), al lado del minimapa; con
   la barra de un jefe o un rival arriba, la ficha y el aviso bajan juntos. */
@media (pointer: coarse) and (orientation: portrait) {
  body:has(#minimap:not([hidden])) #rotate {
    left: calc(var(--sal) + var(--gut)); transform: none;
    top: calc(var(--sat) + var(--gut) + 70px);
    max-width: calc(100vw - var(--sal) - var(--sar) - 2 * var(--gut) - var(--mini) - var(--gap));
  }
  body:has(#minimap:not([hidden])):has(:is(#bossbar, #foebar, #rivalbar):not([hidden])) #rotate {
    top: calc(var(--sat) + var(--gut) + 114px);
  }
}
@media (pointer: coarse) and (orientation: portrait) {
  /* Con un companero hay una linea mas (.grp-card, 30 px). */
  body:has(#minimap:not([hidden])):has(.grp-card) #rotate { top: calc(var(--sat) + var(--gut) + 100px); }
  body:has(#minimap:not([hidden])):has(.grp-card):has(:is(#bossbar, #foebar, #rivalbar):not([hidden])) #rotate {
    top: calc(var(--sat) + var(--gut) + 144px);
  }
}
/* El paso va adentro de #play, que ya crece con --hud: el minimapa, sin crecer. */
body:has(#minimap:not([hidden])) #gait { top: calc(26px + var(--mini) / var(--hud, 1)); bottom: auto; }
/* La caja de dialogo (tripo-dialogo.mjs) va arriba en el celular y tapaba la
   mitad de abajo del minimapa: parado baja hasta debajo; acostado termina antes. */
@media (max-width: 700px) and (orientation: portrait), (pointer: coarse) and (orientation: portrait) {
  body:has(#minimap:not([hidden])) #dialogo { top: calc(var(--sat) + 16px + var(--mini) + var(--gap)); }
  body:has(#minimap:not([hidden])):has(#bossbar:not([hidden])) #dialogo {
    top: calc(var(--sat) + 16px + 44px + var(--mini) + var(--gap));
  }
}
@media (max-width: 700px) and (orientation: landscape), (pointer: coarse) and (orientation: landscape) {
  body:has(#minimap:not([hidden])) #dialogo {
    left: calc(var(--sal) + 16px); transform: none;
    width: calc(100vw - var(--sal) - var(--sar) - 32px - var(--mini) - var(--gap));
  }
}
#atlas {
  position: fixed; inset: 0; z-index: 20; display: flex; flex-direction: column;
  background: #08080a; color: var(--fg, #d8d8d0);
  padding: var(--sat) var(--sar) var(--sab) var(--sal); box-sizing: border-box;
  touch-action: none; -webkit-user-select: none; user-select: none;
}
#atlas[hidden] { display: none; }
/* En una pantalla grande crecen los textos; el lienzo los dibuja con bigger(). */
#atlas :is(.atlas-top, .atlas-goal, .atlas-ways, .atlas-legend, .atlas-hint, .atlas-pick) { zoom: var(--hud, 1); }
#atlas .atlas-top { display: flex; align-items: center; gap: 8px; padding: 10px 12px; flex-wrap: wrap; }
#atlas .atlas-tabs { display: flex; gap: 6px; }
#atlas button {
  font: inherit; color: var(--ui-ink, #efe6cc); background: var(--ui-surface, rgba(18,14,9,.84));
  border: 1px solid var(--ui-edge, #a8843a); border-radius: 8px; padding: 6px 12px; min-height: 40px; cursor: pointer;
}
#atlas button[aria-pressed='true'] { background: var(--ui-surface-press, rgba(52,40,16,.92)); border-color: var(--ui-edge-hi, #f0d27a); color: var(--ui-gold-hi, #f6dc8f); }
#atlas .atlas-title { flex: 1; min-width: 0; color: var(--accent, #e0c060); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#atlas .atlas-goal { padding: 0 12px 8px; font-size: 13px; color: var(--ui-label, #cfc4a4); }
#atlas .atlas-goal b { color: ${MARK.goal}; font-weight: normal; }
#atlas .atlas-stage { position: relative; flex: 1; min-height: 0; }
#atlas canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: grab; }
#atlas .atlas-legend {
  position: absolute; left: 12px; bottom: 12px; margin: 0; padding: 6px 10px; list-style: none;
  background: var(--panel, rgba(11,11,12,.84)); border: 1px solid var(--line, #3a3a36);
  font-size: 12px; display: grid; grid-template-columns: repeat(2, auto); gap: 2px 14px; pointer-events: none;
}
#atlas .atlas-legend i { display: inline-block; width: 9px; height: 9px; margin-right: 6px; border-radius: 50%; vertical-align: -1px; }
#atlas .atlas-legend i.sq { border-radius: 1px; transform: rotate(45deg) scale(.85); }
#atlas .atlas-legend i.box { border-radius: 1px; }
#atlas .atlas-legend i.tri { border-radius: 0; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
#atlas .atlas-legend i.star { border-radius: 0; clip-path: polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%); width: 11px; height: 11px; }
#atlas .atlas-hint { position: absolute; right: 12px; bottom: 12px; font-size: 12px; color: var(--dim, #7a7a72); pointer-events: none; }
/* El boton de las referencias: solo en el celular parado, donde tapaban el mapa. */
#atlas .atlas-key { display: none; }
@media (pointer: coarse) and (orientation: portrait) {
  /* Plegadas detras de una ficha "?" (44 px); abiertas van encima, como siempre. */
  #atlas .atlas-legend {
    grid-template-columns: repeat(3, auto); right: 12px; left: 12px; bottom: 64px;
    background: rgba(11, 11, 12, 0.94);
  }
  #atlas .atlas-legend[hidden] { display: none; }
  #atlas .atlas-key {
    display: block; position: absolute; left: 12px; bottom: 12px; width: 44px; height: 44px;
    min-height: 0; padding: 0; border-radius: 50%; font-weight: bold; pointer-events: auto;
    touch-action: manipulation;
  }
  #atlas .atlas-hint { display: none; }
}
#atlas .atlas-ways {
  display: flex; gap: 6px; align-items: center; padding: 0 12px 8px; overflow-x: auto;
  scrollbar-width: none; -webkit-overflow-scrolling: touch; touch-action: pan-x;
}
#atlas .atlas-ways::-webkit-scrollbar { display: none; }
#atlas .atlas-ways[hidden] { display: none; }
#atlas .atlas-ways > span { font-size: 12px; color: var(--ui-label, #cfc4a4); white-space: nowrap; }
#atlas .atlas-ways button { min-height: 44px; white-space: nowrap; flex: none; }
#atlas .atlas-ways button.sel { border-color: ${MARK.way}; color: #d8faff; background: rgba(16, 52, 60, 0.92); }
#atlas .atlas-ways button.here { opacity: 0.6; }
#atlas .atlas-pick {
  position: absolute; left: 50%; top: 10px; transform: translateX(-50%); z-index: 1;
  display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 12px;
  max-width: calc(100% - 24px); box-sizing: border-box;
  background: var(--panel, rgba(11, 11, 12, 0.92)); border: 1px solid ${MARK.way}; border-radius: 10px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.6);
}
#atlas .atlas-pick[hidden] { display: none; }
#atlas .atlas-pick .what { display: flex; flex-direction: column; min-width: 0; flex: 1; }
#atlas .atlas-pick .what b { color: #d8faff; font-weight: normal; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#atlas .atlas-pick .what small { color: var(--ui-label, #cfc4a4); font-size: 12px; }
#atlas .atlas-pick button { min-height: 44px; min-width: 44px; flex: none; }
#atlas .atlas-pick button.go { background: rgba(16, 64, 74, 0.95); border-color: ${MARK.way}; color: #e6fbff; }
#atlas .atlas-pick button:disabled { opacity: 0.5; cursor: default; }
@media (pointer: coarse) {
  #atlas button { min-height: 44px; }
}
@media (max-height: 520px) {
  #atlas .atlas-top { padding: 6px 10px; }
  #atlas .atlas-goal { padding-bottom: 4px; }
  #atlas .atlas-ways { padding-bottom: 4px; }
  #atlas .atlas-legend { font-size: 11px; left: auto; right: 12px; bottom: auto; top: 8px; grid-template-columns: auto; opacity: 0.92; }
  #atlas .atlas-hint { display: none; }
}
`

/**
 * El minimapa y el mapa de la pagina.
 *
 * ctx:
 *   L(en, es), tr(text)  los textos de la pagina
 *   view()               { yaw, heroAt: {x, z} | null, facing } la camara y el heroe
 *   onOpen(), onClose()  la pagina suelta las teclas y el stick
 *   travel(id)           opcional: viajar a una piedra (juego.js travel), devuelve
 *                        { ok, reason, text } con el motivo ya traducido
 *   closeTravel()        opcional: cerrar la lista de piedras del juego
 *
 * frame(st, data, toWorld, hidden) en cada cuadro: st es session.state(), data el mapa
 * 3D en pantalla (rows, tiles, width, height) o null, toWorld(x, y) el de ese
 * mapa (built.toWorld: la celda en metros), hidden si algo
 * tapa la vista (la pantalla de texto, un menu, la pausa, un duelo).
 */
export function createAtlas(ctx) {
  const { document, devicePixelRatio, performance } = globalThis
  const L = ctx.L
  const tr = ctx.tr
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.append(style)

  const mini = document.createElement('button')
  mini.id = 'minimap'
  mini.type = 'button'
  mini.hidden = true
  const miniCanvas = document.createElement('canvas')
  mini.append(miniCanvas)
  document.body.append(mini)

  const panel = document.createElement('div')
  panel.id = 'atlas'
  panel.hidden = true
  panel.setAttribute('role', 'dialog')
  const bar = document.createElement('div')
  bar.className = 'atlas-top'
  const tabs = document.createElement('div')
  tabs.className = 'atlas-tabs'
  const tabButton = (id, text) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.tab = id
    b.textContent = text
    b.addEventListener('click', () => show(id))
    tabs.append(b)
    return b
  }
  const regionTab = tabButton('region', '')
  const kingdomTab = tabButton('kingdom', '')
  const title = document.createElement('div')
  title.className = 'atlas-title'
  const closer = document.createElement('button')
  closer.type = 'button'
  closer.className = 'atlas-close'
  closer.addEventListener('click', () => close())
  bar.append(tabs, title, closer)
  const goal = document.createElement('div')
  goal.className = 'atlas-goal'
  const stage = document.createElement('div')
  stage.className = 'atlas-stage'
  const canvas = document.createElement('canvas')
  const legend = document.createElement('ul')
  legend.className = 'atlas-legend'
  legend.id = 'atlas-legend'
  // Con el dedo y el celular parado las referencias van plegadas: la ficha las abre.
  const narrow =
    globalThis.matchMedia && globalThis.matchMedia('(pointer: coarse) and (orientation: portrait)')
  const coarse = !!(globalThis.matchMedia && globalThis.matchMedia('(pointer: coarse)').matches)
  const legendKey = document.createElement('button')
  legendKey.type = 'button'
  legendKey.className = 'atlas-key'
  legendKey.textContent = '?'
  legendKey.setAttribute('aria-controls', 'atlas-legend')
  const foldLegend = (folded) => {
    const fold = !!folded && !!narrow && narrow.matches
    legend.hidden = fold
    legendKey.setAttribute('aria-expanded', String(!fold))
    legendKey.setAttribute('aria-pressed', String(!fold && !!narrow && narrow.matches))
  }
  legendKey.addEventListener('click', () => foldLegend(!legend.hidden))
  // Al girar el telefono: acostado se ven siempre, parado vuelven a plegarse.
  if (narrow && narrow.addEventListener) narrow.addEventListener('change', () => foldLegend(true))
  const hint = document.createElement('div')
  hint.className = 'atlas-hint'
  // Las piedras de viaje descubiertas, como botones (tocar una la elige), y la
  // barra que ofrece Viajar a la elegida.
  const ways = document.createElement('div')
  ways.className = 'atlas-ways'
  ways.hidden = true
  const pick = document.createElement('div')
  pick.className = 'atlas-pick'
  pick.hidden = true
  const pickWhat = document.createElement('div')
  pickWhat.className = 'what'
  const pickName = document.createElement('b')
  const pickNote = document.createElement('small')
  pickWhat.append(pickName, pickNote)
  const pickGo = document.createElement('button')
  pickGo.type = 'button'
  pickGo.className = 'go'
  pickGo.addEventListener('click', () => travelTo(selected))
  const pickClose = document.createElement('button')
  pickClose.type = 'button'
  pickClose.textContent = '×'
  pickClose.addEventListener('click', () => choose(null))
  pick.append(pickWhat, pickGo, pickClose)
  stage.append(canvas, legend, legendKey, hint, pick)
  panel.append(bar, goal, ways, stage)
  document.body.append(panel)
  // Los textos fijos, en el idioma de ahora: se rearman al abrir el mapa y al
  // volver a mostrar el minimapa (el idioma se cambia desde la pausa).
  function fillChrome() {
    mini.setAttribute('aria-label', L('Map (M)', 'Mapa (M)'))
    mini.title = L('Map (M)', 'Mapa (M)')
    panel.setAttribute('aria-label', L('Map', 'Mapa'))
    regionTab.textContent = L('Region', 'Region')
    kingdomTab.textContent = L('Kingdom', 'Reino')
    // Con el dedo no hay tecla M que nombrar.
    closer.textContent = coarse ? L('Close', 'Cerrar') : L('Close (M)', 'Cerrar (M)')
    legendKey.setAttribute('aria-label', L('Map key', 'Referencias'))
    pickClose.setAttribute('aria-label', L('Cancel', 'Cancelar'))
    hint.textContent = L(
      'Drag to move, wheel or pinch to zoom · Tap a waystone to travel · Tab switches · M or Esc closes',
      'Arrastra para mover, rueda o pellizco para el zoom · Toca una piedra para viajar · Tab cambia · M o Esc cierra'
    )
  }
  fillChrome()
  // Safari hace zoom de la pagina con un pellizco aunque el lienzo lo atienda.
  for (const name of ['gesturestart', 'gesturechange']) {
    panel.addEventListener(name, (event) => event.preventDefault())
  }

  let st = null
  let data = null
  // El mapa de la ultima vez: si cambia, el fondo y la vista se rearman.
  let shown = null
  let toWorld = null
  let fullAt = 0
  let base = null
  let baseFor = null
  let miniKey = ''
  let miniAt = 0
  let opened = false
  let tab = 'region'
  let fullDirty = true
  let fullKey = ''
  // La vista de la pestana Region: centro en metros y px por metro (null:
  // encuadrar el mapa entero la proxima vez).
  let cam = null
  // Abierto por la lista de piedras del juego (E en una piedra): al cerrarlo se
  // cierra la lista, y si el juego la cierra (se viajo), se cierra el mapa.
  let travelMode = false
  // La piedra elegida (id) y lo que dijo el juego si no se pudo viajar.
  let selected = null
  let refusal = ''
  // Donde quedo cada piedra dibujada en el lienzo grande, para los toques.
  let wayHits = []
  let waysKey = ''

  const dprNow = () => Math.min(MAX_DPR, devicePixelRatio || 1)
  const named = (id) => regionName(id, { L, tr, camps: (st && st.atlas && st.atlas.camps) || [] })

  // Las medidas de una celda en metros, con toWorld del mapa 3D.
  function grid() {
    const o = toWorld(0, 0)
    const e = toWorld(1, 0)
    const s = toWorld(0, 1)
    return { ox: o.x, oz: o.z, sx: e.x - o.x || 0.5, sz: s.z - o.z || 1 }
  }
  const cellToWorld = (g, x, y) => [g.ox + x * g.sx, g.oz + y * g.sz]

  // --- La niebla -------------------------------------------------------------

  // La niebla de esta region: null si no tiene; una vacia si todavia no se
  // entro (todo oscuro).
  const NO_FOG = { cols: 0, rows: 0, bits: new Uint8Array(0) }
  let fogFor = ''
  let fogNow = null
  function regionFog() {
    const info = st && st.atlas && st.atlas.fog
    if (!info) return null
    if (info.code !== fogFor || !fogNow) {
      fogFor = info.code
      fogNow = decodeFog(info.code) || NO_FOG
    }
    return fogNow
  }
  // El lado del bloque de niebla de esta region: Hiperborea usa bloques mas
  // grandes (lib/discovery.js BLOCKS).
  const blockOf = () => {
    const found = st && st.atlas && st.atlas.discovered
    if (!found) return 4
    const own = found.blocks && found.blocks[st.atlas.region]
    return own || found.block || 4
  }
  // Si la celda ya se vio (siempre, en una region sin niebla).
  function seen(x, y) {
    const fog = regionFog()
    if (!fog) return true
    const b = blockOf()
    return fogSeen(fog, Math.floor(x / b), Math.floor(y / b))
  }
  // Un lienzo de cols x rows bloques, up x up pixeles cada uno: oscuro donde no
  // se exploro. Se agranda con suavizado, asi el borde de la niebla no queda en
  // escalera; con bloques grandes (fogScale) el suavizado no pasa de un pixel y
  // no apaga el bloque entero de al lado.
  const layers = new Map()
  function fogLayer(code, cols, rows, up = 1) {
    const key = cols + 'x' + rows + 'x' + up + ':' + code
    let layer = layers.get(key)
    if (layer) return layer
    if (layers.size > 8) layers.clear()
    const fog = decodeFog(code) || NO_FOG
    layer = document.createElement('canvas')
    layer.width = cols * up
    layer.height = rows * up
    const g = layer.getContext('2d')
    const img = g.createImageData(layer.width, layer.height)
    const dark = parseInt(MARK.fog.slice(1), 16)
    for (let by = 0; by < rows; by++) {
      for (let bx = 0; bx < cols; bx++) {
        if (fogSeen(fog, bx, by)) continue
        for (let py = by * up; py < (by + 1) * up; py++) {
          for (let px = bx * up; px < (bx + 1) * up; px++) {
            const i = (py * layer.width + px) * 4
            img.data[i] = (dark >> 16) & 255
            img.data[i + 1] = (dark >> 8) & 255
            img.data[i + 2] = dark & 255
            img.data[i + 3] = Math.round(255 * FOG_ALPHA)
          }
        }
      }
    }
    g.putImageData(img, 0, 0)
    layers.set(key, layer)
    return layer
  }
  // La niebla encima del fondo de la region, en metros (como el fondo).
  function drawFog(g, d, g0, x0, y0, scale) {
    const info = st && st.atlas && st.atlas.fog
    if (!info) return
    const b = blockOf()
    const cols = Math.ceil(d.width / b)
    const rows = Math.ceil(d.height / b)
    g.save()
    g.imageSmoothingEnabled = true
    g.drawImage(
      fogLayer(info.code || '', cols, rows, fogScale(b)),
      x0,
      y0,
      cols * b * g0.sx * scale,
      rows * b * g0.sz * scale
    )
    g.restore()
  }

  // --- Las piedras de viaje --------------------------------------------------

  const waystones = () => (st && st.atlas && st.atlas.waystones) || []
  const stoneById = (id) => waystones().find((stone) => stone.id === id) || null
  const canTravel = () => typeof ctx.travel === 'function'

  // El dibujo del mapa en pantalla (pictureOf), armado una vez por mapa.
  let picture = null
  let pictureFor = null
  function pictureNow(d) {
    if (pictureFor !== d) {
      picture = pictureOf(d)
      pictureFor = d
    }
    return picture
  }

  // Un lienzo de width x height pixeles con el color de cada caracter de rows.
  const rgbCache = new Map()
  const rgb = (hex) => {
    let v = rgbCache.get(hex)
    if (!v) {
      const n = parseInt(hex.slice(1), 16)
      v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      rgbCache.set(hex, v)
    }
    return v
  }
  function paintRows(rows, tiles, d, width, height) {
    const c = document.createElement('canvas')
    c.width = Math.max(1, width)
    c.height = Math.max(1, height)
    const g = c.getContext('2d')
    const img = g.createImageData(c.width, c.height)
    for (let y = 0; y < height; y++) {
      const row = rows[y] || ''
      for (let x = 0; x < width; x++) {
        const ch = row[x]
        const [r, gg, b] = rgb(tileColor(tiles[ch], ch, d.kind, d.id))
        const i = (y * c.width + x) * 4
        img.data[i] = r
        img.data[i + 1] = gg
        img.data[i + 2] = b
        img.data[i + 3] = 255
      }
    }
    g.putImageData(img, 0, 0)
    return c
  }

  // La capa de fondo: un pixel por caracter del dibujo (una celda, o un bloque
  // de celdas en un mapa grande), una vez por mapa.
  function baseLayer(d) {
    if (baseFor === d && base) return base
    const p = pictureNow(d)
    base = paintRows(p.rows, p.tiles, d, p.rows[0].length, p.rows.length)
    baseFor = d
    return base
  }
  // El fondo entero, con la celda (0, 0) en (x0, y0) y scale px por metro.
  function drawBase(g, d, g0, x0, y0, scale) {
    const p = pictureNow(d)
    const layer = baseLayer(d)
    g.drawImage(
      layer,
      x0,
      y0,
      layer.width * p.step * g0.sx * scale,
      layer.height * p.step * g0.sz * scale
    )
    drawDetail(g, d, g0, x0, y0, scale)
  }

  // La ventana de detalle de un mapa grande (detailWindow) alrededor del heroe.
  let detail = null
  let detailWin = null
  let detailFor = null
  function drawDetail(g, d, g0, x0, y0, scale) {
    const p = pictureNow(d)
    if (!p || !p.detail || !st || !st.location) return
    const win = detailWindow(st.location, detailFor === d ? detailWin : null, d)
    if (win !== detailWin || detailFor !== d || !detail) {
      detail = paintRows(p.detail(win.x, win.y, win.w, win.h), p.tiles, d, win.w, win.h)
      detailWin = win
      detailFor = d
    }
    g.drawImage(
      detail,
      x0 + win.x * g0.sx * scale,
      y0 + win.y * g0.sz * scale,
      win.w * g0.sx * scale,
      win.h * g0.sz * scale
    )
  }

  function fit(c, cssW, cssH) {
    const dpr = dprNow()
    const w = Math.max(1, Math.round(cssW * dpr))
    const h = Math.max(1, Math.round(cssH * dpr))
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    const g = c.getContext('2d')
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    return g
  }

  // --- Las marcas ---------------------------------------------------------

  function dot(g, x, y, r, fill, edge = '#000') {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 1
    g.strokeStyle = edge
    g.stroke()
  }
  function diamond(g, x, y, r, fill) {
    g.beginPath()
    g.moveTo(x, y - r)
    g.lineTo(x + r, y)
    g.lineTo(x, y + r)
    g.lineTo(x - r, y)
    g.closePath()
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 1
    g.strokeStyle = '#000'
    g.stroke()
  }
  function tent(g, x, y, r, fill) {
    g.beginPath()
    g.moveTo(x, y - r)
    g.lineTo(x + r, y + r * 0.8)
    g.lineTo(x - r, y + r * 0.8)
    g.closePath()
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 1
    g.strokeStyle = '#000'
    g.stroke()
  }
  function star(g, x, y, r, fill) {
    g.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const rr = i % 2 ? r * 0.45 : r
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
    }
    g.closePath()
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 1.2
    g.strokeStyle = '#1a1409'
    g.stroke()
  }
  function arrow(g, x, y, angle, r, fill) {
    g.save()
    g.translate(x, y)
    g.rotate(angle)
    g.beginPath()
    g.moveTo(r, 0)
    g.lineTo(-r * 0.7, r * 0.65)
    g.lineTo(-r * 0.35, 0)
    g.lineTo(-r * 0.7, -r * 0.65)
    g.closePath()
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 1.2
    g.strokeStyle = '#000'
    g.stroke()
    g.restore()
  }
  // Una piedra de viaje: un circulo de runas con la piedra alta adentro.
  // Encendida si se descubrio; con un aro dorado si esta elegida.
  function rune(g, x, y, r, { known, here, picked }) {
    const color = known ? MARK.way : MARK.wayOff
    if (picked) {
      g.beginPath()
      g.arc(x, y, r * 1.9, 0, Math.PI * 2)
      g.lineWidth = 2.5
      g.strokeStyle = MARK.goal
      g.stroke()
    }
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = known ? 'rgba(8, 36, 44, 0.92)' : 'rgba(18, 18, 20, 0.85)'
    g.fill()
    g.lineWidth = here ? 2.6 : 1.6
    g.strokeStyle = color
    if (!known) g.setLineDash([2, 2])
    g.stroke()
    g.setLineDash([])
    g.beginPath()
    g.moveTo(x, y - r * 0.72)
    g.lineTo(x + r * 0.42, y)
    g.lineTo(x, y + r * 0.72)
    g.lineTo(x - r * 0.42, y)
    g.closePath()
    g.fillStyle = color
    g.fill()
  }

  // Adonde apunta el objetivo en este mapa: el objetivo si esta aca, si no el
  // proximo porton del camino. null si no hay nada que marcar.
  function aimOf(atlas) {
    if (!atlas || !atlas.target) return null
    const t = atlas.target
    if (t.region === atlas.region) {
      if (t.x === null || t.x === undefined) return null
      return { x: t.x, y: t.y, goal: true }
    }
    const next = atlas.route && atlas.route[0]
    return next ? { x: next.x, y: next.y, goal: false, to: next.to } : null
  }

  // Todo lo que va arriba del fondo, con project(x, y) de celdas a pantalla.
  // scale: el tamano de las marcas; labels: los nombres de los portones.
  function marks(g, d, place, { scale = 1, labels = false, ringPx = null, hits = null } = {}) {
    const atlas = st.atlas
    const aim = aimOf(atlas)
    const t = atlas.target
    // El anillo de los mosquitos.
    if (t && t.kind === 'ring' && t.region === atlas.region && ringPx) {
      const [x, y] = place(t.x, t.y)
      g.beginPath()
      g.arc(x, y, ringPx, 0, Math.PI * 2)
      g.lineWidth = 2
      g.setLineDash([6, 4])
      g.strokeStyle = MARK.goal
      g.stroke()
      g.setLineDash([])
    }
    const campOf = (id) => atlas.camps.find((c) => 'camp:' + c.id === id)
    // Los nombres ya escritos: uno que pisaria a otro (el portal del arribo y su
    // piedra estan pegados) baja una linea.
    const taken = []
    const label = (text, x, y) => {
      const w = g.measureText(text).width
      const h = 12 * scale
      let at = y
      while (taken.some((b) => x < b[2] && x + w > b[0] && at - h < b[3] && at + 3 > b[1])) {
        at += h + 2
      }
      taken.push([x, at - h, x + w, at + 3])
      g.strokeText(text, x, at)
      g.fillText(text, x, at)
    }
    const p = pictureNow(d)
    const always = (p && p.always) || []
    for (const exit of atlas.exits) {
      const next = aim && !aim.goal && aim.x === exit.x && aim.y === exit.y
      // Bajo la niebla no se ve el porton, salvo el proximo del camino y los que
      // se ven de todas partes (la torre de babel en Hiperborea).
      if (!next && !seen(exit.x, exit.y) && !always.includes(exit.to)) continue
      const [x, y] = place(exit.x, exit.y)
      const camp = exit.to.startsWith('camp:') ? campOf(exit.to) : null
      if (camp) tent(g, x, y, 5 * scale, camp.cleared ? MARK.cleared : MARK.camp)
      else diamond(g, x, y, (next ? 6 : 4.5) * scale, next ? MARK.next : MARK.exit)
      if (labels) {
        g.font = `${Math.round(11 * scale)}px ui-monospace, monospace`
        g.fillStyle = next ? MARK.next : '#efe6cc'
        g.strokeStyle = 'rgba(0,0,0,.85)'
        g.lineWidth = 3
        const text = (camp ? '' : '→ ') + named(exit.to)
        label(text, x + 8 * scale, y + 4 * scale)
      }
    }
    for (const shop of d.shops || []) {
      const [x, y] = place(shop.x, shop.y)
      dot(g, x, y, 2.5 * scale, MARK.shop)
    }
    for (const foe of st.foes || []) {
      if (!seen(foe.x, foe.y)) continue
      const [x, y] = place(foe.x, foe.y)
      dot(g, x, y, 2 * scale, MARK.foe, 'rgba(0,0,0,.6)')
    }
    // Las piedras de viaje de esta region. Una sin descubrir bajo la niebla no se
    // ve; en RUNA y NOX, sin niebla, se ve apagada.
    for (const stone of waystones()) {
      if (stone.region !== atlas.region) continue
      if (!stone.known && !seen(stone.x, stone.y)) continue
      const [x, y] = place(stone.x, stone.y)
      rune(g, x, y, 5.5 * scale, { ...stone, picked: stone.id === selected })
      if (hits) hits.push({ id: stone.id, x, y })
      if (labels && stone.known) {
        g.font = `${Math.round(11 * scale)}px ui-monospace, monospace`
        g.fillStyle = '#d8faff'
        g.strokeStyle = 'rgba(0,0,0,.85)'
        g.lineWidth = 3
        label(tr(stone.name), x + 9 * scale, y - 6 * scale)
      }
    }
    if (st.boss && !st.boss.defeated) {
      const [x, y] = place(st.boss.x, st.boss.y)
      dot(g, x, y, 5 * scale, MARK.boss)
    }
    for (const peer of st.players || []) {
      const [x, y] = place(peer.x, peer.y)
      dot(g, x, y, 3 * scale, MARK.player)
    }
    if (aim && aim.goal) {
      const [x, y] = place(aim.x, aim.y)
      star(g, x, y, 7 * scale, MARK.goal)
    }
    return aim
  }

  // --- El minimapa ---------------------------------------------------------

  // El ancho del minimapa lo pone el CSS y casi nunca cambia. Preguntarlo en cada
  // cuadro obliga al navegador a acomodar la pagina en medio del dibujo: lo avisa
  // el observador cuando cambia (al aparecer, al girar el telefono).
  let miniWide = 0
  if (globalThis.ResizeObserver) {
    new globalThis.ResizeObserver(() => {
      miniWide = mini.clientWidth
    }).observe(mini)
  }

  function paintMini(now) {
    if (now - miniAt < MINI_MS) return
    const size = miniWide || (miniWide = mini.clientWidth) || 132
    const view = ctx.view()
    const g0 = grid()
    const hero = view.heroAt || {
      x: cellToWorld(g0, st.location.x, st.location.y)[0],
      z: cellToWorld(g0, st.location.x, st.location.y)[1]
    }
    const yaw = view.yaw || 0
    const foes = (st.foes || []).reduce((sum, f) => sum + f.x * 31 + f.y * 7 + 1, 0)
    const peers = (st.players || []).reduce((sum, p) => sum + p.x * 31 + p.y * 7 + 1, 0)
    const atlas = st.atlas
    const key = [
      size,
      dprNow(),
      Math.round(hero.x * 8),
      Math.round(hero.z * 8),
      Math.round(yaw * 90),
      Math.round((view.facing || 0) * 20),
      foes,
      peers,
      st.boss ? `${st.boss.x},${st.boss.y}` : '',
      JSON.stringify(atlas.target),
      atlas.route && atlas.route[0] ? atlas.route[0].to : '',
      atlas.camps.map((c) => (c.cleared ? 1 : 0)).join(''),
      atlas.discovered ? atlas.discovered.revision : 0,
      data.id
    ].join('|')
    if (key === miniKey) return
    miniKey = key
    miniAt = now
    const g = fit(miniCanvas, size, size)
    const r = size / 2
    const k = r / MINI_RADIUS
    g.clearRect(0, 0, size, size)
    g.save()
    g.beginPath()
    g.arc(r, r, r, 0, Math.PI * 2)
    g.clip()
    g.fillStyle = '#0d0d0f'
    g.fillRect(0, 0, size, size)
    // El fondo, girado con la camara.
    g.save()
    g.translate(r, r)
    g.rotate(-yaw)
    g.scale(k, k)
    g.translate(-hero.x, -hero.z)
    g.imageSmoothingEnabled = false
    g.globalAlpha = 0.92
    drawBase(g, data, g0, g0.ox - g0.sx / 2, g0.oz - g0.sz / 2, 1)
    g.globalAlpha = 1
    drawFog(g, data, g0, g0.ox - g0.sx / 2, g0.oz - g0.sz / 2, 1)
    g.restore()
    const tf = viewTransform({ cx: hero.x, cz: hero.z, k, yaw, ox: r, oy: r })
    const place = (x, y) => tf.project(...cellToWorld(g0, x, y))
    const t = atlas.target
    const aim = marks(g, data, place, {
      scale: size < 120 ? 0.85 : 1,
      ringPx: t && t.radius ? t.radius * g0.sx * k : null
    })
    g.restore()
    // El borde: el norte y, si el objetivo queda afuera, una flecha hacia el.
    const rim = (px, py) => {
      const dx = px - r
      const dy = py - r
      const len = Math.hypot(dx, dy) || 1
      return {
        a: Math.atan2(dy, dx),
        out: len > r - 8,
        x: r + (dx / len) * (r - 9),
        y: r + (dy / len) * (r - 9)
      }
    }
    const north = tf.project(hero.x, hero.z - 1000)
    const n = rim(north[0], north[1])
    g.font = 'bold 10px ui-monospace, monospace'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#000'
    g.fillText('N', n.x + 1, n.y + 1)
    g.fillStyle = '#f0d27a'
    g.fillText('N', n.x, n.y)
    if (aim) {
      const [px, py] = place(aim.x, aim.y)
      const e = rim(px, py)
      if (e.out) arrow(g, e.x, e.y, e.a, 7, aim.goal ? MARK.goal : MARK.next)
    } else if (t && t.kind === 'ring' && t.region === atlas.region) {
      const [px, py] = place(t.x, t.y)
      const e = rim(px, py)
      const inside = Math.hypot(px - r, py - r) < t.radius * g0.sx * k
      if (e.out && !inside) arrow(g, e.x, e.y, e.a, 7, MARK.goal)
    }
    // El heroe en el centro, mirando a donde mira.
    const f = view.facing
    const fa =
      f === null || f === undefined
        ? -Math.PI / 2
        : (() => {
            const [fx, fy] = tf.project(hero.x + Math.sin(f), hero.z + Math.cos(f))
            return Math.atan2(fy - r, fx - r)
          })()
    arrow(g, r, r, fa, 7, MARK.hero)
  }

  // --- El mapa grande -------------------------------------------------------

  function regionView(cssW, cssH) {
    const g0 = grid()
    const W = data.width * g0.sx
    const H = data.height * g0.sz
    const fitK = Math.min(cssW / W, cssH / H) * 0.94
    const p = pictureNow(data)
    if (!cam && p && p.step > 1 && st && st.location) {
      // Un mapa grande (Hiperborea): entero se veria una mancha; empieza
      // acercado sobre el heroe y se aleja con la rueda o el pellizco.
      const [hx, hz] = cellToWorld(g0, st.location.x, st.location.y)
      cam = { cx: hx, cz: hz, k: fitK * BIG_ZOOM }
    }
    if (!cam) {
      cam = { cx: g0.ox - g0.sx / 2 + W / 2, cz: g0.oz - g0.sz / 2 + H / 2, k: fitK }
    }
    cam.min = fitK * 0.6
    cam.max = Math.max(fitK * 14, 40)
    return { g0, W, H }
  }

  // Cuanto crecen los textos en esta pantalla (--hud, tripo-heroe.html).
  const bigger = () => Number(globalThis.getComputedStyle(stage).getPropertyValue('--hud')) || 1

  function paintRegion() {
    const big = bigger()
    const rect = stage.getBoundingClientRect()
    const g = fit(canvas, rect.width, rect.height)
    g.clearRect(0, 0, rect.width, rect.height)
    wayHits = []
    if (!data || !st || !st.atlas || st.atlas.region !== data.id) {
      g.fillStyle = '#7a7a72'
      g.font = '14px ui-monospace, monospace'
      g.textAlign = 'center'
      g.fillText(L('No map here', 'Aca no hay mapa'), rect.width / 2, rect.height / 2)
      return
    }
    const { g0 } = regionView(rect.width, rect.height)
    const tf = viewTransform({
      cx: cam.cx,
      cz: cam.cz,
      k: cam.k,
      ox: rect.width / 2,
      oy: rect.height / 2
    })
    const [x0, y0] = tf.project(g0.ox - g0.sx / 2, g0.oz - g0.sz / 2)
    g.imageSmoothingEnabled = false
    drawBase(g, data, g0, x0, y0, cam.k)
    drawFog(g, data, g0, x0, y0, cam.k)
    g.strokeStyle = '#3a3a36'
    g.lineWidth = 1
    g.strokeRect(x0, y0, data.width * g0.sx * cam.k, data.height * g0.sz * cam.k)
    const place = (x, y) => tf.project(...cellToWorld(g0, x, y))
    const view = ctx.view()
    const hero = view.heroAt
      ? tf.project(view.heroAt.x, view.heroAt.z)
      : place(st.location.x, st.location.y)
    const t = st.atlas.target
    const aim = aimOf(st.atlas)
    // El camino: del heroe al objetivo o al proximo porton.
    if (aim) {
      const [ax, ay] = place(aim.x, aim.y)
      g.beginPath()
      g.moveTo(hero[0], hero[1])
      g.lineTo(ax, ay)
      g.setLineDash([8, 6])
      g.lineWidth = 2.5
      g.strokeStyle = aim.goal ? MARK.goal : MARK.next
      g.stroke()
      g.setLineDash([])
    }
    marks(g, data, place, {
      scale: 1.2 * big,
      labels: true,
      ringPx: t && t.radius ? t.radius * g0.sx * cam.k : null,
      hits: wayHits
    })
    const f = view.facing
    let fa = -Math.PI / 2
    if (f !== null && f !== undefined && view.heroAt) {
      const [fx, fy] = tf.project(view.heroAt.x + Math.sin(f), view.heroAt.z + Math.cos(f))
      fa = Math.atan2(fy - hero[1], fx - hero[0])
    }
    arrow(g, hero[0], hero[1], fa, 9 * big, MARK.hero)
  }

  function paintKingdom() {
    const big = bigger()
    const rect = stage.getBoundingClientRect()
    const g = fit(canvas, rect.width, rect.height)
    g.clearRect(0, 0, rect.width, rect.height)
    wayHits = []
    const atlas = st && st.atlas
    if (!atlas) return
    const found = atlas.discovered || { fog: {}, foggy: [], block: 4 }
    // Una region con niebla donde todavia no se entro: la caja queda apagada.
    const unexplored = (id) => (found.foggy || []).includes(id) && !(found.fog || {})[id]
    const pad = 16
    const legendRoom = rect.width < rect.height ? 70 : 0
    const k = Math.min(
      (rect.width - pad * 2) / KINGDOM.width,
      (rect.height - pad * 2 - legendRoom) / KINGDOM.height
    )
    const ox = (rect.width - KINGDOM.width * k) / 2
    const oy = pad + (rect.height - pad * 2 - legendRoom - KINGDOM.height * k) / 2
    const P = (x, y) => [ox + x * k, oy + y * k]
    const camps = atlas.camps
    const box = (id) => kingdomBox(id, camps)
    const center = (b) => P(b.x + b.w / 2, b.y + b.h / 2)
    const onRoute = new Set((atlas.route || []).flatMap((hop) => [hop.region, hop.to]))
    // Donde toca la linea de un porton en su region: en la pradera, la celda del
    // porton; en las otras, el centro de la caja.
    const anchor = (id, gate) => {
      if (id === 'field' && gate) return P(...Object.values(meadowPoint(gate.x, gate.y)))
      const b = box(id)
      return b ? center(b) : null
    }
    const seen = new Set()
    for (const link of atlas.links) {
      const pair = [link.from, link.to].sort().join('>')
      if (seen.has(pair)) continue
      seen.add(pair)
      // La celda del porton en la pradera, de cualquiera de las dos puntas.
      const meadowGate =
        link.from === 'field'
          ? link
          : atlas.links.find((l) => l.from === 'field' && l.to === link.from) || null
      const a = anchor(link.from, link.from === 'field' ? link : null)
      const b = anchor(link.to, link.to === 'field' ? meadowGate : null)
      if (!a || !b) continue
      const hot = onRoute.has(link.from) && onRoute.has(link.to)
      g.beginPath()
      g.moveTo(a[0], a[1])
      g.lineTo(b[0], b[1])
      g.lineWidth = hot ? 3 : 1.5
      g.strokeStyle = hot ? MARK.next : 'rgba(216, 180, 80, 0.45)'
      if (hot) g.setLineDash([7, 5])
      g.stroke()
      g.setLineDash([])
    }
    const ids = [...Object.keys(KINGDOM.boxes), ...camps.map((c) => 'camp:' + c.id)]
    const fontPx = Math.max(10, Math.min(14 * big, k * 2.2))
    for (const id of ids) {
      const b = box(id)
      if (!b) continue
      const [x, y] = P(b.x, b.y)
      const w = b.w * k
      const h = b.h * k
      const here = id === atlas.region
      const camp = b.camp ? camps.find((c) => 'camp:' + c.id === id) : null
      g.fillStyle =
        id === 'field'
          ? 'rgba(76, 112, 56, 0.35)'
          : camp
            ? camp.cleared
              ? CAMP_BOX.cleared
              : CAMP_BOX.camp
            : 'rgba(24, 22, 18, 0.92)'
      g.fillRect(x, y, w, h)
      const dark = !camp && unexplored(id)
      if (dark) {
        g.fillStyle = 'rgba(9, 9, 12, 0.8)'
        g.fillRect(x, y, w, h)
        g.setLineDash([4, 3])
      }
      g.lineWidth = here ? 3 : 1.2
      g.strokeStyle = here ? MARK.hero : onRoute.has(id) ? MARK.next : '#6a5a3a'
      g.strokeRect(x, y, w, h)
      g.setLineDash([])
    }
    // La niebla de la pradera, bloque por bloque, dentro de su caja.
    {
      const m = KINGDOM.meadow
      const b = found.block || 4
      const cols = Math.ceil(m.cols / b)
      const rows = Math.ceil(m.rows / b)
      const layer = fogLayer((found.fog || {}).field || '', cols, rows)
      const [mx, my] = P(m.x, m.y)
      g.save()
      g.beginPath()
      g.rect(mx, my, m.w * k, m.h * k)
      g.clip()
      g.imageSmoothingEnabled = true
      g.globalAlpha = 0.85
      g.drawImage(layer, mx, my, ((cols * b) / m.cols) * m.w * k, ((rows * b) / m.rows) * m.h * k)
      g.restore()
    }
    // Lo que hay adentro de la pradera: la cripta y el portal, como en el juego.
    // Van antes de los nombres para no taparlos.
    const inMeadow = atlas.links.filter((l) => l.from === 'field')
    const gatePoints = []
    for (const gate of inMeadow) {
      if (gate.to.startsWith('camp:')) continue
      const [x, y] = P(...Object.values(meadowPoint(gate.x, gate.y)))
      gatePoints.push([x, y])
      diamond(g, x, y, 5, onRoute.has(gate.to) ? MARK.next : MARK.exit)
    }
    // Si un porton cae donde iria el nombre (x0..x1, y0..y1), el nombre se corre.
    const hitsGate = (x0, y0, x1, y1) =>
      gatePoints.some(([gx, gy]) => gx >= x0 - 6 && gx <= x1 + 6 && gy >= y0 - 6 && gy <= y1 + 6)
    for (const id of ids) {
      const b = box(id)
      if (!b) continue
      const [x, y] = P(b.x, b.y)
      const w = b.w * k
      const h = b.h * k
      const here = id === atlas.region
      const camp = b.camp ? camps.find((c) => 'camp:' + c.id === id) : null
      g.font = `${fontPx}px ui-monospace, monospace`
      g.textAlign = 'center'
      g.textBaseline = id === 'field' ? 'top' : 'middle'
      g.fillStyle = here ? MARK.hero : '#efe6cc'
      const label = named(id)
      const ly = id === 'field' ? y + 4 : y + h / 2
      if (camp) {
        // Abajo de su caja, o arriba si ahi abajo hay un porton.
        const small = Math.max(9, fontPx - 2)
        g.font = `${small}px ui-monospace, monospace`
        const half = g.measureText(label).width / 2
        const below = !hitsGate(x + w / 2 - half, y + h, x + w / 2 + half, y + h + small + 2)
        g.textBaseline = below ? 'top' : 'bottom'
        g.fillText(label, x + w / 2, below ? y + h + 2 : y - 2)
      } else if (id !== 'field' && g.measureText(label).width > w - 4) {
        // Una caja angosta (el Coliseo): el nombre va abajo, alineado con la
        // caja y sobre un fondo, por si pisa el borde de la caja de al lado.
        const small = Math.max(9, fontPx - 2)
        g.font = `${small}px ui-monospace, monospace`
        g.textAlign = 'left'
        g.textBaseline = 'top'
        const tw = g.measureText(label).width
        const lx = Math.max(2, Math.min(x, rect.width - tw - 2))
        g.fillStyle = 'rgba(8, 8, 10, 0.85)'
        g.fillRect(lx - 2, y + h + 1, tw + 4, small + 3)
        g.fillStyle = here ? MARK.hero : '#efe6cc'
        g.fillText(label, lx, y + h + 2)
        g.textAlign = 'center'
      } else g.fillText(label, x + w / 2, ly)
      const count = atlas.players[id] || 0
      if (count) {
        dot(g, x + w - 2, y + 2, 8, MARK.player)
        g.fillStyle = '#04121e'
        g.font = 'bold 10px ui-monospace, monospace'
        g.textBaseline = 'middle'
        g.fillText(String(count), x + w - 2, y + 2.5)
      }
    }
    // Las piedras de viaje: las de la pradera donde estan, las de RUNA y NOX en
    // su lugar dentro de la caja. Una sin descubrir bajo la niebla no se ve.
    const meadowFog = decodeFog((found.fog || {}).field) || NO_FOG
    const b0 = found.block || 4
    for (const stone of waystones()) {
      let at = null
      if (stone.region === 'field') {
        if (
          !stone.known &&
          !fogSeen(meadowFog, Math.floor(stone.x / b0), Math.floor(stone.y / b0))
        ) {
          continue
        }
        at = P(...Object.values(meadowPoint(stone.x, stone.y)))
      } else {
        const sb = box(stone.region)
        if (!sb) continue
        at = P(sb.x + stone.u * sb.w, sb.y + stone.v * sb.h)
      }
      rune(g, at[0], at[1], 6.5 * big, { ...stone, picked: stone.id === selected })
      wayHits.push({ id: stone.id, x: at[0], y: at[1] })
    }
    // El heroe en su region y el objetivo.
    const hereBox = box(atlas.region)
    if (hereBox) {
      // En su caja, en la esquina (el centro es del nombre); en la pradera, donde esta.
      let at = P(hereBox.x + 2.2, hereBox.y + 2.2)
      if (atlas.region === 'field' && st.location) {
        at = P(...Object.values(meadowPoint(st.location.x, st.location.y)))
      }
      dot(g, at[0], at[1], 6, MARK.hero)
    }
    const t = atlas.target
    if (t) {
      let at = null
      if (t.region === 'field' && t.x !== null) at = P(...Object.values(meadowPoint(t.x, t.y)))
      else if (box(t.region)) {
        // En la esquina de arriba a la derecha de su caja: el centro es del nombre.
        const b = box(t.region)
        at = P(b.x + b.w, b.y)
      }
      if (at) star(g, at[0], at[1], 10, MARK.goal)
    }
  }

  function fillLegend() {
    const items =
      tab === 'region'
        ? [
            ['hero', L('You', 'Vos')],
            ['goal', L('Goal', 'Objetivo'), 'star'],
            ['next', L('Next gate', 'Proximo porton'), 'sq'],
            ['exit', L('Gate', 'Porton'), 'sq'],
            ['shop', L('Door, shop', 'Puerta, tienda')],
            ['camp', L('Camp', 'Campamento'), 'tri'],
            ['cleared', L('Cleared camp', 'Campamento despejado'), 'tri'],
            ['foe', L('Monster', 'Monstruo')],
            ['player', L('Player', 'Jugador')],
            ['way', L('Waystone', 'Piedra de viaje')],
            ['wayOff', L('Waystone, not found', 'Piedra sin descubrir')]
          ]
        : [
            ['hero', L('You are here', 'Estas aca')],
            ['goal', L('Goal', 'Objetivo'), 'star'],
            ['next', L('Route', 'Camino')],
            ['player', L('Players in the region', 'Jugadores en la region')],
            ['camp', L('Camp', 'Campamento'), 'box', CAMP_BOX.camp],
            ['cleared', L('Cleared camp', 'Campamento despejado'), 'box', CAMP_BOX.cleared],
            ['way', L('Waystone', 'Piedra de viaje')],
            ['fog', L('Unexplored', 'Sin explorar'), 'box', '#26262c']
          ]
    legend.replaceChildren(
      ...items.map(([mark, text, square, color]) => {
        const li = document.createElement('li')
        const i = document.createElement('i')
        i.style.background = color || MARK[mark]
        if (square) i.className = square
        li.append(i, text)
        return li
      })
    )
  }

  function fillHeader() {
    const atlas = st && st.atlas
    const here = atlas ? named(atlas.region) : ''
    title.textContent = travelMode ? L('Travel', 'Viajar') + ' · ' + here : here
    if (!atlas || !atlas.target) {
      goal.textContent = ''
      return
    }
    const camps = atlas.camps
    const text = goalText(atlas.target, { L, tr, camps })
    const next = atlas.route && atlas.route[0]
    goal.replaceChildren()
    const b = document.createElement('b')
    b.textContent = '★ ' + text
    goal.append(b)
    if (next) {
      const to = regionName(next.to, { L, tr, camps })
      goal.append(' · ' + L('Next: the gate to ', 'Siguiente: el porton a ') + to)
    } else if (atlas.target.region === atlas.region) goal.append(' · ' + L('It is here', 'Es aca'))
  }

  // --- Elegir una piedra y viajar ------------------------------------------

  function choose(id) {
    selected = id && stoneById(id) ? id : null
    refusal = ''
    fillPick()
    fillWays()
    fullDirty = true
  }

  // La barra de la piedra elegida: su nombre, si se puede viajar (o por que no)
  // y el boton Viajar.
  function fillPick() {
    const stone = selected ? stoneById(selected) : null
    pick.hidden = !stone || !opened
    if (!stone) return
    const travel = (st && st.atlas && st.atlas.travel) || {}
    let note = ''
    let can = canTravel()
    if (!stone.known) {
      note = L('Not found yet: walk to it first', 'Sin descubrir: primero hay que llegar caminando')
      can = false
    } else if (stone.here) {
      note = L('You are here', 'Estas aca')
      can = false
    } else if (refusal) {
      note = refusal
      can = false
    } else if (travel.blocked) {
      note = tr(travel.text)
      can = false
    } else if (travel.fee > 0) {
      note = L(`Costs ${travel.fee} gold`, `Cuesta ${travel.fee} de oro`)
    } else note = L('Free fast travel', 'Viaje rapido gratis')
    if (pickName.textContent !== tr(stone.name)) pickName.textContent = tr(stone.name)
    if (pickNote.textContent !== note) pickNote.textContent = note
    pickGo.textContent = L('Travel', 'Viajar')
    pickGo.disabled = !can
    pickGo.hidden = !canTravel() || !stone.known
  }

  // Viajar a la piedra id con las reglas del juego; si no se puede, la barra
  // dice por que.
  function travelTo(id) {
    if (!id || !canTravel()) return false
    const result = ctx.travel(id) || { ok: false, text: '' }
    if (result.ok) {
      close()
      return true
    }
    refusal = result.text || L('You cannot travel now', 'Ahora no se puede viajar')
    fillPick()
    return false
  }

  // Los botones de las piedras descubiertas, para elegir sin apuntar en el mapa.
  function fillWays() {
    const list = canTravel() ? waystones().filter((stone) => stone.known) : []
    const key = [
      L('en', 'es'),
      list.map((stone) => stone.id + (stone.here ? '*' : '')).join(','),
      selected
    ].join('|')
    if (key === waysKey) return
    waysKey = key
    ways.hidden = !list.length
    const label = document.createElement('span')
    label.textContent = L('Waystones:', 'Piedras:')
    ways.replaceChildren(
      label,
      ...list.map((stone) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.dataset.way = stone.id
        b.textContent = tr(stone.name) + (stone.here ? ' · ' + L('here', 'aca') : '')
        if (stone.id === selected) b.classList.add('sel')
        if (stone.here) b.classList.add('here')
        b.addEventListener('click', () => {
          choose(stone.id)
          // Una piedra de otra region se ve en la pestana Reino.
          if (tab === 'region' && (!data || stone.region !== data.id)) show('kingdom')
        })
        return b
      })
    )
  }

  // Un toque en el lienzo (sin arrastrar): la piedra mas cercana a HIT_PX o
  // menos se elige; lejos de todas, se suelta la elegida.
  function tapAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect()
    const x = clientX - r.left
    const y = clientY - r.top
    let best = null
    let bestD = HIT_PX
    for (const hit of wayHits) {
      const d = Math.hypot(hit.x - x, hit.y - y)
      if (d <= bestD) {
        best = hit
        bestD = d
      }
    }
    choose(best ? best.id : null)
    return best ? best.id : null
  }

  function paintFull() {
    if (!opened) return
    if (tab === 'region') paintRegion()
    else paintKingdom()
  }

  function show(which) {
    tab = which === 'kingdom' ? 'kingdom' : 'region'
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.tab === tab))
    fillLegend()
    fullDirty = true
  }

  function open(which = tab, travel = false) {
    if (opened) {
      if (travel) travelMode = true
      return show(which)
    }
    opened = true
    travelMode = !!travel
    panel.hidden = false
    cam = null
    fullKey = ''
    waysKey = ''
    selected = null
    refusal = ''
    fillChrome()
    foldLegend(true)
    show(which)
    fillHeader()
    fillWays()
    fillPick()
    if (ctx.onOpen) ctx.onOpen()
  }

  function close() {
    if (!opened) return false
    opened = false
    panel.hidden = true
    pointers.clear()
    downAt.clear()
    selected = null
    pick.hidden = true
    // Abierto por la lista del juego: cerrar el mapa la cierra.
    if (travelMode && ctx.closeTravel) ctx.closeTravel()
    travelMode = false
    if (ctx.onClose) ctx.onClose()
    return true
  }

  // --- Arrastrar, pellizcar y la rueda ------------------------------------

  const pointers = new Map()
  // Donde empezo cada dedo: si se suelta casi en el mismo lugar es un toque.
  const downAt = new Map()
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    downAt.set(event.pointerId, { x: event.clientX, y: event.clientY, many: pointers.size > 0 })
    // Un puntero que ya no existe no se captura: igual cuenta para arrastrar.
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // sin captura
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  })
  canvas.addEventListener('pointermove', (event) => {
    const was = pointers.get(event.pointerId)
    if (!was || tab !== 'region' || !cam) return
    const before = [...pointers.values()].map((p) => ({ ...p }))
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const after = [...pointers.values()]
    if (after.length >= 2) {
      const step = pinchStep(before.slice(0, 2), after.slice(0, 2), cam.k, {
        min: cam.min,
        max: cam.max
      })
      zoomAt(step.k, step.from, step.to)
    } else {
      cam.cx -= (event.clientX - was.x) / cam.k
      cam.cz -= (event.clientY - was.y) / cam.k
    }
    fullDirty = true
  })
  const lift = (event) => {
    pointers.delete(event.pointerId)
    downAt.delete(event.pointerId)
  }
  canvas.addEventListener('pointerup', (event) => {
    const start = downAt.get(event.pointerId)
    const alone = pointers.size <= 1
    lift(event)
    if (!start || start.many || !alone) return
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return
    tapAt(event.clientX, event.clientY)
  })
  canvas.addEventListener('pointercancel', lift)
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      if (tab !== 'region' || !cam) return
      const at = { x: event.clientX, y: event.clientY }
      const k = Math.min(cam.max, Math.max(cam.min, cam.k * Math.exp(-event.deltaY * 0.0015)))
      zoomAt(k, at, at)
      fullDirty = true
    },
    { passive: false }
  )
  // El punto `from` de la pantalla (antes) queda en `to` (despues) con el zoom k.
  function zoomAt(k, from, to) {
    const r = canvas.getBoundingClientRect()
    const before = viewTransform({
      cx: cam.cx,
      cz: cam.cz,
      k: cam.k,
      ox: r.left + r.width / 2,
      oy: r.top + r.height / 2
    })
    const [mx, mz] = before.unproject(from.x, from.y)
    cam.k = k
    // Que (mx, mz) caiga en `to`.
    cam.cx = mx - (to.x - (r.left + r.width / 2)) / k
    cam.cz = mz - (to.y - (r.top + r.height / 2)) / k
  }

  mini.addEventListener('pointerdown', (event) => {
    // El toque es del minimapa: ni el stick ni la camara lo reciben.
    event.stopPropagation()
  })
  mini.addEventListener('click', (event) => {
    event.stopPropagation()
    open('region')
  })

  // --- Lo que llama la pagina ----------------------------------------------

  function frame(state, mapData, mapToWorld, hidden) {
    toWorld = mapToWorld
    st = state
    data =
      mapData &&
      toWorld &&
      state &&
      state.atlas &&
      state.atlas.region === mapData.id &&
      // Hiperborea y los pisos de babel no traen filas: traen su dibujo
      // (data.picture, de hiperborea-3d.js atlasPicture).
      ((mapData.rows && mapData.rows.length) || mapData.picture)
        ? mapData
        : null
    // Un dibujo que no se pudo armar: sin minimapa, como un mapa sin filas.
    if (data && !pictureNow(data)) data = null
    if (data !== shown) {
      shown = data
      base = null
      baseFor = null
      detail = null
      detailWin = null
      detailFor = null
      miniKey = ''
      cam = null
    }
    // La lista de piedras del juego (E en una piedra, o M en la pantalla de
    // texto) se muestra aca, en la pestana Reino.
    const travel = state && state.atlas && state.atlas.travel
    // Una region sin caja en la pestana Reino (Hiperborea) la muestra en la suya.
    if (travel && travel.open && canTravel() && !state.duel && !opened) {
      const camps = state.atlas.camps || []
      open(kingdomBox(state.atlas.region, camps) || !data ? 'kingdom' : 'region', true)
    }
    const showMini = !!data && !hidden && !opened
    if (mini.hidden === showMini) {
      mini.hidden = !showMini
      if (showMini) fillChrome()
    }
    const now = performance.now()
    if (showMini) paintMini(now)
    if (opened) {
      // Un duelo que empieza o un menu que aparece (un desafio que llega) lo
      // cierran: el mapa no tapa la pelea ni se traga las teclas. La lista de
      // piedras es la excepcion: es este mismo mapa.
      if (
        !state ||
        state.title ||
        !state.atlas ||
        state.duel ||
        (state.overlay && state.overlay !== 'travel')
      ) {
        close()
        return
      }
      // El juego cerro su lista (se viajo o se cerro con Esc): el mapa tambien.
      if (travelMode && !(travel && travel.open)) {
        close()
        return
      }
      const view = ctx.view()
      const key = [
        tab,
        stage.clientWidth,
        stage.clientHeight,
        data ? data.id : '',
        Math.round(((view.heroAt && view.heroAt.x) || 0) * 4),
        Math.round(((view.heroAt && view.heroAt.z) || 0) * 4),
        JSON.stringify(state.atlas.target),
        JSON.stringify(state.atlas.players),
        (state.foes || []).length,
        state.atlas.discovered ? state.atlas.discovered.revision : 0,
        travel ? travel.blocked : '',
        (state.atlas.waystones || []).map((stone) => (stone.here ? 1 : 0)).join('')
      ].join('|')
      if (key !== fullKey && now - fullAt >= MINI_MS) {
        fullKey = key
        fullAt = now
        fillHeader()
        fillWays()
        fillPick()
        fullDirty = true
      }
      if (fullDirty) {
        fullDirty = false
        paintFull()
      }
    }
  }

  /**
   * Las teclas mientras se juega: M abre o cierra (si se puede abrir), y con el
   * mapa abierto Esc lo cierra, Tab cambia de pestana, las flechas mueven y + o
   * - hacen zoom; ninguna llega al juego. Devuelve si la tecla fue del mapa.
   */
  function key(event, down, canOpen) {
    const k = event.key.length === 1 ? event.key.toLowerCase() : event.key
    if (!opened) {
      if (k === 'm' && canOpen && st && st.atlas) {
        if (down && !event.repeat) open('region')
        event.preventDefault()
        return true
      }
      return false
    }
    event.preventDefault()
    if (!down) return true
    if (k === 'm' || k === 'Escape') close()
    else if (k === 'Tab') show(tab === 'region' ? 'kingdom' : 'region')
    else if (k === 'Enter' && selected) travelTo(selected)
    else if (cam && tab === 'region') {
      const step = 60 / cam.k
      const pan = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
        a: [-step, 0],
        d: [step, 0],
        w: [0, -step],
        s: [0, step]
      }[k]
      if (pan) {
        cam.cx += pan[0]
        cam.cz += pan[1]
      } else if (k === '+' || k === '=') cam.k = Math.min(cam.max, cam.k * 1.25)
      else if (k === '-') cam.k = Math.max(cam.min, cam.k / 1.25)
      fullDirty = true
    }
    return true
  }

  return {
    frame,
    key,
    open,
    close,
    isOpen: () => opened,
    // Si la pagina deja que el mapa muestre la pantalla del juego (la lista de
    // piedras de viaje), en vez de la pantalla de texto.
    handles: (state) =>
      !!(state && state.overlay === 'travel' && state.atlas && canTravel() && !state.duel),
    // Para las pruebas en el navegador (window.runaPage).
    debug: () => ({
      open: opened,
      tab,
      mini: !mini.hidden,
      region: st && st.atlas ? st.atlas.region : null,
      zoom: cam ? cam.k : null,
      travel: travelMode,
      selected,
      refusal,
      ways: ways.hidden ? 0 : ways.querySelectorAll('button').length,
      // Donde quedo cada piedra en el lienzo (px de la pantalla), para tocarla.
      hits: (() => {
        const r = canvas.getBoundingClientRect()
        return wayHits.map((hit) => ({ id: hit.id, x: r.left + hit.x, y: r.top + hit.y }))
      })()
    })
  }
}
