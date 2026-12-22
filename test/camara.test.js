const { test } = require('brittle')
const camara = require('../scripts/tripo-camara.mjs')

const { FOLLOW, wrapAngle, followKind, followStep, steerReference } = camara
const { SHOT, freeBand, talkShot, fightTurn, fightShot, drawnStep } = camara

const near = (a, b, eps = 1e-6) => Math.abs(wrapAngle(a - b)) < eps
// Una de las 8 direcciones del juego, como turnToCamera en la pagina.
const snap = (a) => wrapAngle(Math.round(a / (Math.PI / 4)) * (Math.PI / 4))

// Corre la camara `seconds` segundos a `fps` hacia target, desde yaw quieta.
function run(yaw, target, rate, seconds, fps = 60) {
  let state = { yaw, spin: 0 }
  let most = 0
  let crossed = false
  const start = wrapAngle(yaw - target)
  for (let i = 0; i < seconds * fps; i++) {
    const before = state.yaw
    state = followStep(state.yaw, state.spin, target, 1 / fps, rate)
    most = Math.max(most, Math.abs(wrapAngle(state.yaw - before)) * fps)
    // Pasarse: quedar del otro lado del objetivo.
    const other = Math.sign(wrapAngle(state.yaw - target)) === -Math.sign(start)
    if (other && !near(state.yaw, target, 1e-3)) crossed = true
  }
  return { ...state, most, crossed }
}

test('camara: wrapAngle deja el angulo en [-PI, PI)', (t) => {
  t.ok(near(wrapAngle(3 * Math.PI), -Math.PI))
  t.ok(Math.abs(wrapAngle(Math.PI / 2) - Math.PI / 2) < 1e-12)
  t.ok(Math.abs(wrapAngle(-Math.PI / 2 - 4 * Math.PI) + Math.PI / 2) < 1e-9)
  t.ok(wrapAngle(Math.PI) < Math.PI, 'PI queda como -PI')
})

test('camara: followKind sigue adelante y de costado, no hacia atras', (t) => {
  t.is(followKind(0, -1), 'forward', 'W')
  t.is(followKind(1, -1), 'forward', 'W y D')
  t.is(followKind(-1, -1), 'forward', 'W y A')
  t.is(followKind(1, 0), 'side', 'D')
  t.is(followKind(-1, 0), 'side', 'A')
  t.is(followKind(0, 1), null, 'S no gira la camara')
  t.is(followKind(1, 1), null, 'S y D tampoco')
  t.is(followKind(0, 0), null, 'sin entrada')
  // El joystick: coseno y seno del angulo de pantalla (arriba es -PI/2).
  const stick = (deg) => {
    const a = (deg * Math.PI) / 180
    return followKind(Math.cos(a), Math.sin(a))
  }
  t.is(stick(-90), 'forward', 'pulgar arriba')
  t.is(stick(-30), 'forward', 'arriba y un poco a la derecha')
  t.is(stick(10), 'side', 'casi derecha')
  t.is(stick(90), null, 'pulgar abajo')
  t.is(stick(150), null, 'abajo a la izquierda')
})

test('camara: followStep llega detras sin pasarse y sin pasar el tope', (t) => {
  const fwd = run(0, Math.PI / 2, FOLLOW.forward, 4)
  t.ok(near(fwd.yaw, Math.PI / 2, 0.01), 'llega a 90 grados: ' + fwd.yaw)
  t.absent(fwd.crossed, 'no se pasa del objetivo')
  t.ok(fwd.most <= FOLLOW.most + 1e-9, 'nunca gira mas rapido que el tope: ' + fwd.most)
  t.ok(Math.abs(fwd.spin) < 0.05, 'llega quieta')
  // Arranca suave: el primer cuadro gira mucho menos que el tope.
  const first = followStep(0, 0, Math.PI / 2, 1 / 60, FOLLOW.forward)
  t.ok(first.yaw > 0 && first.yaw < (FOLLOW.most / 60) * 0.5, 'arranca suave: ' + first.yaw)
  // De costado es mas lenta que adelante.
  const side = run(0, Math.PI / 2, FOLLOW.side, 0.5)
  const ahead = run(0, Math.PI / 2, FOLLOW.forward, 0.5)
  t.ok(side.yaw < ahead.yaw, 'de costado gira mas despacio')
})

test('camara: followStep va por el camino corto y no depende de los fps', (t) => {
  // De 170 grados a -170: son 20 grados pasando por PI, no 340.
  const from = (170 * Math.PI) / 180
  const to = (-170 * Math.PI) / 180
  const one = followStep(from, 0, to, 1 / 60, FOLLOW.forward)
  t.ok(wrapAngle(one.yaw - from) > 0, 'gira hacia PI, el lado corto')
  const end = run(from, to, FOLLOW.forward, 3)
  t.ok(near(end.yaw, to, 0.01), 'llega por el lado corto')
  // El mismo segundo a 30 y a 144 cuadros deja la camara casi igual.
  const slow = run(0, 1, FOLLOW.side, 1, 30)
  const fast = run(0, 1, FOLLOW.side, 1, 144)
  t.ok(Math.abs(slow.yaw - fast.yaw) < 0.01, `30 fps ${slow.yaw} y 144 fps ${fast.yaw}`)
})

test('camara: sin objetivo el giro que quedaba se apaga', (t) => {
  let state = { yaw: 0, spin: 1.5 }
  for (let i = 0; i < 60; i++) state = followStep(state.yaw, state.spin, null, 1 / 60, 0)
  t.ok(Math.abs(state.spin) < 0.01, 'en un segundo queda quieta: ' + state.spin)
  t.ok(state.yaw > 0 && state.yaw < 0.4, 'sigue un poco y frena: ' + state.yaw)
  const still = followStep(0.3, 0, null, 1 / 60, 0)
  t.is(still.yaw, 0.3, 'quieta no se mueve')
  t.is(still.spin, 0)
  t.alike(followStep(0.3, 0, 1, 0, FOLLOW.forward), { yaw: 0.3, spin: 0 }, 'dt 0 no hace nada')
})

test('camara: steerReference guarda el rumbo solo con la automatica', (t) => {
  const base = { auto: true, forward: false, hands: false, changed: false }
  t.is(steerReference(1, 2, base), 1, 'de costado se queda con el guardado')
  t.is(steerReference(1, 2, { ...base, forward: true }), 2, 'adelante usa la camara')
  t.is(steerReference(1, 2, { ...base, hands: true }), 2, 'con la mano en la camara tambien')
  t.is(steerReference(1, 2, { ...base, changed: true }), 2, 'una entrada nueva toma la camara')
  t.is(steerReference(1, 2, { ...base, auto: false }), 2, 'libre, como antes: siempre la camara')
  t.is(steerReference(null, 2, base), 2, 'sin nada guardado, la camara')
})

// Sostener la derecha unos segundos con la camara siguiendo. La camara mira
// hacia `view`; su rumbo alrededor del heroe es view + PI. Las teclas se giran
// con el rumbo que devuelve steerReference, como turnToCamera.
function holdRight(latch, seconds = 8, fps = 60) {
  let view = 0.1
  let state = { yaw: view + Math.PI, spin: 0 }
  let latched = null
  let key = null
  let turned = 0
  const headings = new Set()
  for (let i = 0; i < seconds * fps; i++) {
    const ref = latch
      ? steerReference(latched, view, {
          auto: true,
          forward: false,
          hands: false,
          changed: key !== 'right'
        })
      : view
    latched = ref
    key = 'right'
    const heading = snap(ref + Math.PI / 2)
    headings.add(heading.toFixed(6))
    const before = state.yaw
    state = followStep(state.yaw, state.spin, heading + Math.PI, 1 / fps, FOLLOW.side)
    turned += wrapAngle(state.yaw - before)
    view = wrapAngle(state.yaw - Math.PI)
  }
  return { view, turned, headings: headings.size }
}

test('camara: de costado la camara queda detras y el heroe no da vueltas', (t) => {
  const held = holdRight(true)
  t.is(held.headings, 1, 'el heroe va siempre al mismo lado')
  t.ok(near(held.view, snap(0.1 + Math.PI / 2), 0.01), 'la camara queda detras: ' + held.view)
  t.ok(Math.abs(held.turned) < Math.PI / 2 + 0.2, 'giro un cuarto de vuelta, no mas')
  // Sin guardar el rumbo, la tecla gira con la camara: vueltas sin fin.
  const loose = holdRight(false)
  t.ok(Math.abs(loose.turned) > Math.PI, 'sin el rumbo guardado da vueltas: ' + loose.turned)
  t.ok(loose.headings > 2, 'y el heroe cambia de rumbo una y otra vez')
})

// A que altura de la pantalla (0 arriba, 1 abajo) cae un punto a `y` metros del
// piso, parado donde mira la camara.
function screenAt(y, { height, dist, rise, fov }) {
  const up = (y - height) * Math.cos(rise)
  const deep = dist - (y - height) * Math.sin(rise)
  return 0.5 - up / deep / Math.tan((fov * Math.PI) / 360) / 2
}

test('plano: la franja libre es la mas alta de las dos que deja la caja', (t) => {
  t.alike(freeBand(0.72, 0.9), [0.05, 0.72], 'caja abajo (PC)')
  t.alike(freeBand(0.16, 0.42), [0.42, 0.97], 'caja arriba (celular)')
  t.alike(freeBand(0.1, 0.3, 0.7), [0.3, 0.7], 'celular parado: abajo estan los botones')
})

test('plano: en la charla se ven los dos, de costado y dentro de la franja', (t) => {
  for (const [name, fov, aspect, band] of [
    ['PC', 52, 16 / 9, freeBand(0.72, 0.9)],
    ['celular', 52, 844 / 390, freeBand(0.16, 0.42)]
  ]) {
    for (let i = 0; i < 16; i++) {
      const face = wrapAngle((i * Math.PI) / 8)
      const plan = talkShot({ face, azimuth: face + Math.PI, band, fov, aspect })
      // Entre la espalda del heroe y el costado: de ahi se le ve la cara al NPC.
      const side = Math.abs(wrapAngle(plan.azimuth - face - Math.PI))
      t.ok(side > 0.5 && side < 1.6, `${name}: a ${side.toFixed(2)} de la espalda`)
      const head = screenAt(2.4, { ...plan, rise: SHOT.rise, fov })
      const feet = screenAt(0, { ...plan, rise: SHOT.rise, fov })
      t.ok(head > band[0] - 0.02, `${name}: la cabeza entra: ${head.toFixed(2)}`)
      t.ok(feet < band[1] + 0.04, `${name}: los pies entran: ${feet.toFixed(2)}`)
    }
  }
})

test('plano: la charla elige el lado libre y, si da igual, el mas cercano', (t) => {
  const base = { face: 0, azimuth: Math.PI, fov: 52, aspect: 1.78 }
  const right = talkShot({ ...base, solid: (a) => (wrapAngle(a - Math.PI) > 0 ? 3 : 0) })
  t.ok(wrapAngle(right.azimuth - Math.PI) < 0, 'con una pared de un lado va al otro')
  const left = talkShot({ ...base, solid: (a) => (wrapAngle(a - Math.PI) < 0 ? 3 : 0) })
  t.ok(wrapAngle(left.azimuth - Math.PI) > 0, 'y al reves')
  const usual = talkShot(base)
  t.ok(wrapAngle(usual.azimuth - Math.PI) < 0, 'libre: el lado en que se ve la cara del NPC')
  const near = talkShot({ ...base, azimuth: Math.PI + 1.2 })
  t.ok(wrapAngle(near.azimuth - Math.PI) > 0, 'salvo que el otro quede mucho mas a mano')
})

test('plano: en la pelea el monstruo no queda tapado ni tapa', (t) => {
  for (let i = 0; i < 72; i++) {
    const foe = wrapAngle((i * Math.PI) / 36)
    const turn = fightTurn({ foe, azimuth: Math.PI })
    const off = Math.abs(wrapAngle(foe - (Math.PI + turn) - Math.PI))
    if (off < SHOT.least - 1e-6 || off > SHOT.most + 1e-6) t.fail(`rumbo ${foe}: ${off}`)
    if (Math.abs(turn) > Math.PI / 2) t.fail(`rumbo ${foe}: gira de mas ${turn}`)
  }
  t.is(fightTurn({ foe: Math.PI / 2, azimuth: Math.PI }), 0, 'de costado ya se ven: no gira')
  t.is(fightTurn({ foe: 0, azimuth: Math.PI, blocked: () => true }), 0, 'sin lugar no gira')
  const free = fightTurn({ foe: 0, azimuth: Math.PI })
  const other = fightTurn({
    foe: 0,
    azimuth: Math.PI,
    blocked: (a) => Math.sign(wrapAngle(a - Math.PI)) === Math.sign(free)
  })
  t.ok(near(other, -free), 'con una pared de un lado usa el otro')
})

test('plano: en la pelea entran el monstruo y sus numeros, y nunca se acerca', (t) => {
  for (const top of [1.2, 2, 2.6, 3.4]) {
    for (const rise of [0.2, 0.4, 0.8]) {
      const plan = fightShot({ top, dist: 6.7, rise, fov: 52 })
      const tip = screenAt(Math.max(2.3, top) + SHOT.numbers, { ...plan, rise, fov: 52 })
      const feet = screenAt(0, { ...plan, rise, fov: 52 })
      t.ok(tip > 0.08, `alto ${top}: el numero entra: ${tip.toFixed(2)}`)
      t.ok(feet < 0.9, `alto ${top}: los pies entran: ${feet.toFixed(2)}`)
      t.ok(plan.dist >= 6.7, 'no se acerca')
    }
  }
  t.is(fightShot({ top: 2, dist: 15, rise: 0.4, fov: 52 }).dist, 15, 'de lejos queda igual')
})

test('plano: apretar hacia donde se ve el monstruo va hacia el', (t) => {
  // Rumbos del piso: x = sen, y (sur) = cos, como las celdas del mapa.
  const azimuth = 0
  for (let i = 0; i < 72; i++) {
    const foe = wrapAngle((i * Math.PI) / 36 + 0.01)
    const turn = fightTurn({ foe, azimuth })
    // El monstruo como se ve, y la tecla mas cercana a eso con la camara de siempre.
    const seen = snap(foe - turn)
    const [dx, dy] = drawnStep(Math.sin(seen), Math.cos(seen), turn)
    const off = Math.abs(wrapAngle(Math.atan2(dx, dy) - foe))
    if (off > Math.PI / 8 + 1e-6) t.fail(`rumbo ${foe}: ${off}`)
  }
  t.alike(drawnStep(1, 1, 0), [1, 1], 'sin correrse queda igual')
})
