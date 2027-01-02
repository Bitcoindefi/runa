// La pradera en 3D y el combate en el mapa.
//
// La pagina (tripo-heroe.html) la arma una vez con createMeadow(ctx) y la usa en
// la partida y en el recorrido libre. Devuelve null si no dibuja nada: entonces
// la pradera sigue en la pantalla de texto del juego, como hasta ahora.
//
// Recibe `ctx`: scene, camera, hero (el stickman y el heroe de Tripo), CX y CZ
// (lo que mide una celda), session() (la partida en marcha de juego.js, o null
// en el recorrido), bundle() (el modulo juego.js, o null si no cargo), figure(color)
// (una figura simple), label(texto) del mundo, text(nombre) (traduce) y L(en, es)
// (los textos propios en el idioma elegido). Opcional: shake(amount), el
// temblor de la camara de la pagina (el mismo del Coloso), y cue(kind, share),
// el sonido y la vibracion de un golpe (tripo-sonido.mjs).
//
// Devuelve:
//   provide(id)       los datos de un mapa que no viene del visor (como
//                     /world/<id>.json: width, height, rows, tiles, npcs...), por
//                     ejemplo 'field'; null si ese mapa no es suyo
//   worldAt(st)       { map, x, y } donde va el heroe cuando la partida esta en
//                     una zona sin mapa fijo (st es runaPage().live); null si no
//                     la dibuja en 3D
//   handlesCombat(st) true si el combate de ese momento se ve en 3D (la pagina no
//                     abre la pantalla de texto)
//   attack(mode, from) la pagina pide atacar: true aprieta (repite mientras
//                     siga), false suelta, 'tap' un turno solo, 'cancel' suelta
//                     todo y olvida lo guardado (pausa). from es la fuente
//                     ('key', 'button' o 'stick'): soltar una no corta las
//                     otras. Sale una tecla F por turno, cuando cae el golpe
//                     del anterior (tripo-combate.mjs CombatPace)
//   order(kind)       la pagina pide 'potion', 'guard' o 'retreat' (L2, L4,
//                     L5): sale en el proximo turno, antes que el ataque
//   charge()          lo cargado de las dos barras de la pelea en 3D, de 0 a 1
//                     ({ hero, foe }), o null sin pelea: para el boton Atacar
//   heroHp()          la vida del heroe que muestra la pelea en 3D (baja cuando
//                     se ve el golpe, no cuando el juego lo resolvio), o null
//   timeScale()       1, o casi 0 durante la pausa de un golpe (hit stop): la
//                     pagina la aplica a las animaciones del heroe
//   update(time, dt, st, world)  cada cuadro mientras se ve un mapa suyo:
//                     monstruos, golpes, numeros de dano (st es null en el
//                     recorrido; world es { map, built, data } de la pagina)
//   leave(mapId)      la pagina deja de mostrar el mapa mapId (cualquiera): si
//                     era suyo, sacar lo que agrego
//
// Las reglas son las del juego: la pradera es el Field de lib/field.js (el de la
// partida, o uno con semilla fija en el recorrido), los choques y los golpes los
// decide el juego y aca solo se dibuja lo que dice. worldAt ademas deja la celda
// en st.world, como los mapas fijos: asi la pagina camina en 8 direcciones y Tab
// muestra la pantalla de texto tambien en la pradera.
//
// Como se arma: el suelo sale de fieldGroundAt y va por buildWorld como cualquier
// mapa; los lugares (portones, cabana, cartel, cripta, portal, empalizadas) son
// mallas propias juntas en pocas geometrias, y los monstruos van con
// InstancedMesh por tipo: cada tipo cuesta una o dos llamadas de dibujo.
//
// Los lugares de adentro (los pisos de la cripta, los campamentos barbaros) usan
// el mismo combate y los mismos monstruos. Cada uno es una fabrica que se
// registra con addPlace(factory) (o llega en ctx.places) y recibe PARTS, las
// piezas de este modulo, asi no lo importa de vuelta. factory(PARTS) devuelve:
//
//   mode              el field.mode que dibuja: 'dungeon' o 'barbarian-camp'
//   data(field, names, ctx)   los datos del mapa de ese Field (lugares.js
//                     cryptData o campData, con build si no va por buildWorld)
//   landmarks(world, ctx, field)  opcional, al mostrarlo: { group, update(time,
//                     st, field), dispose() }; group va dentro de built.group
//   hint(st, field, touch, L)     opcional: la ayuda fuera de la pelea
//   leave(mapId)      opcional: la pagina deja de mostrarlo
//
// El id de su mapa sale de lugares.js placeId: crypt-<piso> o camp:<id>. Sin un
// lugar registrado para ese modo, worldAt da null y el juego sigue en texto.
// ctx.cc0(path) trae un modelo libre de assets/cc0 (cc0Library, abajo).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { placeId, placeOfId } from './lugares.js'
import { cryptPlace } from './cripta.js'
import { campPlace } from './campamento.js'
import {
  turnEvents,
  readout,
  charge,
  hitStopMs,
  shakeOf,
  numberScale,
  fitLabel,
  stackLabel,
  nearFoes,
  CombatPace,
  HitStop,
  ACTION_KEYS,
  IMPACT_GAP,
  turnLead,
  turnCharges,
  chargeLine,
  chargeAt,
  barLayout,
  blowStart,
  clipRoles,
  figureAction,
  FOE_BODIES,
  figureCap,
  foeClips,
  fallLines
} from './combate.js'
import { SWING } from './vecinos.js'
import { hireHere } from './grupo-datos.js'
import { CRAFTS, STYLES, arcOf, landsOf, styleOf } from './golpes.js'
import { placeObjects } from './objetos.js'
import { conPintura, esDe, pintar } from './pintura.js'

// Este modulo corre en el navegador; el lint del repo lo revisa como codigo de Node.
const { document, performance } = globalThis

// La semilla de la pradera del recorrido: siempre la misma, como un mapa fijo.
const TOUR_SEED = 2026
// Una celda mide CX de ancho y CZ de fondo (tripo-mundo.js); createMeadow los
// toma de la pagina.
let CX = 0.5
let CZ = 1
const wx = (x) => (x + 0.5) * CX
const wz = (y) => (y + 0.5) * CZ

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

// ---------------------------------------------------------------------------
// El mapa: el suelo del juego en el vocabulario de tripo-mundo.js.

// Como la tabla TILES del juego. `solid` solo frena en el recorrido libre: en
// la partida, los choques los decide el juego.
function meadowTiles(names) {
  return {
    '`': { id: 'quiet-ground', name: 'el pasto', solid: false },
    ',': { id: 'grass', name: 'el pasto', solid: false },
    '"': { id: 'tall-grass', name: 'el pasto alto', solid: false },
    '*': { id: 'flower', name: 'unas flores', solid: false },
    '.': { id: 'road', name: 'el camino', solid: false },
    '%': { id: 'gravel', name: 'la grava', solid: false },
    ';': { id: 'cobble', name: 'los adoquines', solid: false },
    '=': { id: 'flagstone', name: 'las losas', solid: false },
    o: { id: 'rock', name: 'una piedra', solid: true },
    t: { id: 'tree', name: 'un arbol', solid: true },
    // Lo que tapa una pieza dibujada aca (la empalizada, la cabana, un menhir):
    // debajo queda una losa baja.
    '&': { id: 'rubble', name: names.solid, solid: true },
    '<': {
      id: 'gate.city',
      name: names.runa,
      solid: false,
      enter: { kind: 'travel', to: 'city' }
    },
    N: { id: 'gate.nox', name: names.nox, solid: false, enter: { kind: 'travel', to: 'nox' } },
    X: { id: 'gate.crypt', name: names.crypt, solid: false, enter: { kind: 'crypt' } },
    O: {
      id: 'gate.portal',
      name: names.portal,
      solid: false,
      enter: { kind: 'travel', to: 'boss' }
    }
  }
}

// El suelo de fieldGroundAt en el de la vista 3D: el camino de tierra es ':' en
// la terminal y '.' en el mundo; el '.' del anillo cercano es pasto.
const SOIL = { ':': '.', '%': '%', ',': ',', '"': '"', '*': '*', o: 'o', '.': ',' }

// Ruido suave de valor en celdas de `size`: manchas que no siguen la grilla.
function smoothNoise(x, y, size, seed) {
  const fx = x / size
  const fy = y / size
  const ix = Math.floor(fx)
  const iy = Math.floor(fy)
  const tx = fx - ix
  const ty = fy - iy
  const sx = tx * tx * (3 - 2 * tx)
  const sy = ty * ty * (3 - 2 * ty)
  const at = (a, b) => hash(a + seed * 131, b - seed * 71)
  const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx
  const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx
  return top + (bottom - top) * sy
}

// Las celdas de un arte anclado como lo pinta Field.render: la celda (col, row)
// del arte cae en `point`. visit(x, y, ch) por cada celda dentro del mapa.
function eachArt(width, height, art, point, anchorRow, anchorCol, visit) {
  for (let sy = 0; sy < art.length; sy++) {
    const line = art[sy]
    for (let sx = 0; sx < line.length; sx++) {
      const x = point.x + sx - anchorCol
      const y = point.y + sy - anchorRow
      if (x >= 0 && y >= 0 && x < width && y < height) visit(x, y, line[sx])
    }
  }
}

// Cuanto falta, en celdas visuales (una fila vale dos columnas, Y_SCALE), hasta
// el camino: 0 sobre el camino, hasta `cap` lejos. Sale del suelo del juego, asi
// no se copia la geometria de los caminos: el camino es ':' (la grava '%' del
// camino queda adentro de esa banda; la suelta del yermo no es camino).
function roadField(ground, width, height, cap = 6) {
  const far = new Float32Array(width * height).fill(cap)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (ground[y * width + x] !== ':') continue
      for (let dy = -3; dy <= 3; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height) continue
        for (let dx = -cap; dx <= cap; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= width) continue
          const d = Math.hypot(dx, dy * 2)
          const i = ny * width + nx
          if (d < far[i]) far[i] = d
        }
      }
    }
  }
  return far
}

// La pradera de un Field como datos de mapa (/world/<id>.json): el suelo de
// fieldGroundAt y, encima, el piso de cada lugar y lo que frena en el recorrido.
// Las piezas (portones, cabana, cripta, portal, empalizadas) las dibuja este
// modulo con `meadow`, el plano de donde va cada una.
function meadowMap(kit, field, names) {
  const { width, height } = field
  const ground = new Array(width * height)
  const rows = Array.from({ length: height }, () => new Array(width).fill('`'))
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = kit.groundAt(field, x, y)
      ground[y * width + x] = ch
      rows[y][x] = SOIL[ch] || '`'
    }
  }
  const road = roadField(ground, width, height)
  const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height
  const put = (x, y, ch) => {
    if (inside(x, y)) rows[y][x] = ch
  }
  const away = (x, y) => (inside(x, y) ? road[y * width + x] : 0)

  // El yermo del este se seca: manchas grandes de tierra pelada, cada vez mas
  // hacia NOX, alisadas para que no queden celdas sueltas. Las pizcas de grava
  // que el juego siembra lejos del camino quedan como pasto, y en el anillo
  // cercano crecen matas de flores.
  const dry = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rows[y][x] === '%' && away(x, y) > 1.5) rows[y][x] = ','
      const k = Math.min(1, Math.max(0, (x - 96) / 80))
      if (k > 0 && away(x, y) >= 2.5 && smoothNoise(x, y * 2, 13, 3) > 0.8 - k * 0.12) {
        dry[y * width + x] = 1
      }
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    const was = dry.slice()
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let n = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (inside(x + dx, y + dy) && was[(y + dy) * width + x + dx]) n++
          }
        }
        dry[y * width + x] = n >= 5 ? 1 : 0
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = rows[y][x]
      if (ch !== '`' && ch !== ',') continue
      if (dry[y * width + x]) rows[y][x] = '.'
      else if (x < 80 && away(x, y) >= 3 && smoothNoise(x, y * 2, 5, 8) > 0.86) rows[y][x] = '*'
    }
  }

  const gate = { ...field.gate }
  const nox = { ...field.noxGate }
  const crypt = { ...field.dungeonEntrance }
  const portal = { ...field.worldBossPortal }
  // Los lugares fijos de Field.render: el cruce y el puesto del guardabosques.
  const crossroads = { x: 66, y: gate.y }
  const ranger = { x: 50, y: 33 }

  // Un rectangulo de un suelo: en la grilla de la terminal los bordes rectos se
  // ven prolijos y los redondos, en escalera.
  const yard = (x0, x1, y0, y1, ch) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, ch)
  }
  // Un patio de adoquines frente al porton de RUNA y uno de losas oscuras
  // frente al de NOX, con el camino empedrado que sale de cada uno.
  yard(0, 8, gate.y - 4, gate.y + 4, ';')
  yard(9, 21, gate.y - 1, gate.y + 1, ';')
  yard(width - 9, width - 1, nox.y - 4, nox.y + 4, '=')
  yard(width - 22, width - 10, nox.y - 1, nox.y + 1, '=')

  // La cabana del guardabosques (la mitad de su arte) y su escalon.
  const cabin = { x0: ranger.x - 7, x1: ranger.x + 2, y0: ranger.y - 3, y1: ranger.y }
  for (let y = cabin.y0; y <= cabin.y1; y++) {
    for (let x = cabin.x0; x <= cabin.x1; x++) put(x, y, '&')
  }
  for (let x = ranger.x - 4; x <= ranger.x - 1; x++) put(x, ranger.y + 1, ';')
  // El poste del cruce, al sur del camino, entre "portal" y "cripta".
  const post = { x: crossroads.x, y: crossroads.y + 2 }
  put(post.x, post.y, '&')

  // La cripta: el mausoleo al noreste de la puerta X (afuera del camino), losas
  // y braseros junto a la escalera, lapidas en el resto del arte.
  const tomb = { x0: crypt.x + 3, x1: crypt.x + 13, y0: crypt.y - 8, y1: crypt.y - 3 }
  yard(crypt.x - 4, crypt.x + 5, crypt.y - 1, crypt.y + 2, '=')
  for (let y = tomb.y0; y <= tomb.y1; y++) for (let x = tomb.x0; x <= tomb.x1; x++) put(x, y, '&')
  const braziers = [
    { x: crypt.x - 3, y: crypt.y + 1 },
    { x: crypt.x + 3, y: crypt.y + 1 }
  ]
  for (const b of braziers) put(b.x, b.y, '&')
  const graves = []
  for (let y = crypt.y - 9; y <= crypt.y + 3; y++) {
    for (let x = crypt.x - 15; x <= crypt.x + 17; x++) {
      if (!inside(x, y) || away(x, y) < 3.4) continue
      if (x >= tomb.x0 - 1 && x <= tomb.x1 + 1 && y >= tomb.y0 - 1 && y <= tomb.y1 + 1) continue
      if (Math.abs(x - crypt.x) < 5 && Math.abs(y - crypt.y) < 3) continue
      if (hash(x * 7, y * 13) > 0.09) continue
      if (graves.some((g) => Math.abs(g.x - x) < 3 && Math.abs(g.y - y) < 2)) continue
      graves.push({ x, y, k: hash(x, y) })
      put(x, y, '&')
    }
  }

  // El portal: menhires en circulo, salvo donde llega el camino, y dos
  // cristales como los <> del arte. El piso redondo de losas es una malla
  // (buildLandmarks): en la grilla saldria en escalera.
  const stones = []
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13
    const x = Math.round(portal.x + Math.cos(a) * 10.5)
    const y = Math.round(portal.y + Math.sin(a) * 5.2)
    if (!inside(x, y) || away(x, y) < 3.2) continue
    stones.push({ x, y, k: hash(x, y) })
    put(x, y, '&')
  }
  const crystals = [
    { x: portal.x - 7, y: portal.y - 3 },
    { x: portal.x + 7, y: portal.y - 3 }
  ]
  for (const c of crystals) put(c.x, c.y, '&')

  // Las empalizadas frenan en el juego (settlementStructureAt): ahi va la losa;
  // adentro, tierra pisada.
  const camps = []
  for (const settlement of field.settlements) {
    const art = kit.camp(settlement.name)
    const row = art.findIndex((line) => line.includes('J'))
    const col = art[row].indexOf('J')
    eachArt(width, height, art, settlement, row, col, (x, y, ch) => {
      put(x, y, ch === ' ' ? '.' : '&')
    })
    camps.push({
      id: settlement.id,
      name: settlement.name,
      x: settlement.x,
      y: settlement.y,
      // Donde cae la columna 0 y la fila 0 del arte.
      left: settlement.x - col,
      top: settlement.y - row
    })
  }

  // Las puertas del juego, en su celda.
  put(gate.x, gate.y, '<')
  put(nox.x, nox.y, 'N')
  put(crypt.x, crypt.y, 'X')
  put(portal.x, portal.y, 'O')

  return {
    id: 'field',
    kind: 'map',
    name: 'pradera',
    width,
    height,
    rows: rows.map((line) => line.join('')),
    tiles: meadowTiles(names),
    npcs: [
      ...field.guides.map((guide) => ({
        id: guide.id,
        name: guide.name,
        role: guide.role,
        line: guide.line,
        // El dibujo de tunica verde y morral: el de una guardabosques.
        kind: 'resident',
        action: null,
        x: guide.x,
        y: guide.y,
        color: 'green'
      })),
      // Los aventureros, en su campamento hasta que la partida diga donde andan.
      // Van todos: el que esta con el heroe vuelve cuando termina su contrato.
      ...(field.patrols ? field.patrols.everyone() : []).map((who) => ({
        id: who.id,
        name: who.name,
        role: who.role,
        line: who.tips[0],
        kind: 'adventurer',
        craft: who.craft,
        elf: !!who.elf,
        action: null,
        x: who.camp[0],
        y: who.camp[1],
        color: 'green'
      }))
    ],
    landmarks: [],
    bare: true,
    // Donde arranca el recorrido: al lado del porton de RUNA, como en la partida.
    start: [gate.x + 1, gate.y],
    meadow: {
      width,
      height,
      gate,
      nox,
      crypt,
      portal,
      crossroads,
      ranger,
      cabin,
      post,
      tomb,
      braziers,
      graves,
      stones,
      crystals,
      camps,
      guides: field.guides.map(({ name, x, y }) => ({ name, x, y }))
    }
  }
}

// ---------------------------------------------------------------------------
// Piezas: geometria sin indices con color y brillo por vertice, para juntar
// muchas en una sola malla (un dibujado).

const M4 = new THREE.Matrix4()
const Q4 = new THREE.Quaternion()
const E3 = new THREE.Euler()
const V3 = new THREE.Vector3()
const TURN = new THREE.Quaternion()
const S3 = new THREE.Vector3()

function piece(geometry, hex, glow = 0) {
  const { type } = geometry
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position') g.deleteAttribute(name)
  }
  g.computeVertexNormals()
  const n = g.attributes.position.count
  const color = new THREE.Color(hex)
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    colors[i * 3] = color.r
    colors[i * 3 + 1] = color.g
    colors[i * 3 + 2] = color.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1))
  return pintar(g, type, hex)
}

// Lleva una pieza a su lugar: posicion, giro en x, y, z (en ese orden) y escala.
function place(g, x, y, z, o = {}) {
  E3.set(o.rx || 0, o.ry || 0, o.rz || 0)
  Q4.setFromEuler(E3)
  const sx = o.sx === undefined ? 1 : o.sx
  const sy = o.sy === undefined ? sx : o.sy
  const sz = o.sz === undefined ? sx : o.sz
  M4.compose(V3.set(x, y, z), Q4, S3.set(sx, sy, sz))
  g.applyMatrix4(M4)
  return g
}

// Un juego de piezas que termina en una geometria. `o` lleva el giro (rx, ry,
// rz), la escala (sx, sy, sz) y el brillo (glow) de cada pieza.
class Kit {
  constructor() {
    this.parts = []
  }

  add(geometry, hex, x, y, z, o = {}) {
    const g = place(piece(geometry, hex, o.glow || 0), x, y, z, o)
    this.parts.push(g)
    return g
  }

  box(w, h, d, x, y, z, hex, o) {
    return this.add(new THREE.BoxGeometry(w, h, d), hex, x, y, z, o)
  }

  cyl(top, bottom, h, segments, x, y, z, hex, o) {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, segments), hex, x, y, z, o)
  }

  cone(r, h, segments, x, y, z, hex, o) {
    return this.add(new THREE.ConeGeometry(r, h, segments), hex, x, y, z, o)
  }

  ball(r, x, y, z, hex, o = {}) {
    const detail = o.detail === undefined ? 1 : o.detail
    return this.add(new THREE.IcosahedronGeometry(r, detail), hex, x, y, z, o)
  }

  // Un palo de a hacia b (puntos [x, y, z]) de radio r, que se afina a `tip`.
  stick(a, b, r, hex, o = {}) {
    const from = new THREE.Vector3(...a)
    const to = new THREE.Vector3(...b)
    const tip = o.tip === undefined ? r : o.tip
    const g = piece(
      new THREE.CylinderGeometry(tip, r, from.distanceTo(to), o.segments || 5),
      hex,
      o.glow || 0
    )
    Q4.setFromUnitVectors(V3.set(0, 1, 0), to.clone().sub(from).normalize())
    M4.compose(from.clone().add(to).multiplyScalar(0.5), Q4, S3.set(1, 1, 1))
    g.applyMatrix4(M4)
    this.parts.push(g)
    return g
  }

  geometry() {
    return this.parts.length ? mergeGeometries(this.parts) : null
  }
}

// Material con color por vertice y brillo propio: el atributo `glow` suma luz
// emitida del mismo color (ventanas, runas, ojos). `pulse` es un uniform que lo
// multiplica, para lo que late. Con `pintado`, cada pieza lleva la pintura de su material
// (pintura.js).
function glowMaterial({ pintado = false, ...options } = {}, pulse = null) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.85,
    ...options
  })
  material.onBeforeCompile = (shader) => {
    if (pulse) shader.uniforms.glowPulse = pulse
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float glow;\nvarying float vGlow;'
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vGlow;' + (pulse ? '\nuniform float glowPulse;' : '')
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow' +
          (pulse ? ' * glowPulse;' : ';')
      )
    if (pintado) conPintura(shader)
  }
  material.customProgramCacheKey = () =>
    (pulse ? 'runa-glow-pulse' : 'runa-glow') + (pintado ? '-pintado' : '')
  return material
}

// Llamas: color por vertice, se suman a lo de atras y tiemblan con el reloj. El
// atributo `glow` dice que tan arriba de su llama esta cada vertice.
function flameMaterial(clock) {
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float clock;\nattribute float glow;\nvarying float vFlick;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float seed = position.x * 2.3 + position.z * 3.1;
        transformed.x += sin( clock * 9.0 + seed ) * 0.05 * glow;
        transformed.z += cos( clock * 7.0 + seed ) * 0.05 * glow;
        transformed.y += sin( clock * 11.0 + seed * 1.7 ) * 0.06 * glow;
        vFlick = 0.8 + 0.25 * sin( clock * 13.0 + seed * 3.0 );`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFlick;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= vFlick;'
      )
  }
  material.customProgramCacheKey = () => 'runa-flame'
  return material
}

// Una llama de alto h en (x, y, z): dos conos, rojo afuera y amarillo adentro.
// tint cambia los colores (verde en la cripta, turquesa en NOX).
function flame(kit, x, y, z, h, tint = null) {
  const low = tint ? tint[0] : 0xffd27a
  const high = tint ? tint[1] : 0xff5a1a
  for (const [r, k, c] of [
    [0.16, 1, high],
    [0.1, 0.65, low]
  ]) {
    const tall = h * k
    const g = piece(new THREE.ConeGeometry(r * (h / 0.6), tall, 6, 1, true), c, 0)
    const position = g.attributes.position
    const glow = g.attributes.glow
    for (let i = 0; i < position.count; i++) glow.setX(i, (position.getY(i) + tall / 2) / tall)
    kit.parts.push(place(g, x, y + tall / 2, z))
  }
}

// ---------------------------------------------------------------------------
// Los lugares de la pradera.

const LOOK = {
  runa: {
    stone: 0xd6c39b,
    dark: 0xa8946c,
    roof: 0xa8462c,
    banner: 0xb8362a,
    emblem: 0xe7b84a,
    glow: 0xffb050,
    beyond: 0x8a6a3a
  },
  nox: {
    stone: 0x3d3849,
    dark: 0x262230,
    roof: 0x1f2838,
    banner: 0x5b2f9e,
    emblem: 0x5fe8c8,
    glow: 0x8f6bff,
    beyond: 0x3a2a6a
  }
}
const WOOD = 0x6b4a2c
const WOOD_DARK = 0x4a3220
const IRON = 0x3c3c40
const BONE = 0xe8e2cc
// De que es lo que su color no dice solo (pintura.js materialDe).
esDe('liso', IRON, BONE, 0xd8b050, 0xf2c94a, 0xe7b84a)
esDe('ladrillo', ...[LOOK.runa, LOOK.nox].flatMap((look) => [look.stone, look.dark]))
esDe('teja', 0x3f5a36, LOOK.runa.roof, LOOK.nox.roof)
esDe('paja', 0x9a8250)
esDe('cuero', 0xa88a60, 0x8a6a48)

// Una muralla de reino a lo largo del borde del mapa (oeste para RUNA, este
// para NOX), con torres y el porton en la fila de la puerta del juego. Queda
// toda afuera del mapa: el heroe nunca la atraviesa.
function kingdomWall(kit, flames, layout, side) {
  const look = LOOK[side]
  const west = side === 'runa'
  const W = layout.width * CX
  const H = layout.height * CZ
  const door = west ? layout.gate : layout.nox
  const gz = wz(door.y)
  const thick = 1.8
  // La cara de la muralla que mira a la pradera, y hacia donde queda afuera.
  const face = west ? -1.0 : W + 1.0
  const out = west ? -1 : 1
  const cx = face + (out * thick) / 2
  const tall = 5.4
  const open = 1.7
  const tower = open + 3.2
  const lo = -16
  const hi = H + 16
  // Panos por tramos de 4 m, cada uno de un tono apenas distinto, con almenas
  // del lado de la pradera y el camino de ronda arriba.
  for (const [a, b] of [
    [lo, gz - tower - 1.4],
    [gz + tower + 1.4, hi]
  ]) {
    for (let z = a; z < b; z += 4) {
      const end = Math.min(b, z + 4)
      const tone = new THREE.Color(look.stone)
        .offsetHSL(0, 0, (hash(Math.round(z), 7) - 0.5) * 0.06)
        .getHex()
      esDe('ladrillo', tone)
      kit.box(thick, tall, end - z, cx, tall / 2, (z + end) / 2, tone)
      for (let m = z + 0.4; m < end - 0.3; m += 1.3) {
        kit.box(0.5, 0.7, 0.7, face + out * 0.25, tall + 0.35, m + 0.35, look.dark)
      }
    }
    kit.box(thick - 0.5, 0.12, b - a, cx + out * 0.2, tall + 0.06, (a + b) / 2, look.dark)
  }
  // Torres redondas: el par del porton y una cada 22 m, apoyadas por fuera.
  const towers = [gz - tower, gz + tower]
  for (let z = gz - 22; z > lo + 3; z -= 22) towers.push(z)
  for (let z = gz + 22; z < hi - 3; z += 22) towers.push(z)
  towers.forEach((z, i) => {
    const big = i < 2
    const r = big ? 1.9 : 1.5
    const h = big ? 6.6 : 6.4
    const tx = face + out * (r + 0.1)
    kit.cyl(r, r + 0.15, h, 14, tx, h / 2, z, look.stone)
    kit.cyl(r + 0.25, r + 0.25, 0.3, 14, tx, h - 0.15, z, look.dark)
    if (west) kit.cone(r + 0.4, big ? 3.2 : 2.8, 14, tx, h + (big ? 1.6 : 1.4), z, look.roof)
    else {
      kit.cone(r + 0.3, big ? 5.4 : 4.6, 8, tx, h + (big ? 2.7 : 2.3), z, look.roof)
      // Las vetas que brillan en NOX, del lado de la pradera.
      for (const turn of [-0.6, 0, 0.6]) {
        const a = Math.PI + turn
        kit.box(
          0.09,
          h - 1.4,
          0.09,
          tx + Math.cos(a) * (r + 0.04),
          (h - 1.4) / 2 + 0.5,
          z + Math.sin(a) * (r + 0.04),
          look.emblem,
          { glow: 1.4 }
        )
      }
    }
    // Una ventana encendida del lado de la pradera.
    kit.box(0.14, 0.8, 0.45, tx - out * r, h * 0.62, z, look.glow, { glow: 1.1 })
    if (big) {
      // El estandarte colgado frente a la torre, con su emblema.
      const surface = tx - out * (r + 0.05)
      kit.box(0.06, 2.8, 1.1, surface, 4.6, z, look.banner)
      kit.box(0.07, 0.6, 0.5, surface - out * 0.01, 4.9, z, look.emblem, { glow: 0.35 })
      kit.box(0.06, 0.12, 1.25, surface, 6.05, z, WOOD_DARK)
    }
  })
  // El porton: el arco, las dovelas, el rastrillo levantado y, al fondo, la luz
  // de la ciudad (o la violeta de NOX).
  const half = tower - 0.2
  const shape = new THREE.Shape()
  shape.moveTo(-half, 0)
  shape.lineTo(half, 0)
  shape.lineTo(half, tall + 0.4)
  shape.lineTo(-half, tall + 0.4)
  shape.lineTo(-half, 0)
  const hole = new THREE.Path()
  hole.moveTo(-open, 0)
  hole.lineTo(-open, 2.2)
  hole.absarc(0, 2.2, open, Math.PI, 0, true)
  hole.lineTo(open, 0)
  hole.lineTo(-open, 0)
  shape.holes.push(hole)
  const depth = thick + 0.2
  const arch = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 })
  // El dibujo va en x, y; girado, su x queda a lo largo de la muralla (z del
  // mundo) y la extrusion la atraviesa.
  kit.add(arch, look.stone, face - out * 0.1, 0, gz, { ry: west ? -Math.PI / 2 : Math.PI / 2 })
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI - (i / 8) * Math.PI
    kit.box(
      0.14,
      0.45,
      0.3,
      face - out * 0.16,
      2.2 + Math.sin(a) * (open + 0.13),
      gz + Math.cos(a) * (open + 0.13),
      look.dark,
      { rx: Math.PI / 2 - a }
    )
  }
  for (let i = -3; i <= 3; i++) {
    kit.box(0.08, 1.3, 0.08, cx, 3.35, gz + i * 0.48, IRON)
    kit.cone(0.06, 0.18, 4, cx, 2.62, gz + i * 0.48, IRON, { rx: Math.PI })
  }
  kit.box(0.08, 0.1, open * 2, cx, 3.0, gz, IRON)
  kit.box(0.2, 3.9, open * 2 + 0.2, face + out * (thick - 0.1), 1.95, gz, look.beyond, {
    glow: west ? 0.55 : 0.8
  })
  // El umbral: las losas del camino siguen bajo el arco hasta el borde del mapa.
  const edge = west ? 0 : W
  const deep = Math.abs(face - edge) + thick
  kit.box(
    deep,
    0.05,
    open * 2 + 0.6,
    edge + (out * deep) / 2,
    0.025,
    gz,
    west ? 0x8f897b : 0x3e3a46
  )
  // Antorchas a los lados del arco.
  for (const z of [gz - open - 0.6, gz + open + 0.6]) {
    kit.box(0.12, 0.5, 0.12, face - out * 0.2, 2.7, z, IRON)
    flames.push([face - out * 0.24, 2.95, z, 0.5, west ? null : [0xa0fff0, 0x3fc8b0]])
  }
}

// La cabana del puesto del guardabosques: troncos, techo a dos aguas, la
// puerta al camino, el pizarron de mapas, un farol y la lena.
function rangerCabin(kit, flames, layout) {
  const { cabin, ranger } = layout
  const x0 = cabin.x0 * CX + 0.1
  const x1 = (cabin.x1 + 1) * CX - 0.1
  const z0 = cabin.y0 * CZ + 0.3
  const z1 = (cabin.y1 + 1) * CZ - 0.2
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const w = x1 - x0
  const d = z1 - z0
  const logs = 8
  const r = 0.14
  kit.box(w + 0.3, 0.18, d + 0.3, cx, 0.09, cz, 0x5a4634)
  for (let i = 0; i < logs; i++) {
    const y = 0.25 + i * r * 1.85
    const tone = i % 2 ? WOOD : 0x7a5634
    kit.cyl(r, r, w + 0.3, 7, cx, y, z0, tone, { rz: Math.PI / 2 })
    kit.cyl(r, r, w + 0.3, 7, cx, y, z1, tone, { rz: Math.PI / 2 })
    kit.cyl(r, r, d + 0.3, 7, x0, y + r * 0.9, cz, tone, { rx: Math.PI / 2 })
    kit.cyl(r, r, d + 0.3, 7, x1, y + r * 0.9, cz, tone, { rx: Math.PI / 2 })
  }
  const wall = 0.25 + logs * r * 1.85
  // Los hastiales y el techo de tejuelas verdes, con alero y cumbrera.
  const rise = 1.5
  for (const x of [x0, x1]) {
    const gable = new THREE.Shape()
    gable.moveTo(-d / 2, 0)
    gable.lineTo(d / 2, 0)
    gable.lineTo(0, rise)
    gable.lineTo(-d / 2, 0)
    kit.add(
      new THREE.ExtrudeGeometry(gable, { depth: 0.24, bevelEnabled: false }),
      0x7a5634,
      x - 0.12,
      wall,
      cz,
      { ry: Math.PI / 2 }
    )
  }
  const slope = Math.atan2(rise, d / 2)
  const span = Math.hypot(rise, d / 2) + 0.45
  for (const side of [-1, 1]) {
    kit.box(w + 0.9, 0.16, span, cx, wall + rise / 2 + 0.08, cz + side * (d / 4 + 0.08), 0x3f5a36, {
      rx: side * slope,
      // Las tejuelas solapan hacia abajo de los dos lados.
      ry: side > 0 ? Math.PI : 0
    })
  }
  kit.box(w + 0.95, 0.14, 0.22, cx, wall + rise + 0.1, cz, 0x2f4428)
  kit.box(0.5, 1.6, 0.5, x0 + 0.6, wall + rise * 0.55, cz - 0.4, 0x7a746a)
  // La puerta y la ventana en la fachada sur, y el farol encendido.
  const door = wx(ranger.x - 2.5)
  kit.box(0.95, 1.75, 0.1, door, 0.95, z1 + 0.12, WOOD_DARK)
  kit.box(0.08, 0.08, 0.06, door + 0.3, 1.0, z1 + 0.2, 0xd8b050)
  kit.box(0.7, 0.55, 0.08, cx - 1.4, 1.35, z1 + 0.14, 0xffc879, { glow: 0.9 })
  kit.box(0.82, 0.08, 0.14, cx - 1.4, 1.05, z1 + 0.16, WOOD)
  kit.box(0.08, 2.1, 0.08, door - 0.75, 1.05, z1 + 0.5, WOOD_DARK)
  kit.box(0.22, 0.28, 0.22, door - 0.75, 2.2, z1 + 0.5, IRON)
  flames.push([door - 0.75, 2.12, z1 + 0.5, 0.22, null])
  // El pizarron de mapas, con un pergamino.
  const board = wx(ranger.x + 0.5)
  for (const dx of [-0.55, 0.55]) kit.box(0.09, 1.6, 0.09, board + dx, 0.8, z1 + 1.0, WOOD_DARK)
  kit.box(1.3, 0.85, 0.07, board, 1.25, z1 + 1.0, WOOD)
  kit.box(1.05, 0.62, 0.02, board, 1.25, z1 + 1.045, 0xe6d6a8)
  kit.box(0.5, 0.05, 0.01, board - 0.15, 1.35, z1 + 1.06, 0x8a5a3a)
  kit.box(0.04, 0.4, 0.01, board + 0.2, 1.22, z1 + 1.06, 0x4a7a4a)
  // La lena junto a la pared oeste y un banderin verde.
  for (let i = 0; i < 7; i++) {
    kit.cyl(
      0.11,
      0.11,
      0.9,
      6,
      x0 - 0.35,
      0.12 + Math.floor(i / 3) * 0.2,
      z0 + 0.6 + (i % 3) * 0.23,
      0x8a6a42,
      { rx: Math.PI / 2 }
    )
  }
  kit.box(0.06, 3.2, 0.06, x1 + 0.4, 1.6, z1 - 0.2, WOOD_DARK)
  kit.box(0.04, 0.45, 0.75, x1 + 0.4, 2.9, z1 + 0.2, 0x3f7a3a)
}

// El poste del cruce con sus cuatro flechas: a RUNA, a NOX, al portal y a la
// cripta, cada una con la punta del color de su lugar.
function signpost(kit, layout) {
  const { post } = layout
  const x = wx(post.x)
  const z = wz(post.y)
  kit.box(0.18, 2.6, 0.18, x, 1.3, z, WOOD_DARK)
  kit.cone(0.16, 0.25, 4, x, 2.72, z, WOOD_DARK, { ry: Math.PI / 4 })
  const aim = (to) => Math.atan2(-(wz(to.y) - z), wx(to.x) - x)
  for (const [a, y, tip] of [
    [aim(layout.gate), 2.25, 0xe0c060],
    [aim(layout.nox), 2.0, 0x8f6bff],
    [aim(layout.portal), 1.75, 0xb07aff],
    [aim(layout.crypt), 1.5, 0x7ad08a]
  ]) {
    const cos = Math.cos(a)
    const sin = -Math.sin(a)
    kit.box(1.05, 0.2, 0.05, x + cos * 0.55, y, z + sin * 0.55, 0x9a7448, { ry: a })
    kit.cone(0.16, 0.26, 3, x + cos * 1.18, y, z + sin * 1.18, tip, {
      rz: -Math.PI / 2,
      ry: a,
      sz: 0.3
    })
  }
}

// La cripta: un mausoleo al noreste de la puerta, la escalera que baja en la
// celda X con braseros de fuego verde, lapidas y una calavera de piedra.
function cryptRuins(kit, flames, layout) {
  const { tomb, crypt } = layout
  const stone = 0x7d8278
  const dark = 0x4c514b
  const x0 = tomb.x0 * CX + 0.2
  const x1 = (tomb.x1 + 1) * CX - 0.2
  const z0 = tomb.y0 * CZ + 0.4
  const z1 = (tomb.y1 + 1) * CZ - 0.2
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const w = x1 - x0
  const d = z1 - z0
  // Zocalo, cuerpo y cornisa.
  kit.box(w + 0.6, 0.4, d + 0.6, cx, 0.2, cz, dark)
  kit.box(w, 3.2, d, cx, 2.0, cz, stone)
  kit.box(w + 0.35, 0.3, d + 0.35, cx, 3.65, cz, dark)
  // Techo a dos aguas de pizarra, con el hastial al frente (sur).
  const rise = 1.6
  const slope = Math.atan2(rise, w / 2)
  const span = Math.hypot(rise, w / 2) + 0.2
  for (const side of [-1, 1]) {
    kit.box(span, 0.18, d + 0.5, cx + side * (w / 4), 3.8 + rise / 2, cz, 0x353a40, {
      rz: -side * slope
    })
  }
  const gable = new THREE.Shape()
  gable.moveTo(-w / 2, 0)
  gable.lineTo(w / 2, 0)
  gable.lineTo(0, rise)
  gable.lineTo(-w / 2, 0)
  kit.add(
    new THREE.ExtrudeGeometry(gable, { depth: 0.3, bevelEnabled: false }),
    stone,
    cx,
    3.8,
    z1 - 0.3
  )
  // La cupula con su cruz de hierro.
  kit.ball(1.1, cx, 3.8 + rise + 0.2, cz - 0.6, dark, { detail: 2, sy: 0.75 })
  kit.cyl(0.07, 0.07, 1.4, 5, cx, 3.8 + rise + 1.4, cz - 0.6, IRON)
  kit.box(0.5, 0.07, 0.07, cx, 3.8 + rise + 1.65, cz - 0.6, IRON)
  // La fachada: puerta en arco cerrada, columnas, el roseton verde y la calavera.
  kit.box(1.3, 2.3, 0.12, cx, 1.55, z1 + 0.04, 0x23261f)
  kit.cyl(0.65, 0.65, 0.12, 12, cx, 2.7, z1 + 0.04, 0x23261f, { rx: Math.PI / 2 })
  for (const dx of [-1.15, 1.15]) {
    kit.cyl(0.2, 0.24, 3.2, 8, cx + dx, 1.8, z1 + 0.25, 0x969b90)
    kit.box(0.55, 0.22, 0.55, cx + dx, 3.4, z1 + 0.25, dark)
  }
  kit.cyl(0.42, 0.42, 0.1, 12, cx, 4.45, z1 + 0.02, 0x7cff9a, { rx: Math.PI / 2, glow: 1.3 })
  kit.ball(0.3, cx, 3.25, z1 + 0.18, 0xd8d2c0, { detail: 1, sz: 0.7 })
  for (const dx of [-0.1, 0.1]) kit.ball(0.06, cx + dx, 3.28, z1 + 0.37, 0x0a0a0a, { detail: 0 })
  // La escalera en la celda X: un pozo oscuro con escalones que bajan al sur y
  // un borde de piedra baja, abierto del lado del camino.
  const sx = wx(crypt.x)
  const sz = wz(crypt.y) + 0.35
  for (let i = 0; i < 5; i++) {
    const shade = new THREE.Color(0x3a3e36).multiplyScalar(1 - i * 0.19).getHex()
    kit.box(1.5, 0.02, 0.36, sx, 0.012 + 0.001 * i, sz - 0.5 + i * 0.32, shade)
  }
  kit.box(1.5, 0.02, 0.6, sx, 0.02, sz + 1.1, 0x050505)
  kit.box(0.25, 0.35, 2.4, sx - 0.88, 0.17, sz + 0.4, dark)
  kit.box(0.25, 0.35, 2.4, sx + 0.88, 0.17, sz + 0.4, dark)
  kit.box(2.0, 0.35, 0.25, sx, 0.17, sz + 1.55, dark)
  // Braseros de fuego verde a los lados.
  for (const b of layout.braziers) {
    const bx = wx(b.x)
    const bz = wz(b.y)
    kit.cyl(0.08, 0.12, 1.0, 6, bx, 0.5, bz, IRON)
    kit.cyl(0.28, 0.16, 0.25, 8, bx, 1.1, bz, IRON)
    flames.push([bx, 1.2, bz, 0.55, [0xc8ffb0, 0x30d060]])
  }
  // Lapidas: redondeadas o en cruz, torcidas por los anos.
  for (const g of layout.graves) {
    const x = wx(g.x)
    const z = wz(g.y)
    const tilt = (g.k - 0.5) * 0.3
    const tone = new THREE.Color(0x8a8e84).offsetHSL(0, 0, (g.k - 0.5) * 0.12).getHex()
    if (g.k < 0.5) {
      kit.box(0.5, 0.7, 0.14, x, 0.33, z, tone, { rz: tilt })
      kit.cyl(0.25, 0.25, 0.14, 8, x, 0.68, z, tone, { rx: Math.PI / 2, rz: tilt })
    } else {
      kit.box(0.14, 0.95, 0.12, x, 0.47, z, tone, { rz: tilt })
      kit.box(0.5, 0.13, 0.12, x, 0.7, z, tone, { rz: tilt })
    }
    kit.box(0.6, 0.06, 0.9, x, 0.03, z + 0.5, 0x4a5a3a)
  }
}

// El portal del Coloso: un circulo de losas con runas que laten, menhires
// alrededor, dos cristales y en el centro un anillo de piedra parado, que mira
// al camino, con el remolino adentro (ese lo arma buildLandmarks).
function colossusPortal(kit, pulse, layout, facing) {
  const { portal } = layout
  const x = wx(portal.x)
  const z = wz(portal.y)
  // El piso: anillos de losas sobre la junta oscura, redondo de verdad.
  const flat = { rx: -Math.PI / 2 }
  kit.add(new THREE.CircleGeometry(4.55, 40), 0x24212a, x, 0.02, z, flat)
  kit.add(new THREE.CircleGeometry(1.3, 12), 0x55505c, x, 0.032, z, flat)
  for (const [r0, r1, n] of [
    [1.38, 2.55, 11],
    [2.63, 3.55, 17],
    [3.63, 4.48, 23]
  ]) {
    for (let i = 0; i < n; i++) {
      const start = (i / n) * Math.PI * 2 + n * 0.1
      const span = (Math.PI * 2) / n - 0.09 / r1
      const tone = new THREE.Color(0x5a5560).offsetHSL(0, 0, (hash(i, n) - 0.5) * 0.1).getHex()
      kit.add(new THREE.RingGeometry(r0, r1, 3, 1, start, span), tone, x, 0.032, z, flat)
    }
  }
  for (const [r, w] of [
    [3.4, 0.12],
    [2.1, 0.08]
  ]) {
    pulse.add(new THREE.RingGeometry(r - w, r, 48), 0xb07aff, x, 0.045, z, {
      rx: -Math.PI / 2,
      glow: 1.4
    })
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    pulse.box(0.34, 0.03, 0.12, x + Math.cos(a) * 2.75, 0.05, z + Math.sin(a) * 2.75, 0xc9a0ff, {
      ry: -a,
      glow: 1.4
    })
  }
  for (const s of layout.stones) {
    const sx = wx(s.x)
    const sz = wz(s.y)
    const h = 2.4 + s.k * 1.2
    const yaw = Math.atan2(x - sx, z - sz)
    kit.box(0.85, h, 0.55, sx, h / 2, sz, 0x3d3746, { ry: yaw, rz: (s.k - 0.5) * 0.12 })
    kit.box(0.95, 0.25, 0.65, sx, 0.12, sz, 0x2c2834, { ry: yaw })
    pulse.box(
      0.1,
      h * 0.55,
      0.04,
      sx + Math.sin(yaw) * 0.29,
      h * 0.55,
      sz + Math.cos(yaw) * 0.29,
      0xb07aff,
      { ry: yaw, glow: 1.6 }
    )
  }
  for (const c of layout.crystals) {
    const cx = wx(c.x)
    const cz = wz(c.y)
    kit.box(0.7, 0.5, 0.7, cx, 0.25, cz, 0x2c2834)
    pulse.add(new THREE.OctahedronGeometry(0.5, 0), 0xa070ff, cx, 1.6, cz, { sy: 2.2, glow: 1.1 })
  }
  // El anillo: su plano es perpendicular a `facing` (el camino), asi se entra
  // derecho; se apoya en una base y dos pies.
  kit.add(new THREE.TorusGeometry(1.55, 0.24, 8, 28), 0x4a4256, x, 1.85, z, { ry: facing })
  kit.box(3.6, 0.35, 0.9, x, 0.17, z, 0x2c2834, { ry: facing })
  for (const side of [-1, 1]) {
    kit.box(
      0.6,
      0.7,
      0.7,
      x + Math.cos(facing) * side * 1.6,
      0.35,
      z - Math.sin(facing) * side * 1.6,
      0x3d3746,
      { ry: facing }
    )
  }
}

// Las piezas de un campamento barbaro. Las usa la fachada de la pradera (abajo)
// y el campamento de adentro (campamento.js, por PARTS.camp): una estaca, una
// hilera de estacas, el porton cerrado, una torre de guardia, una carpa de
// pieles, el fogon, el totem con calavera, un cerco bajo y el estandarte.
const CAMP_COLORS = {
  'colmillo-rojo': 0xb02a20,
  'hachas-negras': 0x2a2624,
  'cuervos-ceniza': 0x7a7a80
}
esDe('tela', ...Object.values(CAMP_COLORS))
function campStake(kit, x, z, k) {
  const h = 2.1 + k * 0.5
  kit.cyl(0.13, 0.15, h, 6, x, h / 2, z, k > 0.5 ? WOOD : 0x5d4026)
  kit.cone(0.14, 0.32, 6, x, h + 0.16, z, 0x8a6a42)
}
function stakeLine(kit, a, b) {
  const [ax, az] = a
  const [bx, bz] = b
  const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.36))
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const x = ax + (bx - ax) * t
    const z = az + (bz - az) * t
    campStake(kit, x, z, hash(Math.round(x * 10), Math.round(z * 10)))
  }
}
// El porton: dos postes altos (las calaveras las pone barbarianCamp) y las hojas cerradas.
function campGate(kit, gx, gz) {
  for (const dx of [-1.85, 1.85]) {
    kit.box(0.34, 3.4, 0.34, gx + dx, 1.7, gz, WOOD_DARK)
  }
  kit.box(3.4, 2.2, 0.16, gx, 1.15, gz, WOOD)
  for (const y of [0.55, 1.75]) kit.box(3.4, 0.16, 0.22, gx, y, gz + 0.05, WOOD_DARK)
  kit.box(4.1, 0.3, 0.3, gx, 3.1, gz, WOOD_DARK)
}
// Una torre de guardia de cuatro patas, con el frente (+z) del color del campamento.
function watchtower(kit, tx, tz, color) {
  for (const [dx, dz] of [
    [-0.55, -0.45],
    [0.55, -0.45],
    [-0.55, 0.45],
    [0.55, 0.45]
  ]) {
    kit.box(0.14, 3.6, 0.14, tx + dx, 1.8, tz + dz, WOOD_DARK)
  }
  kit.box(1.5, 0.14, 1.3, tx, 3.5, tz, WOOD)
  kit.box(1.5, 0.5, 0.08, tx, 3.8, tz + 0.62, WOOD)
  kit.cone(1.15, 1.2, 4, tx, 4.75, tz, 0x9a8250, { ry: Math.PI / 4 })
  kit.box(0.6, 0.5, 0.06, tx, 3.2, tz + 0.7, color)
}
// Una carpa de pieles de dos aguas con la puerta al frente (+z).
function hideTent(kit, x, z, hex) {
  const shape = new THREE.Shape()
  shape.moveTo(-1.3, 0)
  shape.lineTo(1.3, 0)
  shape.lineTo(0, 1.9)
  shape.lineTo(-1.3, 0)
  kit.add(new THREE.ExtrudeGeometry(shape, { depth: 1.8, bevelEnabled: false }), hex, x, 0, z - 0.9)
  kit.box(0.6, 1.0, 0.04, x, 0.5, z + 0.92, 0x2a1a10)
}
// El fogon: piedras en ronda, dos lenos cruzados y la llama (en `flames`).
function firePit(kit, flames, fx, fz) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    kit.ball(0.14, fx + Math.cos(a) * 0.5, 0.08, fz + Math.sin(a) * 0.5, 0x6a6660, { detail: 0 })
  }
  kit.box(0.7, 0.1, 0.12, fx, 0.1, fz, WOOD_DARK, { ry: 0.6 })
  kit.box(0.7, 0.1, 0.12, fx, 0.12, fz, WOOD_DARK, { ry: -0.6 })
  flames.push([fx, 0.12, fz, 0.9, null])
}
// El totem: un palo con calavera y dos cuernos.
function campTotem(kit, px, pz) {
  kit.cyl(0.14, 0.17, 2.6, 6, px, 1.3, pz, 0x7a5a3a)
  kit.ball(0.2, px, 2.7, pz + 0.05, BONE, { detail: 1 })
  kit.box(0.9, 0.12, 0.12, px, 2.3, pz, 0x7a5a3a)
  kit.cone(0.08, 0.35, 4, px - 0.45, 2.45, pz, BONE, { rz: 0.5 })
  kit.cone(0.08, 0.35, 4, px + 0.45, 2.45, pz, BONE, { rz: -0.5 })
}
// Un cerco bajo de dos tablas de ax a bx (metros) sobre la linea az.
function lowFence(kit, ax, bx, az) {
  kit.box(bx - ax, 0.12, 0.08, (ax + bx) / 2, 0.75, az, WOOD)
  kit.box(bx - ax, 0.12, 0.08, (ax + bx) / 2, 0.35, az, WOOD)
  for (let x = ax; x <= bx + 0.01; x += 0.9) kit.box(0.1, 0.95, 0.1, x, 0.47, az, WOOD_DARK)
}
// El estandarte: un mastil y el pano del color del campamento.
function campBanner(kit, bx, bz, color) {
  kit.box(0.1, 4.2, 0.1, bx, 2.1, bz, WOOD_DARK)
  kit.box(0.05, 1.3, 0.9, bx + 0.05, 3.4, bz + 0.48, color)
}
const CAMP_PIECES = {
  stake: campStake,
  stakeLine,
  gate: campGate,
  watchtower,
  hideTent,
  firePit,
  totem: campTotem,
  lowFence,
  banner: campBanner
}

// Una empalizada barbara como su arte: estacas en el contorno, dos torres de
// guardia al norte, el porton cerrado al sur, las carpas de pieles y de botin,
// el fogon con un totem y un estandarte con el color del campamento.
function barbarianCamp(kit, flames, camp, prop) {
  const cell = (col, row) => [wx(camp.left + col), wz(camp.top + row)]
  // El contorno: arriba (fila 2), los costados (columnas 2 y 32) y abajo (fila
  // 8), con el porton entre las columnas 12 y 20.
  stakeLine(kit, cell(3, 2), cell(30, 2))
  stakeLine(kit, cell(2.5, 2.4), cell(2.5, 7.6))
  stakeLine(kit, cell(31.5, 2.4), cell(31.5, 7.6))
  stakeLine(kit, cell(3, 8), cell(12.3, 8))
  stakeLine(kit, cell(19.7, 8), cell(31, 8))
  const color = CAMP_COLORS[camp.id] || 0x8a3a2a
  const [gx, gz] = cell(16, 8)
  campGate(kit, gx, gz)
  for (const dx of [-1.85, 1.85]) prop('calavera', { x: gx + dx, y: 3.58, z: gz + 0.05 })
  prop('calavera-cuernos', { x: gx, y: 3.1, z: gz + 0.3, s: 1.5 })
  for (const dx of [-0.85, 0.85]) prop('escudo', { x: gx + dx, y: 1.2, z: gz + 0.13, color })
  // Torres de guardia sobre el lado norte.
  for (const col of [7.5, 22.5]) watchtower(kit, ...cell(col, 1.2), color)
  // Las carpas: de pieles al oeste y del botin al este, con oro y un cofre.
  const tent = (name, col, color) => {
    const [x, z] = cell(col, 4.8)
    prop(name, { x, z, s: 0.78, color })
    return [x, z]
  }
  tent('carpa', 8.5, 0xa88a60)
  const [lx, lz] = tent('carpa-abierta', 24.5, 0x8a6a48)
  prop('cofre-oro', { x: lx + 1.9, z: lz + 0.7, s: 0.52 })
  prop('vasija', { x: lx - 1.9, z: lz + 0.7, s: 0.9, color })
  // El fogon con piedras y el totem con calavera.
  firePit(kit, flames, ...cell(14.5, 4.2))
  const [tx, tz] = cell(17.5, 5.6)
  prop('totem', { x: tx, z: tz, color })
  // El cerco bajo que separa las carpas del patio del porton.
  for (const [a, b] of [
    [4, 15.4],
    [19.6, 30.5]
  ]) {
    const [ax, az] = cell(a, 6)
    const [bx] = cell(b, 6)
    lowFence(kit, ax, bx, az)
  }
  // El estandarte junto al porton.
  const [bx, bz] = cell(21.5, 8.6)
  campBanner(kit, bx, bz, color)
  prop('calavera', { x: bx, y: 4.35, z: bz })
}

// Un remolino violeta para el centro del portal, en un canvas.
function swirlTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const g = canvas.getContext('2d')
  const glow = g.createRadialGradient(128, 128, 4, 128, 128, 128)
  glow.addColorStop(0, 'rgba(255, 235, 255, 1)')
  glow.addColorStop(0.25, 'rgba(190, 120, 255, 0.85)')
  glow.addColorStop(0.7, 'rgba(90, 30, 170, 0.45)')
  glow.addColorStop(1, 'rgba(40, 0, 80, 0)')
  g.fillStyle = glow
  g.fillRect(0, 0, 256, 256)
  g.strokeStyle = 'rgba(240, 210, 255, 0.55)'
  g.lineWidth = 6
  for (let arm = 0; arm < 4; arm++) {
    g.beginPath()
    for (let i = 0; i <= 60; i++) {
      const t = i / 60
      const a = arm * (Math.PI / 2) + t * 4.2
      const r = 10 + t * 110
      const px = 128 + Math.cos(a) * r
      const py = 128 + Math.sin(a) * r
      if (i) g.lineTo(px, py)
      else g.moveTo(px, py)
    }
    g.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// Chispas violetas que suben alrededor del portal y se apagan arriba: la
// altura la lleva el reloj en la GPU.
function portalMotes(x, z, clock) {
  const count = 90
  const position = new Float32Array(count * 3)
  const seed = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const a = hash(i, 3) * Math.PI * 2
    const r = 0.3 + hash(i, 5) * 3.2
    position[i * 3] = x + Math.cos(a) * r
    position[i * 3 + 1] = hash(i, 9) * 4
    position[i * 3 + 2] = z + Math.sin(a) * r
    seed[i] = hash(i, 11)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 1))
  const material = new THREE.PointsMaterial({
    color: 0xc9a0ff,
    size: 0.16,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float clock;\nattribute float seed;\nvarying float vFade;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float rise = mod( position.y + clock * ( 0.5 + seed * 0.7 ), 4.0 );
        transformed.y = rise;
        transformed.x += sin( clock * 1.3 + seed * 20.0 ) * 0.15;
        vFade = sin( rise / 4.0 * 3.14159 );`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;')
  }
  material.customProgramCacheKey = () => 'runa-motes'
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return points
}

// Un cartel de varias lineas con la letra de la terminal, como el del cruce.
function asciiSign(lines, color = '#e0c060') {
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')
  const font = '28px ui-monospace, Consolas, monospace'
  g.font = font
  const width = Math.max(...lines.map((line) => g.measureText(line).width))
  canvas.width = Math.ceil(width) + 24
  canvas.height = lines.length * 32 + 14
  g.font = font
  g.fillStyle = 'rgba(11, 11, 12, 0.72)'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.fillStyle = color
  g.textBaseline = 'middle'
  lines.forEach((line, i) => g.fillText(line, 12, 23 + i * 32))
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true })
  )
  sprite.scale.set(canvas.width / 80, canvas.height / 80, 1)
  sprite.renderOrder = 10
  return sprite
}

// Arma todos los lugares de la pradera: una malla solida, una de runas que
// laten, una de llamas, el remolino, las chispas y los carteles. Cuelga todo de
// `group`, que la pagina libera con el mapa.
function buildLandmarks(layout, ctx, names) {
  const group = new THREE.Group()
  const solid = new Kit()
  const runes = new Kit()
  const fire = new Kit()
  const flames = []
  // El portal mira al cruce, de donde llega el camino.
  const px = wx(layout.portal.x)
  const pz = wz(layout.portal.y)
  const facing = Math.atan2(wx(layout.crossroads.x) - px, wz(layout.crossroads.y) - pz)
  kingdomWall(solid, flames, layout, 'runa')
  kingdomWall(solid, flames, layout, 'nox')
  rangerCabin(solid, flames, layout)
  signpost(solid, layout)
  cryptRuins(solid, flames, layout)
  colossusPortal(solid, runes, layout, facing)
  const props = new Map()
  const prop = (name, item) => props.set(name, [...(props.get(name) || []), item])
  for (const camp of layout.camps) barbarianCamp(solid, flames, camp, prop)
  for (const [x, y, z, h, tint] of flames) flame(fire, x, y, z, h, tint)

  const pulse = { value: 1 }
  const clock = { value: 0 }
  const mesh = new THREE.Mesh(solid.geometry(), glowMaterial({ roughness: 0.88, pintado: true }))
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  // Los objetos pintados; si no llegan, las carpas y los totems hechos en codigo.
  let gone = false
  placeObjects(group, props, {
    prefix: 'meadow-',
    alive: () => !gone,
    tone: (tone, item) => tone.setHex(item.color || 0xffffff),
    spare() {
      const kit = new Kit()
      for (const name of ['carpa', 'carpa-abierta']) {
        for (const { x, z, color } of props.get(name) || []) hideTent(kit, x, z, color)
      }
      for (const { x, z } of props.get('totem') || []) campTotem(kit, x, z)
      group.add(new THREE.Mesh(kit.geometry(), glowMaterial({ roughness: 0.88, pintado: true })))
    }
  })
  group.add(new THREE.Mesh(runes.geometry(), glowMaterial({ roughness: 0.5 }, pulse)))
  const fires = new THREE.Mesh(fire.geometry(), flameMaterial(clock))
  fires.renderOrder = 3
  fires.frustumCulled = false
  group.add(fires)

  const swirl = new THREE.Mesh(
    new THREE.CircleGeometry(1.42, 40),
    new THREE.MeshBasicMaterial({
      map: swirlTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      forceSinglePass: true
    })
  )
  swirl.position.set(px, 1.85, pz)
  swirl.rotation.y = facing
  swirl.renderOrder = 3
  group.add(swirl)
  group.add(portalMotes(px, pz, clock))

  // Los carteles: el puesto, las empalizadas y el cruce, como en la terminal.
  const tag = (sprite, x, y, z) => {
    sprite.position.set(x, y, z)
    group.add(sprite)
  }
  const cabin = layout.cabin
  tag(
    ctx.label(ctx.text('puesto del guardabosques')),
    wx((cabin.x0 + cabin.x1) / 2),
    5.4,
    wz(cabin.y0)
  )
  for (const camp of layout.camps) {
    tag(ctx.label(ctx.text(camp.name), '#e8a070'), wx(camp.left + 16), 5.4, wz(camp.top + 5))
  }
  tag(asciiSign(names.crossroads), wx(layout.post.x), 4.3, wz(layout.post.y))

  return {
    group,
    update(time) {
      clock.value = time
      pulse.value = 0.75 + 0.35 * Math.sin(time * 2.2)
      swirl.rotation.z = -time * 1.6
      swirl.material.opacity = 0.75 + 0.2 * Math.sin(time * 3.1)
    },
    // Lo demas se libera con el mapa.
    dispose() {
      gone = true
    }
  }
}

// ---------------------------------------------------------------------------
// Los monstruos: una figura de pocos poligonos por tipo, en el estilo de los NPC.

// El color de cada uno en la terminal (render.js FIELD_SPRITES), para su nombre.
const TERMINAL = {
  magenta: '#d97fd9',
  cyan: '#6fd3e0',
  yellow: '#e8c860',
  red: '#e07a6a',
  green: '#7fd36f',
  gray: '#c8c8c0'
}

// El mosquito: cuerpo oscuro, abdomen magenta a rayas, ojos rojos, trompa
// larga y alas claras que aletean (se aplastan y estiran en su raiz).
function mosquitoModel() {
  const body = new Kit()
  const wings = new Kit()
  const dark = 0x2e2230
  const shell = 0x4a2a46
  const stripe = 0xc24fc0
  body.ball(0.26, 0, 0, 0, shell, { sy: 0.85, sz: 1.1 })
  body.ball(0.17, 0, 0.05, 0.36, dark)
  body.ball(0.08, 0.1, 0.11, 0.45, 0xff3a4a, { glow: 1.2, detail: 0 })
  body.ball(0.08, -0.1, 0.11, 0.45, 0xff3a4a, { glow: 1.2, detail: 0 })
  body.stick([0, 0, 0.5], [0, -0.32, 1.02], 0.025, dark, { tip: 0.008 })
  body.stick([0.05, 0.16, 0.44], [0.2, 0.42, 0.62], 0.012, dark)
  body.stick([-0.05, 0.16, 0.44], [-0.2, 0.42, 0.62], 0.012, dark)
  body.ball(0.22, 0, -0.06, -0.5, stripe, { sx: 0.85, sy: 0.72, sz: 1.75 })
  for (const [z, r] of [
    [-0.32, 0.19],
    [-0.52, 0.19],
    [-0.72, 0.15]
  ]) {
    body.cyl(r, r, 0.07, 10, 0, -0.06, z, dark, { rx: Math.PI / 2, sx: 0.88, sz: 0.78 })
  }
  for (const [z, reach] of [
    [0.16, 0.55],
    [0, 0.62],
    [-0.16, 0.55]
  ]) {
    for (const side of [1, -1]) {
      const knee = [side * reach, 0.05, z + 0.05]
      body.stick([side * 0.12, -0.12, z], knee, 0.018, dark)
      body.stick(knee, [side * (reach + 0.18), -0.85, z * 1.6], 0.014, dark, { tip: 0.006 })
    }
  }
  for (const side of [1, -1]) {
    wings.add(new THREE.CircleGeometry(0.5, 14), 0xe8f0ff, side * 0.48, 0.24, -0.12, {
      rx: -Math.PI / 2,
      ry: side * 0.15,
      rz: side * 0.35,
      sx: 1,
      sy: 0.32,
      sz: 1
    })
  }
  return {
    parts: [
      { geometry: body.geometry(), motion: 'body' },
      { geometry: wings.geometry(), motion: 'wings', material: 'wing', pivot: [0, 0.22, 0] }
    ],
    height: 0.5,
    girth: 0.55,
    hover: 1.15,
    scale: 1.35,
    style: 'fly',
    color: 'magenta'
  }
}

// El golem: arenisca con musgo, ojos y una runa amarilla en el pecho, y brazos
// enormes que van aparte para el golpe.
function golemModel() {
  const body = new Kit()
  const arms = new Kit()
  const rock = 0xb2a174
  const dark = 0x857858
  const moss = 0x5e7a3a
  for (const side of [1, -1]) {
    body.box(0.46, 0.75, 0.5, side * 0.34, 0.38, 0, dark, { ry: side * 0.06 })
    body.box(0.55, 0.22, 0.62, side * 0.34, 0.11, 0.06, rock)
  }
  body.box(0.95, 0.35, 0.62, 0, 0.88, 0, dark)
  body.box(1.3, 1.0, 0.82, 0, 1.55, 0, rock, { rx: 0.08 })
  body.box(1.05, 0.25, 0.55, 0, 2.08, -0.08, dark)
  body.ball(0.42, 0.72, 2.0, 0, rock, { detail: 0, sy: 0.85 })
  body.ball(0.42, -0.72, 2.0, 0, rock, { detail: 0, sy: 0.85 })
  body.box(0.55, 0.12, 0.5, 0.6, 2.32, -0.05, moss)
  body.box(0.4, 0.1, 0.45, -0.55, 1.95, 0.25, moss)
  body.box(0.5, 0.42, 0.48, 0, 2.35, 0.12, dark, { rx: 0.1 })
  body.box(0.12, 0.07, 0.04, 0.12, 2.38, 0.37, 0xffd040, { glow: 1.6 })
  body.box(0.12, 0.07, 0.04, -0.12, 2.38, 0.37, 0xffd040, { glow: 1.6 })
  body.box(0.08, 0.42, 0.04, 0, 1.6, 0.43, 0xffcf3a, { glow: 1.2, rx: 0.08 })
  body.box(0.36, 0.08, 0.04, 0, 1.68, 0.43, 0xffcf3a, { glow: 1.2, rx: 0.08 })
  for (const side of [1, -1]) {
    arms.box(0.42, 0.75, 0.45, side * 0.85, 1.6, 0.05, dark)
    arms.box(0.55, 0.62, 0.55, side * 0.88, 0.95, 0.12, rock)
    arms.box(0.3, 0.1, 0.3, side * 0.88, 0.62, 0.25, moss)
  }
  return {
    parts: [
      { geometry: body.geometry(), motion: 'body' },
      { geometry: arms.geometry(), motion: 'arms', pivot: [0, 1.95, 0] }
    ],
    height: 2.55,
    girth: 0.75,
    hover: 0,
    scale: 1,
    style: 'stomp',
    color: 'yellow'
  }
}

// El slime: una gota verde y brillante con ojos, que salta.
function slimeModel() {
  const body = new Kit()
  body.add(
    new THREE.SphereGeometry(0.5, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.62),
    0x5fd35a,
    0,
    0,
    0,
    { sy: 0.85 }
  )
  body.cyl(0.4, 0.4, 0.06, 14, 0, 0.03, 0, 0x3a9a38)
  body.ball(0.16, 0.05, 0.22, 0.05, 0x9af58a, { detail: 1, glow: 0.25 })
  for (const side of [1, -1]) {
    body.ball(0.09, side * 0.15, 0.3, 0.38, 0xffffff, { detail: 1 })
    body.ball(0.05, side * 0.15, 0.31, 0.45, 0x101010, { detail: 0 })
  }
  body.box(0.18, 0.04, 0.04, 0, 0.18, 0.46, 0x1a3a18)
  return {
    parts: [{ geometry: body.geometry(), motion: 'body', material: 'gloss' }],
    height: 0.75,
    girth: 0.5,
    hover: 0,
    scale: 1.15,
    style: 'bounce',
    color: 'green'
  }
}

// El espectro: una figura encapuchada y transparente que flota, con ojos cian.
function specterModel() {
  const body = new Kit()
  const robe = 0xbfeef2
  const outline = [
    [0.02, 0],
    [0.55, 0.05],
    [0.46, 0.5],
    [0.36, 1.0],
    [0.3, 1.35],
    [0.22, 1.6]
  ].map(([r, y]) => new THREE.Vector2(r, y))
  body.add(new THREE.LatheGeometry(outline, 12), robe, 0, 0, 0)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    body.cone(0.1, 0.35, 4, Math.cos(a) * 0.48, -0.1, Math.sin(a) * 0.48, robe, { rx: Math.PI })
  }
  body.ball(0.3, 0, 1.75, 0, robe, { detail: 1, sy: 1.1 })
  body.ball(0.22, 0, 1.72, 0.12, 0x10242a, { detail: 1, sz: 0.8 })
  body.ball(0.06, 0.08, 1.76, 0.3, 0x7ff8ff, { detail: 0, glow: 2 })
  body.ball(0.06, -0.08, 1.76, 0.3, 0x7ff8ff, { detail: 0, glow: 2 })
  for (const side of [1, -1]) {
    body.stick([side * 0.3, 1.3, 0.05], [side * 0.45, 0.95, 0.55], 0.09, robe, { tip: 0.02 })
  }
  return {
    parts: [{ geometry: body.geometry(), motion: 'body', material: 'ghost' }],
    height: 2.0,
    girth: 0.5,
    hover: 0.35,
    scale: 1,
    style: 'float',
    color: 'cyan'
  }
}

// Una figura humana de bloques, como los NPC pintados: piernas, tronco, cabeza
// y brazos; lo demas (armas, cuernos, capa) lo agrega `dress`.
function humanoid(spec, dress) {
  const body = new Kit()
  const { skin, shirt, pants, boots } = spec
  for (const side of [1, -1]) {
    body.box(0.22, 0.62, 0.26, side * 0.14, 0.42, 0, pants)
    body.box(0.24, 0.16, 0.32, side * 0.14, 0.08, 0.03, boots)
  }
  body.box(0.56, 0.68, 0.32, 0, 1.08, 0, shirt)
  body.box(0.58, 0.12, 0.34, 0, 0.78, 0, spec.belt || 0x3a2614)
  body.box(0.44, 0.44, 0.42, 0, 1.66, 0, skin)
  body.box(0.07, 0.06, 0.02, 0.1, 1.7, 0.215, 0x1a1a1a)
  body.box(0.07, 0.06, 0.02, -0.1, 1.7, 0.215, 0x1a1a1a)
  for (const side of [1, -1]) {
    body.box(0.18, 0.62, 0.22, side * 0.38, 1.08, 0.02, spec.sleeve || shirt, { rz: side * 0.08 })
    body.box(0.16, 0.16, 0.18, side * 0.41, 0.72, 0.04, skin)
  }
  dress(body)
  return body.geometry()
}

// Un esqueleto: huesos finos, craneo, costillas; las variantes suman armadura,
// escudo, arco o corona, y cada una tiene ojos de otro color.
function skeleton(kind) {
  const body = new Kit()
  const shade = 0xbdb59c
  const eyes =
    {
      skeleton_knight: 0x60d0ff,
      skeleton_archer: 0xffd040,
      skeleton_elite: 0xe060ff,
      skeleton_king: 0xff4020
    }[kind] || 0xff5040
  for (const side of [1, -1]) {
    body.stick([side * 0.12, 0.85, 0], [side * 0.13, 0.45, 0.02], 0.045, BONE)
    body.stick([side * 0.13, 0.45, 0.02], [side * 0.12, 0.06, 0], 0.04, BONE)
    body.box(0.13, 0.07, 0.24, side * 0.12, 0.04, 0.05, shade)
  }
  body.box(0.34, 0.12, 0.2, 0, 0.9, 0, shade)
  body.stick([0, 0.95, -0.02], [0, 1.5, -0.04], 0.04, shade)
  for (let i = 0; i < 4; i++) {
    const ribs = new THREE.TorusGeometry(0.17 - i * 0.012, 0.022, 4, 12, Math.PI * 1.6)
    body.add(ribs, BONE, 0, 1.18 + i * 0.1, -0.02, { rx: Math.PI / 2, rz: Math.PI * 0.7 })
  }
  for (const side of [1, -1]) {
    body.stick([side * 0.24, 1.48, 0], [side * 0.3, 1.12, 0.06], 0.035, BONE)
    body.stick([side * 0.3, 1.12, 0.06], [side * 0.3, 0.82, 0.18], 0.03, BONE)
  }
  body.box(0.48, 0.07, 0.12, 0, 1.5, -0.02, BONE)
  body.ball(0.2, 0, 1.75, 0, BONE, { detail: 1, sy: 1.08 })
  body.box(0.24, 0.1, 0.16, 0, 1.6, 0.06, BONE)
  body.ball(0.055, 0.075, 1.78, 0.16, eyes, { detail: 0, glow: 1.8 })
  body.ball(0.055, -0.075, 1.78, 0.16, eyes, { detail: 0, glow: 1.8 })
  if (kind === 'skeleton_knight' || kind === 'skeleton_elite') {
    const plate = kind === 'skeleton_elite' ? 0x2a2230 : 0x5a6470
    body.box(0.5, 0.5, 0.34, 0, 1.28, 0, plate)
    body.ball(0.24, 0, 1.82, -0.01, plate, { detail: 1, sy: 0.75 })
    body.box(0.08, 0.3, 0.1, 0, 1.78, 0.2, plate)
    for (const side of [1, -1]) body.ball(0.14, side * 0.3, 1.5, 0, plate, { detail: 0 })
    body.cyl(
      0.32,
      0.32,
      0.06,
      12,
      0.36,
      1.05,
      0.25,
      kind === 'skeleton_elite' ? 0x6a2a7a : 0x3a5a8a,
      { rx: Math.PI / 2 }
    )
    body.stick([-0.33, 0.8, 0.2], [-0.36, 1.85, 0.32], 0.035, 0xc0c8d0)
  }
  if (kind === 'skeleton_elite') {
    body.cone(0.08, 0.3, 4, 0.12, 2.0, 0, 0x8a3aa0, { glow: 0.6 })
    body.cone(0.08, 0.3, 4, -0.12, 2.0, 0, 0x8a3aa0, { glow: 0.6 })
  }
  if (kind === 'skeleton_archer') {
    const bow = new THREE.TorusGeometry(0.55, 0.025, 4, 14, Math.PI * 0.9)
    body.add(bow, 0x8a5a2a, -0.36, 1.1, 0.25, { ry: Math.PI / 2, rz: -Math.PI * 0.45 })
    body.box(0.16, 0.55, 0.16, 0.12, 1.3, -0.2, 0x6a4a2a, { rz: -0.3 })
  }
  if (kind === 'skeleton_king') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      body.cone(0.06, 0.2, 4, Math.cos(a) * 0.17, 2.0, Math.sin(a) * 0.17, 0xf2c94a, { glow: 0.5 })
    }
    body.cyl(0.21, 0.21, 0.08, 12, 0, 1.92, 0, 0xf2c94a, { glow: 0.4 })
    body.box(0.7, 1.4, 0.06, 0, 1.0, -0.25, 0x8a1a1a, { rx: 0.12 })
    body.stick([0.32, 0.6, 0.2], [0.34, 2.0, 0.26], 0.035, 0xf2c94a)
    body.ball(0.09, 0.34, 2.05, 0.26, 0xff5030, { detail: 0, glow: 1.5 })
  }
  return body.geometry()
}

// Los barbaros: abrigo de piel, casco con cuernos, hacha o jabalinas, y la capa
// roja del caudillo.
function barbarian(kind) {
  const chief = kind === 'barbarian_chief'
  const thrower = kind === 'barbarian_thrower'
  return humanoid(
    {
      skin: 0xd9a07a,
      shirt: chief ? 0x6a3a22 : 0x7a5232,
      sleeve: 0xd9a07a,
      pants: 0x4a3626,
      boots: 0x2e2018,
      belt: 0x2a1a10
    },
    (body) => {
      body.box(0.66, 0.2, 0.42, 0, 1.38, 0, chief ? 0x9a8a7a : 0xb8a888)
      body.box(0.34, 0.24, 0.12, 0, 1.45, 0.2, 0xb0562a)
      body.box(0.48, 0.16, 0.46, 0, 1.92, 0, IRON)
      body.cone(0.07, 0.4, 5, 0.3, 2.1, 0, BONE, { rz: -0.9 })
      body.cone(0.07, 0.4, 5, -0.3, 2.1, 0, BONE, { rz: 0.9 })
      if (thrower) {
        body.stick([-0.4, 0.5, 0.3], [-0.42, 2.3, 0.36], 0.025, 0x8a6a42)
        body.cone(0.05, 0.2, 4, -0.42, 2.4, 0.36, 0xc0c8d0)
        for (const dx of [-0.08, 0.04, 0.14]) {
          body.stick([dx, 0.9, -0.24], [dx + 0.05, 2.0, -0.3], 0.02, 0x8a6a42)
        }
      } else {
        body.stick([-0.42, 0.55, 0.25], [-0.44, 1.6, 0.3], 0.03, 0x6a4a2a)
        body.box(0.1, 0.32, 0.26, -0.44, 1.5, 0.42, 0xb0b8c0)
        if (chief) body.box(0.1, 0.32, 0.26, -0.44, 1.5, 0.18, 0xb0b8c0)
      }
      if (chief) {
        body.box(0.8, 1.35, 0.06, 0, 1.0, -0.24, 0x9a1e1a, { rx: 0.1 })
        for (let i = 0; i < 4; i++) {
          body.ball(0.06, -0.12 + i * 0.08, 1.33, 0.22, BONE, { detail: 0 })
        }
      }
    }
  )
}

// Un tipo de una sola parte con su estilo de movimiento.
const walker = (geometry, height, scale, color) => ({
  parts: [{ geometry, motion: 'body' }],
  height,
  girth: 0.38,
  hover: 0,
  scale,
  style: 'walk',
  color
})

const FOE_MODELS = {
  mosquito: mosquitoModel,
  golem: golemModel,
  slime: slimeModel,
  espectro: specterModel,
  skeleton: () => walker(skeleton('skeleton'), 1.95, 1, 'gray'),
  skeleton_knight: () => walker(skeleton('skeleton_knight'), 2.0, 1.05, 'cyan'),
  skeleton_archer: () => walker(skeleton('skeleton_archer'), 1.95, 1, 'yellow'),
  skeleton_elite: () => walker(skeleton('skeleton_elite'), 2.2, 1.15, 'magenta'),
  skeleton_king: () => walker(skeleton('skeleton_king'), 2.5, 1.3, 'red'),
  barbarian_raider: () => walker(barbarian('barbarian_raider'), 2.2, 1.05, 'yellow'),
  barbarian_thrower: () => walker(barbarian('barbarian_thrower'), 2.3, 1, 'cyan'),
  barbarian_chief: () => walker(barbarian('barbarian_chief'), 2.6, 1.2, 'red')
}

// Un doble quieto y liviano de cada uno de los FOE_BODIES (scripts/personajes/ligeros.mjs).
const FOE_DOUBLES = 'foes-ligeros.glb'

// Un monstruo que todavia no tiene figura: una gota violeta con ojos.
function unknownModel() {
  const body = new Kit()
  body.ball(0.45, 0, 0.5, 0, 0x9a6ad0, { detail: 1, sy: 1.1 })
  body.ball(0.07, 0.14, 0.7, 0.4, 0xffffff, { detail: 0, glow: 1 })
  body.ball(0.07, -0.14, 0.7, 0.4, 0xffffff, { detail: 0, glow: 1 })
  return {
    parts: [{ geometry: body.geometry(), motion: 'body' }],
    height: 1.0,
    girth: 0.45,
    hover: 0,
    scale: 1,
    style: 'bounce',
    color: 'magenta'
  }
}

// Cada tipo se arma una vez y queda para toda la pagina.
const models = new Map()
function modelOf(kind) {
  if (!models.has(kind)) {
    const model = (FOE_MODELS[kind] || unknownModel)()
    const body = FOE_BODIES[kind]
    if (body && !model.glb) model.glb = { file: `foe-${kind}.glb`, unit: true, ...body }
    models.set(kind, model)
  }
  return models.get(kind)
}

// Los materiales de los monstruos, compartidos por todos.
let foeMaterials = null
function materialsForFoes() {
  if (!foeMaterials) {
    foeMaterials = {
      solid: glowMaterial({ roughness: 0.72 }),
      gloss: glowMaterial({ roughness: 0.22, metalness: 0.05 }),
      ghost: glowMaterial({ roughness: 0.6, transparent: true, opacity: 0.72, depthWrite: false }),
      wing: new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        depthWrite: false
      })
    }
  }
  return foeMaterials
}

// La sombra blanda al pie, para todos los monstruos (una sola malla).
let blobTexture = null
function softBlob() {
  if (!blobTexture) {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const g = canvas.getContext('2d')
    const shade = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    shade.addColorStop(0, 'rgba(0, 0, 0, 0.5)')
    shade.addColorStop(0.6, 'rgba(0, 0, 0, 0.28)')
    shade.addColorStop(1, 'rgba(0, 0, 0, 0)')
    g.fillStyle = shade
    g.fillRect(0, 0, 64, 64)
    blobTexture = new THREE.CanvasTexture(canvas)
  }
  return blobTexture
}

// ---------------------------------------------------------------------------
// Numeros, barras y chispas: carteles de canvas que miran a la camara.

// Una estrella de cuatro puntas con un halo, blanca: el material le da el color.
function sparkTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const g = canvas.getContext('2d')
  const halo = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  halo.addColorStop(0, 'rgba(255, 255, 255, 1)')
  halo.addColorStop(0.18, 'rgba(255, 255, 255, 0.7)')
  halo.addColorStop(0.5, 'rgba(255, 255, 255, 0.12)')
  halo.addColorStop(1, 'rgba(255, 255, 255, 0)')
  g.fillStyle = halo
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = 'rgba(255, 255, 255, 0.95)'
  for (const turn of [0, Math.PI / 2]) {
    g.save()
    g.translate(64, 64)
    g.rotate(turn)
    g.beginPath()
    g.moveTo(-62, 0)
    g.lineTo(0, -7)
    g.lineTo(62, 0)
    g.lineTo(0, 7)
    g.closePath()
    g.fill()
    g.restore()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function textSprite(text, color, size = 40) {
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')
  const font = `bold ${size}px ui-monospace, Consolas, monospace`
  g.font = font
  canvas.width = Math.ceil(g.measureText(text).width) + 16
  canvas.height = size + 14
  g.font = font
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.lineWidth = 6
  g.strokeStyle = '#140c0a'
  g.strokeText(text, 8, canvas.height / 2 + 1)
  g.fillStyle = color
  g.fillText(text, 8, canvas.height / 2 + 1)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return { texture, w: canvas.width / 60, h: canvas.height / 60 }
}

// ---------------------------------------------------------------------------
// La pagina: estilos y cajas propias del combate (la barra del monstruo, la
// ayuda de teclas, el destello rojo y el aviso de derrota).

const CSS = `
#foebar {
  position: absolute;
  left: 50%;
  top: 16px;
  transform: translateX(-50%);
  width: min(420px, calc(100vw - 340px));
  text-align: center;
  color: #f0d8c8;
  text-shadow: 0 1px 3px #000;
}
#foebar .bar i {
  background: #d8483a;
}
#meadow-hint {
  position: absolute;
  left: 50%;
  bottom: 150px;
  transform: translateX(-50%);
  padding: 4px 12px;
  color: var(--accent);
  background: var(--panel);
  border: 1px solid var(--accent);
  white-space: nowrap;
}
#meadow-hint.fight {
  color: #ffd2c8;
  border-color: #d8483a;
}
#meadow-flash {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(ellipse at center, rgba(200, 30, 20, 0) 45%, rgba(200, 30, 20, 0.5) 100%);
  opacity: 0;
  transition: opacity 0.4s ease-out;
  z-index: 1;
}
#meadow-flash.on {
  opacity: 1;
  transition: none;
}
/* Arriba, sin tapar al heroe que despierta. */
#meadow-fell {
  position: fixed;
  left: 50%;
  top: 96px;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100vw - 32px);
  box-sizing: border-box;
  zoom: var(--hud, 1);
  padding: 14px 22px;
  color: #ffd2c8;
  background: rgba(30, 6, 4, 0.88);
  border: 1px solid #d8483a;
  text-align: center;
  font-size: 18px;
  letter-spacing: 0.06em;
  pointer-events: none;
  z-index: 6;
}
#meadow-fell small {
  display: block;
  margin-top: 4px;
  font-size: 13px;
  color: #d8b0a8;
  letter-spacing: 0;
}
/* Lo que costo, primero y mas claro que donde desperto. */
#meadow-fell small:first-of-type {
  color: #ffe2a8;
}
/* La ultima frase del monstruo quedaba encima y no dejaba leerlo. */
body:has(#meadow-fell:not([hidden])) .voz-globo {
  visibility: hidden;
}
@media (max-width: 640px) {
  #foebar {
    top: 150px;
    width: calc(100vw - 32px);
  }
}
@media (pointer: coarse) {
  #meadow-hint {
    top: 196px;
    bottom: auto;
  }
}
/* Celular parado: la ayuda va donde la de la pagina (#hint), sobre el registro,
   y la barra del monstruo arriba de todo como la del Coloso, con la ficha
   corrida hacia abajo: ninguna de las dos tapa la ficha. */
@media (pointer: coarse) and (orientation: portrait) {
  #meadow-hint {
    top: auto;
    bottom: calc(var(--above-ctl) + var(--log-h) + var(--gap));
    max-width: calc(100vw - var(--sal) - var(--sar) - 2 * var(--gut));
    box-sizing: border-box;
    white-space: normal;
    text-align: center;
  }
  #foebar {
    top: calc(var(--sat) + var(--gut));
    left: calc(var(--sal) + var(--gut));
    right: calc(var(--sar) + var(--gut));
    width: auto;
    transform: none;
  }
  body:has(#foebar:not([hidden])) #stats {
    top: calc(var(--sat) + var(--gut) + 44px);
  }
  /* Debajo de la ficha y del minimapa. */
  #meadow-fell {
    top: calc(var(--sat) + var(--gut) + var(--mini, 104px) + var(--gap));
    width: calc(100vw - var(--sal) - var(--sar) - 2 * var(--gut));
    padding: 10px 14px;
  }
  /* En la pelea la ayuda sube, debajo de la ficha y al lado del minimapa: abajo
     tapaba los pies del heroe y su barra de carga. */
  #meadow-hint.fight {
    top: calc(var(--sat) + var(--gut) + 80px);
    bottom: auto;
    left: calc(var(--sal) + var(--gut));
    transform: none;
    max-width: calc(
      100vw - var(--sal) - var(--sar) - 2 * var(--gut) - var(--mini, 104px) - var(--gap)
    );
  }
}
/* Celular acostado: la barra a la derecha de la ficha y la ayuda sobre los
   botones, como la de la pagina. */
@media (pointer: coarse) and (max-height: 520px) {
  #foebar {
    top: calc(var(--sat) + var(--gut));
    left: calc(var(--sal) + var(--gut) + var(--stats-w) + var(--gap));
    right: calc(var(--sar) + var(--gut));
    width: auto;
    transform: none;
    font-size: 12px;
  }
  /* Entre la ficha y el minimapa. */
  #meadow-fell {
    top: calc(var(--sat) + var(--gut));
    left: calc(var(--sal) + var(--gut) + var(--stats-w) + var(--gap));
    right: calc(var(--sar) + var(--gut) + var(--mini, 104px) + var(--gap));
    width: auto;
    transform: none;
    padding: 8px 12px;
    font-size: 15px;
  }
  #meadow-hint {
    top: auto;
    left: auto;
    transform: none;
    right: calc(var(--sar) + var(--gut));
    bottom: calc(var(--sab) + var(--gut) + var(--ctl-h) + var(--gap));
    max-width: var(--ctl-w);
    box-sizing: border-box;
    white-space: normal;
    font-size: 13px;
  }
}
`

function pageBits() {
  if (!document.getElementById('meadow-css')) {
    const style = document.createElement('style')
    style.id = 'meadow-css'
    style.textContent = CSS
    document.head.append(style)
  }
  const box = (id, parent) => {
    let el = document.getElementById(id)
    if (!el) {
      el = document.createElement('div')
      el.id = id
      el.hidden = true
      parent.append(el)
    }
    return el
  }
  // La barra y la ayuda van con la ficha (se esconden con ella cuando se abre
  // la pantalla de texto); el destello y el aviso, sobre todo.
  const play = document.getElementById('play') || document.body
  return {
    foebar: box('foebar', play),
    hint: box('meadow-hint', play),
    flash: box('meadow-flash', document.body),
    fell: box('meadow-fell', document.body)
  }
}

// El aviso de derrota: rojo, unos segundos, con lo que costo y donde desperto.
let fellTimer = 0
function showFall(box, fall, L) {
  const [title, ...notes] = fallLines(fall, L)
  box.replaceChildren(title)
  for (const text of notes) {
    const note = document.createElement('small')
    note.textContent = text
    box.append(note)
  }
  box.setAttribute('role', 'status')
  box.hidden = false
  globalThis.clearTimeout(fellTimer)
  // La pagina arma la ciudad enseguida y eso traba un momento: la cuenta
  // empieza con el primer cuadro que se ve.
  globalThis.requestAnimationFrame(() => {
    fellTimer = globalThis.setTimeout(() => {
      box.hidden = true
    }, 4200)
  })
}

function escapeHtml(text) {
  return String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
  )
}

// ---------------------------------------------------------------------------
// La gente de la pradera: un InstancedMesh por tipo y parte, con el estado de
// cada monstruo para moverlo suave entre celdas.

const BASE = new THREE.Matrix4()
const LOCAL = new THREE.Matrix4()
const PART = new THREE.Matrix4()
const TINT = new THREE.Color()

// Los carteles de los monstruos: a TAG_FULL m de la camara o mas, de su tamano;
// mas cerca, del mismo tamano en la pantalla. A menos de TAG_HIDE m no van.
const TAG_FULL = 16
const TAG_HIDE = 2.5

// ---------------------------------------------------------------------------
// Las figuras con esqueleto: un tipo cuyo modelo trae glb ({ file, height,
// facing }, como los del Capitulo Cero) se ve con su modelo de Tripo cuando el
// sitio tiene el GLB. Cada monstruo es una copia propia (ctx.rig, que clona con
// SkeletonUtils: la geometria y las texturas son las del GLB en cache, los
// huesos son suyos) con su AnimationMixer: idle cuando espera, walk cuando
// camina y el ataque cuando pega (tripo-combate.mjs clipRoles). Los del reino
// (FOE_BODIES) ademas se ponen en guardia, alternan sus golpes, acusan los que
// reciben y caen con su clip (foeClips). Sin clips (un modelo sin esqueleto)
// flota un poco. Mientras carga, si el GLB no esta o si ya hay demasiadas
// (figureCap), va su doble en un InstancedMesh: la misma figura, quieta y liviana
// (FOE_DOUBLES) o, si el sitio no la trae, el modelo armado de arriba.

// La medida de cada GLB, sacada de la primera copia: todas son iguales.
const FIGURE_FIT = new Map()
// Un archivo que no esta o no cargo: ese monstruo queda con el doble.
const NO_FIGURE = { missing: true }
// La camara de este cuadro, para no animar a los que no se ven.
const VIEW = new THREE.Frustum()
const VIEW_M = new THREE.Matrix4()
const FIGURE_SPHERE = new THREE.Sphere()
// Mas lejos que esto no se anima aunque entre en la vista.
const FIGURE_FAR = 70

function makeFigure(loaded, spec) {
  const turn = new THREE.Group()
  turn.rotation.y = spec.facing || 0
  turn.add(loaded.object)
  const size = new THREE.Group()
  size.add(turn)
  let fit = spec.unit ? { s: spec.height, x: 0, y: 0, z: 0 } : FIGURE_FIT.get(spec.file)
  if (!fit) {
    size.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(size)
    const s = spec.height / Math.max(0.001, box.getSize(V3).y)
    size.scale.setScalar(s)
    size.updateMatrixWorld(true)
    box.setFromObject(size)
    const mid = box.getCenter(V3)
    fit = { s, x: -mid.x, y: -box.min.y, z: -mid.z }
    FIGURE_FIT.set(spec.file, fit)
  }
  size.scale.setScalar(fit.s)
  size.position.set(fit.x, fit.y, fit.z)
  const object = new THREE.Group()
  object.add(size)
  // La caja de una malla con huesos es la de su pose de reposo: se decide aca,
  // con la esfera del monstruo, si se dibuja.
  const skins = []
  loaded.object.traverse((child) => {
    if (!child.isMesh) return
    child.castShadow = !child.material.transparent
    child.frustumCulled = false
    // El destello al recibir un golpe es de este monstruo y no de todos los de su tipo.
    if (spec.unit) {
      const material = child.material.clone()
      child.material = material
      skins.push({ material, tone: material.color.clone() })
    }
  })
  const clips = loaded.clips || []
  const figure = {
    object,
    rigged: loaded.object,
    height: spec.height,
    mixer: null,
    actions: null,
    idleSpeed: 1,
    attackFor: 0.7,
    current: null,
    act: null,
    own: null,
    skins
  }
  if (clips.length) {
    const roles = clipRoles(clips)
    const mixer = new THREE.AnimationMixer(loaded.object)
    const action = (index) => (index >= 0 ? mixer.clipAction(clips[index]) : null)
    figure.mixer = mixer
    figure.actions = {
      idle: action(roles.idle),
      walk: action(roles.walk),
      attack: action(roles.attack)
    }
    figure.idleSpeed = roles.idleSpeed
    const strike = clips[roles.attack]
    if (strike) figure.attackFor = Math.max(0.45, Math.min(0.9, strike.duration || 0.7))
    const runa = loaded.object.userData.runa || {}
    const own = foeClips(clips, runa)
    if (own) {
      const once = (index) => {
        const one = action(index)
        if (!one) return null
        one.setLoop(THREE.LoopOnce, 1)
        one.clampWhenFinished = true
        return one
      }
      figure.actions.guard = action(own.guard)
      figure.actions.hit = once(own.hit)
      figure.actions.fall = once(own.fall)
      figure.own = {
        blows: own.blows.map((blow) => ({ ...blow, action: once(blow.index) })),
        // El que sigue, hasta cuando dura lo que hace y el ultimo golpe que acuso.
        turn: 0,
        until: -10,
        hurt: -10,
        // Lo que camina por segundo su clip, en metros. El que flota no pisa.
        pace: runa.paso > 0.1 ? runa.paso * spec.height : 0
      }
    }
  }
  return figure
}

// Arranca un clip que se hace una vez, desde `from` segundos.
function playOnce(figure, act, action, from = 0) {
  figure.act = act
  action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1)
  action.time = from
  if (figure.current !== action) {
    action.fadeIn(0.09)
    if (figure.current) figure.current.fadeOut(0.09)
  }
  action.play()
  figure.current = action
}

// Pasa de un clip a otro con un fundido corto. Si dos cosas usan el mismo clip
// (el lobo solo trae walk) cambia solo la velocidad.
function playFigure(figure, act) {
  if (!figure.mixer || !act || act === figure.act) return
  const next = figure.actions[act] || figure.actions.idle
  if (!next) return
  const speed = act === 'idle' ? figure.idleSpeed : 1
  figure.act = act
  if (next === figure.current) {
    next.setEffectiveTimeScale(speed)
    return
  }
  next.reset().setEffectiveTimeScale(speed).setEffectiveWeight(1).fadeIn(0.18).play()
  if (figure.current) figure.current.fadeOut(0.18)
  figure.current = next
}

// Lo que tira un aventurero que pelea de lejos: la flecha de Yara, el rayo de
// Vaelis. El golpe sale con su animacion (vecinos.js SWING) y da un rato despues.
const NPC_SHOT = { bow: 0xf0e0b8, staff: 0x7ad0ff }
const NPC_FLIGHT = 0.22
// Sus golpes se oyen hasta esa distancia del heroe y nunca tan fuerte como los de el.
const NPC_EARSHOT = 18
const NPC_LOUD = 0.55
// El arma corta el aire este rato antes de dar.
const WHIFF_LEAD = 0.1
// Un monstruo se lanza este rato antes de que caiga su golpe.
const STRIKE_LANDS = 0.16
// Los del companero, que pelea al lado del heroe, se oyen un poco mas.
const MATE_LOUD = 0.65

// Cuanto brilla un monstruo: el destello del golpe que recibe y el de caer.
function glare(state, time) {
  const flash = time - state.flash
  if (flash >= 0 && flash < 0.14) return 2.6
  const fell = time - state.dying
  return state.dying >= 0 && fell >= 0 && fell < 0.2 ? 2 : 1
}

class Crowd {
  constructor(ctx, world, L) {
    this.ctx = ctx
    this.world = world
    this.L = L
    this.group = new THREE.Group()
    ctx.scene.add(this.group)
    this.kinds = new Map()
    this.foes = new Map()
    this.labels = new Map()
    this.blobs = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: softBlob(), transparent: true, depthWrite: false }),
      64
    )
    this.blobs.frustumCulled = false
    this.blobs.count = 0
    this.blobs.renderOrder = -1
    this.group.add(this.blobs)
    this.tick = 0
    this.populated = false
    // El monstruo de la pelea en curso, y cuando cae si gano el heroe.
    this.engaged = null
    this.fallAt = 0
    // Las peleas de los aventureros, por monstruo, y lo que se tiran.
    this.duels = new Map()
    this.shots = []
    this.noises = []
    // Las figuras con esqueleto pedidas o puestas, y cuantas puede haber.
    this.figures = 0
    const touch = globalThis.matchMedia ? globalThis.matchMedia('(pointer: coarse)').matches : false
    const memory = (globalThis.navigator && globalThis.navigator.deviceMemory) || 0
    this.figureCap = figureCap({ touch, memory })
    this.disposed = false
    // Los dobles pintados por tipo; null mientras cargan.
    this.doubles = new Map()
    this.loadDoubles()
  }

  // Trae los dobles pintados. Hasta que llegan no va nada en su lugar: si no, se verian un
  // momento los modelos armados.
  loadDoubles() {
    const { rig, has } = this.ctx
    if (!rig || !has || !has(FOE_DOUBLES)) return
    this.doubles = null
    const done = (loaded) => {
      const found = new Map()
      if (loaded && loaded.object) {
        loaded.object.updateMatrixWorld(true)
        loaded.object.traverse((child) => {
          if (child.isMesh && FOE_BODIES[child.name]) found.set(child.name, child)
        })
      }
      this.doubles = found
    }
    Promise.resolve(rig(FOE_DOUBLES))
      .then(done)
      .catch(() => done(null))
  }

  // Si un monstruo se ve con su cuerpo propio, el de la figura o el del doble.
  bodied(state) {
    if (state.figure && state.figure.object) return true
    return !this.doubles || this.doubles.has(state.kind)
  }

  count() {
    return this.foes.size
  }

  // Para medir y probar: las figuras de Tripo puestas, lo que hacen, el reloj de su
  // mezclador (crece mientras se anima) y por donde va su clip.
  figureInfo() {
    const list = []
    for (const state of this.foes.values()) {
      const figure = state.figure
      if (!figure || !figure.object) continue
      list.push({
        id: state.id,
        kind: state.kind,
        act: figure.act,
        rigged: !!figure.mixer,
        time: figure.mixer ? Math.round(figure.mixer.time * 1000) / 1000 : null,
        clip: figure.current ? Math.round(figure.current.time * 1000) / 1000 : null,
        visible: figure.object.visible
      })
    }
    return { cap: this.figureCap, used: this.figures, list }
  }

  // Pide la figura de Tripo de un monstruo si su tipo la tiene, el sitio trae el
  // GLB y queda lugar; mientras tanto se ve el doble.
  wantFigure(state) {
    const spec = state.model.glb
    if (!spec || state.figure || !this.ctx.rig || this.figures >= this.figureCap) return
    if (this.ctx.has && !this.ctx.has(spec.file)) {
      state.figure = NO_FIGURE
      return
    }
    const pending = { loading: true, dropped: false }
    state.figure = pending
    this.figures++
    const give = (figure) => {
      if (pending.dropped || this.disposed) {
        if (figure) this.dropFigure(figure)
        return
      }
      if (!figure) {
        this.figures--
        state.figure = NO_FIGURE
        return
      }
      state.figure = figure
      this.group.add(figure.object)
    }
    Promise.resolve(this.ctx.rig(spec.file))
      .then((loaded) => give(loaded && loaded.object ? makeFigure(loaded, spec) : null))
      .catch(() => give(null))
  }

  // Con el tope lleno, las figuras van a los mas cerca del heroe: el mas lejos
  // que tiene una la cede (vuelve al doble) si el que pelea no tiene o si otro
  // sin figura esta bastante mas cerca. Uno por cuadro, para no cargar de golpe.
  balanceFigures(hero) {
    if (this.figures < this.figureCap || !this.ctx.rig) return
    const far = (state) => Math.hypot(state.pos.x - hero.x, state.pos.z - hero.z)
    let want = null
    let wantD = Infinity
    let give = null
    let giveD = -1
    for (const state of this.foes.values()) {
      if (state.dying >= 0 || !state.model.glb) continue
      const d = far(state)
      if (!state.figure) {
        const near = state.id === this.engaged ? -1 : d
        if (near < wantD) {
          want = state
          wantD = near
        }
      } else if (state.figure.object && state.id !== this.engaged && d > giveD) {
        give = state
        giveD = d
      }
    }
    if (!want || !give || (wantD >= 0 && wantD + 4 > giveD)) return
    this.freeFigure(give)
    this.wantFigure(want)
  }

  dropFigure(figure) {
    if (figure.mixer) {
      figure.mixer.stopAllAction()
      figure.mixer.uncacheRoot(figure.rigged)
    }
    this.group.remove(figure.object)
    for (const { material } of figure.skins) material.dispose()
    // Los huesos son de esta copia; la geometria y las texturas, del GLB en cache.
    if (this.ctx.dropRig) this.ctx.dropRig(figure.rigged)
  }

  // Suelta la figura de un monstruo que se va (o la que esta cargando).
  freeFigure(state) {
    const figure = state.figure
    state.figure = null
    if (!figure || figure === NO_FIGURE) return
    this.figures--
    if (figure.loading) figure.dropped = true
    else this.dropFigure(figure)
  }

  // Lo que mide un monstruo de pies a cabeza: su cuerpo propio o el modelo armado.
  tall(state, scale = state.model.scale) {
    const { glb } = state.model
    if (glb && this.bodied(state)) return glb.height * (scale / state.model.scale)
    return state.model.height * scale
  }

  // A que altura del piso esta.
  hover(state) {
    const { glb, hover } = state.model
    return glb && glb.hover !== undefined && this.bodied(state) ? glb.hover : hover
  }

  // Pone la figura de un monstruo en su pose y la anima si se ve. dt es el del
  // reloj de la pelea: la pausa del golpe la frena tambien.
  poseFigure(state, pose, time, dt, moving) {
    const figure = state.figure
    const object = figure.object
    let y = pose.y
    // Sin esqueleto no hay clips: flota un poco (los fantasmas ya flotan).
    if (!figure.mixer && state.dying < 0 && !['float', 'fly'].includes(state.model.style)) {
      y += 0.06 + Math.sin((time + state.phase) * 1.7) * 0.06
    }
    object.position.set(pose.x, y, pose.z)
    object.rotation.set(pose.tilt, pose.yaw, pose.roll, 'YXZ')
    object.scale.setScalar(Math.max(0.001, pose.scale / state.model.scale))
    const tall = figure.height * object.scale.x
    FIGURE_SPHERE.center.set(pose.x, y + tall / 2, pose.z)
    FIGURE_SPHERE.radius = Math.max(0.6, tall * 0.75)
    const seen =
      VIEW.intersectsSphere(FIGURE_SPHERE) &&
      FIGURE_SPHERE.center.distanceTo(this.ctx.camera.position) < FIGURE_FAR
    object.visible = seen
    if (!figure.mixer || !seen) return
    if (figure.own) {
      this.playFoe(state, figure, time, moving)
      figure.mixer.update(dt)
      const bright = glare(state, time)
      for (const { material, tone } of figure.skins) {
        material.color.copy(tone).multiplyScalar(bright)
      }
      return
    }
    const act = figureAction({
      time,
      lunge: state.lunge,
      moving,
      dying: state.dying,
      attackFor: figure.attackFor
    })
    // El que cae queda en su ultimo cuadro: su mezclador no corre mas.
    if (!act) return
    playFigure(figure, act)
    figure.mixer.update(dt)
  }

  // Lo que hace un monstruo de cuerpo propio: cae, pega para que el golpe llegue a su hora,
  // acusa el que recibio o, si no, camina, espera en guardia o mira.
  playFoe(state, figure, time, moving) {
    const { own, actions } = figure
    if (state.dying >= 0 && time >= state.dying) {
      if (figure.act !== 'fall' && actions.fall) playOnce(figure, 'fall', actions.fall)
      return
    }
    // Los que ya pasaron (estaba fuera de la vista) no se hacen.
    while (state.blows.length && state.blows[0] < time - 0.1) state.blows.shift()
    if (state.blows.length) {
      const blow = own.blows[own.turn % own.blows.length]
      const from = blowStart(time, state.blows[0], blow.lands)
      if (from !== null) {
        state.blows.shift()
        own.turn++
        own.until = time + blow.action.getClip().duration - from - 0.12
        playOnce(figure, 'attack', blow.action, from)
        return
      }
    }
    if (time < own.until) return
    if (actions.hit && state.recoil > own.hurt && time - state.recoil < 0.15) {
      own.hurt = state.recoil
      own.until = time + actions.hit.getClip().duration - 0.1
      playOnce(figure, 'hit', actions.hit)
      return
    }
    // El que ya perdio espera en guardia el golpe que lo voltea.
    const fights = state.id === this.engaged || state.rival || state.dying >= 0
    playFigure(figure, moving ? 'walk' : fights ? 'guard' : 'idle')
    if (moving && own.pace) {
      const speed = state.from.distanceTo(state.to) / state.moveDur
      figure.current.setEffectiveTimeScale(Math.max(0.6, Math.min(2.2, speed / own.pace)))
    }
  }

  // El doble pintado como una parte mas, del tamano que lo deja en su altura con la escala
  // de siempre del tipo.
  doublePart(kind, double) {
    const size = FOE_BODIES[kind].height / modelOf(kind).scale
    const fit = new THREE.Matrix4().makeScale(size, size, size).multiply(double.matrixWorld)
    return { geometry: double.geometry, own: double.material, motion: 'body', fit }
  }

  // Las mallas de un tipo, con lugar para `need` monstruos (crecen de a dobles).
  meshes(kind, need) {
    let entry = this.kinds.get(kind)
    if (entry && entry.capacity >= need) return entry
    const model = modelOf(kind)
    const capacity = Math.max(8, need * 2, entry ? entry.capacity * 2 : 0)
    const materials = materialsForFoes()
    if (entry) {
      for (const mesh of entry.parts) {
        this.group.remove(mesh)
        mesh.dispose()
      }
    }
    const double = this.doubles.get(kind)
    const parts = (double ? [this.doublePart(kind, double)] : model.parts).map((part) => {
      const mesh = new THREE.InstancedMesh(
        part.geometry,
        part.own || materials[part.material || 'solid'],
        capacity
      )
      mesh.frustumCulled = false
      mesh.castShadow = part.motion !== 'wings'
      mesh.count = 0
      mesh.userData.motion = part.motion
      mesh.userData.fit = part.fit || null
      mesh.userData.pivot = new THREE.Vector3(...(part.pivot || [0, 0, 0]))
      mesh.setColorAt(0, TINT.setRGB(1, 1, 1))
      this.group.add(mesh)
      return mesh
    })
    entry = { model, parts, capacity }
    this.kinds.set(kind, entry)
    return entry
  }

  // El cartel con el nombre, uno por tipo e idioma, del color de la terminal.
  label(kind, name) {
    const key = kind + ':' + this.L('en', 'es')
    if (!this.labels.has(key)) {
      const model = modelOf(kind)
      const color = TERMINAL[model.color] || '#d8d8d0'
      this.labels.set(key, this.ctx.label(this.ctx.text(name || kind), color))
    }
    const template = this.labels.get(key)
    const sprite = new THREE.Sprite(template.material)
    sprite.scale.copy(template.scale)
    sprite.userData.size = template.scale.clone()
    sprite.renderOrder = 10
    return sprite
  }

  add(foe, time) {
    const model = modelOf(foe.kind)
    const at = this.world.built.toWorld(foe.x, foe.y)
    const tag = this.label(foe.kind, foe.name)
    this.group.add(tag)
    const state = {
      id: foe.id,
      kind: foe.kind,
      name: foe.name,
      model,
      cell: { x: foe.x, y: foe.y },
      pos: at.clone(),
      from: at.clone(),
      to: at.clone(),
      moveStart: -1,
      moveDur: 0.4,
      yaw: hash(foe.x, foe.y) * Math.PI * 2,
      phase: hash(Number(foe.id) * 7 + 3, 3) * 10,
      // Los que aparecen con el mapa ya estaban; los que reviven crecen.
      born: this.populated ? time : -10,
      flash: -10,
      lunge: -10,
      // Cuando caen sus proximos golpes, para el que los anima.
      blows: [],
      recoil: -10,
      dying: -1,
      gone: false,
      // El aventurero que lo pelea, donde esta parado y cuando le da su golpe.
      taken: null,
      rival: null,
      blowAt: -1,
      // A quien mira el de la pelea del heroe mientras le pega al companero.
      glance: null,
      glanceUntil: -10,
      tag,
      offset: new THREE.Vector3(),
      // La figura de Tripo: null (sin pedir), la que carga, la puesta o NO_FIGURE.
      figure: null
    }
    this.foes.set(foe.id, state)
    this.wantFigure(state)
    return state
  }

  remove(state) {
    this.freeFigure(state)
    this.group.remove(state.tag)
    this.foes.delete(state.id)
  }

  // Los monstruos del juego: los nuevos aparecen, los que se movieron van a su
  // celda nueva y los que faltan se van (o caen, si eran el de la pelea).
  sync(list, time) {
    const seen = new Set()
    for (const foe of list) {
      seen.add(foe.id)
      let state = this.foes.get(foe.id)
      if (state && state.kind !== foe.kind) {
        this.remove(state)
        state = null
      }
      if (!state) state = this.add(foe, time)
      if (state.dying >= 0) continue
      state.taken = foe.taken || null
      if (state.cell.x !== foe.x || state.cell.y !== foe.y) this.moveTo(state, foe, time)
    }
    for (const state of this.foes.values()) {
      if (seen.has(state.id) || state.dying >= 0) continue
      if (state.id === this.engaged && this.fallAt) state.dying = this.fallAt
      // El que tenia un aventurero: lo volteo el, con el golpe que viene en camino.
      else if (state.taken) state.dying = Math.max(time, state.blowAt) + 0.08
      else state.gone = true
    }
    this.populated = true
  }

  // Las peleas de los aventureros (st.folk, lib/patrullas.js), antes de sync: cada
  // uno cuenta los golpes que dio y los que recibio, y aca se ve la diferencia.
  spar(folk, time) {
    const fighting = new Set()
    for (const one of folk || []) {
      const { fight } = one
      const state = fight && this.foes.get(fight.foe)
      if (!state || state.dying >= 0) continue
      fighting.add(fight.foe)
      const at = this.world.built.toWorld(one.x, one.y)
      state.rival = at
      let duel = this.duels.get(fight.foe)
      // Al llegar al mapa con la pelea empezada no se repiten los golpes viejos.
      if (!duel || duel.who !== one.id) {
        const fresh = fight.swings + fight.hurts <= 1
        duel = {
          who: one.id,
          swings: fresh ? 0 : fight.swings,
          hurts: fresh ? 0 : fight.hurts
        }
        this.duels.set(fight.foe, duel)
      }
      if (fight.swings > duel.swings) {
        // Cuando da el clip de ese golpe (gente.js clash) o, sin los clips, la pose.
        const clips = this.ctx.fights && this.ctx.fights.ready()
        const lands = clips ? landsOf(CRAFTS[one.craft], fight.swings) : SWING.lands
        state.blowAt = time + lands + (fight.far ? NPC_FLIGHT : 0)
        if (fight.far) this.shoot(at, state, one.craft, time + lands)
        const weapon = CRAFTS[one.craft]
        this.noises.push(
          { kind: 'whiff', at: time + lands - (fight.far ? 0 : WHIFF_LEAD), from: at, weapon },
          { kind: 'hit', at: state.blowAt, from: at, weapon, on: state.kind }
        )
      }
      if (fight.hurts > duel.hurts) this.strike(state.id, time)
      duel.swings = fight.swings
      duel.hurts = fight.hurts
    }
    for (const id of this.duels.keys()) {
      if (fighting.has(id)) continue
      this.duels.delete(id)
      const state = this.foes.get(id)
      if (state) state.rival = null
    }
  }

  // Lo que tira el companero del heroe, que sale ya y tarda `flight` segundos.
  shootAt(from, id, craft, time, flight) {
    const state = this.foes.get(id)
    if (state) this.shoot(from, state, craft, time, flight)
  }

  // Una flecha o un rayo que sale de `from` hacia un monstruo a la hora `start`.
  shoot(from, state, craft, start, flight = NPC_FLIGHT) {
    let shot = this.shots.find((one) => one.start < 0)
    if (!shot) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.05, 0.7),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      )
      mesh.visible = false
      this.group.add(mesh)
      shot = { mesh, start: -1, from: new THREE.Vector3(), to: new THREE.Vector3() }
      this.shots.push(shot)
    }
    shot.mesh.material.color.setHex(NPC_SHOT[craft] || NPC_SHOT.bow)
    shot.start = start
    shot.flight = flight
    shot.from.set(from.x, 1.35, from.z)
    shot.to.set(state.pos.x, this.hover(state) + this.tall(state) * 0.55, state.pos.z)
    shot.mesh.position.copy(shot.from)
    shot.mesh.lookAt(shot.to)
  }

  // Lo que se oye de las peleas de los aventureros: mas bajo cuanto mas lejos del
  // heroe.
  listen(time) {
    if (!this.noises.length) return
    const hero = this.ctx.hero.root.position
    this.noises = this.noises.filter(({ kind, at, from, weapon, on }) => {
      if (at > time) return true
      const near = 1 - Math.hypot(from.x - hero.x, from.z - hero.z) / NPC_EARSHOT
      const gain = NPC_LOUD * Math.max(0, near)
      // Lo atrasado (la pestana estuvo tapada) no suena todo junto.
      if (gain > 0 && time - at < 0.3 && this.ctx.cue) this.ctx.cue(kind, 0.1, { weapon, on, gain })
      return false
    })
  }

  fly(time) {
    for (const shot of this.shots) {
      if (shot.start < 0) continue
      const k = (time - shot.start) / shot.flight
      if (k >= 1) shot.start = -1
      shot.mesh.visible = k >= 0 && k < 1
      if (shot.mesh.visible) shot.mesh.position.lerpVectors(shot.from, shot.to, k)
    }
  }

  moveTo(state, foe, time) {
    const to = this.world.built.toWorld(foe.x, foe.y)
    state.cell = { x: foe.x, y: foe.y }
    state.from.copy(state.pos)
    state.to.copy(to)
    state.moveStart = time
    const far = state.from.distanceTo(to)
    const speed =
      { fly: 3.2, float: 1.5, stomp: 1.1, bounce: 2.2, walk: 2.2 }[state.model.style] || 2
    state.moveDur = Math.min(1.4, Math.max(0.22, far / speed))
  }

  // En el recorrido el campo del juego avanza solo, a su ritmo: los monstruos
  // deambulan y nadie pelea (el jugador del campo se queda en el porton, donde
  // ninguno llega).
  tour(field, meadow, dt, time) {
    this.tick += Math.min(dt, 0.25) * meadow.tps
    let steps = 0
    while (this.tick >= 1 && steps < 8) {
      field.tick()
      this.tick -= 1
      steps++
    }
    const list = []
    for (const foe of field.foes) {
      if (foe.dead) continue
      const def = meadow.foes[foe.kind] || {}
      list.push({
        id: foe.id,
        kind: foe.kind,
        name: def.name || foe.kind,
        x: foe.x,
        y: foe.y,
        taken: foe.taken
      })
    }
    if (meadow.folk) this.spar(meadow.folk(field), time)
    this.sync(list, time)
  }

  update(time, dt) {
    const hero = this.ctx.hero.root.position
    const poses = []
    const counts = new Map()
    const camera = this.ctx.camera
    camera.updateMatrixWorld()
    VIEW.setFromProjectionMatrix(
      VIEW_M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    )
    this.balanceFigures(hero)
    this.fly(time)
    this.listen(time)
    for (const state of [...this.foes.values()]) {
      // El golpe de un aventurero, cuando llega.
      if (state.blowAt >= 0 && time >= state.blowAt) {
        state.blowAt = -1
        this.hit(state.id, time)
      }
      if (state.gone) {
        this.remove(state)
        continue
      }
      // Si se libero lugar (otro cayo o se fue), el que espera pide su figura.
      if (!state.figure && state.dying < 0) this.wantFigure(state)
      let k = 1
      if (state.moveStart >= 0) {
        k = Math.min(1, (time - state.moveStart) / state.moveDur)
        state.pos.lerpVectors(state.from, state.to, k * k * (3 - 2 * k))
        if (k >= 1) state.moveStart = -1
      }
      const moving = state.moveStart >= 0
      // El que pelea se aparta del heroe lo que mide su cuerpo; el resto, si se
      // le encima, tambien. Solo se dibuja asi: la celda es la del juego.
      const engaged = state.id === this.engaged
      const dx = state.pos.x - hero.x
      const dz = state.pos.z - hero.z
      const near = Math.hypot(dx, dz)
      const room = 0.55 + state.model.girth * state.model.scale + (engaged ? 0.3 : 0.05)
      state.offset.set(0, 0, 0)
      if ((engaged || near < room) && state.dying < 0 && near < room) {
        const ux = near > 0.05 ? dx / near : Math.sin(state.yaw)
        const uz = near > 0.05 ? dz / near : Math.cos(state.yaw)
        state.offset.set(ux * (room - near), 0, uz * (room - near))
      }
      // Mira hacia donde va; quieto, al heroe si esta cerca.
      let want = state.yaw
      const rival = state.rival || (time < state.glanceUntil ? state.glance : null)
      if (moving) want = Math.atan2(state.to.x - state.from.x, state.to.z - state.from.z)
      else if (rival) want = Math.atan2(rival.x - state.pos.x, rival.z - state.pos.z)
      else if (engaged || near < 9) want = Math.atan2(-dx, -dz)
      const turn = engaged || rival ? 10 : moving ? 8 : 2.5
      const delta = Math.atan2(Math.sin(want - state.yaw), Math.cos(want - state.yaw))
      state.yaw += delta * Math.min(1, dt * turn)
      const pose = this.pose(state, time, k, moving)
      if (!pose) {
        this.remove(state)
        continue
      }
      // Con su figura de Tripo no ocupa lugar en las mallas del tipo.
      const figured = !!(state.figure && state.figure.object)
      let slot = -1
      if (figured) this.poseFigure(state, pose, time, dt, moving)
      else {
        slot = counts.get(state.kind) || 0
        counts.set(state.kind, slot + 1)
      }
      poses.push([state, pose, slot])
      // El nombre arriba de la cabeza, si esta cerca del heroe o pelea.
      const top = pose.y + this.tall(state, pose.scale)
      // En la pelea el nombre y la vida van en la barra de arriba (#foebar).
      state.tag.position.set(pose.x, top + 0.55, pose.z)
      // A menos de TAG_FULL m de la camara el cartel no crece en la pantalla
      // (en tercera persona, en un pasillo de la cripta, quedaba enorme); y si
      // el monstruo pasa pegado a la camara, se oculta.
      const seen = state.tag.position.distanceTo(this.ctx.camera.position)
      state.tag.scale.copy(state.tag.userData.size).multiplyScalar(Math.min(1, seen / TAG_FULL))
      state.tag.visible = state.dying < 0 && !engaged && near < 16 && seen > TAG_HIDE
    }
    let blobs = 0
    for (const [state, pose, slot] of poses) {
      if (slot >= 0 && this.doubles) {
        this.write(this.meshes(state.kind, counts.get(state.kind)), slot, pose, state, time)
      }
      // La sombra blanda, mas chica si vuela alto.
      const size = state.model.scale * (state.model.style === 'stomp' ? 1.7 : 1.1)
      const lift = 1 + Math.max(0, pose.y) * 0.4
      M4.compose(
        V3.set(pose.x, 0.025, pose.z),
        Q4.identity(),
        S3.set(size / lift, 1, (size * 0.8) / lift)
      )
      if (blobs < 64) this.blobs.setMatrixAt(blobs++, M4)
    }
    for (const [kind, entry] of this.kinds) {
      const used = counts.get(kind) || 0
      for (const mesh of entry.parts) {
        mesh.count = used
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
    }
    this.blobs.count = blobs
    this.blobs.instanceMatrix.needsUpdate = true
  }

  // Como se ve un monstruo en este cuadro: posicion, giro, inclinacion, escala y
  // lo que hacen sus partes (alas, brazos). null si ya termino de caer.
  pose(state, time, k, moving) {
    const t = time + state.phase
    // El de cuerpo propio ya se mueve con sus clips: entero solo se mueve el que flota.
    const own = state.figure && state.figure.own
    const floats = ['fly', 'float'].includes(state.model.style)
    const style = own && !floats ? 'own' : state.model.style
    const base = this.hover(state)
    let y = base
    let tilt = 0
    let roll = 0
    let squash = 1
    let wing = 1
    let arms = 0
    if (style === 'fly') {
      y += Math.sin(t * 3.1) * 0.12 + Math.sin(t * 7.3) * 0.03
      tilt = moving ? 0.35 : Math.sin(t * 1.7) * 0.08
      roll = Math.sin(t * 2.3) * 0.12
      wing = 0.25 + Math.abs(Math.sin(t * 38)) * 1.1
    } else if (style === 'float') {
      y += Math.sin(t * 1.6) * 0.15
      roll = Math.sin(t * 0.9) * 0.06
    } else if (style === 'stomp') {
      const stride = moving ? Math.abs(Math.sin(k * Math.PI * 2)) : 0
      y += stride * 0.12
      roll = moving ? Math.sin(k * Math.PI * 2) * 0.08 : Math.sin(t * 0.8) * 0.02
      squash = 1 + Math.sin(t * 1.4) * 0.015
      arms = Math.sin(t * 0.9) * 0.05 + (moving ? Math.sin(k * Math.PI * 2) * 0.25 : 0)
    } else if (style === 'bounce') {
      const hop = moving ? Math.sin(k * Math.PI) : Math.max(0, Math.sin(t * 2.6)) * 0.25
      y += hop * 0.45
      squash = 1 + (moving ? -Math.cos(k * Math.PI * 2) * 0.12 : Math.sin(t * 5.2) * 0.06)
    } else if (style !== 'own') {
      y += moving ? Math.abs(Math.sin(k * Math.PI * 2)) * 0.06 : 0
      roll = Math.sin(t * 1.3) * 0.03
      squash = 1 + Math.sin(t * 2) * 0.012
    }
    // Ataque: se lanza hacia el heroe y vuelve; golpeado: retrocede.
    const lunge = time - state.lunge
    let reach = 0
    if (lunge >= 0 && lunge < 0.42) {
      const s = Math.sin((lunge / 0.42) * Math.PI)
      reach = s * (style === 'stomp' || own ? 0.35 : 0.6)
      if (style === 'stomp') arms = -1.3 * s
      if (style === 'bounce') y += s * 0.3
    }
    const hit = time - state.recoil
    const back = hit >= 0 && hit < 0.35 ? (1 - hit / 0.35) ** 2 * 0.35 : 0
    // Al revivir crece desde el suelo; al caer se tumba y se hunde.
    let scale = state.model.scale
    const born = time - state.born
    if (born >= 0 && born < 0.6) scale *= Math.sqrt(born / 0.6)
    let fall = 0
    if (state.dying >= 0 && time >= state.dying) {
      const d = time - state.dying
      if (d > 2.4) return null
      fall = Math.min(1, d / 0.45)
      const bounce = d > 0.45 && d < 0.7 ? Math.sin(((d - 0.45) / 0.25) * Math.PI) * 0.06 : 0
      wing = 0
      y = base * (1 - fall) + bounce - Math.max(0, d - 1.1) * 1.4
    }
    const fx = Math.sin(state.yaw)
    const fz = Math.cos(state.yaw)
    return {
      x: state.pos.x + state.offset.x + fx * (reach - back),
      y,
      z: state.pos.z + state.offset.z + fz * (reach - back),
      yaw: state.yaw,
      // El que trae su caida no se tumba entero.
      tilt: tilt - (own && state.figure.actions.fall ? 0 : fall * 1.45),
      roll,
      squash,
      wing,
      arms,
      scale
    }
  }

  write(entry, slot, pose, state, time) {
    E3.set(pose.tilt, pose.yaw, pose.roll, 'YXZ')
    Q4.setFromEuler(E3)
    const wide = pose.scale / Math.sqrt(pose.squash)
    BASE.compose(V3.set(pose.x, pose.y, pose.z), Q4, S3.set(wide, pose.scale * pose.squash, wide))
    TINT.setScalar(glare(state, time))
    for (const mesh of entry.parts) {
      const { motion, pivot, fit } = mesh.userData
      if (motion === 'wings' || (motion === 'arms' && pose.arms)) {
        LOCAL.makeTranslation(pivot.x, pivot.y, pivot.z)
        if (motion === 'wings') LOCAL.multiply(PART.makeScale(1, pose.wing, 1))
        else LOCAL.multiply(PART.makeRotationX(pose.arms))
        LOCAL.multiply(PART.makeTranslation(-pivot.x, -pivot.y, -pivot.z))
        mesh.setMatrixAt(slot, PART.multiplyMatrices(BASE, LOCAL))
      } else mesh.setMatrixAt(slot, fit ? PART.multiplyMatrices(BASE, fit) : BASE)
      mesh.setColorAt(slot, TINT)
    }
  }

  // Lo que el combate le pide a un monstruo: destello y retroceso, o el ataque.
  hit(id, time) {
    const state = this.foes.get(id)
    if (!state) return
    state.flash = time
    state.recoil = time
  }

  strike(id, time) {
    const state = this.foes.get(id)
    if (!state) return
    state.lunge = time
    // El golpe que no se aviso con windUp, el de un aventurero, cae enseguida.
    const own = state.figure && state.figure.own
    const busy = own && state.figure.act === 'attack' && time < own.until
    if (own && !busy && !state.blows.length) state.blows.push(time + STRIKE_LANDS)
  }

  // Un golpe suyo va a caer a la hora `at`: el que tiene su clip empieza antes.
  windUp(id, at) {
    const state = this.foes.get(id)
    if (state && state.figure && state.figure.own) state.blows.push(at)
  }

  // El de la pelea se da vuelta hacia el companero del heroe hasta `until`.
  glance(id, at, until) {
    const state = this.foes.get(id)
    if (state) Object.assign(state, { glance: { x: at.x, z: at.z }, glanceUntil: until })
  }

  // Donde se ve (para los numeros y los golpes), cuanto mide y que es.
  spot(id) {
    const state = this.foes.get(id)
    if (!state) return null
    return {
      x: state.pos.x + state.offset.x,
      z: state.pos.z + state.offset.z,
      top: this.hover(state) + this.tall(state),
      style: state.model.style,
      kind: state.kind,
      name: state.name
    }
  }

  dispose() {
    this.ctx.scene.remove(this.group)
    for (const entry of this.kinds.values()) for (const mesh of entry.parts) mesh.dispose()
    for (const state of this.foes.values()) this.freeFigure(state)
    this.disposed = true
    // Los nombres: cada tipo tiene su textura; los carteles la comparten.
    for (const template of this.labels.values()) {
      template.material.map.dispose()
      template.material.dispose()
    }
    for (const { mesh } of this.shots) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    this.shots.length = 0
    this.duels.clear()
    this.blobs.geometry.dispose()
    this.blobs.material.dispose()
    this.blobs.dispose()
    this.foes.clear()
    this.kinds.clear()
  }
}

// ---------------------------------------------------------------------------
// El combate en el mapa: lo que paso en cada turno (el juego resuelve varios
// ticks por ataque) se cuenta con golpes, numeros, barras y la ayuda de teclas.

// El color y el tamano del arco de luz de las armas que no van con los de siempre.
const ARC_TONE = { warhammer: 0xffd080, unarmed: 0xffe8d0, spear: 0xfff8e0 }
const ARC_SIZE = { warhammer: 1.25, unarmed: 0.7 }
// Lo menos que se ve del heroe tomando envion, en segundos: el primer golpe de una
// pelea, con el arma lista, sale en el acto.
const WINDUP = 0.18
// Lo que sigue cubierto despues de parar un golpe, en segundos.
const COVER = 0.4
// Los monstruos que pegan de lejos tiran algo: piedra, jabalina, flecha, rayo.
const FOE_SHOT = {
  golem: 0xb2a174,
  barbarian_thrower: 0xd8c090,
  skeleton_archer: 0xd8c090,
  espectro: 0x7ff8ff
}

// La parte de la vida por debajo de la cual el monstruo habla de la poca vida
// (la suya o la del heroe), una vez por pelea.
const LOW_HP = 0.3

class Effects {
  // hint(st, touch), si viene, reemplaza la ayuda de la pradera (nearHint): la
  // de un lugar de adentro.
  // feel, si viene: { stop(ms), shake(amount), contact(), cue(kind, share),
  // voice(event, info) }, la pausa del golpe, el temblor de la camara, el aviso
  // de que empezo una pelea, el sonido y la vibracion, y lo que dice el monstruo
  // (createMeadow).
  constructor(ctx, crowd, bits, L, hint = null, feel = null) {
    this.ctx = ctx
    this.crowd = crowd
    this.bits = bits
    this.L = L
    this.hint = hint
    this.feel = feel
    // Hasta cuando dura el ultimo turno: cuando cae su golpe (el ritmo espera).
    this.busyUntil = -10
    // Cuando cayo el ultimo golpe que se mostro: el siguiente, IMPACT_GAP despues.
    this.lastImpact = -10
    this.lastMate = -10
    this.heroBrace = -10
    this.heroStep = -10
    // Cubierto (L4): el aro del heroe va celeste hasta el golpe que para. El cuerpo
    // aguanta cubierto un momento mas (COVER).
    this.guarding = false
    this.coverUntil = -10
    // La recarga de los dos durante el turno (tripo-combate.mjs chargeLine): la
    // muestran las barras de carga y los arcos de los aros.
    this.heroCharge = chargeLine(1, 1, 0, 0)
    this.foeCharge = chargeLine(1, 1, 0, 0)
    // La vida del heroe que se ve: baja con el golpe que se muestra (heroHp). La del
    // companero, igual (allyHp).
    this.shownHp = null
    this.shownAlly = null
    // Con quien se pelea (para que hable: voces-player.js) y si ya dijo lo de
    // la poca vida de cada uno en esta pelea.
    this.talker = null
    this.pies = new Map()
    this.group = new THREE.Group()
    ctx.scene.add(this.group)
    this.last = null
    this.engaged = null
    // El arma del ultimo golpe del heroe, para como suena al dar.
    this.weapon = null
    this.spot = null
    this.barHp = 0
    this.zoom = { k: 0, base: 0 }
    this.queue = []
    this.numbers = []
    this.textures = new Map()
    this.heroLunge = -10
    this.heroRecoil = -10
    this.slashAt = -10
    this.slashYaw = 0
    this.slashSide = 1
    this.slashTilt = 0
    this.boltAt = -10
    this.burstAt = -10
    this.boltFrom = new THREE.Vector3()
    this.boltTo = new THREE.Vector3()
    const additive = (color) =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        forceSinglePass: true
      })
    // El arco del tajo, el proyectil y la onda del golpe: uno de cada uno.
    // El tajo no se suma a lo de atras: sobre el pasto claro se perderia.
    this.slash = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 1.4, 28, 1, -1.05, 2.1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xfff6d8,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true
      })
    )
    this.bolt = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.07, 0.75),
      new THREE.MeshBasicMaterial({ color: 0xfff2c8 })
    )
    this.burst = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.34, 28).rotateX(-Math.PI / 2),
      additive(0xffffff)
    )
    // Los aros de la pelea: rojo bajo el monstruo, dorado bajo el heroe.
    this.foeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 0.86, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xff4030,
        transparent: true,
        opacity: 0.7,
        depthWrite: false
      })
    )
    this.heroRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.66, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xe0c060,
        transparent: true,
        opacity: 0.6,
        depthWrite: false
      })
    )
    // La recarga sobre cada aro: un arco que se llena hasta cerrar el circulo
    // (dorado el del heroe, rojo el del monstruo). La geometria sale de pie().
    const pieMaterial = (color) =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true
      })
    this.heroPie = new THREE.Mesh(this.pie(0.69, 0.8, 1), pieMaterial(0xffe9a0))
    this.foePie = new THREE.Mesh(this.pie(0.89, 1.0, 1), pieMaterial(0xff8a70))
    // Las barras de carga debajo de los dos (ChargeBar).
    this.heroBar = new ChargeBar(this.group, { color: 0xe8b84a, ready: 0xfff2b0 })
    this.foeBar = new ChargeBar(this.group, { color: 0xe0503c, ready: 0xff9a80, width: 0.075 })
    // El aviso antes del contacto: un aro rojo tenue bajo los que estan cerca.
    this.aggro = []
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 0.74, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: 0xff3a28,
          transparent: true,
          opacity: 0,
          depthWrite: false
        })
      )
      this.aggro.push(ring)
    }
    const meshes = [this.slash, this.bolt, this.burst, this.foeRing, this.heroRing]
    for (const mesh of [...meshes, this.heroPie, this.foePie, ...this.aggro]) {
      mesh.visible = false
      mesh.renderOrder = 4
      this.group.add(mesh)
    }
    // La chispa del impacto: una estrella que se abre y se apaga.
    this.spark = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sparkTexture(),
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending
      })
    )
    this.spark.visible = false
    this.spark.renderOrder = 13
    this.sparkAt = -10
    this.group.add(this.spark)
  }

  // La estrella en un punto, del color del golpe.
  sparkle(x, y, z, hex, time) {
    this.sparkAt = time
    this.spark.position.set(x, y, z)
    this.spark.material.color.setHex(hex)
  }

  // Un arco del aro de recarga, lleno en k (0 a 1), en 32 pasos guardados: la
  // geometria se comparte entre cuadros y se libera en dispose. Arranca arriba
  // (lejos de la camara) y crece en el sentido del reloj.
  pie(inner, outer, k) {
    const step = Math.max(1, Math.round(Math.max(0, Math.min(1, k)) * 32))
    const key = `${inner}:${step}`
    if (!this.pies.has(key)) {
      const length = (step / 32) * Math.PI * 2
      const geometry = new THREE.RingGeometry(inner, outer, 40, 1, Math.PI / 2 - length, length)
      this.pies.set(key, geometry.rotateX(-Math.PI / 2))
    }
    return this.pies.get(key)
  }

  fighting() {
    return this.engaged !== null
  }

  // Si la animacion del ultimo turno sigue (el ritmo del combate la espera).
  busy(time) {
    return time < this.busyUntil
  }

  // Lo cargado de las dos barras ahora (para el boton Atacar), o null.
  charge(time) {
    if (this.engaged === null) return null
    return { hero: chargeAt(this.heroCharge, time), foe: chargeAt(this.foeCharge, time) }
  }

  // La vida del heroe que muestra la pelea, o null si no hay pelea en pantalla.
  heroHp() {
    return this.engaged !== null || this.queue.length ? this.shownHp : null
  }

  // La del companero, igual.
  allyHp() {
    return this.engaged !== null || this.queue.length ? this.shownAlly : null
  }

  // El arma con la que el heroe esta en guardia, o undefined si no pelea. El juego
  // termina la pelea en el acto, pero el ultimo golpe tarda en caer: hasta ahi, sigue.
  armed() {
    if (this.engaged !== null && this.last) return this.last.weapon || null
    const blow = this.queue.find(({ kind }) => kind === 'swing' || kind === 'foe-hit')
    return blow ? blow.weapon || null : undefined
  }

  debug() {
    return {
      engaged: this.engaged,
      queue: this.queue.length,
      numbers: this.numbers.length,
      bar: this.barHp,
      busyUntil: this.busyUntil,
      lastImpact: this.lastImpact,
      shownHp: this.shownHp,
      last: this.last ? { hp: this.last.hp, foeHp: this.last.foeHp, tick: this.last.tick } : null
    }
  }

  texture(text, color) {
    const key = text + color
    if (!this.textures.has(key)) this.textures.set(key, textSprite(text, color))
    return this.textures.get(key)
  }

  // Un numero que sube y se apaga desde (x, y, z), `delay` segundos despues.
  number(text, color, x, y, z, time, delay = 0, size = 1) {
    const { texture, w, h } = this.texture(text, color)
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        depthTest: false
      })
    )
    sprite.scale.set(w, h, 1)
    sprite.renderOrder = 12
    sprite.visible = false
    const at = x + (hash(this.numbers.length, Math.round(time * 100)) - 0.5) * 0.3
    sprite.position.set(at, y, z)
    this.group.add(sprite)
    this.numbers.push({ sprite, start: time + delay, x: at, y, z, w: w * size, h: h * size, size })
    if (this.numbers.length > 10) this.drop(this.numbers[0])
  }

  drop(entry) {
    this.group.remove(entry.sprite)
    entry.sprite.material.dispose()
    this.numbers.splice(this.numbers.indexOf(entry), 1)
  }

  // Cada cuadro de la partida, antes de mover a los monstruos: compara la pelea
  // con la del cuadro anterior y arma lo que paso. st.fight es la pelea del
  // juego (tripo-estado.js fightOf), field el campo (por el registro de la pelea
  // que termino) y said el registro del juego (por lo que cobro el heroe).
  sync(st, field, said, time, touch) {
    const fight = st.fight
    const crowd = this.crowd
    if (fight && (!this.last || this.last.id !== fight.id)) {
      // Contacto: los dos se miran, aparecen los aros y la barra.
      this.engaged = fight.id
      crowd.engaged = fight.id
      crowd.fallAt = 0
      this.barHp = fight.foeHp
      this.shownHp = fight.hp
      this.shownAlly = fight.ally ? fight.ally.hp : null
      const spot = crowd.spot(fight.id)
      if (spot) this.number('!', '#ffd040', spot.x, spot.top + 0.9, spot.z, time)
      const now = (cd, max) => charge(cd, max)
      const hero = now(fight.heroCd, fight.heroCdMax)
      const foe = now(fight.foeCd, fight.foeCdMax)
      this.heroCharge = chargeLine(hero, hero, time, time)
      this.foeCharge = chargeLine(foe, foe, time, time)
      if (this.feel) this.feel.contact()
      this.talker = {
        id: fight.id,
        kind: fight.kind,
        foeMax: Math.max(1, Number(fight.foeMaxhp) || 1),
        heroMax: Math.max(1, Number(fight.maxhp) || 1),
        foeLow: false,
        heroLow: false
      }
      this.say('contact')
    } else if (fight && (fight.tick !== this.last.tick || fight.logged !== this.last.logged)) {
      this.turn(this.last, fight, time)
    } else if (!fight && this.last) {
      // Termino. El juego ya anoto la pelea entera en lastFight: se cuenta el
      // ultimo turno con su registro y, si gano el heroe, el monstruo cae
      // despues del golpe.
      const ended = field && field.lastFight ? field.lastFight : null
      const won = !!ended && ended.over === 'ganaste'
      if (ended) {
        // Si cayo el heroe, la ficha ya lo curo en la iglesia: su vida es 0.
        const hp = ended.over === 'moriste' ? 0 : st.hp
        const log = Array.isArray(ended.log) ? ended.log : []
        const tail = log[log.length - 1]
        const after = {
          ...this.last,
          tick: tail && tail.tick > this.last.tick ? tail.tick : this.last.tick,
          foeHp: won ? 0 : this.last.foeHp,
          hp,
          log: log.slice(-12),
          logged: tail && Number.isFinite(Number(tail.n)) ? tail.n : this.last.logged
        }
        const blow = this.turn(this.last, after, time)
        if (won) {
          crowd.fallAt = time + blow + 0.08
          this.victory(said, crowd.fallAt)
        }
      }
      this.engaged = null
      // El que cae sigue marcado hasta que crowd.sync lo vea irse.
      if (!won) crowd.engaged = null
    }
    this.last = fight
    if (fight) this.spot = crowd.spot(fight.id) || this.spot
    // Fuera de la pelea, los que estan por tocar al heroe (aro rojo tenue).
    // El que pelea un aventurero no cuenta: tocarlo no empieza nada.
    const loose = (st.foes || []).filter((foe) => !foe.taken)
    this.near = fight ? [] : nearFoes(loose, st.location, 3)
    this.hud(st, fight, touch)
  }

  // Despues de crowd.sync: el que cayo ya quedo marcado.
  settle() {
    if (this.engaged === null) this.crowd.engaged = null
  }

  // La barra del monstruo arriba (como la del Coloso) y la ayuda de teclas.
  hud(st, fight, touch) {
    const { foebar, hint } = this.bits
    const L = this.L
    if (fight) {
      const name = this.ctx.text(this.spot ? this.spot.name : fight.kind)
      const share = Math.max(0, Math.min(1, this.barHp / Math.max(1, fight.foeMaxhp)))
      const shown = `${name}|${this.barHp}|${fight.foeMaxhp}`
      if (shown !== this.barShown) {
        this.barShown = shown
        foebar.innerHTML =
          `<b>${escapeHtml(name)}</b>` +
          `<div class="bar"><i style="width:${(share * 100).toFixed(1)}%"></i>` +
          `<span>${this.barHp}/${fight.foeMaxhp}</span></div>`
      }
      foebar.hidden = false
      hint.className = 'fight'
      const text = this.fightHint(fight, touch)
      if (hint.textContent !== text) hint.textContent = text
      hint.hidden = false
      return
    }
    foebar.hidden = true
    hint.className = ''
    let near = this.hint ? this.hint(st, touch) : this.nearHint(st, touch)
    // Sin otra ayuda: si un monstruo esta por tocarlo, que tocarlo es pelear.
    if (!near && this.near && this.near.length && this.near[0].d <= 2) {
      near = L('Contact starts a fight', 'Tocarlo empieza la pelea')
    }
    if (hint.textContent !== near) hint.textContent = near
    hint.hidden = !near
  }

  // La ayuda durante la pelea: que hace el proximo ataque (tripo-combate.mjs
  // readout). Atacar pasa el turno aunque el arma se este recargando.
  // Con L3 cada ataque corre hasta el proximo golpe: "pega en n turnos" cuenta
  // los golpes del monstruo que llegan antes. En la compu nombra las teclas de
  // la guardia, la pocion y la retirada; en el celular estan los botones.
  fightHint(fight, touch) {
    const L = this.L
    const next = readout(fight) || { state: 'attack', n: 1 }
    const keys = touch
      ? ''
      : L(' · G guard · P potion · B back off', ' · G guardia · P pocion · B retirarse')
    if (next.state === 'recharge') {
      return (
        L(`Reloading · hits in ${next.n} turns`, `Recargando · pega en ${next.n} turnos`) + keys
      )
    }
    if (next.state === 'wait') {
      return L(`Out of reach · ${next.n} turns`, `Fuera de alcance · ${next.n} turnos`) + keys
    }
    return touch
      ? L('Attack or the stick toward it', 'Atacar o el stick hacia el')
      : L('F or Space: attack', 'F o Espacio: atacar') + keys
  }

  // La ayuda fuera de la pelea: hablar con la guardabosques, entrar a la cripta
  // o al portal, volver a la ciudad. En el celular nombra los botones (Usar,
  // Ciudad), no las teclas.
  nearHint(st, touch = false) {
    const L = this.L
    const key = (letter) => (touch ? '' : letter + ' · ')
    const meadow = this.crowd.world.data.meadow
    const at = st.location
    if (!at || !meadow) return ''
    const close = (p, rx, ry) => Math.abs(p.x - at.x) <= rx && Math.abs(p.y - at.y) <= ry
    // La guardabosques o un aventurero: a quien le habla la tecla (st.person).
    // Al aventurero que esta libre, sin companero, tambien se lo contrata (U).
    if (st.person) {
      const hire = !touch && hireHere(st)
      // Al lado de una piedra de viaje, la E es de la piedra (lo dice el otro cartel).
      if (st.near) return hire ? 'U · ' + L('hire ', 'contratar a ') + st.person.name : ''
      const also = hire ? ' · U ' + L('hire', 'contratar') : ''
      return key('E') + L('talk to ', 'hablar con ') + st.person.name + also
    }
    if (close(meadow.crypt, 6, 3)) {
      return L('X · step on it to go down to the crypt', 'X · pisala para bajar a la cripta')
    }
    if (close(meadow.portal, 9, 5)) {
      return L('O · step into the portal of the Colossus', 'O · entra al portal del Coloso')
    }
    if (close(meadow.gate, 7, 3)) {
      return touch
        ? L('Town · back to RUNA', 'Ciudad · volver a RUNA')
        : L('< or T · back to RUNA', '< o T · volver a RUNA')
    }
    if (close(meadow.nox, 7, 3)) return L('N · cross into NOX', 'N · cruzar a NOX')
    // Herido y lejos: T vuelve a la ciudad (en la iglesia se cura).
    if (st.maxhp && st.hp / st.maxhp < 0.4) {
      return touch
        ? L('Low HP · Town: back to RUNA to heal', 'Poca vida · Ciudad: volver a RUNA a curarte')
        : L('Low HP · T: back to RUNA to heal', 'Poca vida · T: volver a RUNA a curarte')
    }
    return ''
  }

  // Un turno: lo que paso entre dos lecturas de la pelea (tripo-combate.mjs
  // turnEvents: del registro con datos, L1, o por las vidas), en el orden del
  // juego. Con el turno hasta el proximo golpe (L3) el turno dura en la pagina
  // los segundos que duro en el juego (turnLead): las barras de carga se llenan
  // en ese tiempo y el golpe cae al final, nunca a menos de IMPACT_GAP del
  // anterior. Lo que paso antes del golpe (la pocion, la guardia) se ve al
  // empezar. Devuelve cuando cae el ultimo golpe del heroe, en segundos desde
  // ahora, y deja en busyUntil cuando cae el golpe del turno (el ritmo del
  // combate espera hasta ahi).
  turn(before, after, time) {
    const events = turnEvents(before, after)
    // La guardia dura un turno: la de este, si la hay, la prende su evento.
    this.guarding = false
    const lead = turnLead(before, after)
    const blows = events.some((event) => event.who === 'hero' || event.who === 'foe')
    // Con los clips de pelea el golpe se ve venir: arranca antes de dar (golpes.js).
    const fighter = this.fighter()
    const style = styleOf(after.weapon)
    const flight = fighter ? STYLES[style].flight || 0 : 0
    let windup = fighter && events.some((event) => event.who === 'hero') ? WINDUP + flight : 0
    // El golpe del companero tambien se ve venir, y el turno se cierra despues.
    const mate = this.mate()
    if (events.some((event) => event.who === 'ally')) {
      windup = Math.max(windup, WINDUP + (mate ? mate.flight : 0))
    }
    // Y la guardia tiene que estar arriba cuando llega el golpe que para.
    if (fighter && events.some((event) => event.who === 'guard')) windup = Math.max(windup, WINDUP)
    const land = blows
      ? Math.max(time + lead, this.lastImpact + IMPACT_GAP, time + windup)
      : time + lead
    const lines = turnCharges(before, after, events, time, land)
    this.heroCharge = lines.hero
    this.foeCharge = lines.foe
    // El companero pega en el medio del turno, cuando le toco en el juego.
    const mateTimes = this.mateTimes(before, after, events, time, land, mate)
    let at = land
    let early = time
    let landed = false
    let blow = 0
    let foeHp = before.foeHp
    let hp = before.hp
    let allyHp = before.ally ? before.ally.hp : 0
    for (const event of events) {
      if (event.who === 'hero') {
        foeHp = Math.max(0, foeHp - event.amount)
        if (fighter) fighter.strike(style, { in: at - flight - time })
        this.queue.push(
          {
            at: Math.max(time, at - (flight || 0.12)),
            kind: 'swing',
            weapon: after.weapon,
            id: before.id,
            flight,
            // El arco es el de este golpe, aunque la guardia se baje antes.
            arc: fighter ? arcOf(style, fighter.blows) : undefined
          },
          {
            at,
            kind: 'foe-hit',
            weapon: after.weapon,
            id: before.id,
            amount: event.amount,
            share: event.share,
            hp: foeHp
          }
        )
        blow = Math.max(blow, at - time)
        this.lastImpact = at
        landed = true
        at += 0.28
      } else if (event.who === 'ally') {
        foeHp = Math.max(0, foeHp - event.amount)
        const when = mateTimes.shift()
        if (mate) this.queue.push({ ...when, kind: 'ally-swing', id: before.id, mate })
        this.queue.push({
          at: when.lands,
          kind: 'foe-hit',
          mate,
          // El heroe sigue en guardia hasta que cae (armed).
          weapon: after.weapon,
          id: before.id,
          amount: event.amount,
          share: event.share,
          hp: foeHp
        })
        blow = Math.max(blow, when.lands - time)
        // El que lo voltea cierra el turno: nadie mas pega despues.
        if (foeHp === 0) {
          this.lastImpact = Math.max(this.lastImpact, when.lands)
          landed = true
        }
      } else if (event.who === 'foe' && event.target === 'ally') {
        allyHp = Math.max(0, allyHp - event.amount)
        this.crowd.windUp(before.id, at)
        this.queue.push(
          {
            at: Math.max(time, at - 0.42),
            kind: 'foe-turn',
            id: before.id,
            until: at + 0.35,
            mate
          },
          { at: Math.max(time, at - STRIKE_LANDS), kind: 'foe-swing', id: before.id, mate },
          {
            at,
            kind: 'ally-hit',
            id: before.id,
            weapon: after.weapon,
            amount: event.amount,
            share: event.share,
            hp: allyHp,
            mate
          }
        )
        this.lastImpact = at
        landed = true
        at += 0.32
      } else if (event.who === 'foe') {
        hp = Math.max(0, hp - event.amount)
        this.crowd.windUp(before.id, at)
        this.queue.push({
          at: Math.max(time, at - STRIKE_LANDS),
          kind: 'foe-swing',
          id: before.id
        })
        this.queue.push({
          at,
          kind: 'hero-hit',
          id: before.id,
          amount: event.amount,
          share: event.share,
          blocked: event.blocked || 0,
          hp
        })
        this.lastImpact = at
        landed = true
        at += 0.32
      } else {
        // Lo que no es un golpe va al empezar el turno (o despues del golpe, si
        // vino despues): un paso, plantarse, la guardia, la pocion, la retirada.
        const when = landed ? at : early
        if (event.who === 'potion') hp = Math.min(Number(before.maxhp) || hp, hp + event.amount)
        this.queue.push({ at: when, kind: event.who, hp, clean: event.clean, wind: !!event.wind })
        if (landed) at += 0.2
        else early += 0.08
      }
    }
    this.busyUntil = Math.max(this.busyUntil, landed ? this.lastImpact : time + lead)
    return blow
  }

  // Cuando da cada golpe del companero y cuando arranca, para que se vea venir: su
  // tick, puesto en los segundos del turno. Nunca despues del golpe que lo cierra, asi
  // la vida del monstruo baja en orden.
  mateTimes(before, after, events, time, land, mate) {
    const ticks = Math.max(1, after.tick - before.tick)
    const style = mate ? mate.style : 'unarmed'
    const clips = !!(mate && mate.fighter())
    const flight = mate ? mate.flight : 0
    let last = Math.max(time, this.lastMate + IMPACT_GAP)
    let blows = mate ? mate.blows : 0
    return events
      .filter((event) => event.who === 'ally')
      .map(({ tick }) => {
        const share = Math.max(0, Math.min(1, (tick - before.tick) / ticks))
        const lands = Math.max(last, time + share * (land - time), time + WINDUP + flight)
        last = lands + IMPACT_GAP
        this.lastMate = lands
        blows++
        const wind = clips ? landsOf(style, blows) : SWING.lands
        return { at: Math.max(time, lands - flight - wind), lands, flight }
      })
  }

  // El companero del heroe como se lo ve (companero.js mate), o null.
  mate() {
    return (this.ctx.mate && this.ctx.mate()) || null
  }

  // El oro y la experiencia sobre el monstruo que cae: lo que el juego dijo que
  // cobro ("cae el mosquito: +12 oro, +18 exp"), no la tabla del monstruo, que
  // el reparto del juego ajusta.
  victory(said, at) {
    const spot = this.spot
    if (!spot) return
    const L = this.L
    let paid = null
    for (let i = said.length - 1; i >= Math.max(0, said.length - 6) && !paid; i--) {
      paid = /^cae el .*: \+(\d+) oro, \+(\d+) exp/.exec(String(said[i]))
    }
    if (!paid) return
    // Sobre el heroe, que es quien cobra, del lado contrario al monstruo (ahi
    // todavia sube el numero del ultimo golpe) y despues de que cae.
    const hero = this.ctx.hero.root.position
    const away = Math.sign(hero.x - spot.x) || -1
    const x = hero.x + away * 0.9
    const [gold, xp] = [Number(paid[1]), Number(paid[2])]
    if (gold > 0) {
      this.number(`+${gold} ${L('gold', 'oro')}`, '#f2c94a', x, 3.1, hero.z, at, 0.5)
    }
    if (xp > 0) {
      this.number(`+${xp} ${L('XP', 'exp')}`, '#8fc8ff', x, 2.55, hero.z, at, 0.8)
    }
  }

  update(time, dt) {
    const hero = this.ctx.hero.root
    for (let i = 0; i < this.queue.length; ) {
      if (this.queue[i].at > time) i++
      else this.play(this.queue.splice(i, 1)[0], time)
    }
    if (this.engaged !== null) this.spot = this.crowd.spot(this.engaged) || this.spot
    // El heroe mira al monstruo mientras pelea.
    if (this.engaged !== null && this.spot) {
      const want = Math.atan2(this.spot.x - hero.position.x, this.spot.z - hero.position.z)
      const delta = Math.atan2(Math.sin(want - hero.rotation.y), Math.cos(want - hero.rotation.y))
      hero.rotation.y += delta * Math.min(1, dt * 10)
    }
    this.dolly(dt)
    // Con los clips de pelea el cuerpo se mueve solo: la figura apenas acompana.
    const fighter = this.fighter()
    if (fighter) fighter.block(this.guarding || time < this.coverUntil)
    // El heroe se lanza al golpe y retrocede si le pegan: la figura, no la celda.
    const lunge = time - this.heroLunge
    const recoil = time - this.heroRecoil
    let forward = 0
    let lean = 0
    if (lunge >= 0 && lunge < 0.3) {
      const k = Math.sin((lunge / 0.3) * Math.PI)
      forward += k * (fighter ? 0.25 : 0.55)
      lean += k * 0.3
    }
    if (recoil >= 0 && recoil < 0.3) {
      const k = (1 - recoil / 0.3) ** 2
      forward -= k * 0.28
      lean -= k * 0.18
    }
    // Fuera de alcance: medio paso hacia el monstruo, sin golpe.
    const step = time - this.heroStep
    if (step >= 0 && step < 0.3) forward += Math.sin((step / 0.3) * Math.PI) * 0.22
    // Recargando: se planta, un poco hacia atras y erguido, y vuelve.
    const brace = time - this.heroBrace
    if (brace >= 0 && brace < 0.34) {
      const k = Math.sin((brace / 0.34) * Math.PI)
      forward -= k * 0.1
      lean -= k * 0.12
    }
    for (const child of hero.children) {
      child.position.z = forward
      child.rotation.x = fighter ? 0 : lean
    }
    // El tajo gira y se apaga; el proyectil vuela; la onda se abre.
    const slash = time - this.slashAt
    this.slash.visible = slash >= 0 && slash < 0.28
    if (this.slash.visible) {
      // El arco abre hacia +x; girado yaw - 90 grados queda de cara al monstruo
      // y barre de un lado al otro (el siguiente tajo, al reves).
      const k = slash / 0.28
      this.slash.material.opacity = (1 - k * k) * 0.95
      this.slash.rotation.set(this.slashTilt, 0, 0)
      this.slash.rotateY((k - 0.5) * 1.4 * this.slashSide)
      this.slash.quaternion.premultiply(
        TURN.setFromAxisAngle(this.slash.up, this.slashYaw - Math.PI / 2)
      )
      this.slash.position.set(hero.position.x, 1.1, hero.position.z)
    }
    const bolt = time - this.boltAt
    this.bolt.visible = bolt >= 0 && bolt < 0.16
    if (this.bolt.visible) {
      this.bolt.position.lerpVectors(this.boltFrom, this.boltTo, bolt / 0.16)
      this.bolt.lookAt(this.boltTo)
    }
    const burst = time - this.burstAt
    this.burst.visible = burst >= 0 && burst < 0.3
    if (this.burst.visible) {
      const k = burst / 0.3
      this.burst.scale.setScalar(1 + k * 3.2)
      this.burst.material.opacity = (1 - k) * 0.9
    }
    const spark = time - this.sparkAt
    this.spark.visible = spark >= 0 && spark < 0.22
    if (this.spark.visible) {
      const k = spark / 0.22
      this.spark.scale.setScalar(0.7 + Math.sin(k * Math.PI * 0.5) * 1.3)
      this.spark.material.opacity = 1 - k * k
      this.spark.material.rotation = k * 0.8
    }
    const fighting = this.engaged !== null && !!this.spot
    this.foeRing.visible = fighting
    this.heroRing.visible = fighting
    if (fighting) {
      const pulse = 1 + Math.sin(time * 6) * 0.06
      this.foeRing.position.set(this.spot.x, 0.035, this.spot.z)
      this.foeRing.scale.setScalar(pulse * (this.spot.style === 'stomp' ? 1.35 : 1))
      this.heroRing.position.set(hero.position.x, 0.035, hero.position.z)
      this.heroRing.material.color.setHex(this.guarding ? 0x9fd4ff : 0xe0c060)
      this.chargeRings(time, dt, hero.position)
    } else {
      this.heroPie.visible = false
      this.foePie.visible = false
      this.heroBar.hide()
      this.foeBar.hide()
    }
    this.aggroRings(time)
    // Los carteles entran en la pantalla (labelScreen) y no pasan por detras del
    // globo del monstruo: cada uno recuerda el que habia, asi no salta cuando
    // el globo se apaga.
    const screen = this.numbers.length ? labelScreen() : null
    const talk = screen && this.feel && this.feel.voiceBox ? this.feel.voiceBox() : null
    const camera = this.ctx.camera
    if (screen && camera) camera.updateMatrixWorld()
    const placed = []
    for (const entry of [...this.numbers]) {
      const k = (time - entry.start) / 1.1
      if (k < 0) continue
      if (k >= 1) {
        this.drop(entry)
        continue
      }
      const sprite = entry.sprite
      sprite.visible = true
      if (talk) entry.under = talk
      sprite.position.set(entry.x, entry.y + k * 0.9, entry.z)
      sprite.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.55 : 1.15 - Math.min(0.15, (k - 0.12) * 0.5)
      sprite.scale.set(entry.w * pop, entry.h * pop, 1)
      if (screen && camera) this.fitNumber(entry, pop, screen, camera, placed)
    }
  }

  // Achica el cartel y lo corre adentro de la zona segura (fitLabel), a la
  // misma distancia de la camara, y debajo de los que ya estan en `placed`. El
  // grupo de la pelea esta en el origen.
  fitNumber(entry, pop, screen, camera, placed) {
    const sprite = entry.sprite
    const depth = -FIT_AT.copy(sprite.position).applyMatrix4(camera.matrixWorldInverse).z
    if (!(depth > camera.near)) return
    const ndc = FIT_AT.copy(sprite.position).project(camera)
    const size = entry.size || 1
    const fit = fitLabel({
      w: entry.w / size,
      h: entry.h / size,
      size: size * pop,
      depth,
      fov: camera.fov,
      width: screen.width,
      height: screen.height,
      x: ((ndc.x + 1) / 2) * screen.width,
      y: ((1 - ndc.y) / 2) * screen.height,
      safe: screen.safe,
      under: entry.under
    })
    entry.shift = stackLabel(fit, placed, entry.shift)
    placed.push({ ...fit, y: fit.y + entry.shift })
    sprite.scale.multiplyScalar(fit.scale)
    ndc.x = (fit.x / screen.width) * 2 - 1
    ndc.y = 1 - ((fit.y + entry.shift) / screen.height) * 2
    sprite.position.copy(ndc.unproject(camera))
  }

  // La recarga de los dos (L3: se llena durante el turno, en los segundos del
  // juego): en la barra de carga debajo de cada uno y en el arco sobre su aro.
  // Llena, la del heroe late (el proximo ataque pega).
  chargeRings(time, dt, hero) {
    const heroK = chargeAt(this.heroCharge, time)
    const foeK = chargeAt(this.foeCharge, time)
    this.heroPie.geometry = this.pie(0.69, 0.8, heroK)
    this.heroPie.position.set(hero.x, 0.04, hero.z)
    this.heroPie.material.opacity = heroK >= 0.999 ? 0.75 + Math.sin(time * 9) * 0.2 : 0.95
    this.heroPie.visible = true
    this.foePie.geometry = this.pie(0.89, 1.0, foeK)
    this.foePie.position.set(this.spot.x, 0.04, this.spot.z)
    this.foePie.scale.copy(this.foeRing.scale)
    this.foePie.visible = true
    this.heroBar.show(hero.x, 0.02, hero.z, heroK, time)
    this.foeBar.show(this.spot.x, 0.02, this.spot.z, foeK, time)
  }

  // El aviso antes del contacto: un aro rojo tenue bajo los monstruos a 3
  // celdas o menos, mas fuerte cuanto mas cerca.
  aggroRings(time) {
    const near = this.engaged === null && this.near ? this.near : []
    for (let i = 0; i < this.aggro.length; i++) {
      const ring = this.aggro[i]
      const foe = near[i]
      const spot = foe ? this.crowd.spot(foe.id) : null
      ring.visible = !!spot
      if (!spot) continue
      const strong = foe.d <= 1 ? 0.55 : foe.d === 2 ? 0.34 : 0.18
      ring.material.opacity = strong * (0.85 + Math.sin(time * 4 + i) * 0.15)
      ring.position.set(spot.x, 0.03, spot.z)
      ring.scale.setScalar(spot.style === 'stomp' ? 1.35 : 1)
    }
  }

  // La camara se acerca durante la pelea y vuelve despues, sin perder el angulo
  // ni la distancia que eligio quien juega: solo cambia el largo de su brazo.
  // Es para la vista 2.5D, que mira de lejos. En tercera persona cortaba los
  // numeros por arriba: ahi encuadra la pagina (ctx.framed, el plano de
  // camara.js). ctx.camera es la que se dibujo; la que se mueve es ctx.eye.
  dolly(dt) {
    const zoom = this.zoom
    const want = this.engaged !== null && !(this.ctx.framed && this.ctx.framed())
    if (!want && zoom.k <= 0) return
    const camera = this.ctx.eye || this.ctx.camera
    const hero = this.ctx.hero.root.position
    const target = V3.set(hero.x, 1, hero.z)
    const arm = camera.position.clone().sub(target)
    if (zoom.k <= 0) zoom.base = arm.length()
    zoom.k = Math.max(0, Math.min(1, zoom.k + (want ? dt * 2.2 : -dt * 1.6)))
    const ease = zoom.k * zoom.k * (3 - 2 * zoom.k)
    arm.setLength(zoom.base * (1 - 0.42 * ease))
    camera.position.copy(target).add(arm)
  }

  // La pelea del heroe con los clips de Blender (golpes.js), o null si no estan.
  fighter() {
    return (this.ctx.fighter && this.ctx.fighter()) || null
  }

  // Lo que pasa en un momento de la cola.
  play(item, time) {
    const hero = this.ctx.hero.root.position
    const spot = item.id === undefined ? null : this.crowd.spot(item.id) || this.spot
    if (item.kind === 'advance') {
      // Un turno sin golpe con el monstruo lejos: medio paso.
      this.heroStep = time
    } else if (item.kind === 'recharge') {
      // Un turno sin golpe con el arma recargando: se planta.
      this.heroBrace = time
    } else if (item.kind === 'swing') {
      const style = styleOf(item.weapon)
      const shot = !!STYLES[style].flight
      // El que tira de lejos no se lanza; sin los clips, si: es lo unico que se ve.
      if (!shot || !this.fighter()) this.heroLunge = time
      this.weapon = item.weapon || null
      this.cue('whiff', 0, { weapon: this.weapon })
      if (shot && spot) {
        this.boltFrom.set(hero.x, 1.35, hero.z)
        this.boltTo.set(spot.x, Math.max(0.8, spot.top * 0.6), spot.z)
        // Con los clips sale justo cuando el arma suelta, y llega con el golpe.
        this.boltAt = item.flight ? time : time + 0.02
        this.bolt.material.color.setHex(0xe8d8a0)
      } else if (spot) {
        // El arco sigue al golpe del clip; sin los clips va acostado, uno para cada
        // lado. Una estocada o un puno no dejan arco.
        const arc = item.arc === undefined ? { side: -this.slashSide, tilt: 0 } : item.arc
        this.slashAt = arc ? time : -10
        this.slashYaw = Math.atan2(spot.x - hero.x, spot.z - hero.z)
        this.slashSide = arc ? arc.side : this.slashSide
        this.slashTilt = arc ? arc.tilt : 0
        this.slash.material.color.setHex(ARC_TONE[style] || 0xfff2c8)
        this.slash.scale.setScalar(ARC_SIZE[style] || 1)
      }
    } else if (item.kind === 'ally-swing') {
      const { mate, lands, flight } = item
      mate.strike(lands - flight - time)
      // La flecha sale cuando la suelta; el arma de cerca corta el aire antes de dar.
      const out = Math.max(time, lands - (flight || WHIFF_LEAD))
      this.queue.push({ at: out, kind: 'ally-whiff', id: item.id, mate, flight })
    } else if (item.kind === 'ally-whiff') {
      const { mate, flight } = item
      const from = mate.where()
      if (flight && from) this.crowd.shootAt(from, item.id, mate.craft, time, flight)
      this.cue('whiff', 0, { weapon: mate.style, gain: MATE_LOUD })
    } else if (item.kind === 'foe-hit' && spot && item.mate !== undefined) {
      this.mateHit(item, spot, time)
    } else if (item.kind === 'foe-hit' && spot) {
      this.crowd.hit(item.id, time)
      this.burstAt = time
      this.burst.position.set(spot.x, Math.max(0.3, spot.top * 0.55), spot.z)
      this.burst.material.color.setHex(0xfff0c8)
      this.sparkle(spot.x, Math.max(0.6, spot.top * 0.6), spot.z, 0xfff0b0, time)
      const size = numberScale(item.share)
      const [x, z] = this.apart(spot, hero)
      this.number(`-${item.amount}`, '#fff4e0', x, spot.top + 0.1, z, time, 0, size)
      this.foeLife(item)
      this.impact(item.share, 0.8)
      this.cue('hit', item.share, { weapon: this.weapon, on: spot.kind })
      if (item.hp === 0) this.cue('kill')
      // Lo de la poca vida se marca dicho solo si hablo: si le tocaba esperar,
      // lo intenta en el proximo golpe.
      const talker = this.talker
      const fighter = this.fighter()
      if (item.hp === 0 && fighter) fighter.cheer(0.5)
      const mate = item.hp === 0 && this.mate()
      if (mate) mate.cheer()
      if (item.hp === 0) this.say('monster_death')
      else if (talker && !talker.foeLow && item.hp / talker.foeMax < LOW_HP) {
        talker.foeLow = !!this.say('monster_low')
      } else this.say('monster_hurt')
    } else if (item.kind === 'foe-turn') {
      const at = item.mate && item.mate.where()
      if (at) this.crowd.glance(item.id, at, item.until)
    } else if (item.kind === 'ally-hit') {
      this.shownAlly = item.hp
      const { mate } = item
      const at = mate && mate.where()
      if (!at) return
      if (item.hp > 0) mate.hurt()
      else mate.fall()
      this.burstAt = time
      this.burst.position.set(at.x, 1.0, at.z)
      this.burst.material.color.setHex(0xff8040)
      this.sparkle(at.x, 1.3, at.z, 0xff9050, time)
      const [x, z] = spot ? this.apart(at, spot) : [at.x, at.z]
      this.number(`-${item.amount}`, '#ffb27a', x, 2.1, z, time, 0, numberScale(item.share))
      if (item.hp === 0) {
        this.number(this.L('out!', 'cayo!'), '#ffb27a', at.x, 2.6, at.z, time, 0.35)
      }
      this.cue('hit', item.share, { weapon: null, on: 'hero', gain: MATE_LOUD })
    } else if (item.kind === 'foe-swing') {
      this.crowd.strike(item.id, time)
      this.cue('growl')
      const shot = spot ? FOE_SHOT[spot.kind] : undefined
      const to = (item.mate && item.mate.where()) || hero
      if (shot !== undefined) {
        this.boltFrom.set(spot.x, Math.max(0.9, spot.top * 0.6), spot.z)
        this.boltTo.set(to.x, 1.2, to.z)
        this.boltAt = time + 0.04
        this.bolt.material.color.setHex(shot)
      }
    } else if (item.kind === 'hero-hit') {
      this.shownHp = item.hp
      // Lo que paro la guardia (L4) se ve en el color del numero, celeste.
      this.guarding = false
      if (item.blocked > 0) this.coverUntil = time + COVER
      this.heroRecoil = time
      const fighter = this.fighter()
      if (fighter && !(item.blocked > 0)) fighter.hurt()
      this.burstAt = time
      this.burst.position.set(hero.x, 1.0, hero.z)
      this.burst.material.color.setHex(0xff5040)
      this.sparkle(hero.x, 1.3, hero.z, 0xff7050, time)
      const [x, z] = spot ? this.apart(hero, spot) : [hero.x, hero.z]
      this.number(
        `-${item.amount}`,
        item.blocked > 0 ? '#9fd4ff' : '#ff6a50',
        x,
        2.1,
        z,
        time,
        0,
        numberScale(item.share)
      )
      this.impact(item.share, 1)
      // Lo que paro la guardia suena a escudo; el resto, al golpe que entra.
      if (item.blocked > 0) this.cue('block')
      if (item.amount > 0 || !(item.blocked > 0)) this.cue('hurt', item.share)
      const talker = this.talker
      if (talker && !talker.heroLow && item.hp > 0 && item.hp / talker.heroMax < LOW_HP) {
        talker.heroLow = !!this.say('player_low')
      } else this.say('monster_hits')
      const flash = this.bits.flash
      flash.hidden = false
      flash.classList.add('on')
      globalThis.requestAnimationFrame(() => flash.classList.remove('on'))
    } else if (item.kind === 'potion') {
      if (Number.isFinite(item.hp)) this.shownHp = item.hp
      // El segundo aliento (L8) cura igual pero no es una pocion: ni su cartel
      // ni la burla del monstruo por las botellitas.
      const label = item.wind
        ? this.L('+second wind', '+segundo aliento')
        : this.L('+potion', '+pocion')
      this.number(label, '#7fe08a', hero.x, 2.6, hero.z, time)
      if (!item.wind) this.say('player_potion')
    } else if (item.kind === 'guard') {
      // Se cubre (L4): se planta y su aro se pone celeste hasta el golpe.
      this.heroBrace = time
      this.guarding = true
      this.say('player_guard')
    } else if (item.kind === 'retreat') {
      // Se retira (L5): un respingo hacia atras; el registro dice como salio.
      this.heroRecoil = time
      this.say('player_retreat')
    }
  }

  // La barra de arriba baja con el golpe que se ve. El ultimo golpe de una pelea puede
  // caer con la siguiente ya empezada: ese no es de este monstruo.
  foeLife(item) {
    if (item.id === this.engaged) this.barHp = Math.min(this.barHp, item.hp)
  }

  // El golpe del companero: se ve y se oye como el del heroe, mas bajo y sin la pausa
  // ni el temblor, que son del que juega.
  mateHit(item, spot, time) {
    this.crowd.hit(item.id, time)
    this.burstAt = time
    this.burst.position.set(spot.x, Math.max(0.3, spot.top * 0.55), spot.z)
    this.burst.material.color.setHex(0xd8f4c0)
    this.sparkle(spot.x, Math.max(0.6, spot.top * 0.6), spot.z, 0xc8f0a8, time)
    const at = item.mate && item.mate.where()
    const [x, z] = at ? this.apart(spot, at) : [spot.x, spot.z]
    const size = numberScale(item.share)
    this.number(`-${item.amount}`, '#c4f0a0', x, spot.top + 0.45, z, time, 0, size)
    this.foeLife(item)
    const weapon = item.mate ? item.mate.style : null
    this.cue('hit', item.share, { weapon, on: spot.kind, gain: MATE_LOUD })
    if (item.hp > 0) return
    this.cue('kill')
    this.say('monster_death')
    const fighter = this.fighter()
    if (fighter) fighter.cheer(0.5)
    if (item.mate) item.mate.cheer()
  }

  // El monstruo de la pelea dice algo (voces-player.js, si la pagina lo dio):
  // con su tipo y el punto sobre su cabeza, que sigue al modelo. Devuelve la
  // frase, o null si se callo.
  say(event) {
    const talker = this.talker
    if (!talker || !this.feel || !this.feel.voice) return null
    const where = () => {
      const spot = this.crowd.spot(talker.id)
      return spot ? { x: spot.x, y: spot.top + 0.35, z: spot.z } : null
    }
    return this.feel.voice(event, { monster: talker.kind, where, dock: true }) || null
  }

  // Donde sale el numero de uno: corrido para el lado de afuera de la pelea,
  // asi el del heroe y el del monstruo no se pisan.
  apart(own, other) {
    const [dx, dz] = [own.x - other.x, own.z - other.z]
    const far = Math.hypot(dx, dz)
    return far > 0.01 ? [own.x + (dx / far) * 0.45, own.z + (dz / far) * 0.45] : [own.x, own.z]
  }

  // La pausa del golpe y el temblor, segun la parte de la vida que se llevo
  // (el golpe al heroe tiembla un poco mas que el del heroe).
  // El sonido y la vibracion de la pagina, si los dio (tripo-sonido.mjs).
  cue(kind, share = 0, about = {}) {
    if (this.feel && this.feel.cue) this.feel.cue(kind, share, about)
  }

  impact(share, weight) {
    if (!this.feel) return
    this.feel.stop(hitStopMs(share))
    this.feel.shake(shakeOf(share) * weight)
  }

  dispose() {
    this.ctx.scene.remove(this.group)
    for (const entry of [...this.numbers]) this.drop(entry)
    for (const { texture } of this.textures.values()) texture.dispose()
    for (const mesh of [this.slash, this.bolt, this.burst, this.foeRing, this.heroRing]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    for (const mesh of this.aggro) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    this.heroPie.material.dispose()
    this.foePie.material.dispose()
    this.heroBar.dispose()
    this.foeBar.dispose()
    for (const geometry of this.pies.values()) geometry.dispose()
    this.pies.clear()
    this.spark.material.map.dispose()
    this.spark.material.dispose()
    for (const child of this.ctx.hero.root.children) {
      child.position.z = 0
      child.rotation.x = 0
    }
    this.bits.foebar.hidden = true
    this.bits.hint.hidden = true
    this.bits.hint.textContent = ''
  }
}

// ---------------------------------------------------------------------------
// La barra de carga (docs/combate.md): un marco oscuro y un relleno que crece de
// izquierda a derecha, siempre de frente a la camara y encima de todo, debajo de
// los pies de un luchador. Llena, brilla: el proximo golpe sale. La usan la
// pelea del campo (Effects), el duelo y el Coloso (la pagina). Las medidas y el
// punto de apoyo salen de tripo-combate.mjs barLayout.

// Las medidas van en pantalla, no en metros (sizeAttenuation apagado): la barra
// se lee igual cerca o lejos de la camara. Con la camara de la pagina (38
// grados), 0,09 es un octavo del alto de la pantalla.
export class ChargeBar {
  constructor(parent, { color = 0xf0c860, ready = 0xfff4c0, width = 0.09, height = 0.011 } = {}) {
    this.parent = parent
    this.size = { width, height, pad: height * 0.34, drop: 1.6 }
    this.color = new THREE.Color(color)
    this.ready = new THREE.Color(ready)
    const material = (hex, opacity) =>
      new THREE.SpriteMaterial({
        color: hex,
        transparent: true,
        opacity,
        depthTest: false,
        depthWrite: false,
        sizeAttenuation: false
      })
    this.frame = new THREE.Sprite(material(0x120c04, 0.8))
    this.fill = new THREE.Sprite(material(color, 1))
    this.frame.renderOrder = 14
    this.fill.renderOrder = 15
    for (const sprite of [this.frame, this.fill]) {
      sprite.visible = false
      parent.add(sprite)
    }
  }

  // La barra en (x, y, z), cargada k (0 a 1). time hace latir la llena; tint,
  // si viene, es el color del relleno (el blanco de la carga de un golpe, L7).
  show(x, y, z, k, time = 0, tint = null) {
    const layout = barLayout(k, this.size)
    for (const [sprite, part] of [
      [this.frame, layout.frame],
      [this.fill, layout.fill]
    ]) {
      sprite.position.set(x, y, z)
      sprite.scale.set(part.w, part.h, 1)
      sprite.center.set(part.cx, part.cy)
      sprite.visible = true
    }
    const full = k >= 0.999
    if (tint !== null) this.fill.material.color.setHex(tint)
    else this.fill.material.color.copy(full ? this.ready : this.color)
    this.fill.material.opacity = full ? 0.8 + Math.sin(time * 9) * 0.2 : 1
  }

  hide() {
    this.frame.visible = false
    this.fill.visible = false
  }

  dispose() {
    this.parent.remove(this.frame, this.fill)
    this.frame.material.dispose()
    this.fill.material.dispose()
  }
}

// ---------------------------------------------------------------------------
// Los modelos libres (CC0) de assets/cc0: <pack>/<modelo>.glb, el mismo nombre
// que deja pasar el visor (tripo-viewer.js CC0_FILE) y que copia build-web.js.
// La paleta de los packs de Kenney la pide cada GLB por ruta relativa.

const CC0_PATH = /^[a-z0-9-]+\/[\w-]+(?:\.gltf)?\.glb$/

/**
 * Trae modelos de assets/cc0 una vez por ruta. Devuelve cc0(path), una promesa
 * de una copia lista para la escena (comparte geometria y materiales con las
 * demas copias: van con userData.shared para que built.dispose no los libere), y
 * cc0.parts(path), las mallas con su transformacion aplicada ([{ geometry,
 * material }]) para un InstancedMesh; esas tambien son compartidas: no se
 * liberan. cc0.dispose() libera todo lo traido.
 */
export function cc0Library(base = 'assets/cc0/') {
  let loader = null
  const scenes = new Map()
  const parts = new Map()
  function scene(path) {
    if (!CC0_PATH.test(path)) return Promise.reject(new Error('modelo CC0 desconocido: ' + path))
    if (!scenes.has(path)) {
      if (!loader) loader = new GLTFLoader()
      const request = loader.loadAsync(base + path).then((gltf) => gltf.scene)
      request.catch(() => scenes.delete(path))
      scenes.set(path, request)
    }
    return scenes.get(path)
  }
  const cc0 = (path) =>
    scene(path).then((root) => {
      const copy = root.clone(true)
      copy.traverse((node) => {
        if (node.isMesh) node.userData.shared = true
      })
      return copy
    })
  cc0.parts = (path) => {
    if (!parts.has(path)) {
      const request = scene(path).then((root) => {
        root.updateMatrixWorld(true)
        const found = []
        root.traverse((node) => {
          if (!node.isMesh) return
          const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld)
          found.push({ geometry, material: node.material })
        })
        return found
      })
      request.catch(() => parts.delete(path))
      parts.set(path, request)
    }
    return parts.get(path)
  }
  cc0.known = (path) => CC0_PATH.test(path)
  cc0.dispose = () => {
    const free = new Set()
    for (const request of parts.values()) {
      request.then((found) => found.forEach((p) => p.geometry.dispose())).catch(() => {})
    }
    for (const request of scenes.values()) {
      request
        .then((root) =>
          root.traverse((node) => {
            if (!node.isMesh) return
            node.geometry.dispose()
            for (const material of [node.material].flat()) free.add(material)
          })
        )
        .then(() => {
          for (const material of free) {
            if (material.map) material.map.dispose()
            material.dispose()
          }
          free.clear()
        })
        .catch(() => {})
    }
    scenes.clear()
    parts.clear()
  }
  return cc0
}

// ---------------------------------------------------------------------------
// Los lugares de adentro y las piezas que reciben.

const PLACE_FACTORIES = []

/** Registra un lugar de adentro (ver el comentario de arriba del modulo). */
export function addPlace(factory) {
  if (typeof factory === 'function' && !PLACE_FACTORIES.includes(factory)) {
    PLACE_FACTORIES.push(factory)
  }
}

// La cripta (cripta.js): los tres pisos de lib/dungeon.js.
addPlace(cryptPlace)
// Los campamentos barbaros (campamento.js): los tres de lib/barbarian-camp.js.
addPlace(campPlace)

// Los carteles de un lugar que en pantalla quedan encima del heroe y mas cerca
// de la camara que el (el del porton del campamento, el de la escalera de la
// cripta con el heroe al lado) se vuelven casi transparentes; al correrse
// vuelven. Mide los rectangulos en la pantalla con el tamano de cada cartel.
const FIT_AT = new THREE.Vector3()
let fitProbe = null
let fitCache = null

// La pantalla para los carteles de la pelea: el tamano y la zona segura (la
// muesca y la barra de inicio del telefono, env(safe-area-inset-*)), en px CSS.
function labelScreen() {
  const win = globalThis.window
  if (!win || !win.document) return null
  const width = win.innerWidth
  const height = win.innerHeight
  if (fitCache && fitCache.width === width && fitCache.height === height) return fitCache
  const doc = win.document
  if (!fitProbe) {
    fitProbe = doc.createElement('div')
    fitProbe.setAttribute('aria-hidden', 'true')
    fitProbe.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) ' +
      'env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'
    doc.body.append(fitProbe)
  }
  const style = win.getComputedStyle(fitProbe)
  const px = (value) => parseFloat(value) || 0
  fitCache = {
    width,
    height,
    safe: {
      top: px(style.paddingTop),
      right: px(style.paddingRight),
      bottom: px(style.paddingBottom),
      left: px(style.paddingLeft)
    }
  }
  return fitCache
}

const ASIDE_SIGN = new THREE.Vector3()
const ASIDE_HERO = new THREE.Vector3()
function signsAside(signs, camera, hero, dt) {
  if (!camera || !hero || !signs.length) return
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const aspect = camera.aspect || 1
  ASIDE_HERO.set(hero.x, hero.y + 0.9, hero.z)
  const heroFar = Math.max(0.5, camera.position.distanceTo(ASIDE_HERO))
  ASIDE_HERO.project(camera)
  const heroH = 1 / (heroFar * tan)
  const heroW = 0.35 / (heroFar * tan * aspect)
  const k = Math.min(1, dt * 8)
  for (const sprite of signs) {
    sprite.getWorldPosition(ASIDE_SIGN)
    const far = Math.max(0.5, camera.position.distanceTo(ASIDE_SIGN))
    let over = false
    if (far < heroFar + 0.5) {
      ASIDE_SIGN.project(camera)
      const halfW = sprite.scale.x / (2 * far * tan * aspect)
      const halfH = sprite.scale.y / (2 * far * tan)
      over =
        Math.abs(ASIDE_SIGN.x - ASIDE_HERO.x) < halfW + heroW &&
        Math.abs(ASIDE_SIGN.y - ASIDE_HERO.y) < halfH + heroH
    }
    const material = sprite.material
    material.opacity += ((over ? 0.12 : 1) - material.opacity) * k
  }
}

// Lo que un lugar de adentro puede usar de la pradera, sin importarla. wx y wz
// llevan una celda del juego a metros (dependen de CX y CZ, que fija
// createMeadow).
export const PARTS = {
  signsAside,
  THREE,
  mergeGeometries,
  Kit,
  piece,
  place,
  flame,
  flameMaterial,
  glowMaterial,
  textSprite,
  asciiSign,
  hash,
  wx: (x) => wx(x),
  wz: (y) => wz(y),
  CAMP_COLORS,
  camp: CAMP_PIECES,
  WOOD,
  WOOD_DARK,
  IRON,
  BONE,
  FOE_MODELS,
  modelOf,
  Crowd,
  Effects
}

export {
  Kit,
  piece,
  place,
  flame,
  flameMaterial,
  glowMaterial,
  FOE_MODELS,
  modelOf,
  Crowd,
  Effects,
  CAMP_COLORS
}

// ---------------------------------------------------------------------------
// La pradera.

// Los modos de la pradera, para liveField.
const FIELD_MODES = ['field']

export function createMeadow(ctx) {
  CX = ctx.CX || CX
  CZ = ctx.CZ || CZ
  const L = ctx.L || ((en, es) => es)
  const session = () => (ctx.session ? ctx.session() : null)
  const touch = globalThis.matchMedia ? globalThis.matchMedia('(pointer: coarse)').matches : false

  // Los nombres de las puertas y carteles, en el idioma elegido.
  function names() {
    return {
      // Las puertas de los reinos van con su nombre solo: el cartel queda chico y
      // no se mete en la muralla.
      runa: 'RUNA',
      nox: 'NOX',
      crypt: L('the crypt', 'la cripta'),
      portal: L('Colossus portal', 'portal del Coloso'),
      solid: L('a palisade', 'una empalizada'),
      crossroads: ['runa <---+---> nox', '         |', L('   portal|crypt', '   portal|cripta')],
      // Para que lugares.js guarde sus datos por idioma.
      key: L('en', 'es')
    }
  }

  // Lo que reciben los lugares de adentro: el ctx de la pagina y cc0, el de la
  // pagina si lo trae o uno propio (se arma la primera vez que se usa).
  let library = null
  const own = (path) => (library || (library = cc0Library()))(path)
  own.parts = (path) => (library || (library = cc0Library())).parts(path)
  own.known = (path) => CC0_PATH.test(path)
  const placeCtx = Object.create(ctx)
  placeCtx.cc0 = ctx.cc0 || own

  // Los lugares de adentro registrados, armados una vez con PARTS.
  // Ya armados, por modo: worldAt pregunta en cada cuadro.
  const made = new Map()
  const byMode = new Map()
  function placeFor(mode) {
    if (!mode || mode === 'field') return null
    if (byMode.has(mode)) return byMode.get(mode)
    let found = null
    for (const factory of [...PLACE_FACTORIES, ...(ctx.places || [])]) {
      if (!made.has(factory)) {
        const place = factory(PARTS) || null
        // Los modos de su Field en una lista hecha una vez (liveField la pide en
        // cada cuadro).
        if (place) place.modes = [place.mode]
        made.set(factory, place)
      }
      const place = made.get(factory)
      if (place && place.mode === mode) {
        found = place
        break
      }
    }
    byMode.set(mode, found)
    return found
  }

  // Lo que el juego empaquetado ofrece de la pradera (juego.js meadow), o null
  // si todavia no llego.
  const kit = () => {
    const game = ctx.bundle ? ctx.bundle() : null
    return game && game.meadow ? game.meadow : null
  }

  // Los datos se arman una vez por campo (semilla, empalizadas que quedan) e
  // idioma: el mapa se vuelve a armar al cambiar de idioma.
  const cache = new Map()
  const stats = { dataMs: 0, landmarksMs: 0, foes: 0 }
  function dataFor(meadow, field) {
    const key = [field.seed, field.settlements.map((s) => s.id).join(','), L('en', 'es')].join('|')
    if (!cache.has(key)) {
      const start = performance.now()
      cache.set(key, meadowMap(meadow, field, names()))
      stats.dataMs = Math.round((performance.now() - start) * 10) / 10
      while (cache.size > 3) cache.delete(cache.keys().next().value)
    }
    return cache.get(key)
  }

  // La pradera del recorrido: un Field del juego con semilla fija, sin partida.
  let tourField = null
  function tourMeadow(meadow) {
    if (!tourField) tourField = new meadow.Field({ seed: TOUR_SEED })
    return tourField
  }

  // El juego empaquetado tarda en llegar: el recorrido puede pedir la pradera
  // antes. Se espera hasta 20 s y despues se rinde (la pagina avisa).
  function whenKit() {
    return new Promise((resolve, reject) => {
      const begin = performance.now()
      const wait = () => {
        const meadow = kit()
        if (meadow) resolve(meadow)
        else if (performance.now() - begin > 20000) reject(new Error('sin el juego'))
        else globalThis.setTimeout(wait, 150)
      }
      wait()
    })
  }

  // El campo de la partida, si esta en uno de esos modos (la pradera, si no se
  // dice otro).
  function liveField(modes = FIELD_MODES) {
    const game = session()
    const field = game && game.runa ? game.runa.field : null
    return field && modes.includes(field.mode) ? field : null
  }

  function provide(id) {
    if (id !== 'field') {
      // Un lugar de adentro: solo el que la partida tiene abierto ahora.
      const where = placeOfId(id)
      const place = where && placeFor(where.mode)
      const field = place && liveField(place.modes)
      if (!field || placeId(field) !== id) return null
      return place.data(field, names(), placeCtx)
    }
    const meadow = kit()
    const field = liveField()
    if (meadow && field) return dataFor(meadow, field)
    if (meadow && !session()) return dataFor(meadow, tourMeadow(meadow))
    return whenKit().then((loaded) => dataFor(loaded, liveField() || tourMeadow(loaded)))
  }

  function worldAt(st) {
    if (!st || !st.location) return null
    let map = null
    const place = st.field === 'field' ? null : placeFor(st.field)
    if (st.field === 'field') map = 'field'
    else if (place) map = placeId(liveField(place.modes))
    if (!map) return null
    const at = { map, x: st.location.x, y: st.location.y }
    st.world = at
    return at
  }

  // Lo que la pagina muestra ahora de la pradera: el mapa, sus lugares, los
  // monstruos y el combate.
  let shown = null
  let places = null
  let crowd = null
  let fx = null
  let bits = null

  // El lugar de adentro que se ve (null en la pradera) y los modos de su Field.
  let shownPlace = null
  const modesOf = (place) => (place ? place.modes : FIELD_MODES)

  function handlesCombat(st) {
    if (!st || !st.combat || !shown) return false
    return shownPlace ? st.field === shownPlace.mode : st.field === 'field'
  }

  // El ritmo del combate (tripo-combate.mjs): la pagina pide ataques con
  // attack() y aca sale una tecla F por turno, cuando termina la animacion del
  // anterior. La pausa del golpe frena el reloj de la pelea (fightTime) y, por
  // timeScale(), las animaciones del heroe en la pagina.
  const pace = new CombatPace()
  const stop = new HitStop()
  let realTime = 0
  let fightTime = 0
  const feel = {
    stop: (ms) => stop.kick(ms, realTime),
    shake: (amount) => (ctx.shake ? ctx.shake(amount) : null),
    cue: (kind, share, about) => (ctx.cue ? ctx.cue(kind, share, about) : null),
    voice: (event, info) => (ctx.voice ? ctx.voice(event, info) : null),
    voiceBox: () => (ctx.voiceBox ? ctx.voiceBox() : null),
    contact: () => pace.contact(fightTime)
  }

  // attack(true, from) aprieta (y repite mientras siga), attack(false, from)
  // suelta esa fuente, attack('tap') pide un turno solo y attack('cancel')
  // suelta todo y olvida el turno guardado.
  function attack(mode, from = 'key') {
    if (mode === 'tap') pace.press()
    else if (mode === 'cancel') pace.release()
    else pace.hold(!!mode, from)
  }

  // La pocion, la guardia o la retirada (L2, L4, L5): en el proximo turno.
  function order(kind) {
    pace.order(kind)
  }

  // Lo cargado de las dos barras de la pelea en 3D, o null.
  function chargeNow() {
    return fx ? fx.charge(fightTime) : null
  }

  // La vida del heroe que muestra la pelea en 3D, o null.
  function heroHp() {
    return fx ? fx.heroHp() : null
  }

  // La del companero, igual.
  function allyHp() {
    return fx ? fx.allyHp() : null
  }

  function timeScale() {
    return stop.scale(realTime)
  }

  // Que muestra el mapa de la pagina: la pradera ({ place: null }), un lugar de
  // adentro ({ place }) o nada de esto (null).
  function whose(world) {
    if (!world || !world.data) return null
    if (world.map === 'field') return world.data.meadow ? { place: null } : null
    const where = placeOfId(world.map)
    const place = where && world.data.id === world.map ? placeFor(where.mode) : null
    return place ? { place } : null
  }

  function setUp(world, place) {
    shown = world
    shownPlace = place
    const start = performance.now()
    if (place) {
      places = place.landmarks ? place.landmarks(world, placeCtx, liveField(place.modes)) : null
    } else {
      places = buildLandmarks(world.data.meadow, ctx, names())
    }
    if (places && places.group) world.built.group.add(places.group)
    stats.landmarksMs = Math.round(performance.now() - start)
    bits = pageBits()
    crowd = new Crowd(ctx, world, L)
    // La ayuda de un lugar de adentro es la suya (o ninguna); la de la pradera,
    // nearHint.
    const hint = place
      ? (st, onTouch) => (place.hint ? place.hint(st, liveField(place.modes), onTouch, L) : '')
      : null
    fx = new Effects(ctx, crowd, bits, L, hint, feel)
  }

  function tearDown() {
    if (crowd) crowd.dispose()
    if (fx) fx.dispose()
    if (places && places.dispose) places.dispose()
    crowd = null
    fx = null
    places = null
    shown = null
    shownPlace = null
  }

  function update(time, dt, st, world) {
    tellFall()
    const owner = whose(world)
    if (!owner) return
    if (!shown || shown.built !== world.built) {
      if (shown) tearDown()
      setUp(world, owner.place)
    }
    const field = liveField(modesOf(shownPlace))
    if (places && places.update) places.update(time, st, field)
    // El reloj de la pelea: el de la pagina, casi parado durante la pausa del
    // golpe. Los monstruos y los golpes van con el; los lugares, con el otro.
    realTime = time
    const fdt = dt * stop.scale(time)
    fightTime += fdt
    if (st) {
      const game = session()
      const said = game && game.runa && Array.isArray(game.runa.log) ? game.runa.log : []
      fx.sync(st, field, said, fightTime, touch)
      crowd.spar(st.folk, fightTime)
      crowd.sync(st.foes || [], fightTime)
      fx.settle()
      if (!st.fight) pace.clear()
      // Un turno por vez: la tecla sale cuando cayo el golpe del anterior (la
      // de la accion pedida, o F). Con una pantalla encima (menu, mochila) no
      // sale ninguno.
      else if (handlesCombat(st) && !st.overlay && game) {
        const kind = pace.ready(fightTime, fx.busyUntil)
        if (kind) game.press(ACTION_KEYS[kind] || 'f')
      }
    } else if (!shownPlace) {
      const meadow = kit()
      if (meadow && tourField) crowd.tour(tourField, meadow, dt, fightTime)
    }
    crowd.update(fightTime, fdt)
    fx.update(fightTime, fdt)
    stats.foes = crowd.count()
  }

  // El monstruo de la pelea en 3D, donde se lo ve y su alto, para que la pagina
  // encuadre a los dos; null sin pelea.
  function rival() {
    if (!fx || fx.engaged === null || !crowd) return null
    const spot = crowd.spot(fx.engaged)
    return spot ? { id: fx.engaged, x: spot.x, z: spot.z, top: spot.top } : null
  }

  // El arma del heroe mientras pelea en el campo; undefined si no pelea (armed).
  function armed() {
    return fx ? fx.armed() : undefined
  }

  // La gente del campo del recorrido, que no tiene partida; null si no hay.
  function folk() {
    const meadow = kit()
    return meadow && meadow.folk && tourField ? meadow.folk(tourField) : null
  }

  // En el recorrido, el que esta en `from` ({ x, y } en celdas, que se va moviendo)
  // le habla a un aventurero: se para y lo mira. Devuelve como esta y que dice.
  function greet(id, from) {
    return tourField && tourField.patrols ? tourField.patrols.talk(id, from) : null
  }

  function leave(mapId) {
    if (!shown || shown.map !== mapId) return
    if (shownPlace && shownPlace.leave) shownPlace.leave(mapId)
    tearDown()
  }

  // La caida que anoto el juego (lib/game.js fell), una vez cada una: en la iglesia,
  // cuando la ciudad ya se ve; en el Capitulo Cero, en el mismo mapa.
  let fallSeen = null
  function tellFall() {
    const game = session()
    const fall = game && game.runa ? game.runa.lastFall : null
    if (fall === fallSeen) return
    fallSeen = fall
    if (fall) showFall((bits || (bits = pageBits())).fell, fall, L)
  }

  // Para medir y probar desde la consola: lo que tarda en armarse, lo que esta
  // pasando, el campo que se ve y apagar partes para ver cuanto cuesta cada una.
  globalThis.runaMeadow = () => ({
    ...stats,
    shown: shown ? shown.map : null,
    fight: fx ? fx.debug() : null,
    figures: crowd ? crowd.figureInfo() : null,
    pace: { held: pace.held, buffered: pace.buffered, last: pace.last, now: fightTime }
  })
  globalThis.runaMeadowField = () => liveField(modesOf(shownPlace)) || tourField
  globalThis.runaMeadowRows = (x0, y0, x1, y1) =>
    shown ? shown.data.rows.slice(y0, y1).map((row) => row.slice(x0, x1)) : null
  globalThis.runaMeadowToggle = (what, on) => {
    if (what === 'places' && places && places.group) places.group.visible = on
    if (what === 'crowd' && crowd) crowd.group.visible = on
    if (what === 'world' && shown) {
      for (const child of shown.built.group.children) {
        if (!places || child !== places.group) child.visible = on
      }
    }
    return true
  }

  return {
    provide,
    worldAt,
    handlesCombat,
    attack,
    order,
    charge: chargeNow,
    rival,
    armed,
    heroHp,
    allyHp,
    timeScale,
    folk,
    greet,
    update,
    leave
  }
}
