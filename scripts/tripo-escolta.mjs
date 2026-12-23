// Por donde camina el companero contratado en la pagina 3D (companero.js): sigue al
// heroe por donde el paso, un poco atras y al costado, y en la pelea se para donde
// pega sin taparlo. Es solo dibujo: el juego sabe que va con el heroe, no en que
// lugar exacto esta.
//
//  - Todo en metros, sobre el piso (x, z). `free(x, z)` dice si ahi se puede estar.
//  - Sin three.js: .mjs para que las pruebas lo carguen en Bare.

// Cuanto se queda atras por el camino del heroe y cuanto al costado. En un pasillo no
// hay costado: ahi se queda mas atras, asi no lo tapa ni lo pisa.
export const BEHIND = 0.4
export const ASIDE = 1.15
export const NARROW = 1.5
// Mas lejos que esto (cambio de mapa, un viaje) aparece al lado en vez de correr.
export const LOST = 12
// Lo mas cerca que se queda del heroe.
export const PERSONAL = 0.8
// Lo mas rapido que corre, en m/s: un poco mas que el heroe esprintando.
export const FASTEST = 11
// En la pelea va a su lugar a este paso, y desde aca se da por llegado.
const TO_FIGHT = 4.2
const ARRIVED = 0.12
// Lo que tiene que haber entre el y los otros dos, visto desde la camara, para que no
// se tapen; y si se tapan este rato, se corre (hasta REPOSE veces por pelea).
const APART = 0.7
const HIDDEN = 0.5
// La mitad de lo que ocupa, para que entre entero en la pantalla.
const BODY = 0.45
const REPOSE = 2
// Caminando, si queda entre la camara y el heroe este rato, se pasa al otro lado.
const IN_THE_WAY = 0.4
// El que se va camina a este paso.
const LEAVES = 1.5
// Cada cuanto se anota el camino del heroe y cuanto se guarda.
const MARK = 0.12
const KEEP = 6
// Si no puede avanzar en este rato, salta al camino del heroe.
const STUCK = 0.8
// Y en la pelea, si en este rato no se acerco a su lugar, pelea desde donde esta.
const NO_WAY = 0.5

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

/** El punto del camino a `behind` metros del final, y hacia donde iba ahi. */
export function along(path, behind) {
  let left = behind
  for (let i = path.length - 1; i > 0; i--) {
    const [to, from] = [path[i], path[i - 1]]
    const step = dist(to, from)
    if (step >= left && step > 0) {
      const k = left / step
      return {
        x: to.x + (from.x - to.x) * k,
        z: to.z + (from.z - to.z) * k,
        dx: (to.x - from.x) / step,
        dz: (to.z - from.z) / step
      }
    }
    left -= step
  }
  const [first, next] = [path[0], path[1] || path[0]]
  const step = dist(first, next) || 1
  return { x: first.x, z: first.z, dx: (next.x - first.x) / step, dz: (next.z - first.z) / step }
}

// Cuanto se separan dos puntos vistos desde `eye`, en metros a la distancia del mas
// cercano: con menos de lo que mide un cuerpo, uno tapa al otro.
function apart(a, b, eye) {
  const turn = Math.atan2(a.x - eye.x, a.z - eye.z) - Math.atan2(b.x - eye.x, b.z - eye.z)
  const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))
  return off * Math.min(dist(a, eye), dist(b, eye))
}

/**
 * Si desde `eye` (la camara) se lo ve sin que el heroe o el monstruo lo tapen. Con
 * `yaw` y `half` (hacia donde mira y la mitad de su ancho, en radianes), que ademas
 * entre en la pantalla: en un telefono parado sobra poco a los costados.
 */
export function inView(spot, hero, foe, eye) {
  if (!eye) return true
  if (eye.half > 0) {
    const turn = Math.atan2(spot.x - eye.x, spot.z - eye.z) - eye.yaw
    const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))
    if (off > eye.half - BODY / Math.max(1, dist(spot, eye))) return false
  }
  return apart(spot, hero, eye) > APART && apart(spot, foe, eye) > APART
}

/** Si parado ahi queda entre la camara y el heroe. */
export function covers(spot, hero, eye) {
  return !!eye && dist(spot, eye) < dist(hero, eye) && apart(spot, hero, eye) < APART
}

/**
 * Donde se para en la pelea: el que pega de cerca, al costado del monstruo y a la
 * misma distancia que el heroe; el que pega de lejos, atras y al costado del heroe.
 * De los dos lados, el que este libre, se vea y le quede mas cerca.
 * @param {{ x: number, z: number }} from donde esta ahora
 * @param {{ x: number, z: number }} hero
 * @param {{ x: number, z: number }} foe
 * @param {boolean} ranged
 * @param {(x: number, z: number) => boolean} free
 * @param {{ x: number, z: number, yaw?: number, half?: number }|null} [eye] desde donde
 *   se mira (inView)
 * @returns {{ x: number, z: number }}
 */
export function battleSpot(from, hero, foe, ranged, free, eye = null) {
  const [dx, dz] = [hero.x - foe.x, hero.z - foe.z]
  const far = Math.hypot(dx, dz) || 1
  const [ux, uz] = [dx / far, dz / far]
  const spots = []
  if (ranged) {
    for (const [back, side] of [
      [1.1, 1.5],
      [1.5, 1],
      [2, 0.7]
    ]) {
      for (const s of [1, -1]) {
        spots.push({
          x: hero.x + ux * back - uz * side * s,
          z: hero.z + uz * back + ux * side * s
        })
      }
    }
  } else {
    const room = Math.max(1, Math.min(2.2, far))
    for (const turn of [1.25, 0.95, 1.6, 2.1]) {
      for (const s of [1, -1]) {
        const [c, n] = [Math.cos(turn * s), Math.sin(turn * s)]
        spots.push({
          x: foe.x + (ux * c - uz * n) * room,
          z: foe.z + (ux * n + uz * c) * room
        })
      }
    }
  }
  // De a pares: los de adelante de la lista son mejores.
  const open = spots.map((spot) => free(spot.x, spot.z))
  const seen = spots.map((spot, i) => open[i] && inView(spot, hero, foe, eye))
  // Si no hay donde se lo vea bien, al menos que no los tape a ellos.
  const behind = spots.map(
    (spot, i) => open[i] && !covers(spot, hero, eye) && !covers(spot, foe, eye)
  )
  for (const good of eye ? [seen, behind, open] : [open]) {
    for (let i = 0; i < spots.length; i += 2) {
      const pair = [i, i + 1].filter((k) => good[k]).map((k) => spots[k])
      if (pair.length) return pair.sort((a, b) => dist(a, from) - dist(b, from))[0]
    }
  }
  // Sin lugar a los costados: detras del heroe.
  const back = { x: hero.x + ux * 1.3, z: hero.z + uz * 1.3 }
  return free(back.x, back.z) ? back : { x: from.x, z: from.z }
}

export class Escort {
  constructor() {
    this.x = 0
    this.z = 0
    this.yaw = 0
    this.speed = 0
    this.placed = false
    this.path = []
    this.side = 1
    // Cuanto se corre al costado y cuanto se queda atras ahora, sin saltos.
    this.aside = ASIDE
    this.behind = BEHIND
    this.heading = { x: 0, z: 1 }
    this.stuck = 0
    this.spot = null
    this.spotFor = null
    // Lo mas cerca que llego de su lugar en la pelea.
    this.closest = Infinity
    // Cuanto hace que esta tapado en la pelea y cuantas veces se corrio.
    this.hidden = 0
    this.moved = 0
    // Cuanto hace que camina entre la camara y el heroe.
    this.covering = 0
    this.crossing = false
    this.way = null
    this.gone = false
    // A que paso va el heroe, y donde estaba.
    this.pace = 0
    this.last = null
  }

  /**
   * Lo pone al lado del heroe, o en `at` si ya se lo veia cerca.
   * @param {{ x: number, z: number, yaw?: number }} hero
   * @param {(x: number, z: number) => boolean} free
   * @param {{ x: number, z: number }|null} [at]
   */
  place(hero, free, at = null) {
    const yaw = hero.yaw || 0
    let spot = at
    // Atras y a un costado, y si no se puede, donde haya lugar.
    for (const turn of [2.5, -2.5, 1.9, -1.9, Math.PI, 1.2, -1.2, 0.5, -0.5]) {
      if (spot) break
      const x = hero.x + Math.sin(yaw + turn) * 1.2
      const z = hero.z + Math.cos(yaw + turn) * 1.2
      if (free(x, z)) spot = { x, z }
    }
    if (!spot) spot = { x: hero.x - Math.sin(yaw) * 0.6, z: hero.z - Math.cos(yaw) * 0.6 }
    this.x = spot.x
    this.z = spot.z
    this.yaw = Math.atan2(hero.x - spot.x, hero.z - spot.z)
    this.speed = 0
    this.stuck = 0
    this.pace = 0
    this.last = null
    this.placed = true
    this.path = [
      { x: spot.x, z: spot.z },
      { x: hero.x, z: hero.z }
    ]
    this.heading = { x: Math.sin(yaw), z: Math.cos(yaw) }
    const across = (spot.x - hero.x) * Math.cos(yaw) - (spot.z - hero.z) * Math.sin(yaw)
    this.side = across >= 0 ? 1 : -1
  }

  // Anota por donde va el heroe. El ultimo punto es siempre donde esta ahora.
  mark(hero) {
    const [from, now] = this.path.slice(-2)
    now.x = hero.x
    now.z = hero.z
    if (dist(from, now) < MARK) return
    this.path.push({ x: hero.x, z: hero.z })
    let length = 0
    for (let i = this.path.length - 1; i > 0; i--) {
      length += dist(this.path[i], this.path[i - 1])
      if (length < KEEP) continue
      this.path.splice(0, i - 1)
      break
    }
  }

  // Adonde ir caminando con el heroe: su camino, corrido al costado si hay lugar.
  beside(hero, free, dt, eye) {
    const trail = along(this.path, this.behind)
    const ease = Math.min(1, dt * 5)
    this.heading.x += (trail.dx - this.heading.x) * ease
    this.heading.z += (trail.dz - this.heading.z) * ease
    const size = Math.hypot(this.heading.x, this.heading.z)
    const [hx, hz] = size > 0.2 ? [this.heading.x / size, this.heading.z / size] : [0, 1]
    const at = (side, aside) => ({ x: trail.x + hz * side * aside, z: trail.z - hx * side * aside })
    const fits = (side, aside) => {
      const [far, half] = [at(side, aside), at(side, aside / 2)]
      return free(far.x, far.z) && free(half.x, half.z)
    }
    const [here, there] = [at(this.side, ASIDE), at(-this.side, ASIDE)]
    const other = fits(-this.side, ASIDE)
    const swap = other && covers(here, hero, eye) && !covers(there, hero, eye)
    this.covering = swap ? this.covering + dt : 0
    // Decidido a pasarse, termina de cruzar aunque en el medio ya no tape.
    this.crossing = other && (this.crossing || this.covering > IN_THE_WAY)
    let room = fits(this.side, ASIDE) && !this.crossing ? ASIDE : 0
    if (!room && other) {
      // Cambia de lado pasando por atras.
      if (this.aside < 0.15) {
        this.side = -this.side
        this.crossing = false
        this.covering = 0
      }
    } else if (!room && fits(this.side, ASIDE * 0.6)) room = ASIDE * 0.6
    const pace = Math.min(1, dt * 4)
    this.aside += (room - this.aside) * pace
    this.behind += ((room ? BEHIND : NARROW) - this.behind) * pace
    return at(this.side, this.aside)
  }

  /**
   * Un cuadro. `foe` es el monstruo de la pelea (con `id`) mientras dura; `ranged`,
   * si pega de lejos; `down`, si esta caido (no se mueve); `leaving`, si se va; `eye`,
   * la camara: en la pelea busca que se lo vea y caminando no tapa al heroe; `home`,
   * adonde va el que se va, si se sabe.
   * Deja en x, z, yaw y speed como se ve; `fighting` dice si ya esta en su lugar.
   */
  step(
    dt,
    hero,
    { foe = null, ranged = false, down = false, leaving = false, free, eye = null, home = null }
  ) {
    if (!this.placed || dist(this, hero) > LOST) this.place(hero, free)
    this.mark(hero)
    if (dt > 0) {
      const pace = this.last ? Math.min(FASTEST, dist(hero, this.last) / dt) : 0
      this.pace += (pace - this.pace) * Math.min(1, dt * 6)
      this.last = { x: hero.x, z: hero.z }
    }
    this.fighting = false
    if (down) {
      this.speed = 0
      return
    }
    if (leaving) return this.leave(dt, hero, free, home)
    this.way = null
    this.gone = false
    if (foe) {
      if (this.spotFor !== foe.id || (this.spot && dist(this.spot, foe) > 5)) {
        this.spotFor = foe.id
        this.goTo(battleSpot(this, hero, foe, ranged, free, eye))
        this.hidden = this.moved = 0
      }
      this.hidden = inView(this.spot, hero, foe, eye) ? 0 : this.hidden + dt
      if (this.hidden > HIDDEN && this.moved < REPOSE) {
        // La camara termino de acomodarse y quedo tapado: se corre, si hay adonde.
        const better = battleSpot(this, hero, foe, ranged, free, eye)
        this.hidden = 0
        if (inView(better, hero, foe, eye)) {
          this.goTo(better)
          this.moved++
        }
      }
      const left = this.walk(dt, this.spot, TO_FIGHT, free, ARRIVED)
      this.fighting = left <= ARRIVED * 2
      // Una columna en el medio: el lugar esta libre, pero no se llega derecho.
      if (left < this.closest - 0.02) {
        this.closest = left
        this.stuck = 0
      } else if (!this.fighting) this.stuck += dt
      if (this.stuck > NO_WAY) this.goTo({ x: this.x, z: this.z })
      // Llegado, y casi: de frente al monstruo.
      if (left < 0.6) this.face(foe, dt, 9)
      // Despues de la pelea el camino empieza donde quedo.
      this.path = [
        { x: this.x, z: this.z },
        { x: hero.x, z: hero.z }
      ]
      return
    }
    this.spot = this.spotFor = null
    const want = this.beside(hero, free, dt, eye)
    // Va al paso del heroe; si quedo lejos corre, y al llegar frena de a poco.
    const gap = dist(this, want)
    // Con el heroe andando no se da por llegado: iria a los tirones.
    const near = this.pace > 0.2 ? 0.002 : 0.06
    this.walk(dt, want, Math.min(FASTEST, this.pace + gap * 4.5), free, near)
    this.giveWay(hero, free)
    if (gap > 2.5 && this.speed < 0.2) this.stuck += dt
    else this.stuck = 0
    if (this.stuck > STUCK) {
      const trail = along(this.path, NARROW)
      this.x = trail.x
      this.z = trail.z
      this.stuck = 0
    }
    if (this.speed < 0.15 && typeof hero.yaw === 'number') {
      this.turn(hero.yaw, dt, 2.2)
    }
  }

  goTo(spot) {
    this.spot = spot
    this.closest = Infinity
    this.stuck = 0
  }

  // Camina hacia un punto; si hay algo en el medio, lo bordea por el eje libre, sin
  // pasarse de largo.
  // Devuelve cuanto le falta.
  walk(dt, to, speed, free, near) {
    const left = dist(this, to)
    if (left <= near || dt <= 0) {
      this.speed = 0
      return left
    }
    const step = Math.min(left, speed * dt)
    const [ux, uz] = [(to.x - this.x) / left, (to.z - this.z) / left]
    const tries = [
      [ux, uz, step],
      [Math.sign(ux), 0, Math.min(step, Math.abs(to.x - this.x))],
      [0, Math.sign(uz), Math.min(step, Math.abs(to.z - this.z))]
    ]
    const boxed = !free(this.x, this.z)
    for (const [dx, dz, far] of tries) {
      if ((!dx && !dz) || far < 0.001) continue
      const [x, z] = [this.x + dx * far, this.z + dz * far]
      if (!boxed && !free(x, z)) continue
      this.x = x
      this.z = z
      // El paso que se ve, sin saltos de un cuadro a otro.
      this.speed += (far / dt - this.speed) * Math.min(1, dt * 14)
      if (this.speed > 0.15) this.turn(Math.atan2(dx, dz), dt, 9)
      return dist(this, to)
    }
    this.speed = 0
    return left
  }

  // El heroe que se da vuelta le pasa por al lado, no por adentro.
  giveWay(hero, free) {
    const d = dist(this, hero)
    if (d >= PERSONAL) return
    const [ux, uz] = d > 0.05 ? [(this.x - hero.x) / d, (this.z - hero.z) / d] : [1, 0]
    const x = hero.x + ux * PERSONAL
    const z = hero.z + uz * PERSONAL
    if (!free(x, z)) return
    this.x = x
    this.z = z
  }

  // El contrato termino: se va derecho para un lado libre, lejos del heroe, o hasta
  // `home`, el lugar donde sigue con lo suyo. `gone` dice que ya llego.
  leave(dt, hero, free, home) {
    if (home) {
      const pace = Math.max(LEAVES, dist(this, home) * 0.8)
      this.gone = this.walk(dt, home, pace, free, ARRIVED) <= ARRIVED
      if (!this.gone) this.giveWay(hero, free)
      return
    }
    if (!this.way) {
      const away = Math.atan2(this.x - hero.x, this.z - hero.z)
      const open = (yaw) => {
        for (let r = 0.5; r <= 4; r += 0.5) {
          if (!free(this.x + Math.sin(yaw) * r, this.z + Math.cos(yaw) * r)) return r
        }
        return 5
      }
      const ways = [0, 0.7, -0.7, 1.4, -1.4].map((turn) => ({
        yaw: away + turn,
        r: open(away + turn)
      }))
      this.way = ways.sort((a, b) => b.r - a.r)[0]
    }
    const { yaw } = this.way
    this.walk(
      dt,
      { x: this.x + Math.sin(yaw) * 2, z: this.z + Math.cos(yaw) * 2 },
      LEAVES,
      free,
      0.06
    )
  }

  face(to, dt, rate) {
    this.turn(Math.atan2(to.x - this.x, to.z - this.z), dt, rate)
  }

  turn(yaw, dt, rate) {
    const delta = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw))
    this.yaw += delta * Math.min(1, dt * rate)
  }
}
