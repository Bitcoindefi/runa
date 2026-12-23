'use strict'

// Por donde camina el companero en la pagina 3D (scripts/tripo-escolta.mjs).

const { test } = require('brittle')
const {
  Escort,
  battleSpot,
  covers,
  inView,
  along,
  BEHIND,
  PERSONAL,
  LOST,
  NARROW
} = require('../scripts/tripo-escolta.mjs')

const open = () => true
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// El heroe camina `seconds` a `speed` m/s hacia (dx, dz); `each` mira cada cuadro.
function walk(escort, hero, [dx, dz], speed, seconds, free = open, each = () => {}) {
  const dt = 1 / 60
  for (let t = 0; t < seconds; t += dt) {
    hero.x += dx * speed * dt
    hero.z += dz * speed * dt
    if (dx || dz) hero.yaw = Math.atan2(dx, dz)
    escort.step(dt, hero, { free })
    each(dt)
  }
}

test('escolta: along camina el camino hacia atras', (t) => {
  const path = [
    { x: 0, z: 0 },
    { x: 0, z: 2 },
    { x: 3, z: 2 }
  ]
  t.alike(along(path, 1), { x: 2, z: 2, dx: 1, dz: 0 })
  t.alike(along(path, 4), { x: 0, z: 1, dx: 0, dz: 1 })
  t.alike(along(path, 99), { x: 0, z: 0, dx: 0, dz: 1 }, 'mas corto que lo pedido: el principio')
})

test('escolta: camina al costado y un paso atras, sin saltos ni pisar al heroe', (t) => {
  for (const speed of [1.4, 3.4, 6.5]) {
    const escort = new Escort()
    const hero = { x: 0, z: 0, yaw: 0 }
    let jump = 0
    let close = Infinity
    let last = null
    walk(escort, hero, [0, 1], speed, 4, open, () => {
      if (last) jump = Math.max(jump, gap(escort, last))
      last = { x: escort.x, z: escort.z }
      close = Math.min(close, gap(escort, hero))
    })
    const behind = hero.z - escort.z
    t.ok(behind > 0.2 && behind < 1, `${speed} m/s: ${behind.toFixed(2)} m atras`)
    t.ok(Math.abs(escort.x - hero.x) > 0.8, 'al costado, no entre la camara y el heroe')
    t.ok(jump < 0.2, `el paso mas largo de un cuadro: ${jump.toFixed(3)}`)
    t.ok(close >= PERSONAL - 1e-6)
    t.ok(Math.abs(escort.speed - speed) < 0.6, `a su paso: ${escort.speed.toFixed(2)}`)
    walk(escort, hero, [0, 0], 0, 2)
    t.is(escort.speed, 0, 'el heroe para y el tambien')
  }
})

test('escolta: el heroe se da vuelta y no lo atraviesa', (t) => {
  const escort = new Escort()
  const hero = { x: 0, z: 0, yaw: 0 }
  walk(escort, hero, [0, 1], 3.4, 3)
  let close = Infinity
  walk(escort, hero, [0, -1], 3.4, 3, open, () => (close = Math.min(close, gap(escort, hero))))
  t.ok(close >= PERSONAL - 1e-6, close.toFixed(2))
  t.ok(escort.z > hero.z, 'y vuelve a quedar atras')
})

test('escolta: en un pasillo va en fila, y nunca pisa la pared', (t) => {
  // Un pasillo de 1 m que dobla a la derecha.
  const free = (x, z) =>
    (x > -0.5 && x < 0.5 && z > -2 && z < 8.5) || (z > 7.5 && z < 8.5 && x > -0.5 && x < 12)
  const escort = new Escort()
  const hero = { x: 0, z: 0, yaw: 0 }
  let walls = 0
  const watch = () => (walls += free(escort.x, escort.z) ? 0 : 1)
  walk(escort, hero, [0, 1], 3.2, 2.5, free, watch)
  t.ok(hero.z - escort.z > NARROW - 0.2, 'en fila, mas atras')
  walk(escort, hero, [1, 0], 3.2, 2.5, free, watch)
  walk(escort, hero, [0, 0], 0, 2, free, watch)
  t.is(walls, 0)
  t.ok(gap(escort, hero) < 2.2, `dobla con el: ${gap(escort, hero).toFixed(2)}`)
})

test('escolta: un viaje lo deja al lado; uno que ya estaba cerca sale de donde estaba', (t) => {
  const escort = new Escort()
  const hero = { x: 0, z: 0, yaw: 0 }
  walk(escort, hero, [0, 1], 3, 1)
  hero.x += LOST * 4
  escort.step(1 / 60, hero, { free: open })
  t.ok(gap(escort, hero) < 2)
  escort.place(hero, open, { x: hero.x + 2, z: hero.z })
  t.is(escort.x, hero.x + 2)
  // Sin lugar libre alrededor tambien queda en algun lado.
  escort.place(hero, () => false)
  t.ok(gap(escort, hero) < 1)
})

test('escolta: en la pelea se para donde pega y mira al monstruo', (t) => {
  const hero = { x: 0, z: 0, yaw: Math.PI / 2 }
  const foe = { id: 7, x: 1.4, z: 0 }
  for (const ranged of [false, true]) {
    const escort = new Escort()
    escort.place(hero, open)
    for (let i = 0; i < 120; i++) escort.step(1 / 60, hero, { foe, ranged, free: open })
    t.ok(escort.fighting, 'llego')
    t.is(escort.speed, 0)
    const away = gap(escort, foe)
    t.ok(ranged ? away > gap(hero, foe) + 0.6 : away < 1.8, `${ranged}: a ${away.toFixed(2)} m`)
    t.ok(gap(escort, hero) > PERSONAL, 'sin tapar al heroe')
    const want = Math.atan2(foe.x - escort.x, foe.z - escort.z)
    t.ok(Math.abs(Math.sin(escort.yaw - want)) < 0.05, 'de frente')
    // Caido no se mueve.
    const [x, z] = [escort.x, escort.z]
    escort.step(1 / 60, hero, { foe, ranged, down: true, free: open })
    t.alike([escort.x, escort.z], [x, z])
  }
})

test('escolta: si una columna no lo deja llegar, pelea desde donde esta', (t) => {
  const hero = { x: 0, z: 0, yaw: Math.PI / 2 }
  const foe = { id: 7, x: 1.4, z: 0 }
  // Sus lugares estan libres, pero en el medio hay una pared larga.
  const free = (x) => x < -0.6 || x > 0.2
  const escort = new Escort()
  escort.place(hero, free, { x: -1.2, z: -0.3 })
  let run = 0
  let walls = 0
  for (let i = 0; i < 240; i++) {
    const [x, z] = [escort.x, escort.z]
    escort.step(1 / 60, hero, { foe, free })
    if (!free(escort.x)) walls++
    if (i > 120) run += Math.hypot(escort.x - x, escort.z - z)
  }
  t.is(walls, 0, 'nunca en la pared')
  t.ok(escort.x < -0.6, 'no la atraveso')
  t.ok(run < 0.01, `quieto, no temblando: ${run.toFixed(3)} m`)
  t.ok(escort.fighting, 'y en guardia')
  t.is(escort.speed, 0)
})

test('escolta: battleSpot elige el lado libre, y sin lados va detras del heroe', (t) => {
  const hero = { x: 0, z: 0 }
  const foe = { x: 1.4, z: 0 }
  const up = battleSpot({ x: -1, z: 0 }, hero, foe, false, (x, z) => z > 0.1)
  t.ok(up.z > 0.1)
  const down = battleSpot({ x: -1, z: 0 }, hero, foe, false, (x, z) => z < -0.1)
  t.ok(down.z < -0.1)
  const hall = battleSpot({ x: -1, z: 0 }, hero, foe, true, (x, z) => Math.abs(z) < 0.2)
  t.ok(hall.x < hero.x - 1 && Math.abs(hall.z) < 0.2)
})

test('escolta: en la pelea busca donde se lo vea, y se corre si la camara lo tapa', (t) => {
  const hero = { x: 0, z: 0, yaw: Math.PI / 2 }
  const foe = { id: 1, x: 1.4, z: 0 }
  let seen = 0
  const eyes = Array.from({ length: 24 }, (_, i) => {
    const turn = (i / 24) * Math.PI * 2
    return { x: 0.7 + Math.sin(turn) * 5, z: Math.cos(turn) * 5 }
  })
  for (const ranged of [false, true]) {
    for (const eye of eyes) {
      const spot = battleSpot({ x: -1, z: 0 }, hero, foe, ranged, open, eye)
      if (inView(spot, hero, foe, eye)) seen++
    }
  }
  t.ok(seen >= 44, seen + ' of 48 camera angles')

  // En una pantalla angosta, ademas, adentro: al costado de los dos no entra.
  const narrow = { x: 0.7, z: -5, yaw: 0, half: 0.28 }
  const inside = battleSpot({ x: -1, z: 0 }, hero, foe, false, open, narrow)
  t.ok(inView(inside, hero, foe, narrow) || inside.z > 0, 'not between the camera and them')
  t.absent(inView({ x: 3, z: 0 }, hero, foe, narrow))
  t.ok(inView({ x: 3, z: 0 }, hero, foe, { ...narrow, half: 0.9 }))

  const escort = new Escort()
  escort.place(hero, open, { x: -1, z: 0.4 })
  const first = battleSpot(escort, hero, foe, false, open)
  // La camara queda justo del otro lado del heroe.
  const eye = { x: hero.x + (hero.x - first.x) * 4, z: hero.z + (hero.z - first.z) * 4 }
  t.absent(inView(first, hero, foe, eye))
  for (let i = 0; i < 20; i++) escort.step(1 / 60, hero, { foe, free: open })
  for (let i = 0; i < 180; i++) escort.step(1 / 60, hero, { foe, free: open, eye })
  t.ok(inView(escort, hero, foe, eye), 'he moved where he can be seen')
  t.ok(escort.fighting && escort.moved === 1, 'once, and he is ready')
})

test('escolta: caminando no queda entre la camara y el heroe', (t) => {
  for (const side of [1, -1]) {
    const escort = new Escort()
    const hero = { x: 0, z: 0, yaw: 0 }
    escort.place(hero, open, { x: side, z: -0.3 })
    const dt = 1 / 60
    let covered = 0
    let jump = 0
    for (let i = 0; i < 360; i++) {
      hero.z += 3.4 * dt
      const before = { x: escort.x, z: escort.z }
      // La camara va a la par, del lado del companero.
      const eye = { x: side * 6, z: hero.z }
      escort.step(dt, hero, { free: open, eye })
      jump = Math.max(jump, gap(before, escort))
      if (i > 120 && covers(escort, hero, eye)) covered++
    }
    t.is(covered, 0)
    t.ok((escort.x - hero.x) * side < -0.8, 'se paso al otro lado')
    t.ok(jump < 0.2, 'caminando: ' + jump.toFixed(3))
  }
  // Con la camara atras, como en tercera persona, se queda de su lado.
  const escort = new Escort()
  const hero = { x: 0, z: 0, yaw: 0 }
  escort.place(hero, open, { x: 1, z: -0.3 })
  for (let i = 0; i < 240; i++) {
    hero.z += 3.4 / 60
    escort.step(1 / 60, hero, { free: open, eye: { x: 0, z: hero.z - 4.5 } })
  }
  t.ok(escort.x > 1)
})

test('escolta: corriendo va a la par, sin quedarse atras', (t) => {
  const escort = new Escort()
  const hero = { x: 0, z: 0, yaw: 0 }
  escort.place(hero, open)
  walk(escort, hero, [0, 1], 9, 1.5)
  let behind = 0
  walk(escort, hero, [0, 1], 9, 1.5, open, () => {
    behind = Math.max(behind, hero.z - escort.z)
  })
  t.ok(behind < BEHIND + 0.4, behind.toFixed(2) + ' m behind at 9 m/s')
})

test('escolta: el que se va vuelve a su ronda, si anda por ahi', (t) => {
  const escort = new Escort()
  const hero = { x: 0, z: 0, yaw: 0 }
  escort.place(hero, open, { x: 1.1, z: -0.4 })
  const home = { x: -1.5, z: 0 }
  let frames = 0
  while (!escort.gone && frames < 240) {
    escort.step(1 / 60, hero, { leaving: true, free: open, home })
    frames++
  }
  t.ok(escort.gone && gap(escort, home) < 0.2, 'llega en ' + (frames / 60).toFixed(1) + ' s')
  t.ok(frames < 180, 'antes de que se borre el globo')
  escort.step(1 / 60, hero, { free: open })
  t.absent(escort.gone)
})

test('escolta: el que termina su contrato se va por donde hay lugar', (t) => {
  const escort = new Escort()
  const hero = { x: 0, z: 0, yaw: 0 }
  // Una pared a dos metros detras del companero.
  escort.place(hero, open, { x: 0, z: -1.2 })
  const free = (x, z) => z > -2.4
  let walls = 0
  for (let i = 0; i < 180; i++) {
    escort.step(1 / 60, hero, { leaving: true, free })
    if (!free(escort.x, escort.z)) walls++
  }
  t.is(walls, 0)
  t.ok(gap(escort, hero) > 3, gap(escort, hero).toFixed(2))
})
