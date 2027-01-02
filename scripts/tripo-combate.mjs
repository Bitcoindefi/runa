// El ritmo y la lectura del combate en 3D de la pagina (tripo-heroe.html): lo
// que comparten la pradera, la cripta y los campamentos (pradera.js Effects).
//
//  - Ritmo: cada ataque (F, Espacio, Enter, el boton Atacar o el stick hacia el
//    monstruo) pide un turno. Va uno por vez: el siguiente sale cuando cae el
//    golpe del anterior, con un pedido guardado como mucho. Mantener apretado
//    repite al mismo ritmo. Con el turno hasta el proximo golpe (L3) cada turno
//    dura los ticks que resolvio el juego, a 30 por segundo (turnLead): la
//    barra de carga se llena en ese tiempo y el golpe cae al final.
//  - Acciones (L2, L4, L5): la pocion, la guardia y la retirada se piden con
//    order() y salen en el proximo turno, antes que el ataque.
//  - Turno: lo que paso se lee del registro con datos de la pelea (L1: type, by,
//    amount); sin el, se cuenta por las vidas antes y despues (tripo-estado.js
//    fightOf), no leyendo las lineas del registro en castellano.
//  - Lectura: el boton dice Atacar, Esperar (n) o Recargando, y la barra de
//    carga y los aros de la pelea muestran la recarga de los dos.
//  - Golpe: una pausa corta (hit stop), el temblor de la camara y el tamano del
//    numero crecen con la parte de la vida que se llevo el golpe.
//
// Las reglas son las del juego (lib/world.js, lib/game.js advanceCombat): aca
// solo se decide cuando mandar la tecla y como mostrar lo que el juego resolvio.
//
// Sin three.js ni el juego: .mjs para que las pruebas lo carguen en Bare.

// Los ticks que resuelve cada ataque (lib/game.js COMBAT_TURN_TICKS). fightOf
// manda el valor del juego en `turn`; este es el de respaldo.
export const TURN_TICKS = 6
// Lo minimo entre dos turnos, en segundos: mantener apretado da a lo sumo unos
// tres turnos por segundo aunque la animacion sea mas corta.
export const MIN_TURN = 0.34
// Despues del contacto, el primer turno espera un poco: se ve el "!" y los aros.
export const CONTACT_PAUSE = 0.45

// Las acciones de un turno y la tecla del juego de cada una (lib/game.js
// COMBAT_KEYS; una prueba los compara). tech, bash y wind son las tres activas
// (L8): la tecnica del arma, el golpe de escudo y el segundo aliento.
export const ACTION_KEYS = {
  attack: 'f',
  potion: 'p',
  guard: 'g',
  retreat: 'b',
  tech: '1',
  bash: '2',
  wind: '3'
}

/**
 * El cursor del combate: guarda un pedido y avisa cuando mandarlo.
 * press() guarda un pedido (varios seguidos son uno solo); hold(true, from)
 * repite mientras siga apretado; order(kind) guarda una pocion, una guardia o
 * una retirada para el proximo turno (la ultima pedida gana); ready(now,
 * busyUntil) dice que turno toca mandar ahora ('attack', la accion pedida o
 * false) y lo consume. Cada fuente (tecla, boton, stick) se aprieta y se
 * suelta por su lado: soltar una no corta las otras. release() suelta todo y
 * olvida lo guardado (el menu de pausa, la ventana sin foco).
 */
export class CombatPace {
  constructor({ minTurn = MIN_TURN } = {}) {
    this.minTurn = minTurn
    this.buffered = false
    this.action = null
    this.held = false
    this.sources = new Set()
    this.last = -Infinity
    this.notBefore = -Infinity
  }

  press() {
    this.buffered = true
  }

  order(kind) {
    if (kind && kind !== 'attack' && ACTION_KEYS[kind]) this.action = kind
  }

  hold(on, from = 'key') {
    if (on) this.sources.add(from)
    else this.sources.delete(from)
    this.held = this.sources.size > 0
    if (on) this.buffered = true
  }

  release() {
    this.sources.clear()
    this.held = false
    this.buffered = false
    this.action = null
  }

  // La pelea empieza: el primer turno espera la pausa del contacto.
  contact(now, pause = CONTACT_PAUSE) {
    this.notBefore = now + pause
  }

  // La pelea termina: se olvida el pedido guardado (no la tecla apretada).
  clear() {
    this.buffered = false
    this.action = null
  }

  wants() {
    return this.buffered || this.held || !!this.action
  }

  ready(now, busyUntil = -Infinity) {
    if (!this.wants()) return false
    if (now < busyUntil || now < this.notBefore || now < this.last + this.minTurn) return false
    this.last = now
    if (this.action) {
      const kind = this.action
      this.action = null
      return kind
    }
    this.buffered = false
    return 'attack'
  }
}

/**
 * Cuanto dura en la pagina un turno que resolvio varios ticks de la pelea
 * (L3): los mismos segundos que en el juego, a fight.tps por segundo, con un
 * tope de tres segundos. Con el turno fijo de antes (sin untilBlow) no hay
 * espera: la animacion manda.
 * @param {object} before fightOf de antes
 * @param {object} after fightOf de despues
 * @returns {number} segundos
 */
export function turnLead(before, after) {
  if (!before || !after || !before.untilBlow) return 0
  const ticks = num(after.tick, NaN) - num(before.tick, NaN)
  const tps = Math.max(1, num(before.tps, 30))
  if (!(ticks > 0)) return 0
  return Math.min(3, ticks / tps)
}

const num = (value, fallback = 0) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

// Lo que cura una pocion (lib/world.js applyIntent), sin pasar la vida maxima.
export const POTION_HEAL = 8

/**
 * Cuantos golpes dio el monstruo entre dos lecturas: repite los ticks del
 * juego (lib/world.js step) con las distancias, velocidades y recargas, y lo
 * acepta solo si termina en la misma distancia y la misma recarga. null si no
 * se puede saber.
 * @param {object} before fightOf de antes
 * @param {object} after fightOf de despues
 * @returns {number|null}
 */
export function foeBlows(before, after) {
  const ticks = num(after.tick, NaN) - num(before.tick, NaN)
  const cdMax = num(before.foeCdMax)
  if (!(ticks > 0) || ticks > 600 || cdMax <= 0 || !(num(before.foeHit) > 0)) return null
  const reach = num(before.reach, 1)
  const foeReach = num(before.foeReach, 1)
  let hero = 0
  let foe = num(before.dist)
  let cd = Math.max(0, num(before.foeCd))
  let blows = 0
  for (let i = 0; i < ticks; i++) {
    const dist = Math.abs(foe - hero)
    if (cd > 0) cd--
    if (dist > reach) hero += num(before.speed)
    else if (dist < reach - 1) hero -= num(before.speed) * 0.7
    if (dist > foeReach) foe -= num(before.foeSpeed)
    else if (cd <= 0) {
      blows++
      cd = cdMax
    }
  }
  const same = Math.abs(Math.abs(foe - hero) - num(after.dist)) < 0.05 && cd === num(after.foeCd)
  return same ? blows : null
}

/**
 * Lo que paso entre dos lecturas de la pelea, por las vidas: el golpe del
 * heroe, la pocion y el golpe del monstruo, en el orden del juego (la pocion
 * va antes del tick y el heroe pega primero dentro del tick, world.js step).
 * Si nada cambio el turno fue de espera: 'advance' si el monstruo seguia fuera
 * de alcance, 'recharge' si el arma se estaba recargando.
 * @param {object} before fightOf de antes
 * @param {object} after fightOf de despues
 * @returns {{ who: string, amount?: number, share?: number }[]}
 */
export function turnEvents(before, after) {
  const told = loggedEvents(before, after)
  if (told) return told
  const events = []
  const dealt = Math.max(0, num(before.foeHp) - num(after.foeHp))
  const used = Math.max(0, num(before.potions) - num(after.potions))
  const drop = num(before.hp) - num(after.hp)
  // Sin pocion la vida perdida es el golpe. Con pocion la cura tapa el golpe:
  // se cuentan los golpes del monstruo por su recarga y, si no se puede, se
  // supone la cura entera.
  let taken = Math.max(0, drop)
  if (used > 0) {
    const blows = foeBlows(before, after)
    const hit = num(before.foeHit) * (blows || 0)
    const fits = blows !== null && hit >= drop + used && hit <= drop + used * POTION_HEAL
    taken = fits ? hit : Math.max(0, drop + used * POTION_HEAL)
    events.push({ who: 'potion', amount: Math.max(0, taken - drop) })
  }
  if (dealt > 0) {
    events.push({ who: 'hero', amount: dealt, share: dealt / Math.max(1, num(before.foeMaxhp, 1)) })
  }
  if (taken > 0) {
    events.push({ who: 'foe', amount: taken, share: taken / Math.max(1, num(before.maxhp, 1)) })
  }
  if (!events.length) {
    const far = num(before.dist) > num(before.reach, 1)
    events.push({ who: far ? 'advance' : 'recharge' })
  }
  return events
}

/**
 * Lo que paso entre dos lecturas, leido del registro con datos de la pelea (L1:
 * cada linea con type, by y amount, lib/world.js event). Las lineas de un turno
 * son las de numero (n) mayor que before.logged. null si no se puede leer asi
 * (L1 apagado, una pelea vieja o lineas que ya no estan): entonces se cuenta
 * por las vidas. El golpe que mata se cuenta hasta la vida que le quedaba. Con un
 * companero (L9) sus golpes van como `who: 'ally'`, con el tick en que pego, y los
 * del monstruo que se lleva el, con `target: 'ally'`: no bajan la vida del heroe.
 * @param {object} before
 * @param {object} after
 * @returns {object[]|null}
 */
export function loggedEvents(before, after) {
  if (!before || !after || !Array.isArray(after.log)) return null
  const from = Number(before.logged)
  const to = Number(after.logged)
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null
  const fresh = after.log.filter((line) => line && num(line.n) > from)
  // Si se cortaron lineas del medio, o ninguna trae datos, no se adivina.
  if (fresh.length < to - from) return null
  if (fresh.length && !fresh.some((line) => line.type)) return null
  const events = []
  let foeHp = num(before.foeHp)
  let hp = num(before.hp)
  const mate = before.ally || null
  let mateHp = mate ? num(mate.hp) : 0
  for (const line of fresh) {
    const amount = Math.max(0, num(line.amount))
    if (line.type === 'hit' && line.by === 'hero') {
      const dealt = Math.min(amount, Math.max(0, foeHp))
      foeHp -= dealt
      if (dealt > 0) {
        const share = dealt / Math.max(1, num(before.foeMaxhp, 1))
        events.push({ who: 'hero', amount: dealt, share })
      }
    } else if (line.type === 'hit' && line.by === 'ally') {
      const dealt = Math.min(amount, Math.max(0, foeHp))
      foeHp -= dealt
      if (dealt > 0) {
        const share = dealt / Math.max(1, num(before.foeMaxhp, 1))
        events.push({ who: 'ally', amount: dealt, share, tick: num(line.tick) })
      }
    } else if (line.type === 'hit' && line.by === 'foe' && line.target === 'ally') {
      const taken = Math.min(amount, Math.max(0, mateHp))
      mateHp -= taken
      const share = taken / Math.max(1, num(mate && mate.maxhp, 1))
      if (taken > 0) events.push({ who: 'foe', target: 'ally', amount: taken, share })
    } else if (line.type === 'hit' && line.by === 'foe') {
      const taken = Math.min(amount, Math.max(0, hp))
      hp -= taken
      const event = { who: 'foe', amount: taken, share: taken / Math.max(1, num(before.maxhp, 1)) }
      if (num(line.blocked) > 0) event.blocked = num(line.blocked)
      if (line.parting) event.parting = true
      if (taken > 0) events.push(event)
    } else if (line.type === 'potion' || (line.type === 'skill' && line.id === 'wind')) {
      // El segundo aliento (L8) cura como una pocion, pero no es una: lleva
      // wind para que la pagina no lo festeje ni lo comente como tal.
      hp += amount
      events.push(
        line.type === 'potion' ? { who: 'potion', amount } : { who: 'potion', amount, wind: true }
      )
    } else if (line.type === 'guard') {
      events.push({ who: 'guard' })
    } else if (line.type === 'retreat') {
      events.push({ who: 'retreat', clean: !!line.clean })
    }
  }
  if (!events.some((event) => event.who !== 'guard' && event.who !== 'ally')) {
    const far = num(before.dist) > num(before.reach, 1)
    events.push({ who: far ? 'advance' : 'recharge' })
  }
  return events
}

/**
 * Cuantos turnos faltan para que el heroe pegue y por que. state es 'attack'
 * (pega con el proximo turno), 'recharge' (el arma se recarga: n turnos) o
 * 'wait' (el monstruo esta fuera de alcance: n turnos, estimado por las
 * velocidades de los dos).
 * @param {object|null} fight fightOf
 * @returns {{ state: string, n: number }|null}
 */
export function readout(fight) {
  if (!fight) return null
  const turn = Math.max(1, num(fight.turn, TURN_TICKS))
  const dist = num(fight.dist)
  const reach = num(fight.reach, 1)
  // El tick en que el heroe pega: el arma lista (heroCd en 0) y el monstruo a
  // su alcance. En cada tick primero baja la recarga y despues se mide.
  const cd = Math.max(0, num(fight.heroCd))
  const gap = dist - reach
  let closeTicks = 0
  if (gap > 0) {
    const closing = num(fight.speed) + (dist > num(fight.foeReach, 1) ? num(fight.foeSpeed) : 0)
    closeTicks = closing > 0 ? Math.ceil(gap / closing) + 1 : Infinity
  }
  const ticks = Math.max(cd, closeTicks)
  const state = closeTicks > cd ? 'wait' : 'recharge'
  if (fight.untilBlow) return blowReadout(fight, ticks, turn, state)
  if (ticks <= turn) return { state: 'attack', n: 1 }
  const n = Number.isFinite(ticks) ? Math.ceil(ticks / turn) : 9
  return { state, n: Math.min(9, n) }
}

// L3: cada turno corre hasta el primer golpe (o el tope, turn). El heroe pega
// en este turno si su golpe llega antes o junto con el del monstruo (en un tick
// pega primero el heroe). Si no, cuenta los turnos que terminan en un golpe del
// monstruo o en el tope antes del suyo.
function blowReadout(fight, ticks, turn, state) {
  const strike = Math.max(1, ticks)
  if (!Number.isFinite(strike)) return { state, n: 9 }
  const foeCdMax = Math.max(1, num(fight.foeCdMax, 1))
  let foe = foeFirst(fight)
  let start = 0
  let n = 1
  while (n < 9) {
    if (strike <= start + turn && strike <= foe) break
    if (foe <= start + turn && foe < strike) {
      start = foe
      foe += foeCdMax
    } else start += turn
    n++
  }
  return n === 1 ? { state: 'attack', n: 1 } : { state, n }
}

// El tick (desde ahora, 1 el proximo) en que pega el monstruo, estimado: con su
// recarga si ya alcanza al heroe, o cuando llegue caminando.
function foeFirst(fight) {
  const cd = Math.max(1, num(fight.foeCd))
  // L9: el golpe es para el companero, que esta a su alcance: no espera al heroe.
  if (fight.target === 'ally') return cd
  const gap = num(fight.dist) - num(fight.foeReach, 1)
  if (gap <= 0) return cd
  const near = num(fight.dist) > num(fight.reach, 1) ? num(fight.speed) : 0
  const closing = num(fight.foeSpeed) + near
  if (!(closing > 0)) return Infinity
  return Math.max(cd, Math.ceil(gap / closing) + 1)
}

/** Lo cargado de una recarga, de 0 (recien pego) a 1 (lista). */
export function charge(left, max) {
  const total = num(max)
  if (total <= 0) return 1
  return Math.max(0, Math.min(1, 1 - num(left) / total))
}

// Lo minimo entre dos golpes que la pagina muestra, en segundos: dos golpes del
// mismo tick (el heroe y el monstruo) se ven uno detras del otro.
export const IMPACT_GAP = 0.22

/**
 * La barra de carga durante un turno (L3): de `from` a `to` entre `start` y
 * `end` (segundos de la pelea). Si el dueno pego al final del turno, la barra
 * llega llena y cae a `after` (lo que quedo despues del golpe).
 * @param {number} from
 * @param {number} to
 * @param {number} start
 * @param {number} end
 * @param {number|null} [after]
 * @returns {{ from: number, to: number, start: number, end: number, after: number|null }}
 */
export function chargeLine(from, to, start, end, after = null) {
  return { from: num(from), to: num(to), start: num(start), end: num(end), after }
}

/** Lo cargado de una chargeLine en un momento. */
export function chargeAt(line, time) {
  if (!line) return 1
  if (time >= line.end) return line.after === null ? line.to : line.after
  const span = Math.max(1e-3, line.end - line.start)
  const k = Math.max(0, Math.min(1, (time - line.start) / span))
  return line.from + (line.to - line.from) * k
}

/**
 * Las dos barras de un turno: la del heroe y la del monstruo, de lo que habia
 * antes (fightOf) a lo que quedo, llenandose de `start` a `end`. La que pego
 * en el turno llega llena al golpe y cae a lo que quedo.
 * @param {object} before fightOf de antes
 * @param {object} after fightOf de despues
 * @param {object[]} events turnEvents
 * @param {number} start
 * @param {number} end
 * @returns {{ hero: object, foe: object }}
 */
export function turnCharges(before, after, events, start, end) {
  const line = (cd, max, cdAfter, maxAfter, struck) => {
    const from = charge(cd, max)
    const left = charge(cdAfter, maxAfter)
    return struck ? chargeLine(from, 1, start, end, left) : chargeLine(from, left, start, end)
  }
  const hero = events.some((event) => event.who === 'hero')
  const foe = events.some((event) => event.who === 'foe')
  return {
    hero: line(before.heroCd, before.heroCdMax, after.heroCd, after.heroCdMax, hero),
    foe: line(before.foeCd, before.foeCdMax, after.foeCd, after.foeCdMax, foe)
  }
}

/**
 * Como se arma una barra de carga con dos sprites de three.js (el marco y el
 * relleno), en metros: el ancho y el alto de cada uno y su `center` (el punto
 * del sprite que cae en su posicion). El sprite se corre en pantalla, asi que
 * con el mismo punto de apoyo el relleno arranca en el borde izquierdo del
 * marco y crece hacia la derecha, y `drop` baja la barra (1 = justo debajo).
 * @param {number} k lo cargado, de 0 a 1
 * @param {{ width?: number, height?: number, pad?: number, drop?: number }} [size]
 */
export function barLayout(k, { width = 1.1, height = 0.11, pad = 0.035, drop = 1.4 } = {}) {
  const frame = { w: width + pad * 2, h: height + pad * 2, cx: 0.5, cy: drop }
  const fill = Math.max(0.001, Math.min(1, num(k)))
  // El medio del marco queda (0.5 - drop) * alto del marco sobre el punto.
  const middle = (0.5 - frame.cy) * frame.h
  return {
    frame,
    fill: { w: width * fill, h: height, cx: 0.5 / fill, cy: 0.5 - middle / height }
  }
}

// La pausa del golpe en milisegundos: 60 un rasguno, 90 un golpe, 140 uno
// grande (la parte de la vida del que lo recibe).
export function hitStopMs(share) {
  const s = num(share)
  if (s >= 0.25) return 140
  if (s >= 0.1) return 90
  return 60
}

// El temblor de la camara (el mismo que el del Coloso, que va de 0,35 a 1).
export function shakeOf(share) {
  return Math.min(0.55, 0.08 + Math.max(0, num(share)) * 1.1)
}

// El tamano del numero de dano, 1 el de siempre.
export function numberScale(share) {
  return Math.max(0.85, Math.min(1.8, 0.85 + Math.max(0, num(share)) * 2.4))
}

/**
 * Un cartel de la pelea (el dano, +pocion, +segundo aliento) en la pantalla de
 * un telefono: con la camara cerca en tercera persona el sprite (en metros)
 * sale mas grande que la pantalla y cortado en los bordes. Devuelve la escala
 * (1 o menos), el centro en pantalla (px CSS) para que entre en la zona segura y
 * la mitad de su ancho y de su alto (halfW, halfH).
 *  - w, h: el cartel en metros, al tamano de siempre (sin el de un golpe fuerte);
 *  - size: el tamano del golpe (numberScale) por el salto de la animacion: lo
 *    grande sigue mas grande que lo chico;
 *  - depth: la distancia a la camara a lo largo de su vista; fov: el vertical;
 *  - width, height: la pantalla; x, y: el centro proyectado del cartel;
 *  - safe: { top, right, bottom, left } la muesca y la barra de inicio;
 *  - under: { left, right, bottom } el globo del que habla: un cartel que se
 *    mete debajo queda pegado a su borde de abajo, a la vista;
 *  - cap: el alto maximo del cartel de siempre, en partes del lado corto;
 *  - wide: el ancho maximo, en partes del ancho libre; margin: el aire al borde.
 */
export function fitLabel({
  w,
  h,
  size = 1,
  depth,
  fov,
  width,
  height,
  x,
  y,
  safe = {},
  under = null,
  cap = 0.1,
  wide = 0.62,
  margin = 6
}) {
  const top = Math.max(0, num(safe.top))
  const right = Math.max(0, num(safe.right))
  const bottom = Math.max(0, num(safe.bottom))
  const left = Math.max(0, num(safe.left))
  const W = Math.max(1, num(width))
  const H = Math.max(1, num(height))
  const grow = Math.max(0.01, num(size) || 1)
  const far = Math.max(0.05, num(depth))
  // Los pixeles por metro a esa distancia.
  const perMeter = H / (2 * far * Math.tan(((num(fov) || 50) * Math.PI) / 360))
  const baseW = Math.max(0.001, num(w)) * perMeter
  const baseH = Math.max(0.001, num(h)) * perMeter
  const freeW = Math.max(1, W - left - right - 2 * margin)
  const freeH = Math.max(1, H - top - bottom - 2 * margin)
  // El de siempre no pasa del tope; uno grande tampoco pasa de la zona libre.
  let scale = Math.min(1, (cap * Math.min(W, H)) / baseH, (wide * freeW) / baseW)
  scale = Math.min(scale, freeW / (baseW * grow), freeH / (baseH * grow))
  const halfW = (baseW * grow * scale) / 2
  const halfH = (baseH * grow * scale) / 2
  const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)))
  const atX = clamp(num(x), left + margin + halfW, W - right - margin - halfW)
  let roof = top
  if (under && atX + halfW > num(under.left) && atX - halfW < num(under.right)) {
    roof = Math.max(top, num(under.bottom))
  }
  return {
    scale,
    x: atX,
    y: clamp(num(y), roof + margin + halfH, H - bottom - margin - halfH),
    halfW,
    halfH
  }
}

/**
 * Cuanto baja un cartel (px) para no quedar encima de los que ya estan: el oro y
 * la experiencia de una pelea ganada, o dos golpes seguidos frenados por el
 * globo. `shift` es lo que ya habia bajado: no vuelve a subir, asi no salta
 * cuando el de arriba se apaga. Las letras ocupan un poco menos que el cartel
 * (`ink`).
 */
export function stackLabel(label, placed, shift = 0, ink = 0.7) {
  let down = Math.max(0, num(shift))
  for (const other of placed) {
    const wide = (label.halfW + other.halfW) * ink
    const tall = (label.halfH + other.halfH) * ink
    const gap = label.y + down - other.y
    if (Math.abs(label.x - other.x) < wide && Math.abs(gap) < tall) down += tall - gap
  }
  return down
}

/**
 * Donde va el globo del monstruo en la pelea: debajo de su barra de vida, lo
 * mas cerca posible de la columna del monstruo y sin tapar la ficha, el
 * minimapa ni la ayuda. Encima de su cabeza tapaba los numeros del dano.
 *  - w, h: el globo; x: la columna del monstruo (px CSS);
 *  - width, height: la ventana; top: desde donde se busca lugar hacia abajo;
 *  - boxes: [{ left, top, right, bottom }] lo que no se tapa;
 *  - gap: el aire alrededor; deepest: hasta que parte de la ventana puede bajar.
 * Devuelve { left, top } o null si no hay lugar arriba.
 */
export function dockBubble({
  w,
  h,
  x,
  width,
  height,
  top = 0,
  boxes = [],
  gap = 6,
  deepest = 0.45
}) {
  const wide = Math.max(1, num(w))
  const tall = Math.max(1, num(h))
  const W = Math.max(1, num(width))
  const want = num(x) - wide / 2
  // Los renglones que se prueban: el primero y debajo de cada cosa.
  const tops = [num(top), ...boxes.map((box) => num(box.bottom) + gap)]
    .filter((at) => at >= num(top) && at + tall <= num(height) * deepest)
    .sort((a, b) => a - b)
  for (const at of tops) {
    const row = boxes.filter((box) => box.top < at + tall + gap && box.bottom + gap > at)
    // Los lugares del renglon: el de la columna del monstruo y pegado a cada
    // costado de lo que hay en el renglon.
    const spots = [want, ...row.flatMap((box) => [box.left - gap - wide, box.right + gap])]
      .map((left) => Math.max(gap, Math.min(W - wide - gap, left)))
      .filter((left) =>
        row.every((box) => left + wide + gap <= box.left + 0.5 || left >= box.right + gap - 0.5)
      )
      .sort((a, b) => Math.abs(a - want) - Math.abs(b - want))
    if (spots.length) return { left: spots[0], top: at }
  }
  return null
}

/**
 * La pausa del golpe: kick(ms, now) la empieza (o la alarga), scale(now) es la
 * velocidad del reloj de la pelea (casi parado durante la pausa, 1 despues).
 * now en segundos.
 */
export class HitStop {
  constructor({ slow = 0.06 } = {}) {
    this.slow = slow
    this.until = -Infinity
  }

  kick(ms, now) {
    this.until = Math.max(this.until, now + Math.max(0, num(ms)) / 1000)
  }

  scale(now) {
    return now < this.until ? this.slow : 1
  }
}

/**
 * Si un paso (dx, dy) va hacia el monstruo que esta en (fx, fy) desde (hx, hy):
 * mas de la mitad del paso en su direccion. Los pasos hacia atras o de costado
 * no atacan. Sin posicion conocida, cualquier paso vale (como en el juego).
 */
export function towardFoe(dx, dy, hero, foe) {
  if (!dx && !dy) return false
  if (!hero || !foe) return true
  const vx = num(foe.x) - num(hero.x)
  const vy = num(foe.y) - num(hero.y)
  const length = Math.hypot(vx, vy) * Math.hypot(dx, dy)
  if (!length) return true
  return (vx * dx + vy * dy) / length > 0.5
}

/**
 * Los monstruos que estan por tocar al heroe (celdas de distancia, como el
 * hitbox de lib/field.js), el mas cerca primero: para el aro rojo antes del
 * contacto. Fuera de `radius` no van.
 */
export function nearFoes(foes, at, radius = 3, limit = 3) {
  if (!Array.isArray(foes) || !at) return []
  const list = []
  for (const foe of foes) {
    const d = Math.max(Math.abs(num(foe.x) - num(at.x)), Math.abs(num(foe.y) - num(at.y)))
    if (d <= radius) list.push({ id: foe.id, d })
  }
  list.sort((a, b) => a.d - b.d)
  return list.slice(0, limit)
}

// Los clips de un modelo con esqueleto de Tripo, por lo que hacen. Tripo los
// llama idle, walk y slash, o 'preset:quadruped:walk' en uno de cuatro patas;
// otros paquetes traen Run, Attack01 o Bite. Se mira la ultima parte del nombre.
const CLIP_ROLES = {
  idle: /idle|stand|wait|breath|rest/,
  walk: /walk|run|march|move|locomot|trot|gallop|crawl/,
  attack: /slash|attack|strike|swing|bite|punch|stab|smash|claw|shoot|cast|hit/
}
// Sin un clip quieto, el de caminar hace de quieto a esta velocidad: respira
// en el lugar en vez de marchar.
export const IDLE_FROM_WALK = 0.35

/**
 * Que clip va para cada cosa que hace un monstruo en la pelea: idle (espera),
 * walk (se mueve) y attack (pega). Si falta uno se usa el mas parecido: sin
 * idle va walk mas lento (idleSpeed), sin walk va idle, sin ataque va walk o
 * idle, y si ninguno se reconoce, el primero.
 * @param {(string|{ name: string })[]} clips los clips o sus nombres
 * @returns {{ idle: number, walk: number, attack: number, idleSpeed: number }}
 *   el indice de cada uno en clips (-1 si no hay ninguno)
 */
export function clipRoles(clips) {
  const names = (Array.isArray(clips) ? clips : []).map((clip) =>
    String((clip && typeof clip === 'object' ? clip.name : clip) || '')
      .toLowerCase()
      .split(/[:|/]/)
      .pop()
  )
  const find = (role) => names.findIndex((name) => CLIP_ROLES[role].test(name))
  const found = { idle: find('idle'), walk: find('walk'), attack: find('attack') }
  const first = names.length ? 0 : -1
  const pick = (...options) => {
    for (const index of options) if (index >= 0) return index
    return first
  }
  return {
    idle: pick(found.idle, found.walk),
    walk: pick(found.walk, found.idle),
    attack: pick(found.attack, found.walk, found.idle),
    idleSpeed: found.idle < 0 && found.walk >= 0 ? IDLE_FROM_WALK : 1
  }
}

/**
 * Que hace ahora una figura con esqueleto en la pelea: 'attack' mientras dura
 * su ataque (lunge, cuando empezo), 'walk' si va de una celda a otra e 'idle'
 * si espera. Un monstruo que cae no anima (null): queda en el ultimo cuadro y
 * se tumba entero, con su mezclador parado.
 * @param {{ time: number, lunge: number, moving: boolean, dying: number, attackFor?: number }} now
 * @returns {'idle'|'walk'|'attack'|null}
 */
export function figureAction({ time, lunge, moving, dying, attackFor = 0.7 }) {
  if (num(dying, -1) >= 0 && num(time) >= num(dying)) return null
  const since = num(time) - num(lunge, -Infinity)
  if (since >= 0 && since < attackFor) return 'attack'
  return moving ? 'walk' : 'idle'
}

/**
 * Los enemigos del reino con cuerpo propio (scripts/personajes/enemigos.mjs y bichos.mjs):
 * lo que miden en metros con cuernos y todo y, el que no va a la de siempre, a que altura
 * vuela. Su GLB viene de 1 de alto, parado en el piso y mirando hacia +z.
 */
export const FOE_BODIES = {
  mosquito: { height: 1.35, hover: 0.45 },
  slime: { height: 1.05 },
  golem: { height: 2.5 },
  espectro: { height: 2.1 },
  skeleton: { height: 2.05 },
  skeleton_knight: { height: 2.2 },
  skeleton_archer: { height: 2.1 },
  skeleton_elite: { height: 2.45 },
  skeleton_king: { height: 2.95 },
  barbarian_raider: { height: 2.15 },
  barbarian_thrower: { height: 2.0 },
  barbarian_chief: { height: 2.6 }
}

/**
 * Los clips de un enemigo de cuerpo propio (scripts/personajes/enemigos.mjs), que los trae
 * con su nombre: Guard, Attack y Attack_2, Hit y Fall. Los de otros modelos no: ahi va
 * clipRoles.
 * @param {{ name: string, duration?: number }[]} clips
 * @param {{ lands?: number[] }} runa lo que trae su GLB: cuando cae cada golpe, en segundos
 * @returns {{ guard: number, blows: { index: number, lands: number }[], hit: number, fall: number }|null}
 */
export function foeClips(clips, runa) {
  const names = (Array.isArray(clips) ? clips : []).map((clip) => String((clip && clip.name) || ''))
  const guard = names.indexOf('Guard')
  const lands = (runa && runa.lands) || []
  const blows = ['Attack', 'Attack_2']
    .map((name, n) => ({ index: names.indexOf(name), lands: num(lands[n], 0.3) }))
    .filter((blow) => blow.index >= 0)
  if (guard < 0 || !blows.length) return null
  return { guard, blows, hit: names.indexOf('Hit'), fall: names.indexOf('Fall') }
}

/**
 * Cuando arranca un golpe para que caiga a la hora `at`: desde que momento de su clip, si ya
 * es tarde para hacerlo entero. null si todavia falta. Nunca se ve menos de BLOW_LEAST antes
 * de que caiga.
 */
export const BLOW_LEAST = 0.1
export function blowStart(time, at, lands) {
  const left = num(at) - num(time)
  if (left > lands) return null
  return Math.max(0, Math.min(lands - BLOW_LEAST, lands - left))
}

/**
 * Cuantas figuras con esqueleto puede tener la multitud a la vez: cada una
 * lleva su mezclador y sus huesos, y un telefono no da para muchas. Las demas
 * quedan con el doble de siempre (una malla por tipo).
 * @param {{ touch?: boolean, memory?: number }} device
 */
export function figureCap({ touch = false, memory = 0 } = {}) {
  if (memory > 0 && memory <= 2) return 4
  return touch ? 6 : 12
}

/**
 * El alcance del heroe en un duelo, para dibujarlo en el piso alrededor de su
 * celda. El duelo mide la distancia en celdas, la mayor de las dos (lib/duel.js
 * distance), menos las celdas de los cuerpos (gap): el alcance es un rectangulo
 * de (reach + gap) celdas hacia cada lado, hasta el borde de la ultima celda.
 * cx y cz son lo que mide una celda en el mundo. Devuelve { hx, hz, inside }:
 * las mitades del rectangulo y si el rival esta al alcance; null sin duelo.
 */
export function reachBox(arena, cx, cz) {
  if (!arena || !arena.self) return null
  const cells = Math.max(0, num(arena.self.reach)) + Math.max(0, num(arena.gap)) + 0.5
  return {
    hx: cells * num(cx),
    hz: cells * num(cz),
    inside: num(arena.distance) <= num(arena.self.reach)
  }
}

/**
 * Lo que dice el cartel de derrota: el titulo, lo que costo la caida y donde desperto
 * el heroe. `fall` es el lastFall del juego (lib/game.js) y L(en, es) elige el idioma.
 * @param {{ at: string, gold: number, potions: number }} fall
 * @returns {string[]}
 */
export function fallLines(fall, L) {
  const gold = Math.max(0, num(fall && fall.gold))
  const drunk = Math.max(0, num(fall && fall.potions))
  const paid = gold
    ? L(`You lost ${gold} gold`, `Perdiste ${gold} de oro`)
    : L('You kept all your gold', 'No perdiste oro')
  const used = !drunk
    ? ''
    : drunk === 1
      ? L(' and used 1 potion', ' y gastaste 1 pocion')
      : L(` and used ${drunk} potions`, ` y gastaste ${drunk} pociones`)
  const wakes = {
    waystone: L('You wake up by the last waystone.', 'Despertas junto a la ultima piedra de paso.'),
    floor: L('You wake up at the foot of the floor.', 'Despertas al pie del piso.')
  }
  return [
    L('You fell in battle', 'Caiste en combate'),
    paid + used + '.',
    wakes[fall && fall.at] ||
      L('You wake up in the church of your city.', 'Te despertas en la iglesia de tu ciudad.')
  ]
}
