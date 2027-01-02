// Las tiendas del pueblo en 3D: la de armas, la de armaduras y la botica, por
// dentro, y la herreria de Sira y Theryn (mejorar, templar y desguazar) en la
// misma sala, con su fragua. Al entrar por la puerta o al hablarle a quien
// atiende (E), el juego abre la tienda (Runa.shop) o la herreria (Runa.smithy)
// y la pagina, en vez de la pantalla de texto, muestra la sala: el mostrador,
// quien atiende (el NPC de gente.js), lo que se vende (o lo que se lleva, en la
// herreria) exhibido en la pared, y lo elegido girando sobre un pedestal con
// sus numeros al lado de lo que se lleva puesto.
//
// La pagina (tripo-heroe.html) lo arma una vez con createShops(ctx) y en cada
// cuadro de la partida llama a sync(st, session): si el juego tiene abierta una
// tienda o la herreria (st.overlay 'shop' o 'smithy') la muestra y devuelve
// true, y la pagina no abre la pantalla de texto; si no, la esconde y devuelve
// false. Las reglas siguen siendo las del juego: la sala lee Runa.shopModel() y
// Runa.smithyModel() (lib/game.js) y actua con las mismas teclas que la terminal
// (Enter compra, equipa o forja, X quita, V vende, T cambia el temple, Esc
// sale). Lo unico que escribe en el modelo es el cursor, al elegir con el
// mouse o el dedo. Salir deja al heroe donde estaba, en la puerta o al lado de
// quien atiende, en el pueblo en 3D.
//
// ctx: L(en, es), tr(texto), settings, piece(id, slot) (el objeto de Tripo
// parado y medido, como en la vitrina), rig(file) y prop(id, slot) (para vestir
// a quien atiende, como en el pueblo), maps() (juego.MAPS) y phone.
//
// Como se ve cada tienda, donde va cada cosa y que botones hay esta en
// tiendas-datos.js (tripo-tiendas.mjs, probado en test/tiendas.test.js).
// window.runaShop() cuenta que muestra la sala, para probarla.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { townsfolk } from './gente.js'
import { newLine } from './grupo-datos.js'
import { placeObjects } from './objetos.js'
import { conPintura, MATERIAL, pintar, trazos } from './pintura.js'
import {
  KEEPER_KIND,
  RANK,
  ROOM,
  TAG,
  actionsOf,
  eventOf,
  forgeActionsOf,
  forgeEventOf,
  forgeRows,
  forgeTagOf,
  forgeText,
  frameFor,
  keeperOf,
  layoutGoods,
  pedestalTurns,
  plateOf,
  smithyChoices,
  smithyView,
  spotOf,
  spotsOf,
  statRows,
  statText,
  tagOf,
  tagPlan,
  themeOf,
  turningSize
} from './tiendas-datos.js'

// Este modulo corre en el navegador; el lint del repo lo revisa como codigo de Node.
const { document, performance } = globalThis

const esc = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
  )
const title = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '')
const calm = () =>
  !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches)

const NAMES = {
  weapons: ['Weapon shop', 'Tienda de armas'],
  armor: ['Armor shop', 'Tienda de armaduras'],
  potions: ['Apothecary', 'Botica'],
  smithy: ['Forge', 'Herreria']
}
const TABS = {
  mejorar: ['Upgrade', 'Mejorar'],
  templar: ['Temper', 'Templar'],
  desguazar: ['Scrap', 'Desguazar']
}
const BUTTONS = {
  upgrade: ['Upgrade', 'Mejorar'],
  temper: ['Temper', 'Templar'],
  other: ['Other temper', 'Otro temple'],
  scrap: ['Scrap', 'Desguazar'],
  buy: ['Buy', 'Comprar'],
  equip: ['Equip', 'Equipar'],
  remove: ['Take off', 'Quitar'],
  sell: ['Sell', 'Vender'],
  talk: ['Talk', 'Hablar'],
  leave: ['Leave', 'Salir']
}
const KEYS = { enter: 'Enter', x: 'X', v: 'V', t: 'T', p: 'P', escape: 'Esc' }
const TAGS = {
  equipped: ['Equipped', 'Equipado'],
  owned: ['Yours', 'Tuyo'],
  stored: ['In your chest', 'En tu cofre'],
  locked: ['Level ', 'Nivel '],
  full: ['Full', 'Lleno'],
  poor: ['Short of gold', 'Falta oro'],
  buy: ['For sale', 'A la venta']
}
// Las de la pared son chicas: lo que no entra se dice mas corto, y si aun asi
// no entran todas, mas corto todavia (tagPlan).
const WALL_TAGS = { stored: ['In chest', 'En cofre'] }
const SHORT_TAGS = {
  equipped: ['Worn', 'Puesto'],
  stored: ['Chest', 'Cofre'],
  locked: ['Lv ', 'Nv ']
}
const SLOT_NAMES = {
  left_hand: ['weapon', 'arma'],
  right_hand: ['shield', 'escudo'],
  chest: ['chest', 'pecho'],
  head: ['head', 'cabeza'],
  boots: ['boots', 'botas']
}

// --- Estilo ------------------------------------------------------------------

const CSS = `
.shop3d {
  --s3-gold: var(--accent, #e0c060);
  --s3-line: var(--line, #3a3a36);
  --s3-dim: var(--dim, #8a8a80);
  --s3-fg: var(--fg, #e4e0d4);
  --s3-ok: #7cd67c;
  --s3-no: #e07a5a;
  position: fixed;
  inset: 0;
  z-index: 3;
  display: grid;
  grid-template-columns: minmax(0, 1fr) calc(clamp(320px, 27vw, 400px) * var(--hud, 1));
  background: #0a0807;
  color: var(--s3-fg);
  font: 14px/1.35 ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  animation: s3-in 0.35s ease-out;
}
.shop3d[hidden] { display: none; }
.s3-stage { position: relative; min-width: 0; min-height: 0; overflow: hidden; }
.s3-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
/* En una pantalla grande crecen los textos (--hud), no la sala. */
.s3-head, .s3-strip, .s3-said, .s3-card { zoom: var(--hud, 1); }
.s3-stage canvas.point { cursor: pointer; }
.s3-stage canvas.drag { cursor: grabbing; }
.s3-head {
  position: absolute; left: 16px; top: 14px; right: 16px;
  display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
  pointer-events: none;
  text-shadow: 0 2px 8px #000, 0 0 2px #000;
}
.s3-title { font-size: 22px; font-weight: bold; color: var(--s3-gold); letter-spacing: 0.04em; }
.s3-sub { color: var(--s3-fg); opacity: 0.86; margin-top: 2px; }
.s3-sub i { font-style: normal; color: var(--s3-dim); }
.s3-purse { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.s3-pill {
  background: rgba(10, 8, 6, 0.72); border: 1px solid var(--s3-line); border-radius: 999px;
  padding: 4px 12px; white-space: nowrap;
}
.s3-pill b { color: var(--s3-gold); }
.s3-strip {
  position: absolute; left: 0; right: 0; bottom: 0;
  display: flex; gap: 8px; padding: 10px 14px 12px; overflow-x: auto;
  background: linear-gradient(0deg, rgba(8, 6, 5, 0.92), rgba(8, 6, 5, 0));
  scrollbar-width: thin;
}
.s3-chip {
  flex: 0 0 auto; min-width: 92px; padding: 7px 10px; border-radius: 8px;
  background: rgba(20, 16, 12, 0.86); border: 1px solid var(--s3-line); color: var(--s3-fg);
  font: inherit; text-align: left; cursor: pointer; touch-action: manipulation;
}
.s3-chip small { display: block; color: var(--s3-dim); font-size: 12px; }
.s3-chip.on { border-color: var(--s3-gold); box-shadow: 0 0 0 1px var(--s3-gold), 0 0 18px rgba(224, 192, 96, 0.25); }
.s3-chip.no small { color: var(--s3-no); }
.s3-chip.mine small { color: var(--s3-ok); }
.s3-said {
  position: absolute; left: 16px; right: 16px; bottom: 74px; text-align: center; pointer-events: none;
  color: var(--s3-fg); text-shadow: 0 2px 6px #000, 0 0 2px #000; min-height: 1.3em;
}
.s3-card {
  display: flex; flex-direction: column; gap: 12px; min-height: 0; overflow: hidden;
  padding: 18px 18px 14px; box-sizing: border-box;
  background: radial-gradient(120% 40% at 50% 0%, rgba(224, 192, 96, 0.08), rgba(224, 192, 96, 0) 60%),
    linear-gradient(180deg, #15120e, #0b0a09);
  border-left: 1px solid var(--s3-line);
}
/* Lo elegido, y escondido detras lo que diria cada otra cosa de la tienda: la
   ficha mide lo que la mas alta y no se corre al elegir. */
.s3-info { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: minmax(0, 1fr);
  align-content: start; }
.s3-info > *, .s3-rest > * { grid-area: 1 / 1; min-width: 0; }
.s3-rest { display: none; visibility: hidden; pointer-events: none; }
.s3-one { display: flex; flex-direction: column; gap: 12px; }
.s3-name { font-size: 20px; font-weight: bold; color: var(--s3-fg); }
.s3-tag { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 6px; font-size: 12px;
  border: 1px solid var(--s3-line); color: var(--s3-dim); }
.s3-tag.equipped, .s3-tag.owned { color: var(--s3-ok); border-color: rgba(124, 214, 124, 0.4); }
.s3-tag.locked, .s3-tag.poor, .s3-tag.full { color: var(--s3-no); border-color: rgba(224, 122, 90, 0.4); }
.s3-price { font-size: 18px; }
.s3-price b { color: var(--s3-gold); }
.s3-price small { color: var(--s3-dim); font-size: 13px; }
.s3-about { color: var(--s3-dim); }
.s3-stats { display: grid; grid-template-columns: auto auto auto auto; gap: 4px 12px; align-items: baseline; }
.s3-stats .h { color: var(--s3-dim); font-size: 12px; }
.s3-stats .n { text-align: right; }
.s3-stats .up { color: var(--s3-ok); }
.s3-stats .down { color: var(--s3-no); }
.s3-why { color: var(--s3-no); min-height: 1.2em; }
.s3-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.s3-tabs[hidden] { display: none; }
.s3-tabs button { font: inherit; min-height: 40px; padding: 7px 4px; border-radius: 8px; cursor: pointer;
  background: #1c1813; color: var(--s3-dim); border: 1px solid var(--s3-line); touch-action: manipulation; }
.s3-tabs button.on { color: var(--s3-gold); border-color: var(--s3-gold); }
.s3-cost { display: flex; flex-wrap: wrap; gap: 6px; font-size: 18px; margin-top: -8px; }
.s3-cost span { border: 1px solid var(--s3-line); border-radius: 6px; padding: 2px 8px; }
.s3-cost span.short { color: var(--s3-no); border-color: rgba(224, 122, 90, 0.5); }
.s3-cost span.gain { color: var(--s3-ok); border-color: rgba(124, 214, 124, 0.4); }
/* Cada boton tiene su lugar. El de Vender (u Otro temple) va arriba de todo y se
   guarda aunque no este: sin el, los demas no se mueven y no se ve el hueco. */
.s3-acts { flex: none; display: grid; gap: 8px;
  grid-template: 'extra extra' 43px 'main main' 46px 'talk leave' 43px / 1fr 1fr; }
.s3-acts.noextra { grid-template: 'main main' 46px 'talk leave' 43px / 1fr 1fr; }
.s3-acts.notalk [data-spot='leave'] { grid-column: 1 / span 2; }
.s3-acts button {
  min-width: 0; box-sizing: border-box; font: inherit; line-height: 1.15; padding: 2px 5px;
  border-radius: 8px; cursor: pointer; touch-action: manipulation;
  background: #1c1813; color: var(--s3-fg); border: 1px solid var(--s3-line);
}
.s3-acts [data-spot='extra'] { grid-area: extra; }
.s3-acts [data-spot='main'] { grid-area: main; }
.s3-acts [data-spot='talk'] { grid-area: talk; }
.s3-acts [data-spot='leave'] { grid-area: leave; }
.s3-acts button.main { background: linear-gradient(180deg, #e8c86a, #b8922e); color: #1a1206;
  border-color: #f0d890; font-weight: bold; font-size: 16px; }
.s3-acts button.warn { border-color: var(--s3-no); color: var(--s3-no); }
.s3-acts button:disabled { opacity: 0.45; cursor: default; }
.s3-acts kbd { font: inherit; font-size: 11px; opacity: 0.7; margin-left: 6px; border: 1px solid currentColor;
  border-radius: 4px; padding: 0 4px; }
.s3-keys { color: var(--s3-dim); font-size: 12px; text-align: center; }
@keyframes s3-in { from { opacity: 0; } }
@keyframes s3-glow { from { color: #ffe9a0; text-shadow: 0 0 14px rgba(224, 192, 96, 0.8), 0 2px 6px #000; } }
.s3-said.new { animation: s3-glow 1.2s ease-out; }
@media (pointer: coarse) {
  .s3-acts kbd, .s3-keys { display: none; }
  .s3-tabs button { min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) { .shop3d, .s3-said.new { animation: none; } }
/* En un telefono, parado o acostado: el titulo, la ficha y los botones apretados,
   que lo alto es para la sala. El lugar guardado de Vender va al final de la fila. */
@media (max-width: 699px) and (orientation: portrait), (max-height: 539px) and (orientation: landscape) {
  .s3-head { flex-wrap: wrap; gap: 5px 12px; justify-content: space-between; }
  .s3-who { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; }
  .s3-sub { font-size: 12px; margin-top: 0; }
  .s3-purse { gap: 5px; justify-content: flex-start; }
  .s3-pill { padding: 1px 8px; font-size: 12px; }
  .s3-one { flex-flow: row wrap; align-items: center; align-content: flex-start; gap: 5px 10px; }
  .s3-top { display: contents; }
  .s3-name, .s3-stats, .s3-why { flex: 1 0 100%; }
  .s3-tag { margin-top: 0; }
  .s3-price { font-size: 16px; }
  .s3-cost { font-size: 13px; margin-top: 0; gap: 5px; }
  .s3-cost span { padding: 1px 7px; }
  .s3-stats { font-size: 13px; gap: 2px 12px; }
  .s3-stats:empty, .s3-price:empty, .s3-about { display: none; }
  /* Si la ficha no entra y se corre con el dedo, el motivo queda siempre a la vista. */
  .s3-why:not(:empty) { position: sticky; bottom: 0; background: #0f0d0b; }
  .s3-acts { grid-template: 'main main main' 46px 'talk leave extra' 44px / 1fr 1fr 1.35fr; }
  .s3-acts.noextra { grid-template: 'main main' 46px 'talk leave' 44px / 1fr 1fr; }
}
/* Telefono parado: la sala arriba y la ficha abajo. */
@media (max-width: 699px) and (orientation: portrait) {
  .shop3d { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(40%, 1fr) auto; }
  .s3-rest { display: grid; }
  .s3-card { border-left: 0; border-top: 1px solid var(--s3-line); gap: 8px;
    padding: 12px max(12px, env(safe-area-inset-right)) max(10px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
  .s3-head { top: max(10px, env(safe-area-inset-top)); left: 12px; right: 12px; }
  .s3-title { font-size: 18px; }
  .s3-name { font-size: 17px; }
  .s3-strip { padding: 8px 10px; }
  .s3-chip { min-width: 80px; padding: 6px 8px; }
  .s3-said { bottom: 62px; font-size: 13px; }
}
/* En uno chico la sala es baja: de quien forja se dice el nombre y hasta donde llega,
   y el oro y los materiales van en una sola fila, que se corre con el dedo. */
@media (max-width: 699px) and (max-height: 700px) {
  .s3-role { display: none; }
  .s3-card { padding-top: 7px; gap: 7px; }
  .s3-purse { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; pointer-events: auto; }
}
/* Telefono acostado: la ficha angosta al costado. */
@media (max-height: 539px) and (orientation: landscape) {
  .shop3d { grid-template-columns: minmax(0, 1fr) 290px; font-size: 13px; }
  .s3-card { padding: 8px 12px; gap: 4px; }
  .s3-stats { gap: 0 12px; }
  .s3-title { font-size: 17px; }
  .s3-name { font-size: 16px; }
  .s3-acts, .s3-acts.noextra { grid-template-rows: 42px 40px; }
  .s3-acts button.main { font-size: 14px; }
  .s3-acts kbd { display: none; }
}
`

function addStyle() {
  if (document.getElementById('shop3d-style')) return
  const style = document.createElement('style')
  style.id = 'shop3d-style'
  style.textContent = CSS
  document.head.append(style)
}

// --- Texturas hechas a mano ----------------------------------------------------
// Dibujadas en un lienzo una vez por sala: las tablas del piso, la piedra de la
// herreria, el revoque con vigas y la etiqueta del precio.

function seeded(seed) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function shade(hex, k) {
  const c = new THREE.Color(hex)
  c.multiplyScalar(k)
  return '#' + c.getHexString()
}

// Una textura de la sala: lienzos de 512 ya pintados, uno encima del otro.
const LADO = 512
// Cada pared y cada piso se dibuja una vez y queda: entrar de nuevo a la tienda no espera.
const DRAWN = new Map()
function once(draw, ...colors) {
  const key = [draw.name, ...colors].join()
  if (!DRAWN.has(key)) DRAWN.set(key, draw(...colors))
  return DRAWN.get(key)
}

function tiled(layers, repeat) {
  const [base, ...rest] = layers
  for (const layer of rest) base.getContext('2d').drawImage(layer, 0, 0)
  const texture = new THREE.CanvasTexture(base)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeat[0], repeat[1])
  texture.anisotropy = 4
  return texture
}

// Dibuja un lienzo y le pasa las pinceladas de pintura.js: lo oscuro frio y lo claro calido,
// como la ropa del heroe. Con `across` la veta corre a lo ancho.
const COOL = [0.69, 0.68, 0.74]
const WARM = [1.27, 1.23, 1.15]
function brushed(kind, draw, across = false) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = LADO
  const g = canvas.getContext('2d')
  draw(g)
  const image = g.getImageData(0, 0, LADO, LADO)
  const { data } = image
  const strokes = trazos(kind)
  for (let y = 0; y < LADO; y++) {
    for (let x = 0; x < LADO; x++) {
      const i = y * LADO + x
      const k = strokes[across ? x * LADO + y : i]
      for (let c = 0; c < 3; c++) data[i * 4 + c] *= COOL[c] + (WARM[c] - COOL[c]) * k
    }
  }
  g.putImageData(image, 0, 0)
  return canvas
}

// El canto claro de arriba y la sombra de abajo de una tabla o una piedra.
function bevel(g, x, y, w, h, size = 5) {
  g.fillStyle = 'rgba(255,236,200,0.2)'
  g.fillRect(x, y, w, size)
  g.fillStyle = 'rgba(8,4,16,0.28)'
  g.fillRect(x, y + h - size, w, size)
}

function planks(color) {
  const floor = brushed(
    'madera',
    (g) => {
      const rand = seeded(7)
      const high = LADO / 8
      for (let y = 0; y < LADO; y += high) {
        let x = -rand() * 200
        while (x < LADO) {
          const len = 160 + rand() * 220
          g.fillStyle = shade(color, 0.85 + rand() * 0.5)
          g.fillRect(x, y, len, high)
          bevel(g, x, y + 3, len, high - 3, 3)
          g.fillStyle = 'rgba(0,0,0,0.6)'
          g.fillRect(x, y, 3, high)
          // Los clavos de cada punta.
          for (const nail of [x + 12, x + len - 10]) {
            for (const dy of [16, high - 14]) g.fillRect(nail, y + dy, 4, 4)
          }
          x += len
        }
        g.fillStyle = 'rgba(0,0,0,0.65)'
        g.fillRect(0, y, LADO, 3)
      }
    },
    true
  )
  return tiled([floor], [3, 3])
}

function stones(color) {
  const wall = brushed('piedra', (g) => {
    const rand = seeded(11)
    g.fillStyle = shade(color, 0.35)
    g.fillRect(0, 0, LADO, LADO)
    const high = LADO / 7
    for (let r = 0; r < 7; r++) {
      let x = r % 2 ? -60 : 0
      while (x < LADO) {
        const len = 90 + rand() * 70
        g.save()
        g.beginPath()
        g.roundRect(x + 3, r * high + 3, len - 6, high - 6, 12)
        g.clip()
        g.fillStyle = shade(color, 0.85 + rand() * 0.5)
        g.fillRect(x, r * high, len, high)
        bevel(g, x, r * high + 3, len, high - 6, 7)
        g.restore()
        x += len
      }
    }
  })
  return tiled([wall], [3, 1.2])
}

function plaster(color, trim) {
  const wall = brushed('revoque', (g) => {
    g.fillStyle = shade(color, 1.15)
    g.fillRect(0, 0, LADO, LADO)
  })
  // Entramado de vigas, con su sombra sobre el revoque.
  const wood = (g, across) => {
    const beam = (x, y, w, h) => {
      g.fillStyle = shade(trim, 1.25)
      g.fillRect(x, y, w, h)
      if (across) bevel(g, x, y, w, h, 4)
      else {
        g.fillStyle = 'rgba(255,236,200,0.16)'
        g.fillRect(x, y, 3, h)
      }
    }
    g.shadowColor = 'rgba(0,0,0,0.5)'
    g.shadowBlur = 8
    g.shadowOffsetY = 3
    if (across) return beam(0, LADO * 0.62, LADO, 24)
    g.save()
    g.translate(LADO / 4, LADO * 0.62)
    g.rotate(-0.6)
    beam(-4, -LADO * 0.4, 18, LADO * 0.75)
    g.restore()
    for (const x of [0, LADO / 2]) beam(x, 0, 24, LADO)
  }
  return tiled(
    [wall, brushed('madera', (g) => wood(g, false)), brushed('madera', (g) => wood(g, true), true)],
    [3, 1]
  )
}

// La malla de una cota: aros en hileras. Es de todas las salas: no se suelta.
let rings = null
function chainMap() {
  if (rings) return rings
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const g = canvas.getContext('2d')
  g.fillStyle = '#4a4a54'
  g.fillRect(0, 0, 64, 64)
  for (let row = -1; row < 5; row++) {
    for (let i = -1; i < 5; i++) {
      const x = i * 16 + (row % 2 ? 8 : 0)
      for (const [dy, color] of [
        [1.5, '#26242e'],
        [0, '#d8d4c8']
      ]) {
        g.strokeStyle = color
        g.lineWidth = 3
        g.beginPath()
        g.arc(x, row * 16 + dy, 8, 0, Math.PI * 2)
        g.stroke()
      }
    }
  }
  rings = new THREE.CanvasTexture(canvas)
  rings.colorSpace = THREE.SRGBColorSpace
  rings.wrapS = rings.wrapT = THREE.RepeatWrapping
  rings.repeat.set(14, 7)
  rings.anisotropy = 4
  return rings
}

// La etiqueta de precio de cada exhibicion.
function tagTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = TAG.width
  canvas.height = TAG.height
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return { canvas, texture }
}

function drawTag(tag, text, tone, on) {
  const g = tag.canvas.getContext('2d')
  const wide = plateOf(text)
  g.clearRect(0, 0, TAG.width, TAG.height)
  g.fillStyle = on ? 'rgba(40, 30, 12, 0.94)' : 'rgba(18, 14, 10, 0.86)'
  g.strokeStyle = on ? '#e0c060' : 'rgba(224, 192, 96, 0.45)'
  g.lineWidth = on ? 5 : 3
  g.beginPath()
  g.roundRect((TAG.width - wide) / 2, (TAG.height - TAG.plate) / 2, wide, TAG.plate, 18)
  g.fill()
  g.stroke()
  g.fillStyle = { ok: '#7cd67c', no: '#e07a5a', gold: '#f0d070' }[tone] || '#e4e0d4'
  g.font = `bold ${TAG.font}px ui-monospace, Menlo, Consolas, monospace`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, TAG.width / 2, TAG.height / 2 + 2)
  tag.texture.needsUpdate = true
}

// --- Piezas hechas a mano ------------------------------------------------------

/** Un material con las pinceladas de pintura.js; `kind` es uno de sus MATERIAL. */
function paintedMaterial(kind, options) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85, ...options })
  material.userData.paint = MATERIAL[kind]
  material.onBeforeCompile = (shader) => conPintura(shader, { piso: false })
  return material
}

const ROUND = ['CylinderGeometry', 'ConeGeometry', 'LatheGeometry', 'SphereGeometry']
// Por donde va la pintura en una forma, una vez por material.
function paintedShape(geometry, kind) {
  const made = geometry.userData.made || (geometry.userData.made = {})
  if (!made[kind]) {
    const { type } = geometry
    const shape = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    made[kind] = pintar(shape, ROUND.includes(type) ? 'CylinderGeometry' : type, 0, kind)
  }
  return made[kind]
}

function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const { paint } = material.userData
  const shape = paint === undefined ? geometry : paintedShape(geometry, paint)
  const m = new THREE.Mesh(shape, material)
  m.position.set(x, y, z)
  return m
}

// El pecho de una armadura sobre un maniqui de madera: cuero, malla o placas.
function chestPiece(id, mats) {
  const g = new THREE.Group()
  const armor =
    id === 'plate'
      ? paintedMaterial('liso', { color: 0xb4bac4, metalness: 0.7, roughness: 0.36 })
      : id === 'chainmail'
        ? new THREE.MeshStandardMaterial({ map: chainMap(), metalness: 0.45, roughness: 0.5 })
        : paintedMaterial('cuero', { color: 0x8a5630 })
  mats.push(armor)
  // El maniqui: pie, palo y torso.
  g.add(mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.06, 20), mats.wood, 0, 0.03, 0))
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), mats.wood, 0, 0.5, 0))
  const profile = [
    [0.0, 0.0],
    [0.24, 0.0],
    [0.27, 0.12],
    [0.25, 0.3],
    [0.3, 0.5],
    [0.33, 0.6],
    [0.2, 0.68],
    [0.08, 0.72],
    [0.0, 0.72]
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const torso = mesh(new THREE.LatheGeometry(profile, 28), armor, 0, 0.92, 0)
  torso.scale.z = 0.62
  g.add(torso)
  // El cuello del maniqui.
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 10), mats.wood, 0, 1.68, 0))
  if (id === 'plate') {
    for (const side of [-1, 1]) {
      const shoulder = mesh(
        new THREE.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        armor
      )
      shoulder.position.set(side * 0.33, 1.47, 0)
      shoulder.rotation.z = -side * 0.5
      g.add(shoulder)
    }
    g.add(mesh(new THREE.BoxGeometry(0.04, 0.5, 0.03), mats.gold, 0, 1.26, 0.2))
  } else if (id === 'leather') {
    g.add(
      mesh(new THREE.TorusGeometry(0.255, 0.025, 6, 24).rotateX(Math.PI / 2), mats.dark, 0, 1.1, 0)
    )
    g.add(mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), mats.gold, 0, 1.1, 0.165))
  } else {
    g.add(mesh(new THREE.TorusGeometry(0.31, 0.02, 6, 24).rotateX(Math.PI / 2), armor, 0, 1.47, 0))
  }
  return g
}

// La capucha de cuero: el casquete con su costura, el ruedo y las orejeras.
function capPiece(mats) {
  const g = new THREE.Group()
  const leather = paintedMaterial('cuero', { color: 0x8a5630 })
  const seam = paintedMaterial('cuero', { color: 0x4a2c18 })
  mats.push(leather, seam)
  const dome = new THREE.SphereGeometry(0.17, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)
  const crown = mesh(dome, leather)
  crown.scale.set(1, 1.1, 1.12)
  g.add(crown)
  const crest = mesh(new THREE.TorusGeometry(0.187, 0.014, 5, 20, Math.PI), seam)
  crest.rotation.y = Math.PI / 2
  g.add(crest)
  const hem = mesh(new THREE.TorusGeometry(0.172, 0.018, 6, 24).rotateX(Math.PI / 2), seam)
  hem.position.y = -0.02
  hem.scale.z = 1.12
  g.add(hem)
  for (const side of [-1, 1]) {
    const flap = mesh(new THREE.CapsuleGeometry(0.06, 0.09, 4, 10), leather, side * 0.155, -0.1, 0)
    flap.scale.x = 0.35
    g.add(flap, mesh(new THREE.SphereGeometry(0.014, 8, 6), mats.gold, side * 0.178, -0.12, 0))
  }
  return g
}

// Un par de botas de cuero con hebilla.
function bootsPiece(mats) {
  const g = new THREE.Group()
  const leather = paintedMaterial('cuero', { color: 0x6a4428 })
  mats.push(leather)
  for (const side of [-1, 1]) {
    const boot = new THREE.Group()
    boot.add(mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.3, 14), leather, 0, 0.19, 0))
    const foot = mesh(new THREE.CapsuleGeometry(0.075, 0.14, 4, 10), leather, 0, 0.07, 0.07)
    foot.rotation.x = Math.PI / 2
    boot.add(foot)
    boot.add(mesh(new THREE.BoxGeometry(0.16, 0.025, 0.04), mats.gold, 0, 0.24, 0.07))
    boot.position.x = side * 0.1
    boot.rotation.y = side * 0.12
    g.add(boot)
  }
  return g
}

// Una pocion: el frasco de vidrio, el liquido que brilla y el corcho.
function potionPiece(mats, color = 0xd0303a) {
  const g = new THREE.Group()
  const glass = new THREE.MeshStandardMaterial({
    color: 0xcfe8ff,
    transparent: true,
    opacity: 0.32,
    roughness: 0.08,
    metalness: 0.1,
    depthWrite: false
  })
  const liquid = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.65,
    roughness: 0.3
  })
  mats.push(glass, liquid)
  const outline = [
    [0, 0],
    [0.11, 0],
    [0.14, 0.05],
    [0.15, 0.14],
    [0.12, 0.22],
    [0.045, 0.27],
    [0.045, 0.36],
    [0.055, 0.38],
    [0, 0.38]
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const inner = [
    [0, 0.01],
    [0.1, 0.01],
    [0.13, 0.05],
    [0.135, 0.14],
    [0.11, 0.2],
    [0, 0.2]
  ].map(([x, y]) => new THREE.Vector2(x, y))
  g.add(mesh(new THREE.LatheGeometry(inner, 20), liquid))
  g.add(mesh(new THREE.LatheGeometry(outline, 20), glass))
  g.add(mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.06, 10), mats.wood, 0, 0.4, 0))
  return g
}

// Un objeto a la medida pedida (lo mas largo), centrado en el origen.
function sized(object, size) {
  object.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(object)
  const dims = box.getSize(new THREE.Vector3())
  const most = Math.max(dims.x, dims.y, dims.z, 1e-6)
  const holder = new THREE.Group()
  const inner = new THREE.Group()
  inner.add(object)
  inner.position.sub(box.getCenter(new THREE.Vector3()))
  holder.add(inner)
  holder.scale.setScalar(size / most)
  return holder
}

// --- La sala ---------------------------------------------------------------------

export function createShops(ctx) {
  if (!document || !document.body || !ctx || typeof ctx.L !== 'function') return null
  addStyle()
  const L = ctx.L
  const pick = (pair) => L(pair[0], pair[1])
  const tr = (text) => (text ? String(ctx.tr(String(text)) || text) : '')
  const phone = !!ctx.phone

  const root = document.createElement('div')
  root.className = 'shop3d'
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.innerHTML =
    '<div class="s3-stage"><canvas></canvas>' +
    '<div class="s3-head"><div class="s3-who"><div class="s3-title"></div><div class="s3-sub"></div></div>' +
    '<div class="s3-purse"></div></div>' +
    '<div class="s3-said" aria-live="polite"></div><div class="s3-strip"></div></div>' +
    '<aside class="s3-card"><div class="s3-tabs" hidden></div>' +
    '<div class="s3-info"><div class="s3-one"></div><div class="s3-rest" aria-hidden="true"></div></div>' +
    '<div class="s3-acts"></div><div class="s3-keys"></div></aside>'
  document.body.append(root)
  const ui = {
    stage: root.querySelector('.s3-stage'),
    canvas: root.querySelector('canvas'),
    head: root.querySelector('.s3-head'),
    title: root.querySelector('.s3-title'),
    sub: root.querySelector('.s3-sub'),
    purse: root.querySelector('.s3-purse'),
    said: root.querySelector('.s3-said'),
    strip: root.querySelector('.s3-strip'),
    tabs: root.querySelector('.s3-tabs'),
    one: root.querySelector('.s3-one'),
    rest: root.querySelector('.s3-rest'),
    acts: root.querySelector('.s3-acts'),
    keys: root.querySelector('.s3-keys')
  }

  let session = null
  let shown = false
  let visited = false
  let failure = null
  let renderer = null
  let broken = false
  let scene = null
  let camera = null
  let room = null
  let model = null
  let before = null
  let drawn = {}
  let size = ''
  let view = null
  let heard = null

  function setup() {
    if (renderer || broken) return !!renderer
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: ui.canvas,
        antialias: !phone,
        powerPreference: 'high-performance'
      })
    } catch (error) {
      broken = true
      failure = error
      return false
    }
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, phone ? 1.5 : 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    scene = new THREE.Scene()
    // El metal de Tripo necesita algo que reflejar, como en el inventario.
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    scene.environmentIntensity = 0.35
    camera = new THREE.PerspectiveCamera(45, 1, 0.05, 60)
    bindPointer()
    return true
  }

  // --- Armar la sala -----------------------------------------------------------

  function buildRoom(m) {
    const theme = themeOf(m.id, m.mapId)
    const group = new THREE.Group()
    const mats = []
    const geoms = []
    const textures = []
    const keep = (list, thing) => {
      list.push(thing)
      return thing
    }
    mats.wood = keep(mats, paintedMaterial('madera', { color: 0x6b4a2e }))
    mats.dark = keep(mats, paintedMaterial('madera', { color: theme.trim }))
    mats.gold = keep(
      mats,
      new THREE.MeshStandardMaterial({
        color: 0xe2b84a,
        metalness: 0.85,
        roughness: 0.3,
        emissive: 0x3a2606
      })
    )
    mats.iron = keep(mats, paintedMaterial('liso', { color: 0x34302f, metalness: 0.4 }))
    mats.stone = keep(mats, paintedMaterial('piedra', { color: 0x77706a, roughness: 0.9 }))
    const floorMap = once(planks, theme.floor)
    const wallMap = theme.stone ? once(stones, theme.wall) : once(plaster, theme.wall, theme.trim)
    const floorMat = keep(mats, new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.85 }))
    const wallMat = keep(mats, new THREE.MeshStandardMaterial({ map: wallMap, roughness: 0.92 }))
    const W = ROOM.width
    const H = ROOM.height
    const depth = ROOM.front - ROOM.back

    // Piso, techo y paredes (sin la de la puerta: ahi esta la camara). Van tres
    // tramos seguidos: en un telefono parado la camara se aleja y con uno solo se
    // veia donde terminan el piso y el techo.
    const flat = keep(geoms, new THREE.PlaneGeometry(W, depth))
    const long = keep(geoms, new THREE.PlaneGeometry(depth, H))
    const end = ROOM.back + depth * 3
    for (let z = ROOM.back + depth / 2; z < end; z += depth) {
      const floor = mesh(flat, floorMat, 0, 0, z)
      floor.rotation.x = -Math.PI / 2
      const ceiling = mesh(flat, mats.dark, 0, H, z)
      ceiling.rotation.x = Math.PI / 2
      group.add(floor, ceiling)
      for (const side of [-1, 1]) {
        const wall = mesh(long, wallMat, (side * W) / 2, H / 2, z)
        wall.rotation.y = -side * (Math.PI / 2)
        group.add(wall)
      }
    }
    const back = mesh(keep(geoms, new THREE.PlaneGeometry(W, H)), wallMat, 0, H / 2, ROOM.back)
    group.add(back)
    // Vigas del techo y zocalo.
    const beam = keep(geoms, new THREE.BoxGeometry(W, 0.22, 0.24))
    for (let z = ROOM.back + 0.6; z < end; z += 1.6) {
      group.add(mesh(beam, mats.dark, 0, H - 0.11, z))
    }
    const skirt = keep(geoms, new THREE.BoxGeometry(W, 0.16, 0.05))
    group.add(mesh(skirt, mats.dark, 0, 0.08, ROOM.back + 0.03))

    // El mostrador, a lo largo de la sala a la izquierda.
    const C = ROOM.counter
    group.add(
      mesh(
        keep(geoms, new THREE.BoxGeometry(C.width + 0.12, 0.08, C.length + 0.12)),
        mats.dark,
        C.x,
        1.0,
        C.z
      ),
      mesh(keep(geoms, new THREE.BoxGeometry(C.width, 0.96, C.length)), mats.wood, C.x, 0.48, C.z)
    )
    const panel = keep(geoms, new THREE.BoxGeometry(0.03, 0.6, 0.62))
    for (let i = 0; i < 3; i++) {
      group.add(
        mesh(panel, mats.dark, C.x + C.width / 2 + 0.01, 0.5, C.z - C.length / 2 + 0.4 + i * 0.8)
      )
    }
    // Una balanza y unas monedas sobre el mostrador.
    const coin = keep(geoms, new THREE.CylinderGeometry(0.035, 0.035, 0.01, 12))
    const rand = seeded(3)
    for (let i = 0; i < 9; i++) {
      group.add(
        mesh(
          coin,
          mats.gold,
          C.x + 0.1 + rand() * 0.2,
          1.045 + (i % 3) * 0.011,
          C.z + 0.1 + rand() * 0.3
        )
      )
    }
    const scaleAt = [C.x, C.z - 0.55]
    group.add(
      mesh(
        keep(geoms, new THREE.CylinderGeometry(0.015, 0.015, 0.36, 6)),
        mats.gold,
        scaleAt[0],
        1.22,
        scaleAt[1]
      )
    )
    group.add(
      mesh(
        keep(geoms, new THREE.BoxGeometry(0.015, 0.015, 0.42)),
        mats.gold,
        scaleAt[0],
        1.4,
        scaleAt[1]
      )
    )
    const pan = keep(geoms, new THREE.CylinderGeometry(0.08, 0.05, 0.03, 14))
    group.add(
      mesh(pan, mats.gold, scaleAt[0], 1.3, scaleAt[1] - 0.21),
      mesh(pan, mats.gold, scaleAt[0], 1.3, scaleAt[1] + 0.21)
    )

    // El soporte de las armas: dos listones en la pared del fondo.
    const railLength = ROOM.goods.to - ROOM.goods.from + 1.0
    const railX = (ROOM.goods.to + ROOM.goods.from) / 2
    const rail = keep(geoms, new THREE.BoxGeometry(railLength, 0.08, 0.06))
    group.add(
      mesh(rail, mats.dark, railX, 1.25, ROOM.back + 0.05),
      mesh(rail, mats.dark, railX, 2.3, ROOM.back + 0.05)
    )

    // El fuego de la sala: la fragua, el brasero o el caldero, a la izquierda.
    const fire = hearth(theme, group, mats, geoms)

    // Estantes con frascos en la botica, y estantes con cosas en las demas.
    shelves(theme, m.id, group, mats, geoms)

    // El pedestal del objeto elegido.
    const pedestal = new THREE.Group()
    pedestal.position.set(ROOM.pedestal.x, 0, ROOM.pedestal.z)
    const top = ROOM.pedestal.top
    pedestal.add(
      mesh(keep(geoms, new THREE.CylinderGeometry(0.42, 0.5, 0.14, 28)), mats.stone, 0, 0.07, 0)
    )
    pedestal.add(
      mesh(
        keep(geoms, new THREE.CylinderGeometry(0.3, 0.36, top - 0.22, 24)),
        mats.stone,
        0,
        (top - 0.22) / 2 + 0.14,
        0
      )
    )
    pedestal.add(
      mesh(
        keep(geoms, new THREE.CylinderGeometry(0.4, 0.34, 0.08, 28)),
        mats.stone,
        0,
        top - 0.04,
        0
      )
    )
    const ringMat = keep(
      mats,
      new THREE.MeshBasicMaterial({
        color: 0xf0c860,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    )
    const ring = mesh(
      keep(geoms, new THREE.TorusGeometry(0.38, 0.012, 6, 48).rotateX(Math.PI / 2)),
      ringMat,
      0,
      top + 0.01,
      0
    )
    pedestal.add(ring)
    const beamMat = keep(
      mats,
      new THREE.MeshBasicMaterial({
        color: theme.light,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    )
    pedestal.add(
      mesh(
        keep(geoms, new THREE.CylinderGeometry(0.3, 0.42, 2.6, 24, 1, true)),
        beamMat,
        0,
        top + 1.3,
        0
      )
    )
    const focus = new THREE.Group()
    focus.position.y = ROOM.pedestal.top + ROOM.pedestal.float
    pedestal.add(focus)
    group.add(pedestal)

    // Luces: el cielo de la sala, dos lamparas, el fuego y la del pedestal.
    const sky = new THREE.HemisphereLight(0xfff0d8, 0x2a1c10, 0.55)
    group.add(sky)
    const glassMat = keep(mats, new THREE.MeshBasicMaterial({ color: theme.light }))
    for (const [x, z] of [
      [-1.6, -0.6],
      [1.6, -1.2]
    ]) {
      const lamp = new THREE.PointLight(theme.light, 9, 9, 1.6)
      lamp.position.set(x, H - 0.55, z)
      group.add(lamp)
      // El farol: el vidrio encendido entre cuatro varillas, con su tapa y su cadena.
      const part = (geometry, y, dx = 0, dz = 0, material = mats.iron) =>
        group.add(mesh(keep(geoms, geometry), material, x + dx, H - 0.55 + y, z + dz))
      part(new THREE.CylinderGeometry(0.065, 0.055, 0.17, 8), 0, 0, 0, glassMat)
      part(new THREE.ConeGeometry(0.13, 0.1, 6), 0.14)
      part(new THREE.CylinderGeometry(0.1, 0.08, 0.03, 6), -0.1)
      for (const dx of [-0.07, 0.07]) {
        for (const dz of [-0.07, 0.07]) part(new THREE.BoxGeometry(0.014, 0.19, 0.014), 0, dx, dz)
      }
      part(new THREE.CylinderGeometry(0.01, 0.01, 0.4, 4), 0.36)
    }
    const spot = new THREE.SpotLight(0xfff2d0, 26, 7, 0.42, 0.6, 1.4)
    spot.position.set(ROOM.pedestal.x - 0.3, H - 0.2, ROOM.pedestal.z + 0.8)
    spot.target.position.set(ROOM.pedestal.x, ROOM.pedestal.top + 0.5, ROOM.pedestal.z)
    group.add(spot, spot.target)
    // Lo elegido en la pared tiene su propia luz.
    const pickLight = new THREE.SpotLight(0xfff0c0, 0, 6, 0.26, 0.5, 1.2)
    pickLight.position.set(0, H - 0.25, ROOM.back + 2.2)
    group.add(pickLight, pickLight.target)

    // Lo que se vende, con sus soportes y su etiqueta.
    const layout = layoutGoods(m.lines)
    const displays = layout.map((spotAt) =>
      display(spotAt, m.lines[spotAt.index], group, mats, geoms)
    )

    // El halo de lo elegido y la flecha que flota encima.
    const haloMat = keep(
      mats,
      new THREE.SpriteMaterial({
        map: keep(textures, glowTexture()),
        color: 0xffd880,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    )
    const halo = new THREE.Sprite(haloMat)
    halo.scale.set(1.6, 1.6, 1)
    group.add(halo)
    const marker = mesh(
      keep(geoms, new THREE.OctahedronGeometry(0.07)),
      keep(mats, new THREE.MeshBasicMaterial({ color: 0xffe08a }))
    )
    marker.scale.y = 1.6
    group.add(marker)

    // Las monedas del festejo (compra o venta).
    const coins = []
    const coinMat = keep(
      mats,
      new THREE.MeshStandardMaterial({
        color: 0xf0c040,
        metalness: 0.9,
        roughness: 0.25,
        emissive: 0x6a4a08
      })
    )
    const coinGeo = keep(geoms, new THREE.CylinderGeometry(0.045, 0.045, 0.012, 14))
    for (let i = 0; i < 18; i++) {
      const c = mesh(coinGeo, coinMat)
      c.visible = false
      group.add(c)
      coins.push({ mesh: c, v: new THREE.Vector3(), life: 0 })
    }

    // Los objetos pintados de la sala (barriles, antorchas, estandartes), los de los campamentos.
    const props = new Map()
    for (const {
      name,
      at: [x, y, z],
      s = 1,
      ry = 0
    } of theme.props) {
      if (!props.has(name)) props.set(name, [])
      props.get(name).push({ x, y, z, s, ry })
      if (name === 'antorcha') torchFire(group, mats, geoms, textures, x, y, z, s)
    }
    placeObjects(group, props, { shadow: false, alive: () => !!room && room.group === group })

    scene.background = new THREE.Color(theme.fog)
    scene.fog = new THREE.Fog(theme.fog, 9, 20)

    const built = {
      key: m.id + ':' + m.mapId,
      ids: m.lines.map((line) => line.id).join(','),
      group,
      mats,
      geoms,
      textures,
      theme,
      displays,
      pedestal,
      focus,
      focusId: null,
      turns: pedestalTurns(),
      layout,
      spin: 0,
      drag: null,
      ring,
      fire,
      pickLight,
      halo,
      marker,
      coins,
      keeper: null,
      flash: 0
    }
    scene.add(group)
    built.keeper = keeperIn(m, group, built)
    return built
  }

  // La llama de una antorcha de la pared, con su halo.
  function torchFire(group, mats, geoms, textures, x, y, z, s) {
    const top = [x, y + 0.72 * s, z + 0.5 * s]
    for (const [color, wide, high] of [
      [0xff8a2a, 0.1, 0.34],
      [0xffe08a, 0.055, 0.2]
    ]) {
      const flame = new THREE.SphereGeometry(wide * s, 8, 6)
      const material = new THREE.MeshBasicMaterial({ color })
      geoms.push(flame)
      mats.push(material)
      const m = mesh(flame, material, top[0], top[1], top[2] + (wide < 0.1 ? 0.05 * s : 0))
      m.scale.y = high / wide / 2
      group.add(m)
    }
    const map = glowTexture()
    const halo = new THREE.SpriteMaterial({
      map,
      color: 0xff9a40,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
    textures.push(map)
    mats.push(halo)
    const sprite = new THREE.Sprite(halo)
    sprite.position.set(...top)
    sprite.scale.setScalar(1.1 * s)
    group.add(sprite)
  }

  function glowTexture() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const g = canvas.getContext('2d')
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,0.9)')
    r.addColorStop(0.35, 'rgba(255,255,255,0.25)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }

  // La fragua (armas), el brasero (armaduras) o el caldero (botica): una luz que
  // titila y unas brasas que brillan.
  function hearth(theme, group, mats, geoms) {
    const at = new THREE.Vector3(-3.45, 0, -2.5)
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0x220800,
      emissive: theme.glow,
      emissiveIntensity: 1.6,
      roughness: 0.6
    })
    mats.push(coalMat)
    const g = new THREE.Group()
    g.position.copy(at)
    if (theme.hearth === 'forge') {
      const block = new THREE.BoxGeometry(1.0, 0.9, 1.1)
      geoms.push(block)
      g.add(mesh(block, mats.stone, 0, 0.45, 0))
      const coals = new THREE.BoxGeometry(0.8, 0.08, 0.9)
      geoms.push(coals)
      g.add(mesh(coals, coalMat, 0, 0.92, 0))
      const hood = new THREE.CylinderGeometry(0.3, 0.6, 1.9, 4, 1, true)
      geoms.push(hood)
      const h = mesh(hood, mats.iron, 0, 2.85, 0)
      h.rotation.y = Math.PI / 4
      g.add(h)
      // El yunque al lado.
      const anvil = new THREE.Group()
      const top = new THREE.BoxGeometry(0.5, 0.14, 0.2)
      const neck = new THREE.BoxGeometry(0.22, 0.3, 0.16)
      const horn = new THREE.ConeGeometry(0.08, 0.3, 10)
      geoms.push(top, neck, horn)
      const iron = paintedMaterial('liso', {
        color: 0x3a3c40,
        metalness: 0.85,
        roughness: 0.45
      })
      mats.push(iron)
      anvil.add(mesh(neck, iron, 0, 0.45, 0), mesh(top, iron, 0, 0.67, 0))
      const hornMesh = mesh(horn, iron, 0.38, 0.67, 0)
      hornMesh.rotation.z = Math.PI / 2
      anvil.add(hornMesh)
      anvil.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 10), mats.wood, 0, 0.15, 0))
      anvil.position.set(1.5, 0, 0.1)
      anvil.rotation.y = 0.3
      g.add(anvil)
    } else if (theme.hearth === 'cauldron') {
      const pot = new THREE.SphereGeometry(
        0.42,
        20,
        14,
        0,
        Math.PI * 2,
        Math.PI * 0.28,
        Math.PI * 0.72
      )
      geoms.push(pot)
      const iron = paintedMaterial('liso', {
        color: 0x1c1c20,
        metalness: 0.6,
        roughness: 0.5,
        side: THREE.DoubleSide
      })
      mats.push(iron)
      g.add(mesh(pot, iron, 0, 0.42, 0))
      const brew = new THREE.CircleGeometry(0.36, 24)
      geoms.push(brew)
      const b = mesh(brew, coalMat, 0, 0.66, 0)
      b.rotation.x = -Math.PI / 2
      g.add(b)
    } else {
      const bowl = new THREE.CylinderGeometry(0.42, 0.22, 0.3, 16, 1, true)
      geoms.push(bowl)
      const iron = paintedMaterial('liso', {
        color: 0x2a2624,
        metalness: 0.7,
        roughness: 0.5,
        side: THREE.DoubleSide
      })
      mats.push(iron)
      g.add(mesh(bowl, iron, 0, 0.95, 0))
      g.add(mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.8, 8), iron, 0, 0.4, 0))
      const coals = new THREE.CylinderGeometry(0.38, 0.38, 0.05, 16)
      geoms.push(coals)
      g.add(mesh(coals, coalMat, 0, 1.02, 0))
    }
    group.add(g)
    const light = new THREE.PointLight(theme.glow, 7, 7, 1.7)
    light.position.set(at.x + 0.3, theme.hearth === 'forge' ? 1.4 : 1.3, at.z + 0.4)
    group.add(light)
    return { light, coalMat, base: 7 }
  }

  // Estantes de la pared derecha: frascos de colores en la botica, y yelmos,
  // rollos de cuero y cajas en las demas.
  function shelves(theme, shopId, group, mats, geoms) {
    const board = new THREE.BoxGeometry(0.4, 0.05, 1.8)
    geoms.push(board)
    const x = ROOM.width / 2 - 0.22
    for (const y of [1.0, 1.6, 2.2]) group.add(mesh(board, mats.wood, x, y, -1.2))
    const rand = seeded(shopId.length * 13)
    if (shopId === 'potions') {
      const colors = [0xd0303a, 0x3a7ad0, 0x5ad05a, 0xd0a030, 0x9a4ad0]
      for (const y of [1.0, 1.6, 2.2]) {
        for (let i = 0; i < 6; i++) {
          const bottle = potionPiece(mats, colors[Math.floor(rand() * colors.length)])
          bottle.scale.setScalar(0.5 + rand() * 0.35)
          bottle.position.set(x - 0.02, y + 0.025, -1.95 + i * 0.3)
          group.add(bottle)
        }
      }
      return
    }
    const box = new THREE.BoxGeometry(0.28, 0.22, 0.3)
    geoms.push(box)
    for (const y of [1.0, 1.6, 2.2]) {
      for (let i = 0; i < 3; i++) {
        const crate = mesh(
          box,
          rand() > 0.5 ? mats.dark : mats.wood,
          x - 0.02,
          y + 0.135,
          -1.8 + i * 0.6
        )
        crate.rotation.y = (rand() - 0.5) * 0.4
        group.add(crate)
      }
    }
  }

  // Una exhibicion: el soporte que le toca, el objeto y su etiqueta.
  function display(at, line, group, mats, geoms) {
    const holder = new THREE.Group()
    holder.position.set(at.x, at.y, at.z)
    group.add(holder)
    const base = new THREE.Group()
    holder.add(base)
    if (at.mount === 'rack') {
      const peg = new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6).rotateX(Math.PI / 2)
      geoms.push(peg)
      base.add(mesh(peg, mats.dark, -0.06, -0.5, -0.08), mesh(peg, mats.dark, 0.06, -0.5, -0.08))
      base.add(mesh(peg, mats.dark, -0.06, 0.55, -0.08), mesh(peg, mats.dark, 0.06, 0.55, -0.08))
    } else if (at.mount === 'wall') {
      const plaque = new THREE.CylinderGeometry(0.45, 0.45, 0.04, 6).rotateX(Math.PI / 2)
      geoms.push(plaque)
      base.add(mesh(plaque, mats.dark, 0, 0, -0.08))
    } else if (at.mount === 'head') {
      base.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 8), mats.wood, 0, -0.62, 0))
      base.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.06, 16), mats.wood, 0, -1.29, 0))
      base.add(mesh(new THREE.SphereGeometry(0.12, 14, 10), mats.wood, 0, -0.08, 0))
    } else if (at.mount === 'floor') {
      base.add(mesh(new THREE.BoxGeometry(0.6, 0.72, 0.45), mats.dark, 0, -0.62, 0))
    } else if (at.mount === 'shelf') {
      base.add(mesh(new THREE.BoxGeometry(0.9, 0.05, 0.4), mats.wood, 0, -0.2, 0))
    }
    // Lo que se toca con el mouse o el dedo: una caja invisible.
    const reach =
      at.mount === 'stand'
        ? [0.8, 1.9, 0.6]
        : at.mount === 'rack'
          ? [0.6, 1.5, 0.4]
          : [0.7, 0.8, 0.5]
    const hitGeo = new THREE.BoxGeometry(...reach)
    geoms.push(hitGeo)
    const hit = mesh(hitGeo, hitMaterial, 0, at.mount === 'stand' ? 0.95 : 0, 0)
    hit.userData.index = at.index
    holder.add(hit)
    const tag = tagTexture()
    // Se dibuja encima de todo: en una sala baja, una viga del techo la cortaba. Y sin
    // niebla, que con la camara lejos (lienzos altos) la oscurece.
    const tagMat = new THREE.SpriteMaterial({
      map: tag.texture,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      fog: false
    })
    mats.push(tagMat)
    // Su lugar y su tamano los pone placeTags.
    const label = new THREE.Sprite(tagMat)
    label.visible = false
    label.renderOrder = 1
    group.add(label)
    const out = {
      at,
      line,
      holder,
      hit,
      tag,
      label,
      item: null,
      glow: at.mount === 'stand' ? 0.95 : 0
    }
    out.ready = goodModel(line, at.mount, at.size, mats, true).then((object) => {
      if (!object || !room || room.group !== group) return
      out.item = object
      holder.add(object)
    })
    return out
  }

  const hitMaterial = new THREE.MeshBasicMaterial({ visible: false })
  // Lo que hace goodModel a mano, sin esperar ningun archivo.
  const MADE = ['stand', 'floor', 'shelf']

  // El modelo de un objeto de la tienda: el de Tripo (las armas, el escudo, el
  // yelmo) o uno hecho a mano (el pecho, las botas, la pocion), a su medida.
  // `far`: se ve de lejos, en la pared, y alcanza una copia mas liviana.
  async function goodModel(line, mount, size, mats, far = false) {
    if (!line) return null
    const id = line.id
    try {
      if (mount === 'stand') {
        const piece = chestPiece(id, mats)
        if (size < 1.5) return sized(piece, size)
        return piece
      }
      if (mount === 'floor') return sized(bootsPiece(mats), size)
      if (mount === 'shelf') return sized(potionPiece(mats), size)
      if (id === 'leather_cap') return sized(capPiece(mats), size)
      if (typeof ctx.piece === 'function') {
        const object = await ctx.piece(id, line.slot, far)
        if (object) {
          // Comparte geometria y materiales con el heroe: no se libera aca.
          object.userData.shared = true
          return sized(object, size)
        }
      }
    } catch (error) {
      console.warn('la tienda no pudo armar', id, error)
    }
    const box = new THREE.BoxGeometry(0.2, 0.2, 0.2)
    return mesh(box, mats.gold)
  }

  // Quien atiende, detras del mostrador: el NPC del pueblo (gente.js), con su
  // ropa y su arma. Si el modelo no llega queda una figura simple.
  function keeperIn(m, group, built) {
    const maps = typeof ctx.maps === 'function' ? ctx.maps() : null
    const npcs = maps && maps[m.mapId] ? maps[m.mapId].npcs : []
    const who = keeperOf(npcs, m.id) || { id: 'keeper-' + m.id, name: m.keeper || '', role: '' }
    const kind = KEEPER_KIND[m.id] || 'villager'
    const home = new THREE.Vector3(ROOM.keeper.x, 0, ROOM.keeper.z)
    // La figura de espera: cuerpo y cabeza.
    const body = new THREE.Group()
    const cloth = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.8 })
    built.mats.push(cloth)
    body.add(mesh(new THREE.CapsuleGeometry(0.28, 0.9, 4, 12), cloth, 0, 0.75, 0))
    body.add(mesh(new THREE.SphereGeometry(0.2, 14, 10), mats0(built), 0, 1.55, 0))
    body.position.copy(home)
    group.add(body)
    const entry = {
      npc: { id: who.id, name: who.name, kind, x: 0, y: 0 },
      home,
      tag: new THREE.Object3D(),
      sprite: null,
      body
    }
    let folk = null
    if (typeof ctx.rig === 'function') {
      try {
        folk = townsfolk({
          mapId: m.mapId === 'nox' ? 'nox' : 'city',
          entries: [entry],
          group,
          walkable: () => false,
          cx: 0.5,
          cz: 1,
          extras: {
            rig: (file) =>
              Promise.resolve(ctx.rig(file)).then((rig) => {
                if (!rig) throw new Error('sin modelo')
                return rig
              }),
            // El que tiene modelo propio atiende con el, como en la calle.
            has: ctx.has,
            prop: typeof ctx.prop === 'function' ? ctx.prop : null,
            budget: phone ? 'phone' : 'desktop'
          }
        })
      } catch (error) {
        console.warn('quien atiende queda como figura', error)
      }
    }
    return { who, folk, entry }
  }

  function mats0(built) {
    if (!built.skin) {
      built.skin = new THREE.MeshStandardMaterial({ color: 0xd8b090, roughness: 0.7 })
      built.mats.push(built.skin)
    }
    return built.skin
  }

  // Lo que trae la pagina (los GLB de Tripo) se comparte con su cache, y
  // quien atiende comparte el heroe de Tripo: va marcado con userData.shared y
  // no se libera. El resto es de la sala.
  function sharedNode(node) {
    for (let at = node; at; at = at.parent) if (at.userData && at.userData.shared) return true
    return false
  }

  function disposeRoom() {
    if (!room) return
    const old = room
    room = null
    if (old.keeper && old.keeper.folk) old.keeper.folk.dispose()
    const geometries = new Set(old.geoms)
    const materials = new Set(old.mats)
    old.group.traverse((node) => {
      if (!node.isMesh || sharedNode(node)) return
      // Las formas de objetos.js son de todos los lugares.
      if (node.isInstancedMesh) node.dispose()
      if (!node.geometry.userData.shared) geometries.add(node.geometry)
      for (const material of [node.material].flat()) {
        if (material && material !== hitMaterial) materials.add(material)
      }
    })
    scene.remove(old.group)
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) material.dispose()
    for (const texture of old.textures) texture.dispose()
    for (const one of old.displays) one.tag.texture.dispose()
  }

  // --- Lo elegido en el pedestal ------------------------------------------------

  function showFocus(m) {
    const line = m.pick
    const id = line ? line.id : null
    if (!room || room.focusId === id) return
    room.focusId = id
    const turn = room.turns.next()
    const r = room
    r.focus.clear()
    const shown = r.displays[m.cursor]
    if (!line || !shown) return
    const mount = shown.at.mount
    const size = turningSize(mount)
    // El plato guarda el tamano y la entrada: al cambiar un modelo por otro no salta.
    const plate = new THREE.Group()
    r.focus.add(plate)
    const put = (object, rank) => {
      const what = object && room === r ? r.turns.offer(turn, rank) : null
      if (!what) return
      plate.clear()
      plate.add(sized(object, size))
      if (what === 'swap') return
      r.flash = 1
      if (calm()) return
      plate.scale.setScalar(0.3)
      plate.userData.grow = { from: 0.3, to: 1, t: 0 }
    }
    // Enseguida, la copia liviana que cuelga de la pared (comparte su geometria).
    const copy = () => put(shown.item && shown.item.clone(true), RANK.copy)
    if (shown.item) copy()
    else shown.ready.then(copy)
    // Y cuando llega, el modelo entero. Lo hecho a mano ya es el de la pared.
    if (MADE.includes(mount)) return
    goodModel(line, mount, 1, r.mats).then((object) => {
      // Si el entero no cargo viene un repuesto: vale mas la copia de la pared,
      // llegue antes o despues.
      let spare = false
      if (object) object.traverse((node) => (spare = spare || !!node.userData.spare))
      put(object, spare ? RANK.spare : RANK.full)
    })
  }

  // --- Pintar ---------------------------------------------------------------------

  function redraw(name, key, draw) {
    if (drawn[name] === key) return
    drawn[name] = key
    draw()
  }

  function tagWords(tag, line, short) {
    const words = (short && short[tag]) || TAGS[tag] || TAGS.buy
    return pick(words) + (tag === 'locked' ? line.minLevel : '')
  }

  // Lo que dice la etiqueta de la pared: el precio de lo que se puede comprar, lo
  // forjado en la herreria, o como esta.
  function wallWords(tag, line, forge) {
    const price = tag === 'buy' || tag === 'poor' ? line.price + ' ●' : ''
    const fixed = forge ? (line.plus ? '+' + line.plus : '') : price
    if (fixed) return { long: fixed, short: fixed }
    return {
      long: tagWords(tag, line, WALL_TAGS),
      short: tagWords(tag, line, { ...WALL_TAGS, ...SHORT_TAGS })
    }
  }

  function paint(m) {
    const lang = (ctx.settings && ctx.settings.lang) || 'en'
    redraw('head', [lang, m.id, m.name, m.mapId, room && room.keeper.who.name].join('|'), () => {
      ui.title.textContent = pick(NAMES[m.id] || [title(tr(m.name)), title(m.name)])
      root.setAttribute('aria-label', ui.title.textContent)
      const who = room && room.keeper.who
      const named = who && who.name ? who.name : title(tr(m.keeper))
      const role = who && who.name && who.role ? ', ' + tr(who.role) : ''
      // En NOX la tienda se llama como su edificio; la herreria dice hasta donde mejora.
      let service =
        NAMES[m.id] && m.mapId === 'nox' && !m.smith ? ' <i>' + esc(title(tr(m.name))) + '</i>' : ''
      if (m.smith) service = ' <i>' + esc(L('up to +', 'hasta +') + m.smith.tier) + '</i>'
      ui.sub.innerHTML =
        esc(named) + (m.smith ? `<span class="s3-role">${esc(role)}</span>` : esc(role)) + service
    })
    const mats =
      m.smith && Array.isArray(m.smith.mats) ? m.smith.mats.filter((mat) => mat.have > 0) : []
    const matsKey = mats.map((mat) => mat.id + mat.have).join(',')
    redraw('purse', [lang, m.gold, m.level, m.potions, m.id, matsKey].join('|'), () => {
      ui.purse.innerHTML =
        `<span class="s3-pill">${esc(L('Gold', 'Oro'))} <b>${m.gold}</b></span>` +
        `<span class="s3-pill">${esc(L('Level', 'Nivel'))} <b>${m.level}</b></span>` +
        mats
          .map(
            (mat) => `<span class="s3-pill">${esc(title(tr(mat.name)))} <b>${mat.have}</b></span>`
          )
          .join('') +
        (m.id === 'potions' || (m.potions && !m.smith)
          ? `<span class="s3-pill">${esc(L('Potions', 'Pociones'))} <b>${m.potions}/${m.potionCap}</b></span>`
          : '')
    })
    const forge = !!m.smith
    const tags = m.lines.map((line) => (forge ? forgeTagOf(line) : tagOf(line, m)))
    // En la herreria cada objeto se nombra con lo forjado: "espada +2 rapida".
    const nameOf = (line) => title(tr(forge ? line.label : line.name))
    redraw(
      'strip',
      [lang, m.cursor, tags.join(','), m.lines.map((l) => l.id + (l.label || '')).join(',')].join(
        '|'
      ),
      () => {
        ui.strip.innerHTML = m.lines
          .map((line, i) => {
            const tag = tags[i]
            const tone = tag === 'equipped' || tag === 'owned' ? 'mine' : tag === 'buy' ? '' : 'no'
            const note =
              tag === 'buy' || tag === 'poor'
                ? line.price + ' ' + L('gold', 'oro')
                : tagWords(tag, line)
            return (
              `<button class="s3-chip ${i === m.cursor ? 'on' : ''} ${tone}" data-index="${i}">` +
              `${esc(nameOf(line))}<small>${esc(note)}</small></button>`
            )
          })
          .join('')
        const on = ui.strip.querySelector('.s3-chip.on')
        if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    )
    ui.tabs.hidden = !forge
    if (forge) paintTabs(m.smith, lang)
    const spots = spotsOf(m)
    redraw(
      'card',
      [
        lang,
        m.cursor,
        JSON.stringify(m.pick),
        forge ? JSON.stringify([m.smith.tab, m.smith.pick, m.smith.mats]) : JSON.stringify(m.worn),
        m.gold,
        m.confirm
      ].join('|'),
      () => {
        ui.one.innerHTML = forge ? forgeCard(m.smith, m.pick) : shopCard(m, m.pick)
        ui.acts.className =
          's3-acts' + (spots.extra ? '' : ' noextra') + (spots.talk ? '' : ' notalk')
        ui.acts.innerHTML = (forge ? forgeActionsOf(m.smith) : actionsOf(m)).map(button).join('')
        ui.keys.textContent = forge
          ? L(
              'Up/down choose · left/right change tab · drag the pedestal to turn it',
              'Arriba/abajo eligen · izq/der cambian de pestana · arrastra el pedestal'
            )
          : L(
              'Arrows choose · drag the pedestal to turn it',
              'Flechas eligen · arrastra el pedestal para girarlo'
            )
      }
    )
    // Lo que diria la ficha con cada otra cosa: guarda el alto de la mas grande. No
    // lleva el cursor en la clave, porque elegir no lo cambia.
    redraw(
      'rest',
      [
        lang,
        JSON.stringify(m.lines),
        forge ? m.smith.tab + JSON.stringify(m.smith.mats) : JSON.stringify(m.worn),
        m.gold,
        m.level,
        m.potions
      ].join('|'),
      () => {
        const cards = forge
          ? smithyChoices(session.runa).map((sm) => forgeCard(sm, m.lines[sm.cursor]))
          : m.lines.map((line) => shopCard(m, line))
        ui.rest.innerHTML = cards.map((card) => `<div class="s3-one">${card}</div>`).join('')
      }
    )
    // Lo ultimo que dijo el juego desde que se abrio: lo que paso.
    const runa = session && session.runa
    const log = runa && Array.isArray(runa.log) ? runa.log : []
    const last = heard ? newLine(heard, log) : ''
    if (!heard || last) {
      heard = log.slice()
      ui.said.textContent = last ? title(tr(last)) : ''
      if (last) {
        ui.said.classList.remove('new')
        void ui.said.offsetWidth
        ui.said.classList.add('new')
      }
    }
    if (room) placeTags(m, tags, forge)
  }

  // Las etiquetas en la sala: tagPlan dice cuales entran en este lienzo, de que
  // tamano y donde. Se rehace si cambian el lienzo o lo que dicen, no al elegir.
  function placeTags(m, tags, forge) {
    if (!framing()) return
    const words = m.lines.map((line, i) => wallWords(tags[i], line, forge))
    const key = JSON.stringify(words)
    if (room.tagsKey !== key || room.tags.view !== view) {
      room.tagsKey = key
      room.tags = { view, ...tagPlan({ spots: room.layout, words, ...view }) }
    }
    const seen = room.tags.seen[m.cursor] || []
    room.displays.forEach((one, i) => {
      const plan = room.tags.tags[i]
      const on = i === m.cursor
      one.label.visible = seen.includes(i)
      if (!one.label.visible) return
      one.label.position.set(plan.x, plan.y, plan.z)
      one.label.scale.set(plan.scale[0], plan.scale[1], 1)
      const look = [plan.text, tags[i], on].join('|')
      if (one.tagKey === look) return
      one.tagKey = look
      const tone = { equipped: 'ok', owned: 'ok', buy: 'gold' }[tags[i]] || 'no'
      drawTag(one.tag, plan.text, tone, on)
    })
  }

  // El lienzo de ahora con su encuadre: lo que tapan el titulo, arriba, y la tira,
  // abajo (px), cambia con lo que se lleva, no al elegir. Bajo el titulo entra una
  // etiqueta (33 px).
  function framing() {
    const w = ui.canvas.clientWidth
    const h = ui.canvas.clientHeight
    if (!w || !h) return null
    // Con getBoundingClientRect: el titulo y la tira crecen con --hud y el lienzo no.
    const top = Math.round(
      ui.head.getBoundingClientRect().bottom - ui.canvas.getBoundingClientRect().top
    )
    const bottom = Math.round(ui.strip.getBoundingClientRect().height)
    const key = [w, h, top, bottom].join('|')
    if (!view || view.key !== key) {
      const frame = frameFor(w / h, { top: (top + 33) / h, bottom: bottom / h })
      view = { key, w, h, top, bottom, frame }
    }
    return view
  }

  function button(a) {
    let text = pick(BUTTONS[a.id])
    if (a.id === 'buy' && a.price) text += ' · ' + a.price
    if (a.id === 'sell' && a.confirm) text = L('Sell anyway', 'Vender igual')
    if (a.id === 'sell' && a.paid) text += ' · ' + a.paid
    if (a.id === 'scrap' && a.confirm) text = L('Scrap for good', 'Desguazar del todo')
    const cls = [a.main ? 'main' : '', a.confirm ? 'warn' : ''].join(' ').trim()
    return (
      `<button class="${cls}" data-spot="${spotOf(a)}" data-key="${a.key}" ${a.ok ? '' : 'disabled'}>` +
      `${esc(text)}<kbd>${KEYS[a.key]}</kbd></button>`
    )
  }

  // La ficha de una cosa, igual en la tienda y en la herreria: los pedazos que
  // faltan quedan vacios. `price`, `cost` y `stats` ya vienen en HTML.
  function cardHtml({ name, tag, words, price, cost, stats, about, why }) {
    return (
      `<div class="s3-top"><div class="s3-name">${esc(name)}</div>` +
      `<span class="s3-tag ${tag || ''}">${esc(words || '')}</span></div>` +
      `<div class="s3-price">${price || ''}</div>${cost || ''}` +
      `<div class="s3-stats">${stats || ''}</div><div class="s3-about">${esc(about || '')}</div>` +
      `<div class="s3-why">${esc(why || '')}</div>`
    )
  }

  // Lo que dice la tienda de un renglon.
  function shopCard(m, line) {
    if (!line) return cardHtml({ name: L('Nothing for sale', 'No hay nada a la venta') })
    const worn = line.slot ? m.worn[line.slot] : null
    const tag = tagOf(line, m)
    const sale = line.sell && line.sell.ok ? line.sell.paid : 0
    const wornName = worn ? title(tr(worn.label || worn.name)) : ''
    const slot = line.slot && SLOT_NAMES[line.slot] ? pick(SLOT_NAMES[line.slot]) : ''
    const buy = actionsOf({ ...m, pick: line }).find((a) => a.id === 'buy')
    return cardHtml({
      name: title(tr(line.name)),
      tag,
      words: tagWords(tag, line),
      price:
        `<b>${line.price}</b> ${esc(L('gold', 'oro'))}` +
        (sale ? ` <small>${esc(L('they pay you', 'te pagan'))} ${sale}</small>` : ''),
      stats: rowsHtml(
        statRows(itemOf(line), worn),
        [worn ? L('Worn', 'Puesto') : L('Now', 'Ahora'), L('This', 'Este')],
        statText
      ),
      about:
        title(tr(line.about)) +
        (slot
          ? ' · ' +
            L('Goes on: ', 'Va en: ') +
            slot +
            (wornName ? ' (' + L('now ', 'ahora ') + wornName + ')' : '')
          : ''),
      why: buy && !buy.ok && buy.reason ? title(tr(buy.reason)) : ''
    })
  }

  function costHtml(cost, gain) {
    if (!cost) return ''
    const parts = []
    if (cost.gold) {
      parts.push(
        `<span class="${gain ? 'gain' : ''}">${gain ? '+' : ''}${cost.gold} ${esc(L('gold', 'oro'))}</span>`
      )
    }
    for (const mat of cost.mats || []) {
      const n = gain ? mat.n : mat.need
      const short = !gain && mat.have < mat.need
      const have = gain ? '' : ' (' + mat.have + ')'
      parts.push(
        `<span class="${gain ? 'gain' : short ? 'short' : ''}">${gain ? '+' : ''}${n} ${esc(tr(mat.name))}${have}</span>`
      )
    }
    return parts.length ? '<div class="s3-cost">' + parts.join('') + '</div>' : ''
  }

  // Los numeros en dos columnas, `heads`; `text` los escribe (statText o forgeText).
  function rowsHtml(rows, heads, text) {
    if (!rows.length) return ''
    return (
      `<span class="h"></span><span class="h n">${esc(heads[0])}</span>` +
      `<span class="h n">${esc(heads[1])}</span><span class="h"></span>` +
      rows
        .map((row) => {
          const cls = row.better === null ? '' : row.better ? 'up' : 'down'
          const arrow = row.better === null ? '' : row.diff > 0 ? '&#9650;' : '&#9660;'
          return (
            `<span>${esc(pick(row.name))}</span><span class="n">${esc(text(row.now, row.id))}</span>` +
            `<span class="n ${cls}">${esc(text(row.then, row.id))}</span><span class="${cls}">${arrow}</span>`
          )
        })
        .join('')
    )
  }

  function paintTabs(sm, lang) {
    redraw('tabs', [lang, sm.tab].join('|'), () => {
      ui.tabs.innerHTML = sm.tabs
        .map(
          (tab, i) =>
            `<button class="${tab === sm.tab ? 'on' : ''}" data-tab="${i}">${esc(pick(TABS[tab] || [tab, tab]))}</button>`
        )
        .join('')
    })
  }

  // La herreria: segun la pestana (mejorar, templar, desguazar), lo que cuesta en
  // oro y materiales y como queda. Todo sale de Runa.smithyModel().
  function forgeCard(sm, line) {
    const p = sm.pick
    if (!p || !line) {
      return cardHtml({ name: L('Bring something to forge', 'No llevas nada para forjar') })
    }
    const tag = forgeTagOf(line)
    const card = { name: title(tr(p.label)), tag, words: tagWords(tag, line) }
    let after = L('After', 'Despues')
    let rows = []
    let step = null
    if (sm.tab === 'mejorar') {
      step = p.upgrade
      if (step.cost) {
        card.price =
          `<b>+${step.plus - 1} &#8594; +${step.plus}</b> ` +
          `<small>${esc(L('up to +', 'hasta +') + sm.tier)}</small>`
      }
      card.cost = costHtml(step.cost, false)
      rows = forgeRows(p.now, step.after, sm.tps)
    } else if (sm.tab === 'templar') {
      step = p.temper
      const choice = step.options.find((one) => one.id === (step.choice || '')) || null
      card.price = choice ? '<b>' + esc(title(tr(choice.name))) + '</b>' : ''
      card.about = choice ? title(tr(choice.about)) : ''
      card.cost = costHtml(step.cost, false)
      rows = forgeRows(p.now, step.after, sm.tps)
    } else {
      step = p.salvage
      card.price = '<small>' + esc(L('You get', 'Te da')) + '</small>'
      card.about = step.confirm
        ? L('Enter again to scrap it for good.', 'Enter otra vez para desguazarlo del todo.')
        : L(
            'The item goes away; you can buy it again at +0.',
            'El objeto se va; se compra de nuevo a +0.'
          )
      card.cost = costHtml({ gold: step.gold, mats: step.mats }, true)
      rows = forgeRows(p.now, null, sm.tps)
      after = ''
    }
    card.stats = rowsHtml(rows, [L('Now', 'Ahora'), after], forgeText)
    card.why = !step.ok && step.reason ? title(tr(step.reason)) : ''
    return cardHtml(card)
  }

  // Los numeros del objeto de la tienda, de lib/content.js por la pagina: el
  // renglon trae id, nombre y precio; los numeros los pide al juego.
  function itemOf(line) {
    const runa = session && session.runa
    if (!runa || !runa.player || typeof runa.player.item !== 'function') return null
    return runa.player.item(line.id)
  }

  // --- Cada cuadro ----------------------------------------------------------------

  let last = 0
  const tmp = new THREE.Vector3()
  function frame(m) {
    const now = performance.now()
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    if (!framing()) return
    const { w, h, frame: base } = view
    if (size !== w + 'x' + h) {
      size = w + 'x' + h
      renderer.setSize(w, h, false)
    }
    if (camera.userData.base !== base) {
      camera.userData.base = base
      camera.fov = base.fov
      camera.aspect = w / h
      camera.setViewOffset(w, h, 0, -base.shift * h, w, h)
    }
    const t = now / 1000
    // La camara respira un poco, pero no sigue a lo elegido: entra todo, y si se
    // corriera, el segundo toque (que compra) caeria en otra cosa.
    const sway = calm() ? 0 : Math.sin(t * 0.35) * 0.06
    camera.position.set(
      base.pos[0] + sway,
      base.pos[1] + (calm() ? 0 : Math.sin(t * 0.5) * 0.02),
      base.pos[2]
    )
    camera.lookAt(...base.look)
    if (room) {
      // El fuego titila.
      const flicker = calm() ? 1 : 0.85 + Math.sin(t * 11) * 0.07 + Math.sin(t * 6.3) * 0.08
      room.fire.light.intensity = room.fire.base * flicker
      room.fire.coalMat.emissiveIntensity = 1.3 + flicker * 0.4
      // Lo elegido gira sobre el pedestal (o lo gira quien arrastra).
      if (!room.drag) room.spin += dt * (calm() ? 0.2 : 0.7)
      room.focus.rotation.y = room.spin
      room.focus.position.y =
        ROOM.pedestal.top + ROOM.pedestal.float + (calm() ? 0 : Math.sin(t * 1.4) * 0.04)
      for (const child of room.focus.children) {
        const grow = child.userData.grow
        if (!grow) continue
        grow.t = Math.min(1, grow.t + dt * 3)
        const k = 1 - Math.pow(1 - grow.t, 3)
        child.scale.setScalar(grow.from + (grow.to - grow.from) * k)
        if (grow.t >= 1) delete child.userData.grow
      }
      room.flash = Math.max(0, room.flash - dt * 1.5)
      room.ring.material.opacity = 0.55 + room.flash * 0.45 + Math.sin(t * 2.2) * 0.1
      room.ring.scale.setScalar(1 + room.flash * 0.25)
      // El halo, la flecha y la luz de lo elegido en la pared.
      const one = room.displays[m.cursor]
      if (one) {
        one.holder.getWorldPosition(tmp)
        tmp.y += one.glow
        room.halo.position.set(tmp.x, tmp.y, tmp.z - 0.05)
        room.halo.visible = true
        const { mark } = room.tags.tags[m.cursor]
        room.marker.visible = mark !== null
        room.marker.position.set(tmp.x, mark + Math.sin(t * 3) * 0.05, tmp.z + 0.1)
        room.marker.rotation.y = t * 2
        room.pickLight.intensity = 14
        room.pickLight.position.set(tmp.x, ROOM.height - 0.2, tmp.z + 2.2)
        room.pickLight.target.position.copy(tmp)
      } else {
        room.halo.visible = false
        room.marker.visible = false
        room.pickLight.intensity = 0
      }
      // Lo que tiene el mouse encima se acerca un poco.
      room.displays.forEach((d, i) => {
        if (!d.item) return
        const want = i === hover && i !== m.cursor ? 1.06 : i === m.cursor ? 1.08 : 1
        const s = d.item.userData.zoom || 1
        const next = s + (want - s) * Math.min(1, dt * 10)
        d.item.userData.zoom = next
        if (!d.item.userData.base) d.item.userData.base = d.item.scale.x
        d.item.scale.setScalar(d.item.userData.base * next)
      })
      // Las monedas del festejo.
      for (const c of room.coins) {
        if (c.life <= 0) continue
        c.life -= dt
        c.v.y -= 6 * dt
        c.mesh.position.addScaledVector(c.v, dt)
        c.mesh.rotation.x += dt * 9
        c.mesh.rotation.z += dt * 5
        if (c.life <= 0 || c.mesh.position.y < 0.02) c.mesh.visible = false
      }
      // Quien atiende mira hacia el que compra.
      if (room.keeper.folk) room.keeper.folk.update(t, { x: -1.2, z: 0.4 })
    }
    renderer.render(scene, camera)
  }

  // El festejo: monedas que saltan del mostrador (compra) o hacia quien vende,
  // y quien atiende asiente.
  function celebrate(kind) {
    if (!room) return
    if (room.keeper.folk) room.keeper.folk.greet(room.keeper.entry.npc.id)
    room.flash = 1
    if (calm() || (kind !== 'bought' && kind !== 'sold')) return
    const rand = Math.random
    const C = ROOM.counter
    const from = new THREE.Vector3(C.x + (kind === 'bought' ? 0.3 : 0), 1.1, C.z + 0.2)
    for (const c of room.coins) {
      c.mesh.visible = true
      c.mesh.position.copy(from)
      c.mesh.position.x += (rand() - 0.5) * 0.4
      // Comprar: el oro va al mostrador. Vender: sale hacia quien vende.
      const toward = kind === 'bought' ? -1 : 1
      c.v.set(toward * (0.6 + rand() * 1.2), 2.4 + rand() * 1.8, (rand() - 0.2) * 1.6)
      c.life = 1.4 + rand() * 0.5
    }
  }

  // --- Mostrar y esconder ------------------------------------------------------------

  function show() {
    if (shown) return
    shown = true
    root.hidden = false
    last = 0
  }

  function hide() {
    if (!shown) return
    shown = false
    root.hidden = true
    drawn = {}
    before = null
    heard = null
    hover = -1
  }

  // --- Lo que se toca ----------------------------------------------------------------

  function runaOpen() {
    const runa = session && session.runa
    return runa && (runa.shop || runa.smithy) ? runa : null
  }

  function press(key) {
    if (runaOpen()) session.press(key)
  }

  // Elegir es mover el cursor del juego, nada mas.
  function choose(index) {
    const runa = runaOpen()
    if (!runa || !model || !(index >= 0 && index < model.lines.length)) return false
    if (runa.smithy) {
      // Como las flechas del juego: elegir otro olvida el temple y la confirmacion.
      runa.smithyCursor = index
      runa.smithyTemper = null
      runa.smithyConfirm = false
      return true
    }
    runa.cursor = index
    runa.shopConfirm = null
    return true
  }

  function toTab(index) {
    const runa = runaOpen()
    if (!runa || !runa.smithy) return
    const count = (runa.smithyModel().tabs || []).length || 3
    const steps = (index - (Number(runa.smithyTab) || 0) + count) % count
    for (let i = 0; i < steps; i++) press('right')
  }

  function primary() {
    const runa = runaOpen()
    let main = null
    if (runa && runa.smithy) main = forgeActionsOf(runa.smithyModel()).find((a) => a.main && a.ok)
    else if (runa) main = actionsOf(runa.shopModel()).find((a) => a.main && a.ok)
    if (main) press(main.key)
  }

  root.addEventListener('click', (event) => {
    const target = event.target.closest('[data-key], [data-index], [data-tab]')
    if (!target || !root.contains(target)) return
    if (target.blur) target.blur()
    if (target.dataset.key) press(target.dataset.key)
    else if (target.dataset.tab) toTab(Number(target.dataset.tab))
    else choose(Number(target.dataset.index))
  })
  root.addEventListener('dblclick', (event) => {
    const target = event.target.closest('[data-index]')
    if (target && choose(Number(target.dataset.index))) primary()
  })
  root.addEventListener('contextmenu', (event) => event.preventDefault())

  // La sala con el mouse o el dedo: tocar un objeto lo elige, tocarlo otra vez
  // (o doble clic) hace lo principal, y arrastrar sobre el pedestal lo gira.
  let hover = -1
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  function hitAt(event) {
    if (!room || !camera) return { index: -1, pedestal: false }
    const rect = ui.canvas.getBoundingClientRect()
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    )
    raycaster.setFromCamera(pointer, camera)
    const hits = raycaster.intersectObjects(
      room.displays.map((d) => d.hit),
      false
    )
    if (hits.length) return { index: hits[0].object.userData.index, pedestal: false }
    const ped = raycaster.intersectObject(room.pedestal, true)
    return { index: -1, pedestal: ped.length > 0 }
  }
  function bindPointer() {
    let down = null
    ui.canvas.addEventListener('pointerdown', (event) => {
      const at = hitAt(event)
      down = { x: event.clientX, y: event.clientY, at, spin: room ? room.spin : 0, moved: false }
      if (at.pedestal && room) {
        room.drag = true
        ui.canvas.classList.add('drag')
        try {
          ui.canvas.setPointerCapture(event.pointerId)
        } catch {}
      }
    })
    ui.canvas.addEventListener('pointermove', (event) => {
      if (down && room && room.drag) {
        room.spin = down.spin + (event.clientX - down.x) * 0.012
        down.moved = true
        return
      }
      if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) down.moved = true
      if (event.pointerType === 'mouse') {
        const at = hitAt(event)
        hover = at.index
        ui.canvas.classList.toggle('point', at.index >= 0 || at.pedestal)
      }
    })
    const up = (event) => {
      const was = down
      down = null
      if (room) room.drag = null
      ui.canvas.classList.remove('drag')
      if (!was || was.moved || event.type === 'pointercancel') return
      const index = was.at.index
      if (index < 0) return
      // Tocar lo ya elegido hace lo principal (comprar o equipar).
      if (model && index === model.cursor && event.pointerType !== 'mouse') primary()
      else choose(index)
    }
    ui.canvas.addEventListener('pointerup', up)
    ui.canvas.addEventListener('pointercancel', up)
    ui.canvas.addEventListener('pointerleave', () => {
      hover = -1
    })
    ui.canvas.addEventListener('dblclick', (event) => {
      const at = hitAt(event)
      if (at.index >= 0 && choose(at.index)) primary()
    })
  }

  globalThis.runaShop = () => ({
    open: shown,
    shop: model ? model.id : null,
    map: model ? model.mapId : null,
    cursor: model ? model.cursor : null,
    selected: model && model.pick ? model.pick.id : null,
    items: model ? model.lines.map((line) => line.id) : [],
    gold: model ? model.gold : null,
    keeper: room
      ? { name: room.keeper.who.name, model: !!(room.keeper.entry && room.keeper.entry.rig) }
      : null,
    shown3d: room ? room.displays.filter((d) => d.item).map((d) => d.line.id) : [],
    focus: room ? room.focusId : null,
    focusReady: !!(room && room.focus.children.some((plate) => plate.children.length)),
    buttons: [...ui.acts.querySelectorAll('button')].map((b) => ({
      key: b.dataset.key,
      text: b.firstChild ? b.firstChild.textContent : '',
      disabled: b.disabled
    })),
    said: ui.said.textContent,
    error: failure ? String(failure.message || failure) : null
  })

  // La pantalla de texto de la pagina esta a la vista.
  function textShown() {
    const term = document.getElementById('term')
    return !!term && !term.hidden
  }

  function sync(st, next) {
    session = next || null
    const runa = session && session.runa
    const forge =
      !!st && st.overlay === 'smithy' && !!runa && typeof runa.smithyModel === 'function'
    if (
      !st ||
      !runa ||
      st.title ||
      st.naming ||
      (st.overlay !== 'shop' && !forge) ||
      (!forge && typeof runa.shopModel !== 'function')
    ) {
      // La ayuda (?) se abre encima: al cerrarla vuelve la sala.
      if (!st || st.overlay !== 'controls') visited = false
      hide()
      return false
    }
    // Si quien juega pidio la pantalla de texto (Tab) antes de entrar, queda esa.
    if (!visited && textShown()) {
      hide()
      return false
    }
    try {
      model = forge
        ? smithyView(runa.smithyModel(), {
            mapId: runa.walker ? runa.walker.mapId : '',
            potions: runa.player.potions
          })
        : runa.shopModel()
      if (!model || !setup()) {
        hide()
        return false
      }
      const key = model.id + ':' + model.mapId
      const ids = model.lines.map((line) => line.id).join(',')
      if (!room || room.key !== key || room.ids !== ids) {
        disposeRoom()
        room = buildRoom(model)
        drawn = {}
      }
      const happened = forge ? forgeEventOf(before, model) : eventOf(before, model)
      if (happened) {
        celebrate(happened)
        // Lo vendido o comprado cambia de modelo en el pedestal (el tuyo).
        room.flash = 1
      }
      before = model
      visited = true
      show()
      showFocus(model)
      paint(model)
      frame(model)
      failure = null
    } catch (error) {
      // Si algo se rompe, vuelve la pantalla de texto de siempre.
      failure = error
      console.warn('la tienda en 3D fallo, queda la de texto', error)
      hide()
      return false
    }
    return true
  }

  return { sync }
}
