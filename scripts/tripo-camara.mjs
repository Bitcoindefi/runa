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

// --- El plano -----------------------------------------------------------------
//
// Al hablar con alguien y en una pelea la camara de siempre, detras del heroe,
// lo deja tapando justo lo que importa. El plano es otra posicion de la camara
// que la pagina usa solo al dibujar: los controles no se enteran, las teclas
// siguen yendo al mismo lado y al terminar vuelve sola a donde estaba.
//
// Los angulos son rumbos del piso (como rotation.y): el azimut de la camara es
// donde esta respecto de lo que mira, asi que mira hacia azimut + PI.

const RAD = Math.PI / 180

export const SHOT = {
  // Segundos en llegar al plano y en volver.
  into: 0.75,
  back: 0.55,
  // Lo que tarda en soltar la pelea: el monstruo que cae y el ultimo numero.
  after: 0.9,
  // La charla: los costados que se prueban, en orden de gusto (grados desde la
  // espalda del heroe), la altura sobre el horizonte y las distancias.
  sides: [58, 72, 44, 88, 30],
  // Parados, todos giran un poco la cabeza: con el NPC a la derecha, la del
  // heroe le tapa la cara. Ese lado se elige solo si queda mucho mas a mano.
  shy: 0.25,
  rise: 12 * RAD,
  near: 3.8,
  far: 9,
  // Dos personas con el cartel del nombre: el alto y el ancho, en metros.
  tall: 2.8,
  wide: 2.6,
  // La pelea: entre que angulos tiene que verse el monstruo respecto de hacia
  // donde mira la camara. Mas derecho lo tapa el heroe; mas atras, tapa el.
  least: 42 * RAD,
  most: 115 * RAD,
  // Lo que sube un numero de dano sobre la cabeza, con su alto.
  numbers: 1.6,
  // Hasta donde llegan los numeros, en partes de la mitad de arriba de la
  // pantalla: mas alto estan la barra de vida y el minimapa.
  top: 0.82,
  deepest: 13
}

// La franja libre de la pantalla (0 arriba, 1 abajo) que deja la caja de
// dialogo: la mas alta de las dos, arriba o abajo de ella.
export function freeBand(top, bottom, floor = 0.97) {
  const above = [0.05, Math.max(0.05, top)]
  const below = [Math.min(floor, bottom), floor]
  return above[1] - above[0] >= below[1] - below[0] ? above : below
}

// El plano de una charla: de costado y por atras del heroe, para que se le vea
// la cara al NPC. `face` es el rumbo del heroe al NPC, `azimuth` el de la
// camara ahora, `solid(azimut)` cuanto estorba en ese lado (0 nada), `band` la
// franja libre (freeBand), `fov` el vertical en grados. Devuelve el azimut, la
// distancia y el alto de lo que mira, sobre el piso.
export function talkShot({ face, azimuth, solid = () => 0, band = [0.05, 0.72], fov, aspect }) {
  let best = null
  for (const side of SHOT.sides) {
    for (const hand of [-1, 1]) {
      const at = wrapAngle(face + Math.PI + hand * side * RAD)
      const cost =
        solid(at) * 10 +
        Math.abs(side - SHOT.sides[0]) / 60 +
        Math.abs(wrapAngle(at - azimuth)) / TURN +
        (hand > 0 ? SHOT.shy : 0)
      if (!best || cost < best.cost - 1e-9) best = { azimuth: at, cost }
    }
  }
  const half = Math.tan((fov * RAD) / 2)
  const share = Math.max(0.3, band[1] - band[0])
  // Lo que se ve de alto a esa distancia, para que entren los dos.
  const need = Math.max(SHOT.tall / share, SHOT.wide / Math.max(0.3, aspect) / 0.8)
  const dist = Math.min(SHOT.far, Math.max(SHOT.near, need / (2 * half)))
  const seen = dist * 2 * half
  return {
    azimuth: best.azimuth,
    dist,
    // El medio de los dos queda en el medio de la franja libre.
    height: SHOT.tall / 2 + ((band[0] + band[1]) / 2 - 0.5) * seen
  }
}

// Cuanto se corre la camara de costado en una pelea para que ni el heroe tape
// al monstruo ni el monstruo al heroe. `foe` es el rumbo del heroe al monstruo;
// `blocked(azimut)` dice si de ese lado hay una pared. 0 si ya se ven los dos.
export function fightTurn({ foe, azimuth, blocked = () => false }) {
  const off = wrapAngle(foe - azimuth - Math.PI)
  const wide = Math.abs(off)
  if (wide >= SHOT.least && wide <= SHOT.most) return 0
  const hand = off < 0 ? -1 : 1
  const want = Math.min(SHOT.most, Math.max(SHOT.least, wide))
  const turn = wrapAngle(off - hand * want)
  if (!blocked(wrapAngle(azimuth + turn))) return turn
  // Del otro lado, si no es dar toda la vuelta.
  const other = wrapAngle(off + hand * want)
  if (Math.abs(other) < Math.PI / 2 && !blocked(wrapAngle(azimuth + other))) return other
  return 0
}

// Un paso del mapa (dx al este, dy al sur) como se ve con la camara corrida
// `turn` radianes de costado: apretar hacia donde se ve el monstruo tambien es ir
// hacia el, aunque las teclas sigan el rumbo de la camara de siempre.
export function drawnStep(dx, dy, turn) {
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  return [dx * c + dy * s, dy * c - dx * s]
}

// La distancia y el alto de lo que se mira en una pelea, para que entren el
// monstruo (`top`, su alto) y los numeros que le suben. Nunca se acerca: `dist`
// es la distancia que eligio quien juega; `rise`, la altura de la camara sobre
// el horizonte.
export function fightShot({ top, dist, rise, fov }) {
  const half = Math.tan((fov * RAD) / 2)
  const tip = Math.max(2.3, top) + SHOT.numbers
  const height = Math.min(2.4, 1 + (tip - 3) * 0.3)
  const up = tip - height
  const need = up * (Math.cos(rise) / (SHOT.top * half) + Math.sin(rise))
  return { height, dist: Math.max(dist, Math.min(SHOT.deepest, need)) }
}
