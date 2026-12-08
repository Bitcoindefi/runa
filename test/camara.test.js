const { test } = require('brittle')
const camara = require('../scripts/tripo-camara.mjs')

const { FOLLOW, wrapAngle, followKind, followStep, steerReference } = camara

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
