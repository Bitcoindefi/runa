// La camara de tercera persona que sigue sola al heroe desde atras
// (tripo-heroe.html, Opciones: "Camara de tercera persona", la de siempre).
//
//  - Caminando hacia adelante, en diagonal hacia adelante o de costado, la
//    camara gira alrededor del heroe hasta quedar detras del rumbo de la
//    marcha. Hacia atras no gira: retroceder no da media vuelta a la vista.
//  - El giro es un resorte sin rebote (criticamente amortiguado): arranca
//    suave, no se pasa y no depende de los fps. Tiene un tope de velocidad.
//  - Una mano en la camara (mouse, dedo, rueda) manda: la camara no se acomoda
//    sola hasta FOLLOW.wait segundos despues de soltarla.
//  - Las teclas van respecto de la camara. Si la camara gira mientras se
//    sostiene la derecha, la derecha giraria con ella y el heroe daria vueltas
//    sin fin. Por eso una entrada que no va derecho adelante usa el rumbo que
//    tenia la camara al apretarla (steerReference) hasta que cambie la entrada.
//
// Sin three.js ni la pagina: .mjs para que las pruebas lo carguen en Bare.

export const FOLLOW = {
  // Segundos despues de soltar la camara antes de acomodarla sola.
  wait: 0.5,
  // Segundos caminando antes de empezar a girar (un toque no la mueve).
  walk: 0.2,
  // La rigidez del resorte (1/s): hacia adelante o en diagonal, y de costado.
  forward: 3.2,
  side: 2,
  // Lo mas rapido que gira, en radianes por segundo (unos 115 grados).
  most: 2,
  // Lo rapido que se apaga el giro que quedaba al dejar de seguir.
  brake: 6
}

const TURN = Math.PI * 2

// El angulo en [-PI, PI).
export function wrapAngle(a) {
  return a - TURN * Math.floor((a + Math.PI) / TURN)
}

// Cuanto sigue la camara a una entrada cruda, respecto de la pantalla: dx a la
// derecha, dy hacia abajo como en la terminal (arriba es dy -1). Sirve para
// las teclas (-1, 0, 1) y para el angulo del joystick (coseno y seno).
// 'forward' adelante y las diagonales de adelante, 'side' el costado puro,
// null hacia atras o sin entrada.
export function followKind(dx, dy) {
  const len = Math.hypot(dx, dy)
  if (!(len > 1e-6)) return null
  // Lo que va hacia adelante, de -1 (atras) a 1 (adelante).
  const ahead = -dy / len
  // El borde entre sectores de 45 grados: sen(22,5) = 0,383.
  if (ahead > 0.383) return 'forward'
  if (ahead >= -0.383) return 'side'
  return null
}

// El rumbo con que se giran las teclas: el de la camara (live) salvo con la
// camara que sigue sola y una entrada que no va derecho adelante, que se
// queda con el rumbo guardado (latched) mientras no cambie. Con la mano en la
// camara vale el de la camara: quien la gira a mano tambien gira las teclas.
export function steerReference(latched, live, { auto, forward, hands, changed }) {
  if (!auto || forward || hands || changed || latched === null || latched === undefined) return live
  return latched
}

// Un cuadro del giro de la camara alrededor del heroe: yaw es su rumbo ahora
// (el de la camara respecto del heroe, en radianes), spin su velocidad de giro
// y target el rumbo al que va (o null para dejar de seguir). rate es la
// rigidez del resorte. Va por el camino corto y nunca pasa de FOLLOW.most.
export function followStep(yaw, spin, target, dt, rate, most = FOLLOW.most) {
  if (!(dt > 0)) return { yaw, spin }
  if (target === null || target === undefined || !(rate > 0)) {
    if (Math.abs(spin) < 1e-4) return { yaw, spin: 0 }
    // Sin a donde ir: lo que quedaba de giro se apaga rapido, sin frenar de golpe.
    const next = spin * Math.exp(-FOLLOW.brake * dt)
    return { yaw: wrapAngle(yaw + ((spin + next) / 2) * dt), spin: next }
  }
  // El resorte criticamente amortiguado, resuelto exacto para este dt.
  const gap = wrapAngle(yaw - target)
  const fade = Math.exp(-rate * dt)
  const push = (spin + rate * gap) * dt
  let next = (spin - rate * push) * fade
  let turn = (gap + push) * fade - gap
  const cap = most * dt
  if (turn > cap) turn = cap
  else if (turn < -cap) turn = -cap
  if (next > most) next = most
  else if (next < -most) next = -most
  return { yaw: wrapAngle(yaw + turn), spin: next }
}
