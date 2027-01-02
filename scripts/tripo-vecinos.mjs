// La vida de los NPC en la pagina 3D (tripo-heroe.html): como se ve cada uno,
// por donde camina alrededor de su celda y a cuales se anima en cada cuadro.
//
//  - Todos comparten el esqueleto del heroe de Tripo (heroe-anim.glb), con su
//    propia cara, pelo, ropa y medida (lookOf): en NOX elfos de luna y elfos
//    oscuros en violeta y plata; el rey en oro, mas alto y con corona. Llevan un
//    arma o un baculo cuando tiene sentido.
//  - Algunos tienen ademas un modelo propio (modelOf): si el sitio lo tiene va ese,
//    y si no, el de lookOf.
//  - El juego (lib/) deja a cada NPC en su celda: ahi se le habla. El paseo es
//    solo de la pagina y nunca se aleja mas de su radio (roam, como mucho
//    RADIUS): ida y vuelta entre su celda y 2 o 3 puntos caminables cercanos,
//    con pausas en Idle (wanderSpots, stepWander).
//  - Con el heroe a menos de ATTEND de su celda vuelve a ella; a menos de FACE
//    lo mira. Al hablarle se planta en su celda y asiente (greet).
//  - En el telefono se animan como mucho BUDGET.phone.rigs NPC, los mas
//    cercanos y a menos de BUDGET.phone.range metros; el resto queda quieto en
//    Idle (pickActive).
//
// Sin three.js ni el juego: .mjs para que las pruebas lo carguen en Bare.

// Lo mas lejos que se aleja un NPC de su celda, en metros (unas 3 celdas: una
// columna mide 0,5 m y una fila 1 m).
export const RADIUS = 2.5
// A menos de esto (m) del heroe vuelve a su celda; a menos de FACE lo mira.
export const ATTEND = 6
export const FACE = 4
// Con una visita, recien a esta distancia deja al otro y mira al heroe.
export const HOST = 2.5
// El paso de paseo y el de volver a la celda, en m/s.
export const STROLL = 0.55
export const BRISK = 1.25
// Lo que dura el gesto de hablar (s).
export const TALK = 1.6
// Cuantos NPC se animan por cuadro y hasta que distancia del heroe (m).
export const BUDGET = {
  phone: { rigs: 8, range: 25 },
  desktop: { rigs: 24, range: 40 }
}
// El paso de Walk del heroe de 2,1 m que no patina, en m/s (tripo-heroe.html
// GAITS.walk.pace), y lo mas que se acelera el clip.
export const WALK_PACE = 0.6
export const WALK_HEIGHT = 2.1
export const WALK_MOST = 2.2
// Lo mismo para Run (GAITS.run), y desde que velocidad se corre en vez de caminar.
export const RUN_PACE = 3.4
export const RUN_MOST = 1.9
export const RUN_FROM = 1.9

const TURN = Math.PI * 2

// El angulo en [-PI, PI).
export function wrapAngle(a) {
  return ((((a + Math.PI) % TURN) + TURN) % TURN) - Math.PI
}

// Gira `from` hacia `to` por el camino corto, como mucho `step` radianes.
export function turnToward(from, to, step) {
  const delta = wrapAngle(to - from)
  if (Math.abs(delta) <= step) return to
  return from + Math.sign(delta) * step
}

// El giro (rotation.y) que mira de (x, z) hacia (tx, tz): el heroe de Tripo
// mira hacia +z con giro 0.
export function yawTo(x, z, tx, tz) {
  return Math.atan2(tx - x, tz - z)
}

// Un numero del 0 al 1 fijo por texto: el mismo NPC se ve y camina igual cada
// vez que se arma el mapa.
export function hashText(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// Azar con semilla (mulberry32): cada NPC lleva el suyo.
export function seeded(seed) {
  let a = Math.floor(seed * 4294967296) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// --- Como se ve cada uno ---------------------------------------------------------

// Todos comparten el cuerpo del heroe, y ninguno se le parece: cambia la piel, el
// pelo, lo que llevan en la cabeza y encima, y el color de cada prenda. Quien
// tiene retrato en el dialogo (assets/retratos-npc) se viste como en el.
//
//  - `skin`, `tunic`, `sleeve`, `pad` (la hombrera), `legs`, `boots` y `belt`
//    son los colores del cuerpo. `steel` hace de metal las hombreras ('pads') o
//    tambien la tunica ('all').
//  - `hair` { cut, color }, `beard`, `brow` (las cejas; `stern` las frunce),
//    `hat` { kind, ... }, `ears` (las de NOX) y `wear` [{ kind, ... }] se cosen
//    en ropa.js: ahi estan los moldes.
//  - `height` en metros (el heroe mide 2,1); `slim` angosta o ensancha; `weapon`
//    va en la mano del arma y `shield` en el antebrazo, con los GLB de
//    assets/tripo (en el telefono, una version hecha de cajas); `hold` como se
//    lleva el arma ('up' parada, 'rest' al costado, 'bow' el arco); `staff` es un
//    baculo hecho a mano con la gema de ese color; `roam` cuanto se aleja de su
//    celda, en metros.
export const SKINS = {
  fair: 0xf3cfb0,
  rosy: 0xeeb99a,
  tan: 0xd9a274,
  olive: 0xbf8a5c,
  brown: 0x935e3c,
  dark: 0x65402a,
  // NOX: elfos palidos y elfos oscuros.
  moon: 0xdcd0ea,
  dusk: 0x7f7c9c
}
export const HAIRS = {
  black: 0x1f1a1c,
  umber: 0x3b2519,
  brown: 0x5f3b22,
  chestnut: 0x7c4526,
  red: 0xa23a1c,
  blond: 0xd9a94e,
  grey: 0x9a9a9c,
  white: 0xe6e3dc,
  silver: 0xcfd0e2
}
const STEEL = 0xb4bac4
const GOLD = 0xe0b34a
const LEATHER = 0x6e4527
const BARK = 0x3f2b1e
const LINEN = 0xe8dfca

// Los oficios de RUNA, para quien no tiene nada propio.
const CITY = {
  guard: {
    tunic: 0x8c2f2b,
    sleeve: 0x5a5f69,
    pad: STEEL,
    legs: 0x4b4744,
    boots: BARK,
    belt: 0x4a2f1c,
    steel: 'pads',
    stern: true,
    height: 1.98,
    weapon: 'spear',
    hold: 'up',
    roam: 1.5,
    hat: { kind: 'kettle', color: STEEL },
    wear: [{ kind: 'tabard', color: 0x9c332d, trim: GOLD }]
  },
  smith: {
    tunic: 0x6b6250,
    sleeve: 0x8a7f69,
    pad: 0x8a7f69,
    legs: 0x4a4038,
    boots: 0x2e2622,
    belt: BARK,
    height: 1.92,
    weapon: 'warhammer',
    hold: 'rest',
    roam: 2,
    wear: [{ kind: 'apron', color: LEATHER, low: 0.48 }]
  },
  armorer: {
    tunic: 0x59616c,
    sleeve: 0x7a4a3a,
    pad: STEEL,
    legs: 0x4c4240,
    boots: BARK,
    belt: LEATHER,
    steel: 'pads',
    height: 1.86,
    weapon: 'sword',
    shield: true,
    hold: 'rest'
  },
  priest: {
    tunic: 0xf1ead8,
    sleeve: 0xf4eee0,
    pad: 0xf4eee0,
    legs: LINEN,
    boots: 0x9a7a54,
    belt: GOLD,
    height: 1.84,
    staff: 0xffe08a,
    wear: [{ kind: 'skirt', color: 0xf1ead8, trim: GOLD, low: 0.12 }]
  },
  alchemist: {
    tunic: 0x3f6f4c,
    sleeve: 0x57855c,
    pad: 0x2f5a3c,
    legs: 0x3a4438,
    boots: BARK,
    belt: LEATHER,
    height: 1.8,
    wear: [
      { kind: 'skirt', color: 0x3f6f4c, trim: 0x2c4c36, low: 0.2 },
      { kind: 'vials', color: LEATHER, gem: 0x74e06a }
    ]
  },
  tavern: {
    tunic: 0x8a5a34,
    sleeve: LINEN,
    pad: LINEN,
    legs: 0x4e3c30,
    boots: BARK,
    belt: BARK,
    height: 1.82,
    wear: [{ kind: 'apron', color: LINEN, low: 0.52, bib: false }]
  },
  resident: { height: 1.8 },
  villager: { height: 1.8 },
  // El rey da un par de pasos frente al trono y nada mas.
  king: {
    tunic: GOLD,
    sleeve: 0x9c2a2c,
    pad: 0x8a1e22,
    legs: 0x6e1a1e,
    boots: 0x4a2a1c,
    belt: 0xf0cf74,
    height: 2.3,
    staff: 0xe23a3a,
    scepter: true,
    crown: true,
    roam: 1.2,
    hat: { kind: 'crown', color: GOLD, gem: 0xe23a3a },
    wear: [
      { kind: 'skirt', color: GOLD, trim: 0x8a1e22, low: 0.16 },
      { kind: 'cape', color: 0x9c2126, trim: 0xf0e8da, low: 0.08 },
      { kind: 'fur', color: 0xf2ece0 }
    ]
  }
}
// NOX: elfos de luna y elfos oscuros, en violeta y plata, mas altos y mas
// delgados que la gente de RUNA.
const NOX = {
  guard: {
    skin: SKINS.dusk,
    tunic: 0x3d3268,
    sleeve: 0x2c2748,
    pad: 0xc4c8dc,
    legs: 0x2c2748,
    boots: 0x1f1b30,
    belt: 0x8d8fb0,
    steel: 'pads',
    stern: true,
    height: 2.02,
    weapon: 'spear',
    hold: 'up',
    roam: 1.5,
    hair: { cut: 'long', color: HAIRS.silver },
    hat: { kind: 'helm', color: 0xb9bdd6, trim: 0x8a4fd8 },
    wear: [
      { kind: 'plates', color: 0x5a4694, trim: 0xc4c8dc },
      { kind: 'cape', color: 0x4a3484, trim: 0x2a2146, low: 0.4 }
    ]
  },
  smith: {
    skin: SKINS.dusk,
    hair: { cut: 'long', color: HAIRS.silver },
    stern: true,
    tunic: 0x4b3a78,
    sleeve: 0x35304c,
    pad: 0x6a4fa8,
    legs: 0x2e2a40,
    boots: 0x211d30,
    belt: 0x8d8fb0,
    steel: 'all',
    height: 1.96,
    weapon: 'warhammer',
    hold: 'rest',
    roam: 2,
    wear: [{ kind: 'plates', color: 0x6a4fa8, trim: 0xb9bdd6 }]
  },
  armorer: {
    skin: SKINS.dusk,
    hair: { cut: 'bob', color: HAIRS.silver },
    tunic: 0x7a4bb8,
    sleeve: 0x3a3356,
    pad: 0x8a5ac8,
    legs: 0x352f50,
    boots: 0x221e34,
    belt: 0xb9bdd6,
    steel: 'all',
    height: 1.94,
    weapon: 'sword',
    shield: true,
    hold: 'rest',
    wear: [
      { kind: 'cuirass', color: 0x7a4bb8, trim: 0xc8cbe0 },
      { kind: 'plates', color: 0x7a4bb8, trim: 0xc8cbe0 },
      { kind: 'collar', color: 0x3f3568 }
    ]
  },
  tavern: {
    skin: SKINS.moon,
    hair: { cut: 'long', color: HAIRS.silver },
    tunic: 0x5c3a92,
    sleeve: 0x8a86ac,
    pad: 0x4d2f80,
    legs: 0x3a3158,
    boots: 0x261f3a,
    belt: 0xc4c8dc,
    height: 1.92,
    hat: { kind: 'hood', color: 0x5a3594, trim: 0xb8bad4 },
    wear: [
      { kind: 'skirt', color: 0x5c3a92, trim: 0xb8bad4, low: 0.22 },
      { kind: 'satchel', color: 0x2f2744, strap: 0x8d8fb0 }
    ]
  },
  alchemist: {
    skin: SKINS.moon,
    hair: { cut: 'braids', color: HAIRS.silver },
    tunic: 0x54408c,
    sleeve: 0x6d5aa6,
    pad: 0x43327a,
    legs: 0x352c56,
    boots: 0x241e38,
    belt: 0x8d8fb0,
    height: 1.9,
    staff: 0x9a7aff,
    hat: { kind: 'hood', color: 0x4a3480, trim: 0x7a66b8 },
    wear: [
      { kind: 'skirt', color: 0x54408c, trim: 0x7a66b8, low: 0.14 },
      { kind: 'vials', color: 0x2f2744, gem: 0x78e0ff }
    ]
  },
  priest: {
    skin: SKINS.moon,
    hair: { cut: 'long', color: HAIRS.white },
    tunic: 0xb9acea,
    sleeve: 0xd6cdf4,
    pad: 0x8f7ed0,
    legs: 0xa89cd8,
    boots: 0x6a5ca0,
    belt: 0xe4e2f4,
    height: 1.98,
    staff: 0xc8a8ff,
    hat: { kind: 'circlet', color: 0xc8cbe0, gem: 0x9ad8ff },
    wear: [
      { kind: 'skirt', color: 0xb9acea, trim: 0xe9e6fa, low: 0.08 },
      { kind: 'cape', color: 0x7a68c4, trim: 0xd6cdf4, low: 0.2 }
    ]
  }
}
// La pradera: Eira, la guardabosques, de verde con capucha y el arco largo.
const FIELD = {
  resident: {
    skin: SKINS.tan,
    hair: { cut: 'braids', color: HAIRS.chestnut },
    tunic: 0x4f7a3c,
    sleeve: 0x8a7a54,
    pad: 0x3a5a2c,
    legs: 0x5a4a34,
    boots: BARK,
    belt: LEATHER,
    height: 1.86,
    weapon: 'longbow',
    hold: 'bow',
    roam: 2,
    hat: { kind: 'hood', color: 0x3f6a34, trim: 0x2f4a26 },
    wear: [
      { kind: 'cape', color: 0x3f6a34, trim: 0x2f4a26, low: 0.6 },
      { kind: 'quiver', color: LEATHER, feather: 0xe8e2d0 }
    ]
  }
}

// Los que tienen nombre: su cara y su ropa.
const BY_ID = {
  roan: { skin: SKINS.tan, hair: { cut: 'crop', color: HAIRS.umber } },
  // Caballero: sin yelmo, de placas, con la capa azul de la corona.
  cedric: {
    skin: SKINS.fair,
    hair: { cut: 'short', color: HAIRS.brown },
    tunic: 0x9aa2b0,
    sleeve: 0x6c7484,
    legs: 0x59616e,
    boots: 0x4a505a,
    belt: LEATHER,
    steel: 'all',
    weapon: 'sword',
    shield: true,
    hold: 'rest',
    hat: null,
    wear: [
      { kind: 'cuirass', color: STEEL, trim: 0x3f63a8 },
      { kind: 'plates', color: STEEL, trim: 0x8a919e },
      { kind: 'cape', color: 0x3a62b4, trim: 0x2a4a8c, low: 0.3 }
    ]
  },
  alma: {
    skin: SKINS.rosy,
    hair: { cut: 'bun', color: HAIRS.grey },
    hat: { kind: 'hood', color: 0xf4efe2, trim: 0xe2cf9c }
  },
  brom: {
    skin: SKINS.tan,
    hair: { cut: 'crop', color: HAIRS.black },
    beard: 'full',
    stern: true,
    slim: 1.12
  },
  sira: {
    skin: SKINS.brown,
    hair: { cut: 'tail', color: HAIRS.black },
    hat: { kind: 'scarf', color: 0xb8482e, trim: 0x8a3220 },
    tunic: 0xa8894e,
    sleeve: 0xc4a868,
    pad: 0xc4a868,
    height: 1.76,
    slim: 0.94
  },
  bruno: {
    skin: SKINS.rosy,
    hair: { cut: 'slick', color: HAIRS.umber },
    beard: 'moustache',
    slim: 1.14,
    wear: [
      { kind: 'belly', color: 0x8a5a34 },
      { kind: 'apron', color: LINEN, low: 0.52, bib: false }
    ]
  },
  mara: {
    skin: SKINS.rosy,
    hair: { cut: 'bun', color: HAIRS.red },
    tunic: 0xd8a24a,
    legs: 0xb07a34,
    height: 1.74,
    slim: 0.98,
    hat: { kind: 'baker', color: 0xf6f1e6 },
    wear: [
      { kind: 'skirt', color: 0xc98d3c, trim: 0xe8c47a, low: 0.24 },
      { kind: 'apron', color: 0xf4eee0, low: 0.4, over: true }
    ]
  },
  iris: {
    skin: SKINS.fair,
    hair: { cut: 'long', color: HAIRS.black },
    hat: { kind: 'hood', color: 0x2f5f42, trim: 0x244a34 },
    slim: 0.94
  },
  vera: {
    skin: SKINS.rosy,
    hair: { cut: 'braids', color: HAIRS.red },
    stern: true,
    wear: [
      { kind: 'fur', color: 0x5a4636 },
      { kind: 'skirt', color: 0x59616c, trim: LEATHER, low: 0.5, flare: 0.8 }
    ]
  },
  lina: {
    skin: SKINS.fair,
    hair: { cut: 'long', color: HAIRS.chestnut },
    tunic: 0x6f9a58,
    sleeve: LINEN,
    pad: LINEN,
    legs: 0x55784a,
    belt: LEATHER,
    height: 1.74,
    slim: 0.92,
    wear: [{ kind: 'skirt', color: 0x6f9a58, trim: 0xc8d8a0, low: 0.18 }]
  },
  nora: {
    skin: SKINS.olive,
    hair: { cut: 'braids', color: HAIRS.umber },
    tunic: 0x5c7a4a,
    sleeve: 0xb8a078,
    pad: 0x4a6440,
    legs: 0x6a5238,
    slim: 0.94,
    hat: { kind: 'brim', color: 0x6a4a30, trim: 0xa8523a },
    wear: [{ kind: 'pack', color: 0x7a5230, roll: 0x9a5a44 }]
  },
  teo: {
    skin: SKINS.brown,
    hair: { cut: 'crop', color: HAIRS.black },
    beard: 'goatee',
    tunic: 0x9ab06a,
    sleeve: 0xd8caa0,
    pad: 0xd8caa0,
    legs: 0x4f6a44,
    hat: { kind: 'brim', color: 0xdcb866, trim: 0x5a8a4a, wide: 0.98 },
    wear: [{ kind: 'apron', color: 0x4f6a44, low: 0.5 }]
  },
  elian: {
    skin: SKINS.fair,
    hair: { cut: 'bob', color: HAIRS.blond },
    tunic: 0x6e4424,
    sleeve: 0xf0e6cc,
    pad: 0x8a5a2c,
    legs: 0xd8c8a0,
    belt: GOLD,
    height: 1.86,
    slim: 0.96,
    hat: { kind: 'tricorne', color: 0x4a2f22, trim: GOLD, feather: 0xf6f2ea },
    wear: [
      { kind: 'collar', color: 0x8a5a2c },
      { kind: 'cape', color: 0x8a2f2a, trim: 0x6a2420, low: 0.72, clasp: GOLD }
    ]
  },
  gael: {
    skin: SKINS.olive,
    hair: { cut: 'short', color: HAIRS.brown },
    beard: 'goatee',
    tunic: 0x3f8088,
    sleeve: 0xe0d4b4,
    pad: 0x2f646c,
    legs: 0x54483c,
    hat: { kind: 'beret', color: 0x2f646c, trim: 0x244c54 },
    wear: [
      { kind: 'satchel', color: 0x8a5a34, strap: 0x5a3820 },
      { kind: 'scrolls', color: 0xf0e4c4, seal: 0xb03a30 }
    ]
  },
  ines: {
    skin: SKINS.dark,
    hair: { cut: 'curls', color: HAIRS.black },
    tunic: 0x7a9a4e,
    sleeve: 0xc8b8dc,
    pad: 0xc8b8dc,
    legs: 0x5f7a44,
    height: 1.77,
    slim: 0.95,
    wear: [
      { kind: 'skirt', color: 0x8a6fae, trim: 0x7a9a4e, low: 0.2 },
      { kind: 'satchel', color: 0x9a7a44, strap: 0x6a5230 }
    ]
  },
  // El farolero lleva la vara con la que enciende los faroles.
  tadeo: {
    skin: SKINS.rosy,
    hair: { cut: 'short', color: HAIRS.grey },
    beard: 'moustache',
    tunic: 0x4a4658,
    sleeve: 0x5c586c,
    pad: 0x3c3848,
    legs: 0x3a3642,
    belt: GOLD,
    height: 1.84,
    slim: 0.94,
    staff: 0xffc04a,
    hat: { kind: 'stack', color: 0x2e2a36, trim: 0xd8a03c },
    wear: [{ kind: 'collar', color: 0xd8a03c }]
  },
  olmo: {
    skin: SKINS.fair,
    hair: { cut: 'bald', color: HAIRS.white },
    beard: 'long',
    tunic: 0x4a7a86,
    sleeve: 0x5f929e,
    pad: 0x3c6670,
    legs: 0x3c6670,
    belt: 0xc8b070,
    height: 1.74,
    wear: [
      { kind: 'skirt', color: 0x4a7a86, trim: 0xc8b070, low: 0.12 },
      { kind: 'scrolls', color: 0xf0e4c4, seal: 0x9a2f2a }
    ]
  },
  aldren: {
    skin: SKINS.rosy,
    hair: { cut: 'short', color: HAIRS.grey },
    beard: 'full',
    stern: true
  },
  // El jardinero de hongos anda de verde azulado entre tanto violeta.
  'nox-mycologist': {
    hair: { cut: 'short', color: HAIRS.silver },
    tunic: 0x2f6a74,
    sleeve: 0x4a8a90,
    pad: 0x245660,
    legs: 0x2a3a50,
    hat: { kind: 'brim', color: 0x5a4a9a, trim: 0x78e0ff, wide: 0.94, high: 2.2 },
    wear: [
      { kind: 'skirt', color: 0x2f6a74, trim: 0x78c8d0, low: 0.3 },
      { kind: 'satchel', color: 0x3a3158, strap: 0x5a4a8a }
    ]
  },
  // Los del Capitulo Cero tienen modelo propio (npc-*.glb): asi se ven si en esta
  // copia no esta, parecidos a el.
  hermitana: {
    skin: SKINS.fair,
    hair: { cut: 'long', color: HAIRS.white },
    hat: { kind: 'hood', color: 0xece8de, trim: 0xb8b2a4 },
    staff: 0x7ab8ff
  },
  peregrino: {
    skin: SKINS.tan,
    hair: { cut: 'messy', color: HAIRS.brown },
    beard: 'goatee',
    hat: { kind: 'brim', color: 0x6a5638, trim: 0x3e3020 },
    tunic: 0x7a6a4c,
    wear: [
      { kind: 'skirt', color: 0x7a6a4c, trim: 0x54462f, low: 0.3 },
      { kind: 'pack', color: 0x5e4228, roll: 0x8a7a5c }
    ]
  },
  pescadora: {
    skin: SKINS.rosy,
    hair: { cut: 'braids', color: HAIRS.blond },
    tunic: 0x3f6a8a,
    sleeve: 0x3f6a8a,
    wear: [{ kind: 'fur', color: 0xd8d2c4 }]
  },
  nabu: {
    skin: SKINS.brown,
    hair: { cut: 'bald', color: HAIRS.black },
    hat: null,
    wear: [
      { kind: 'skirt', color: 0xe6dcc0, trim: 0xb08a4a, low: 0.1 },
      { kind: 'scrolls', color: 0xb88a5c, seal: 0x7a5232 }
    ]
  },
  enhedu: {
    skin: SKINS.olive,
    hair: { cut: 'long', color: HAIRS.black },
    hat: { kind: 'circlet', color: GOLD, gem: 0x3f7ad0 },
    tunic: 0x2f5a9a,
    sleeve: 0x4a7ab8,
    wear: [
      { kind: 'skirt', color: 0x2f5a9a, trim: GOLD, low: 0.08 },
      { kind: 'collar', color: GOLD }
    ]
  },
  tabni: {
    skin: SKINS.brown,
    hair: { cut: 'bun', color: HAIRS.black },
    tunic: 0x8a5a34,
    hat: null,
    weapon: 'warhammer',
    staff: null,
    wear: [{ kind: 'apron', color: LEATHER, low: 0.4 }]
  },

  // Los aventureros de la pradera (lib/aventureros.js): la cara; la ropa y el
  // arma son las de su oficio, con la tela de `cloth`.
  dara: {
    skin: SKINS.tan,
    hair: { cut: 'braids', color: HAIRS.red },
    cloth: 0x3f7a4a
  },
  bastian: {
    skin: SKINS.fair,
    hair: { cut: 'short', color: HAIRS.brown },
    beard: 'full',
    cloth: 0x9c332d
  },
  yara: {
    skin: SKINS.dark,
    hair: { cut: 'tail', color: HAIRS.black },
    cloth: 0xb8862e
  },
  odo: {
    skin: SKINS.rosy,
    hair: { cut: 'crop', color: HAIRS.grey },
    beard: 'long',
    cloth: 0x2f5f94
  },
  vaelis: {
    skin: SKINS.moon,
    hair: { cut: 'long', color: HAIRS.silver },
    cloth: 0x5a3f8a
  }
}

// Los aventureros: cinco oficios de armas. La cara, el pelo y el color de la tela
// de los que no estan en BY_ID salen de quien sea (la semilla): dos lanceros no
// son el mismo.
export const CLASSES = {
  sword: {
    tunic: 0x7a8494,
    sleeve: 0x6a5a48,
    pad: STEEL,
    legs: 0x4e463e,
    steel: 'all',
    height: 1.94,
    weapon: 'sword',
    shield: true,
    hold: 'rest',
    hat: { kind: 'cap', color: STEEL, trim: 0x8a919e },
    wear: [
      { kind: 'cuirass', color: STEEL, trim: 0x8a919e },
      { kind: 'cape', cloth: true, low: 0.5 }
    ]
  },
  spear: {
    cloth: 'tunic',
    sleeve: 0x8a7a5c,
    pad: 0x9a6a3c,
    legs: 0x5a4a38,
    height: 1.92,
    weapon: 'spear',
    hold: 'up',
    hat: { kind: 'kettle', color: 0x9aa0aa },
    wear: [
      { kind: 'tabard', cloth: true, trim: GOLD },
      { kind: 'pack', color: 0x6e4a2c, roll: 0x8a7a5c }
    ]
  },
  bow: {
    tunic: 0x6a5a3c,
    sleeve: 0x9a8a62,
    pad: 0x4e4028,
    legs: 0x54462f,
    height: 1.86,
    slim: 0.95,
    weapon: 'longbow',
    hold: 'bow',
    hat: { kind: 'hood', cloth: true },
    wear: [
      { kind: 'cape', cloth: true, low: 0.62 },
      { kind: 'quiver', color: LEATHER, feather: 0xe8e2d0 }
    ]
  },
  staff: {
    cloth: 'tunic',
    sleeve: 0xb8a878,
    pad: 0x5a4a7a,
    legs: 0x3e3a4a,
    height: 1.86,
    slim: 0.95,
    staff: 0x7ad0ff,
    wear: [
      { kind: 'skirt', cloth: true, trim: GOLD, low: 0.16 },
      { kind: 'collar', color: GOLD },
      { kind: 'vials', color: LEATHER, gem: 0x7ad0ff }
    ]
  },
  hammer: {
    tunic: 0x5e4a38,
    sleeve: 0x8a7860,
    pad: 0x7a828e,
    legs: 0x463a30,
    steel: 'pads',
    stern: true,
    height: 2.02,
    slim: 1.12,
    weapon: 'warhammer',
    hold: 'rest',
    wear: [
      { kind: 'fur', color: 0x6a523c },
      { kind: 'plates', color: 0x7a828e },
      { kind: 'tabard', cloth: true, low: 0.5 }
    ]
  }
}
const CLOTHS = [0x9c332d, 0x2f5f94, 0x3f7a4a, 0xb8862e, 0x7a3f86, 0x2f7a7a, 0xa8522e, 0x5a5f6c]

// Los vecinos sin nada propio llevan el color de su ropa en la terminal, apagado.
const COLORS = {
  red: 0xa0584a,
  green: 0x6a8f58,
  yellow: 0xb8a052,
  blue: 0x5f78a8,
  magenta: 0x9a5f92,
  cyan: 0x5a9a9a,
  white: 0xd8d4c8,
  gray: 0x8a8a84
}
const KINGDOMS = { nox: NOX, field: FIELD }

// Un color mas oscuro, para el pantalon y las hombreras de quien no trae los suyos.
export function darker(color, k = 0.55) {
  const r = Math.round(((color >> 16) & 255) * k)
  const g = Math.round(((color >> 8) & 255) * k)
  const b = Math.round((color & 255) * k)
  return (r << 16) | (g << 8) | b
}

const pick = (list, r) => list[Math.min(list.length - 1, Math.floor(r * list.length))]

// La cara de quien no tiene una propia, fija para siempre por su nombre.
function faceOf(rand, elf) {
  const skin = elf
    ? pick([SKINS.moon, SKINS.dusk], rand())
    : pick([SKINS.fair, SKINS.rosy, SKINS.tan, SKINS.olive, SKINS.brown, SKINS.dark], rand())
  const pale = skin === SKINS.fair || skin === SKINS.rosy
  const colors = elf
    ? [HAIRS.silver, HAIRS.white, HAIRS.black]
    : pale
      ? [HAIRS.brown, HAIRS.chestnut, HAIRS.red, HAIRS.blond, HAIRS.umber, HAIRS.grey]
      : [HAIRS.black, HAIRS.umber, HAIRS.brown, HAIRS.black]
  const cut = pick(
    ['short', 'crop', 'slick', 'messy', 'curls', 'bob', 'long', 'bun', 'tail', 'braids'],
    rand()
  )
  const plain = ['short', 'crop', 'slick', 'messy', 'curls'].includes(cut)
  const beard =
    plain && !elf && rand() < 0.55 ? pick(['full', 'goatee', 'moustache', 'long'], rand()) : null
  return { skin, hair: { cut, color: pick(colors, rand()) }, beard }
}

/**
 * Como se ve un NPC del mapa `mapId`: los colores del cuerpo (skin, tunic,
 * sleeve, pad, legs, boots, belt, steel), hair, brow, beard, hat, ears y wear
 * (ropa.js), y height, slim, weapon, shield, hold, staff, scepter, crown, roam,
 * seed. Siempre devuelve algo: un tipo sin nada propio es un vecino. Un
 * aventurero trae `kind: 'adventurer'` y `craft`, una de CLASSES.
 */
export function lookOf(mapId, npc) {
  const kingdom = KINGDOMS[mapId] || CITY
  const kind = npc.kind || 'villager'
  const craft = kind === 'adventurer' ? CLASSES[npc.craft] || CLASSES.sword : null
  const base = craft || kingdom[kind] || CITY[kind] || CITY.villager
  // El aventurero es el mismo en cualquier mapa.
  const seed = hashText((craft ? 'party' : mapId || '') + ':' + (npc.id || npc.name || kind))
  const elf = craft ? !!npc.elf : mapId === 'nox'
  const rand = seeded(hashText('face:' + (npc.id || npc.name || kind)))
  const face = faceOf(rand, elf)
  const own = BY_ID[npc.id] || {}
  const plain = COLORS[npc.color] || 0x8f8a6a
  const look = {
    skin: face.skin,
    hair: face.hair,
    beard: base.hair || own.hair || base.hat ? null : face.beard,
    brow: null,
    stern: false,
    hat: null,
    ears: elf,
    tunic: plain,
    sleeve: LINEN,
    pad: LINEN,
    legs: null,
    boots: BARK,
    belt: LEATHER,
    steel: null,
    wear: [],
    height: 1.8,
    slim: elf ? 0.9 : 1,
    weapon: null,
    shield: false,
    hold: 'rest',
    staff: null,
    scepter: false,
    crown: false,
    roam: RADIUS,
    ...base,
    ...own,
    seed
  }
  if (craft) {
    // La tela de su color: la capa, la capucha o la tunica.
    const cloth = npc.cloth || own.cloth || pick(CLOTHS, rand())
    const dress = (piece) => {
      if (!piece || !piece.cloth) return piece
      const { cloth: _, ...rest } = piece
      return { ...rest, color: cloth, trim: rest.trim || darker(cloth, 0.7) }
    }
    if (craft.cloth) look[craft.cloth] = cloth
    delete look.cloth
    look.hat = dress(look.hat)
    look.wear = look.wear.map(dress)
    look.beard = own.hair || own.beard ? own.beard || null : face.beard
  }
  if (look.legs === null) look.legs = darker(look.tunic, 0.62)
  if (look.brow === null) look.brow = darker(look.hair.color, 0.85)
  // Dos del mismo oficio no miden exactamente lo mismo.
  look.height = Number((look.height * (0.97 + seed * 0.06)).toFixed(3))
  look.roam = Math.min(RADIUS, look.roam)
  return look
}

// --- Los que tienen modelo propio ---------------------------------------------------

/**
 * Quien tiene un cuerpo hecho para el, por su id: el GLB de assets/tripo, preparado a
 * partir de un personaje de Tripo Studio (docs/vecinos.md). Sumar a alguien es sumar
 * su fila. `height`, en metros, va solo si no mide lo que dice lookOf.
 */
export const MODELS = {
  'nox-priestess': { file: 'pj-ilyra.glb' },
  'nox-smith': { file: 'pj-theryn.glb' },
  'nox-alchemist': { file: 'pj-mirael.glb' },
  'nox-merchant': { file: 'pj-nym.glb' },
  'nox-sentinel': { file: 'pj-veyra.glb' },
  'nox-mycologist': { file: 'pj-sael.glb' },
  'nox-armorer': { file: 'pj-zynrae.glb' },
  aldren: { file: 'pj-aldren.glb' },
  cedric: { file: 'pj-cedric.glb' },
  roan: { file: 'pj-roan.glb' },
  brom: { file: 'pj-brom.glb' },
  bruno: { file: 'pj-bruno.glb' },
  sira: { file: 'pj-sira.glb' },
  alma: { file: 'pj-alma.glb' },
  olmo: { file: 'pj-olmo.glb' },
  iris: { file: 'pj-iris.glb' },
  lina: { file: 'pj-lina.glb' },
  ines: { file: 'pj-ines.glb' },
  tadeo: { file: 'pj-tadeo.glb' },
  teo: { file: 'pj-teo.glb' },
  mara: { file: 'pj-mara.glb' },
  gael: { file: 'pj-gael.glb' },
  nora: { file: 'pj-nora.glb' },
  vera: { file: 'pj-vera.glb' },
  elian: { file: 'pj-elian.glb' },
  vaelis: { file: 'pj-vaelis.glb' },
  yara: { file: 'pj-yara.glb' },
  bastian: { file: 'pj-bastian.glb' },
  dara: { file: 'pj-dara.glb' },
  // Un enano: mas bajo que lo que dice lookOf.
  odo: { file: 'pj-odo.glb', height: 1.62 }
}
/**
 * Cuantos px mide el cuerpo en su dibujo (assets/npcs/<id>.webp, que hace
 * personajes/dibujos.mjs): todos igual, y la pagina le da a cada uno su altura.
 */
export const PICTURE_PX = 256
// Como se llaman esos GLB: la vitrina no los pone en un pedestal.
export const PERSON = /^pj-[\w-]+\.glb$/

/** El modelo propio de un NPC ({ file, height }), o null. No mira si el sitio lo tiene. */
export function modelOf(npc) {
  return Object.hasOwn(MODELS, npc.id) ? MODELS[npc.id] : null
}

// --- Por donde camina --------------------------------------------------------------

// Se puede ir en linea recta del centro de la celda `home` a (dx, dy) celdas de
// ella sin pisar una celda que no se camina. Se miran todas las celdas que cruza
// la recta: cambia de celda donde dx * t o dy * t pasa por un medio (k + 0,5), y
// entre dos cambios seguidos la celda es una sola.
export function clearPath(home, dx, dy, walkable) {
  const cuts = [0, 1]
  for (const d of [Math.abs(dx), Math.abs(dy)]) {
    for (let k = 0; k < d; k++) cuts.push((k + 0.5) / d)
  }
  cuts.sort((a, b) => a - b)
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] === cuts[i - 1]) continue
    const t = (cuts[i] + cuts[i - 1]) / 2
    if (!walkable(home.x + Math.round(dx * t), home.y + Math.round(dy * t))) return false
  }
  return walkable(home.x + dx, home.y + dy)
}

/**
 * Los puntos del paseo alrededor de la celda `home` ({ x, y }): hasta `count`
 * celdas caminables a menos de `radius` metros, con camino recto desde la celda
 * y separadas entre si. Devuelve [{ dx, dy, x, z }]: la celda relativa y su
 * centro en metros desde el centro de home. Puede volver vacia (un NPC
 * encerrado se queda en su celda).
 */
export function wanderSpots(home, walkable, rand, options = {}) {
  const { cx = 0.5, cz = 1, radius = RADIUS, count = 2, avoid = null } = options
  const rx = Math.floor(radius / cx)
  const ry = Math.floor(radius / cz)
  const candidates = []
  for (let dy = -ry; dy <= ry; dy++) {
    for (let dx = -rx; dx <= rx; dx++) {
      const d = Math.hypot(dx * cx, dy * cz)
      if (d < 0.9 || d > radius) continue
      if (avoid && avoid(home.x + dx, home.y + dy)) continue
      if (!walkable(home.x + dx, home.y + dy)) continue
      if (!clearPath(home, dx, dy, walkable)) continue
      candidates.push({ dx, dy, x: dx * cx, z: dy * cz })
    }
  }
  // Barajar con la semilla del NPC y quedarse con los que estan separados.
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const swap = candidates[i]
    candidates[i] = candidates[j]
    candidates[j] = swap
  }
  const spots = []
  for (const spot of candidates) {
    if (spots.length >= count) break
    if (spots.some((other) => Math.hypot(other.x - spot.x, other.z - spot.z) < 1.2)) continue
    spots.push(spot)
  }
  return spots
}

/**
 * El paseo de un NPC, en metros desde el centro de su celda. `rest` es hacia
 * donde mira cuando no hace nada (hacia +z, la camara, con un poco de giro).
 */
export function createWander(spots, rand, rest = 0) {
  return {
    spots,
    rand,
    rest,
    x: 0,
    z: 0,
    yaw: rest,
    mode: 'pause',
    wait: 1 + rand() * 4,
    next: 0,
    target: null,
    gait: 'Idle',
    speed: 0,
    talk: 0,
    attending: false,
    // El vecino que vino de visita, en metros desde su celda, o null.
    guest: null
  }
}

const TURN_RATE = 5

function moveTo(w, tx, tz, speed, dt) {
  const dx = tx - w.x
  const dz = tz - w.z
  const d = Math.hypot(dx, dz)
  const step = speed * dt
  if (d <= step || d < 1e-4) {
    w.x = tx
    w.z = tz
    return true
  }
  w.x += (dx / d) * step
  w.z += (dz / d) * step
  w.yaw = turnToward(w.yaw, Math.atan2(dx, dz), TURN_RATE * dt)
  return false
}

/**
 * Un paso del paseo. `hero` es { x, z } en metros desde el centro de la celda
 * del NPC, o null. Deja en `w` la posicion (x, z), el giro (yaw), el clip
 * (gait: 'Idle' o 'Walk') y la velocidad de suelo (speed, m/s).
 */
export function stepWander(w, dt, hero) {
  dt = Math.min(Math.max(dt, 0), 0.25)
  const heroHome = hero ? Math.hypot(hero.x, hero.z) : Infinity
  // Hablando: plantado en su celda, mirando al heroe.
  if (w.talk > 0) {
    w.talk = Math.max(0, w.talk - dt)
    w.x = 0
    w.z = 0
    if (hero) w.yaw = turnToward(w.yaw, yawTo(0, 0, hero.x, hero.z), TURN_RATE * 2 * dt)
    w.gait = 'Idle'
    w.speed = 0
    return w
  }
  // De visita: en su puesto y mirando al que vino, salvo que el heroe lo busque.
  if (w.guest && heroHome > HOST) {
    w.attending = true
    w.mode = 'pause'
    const home = moveTo(w, 0, 0, BRISK, dt)
    w.gait = home ? 'Idle' : 'Walk'
    w.speed = home ? 0 : BRISK
    if (home) w.yaw = turnToward(w.yaw, yawTo(0, 0, w.guest.x, w.guest.z), TURN_RATE * dt)
    return w
  }
  // El heroe se acerca: a su celda, y a mirarlo.
  if (heroHome < ATTEND) {
    w.attending = true
    w.mode = 'pause'
    const home = moveTo(w, 0, 0, BRISK, dt)
    w.gait = home ? 'Idle' : 'Walk'
    w.speed = home ? 0 : BRISK
    const heroAt = Math.hypot(hero.x - w.x, hero.z - w.z)
    if (home && heroAt < FACE) {
      w.yaw = turnToward(w.yaw, yawTo(w.x, w.z, hero.x, hero.z), TURN_RATE * dt)
    }
    return w
  }
  if (w.attending) {
    // Se fue: un rato quieto antes de seguir paseando.
    w.attending = false
    w.mode = 'pause'
    w.wait = 1.5 + w.rand() * 2
  }
  if (w.mode === 'walk') {
    const arrived = moveTo(w, w.target.x, w.target.z, STROLL, dt)
    w.gait = 'Walk'
    w.speed = STROLL
    if (arrived) {
      w.mode = 'pause'
      const home = w.x === 0 && w.z === 0
      w.wait = home ? 3 + w.rand() * 4 : 2 + w.rand() * 4
      w.gait = 'Idle'
      w.speed = 0
    }
    return w
  }
  // En pausa: en su celda vuelve a mirar hacia la camara.
  w.gait = 'Idle'
  w.speed = 0
  if (w.x === 0 && w.z === 0) w.yaw = turnToward(w.yaw, w.rest, 1.5 * dt)
  w.wait -= dt
  if (w.wait > 0) return w
  if (!w.spots.length) {
    // Sin lugar para caminar: mira a un costado y al otro.
    w.rest = wrapAngle(w.rest + (w.rand() - 0.5) * 1.2)
    w.rest = Math.max(-0.9, Math.min(0.9, w.rest))
    w.wait = 3 + w.rand() * 4
    return w
  }
  // Ida y vuelta: de la celda a un punto, de vuelta a la celda, al siguiente.
  if (w.x === 0 && w.z === 0) {
    w.target = w.spots[w.next % w.spots.length]
    w.next++
  } else w.target = { x: 0, z: 0 }
  w.mode = 'walk'
  return w
}

// Al hablarle: a su celda de una vez y el gesto.
export function greet(w) {
  w.x = 0
  w.z = 0
  w.mode = 'pause'
  w.wait = 2 + w.rand() * 2
  w.talk = TALK
  w.gait = 'Idle'
  w.speed = 0
  return w
}

// Lo que avanzan Walk y Run del heroe por cada metro de alto, en m/s.
const HERO_PACE = { walk: WALK_PACE / WALK_HEIGHT, run: RUN_PACE / WALK_HEIGHT }

/**
 * Lo mismo para un modelo propio, que lo trae en su GLB (scene.userData.runa: `paso` y
 * `carrera`): tiene otras piernas. Lo que no diga va como en el heroe.
 */
export function paceOf(runa) {
  const { paso, carrera } = runa || {}
  return { walk: paso > 0 ? paso : HERO_PACE.walk, run: carrera > 0 ? carrera : HERO_PACE.run }
}

/**
 * La velocidad del clip Walk para un NPC de `height` metros que camina a
 * `speed` m/s sin que el pie patine (como mucho WALK_MOST). `pace` es el de paceOf.
 */
export function walkScale(speed, height, pace = HERO_PACE) {
  return Math.min(WALK_MOST, Math.max(0.5, speed / (pace.walk * height)))
}

/** Con que clip se mueve a `speed` m/s y a que velocidad: { clip, scale }. */
export function strideOf(speed, height, pace = HERO_PACE) {
  if (speed < RUN_FROM) return { clip: 'Walk', scale: walkScale(speed, height, pace) }
  return { clip: 'Run', scale: Math.min(RUN_MOST, Math.max(0.6, speed / (pace.run * height))) }
}

/** Lo que dura un golpe de un aventurero, en segundos, y cuando da en el blanco. */
export const SWING = { lasts: 0.5, lands: 0.22 }

/**
 * La pose de pelea de un aventurero `t` segundos despues de lanzar un golpe (un
 * numero grande si no lanzo ninguno): `arm`, cuanto sube el brazo del arma hacia
 * adelante; `tip`, cuanto baja la punta del arma; `push`, cuanto la adelanta en
 * metros; `lean`, cuanto se inclina el cuerpo; y `twist`, cuanto gira el torso. En
 * radianes. Toma envion hasta la mitad del camino, pega en SWING.lands y vuelve.
 */
export function strikePose(craft, t) {
  const up = SWING.lands * 0.55
  // De 0 a 1 en el envion; de 1 a -1 al pegar; de vuelta a 0 despues.
  const k =
    t < 0 || t >= SWING.lasts
      ? 0
      : t < up
        ? Math.sin(((t / up) * Math.PI) / 2)
        : t < SWING.lands
          ? Math.cos(((t - up) / (SWING.lands - up)) * Math.PI)
          : -Math.cos((((t - SWING.lands) / (SWING.lasts - SWING.lands)) * Math.PI) / 2)
  const back = Math.max(0, k)
  const hit = Math.max(0, -k)
  if (craft === 'spear') {
    return {
      arm: 0.55 + hit * 0.6,
      tip: 1.42,
      push: hit * 0.75 - back * 0.3,
      lean: hit * 0.2,
      twist: 0
    }
  }
  if (craft === 'bow') {
    return { arm: 1.35, tip: 0, push: -hit * 0.06, lean: -back * 0.05, twist: 0 }
  }
  if (craft === 'staff') {
    return {
      arm: 0.75 + back * 0.6 + hit * 0.35,
      tip: hit * 0.5,
      push: 0,
      lean: hit * 0.12,
      twist: 0
    }
  }
  const heavy = craft === 'hammer' ? 1.25 : 1
  return {
    arm: 0.65 + back * 1.5 * heavy - hit * 0.25,
    tip: hit * 0.55,
    push: 0,
    lean: hit * 0.26 * heavy - back * 0.1,
    twist: (back - hit) * 0.35
  }
}

// Cuanto asiente y se mece al hablar, para `left` segundos de gesto: dos
// cabeceos que se apagan y un vaiven suave del cuerpo. En radianes.
export function gesture(left) {
  if (left <= 0) return { nod: 0, sway: 0 }
  const t = TALK - left
  const fade = Math.min(1, left / 0.3) * Math.min(1, t / 0.15)
  return {
    nod: Math.max(0, Math.sin(t * Math.PI * 2.5)) * 0.32 * fade,
    sway: Math.sin(t * Math.PI * 1.25) * 0.08 * fade
  }
}

/**
 * Los giros que la pagina suma a un hueso encima del clip (asentir, agacharse). three.js
 * no vuelve a escribir un hueso si el clip le da lo mismo que en el cuadro anterior: sin
 * devolverlo, el giro se sumaria sobre si mismo. hold(bone) va antes de girarlo y guarda
 * como lo dejo el clip; release() lo devuelve, al empezar el cuadro siguiente.
 */
export class Gestures {
  constructor() {
    this.kept = new Map()
    this.turned = new Set()
  }

  hold(bone) {
    if (this.turned.has(bone)) return
    this.turned.add(bone)
    const kept = this.kept.get(bone)
    if (kept) kept.copy(bone.quaternion)
    else this.kept.set(bone, bone.quaternion.clone())
  }

  release() {
    for (const bone of this.turned) bone.quaternion.copy(this.kept.get(bone))
    this.turned.clear()
  }
}

/**
 * Los indices de los NPC que se animan: los `count` mas cercanos a menos de
 * `range` metros. list es [{ i, d }]. Los que ya se animaban (`kept`) cuentan
 * 1,5 m mas cerca, asi no saltan de un cuadro al otro en el borde.
 */
export function pickActive(list, count, range, kept = null) {
  const near = (entry) => (kept && kept.has(entry.i) ? entry.d - 1.5 : entry.d)
  const sorted = list.filter((entry) => near(entry) <= range)
  sorted.sort((a, b) => near(a) - near(b) || a.i - b.i)
  return new Set(sorted.slice(0, Math.max(0, count)).map((entry) => entry.i))
}
