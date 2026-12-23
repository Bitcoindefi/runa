// Los clips de pelea del heroe de Tripo: cuales hay, cual va con cada arma y como
// se mezclan con Idle, Walk y Run. Los usan el heroe (en la pradera, contra el
// Coloso y en el duelo), el rival del duelo y los aventureros (gente.js).
//
//  - El GLB (assets/animaciones/heroe-pelea.glb) trae solo huesos y movimientos.
//    Lo hacen scripts/blender/animar_heroe.py y pelea-ligera.js, y MOVES repite
//    sus tiempos: una prueba compara lo que duran con el GLB y cuando dan con
//    golpes_heroe.py.
//  - `lands` es el segundo del clip en que el golpe da (o sale la flecha). El golpe
//    se pide con lo que falta para el dano (strike `in`): si falta mas, el clip
//    espera en guardia; si falta menos, arranca adelantado. Asi el arma llega cuando
//    sale el numero.
//  - Las capas (Fighter): abajo la guardia, encima el golpe, el que recibe, la
//    caida o el festejo. Cada una tapa a las de abajo con un fundido corto. Quieto
//    mueven todo el cuerpo; caminando, solo del pecho para arriba, y las piernas
//    siguen con Walk o Run.
//  - Si el GLB no carga no hay Fighter y la pagina sigue con las poses por codigo
//    de antes (vecinos.js strikePose, el arco del tajo y la embestida).
//
// Sin three.js: .mjs para que las pruebas lo carguen en Bare. Lo que arma los clips
// en la pagina esta en golpes-player.js.

export const FILE = 'assets/animaciones/heroe-pelea.glb'
// El principio de su SHA-256, para que un GLB rehecho no salga del cache del navegador.
export const VERSION = '3b60715f'
// El hueso de mas que traen los clips: el soporte del arma en la mano izquierda
// (gente.js hangHands), que tambien gira.
export const SOCKET = 'Arma'

export const MOVES = {
  Guard: { lasts: 1.7, loop: true },
  Guard_Dagger: { lasts: 1.4, loop: true },
  Guard_Hammer: { lasts: 2, loop: true },
  Guard_Spear: { lasts: 1.8, loop: true },
  Guard_Bow: { lasts: 1.9, loop: true },
  Guard_Crossbow: { lasts: 1.9, loop: true },
  Guard_Staff: { lasts: 2, loop: true },
  Guard_Fists: { lasts: 1.2, loop: true },
  Block: { lasts: 1.2, loop: true },
  Slash: { lasts: 0.74, lands: 0.3 },
  Slash_Back: { lasts: 0.72, lands: 0.28 },
  Stab: { lasts: 0.5, lands: 0.18 },
  Thrust: { lasts: 0.74, lands: 0.3 },
  Smash: { lasts: 1, lands: 0.42 },
  Punch: { lasts: 0.45, lands: 0.16 },
  Punch_Cross: { lasts: 0.52, lands: 0.2 },
  Shoot: { lasts: 0.86, lands: 0.42 },
  Fire: { lasts: 0.6, lands: 0.2 },
  Cast: { lasts: 0.84, lands: 0.36 },
  Hit: { lasts: 0.42 },
  Fall: { lasts: 1.2, stays: true },
  Cheer: { lasts: 1.1 }
}

// Como se agarra cada arma: el giro de la pieza en su soporte (handPiece en
// tripo-heroe.html). Lo usa lo que un NPC lleva parado fuera de la pelea.
const HILT = Math.PI / 2 + 0.3

// La guardia y los golpes de cada arma, en el orden en que se alternan. `flight` es
// lo que tarda lo que tira, en segundos: el que no lo tiene pega de cerca. `arcs` es
// el arco de luz de cada golpe que barre: { side, tilt }, para que lado va (1 a su
// izquierda) y cuanto se inclina en radianes (0 acostado, PI/2 de arriba abajo). Los
// que van derecho no dejan arco.
export const STYLES = {
  unarmed: { guard: 'Guard_Fists', blows: ['Punch', 'Punch_Cross'], grip: HILT },
  dagger: { guard: 'Guard_Dagger', blows: ['Stab'], grip: HILT },
  sword: {
    guard: 'Guard',
    blows: ['Slash', 'Slash_Back'],
    grip: HILT,
    arcs: [
      { side: -1, tilt: 0.6 },
      { side: 1, tilt: 0.1 }
    ]
  },
  spear: { guard: 'Guard_Spear', blows: ['Thrust'], grip: HILT },
  warhammer: {
    guard: 'Guard_Hammer',
    blows: ['Smash'],
    grip: HILT,
    arcs: [{ side: -1, tilt: Math.PI / 2 }]
  },
  crossbow: { guard: 'Guard_Crossbow', blows: ['Fire'], grip: Math.PI / 2, flight: 0.12 },
  longbow: { guard: 'Guard_Bow', blows: ['Shoot'], grip: 0, flight: 0.14 },
  staff: { guard: 'Guard_Staff', blows: ['Cast'], grip: HILT, flight: 0.14 }
}

// El arma de cada oficio de aventurero (lib/aventureros.js craft).
export const CRAFTS = {
  sword: 'sword',
  spear: 'spear',
  hammer: 'warhammer',
  bow: 'longbow',
  staff: 'staff'
}

/** El estilo de un arma del juego (su id): las manos si no lleva ninguna. */
export function styleOf(weapon) {
  return Object.hasOwn(STYLES, weapon || '') ? weapon : 'unarmed'
}

/** El clip del golpe numero `n` (desde 1) con ese estilo. */
export function blowOf(style, n = 1) {
  const { blows } = STYLES[style] || STYLES.unarmed
  return blows[(Math.max(1, n) - 1) % blows.length]
}

/** El arco de luz del golpe numero `n`, o null si no barre. */
export function arcOf(style, n = 1) {
  const { arcs } = STYLES[style] || STYLES.unarmed
  return arcs ? arcs[(Math.max(1, n) - 1) % arcs.length] : null
}

/** Segundos desde que empieza ese golpe hasta que da (o sale el tiro). */
export function landsOf(style, n = 1) {
  return MOVES[blowOf(style, n)].lands
}

// Cada clip va en tres partes, para que las piernas puedan seguir caminando: la
// cadera y las piernas (legs), del pecho para arriba (chest) y lo mismo con la
// cintura girada lo que la cadera deja de girar (turned, golpes-player.js).
export const PARTS = ['legs', 'chest', 'turned']

// Lo que tarda cada capa en tapar a la de abajo y en irse, en segundos.
const FADE = { loop: 0.2, blow: 0.09, Block: 0.1, Hit: 0.05, Fall: 0.12, Cheer: 0.18 }
const OUT = 0.16
// Lo que queda de las capas de abajo como minimo: el peso de three.js crece sin fin
// a medida que esto llega a 0 (weights).
const LEAST = 0.004
// Caminando mas que esto (0 a 1) no se festeja.
const STRIDE = 0.35

/**
 * Los pesos de three.js para que las capas pesen `shares` (de abajo hacia arriba,
 * suman 1 como mucho) sobre un clip de base con peso 1. El mezclador divide por el
 * total, asi que tapar del todo es pesar mucho mas que la base. `legs` (0 a 1) es
 * cuanto mandan las piernas de la base: la cadera de la pelea pierde esa parte, y la
 * cintura girada (turned) la pone. Asi el pecho mira igual en el medio del cambio.
 */
export function weights(shares, legs = 0) {
  const sum = shares.reduce((a, b) => a + b, 0)
  const left = Math.max(LEAST, 1 - sum)
  const below = Math.max(LEAST, 1 - sum * (1 - legs))
  return shares.map((share) => {
    const chest = share / left
    return {
      legs: (share * (1 - legs)) / below,
      chest: chest * (1 - legs),
      turned: chest * legs
    }
  })
}

/**
 * La pelea de un cuerpo. `actionOf(name, part)` da la accion de esa parte del clip
 * (PARTS) con play(), stop(), setEffectiveWeight(n) y `time`; el Fighter lleva el
 * reloj de cada una. Se lo mueve con update(dt, moving), antes de mezclar.
 */
export class Fighter {
  constructor(actionOf) {
    this.actionOf = actionOf
    // De abajo hacia arriba: { name, t, k }, k de 0 a 1 es cuanto tapa.
    this.layers = []
    this.waiting = []
    this.style = null
    this.covered = false
    this.legs = 0
    this.blows = 0
    // Cuanto del cuerpo lleva la pelea (0 a 1).
    this.share = 0
  }

  /** En guardia con ese estilo, o null para bajarla. */
  guard(style) {
    if (style === this.style) return
    this.style = style
    this.blows = 0
    // Otra pelea: lo que le quedaba por festejar ya fue.
    if (style) this.waiting = this.waiting.filter((layer) => layer.name !== 'Cheer')
  }

  /** Se cubre, o deja de cubrirse. */
  block(on) {
    this.covered = !!on
  }

  /**
   * Un golpe que da dentro de `in` segundos (sin decirlo, cuando le toque al clip).
   * `n` es el numero de golpe; sin el, el que sigue. Devuelve el clip.
   */
  strike(style, { in: wait = null, n = null } = {}) {
    this.blows = n === null ? this.blows + 1 : n
    const name = blowOf(style, this.blows)
    const { lands } = MOVES[name]
    this.waiting = this.waiting.filter((layer) => !MOVES[layer.name].lands)
    this.push(name, wait === null ? 0 : lands - Math.max(0, wait))
    return name
  }

  /** Si esta por dar un golpe: el que recibe no se lo corta. */
  striking() {
    const winding = (layer) => layer.t < (MOVES[layer.name].lands || 0)
    return this.layers.some(winding) || this.waiting.some((layer) => layer.t > -0.1)
  }

  /** Recibe un golpe. Devuelve si se ve en el cuerpo entero. */
  hurt() {
    if (this.covered || this.striking()) return false
    this.push('Hit', 0)
    return true
  }

  fall() {
    this.waiting.length = 0
    this.push('Fall', 0)
  }

  rise() {
    for (const layer of this.layers) if (MOVES[layer.name].stays) layer.out = true
  }

  /** Festeja dentro de `wait` segundos, si no se fue caminando. */
  cheer(wait = 0) {
    this.push('Cheer', -Math.max(0, wait))
  }

  /** Suelta todo en el acto: cambio de mapa, o se desarma el cuerpo. */
  reset() {
    for (const layer of this.layers) this.stop(layer)
    this.layers.length = this.waiting.length = 0
    this.guard(null)
    this.covered = false
    this.share = this.legs = 0
  }

  push(name, t) {
    const layer = { name, t, k: 0, out: false }
    if (t < 0) this.waiting.push(layer)
    else this.start(layer)
  }

  // Lo pedido en este cuadro empieza en este cuadro: dt es de lo que ya paso.
  advance(layer, dt) {
    if (layer.seen) layer.t += dt
    layer.seen = true
  }

  start(layer) {
    // El mismo clip otra vez: el de antes le deja la accion y no se funden.
    const same = this.layers.findIndex((one) => one.name === layer.name)
    if (same >= 0) layer.k = this.layers.splice(same, 1)[0].k
    else this.play(layer)
    this.layers.push(layer)
  }

  play(layer) {
    for (const part of PARTS) {
      const action = this.actionOf(layer.name, part)
      action.setEffectiveWeight(0)
      action.play()
    }
  }

  stop(layer) {
    for (const part of PARTS) this.actionOf(layer.name, part).stop()
  }

  // La guardia (o la cobertura) que toca, debajo de los golpes.
  settle() {
    const want = this.covered ? 'Block' : this.style ? STYLES[this.style].guard : null
    const loops = this.layers.filter((layer) => MOVES[layer.name].loop)
    for (const layer of loops) layer.out = !want
    if (!want || (loops.length && loops[loops.length - 1].name === want)) return
    const old = loops.find((layer) => layer.name === want)
    if (old) this.layers.splice(this.layers.indexOf(old), 1)
    const layer = old || { name: want, t: 0, k: 0, out: false }
    if (!old) this.play(layer)
    this.layers.splice(old ? loops.length - 1 : loops.length, 0, layer)
  }

  /**
   * `moving` es si las piernas caminan: ahi la guardia se baja y el golpe no las toca.
   * `real` es lo que paso sin la pausa del golpe (hit stop): el dano del duelo no la
   * espera, asi que lo que todavia no dio va con ese reloj.
   */
  update(dt, moving = false, real = dt) {
    this.legs += ((moving ? 1 : 0) - this.legs) * Math.min(1, dt * 10)
    const past = (layer) => (layer.t < (MOVES[layer.name].lands || 0) ? real : dt)
    for (const layer of this.layers) this.advance(layer, past(layer))
    for (const layer of [...this.waiting]) {
      this.advance(layer, past(layer))
      if (layer.t < 0) continue
      this.waiting.splice(this.waiting.indexOf(layer), 1)
      this.start(layer)
    }
    this.settle()
    for (const layer of this.layers) {
      const { lasts, loop, stays } = MOVES[layer.name]
      if (loop) layer.t %= lasts
      else if (!stays && layer.t > lasts - OUT) layer.out = true
      if (layer.name === 'Cheer' && this.legs > STRIDE) layer.out = true
      const fade = FADE[layer.name] || (loop ? FADE.loop : FADE.blow)
      const step = layer.out ? -dt / OUT : past(layer) / fade
      layer.k = Math.max(0, Math.min(1, layer.k + step))
    }
    // Lo que tapa del todo una capa de encima ya no hace falta, salvo la guardia que
    // queda: ahi se vuelve cuando el golpe termina.
    const top = this.layers.findLastIndex((layer) => layer.k >= 1 && !layer.out)
    const guard = this.layers.findLastIndex((layer) => MOVES[layer.name].loop)
    this.layers = this.layers.filter((layer, i) => {
      const done = (layer.out && layer.k <= 0) || (i < top && i !== guard)
      if (done) this.stop(layer)
      return !done
    })
    this.apply()
  }

  apply() {
    let left = 1
    const shares = new Array(this.layers.length)
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const layer = this.layers[i]
      const k = smooth(layer.k) * (MOVES[layer.name].loop ? 1 - this.legs : 1)
      shares[i] = left * k
      left -= shares[i]
    }
    this.share = 1 - left
    const parts = weights(shares, this.legs)
    this.layers.forEach((layer, i) => {
      for (const part of PARTS) {
        const action = this.actionOf(layer.name, part)
        action.time = Math.min(layer.t, MOVES[layer.name].lasts)
        action.setEffectiveWeight(parts[i][part])
      }
    })
  }

  /** Para mirar desde la consola y las pruebas. */
  info() {
    return {
      style: this.style,
      share: Number(this.share.toFixed(3)),
      legs: Number(this.legs.toFixed(3)),
      waiting: this.waiting.map(({ name, t }) => ({ name, t })),
      layers: this.layers.map(({ name, t, k }) => ({ name, t, k }))
    }
  }
}

const smooth = (k) => k * k * (3 - 2 * k)
