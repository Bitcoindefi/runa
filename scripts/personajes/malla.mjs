// Lo que se le hace a la malla antes de animarla: las piezas sueltas que se atan, se
// ponen en la mano o se sacan, los dedos que se cierran, y los pesos que el esqueleto
// automatico de Tripo deja mal y que ningun clip puede tapar.
import * as THREE from '../../vendor/three/three.core.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const paso = THREE.MathUtils.smoothstep
const LADOS = ['Left', 'Right']
const TRONCO = ['Hips', 'Spine02', 'Spine01', 'Spine']
const BRAZO = /^(Left|Right)(Shoulder|Arm|ForeArm|Hand)$/
const PIERNA = /^(Left|Right)(UpLeg|Leg|Foot|ToeBase)$/

// Cuanto del peso cae en los huesos que cumplen `test`, de 0 a 1.
const parte = (pesos, test) => {
  let [on, all] = [0, 0]
  for (const [name, w] of pesos) {
    all += w
    if (test(name)) on += w
  }
  return on / all
}

// ---------- las piezas sueltas ----------

/** Las piezas, de mayor a menor: lo que esta unido por triangulos o comparte lugar. */
export function separar({ p, tri, pesos }) {
  const up = Int32Array.from(p, (_, i) => i)
  const find = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]]
    return i
  }
  const seen = new Map()
  p.forEach(({ x, y, z }, i) => {
    const key = [x, y, z].map((v) => Math.round(v * 1e4)).join()
    if (seen.has(key)) up[find(i)] = find(seen.get(key))
    else seen.set(key, i)
  })
  for (let t = 0; t < tri.length; t += 3) {
    up[find(tri[t])] = find(tri[t + 1])
    up[find(tri[t + 1])] = find(tri[t + 2])
  }
  const all = new Map()
  p.forEach((at, i) => {
    const id = find(i)
    if (!all.has(id)) all.set(id, { list: [], caja: new THREE.Box3(), pesos: new Map() })
    const one = all.get(id)
    one.list.push(i)
    one.caja.expandByPoint(at)
    for (const [name, w] of pesos[i]) one.pesos.set(name, (one.pesos.get(name) || 0) + w)
  })
  return [...all.values()].sort((a, b) => b.list.length - a.list.length)
}

/**
 * Las piezas de la tabla, cada una por su caja tal como la muestra --piezas. No alcanza
 * con que entre en la caja: adentro de la de un baculo hay hebillas y aros. Para algo de
 * muchas partes (las alas, un escudo) va { dentro: caja }: todo lo que entra entero.
 */
export function elegir(piezas, cajas) {
  const all = cajas.flatMap((one) => {
    if (one.dentro) {
      const zone = new THREE.Box3(...one.dentro.map((at) => V(...at)))
      const all = piezas.filter(({ caja }) => zone.containsBox(caja))
      if (!all.length) throw new Error('ninguna pieza entra en ' + JSON.stringify(one.dentro))
      return all
    }
    const [min, max] = one
    const found = piezas.find(
      ({ caja }) => caja.min.distanceTo(V(...min)) < 0.012 && caja.max.distanceTo(V(...max)) < 0.012
    )
    if (!found) throw new Error('ninguna pieza tiene la caja ' + JSON.stringify([min, max]))
    return found
  })
  // Dos cajas pueden tomar la misma.
  return [...new Set(all)]
}

/** Ata piezas enteras a un hueso: no se doblan. */
export function atar(malla, piezas, hueso) {
  for (const { list } of piezas) for (const i of list) malla.pesos[i] = new Map([[hueso, 1]])
}

export function sacar(malla, piezas) {
  const gone = new Set(piezas.flatMap(({ list }) => list))
  const next = new Map()
  malla.p.forEach((_, i) => !gone.has(i) && next.set(i, next.size))
  const keep = (list) => list.filter((_, i) => next.has(i))
  // Una pieza va entera: alcanza con mirar un vertice de cada triangulo.
  const tri = malla.tri.filter((_, k) => next.has(malla.tri[k - (k % 3)]))
  Object.assign(malla, {
    p: keep(malla.p),
    n: keep(malla.n),
    pesos: keep(malla.pesos),
    uv: malla.uv.filter((_, k) => next.has(k >> 1)),
    tri: tri.map((i) => next.get(i))
  })
}

/**
 * Saca una vara soldada al cuerpo: los triangulos de esa caja con un lado de mas de `largo`.
 * La ropa de al lado, de triangulos chicos, queda.
 */
export function sacarVara(malla, { dentro, largo = 0.2 }) {
  const zone = new THREE.Box3(...dentro.map((at) => V(...at)))
  const { p, tri } = malla
  const next = []
  for (let t = 0; t < tri.length; t += 3) {
    const at = [tri[t], tri[t + 1], tri[t + 2]]
    const far = Math.max(...at.map((i, k) => p[i].distanceTo(p[at[(k + 1) % 3]])))
    if (far < largo || !at.every((i) => zone.containsPoint(p[i]))) next.push(...at)
  }
  if (next.length === tri.length) {
    throw new Error('no hay ninguna vara en ' + JSON.stringify(dentro))
  }
  malla.tri = next
}

/**
 * Aplasta una punta suelta de la malla (de donde colgaba algo que no va): cada punto de
 * esas cajas va al lugar del vecino mas cercano que quedo afuera.
 */
export function achatar(malla, cajas) {
  for (const caja of cajas) {
    const zone = new THREE.Box3(...caja.map((at) => V(...at)))
    const mine = new Set(malla.p.keys().filter((i) => zone.containsPoint(malla.p[i])))
    if (!mine.size) throw new Error('no hay ningun punto en ' + JSON.stringify(caja))
    const next = new Map()
    for (let t = 0; t < malla.tri.length; t += 3) {
      const at = malla.tri.slice(t, t + 3)
      for (const i of at.filter((i) => mine.has(i))) {
        for (const j of at.filter((j) => !mine.has(j))) {
          const d = malla.p[i].distanceTo(malla.p[j])
          if (!next.has(i) || d < next.get(i).d) next.set(i, { d, j })
        }
      }
    }
    for (const [i, { j }] of next) {
      malla.p[i].copy(malla.p[j])
      malla.pesos[i] = new Map(malla.pesos[j])
    }
  }
}

/**
 * Las piezas chicas (remaches, pinches, hebillas) van con lo que tienen al lado, todas
 * de un mismo giro: con sus pesos propios se estiran al mover el brazo.
 */
export function endurecer(malla, piezas, menos) {
  const size = V()
  const small = piezas.filter((one) => one.caja.getSize(size).length() < menos)
  const body = piezas.filter((one) => !small.includes(one)).flatMap(({ list }) => list)
  for (const { list } of small) {
    let [best, host] = [Infinity, 0]
    for (const j of body) {
      for (const i of list) {
        const d = malla.p[i].distanceToSquared(malla.p[j])
        if (d < best) [best, host] = [d, j]
      }
    }
    for (const i of list) malla.pesos[i] = new Map(malla.pesos[host])
  }
}

// ---------- la mano y lo que agarra ----------

// Lo que se dobla cada falange, en grados: suelta, o cerrada en un mango.
const DEDOS = {
  suelta: {
    Index: [14, 26, 18],
    Middle: [18, 30, 20],
    Ring: [23, 34, 22],
    Pinky: [28, 36, 22],
    Thumb: [6, 12, 14]
  },
  cerrada: {
    Index: [62, 82, 48],
    Middle: [66, 84, 50],
    Ring: [70, 84, 50],
    Pinky: [74, 82, 48],
    Thumb: [34, 30, 26]
  }
}

/** Los ejes de la mano en la pose T: hacia los dedos, hacia el pulgar y la palma. */
export function ejesDe(huesos, side) {
  const at = (name) => huesos.get(side + name).p
  const dedos = V().subVectors(at('HandMiddle3'), at('HandMiddle1')).normalize()
  const pulgar = V().subVectors(at('HandIndex1'), at('HandPinky1'))
  pulgar.addScaledVector(dedos, -pulgar.dot(dedos)).normalize()
  const palma = V().crossVectors(dedos, pulgar)
  return { dedos, pulgar, palma: side === 'Left' ? palma : palma.negate() }
}

// Los dedos de una mano abierta hacia adelante: lo que se corre cada uno hacia el pulgar y
// hasta donde llega cada falange, en palmas.
const MANO = {
  Index: [0.42, [1, 1.45, 1.75, 2]],
  Middle: [0.12, [1.02, 1.5, 1.85, 2.1]],
  Ring: [-0.17, [0.98, 1.45, 1.75, 2]],
  Pinky: [-0.45, [0.9, 1.25, 1.5, 1.7]],
  Thumb: [0.55, [0.35, 0.65, 0.95, 1.2]]
}

/**
 * En los guantes y los punos grandes el esqueleto automatico pone los dedos en cualquier
 * lado: al reves, o todos juntos. Los rehace rectos, en la direccion del brazo y con el
 * pulgar hacia adelante, que es como vienen en la pose T. La que estaba bien no se toca.
 */
export function rehacerManos(huesos) {
  for (const side of LADOS) {
    const at = (name) => huesos.get(side + name).p
    const brazo = V().subVectors(at('Hand'), at('ForeArm')).normalize()
    const frente = V(0, 0, 1).addScaledVector(brazo, -brazo.z).normalize()
    const { dedos, pulgar } = ejesDe(huesos, side)
    if (dedos.dot(brazo) > 0.7 && pulgar.dot(frente) > 0.4) continue
    const palma = THREE.MathUtils.clamp(at('Hand').distanceTo(at('HandMiddle1')), 0.035, 0.06)
    for (const [finger, [corre, largos]] of Object.entries(MANO)) {
      largos.forEach((largo, n) => {
        const one = huesos.get(side + 'Hand' + finger + (n + 1))
        if (!one) return
        one.p
          .copy(at('Hand'))
          .addScaledVector(brazo, largo * palma)
          .addScaledVector(frente, corre * palma)
      })
    }
  }
}

/**
 * Dobla los dedos de una mano y los deja pegados a ella: el archivo final no lleva
 * huesos de dedos. `como`: suelta, cerrada, o nada si ya viene agarrando algo.
 */
export function cerrarMano(malla, huesos, side, como) {
  const moves = new Map()
  const { dedos, pulgar, palma } = ejesDe(huesos, side)
  for (const [finger, angles] of Object.entries(DEDOS[como] || {})) {
    const joint = (n) => huesos.get(side + 'Hand' + finger + n).p
    const dir = V().subVectors(joint(3), joint(1)).normalize()
    // El pulgar cruza por delante de la palma.
    const to = finger === 'Thumb' ? palma.clone().sub(pulgar) : palma
    const axis = V().crossVectors(dir, to).normalize()
    const at = joint(1).clone()
    const turn = new THREE.Quaternion()
    let total = 0
    for (let n = 1; n <= 3; n++) {
      if (n > 1) {
        const step = V().subVectors(joint(n), joint(n - 1))
        at.add(step.applyQuaternion(turn))
      }
      total += THREE.MathUtils.degToRad(angles[n - 1])
      turn.setFromAxisAngle(axis, total)
      const move = { from: joint(n), to: at.clone(), turn: turn.clone() }
      moves.set(side + 'Hand' + finger + n, move)
      if (n === 3) moves.set(side + 'Hand' + finger + 4, move)
    }
  }
  const hand = side + 'Hand'
  malla.pesos.forEach((pesos, i) => {
    const mine = [...pesos].filter(([name]) => name.startsWith(hand))
    if (!mine.length) return
    const [p, n] = [V(), V()]
    let [sum, still] = [0, 1]
    for (const [name, w] of mine) {
      pesos.delete(name)
      sum += w
      const move = moves.get(name)
      if (!move) continue
      still -= w
      p.addScaledVector(
        V().subVectors(malla.p[i], move.from).applyQuaternion(move.turn).add(move.to),
        w
      )
      n.addScaledVector(malla.n[i].clone().applyQuaternion(move.turn), w)
    }
    pesos.set(hand, sum)
    malla.p[i].copy(p.addScaledVector(malla.p[i], still))
    malla.n[i].copy(n.addScaledVector(malla.n[i], still)).normalize()
  })
}

// Un arma larga: el eje va entre los dos puntos mas separados, con la punta arriba. `alto`
// es a que altura del eje queda un punto, de 0 (la cola) a 1, y `lejos` lo que se aparta.
function ejeDe(points) {
  const far = (from) =>
    points.reduce((a, b) => (b.distanceToSquared(from) > a.distanceToSquared(from) ? b : a))
  const a = far(points[0])
  const b = far(a)
  const [cola, punta] = a.y < b.y ? [a.clone(), b.clone()] : [b.clone(), a.clone()]
  const largo = cola.distanceTo(punta)
  const eje = V().subVectors(punta, cola).divideScalar(largo)
  const alto = (p) => V().subVectors(p, cola).dot(eje) / largo
  const lejos = (p) =>
    V()
      .subVectors(p, cola)
      .addScaledVector(eje, -alto(p) * largo)
  // El asta a esa altura: por donde pasa su medio y lo gorda que es. Entre anillo y
  // anillo puede no haber vertices: se abre la busqueda hasta dar con alguno.
  function asta(height) {
    let near = []
    for (let span = 0.04; near.length < 8; span += 0.02) {
      near = points.filter((p) => Math.abs(alto(p) - height) < span)
    }
    const off = near.reduce((sum, p) => sum.add(lejos(p)), V()).divideScalar(near.length)
    const medio = V()
      .copy(cola)
      .addScaledVector(eje, height * largo)
      .add(off)
    return { medio, radio: Math.max(...near.map((p) => lejos(p).distanceTo(off))) }
  }
  return { cola, punta, largo, eje, alto, lejos, asta }
}

/** Por donde pasa, en la mano cerrada, el medio de un mango de ese radio. */
export function palmaDe(huesos, mano, radio) {
  const at = (name) => huesos.get(mano + name).p
  const { dedos, palma } = ejesDe(huesos, mano)
  const palm = at('Hand').distanceTo(at('HandMiddle1'))
  return at('HandMiddle1')
    .clone()
    .addScaledVector(dedos, palm * 0.06)
    .addScaledVector(palma, palm * 0.16 + radio)
}

/**
 * Lleva a la mano, ya cerrada, un arma que vino suelta: cruza la palma hacia el pulgar.
 * `agarre` es a que altura se toma, de 0 (la cola) a 1. El arco va con la panza hacia
 * adelante, lejos del antebrazo, y su primera pieza es la cuerda.
 */
export function ponerEnMano(malla, piezas, huesos, { mano, agarre = 0.5, escala = 1, arco }) {
  const list = piezas.flatMap((one) => one.list)
  const puntos = (some) => some.flatMap((one) => one.list.map((i) => malla.p[i]))
  const palo = ejeDe(puntos(arco ? piezas.slice(1) : piezas))
  const { eje } = palo
  const { medio, radio } = palo.asta(agarre)
  if (arco) {
    // Tripo la deja caida de una punta: va de punta a punta de la madera.
    const cuerda = ejeDe(puntos(piezas.slice(0, 1)))
    const abajo = palo.asta(0.07).medio.sub(cuerda.cola)
    const arriba = palo.asta(0.93).medio.sub(cuerda.punta)
    for (const p of puntos(piezas.slice(0, 1))) {
      p.add(V().lerpVectors(abajo, arriba, cuerda.alto(p)))
    }
  }

  const { dedos, pulgar } = ejesDe(huesos, mano)
  const turn = new THREE.Quaternion().setFromUnitVectors(eje, pulgar)
  if (arco) {
    const panza = palo.lejos(medio).normalize()
    const from = new THREE.Matrix4().makeBasis(eje, panza, V().crossVectors(eje, panza))
    const to = new THREE.Matrix4().makeBasis(pulgar, dedos, V().crossVectors(pulgar, dedos))
    turn.setFromRotationMatrix(to.multiply(from.transpose()))
  }
  const hold = palmaDe(huesos, mano, radio * escala)
  for (const i of list) {
    malla.p[i].sub(medio).applyQuaternion(turn).multiplyScalar(escala).add(hold)
    malla.n[i].applyQuaternion(turn)
  }
  atar(malla, piezas, mano + 'Hand')
}

/**
 * Da vuelta en la mano un arma que vino con la punta hacia el menique.
 */
export function darVuelta(malla, piezas, huesos, mano) {
  const list = piezas.flatMap((one) => one.list)
  const { dedos } = ejesDe(huesos, mano)
  const { alto, asta } = ejeDe(list.map((i) => malla.p[i]))
  const { medio } = asta(alto(huesos.get(mano + 'HandMiddle1').p))
  const turn = new THREE.Quaternion().setFromAxisAngle(dedos, Math.PI)
  for (const i of list) {
    malla.p[i].sub(medio).applyQuaternion(turn).add(medio)
    malla.n[i].applyQuaternion(turn)
  }
}

/**
 * El arma que lleva la mano, en reposo: hacia donde va su punta, cuanto sobra para cada
 * lado del agarre y lo gorda que es cada punta, para que no toque el piso. En la pose T un
 * arma recien puesta va acostada, asi que arriba no dice cual es la punta: con `pulgar`, es
 * la que da a ese lado de la mano.
 */
export function medirArma(malla, piezas, huesos, mano, pulgar = false) {
  const hand = huesos.get(mano + 'Hand').p
  const points = piezas.flatMap(({ list }) => list.map((i) => malla.p[i]))
  const { largo, eje, alto, asta } = ejeDe(points)
  // Por el medio del asta a la altura de la mano, no por la linea entre las puntas.
  const agarre = asta(alto(hand)).medio.sub(hand)
  let tail = alto(hand) * largo
  if (pulgar && eje.dot(ejesDe(huesos, mano).pulgar) < 0) {
    eje.negate()
    tail = largo - tail
  }
  const gordo = { punta: 0, cola: 0 }
  for (const p of points) {
    const v = V().subVectors(p, hand).sub(agarre)
    const d = v.dot(eje)
    const end = d > 0 ? 'punta' : 'cola'
    if (Math.abs(d) < (d > 0 ? largo - tail : tail) * 0.6) continue
    gordo[end] = Math.max(gordo[end], v.addScaledVector(eje, -d).length())
  }
  return { mano, eje, agarre, punta: largo - tail, cola: tail, gordo }
}

// ---------- los pesos ----------

function mezclar({ pesos }, i, want, share) {
  const next = new Map()
  if (share < 1) for (const [name, w] of pesos[i]) next.set(name, w * (1 - share))
  for (const [name, w] of want) if (w) next.set(name, (next.get(name) || 0) + w * share)
  pesos[i] = next
}

// Lo que va atado entero a un hueso (un arma, una vaina) no es tela ni pelo.
export const dura = ({ list, pesos }) => Math.max(...pesos.values()) > list.length * 0.97

/**
 * El craneo no se dobla con el cuello ni con los hombros. Lo de `aparte`, que pasa cerca
 * pero cuelga de otro lado, queda como esta.
 */
export function fijarCabeza(malla, huesos, aparte = []) {
  const fuera = new Set(aparte.flatMap(({ list }) => list))
  const { x, y, z } = huesos.get('Head').p
  // Hasta donde llega la cabeza: el cuerpo mide 1.
  const reach = (1 - y) * 0.8
  malla.p.forEach((p, i) => {
    if (fuera.has(i) || Math.hypot(p.x - x, p.z - z) > reach) return
    const share = paso(p.y, y + reach * 0.1, y + reach * 0.45)
    if (share) mezclar(malla, i, [['Head', 1]], share)
  })
}

/**
 * El pelo y la falda atados a los brazos se estiran al bajarlos: pasan al tronco. Con
 * `manos`, lo que ya es de una mano no se toca: una que vino cerrada y hacia adelante queda
 * lejos de los huesos del brazo.
 */
export function soltarBrazos(malla, piezas, huesos, gordo = false, manos = false) {
  const at = (name) => huesos.get(name).p
  const line = new THREE.Line3()
  const near = V()
  const reach =
    at('LeftArm').distanceTo(at('LeftForeArm')) + at('LeftForeArm').distanceTo(at('LeftHand'))
  // De cuanto a cuanto sigue al brazo lo que esta a `d` de sus huesos.
  const sigue = (d, beyond) => {
    const [from, to] = beyond ? [0.75, 0.95] : [0.25, 0.45]
    return 1 - paso(d, reach * from, reach * to)
  }
  const toArm = (p, side) => {
    const [a, b, c] = ['Arm', 'ForeArm', 'Hand'].map((part) => at(side + part))
    // De la muneca para afuera es la mano y lo que lleva.
    if (Math.abs(p.x) > Math.abs(c.x) * 0.9) return 1
    const [upper, fore] = [line.set(a, b), new THREE.Line3(b, c)].map((bone) =>
      bone.closestPointToPoint(p, true, near).distanceTo(p)
    )
    // Pasando el hombro, una manga ancha cuelga del brazo; mas adentro, solo la axila.
    // Una capa cuelga detras: esa es de la espalda.
    const wide = reach * (gordo ? 0.75 : 0.4)
    const beyond = Math.abs(p.x) > Math.abs(a.x) && Math.abs(p.z - a.z) < wide
    // Una manga acampanada llega mas abajo de la cadera: ahi afuera no hay falda.
    const out = Math.abs(p.x) - Math.abs(a.x) - a.distanceTo(b) * 0.3
    const hem = at('Hips').y - (at('Hips').y - at('LeftLeg').y) * 0.4
    return beyond && out > 0 && p.y > hem ? 1 : sigue(Math.min(upper, fore), beyond)
  }
  for (const one of piezas) {
    if (dura(one)) continue
    const { list, pesos } = one
    const hair = parte(pesos, (name) => name === 'Head' || name === 'neck') > 0.5
    for (const i of list) {
      const mine = malla.pesos[i]
      for (const [name, w] of [...mine]) {
        const [, side, part] = BRAZO.exec(name) || []
        if (!side || (part === 'Shoulder' && !hair) || (part === 'Hand' && manos)) continue
        const keep = hair ? 0 : toArm(malla.p[i], side)
        if (keep > 0.99) continue
        // El hueso del tronco que le queda a la altura.
        const host = TRONCO.findLast((one) => at(one).y <= malla.p[i].y) || 'Hips'
        mine.set(name, w * keep)
        mine.set(host, (mine.get(host) || 0) + w * (1 - keep))
      }
    }
  }
}

/**
 * Cuelga una capa de la espalda: las largas vienen atadas a los brazos y se arrugan al
 * bajarlos. `capa` es { piezas: [caja] }, { z }, todo lo que queda atras de esa
 * profundidad, o { cajas }, todo lo que cae en alguna. Devuelve los puntos que ya quedaron, que igualarCapas no vuelve a tocar.
 */
export function colgarCapa(malla, piezas, huesos, capa) {
  const y = (name) => huesos.get(name).p.y
  const done = new Set()
  const near = V()
  // Un pie que en reposo quedo atras no es capa: va pegado a los huesos de su pierna.
  const canillas = LADOS.flatMap((side) => {
    const [a, b, c] = ['Leg', 'Foot', 'ToeBase'].map((part) => huesos.get(side + part).p)
    return [new THREE.Line3(a, b), new THREE.Line3(b, c)]
  })
  const pierna = (i) =>
    parte(malla.pesos[i], (name) => PIERNA.test(name)) > 0.6 &&
    canillas.some(
      (l) => l.closestPointToPoint(malla.p[i], true, near).distanceTo(malla.p[i]) < 0.075
    )
  const list = capa.piezas
    ? elegir(piezas, capa.piezas).flatMap((one) => one.list)
    : piezas.filter((one) => !dura(one)).flatMap((one) => one.list)
  const zonas = (capa.cajas || []).map((caja) => new THREE.Box3(...caja.map((at) => V(...at))))
  for (const i of list) {
    const p = malla.p[i]
    if (capa.cajas && !zonas.some((zone) => zone.containsPoint(p))) continue
    // La capucha sigue siendo de la cabeza.
    if (p.y > y('neck') || (!capa.piezas && (p.z > capa.z || pierna(i)))) continue
    const top = paso(p.y, y('Hips'), y('Spine'))
    malla.pesos[i] = new Map(
      [
        ['Hips', 1 - top],
        ['Spine', top]
      ].filter(([, w]) => w > 0)
    )
    done.add(i)
  }
  if (!done.size) throw new Error('la capa no tiene ningun punto')
  return done
}

/**
 * Ata los pies enteros a sus huesos: en algunos modelos la suela viene a medias con la
 * pantorrilla. Devuelve los puntos que ya quedaron, que igualarCapas no vuelve a tocar.
 */
export function asentarPies(malla, huesos) {
  const done = new Set()
  for (const side of LADOS) {
    const [foot, toe] = [side + 'Foot', side + 'ToeBase']
    const [a, b] = [foot, toe].map((name) => huesos.get(name).p)
    const rumbo = V().subVectors(b, a).setY(0)
    const largo = rumbo.length()
    rumbo.normalize()
    malla.p.forEach((p, i) => {
      const pesos = malla.pesos[i]
      const mine = parte(pesos, (name) => name === foot || name === toe)
      if (p.y > a.y || mine < 0.25) return
      const tip = paso(V().subVectors(p, a).dot(rumbo), largo * 0.8, largo * 1.2)
      malla.pesos[i] = new Map(
        [
          [foot, 1 - tip],
          [toe, tip]
        ].filter(([, w]) => w > 0)
      )
      done.add(i)
    })
  }
  return done
}

/**
 * Cuelga un escudo del antebrazo: la cara hacia afuera y lo largo a lo largo del brazo,
 * con la punta para el lado de la mano. En la pose T, afuera es arriba.
 */
export function colgarEscudo(malla, piezas, huesos, side) {
  const list = piezas.flatMap((one) => one.list)
  const [elbow, hand] = ['ForeArm', 'Hand'].map((part) => huesos.get(side + part).p)
  const medio = list.reduce((sum, i) => sum.add(malla.p[i]), V()).divideScalar(list.length)
  // La cara: la direccion en que menos se extiende. Lo largo: en la que mas.
  const spread = (axis) => {
    const all = list.map((i) => V().subVectors(malla.p[i], medio).dot(axis))
    return Math.max(...all) - Math.min(...all)
  }
  let [cara, thin] = [null, Infinity]
  for (let u = 0; u < 180; u += 3) {
    for (let v = -87; v < 90; v += 3) {
      const axis = V().setFromSphericalCoords(1, ((90 - v) * Math.PI) / 180, (u * Math.PI) / 180)
      const size = spread(axis)
      if (size < thin) [cara, thin] = [axis, size]
    }
  }
  // Hacia afuera del cuerpo.
  if (cara.dot(V().subVectors(medio, huesos.get('Spine01').p).setY(0)) < 0) cara.negate()
  const base = V()
    .crossVectors(cara, Math.abs(cara.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0))
    .normalize()
  let [largo, long] = [null, 0]
  for (let u = 0; u < 180; u += 3) {
    const axis = base.clone().applyAxisAngle(cara, (u * Math.PI) / 180)
    const size = spread(axis)
    if (size > long) [largo, long] = [axis, size]
  }
  // La punta es el lado mas angosto.
  const cruz = V().crossVectors(cara, largo)
  const ancho = (sign) =>
    Math.max(
      ...list.map((i) => {
        const d = V().subVectors(malla.p[i], medio)
        return d.dot(largo) * sign > long * 0.3 ? Math.abs(d.dot(cruz)) : 0
      })
    )
  if (ancho(1) > ancho(-1)) largo.negate()
  const brazo = V().subVectors(hand, elbow).normalize()
  const arriba = V(0, 1, 0).addScaledVector(brazo, -brazo.y).normalize()
  const marco = (x, y) => new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y))
  const turn = marco(brazo, arriba).multiply(marco(largo, cara).transpose())
  // Apoyado en el brazo, con el medio cerca de la muneca.
  const sitio = V()
    .lerpVectors(elbow, hand, 0.75)
    .addScaledVector(arriba, thin * 0.5 + 0.035)
  for (const i of list) {
    malla.p[i].sub(medio).applyMatrix4(turn).add(sitio)
    malla.n[i].transformDirection(turn)
    malla.pesos[i] = new Map([[side + 'ForeArm', 1]])
  }
}

/**
 * Separa el brazo del cuerpo en los que los tienen juntos (una manga que cae, un brazo de
 * piedra), donde el esqueleto automatico mezcla los dos: entre las alturas `desde` y
 * `hasta`, de `x` para afuera todo es del brazo, y de ahi para adentro nada. Con `enteras`
 * cada pieza va de un lado o del otro, segun donde tiene el medio.
 */
export function partirBrazos(malla, piezas, huesos, { x, desde = 0, hasta = 1, enteras }) {
  const at = (name) => huesos.get(name).p
  for (const one of piezas) {
    if (dura(one)) continue
    const medio = Math.abs(one.caja.getCenter(V()).x)
    for (const i of one.list) {
      const p = malla.p[i]
      if (p.y < desde || p.y > hasta) continue
      const side = p.x > 0 ? 'Left' : 'Right'
      if ((enteras ? medio : Math.abs(p.x)) > x) {
        const [a, b, c] = ['Arm', 'ForeArm', 'Hand'].map((part) => Math.abs(at(side + part).x))
        const fore = paso(Math.abs(p.x), (a + b) / 2, (b + c) / 2)
        const hand = paso(Math.abs(p.x), b + (c - b) * 0.75, c)
        const pesos = [
          [side + 'Arm', 1 - fore],
          [side + 'ForeArm', fore * (1 - hand)],
          [side + 'Hand', fore * hand]
        ]
        malla.pesos[i] = new Map(pesos.filter(([, w]) => w > 0))
        continue
      }
      const mine = malla.pesos[i]
      for (const [name, w] of [...mine]) {
        if (!BRAZO.test(name)) continue
        const host = TRONCO.findLast((one) => at(one).y <= p.y) || 'Hips'
        mine.delete(name)
        mine.set(host, (mine.get(host) || 0) + w)
      }
    }
  }
}

// Cuanto sigue una falda ancha al muslo y a la canilla, de 0 a 1: el resto cuelga de la
// cadera. Igual en todas sus capas, o la de adentro sale por la de afuera.
const SIGUE = { muslo: 0.55, canilla: 0.5 }

/**
 * Los mismos pesos para lo que esta en el mismo lugar del brazo o de la falda: la manga
 * y el brazo de adentro, o las dos capas de una tunica, vienen distintos y se atraviesan.
 */
export function igualarCapas(malla, piezas, huesos, tunica, listos = new Set()) {
  const at = (name) => huesos.get(name).p
  const [hips, knee, foot] = [at('Hips').y, at('LeftLeg').y, at('LeftFoot').y]
  const wide = Math.abs(at('LeftUpLeg').x - at('RightUpLeg').x) * 0.9
  const near = V()
  const piernas = LADOS.flatMap((side) => {
    const [a, b, c, d] = ['UpLeg', 'Leg', 'Foot', 'ToeBase'].map((part) => at(side + part))
    return [new THREE.Line3(a, b), new THREE.Line3(b, c), new THREE.Line3(c, d)]
  })
  const lejos = (p) =>
    Math.min(...piernas.map((l) => l.closestPointToPoint(p, true, near).distanceTo(p)))
  const share = (a, b, p) => {
    const along = V().subVectors(b, a)
    return V().subVectors(p, a).dot(along) / along.lengthSq()
  }
  for (const one of piezas) {
    if (dura(one)) continue
    const { list, pesos } = one
    const boot = parte(pesos, (name) => PIERNA.test(name)) > 0.8
    for (const i of list) {
      if (listos.has(i)) continue
      const p = malla.p[i]
      for (const side of LADOS) {
        const mine = (name) => name.startsWith(side) && BRAZO.test(name)
        if (parte(malla.pesos[i], mine) < 0.5) continue
        // A lo largo del brazo: 0 el hombro, 1 el codo, 2 la muneca.
        const [a, b, c] = ['Arm', 'ForeArm', 'Hand'].map((part) => at(side + part))
        const u = share(a, b, p) > 1 ? 1 + Math.max(0, share(b, c, p)) : share(a, b, p)
        const fore = paso(u, 0.8, 1.2)
        const hand = paso(u, 1.72, 1.98)
        mezclar(
          malla,
          i,
          [
            [side + 'Arm', 1 - fore],
            [side + 'ForeArm', fore - hand],
            [side + 'Hand', hand]
          ],
          paso(u, 0.2, 0.5) * (1 - paso(u, 1.72, 1.85))
        )
      }
      if (!tunica || boot || p.y > hips || Math.abs(p.x) > Math.abs(at('LeftForeArm').x)) continue
      const low = (name) => PIERNA.test(name) || name === 'Hips' || name === 'Spine02'
      if (parte(malla.pesos[i], low) < 0.6) continue
      // La falda: de la cadera a los muslos, y abajo un poco con la canilla de su lado.
      const d = lejos(p)
      // La angosta sigue entera a la pierna que tiene pegada, y dobla donde dobla ella: si
      // no, la rodilla sale por la tela.
      const pegada = tunica === 'angosta' ? 1 - paso(d, 0.06, 0.14) : 0
      const { lerp } = THREE.MathUtils
      const legs = lerp(SIGUE.muslo, 1, pegada) * paso(hips - p.y, 0, (hips - knee) * 0.6)
      const shin = lerp(
        SIGUE.canilla * paso(knee - p.y, -(hips - knee) * 0.35, (knee - foot) * 0.8),
        paso(knee - p.y, -0.06, 0.06),
        pegada
      )
      // La pierna que asoma por el ruedo, pegada a su hueso, no es falda.
      const asoma = (1 - paso(d, 0.04, 0.055)) * (1 - paso(p.y, knee * 0.7, knee))
      const cruce = lerp(wide, 0.035, pegada)
      const left = paso(p.x, -cruce, cruce)
      mezclar(
        malla,
        i,
        [
          ['Hips', 1 - legs],
          ['LeftUpLeg', legs * left * (1 - shin)],
          ['RightUpLeg', legs * (1 - left) * (1 - shin)],
          ['LeftLeg', legs * left * shin],
          ['RightLeg', legs * (1 - left) * shin]
        ],
        paso(hips - p.y, 0, (hips - knee) * 0.2) * (1 - asoma)
      )
    }
  }
}
