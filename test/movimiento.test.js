const { test } = require('brittle')
const {
  clamp,
  lerp,
  mix,
  inverseLerp,
  remap,
  progress,
  ease,
  tween,
  EASINGS
} = require('../lib/easing.js')
const { readPreferences, envFlag } = require('../lib/preferences.js')

test('easing: clamp recorta a 0..1 por defecto y respeta limites dados', (t) => {
  t.is(clamp(-0.5), 0, 'por debajo cae al minimo')
  t.is(clamp(1.5), 1, 'por encima cae al maximo')
  t.is(clamp(0.25), 0.25, 'dentro no cambia')
  t.is(clamp(12, 0, 10), 10, 'respeta un maximo explicito')
  t.is(clamp(5, 10, 0), 5, 'ordena limites invertidos')
})

test('easing: lerp recorta el avance y mix extrapola', (t) => {
  t.is(lerp(0, 10, 0.5), 5, 'punto medio')
  t.is(lerp(0, 10, -1), 0, 'un t negativo no se pasa del origen')
  t.is(lerp(0, 10, 2), 10, 'un t mayor a 1 no se pasa del destino')
  t.is(mix(0, 10, 2), 20, 'mix si extrapola sin recortar')
})

test('easing: inverseLerp y remap son inversos coherentes', (t) => {
  t.is(inverseLerp(0, 10, 5), 0.5, 'posicion normalizada')
  t.is(inverseLerp(4, 4, 4), 0, 'un rango nulo devuelve 0 sin dividir por cero')
  t.is(remap(5, 0, 10, 0, 100), 50, 'reasigna entre rangos')
  t.is(remap(-5, 0, 10, 0, 100), 0, 'recorta por debajo del rango de entrada')
})

test('easing: progress normaliza el tiempo y cubre la duracion cero', (t) => {
  t.is(progress(0, 10), 0, 'empieza en 0')
  t.is(progress(5, 10), 0.5, 'a mitad de camino')
  t.is(progress(20, 10), 1, 'pasado el final se queda en 1')
  t.is(progress(3, 0), 1, 'una duracion nula termina al instante')
})

test('easing: cada curva empieza en 0, termina en 1 y se queda en rango', (t) => {
  const names = Object.keys(EASINGS)
  t.ok(names.length >= 20, 'hay un catalogo amplio de curvas')
  for (const name of names) {
    t.is(Math.round(ease(name, 0) * 1e6) / 1e6, 0, `${name} parte de 0`)
    t.is(Math.round(ease(name, 1) * 1e6) / 1e6, 1, `${name} llega a 1`)
    for (let i = 0; i <= 10; i++) {
      const value = ease(name, i / 10)
      // Las curvas tipo back/elastic/bounce se pasan de 0..1 a proposito; solo
      // comprobamos que no se disparen a valores absurdos.
      t.ok(value >= -0.5 && value <= 1.5, `${name} se mantiene acotada en ${i / 10}`)
    }
  }
})

test('easing: un nombre desconocido cae en lineal', (t) => {
  t.is(ease('curvaInventada', 0.3), 0.3, 'sin curva conocida, avanza lineal')
})

test('easing: easeOutQuad es mas rapido al principio que lineal', (t) => {
  t.ok(ease('easeOutQuad', 0.25) > ease('linear', 0.25), 'arranca adelantada')
  t.ok(ease('easeInQuad', 0.25) < ease('linear', 0.25), 'easeIn arranca atras')
})

test('tween: interpola con la curva y recorta el tiempo', (t) => {
  const half = tween({ from: 0, to: 100, elapsed: 5, duration: 10, easing: 'linear' })
  t.is(half, 50, 'a mitad de tiempo, mitad de valor')
  const done = tween({ from: 0, to: 100, elapsed: 50, duration: 10, easing: 'linear' })
  t.is(done, 100, 'pasado el final queda en el destino')
})

test('tween: el movimiento reducido salta directo al destino', (t) => {
  const reduced = tween({ from: 0, to: 100, elapsed: 5, duration: 10, reduced: true })
  t.is(reduced, 100, 'con movimiento reducido no hay transicion')
  const zero = tween({ from: 0, to: 100, elapsed: 5, duration: 0 })
  t.is(zero, 100, 'una duracion nula tampoco anima')
})

test('preferences: envFlag interpreta valores apagados y encendidos', (t) => {
  t.absent(envFlag(undefined), 'ausente es falso')
  t.absent(envFlag(''), 'vacio es falso')
  t.absent(envFlag('0'), 'cero es falso')
  t.absent(envFlag('false'), 'false es falso')
  t.absent(envFlag('OFF'), 'off en mayuscula es falso')
  t.ok(envFlag('1'), 'uno es verdadero')
  t.ok(envFlag('yes'), 'cualquier otro texto es verdadero')
})

test('preferences: color sigue el estandar NO_COLOR y FORCE_COLOR', (t) => {
  t.ok(readPreferences({}).color, 'sin variables, hay color')
  t.absent(readPreferences({ NO_COLOR: '1' }).color, 'NO_COLOR apaga el color')
  t.ok(readPreferences({ NO_COLOR: '' }).color, 'NO_COLOR vacia no apaga')
  t.ok(readPreferences({ NO_COLOR: '1', FORCE_COLOR: '1' }).color, 'FORCE_COLOR gana')
})

test('preferences: movimiento reducido por varias convenciones', (t) => {
  const full = readPreferences({})
  t.absent(full.reducedMotion, 'por defecto hay movimiento completo')
  t.is(full.motion, 'full', 'texto coherente')
  t.ok(readPreferences({ RUNA_REDUCED_MOTION: '1' }).reducedMotion, 'variable propia de Runa')
  t.ok(readPreferences({ REDUCED_MOTION: 'yes' }).reducedMotion, 'convencion generica')
  t.ok(readPreferences({ PREFERS_REDUCED_MOTION: 'true' }).reducedMotion, 'alias de la web')
  t.is(readPreferences({ REDUCED_MOTION: '1' }).motion, 'reduced', 'texto reducido')
})
