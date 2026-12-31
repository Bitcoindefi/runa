// Pasa los clips del heroe (heroe-anim.glb y heroe-pelea.glb) a otro cuerpo, cuadro por
// cuadro. El cuerpo llega en pose T, de un metro de alto, con los nombres de huesos del
// heroe y sin giros en reposo, asi que el giro de un hueso en la escena ya es lo que se
// movio.
//
//  1. Cada hueso toma el giro del heroe desde su reposo. Antes, el brazo y la pierna van
//     de la pose T a la del heroe (en A), por la direccion del hueso.
//  2. La cadera se corre lo mismo que la del heroe, por el cociente de los largos de
//     pierna.
//  3. La suela va donde pisa la del heroe y a su altura, nunca bajo el piso, con la
//     rodilla hacia adelante. Con tunica larga el paso y la flexion se achican: la pierna
//     no sale por la tela.
//  4. El arma modelada en la mano sigue al arma del heroe (el hueso Arma). El baculo va
//     apoyado en Idle, camina con el pie contrario en Walk y se lleva en diagonal en Run.
import * as THREE from '../../vendor/three/three.core.js'
import { CUERPO, nombreDe, valores } from './glb.mjs'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const Q = () => new THREE.Quaternion()
const LADOS = ['Left', 'Right']
const ARRIBA = V(0, 1, 0)
const FPS = 30

// Como se agarra el arma en su soporte (STYLES en tripo-golpes.mjs): el arco va parado
// en el soporte y todo lo demas inclinado.
const MANGO = Math.PI / 2 + 0.3
const PARADO = new Set(['Shoot', 'Guard_Bow'])

const otro = (name) =>
  name.startsWith('Left') ? name.replace('Left', 'Right') : name.replace('Right', 'Left')
const suave = (t) => THREE.MathUtils.smoothstep(t, 0, 1)

// ---------- el heroe ----------

/** Lo que hace el heroe en cada clip, una vez para todos los cuerpos. */
export function leerHeroe(anim, pelea) {
  const clips = new Map()
  const soporte = pelea.huesos.get('Arma')
  for (const { doc, huesos } of [anim, pelea]) {
    for (const clip of doc.getRoot().listAnimations()) {
      // El GLB del heroe trae a Walk dos veces, una con el nombre de Blender.
      if (!clip.getName().includes('|')) clips.set(clip.getName(), muestrear(clip, huesos, soporte))
    }
  }
  return {
    p: (name) => anim.huesos.get(name).p,
    clips,
    suelas: medirSuelas(anim),
    soporte: soporte.q
  }
}

/**
 * Una coleccion de animaciones sobre otro esqueleto, para los gestos: solo las de `names`.
 * Va donde va el heroe en preparar(); de las piernas no se usa nada.
 */
export function leerFuente({ doc, huesos }, names) {
  const clips = new Map()
  for (const clip of doc.getRoot().listAnimations()) {
    if (names.includes(clip.getName())) clips.set(clip.getName(), muestrear(clip, huesos))
  }
  const missing = names.filter((name) => !clips.has(name))
  if (missing.length) throw new Error('faltan animaciones: ' + missing.join(', '))
  const suela = { puntos: [], punta: V(0, 0, 0.1) }
  return { p: (name) => huesos.get(name).p, clips, suelas: { Left: suela, Right: suela } }
}

// Por cuadro: el giro de cada hueso en la escena desde el reposo, donde queda, y hacia
// donde apunta el arma.
function muestrear(clip, huesos, soporte) {
  const pistas = new Map()
  let dura = 0
  for (const channel of clip.listChannels()) {
    const target = channel.getTargetPath()
    if (target === 'scale') continue
    const sampler = channel.getSampler()
    const times = valores(sampler.getInput())
    const Track = target === 'rotation' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack
    const track = new Track('x', times, valores(sampler.getOutput())).createInterpolant()
    pistas.set(nombreDe(channel.getTargetNode().getName()) + ' ' + target, track)
    dura = Math.max(dura, times.at(-1))
  }
  const cuadros = Math.round(dura * FPS) + 1
  const tiempos = Float32Array.from({ length: cuadros }, (_, i) => (dura * i) / (cuadros - 1))
  const giros = {}
  const lugares = {}
  const mundo = new Map()
  for (const [name, { p, q }] of huesos) {
    giros[name] = Array.from(tiempos, Q)
    lugares[name] = Array.from(tiempos, () => V())
    mundo.set(name, { p: p.clone(), q: q.clone(), vuelta: q.clone().invert() })
  }
  const arma = Array.from(tiempos, () => V())
  const soportes = Array.from(tiempos, Q)
  const grip = PARADO.has(clip.getName()) ? 0 : MANGO
  const filo = V(0, Math.cos(grip), Math.sin(grip))
  tiempos.forEach((time, i) => {
    for (const [name, { padre, t, r }] of huesos) {
      const up = mundo.get(padre)
      const one = mundo.get(name)
      if (up) {
        const move = pistas.get(name + ' translation')
        const turn = pistas.get(name + ' rotation')
        one.p.fromArray(move ? move.evaluate(time) : t).multiplyScalar(huesos.get(padre).escala)
        one.p.applyQuaternion(up.q).add(up.p)
        one.q
          .fromArray(turn ? turn.evaluate(time) : r)
          .normalize()
          .premultiply(up.q)
      }
      giros[name][i].multiplyQuaternions(one.q, one.vuelta)
      lugares[name][i].copy(one.p)
    }
    // Idle, Walk y Run no traen el soporte: queda en la mano como en reposo.
    if (mundo.has('Arma')) soportes[i].copy(mundo.get('Arma').q)
    else if (soporte) soportes[i].multiplyQuaternions(giros.LeftHand[i], soporte.q)
    arma[i].copy(filo).applyQuaternion(soportes[i])
  })
  return { dura, tiempos, giros, lugares, arma, soportes, planos: aplanar(giros, lugares) }
}

// En Idle, Walk y Run el heroe apoya con la punta levantada unos 36 grados: asi quedo su
// esqueleto. Cada pie se mide de nuevo desde como esta cuando pisa (el tobillo y la punta
// abajo a la vez), que pasa a ser plano. En los clips de pelea ya lo es y no cambia nada.
function aplanar(giros, lugares) {
  const planos = {}
  for (const side of LADOS) {
    const [foot, toe] = [side + 'Foot', side + 'ToeBase']
    const high = lugares[foot].map((p, i) => p.y + lugares[toe][i].y)
    const most = high.toSorted((a, b) => a - b)[Math.floor(high.length * 0.2)]
    const medio = (name) => {
      const sum = new THREE.Vector4()
      giros[name].forEach((q, i) => {
        if (high[i] <= most) sum.addScaledVector(q, sum.dot(q) < 0 ? -1 : 1)
      })
      return Q().copy(sum).normalize()
    }
    // Solo el rumbo, el del pie: la punta va derecha con el.
    const planted = medio(foot)
    const rumbo = Q().set(0, planted.y, 0, planted.w).normalize()
    for (const name of [foot, toe]) {
      const fix = medio(name).invert().multiply(rumbo)
      planos[name] = giros[name].map((q) => q.clone().multiply(fix))
    }
  }
  return planos
}

// La suela de cada pie: los puntos mas bajos del calzado, del talon a la punta, desde el
// tobillo, y cuanto sigue cada uno a la punta del pie (`w`, el peso de ToeBase).
const TRAMOS = 6
export function medirSuelas({ malla, huesos }) {
  const feet = {}
  for (const side of LADOS) {
    const [foot, toe] = [side + 'Foot', side + 'ToeBase'].map((name) => huesos.get(name).p)
    const rumbo = V().subVectors(toe, foot).setY(0)
    const largo = rumbo.length()
    rumbo.normalize()
    const bins = Array(TRAMOS).fill(null)
    malla.p.forEach((p, i) => {
      const [w, tip] = [side + 'Foot', side + 'ToeBase'].map(
        (name) => malla.pesos[i].get(name) || 0
      )
      if (w + tip < 0.9 || p.y > foot.y * 0.6) return
      const v = V().subVectors(p, foot)
      const n = Math.floor(((v.dot(rumbo) + largo) / (largo * 3.2)) * TRAMOS)
      if (n < 0 || n >= TRAMOS || (bins[n] && bins[n].p.y <= v.y)) return
      bins[n] = { p: v, w: tip / (w + tip) }
    })
    feet[side] = { puntos: bins.filter(Boolean), punta: V().subVectors(toe, foot) }
  }
  return feet
}

// ---------- el otro cuerpo ----------

// Cuanto queda del paso y de la flexion del heroe, y cuanto se le calma el torso. Con
// tunica larga todo es mas corto; quieto, nadie se para tan abierto como el.
const ENTERO = { paso: 1, baja: 1, calma: 0 }
const QUIETO = { paso: 0.45, baja: 0.35, calma: 0.45 }
const TUNICA = {
  Walk: { paso: 0.7, baja: 0.7, calma: 0 },
  Run: { paso: 0.5, baja: 0.6, calma: 0 },
  Fall: { paso: 0.25, baja: 0.6, calma: 0 },
  pelea: { paso: 0.5, baja: 0.4, calma: 0 }
}
const ritmoDe = (name, tunica) =>
  name === 'Idle' ? QUIETO : tunica ? TUNICA[name] || TUNICA.pelea : ENTERO

const marco = (a, b) => {
  const side = V().crossVectors(a, b).normalize()
  return Q().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(V().crossVectors(b, side), b, side)
  )
}

/**
 * Prepara un cuerpo para sus clips. `arma` es lo de medirArma, o null con las manos
 * vacias; si va en la derecha todo el clip se da vuelta: el heroe la lleva en la otra.
 * Con `soporte`, los clips llevan tambien el giro del soporte del arma (soporteDe).
 */
export function preparar(
  heroe,
  { malla, huesos },
  { arma = null, tunica = false, soporte = false } = {}
) {
  const espejo = !!arma && arma.mano === 'Right'
  const de = (name) => (espejo ? otro(name) : name)
  const s = (name) => {
    const p = heroe.p(de(name)).clone()
    return espejo ? p.setX(-p.x) : p
  }
  const t = (name) => huesos.get(name).p
  // El brazo y la pierna arrancan de la misma direccion que los del heroe.
  const alinear = new Map()
  for (const side of LADOS) {
    const arc = (a, b) => {
      const [to, from] = [s, t].map((at) =>
        at(side + b)
          .clone()
          .sub(at(side + a))
          .normalize()
      )
      return Q().setFromUnitVectors(from, to)
    }
    const yaw = (at) => {
      const d = at(side + 'ToeBase')
        .clone()
        .sub(at(side + 'Foot'))
      return Math.atan2(d.x, d.z)
    }
    alinear.set(side + 'Arm', arc('Arm', 'ForeArm'))
    alinear.set(side + 'ForeArm', arc('ForeArm', 'Hand'))
    // La mano del heroe no tiene dedos: sigue derecha al antebrazo.
    alinear.set(side + 'Hand', alinear.get(side + 'ForeArm'))
    alinear.set(side + 'UpLeg', arc('UpLeg', 'Leg'))
    alinear.set(side + 'Leg', arc('Leg', 'Foot'))
    // Las suelas ya apoyan en las dos poses: solo el rumbo de la punta.
    const rumbo = Q().setFromAxisAngle(ARRIBA, yaw(s) - yaw(t))
    alinear.set(side + 'Foot', rumbo).set(side + 'ToeBase', rumbo)
  }
  const cuerpo = {}
  for (const name of CUERPO) {
    if (name === 'head_end') continue
    const padre = cuerpo[huesos.get(name).padre] || null
    cuerpo[name] = {
      name,
      de: de(name),
      padre,
      base: alinear.get(name) || Q(),
      resto: t(name),
      offset: padre ? t(name).clone().sub(padre.resto) : null,
      q: Q(),
      p: V()
    }
  }
  const largo = (at, a, b) => at(a).distanceTo(at(b))
  const pierna = (at) =>
    LADOS.reduce((sum, side) => {
      const [hip, knee, foot] = ['UpLeg', 'Leg', 'Foot'].map((part) => side + part)
      return sum + largo(at, hip, knee) + largo(at, knee, foot) + at(foot).y
    }, 0) / 2
  const k = pierna(t) / pierna(s)
  const suelas = medirSuelas({ malla, huesos })
  // Donde se para quieto: los pies parejos, y nunca mas juntos que las caderas, que hay
  // modelos con un pie delante del otro.
  const punta = LADOS.map((side) => t(side + 'ToeBase'))
  const ancho = Math.max(
    (Math.abs(punta[0].x) + Math.abs(punta[1].x)) / 2,
    Math.abs(t('LeftUpLeg').x)
  )
  const legs = LADOS.map((side) => {
    const [hip, knee, foot, toe] = ['UpLeg', 'Leg', 'Foot', 'ToeBase'].map((part) => side + part)
    // `como` lleva cada punto a como lo ven los giros: la pose alineada o el espejo.
    const suela = ({ puntos, punta }, como) => {
      const joint = como(punta.clone())
      return {
        planta: joint,
        puntos: puntos.map(({ p, w }) => {
          const at = como(p.clone())
          return { p: at, d: at.clone().sub(joint), w }
        })
      }
    }
    return {
      side,
      de: de(side),
      hip: cuerpo[hip],
      knee: cuerpo[knee],
      foot: cuerpo[foot],
      toe: cuerpo[toe],
      l1: largo(t, hip, knee),
      l2: largo(t, knee, foot),
      suela: suela(suelas[side], (v) => v.applyQuaternion(alinear.get(foot))),
      suelaDe: suela(heroe.suelas[de(side)], (v) => (espejo ? v.setX(-v.x) : v)),
      planta: V(side === 'Left' ? ancho : -ancho, 0, (punta[0].z + punta[1].z) / 2),
      // La cadera del heroe es mas ancha: cada pie se arrima lo que le sobra.
      corre: t(hip).x - s(hip).x * k,
      goal: V(),
      alto: 0
    }
  })
  const arms = {}
  for (const side of LADOS) {
    const [arm, fore, hand] = ['Arm', 'ForeArm', 'Hand'].map((part) => side + part)
    arms[side] = {
      side,
      de: de(side),
      sign: side === 'Left' ? 1 : -1,
      arm: cuerpo[arm],
      fore: cuerpo[fore],
      hand: cuerpo[hand],
      l1: largo(t, arm, fore),
      l2: largo(t, fore, hand),
      vuelta: 0
    }
  }
  if (arma) {
    const arm = arms[arma.mano]
    // El puno en reposo: hacia donde salen los dedos y hacia donde el arma.
    const dedos = t(arma.mano + 'Hand')
      .clone()
      .sub(t(arma.mano + 'ForeArm'))
    arma = {
      ...arma,
      arm,
      libre: arms[otro(arma.mano)],
      marco: marco(dedos, arma.eje).invert(),
      // Larga: la cola pasa de la cintura al piso.
      larga: arma.cola > t('Hips').y * 0.7,
      dedos: null
    }
  }
  const [cadera, caderaDe] = [t('Hips'), s('Hips')]
  return { cuerpo, legs, arms, arma, k, espejo, tunica, soporte, cadera, caderaDe }
}

/**
 * El arma de un cuerpo del heroe, que no viene en la malla: la pone la pagina en el
 * soporte de la mano izquierda (hangHands en tripo-gente.js). Va por el medio del puno, en
 * `palma`, a lo largo de `eje`. Devuelve lo que pide preparar() y el soporte en reposo.
 */
export function soporteDe(heroe, huesos, { palma, eje }) {
  const mano = 'Left'
  const at = (name) => huesos.get(name).p
  const arc = V().subVectors(at('LeftHand'), at('LeftForeArm')).normalize()
  const de = V().subVectors(heroe.p('LeftHand'), heroe.p('LeftForeArm')).normalize()
  const q = Q().setFromUnitVectors(de, arc).multiply(heroe.soporte)
  const filo = V(0, Math.cos(MANGO), Math.sin(MANGO)).applyQuaternion(q)
  q.premultiply(Q().setFromUnitVectors(filo, eje))
  const agarre = V().subVectors(palma, at('LeftHand'))
  // Lo que cuelga una espada, para que en la caida no pase el piso.
  const arma = { mano, eje, agarre, punta: 0.3, cola: 0.06, gordo: { punta: 0.02, cola: 0.02 } }
  return { arma, p: agarre, q }
}

// Lo mas bajo de la suela, desde el tobillo, con el pie girado D y la punta T. Deja en
// `ball` donde queda la planta.
function suelo({ planta, puntos }, D, T, ball) {
  ball.copy(planta).applyQuaternion(D)
  const v = V()
  return Math.min(
    ...puntos.map(({ p, d, w }) => {
      const heel = v.copy(p).applyQuaternion(D).y
      return heel * (1 - w) + (ball.y + v.copy(d).applyQuaternion(T).y) * w
    })
  )
}

// La rodilla o el codo: de `from` a `to` doblando hacia el punto `pole`. Deja en `mid` la
// articulacion y en `end` hasta donde llego.
function dosHuesos(from, to, l1, l2, pole, mid, end) {
  const u = V().subVectors(to, from)
  const d = THREE.MathUtils.clamp(u.length(), Math.abs(l1 - l2) + 1e-5, (l1 + l2) * 0.9995)
  u.normalize()
  const n = V().subVectors(pole, from)
  n.addScaledVector(u, -n.dot(u)).normalize()
  const cos = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)
  mid
    .copy(from)
    .addScaledVector(u, l1 * cos)
    .addScaledVector(n, l1 * Math.sqrt(1 - cos * cos))
  end.copy(from).addScaledVector(u, d)
}

// El giro mas corto que lleva lo que iba de a hacia b a ir de a hacia c.
const arco = (a, b, c) =>
  Q().setFromUnitVectors(V().subVectors(b, a).normalize(), V().subVectors(c, a).normalize())

const ubicar = (bone) => bone.p.copy(bone.offset).applyQuaternion(bone.padre.q).add(bone.padre.p)

// Hasta donde un pie cuenta como apoyado, en alturas de cadera.
const AIRE = 0.08

/** Un clip del heroe para ese cuerpo: { nombre, tiempos, cadera, giros, velocidad }. */
export function pasar(heroe, modelo, nombre) {
  const clip = heroe.clips.get(nombre)
  const { cuerpo, legs, k, espejo } = modelo
  const { paso, baja, calma } = ritmoDe(nombre, modelo.tunica)
  const n = clip.tiempos.length
  const bones = Object.values(cuerpo)
  const hips = cuerpo.Hips
  const lugar = (name, i, to) => {
    to.copy(clip.lugares[name][i])
    return espejo ? to.setX(-to.x) : to
  }
  const espejar = (q) => (espejo ? q.set(q.x, -q.y, -q.z, q.w) : q)
  const giro = (name, i, to) => espejar(to.copy((clip.planos[name] || clip.giros[name])[i]))
  // Como lo hace el heroe, sin aplanarle el pie.
  const crudo = (name, i, to) => espejar(to.copy(clip.giros[name][i]))
  const TORSO = /^(Hips|Spine|neck|Head|\w+Shoulder|\w+Foot|\w+ToeBase)/
  const [ball, a, v, mid, end, pole] = Array.from({ length: 6 }, () => V())
  const [D, T] = [Q(), Q()]

  // Lo que se despega cada pie. La altura a la que apoya es la de siempre entre los
  // cuadros en que anda cerca del piso: al despegar, la punta se le hunde un poco.
  const altos = legs.map(({ de, suelaDe }) => {
    const low = clip.tiempos.map((_, i) => {
      crudo(de + 'Foot', i, D)
      crudo(de + 'ToeBase', i, T)
      return lugar(de + 'Foot', i, a).y + suelo(suelaDe, D, T, ball)
    })
    const down = low.filter((y) => y < Math.min(...low) + AIRE * modelo.caderaDe.y).sort()
    const level = down[Math.floor(down.length * 0.6)]
    return low.map((y) => Math.max(0, y - level) * k * paso)
  })
  const llevar = porte(nombre, clip, modelo, paso)
  const cadera = new Float32Array(n * 3)
  const giros = new Map(bones.map(({ name }) => [name, new Float32Array(n * 4)]))
  const soporte =
    modelo.soporte && modelo.arma ? { name: 'Arma', padre: modelo.arma.arm.hand } : null
  if (soporte) giros.set('Arma', new Float32Array(n * 4))
  const plantas = legs.map(() => new Float32Array(n))
  // Los que se repiten van dos veces: la segunda arranca de donde termino la primera.
  for (let j = 0; j < n * 2; j++) {
    const i = j % n
    for (const bone of bones) {
      giro(bone.de, i, bone.q).multiply(bone.base)
      if (calma && TORSO.test(bone.name)) bone.q.slerp(Q(), calma)
    }
    lugar('Hips', i, hips.p).sub(modelo.caderaDe).multiplyScalar(k)
    hips.p.multiply(v.set(paso, baja, paso)).add(modelo.cadera)

    // Los pies: donde pisa el heroe.
    legs.forEach((leg, side) => {
      lugar(leg.de + 'Foot', i, a)
      a.add(ball.copy(leg.suelaDe.planta).applyQuaternion(crudo(leg.de + 'Foot', i, D)))
      leg.goal.set(a.x * k + leg.corre, 0, a.z * k).lerp(leg.planta, 1 - paso)
      leg.alto = altos[side][i]
      // La punta y el pie ya giraron: se saca lo que `base` les puso.
      D.copy(leg.foot.q).multiply(T.copy(leg.foot.base).invert())
      T.copy(leg.toe.base).invert().premultiply(leg.toe.q)
      leg.goal.y = leg.alto - suelo(leg.suela, D, T, ball)
      leg.goal.x -= ball.x
      leg.goal.z -= ball.z
    })
    // Si una pierna no llega, baja la cadera.
    let drop = 0
    for (const { hip, goal, l1, l2 } of legs) {
      v.copy(hip.offset).applyQuaternion(hips.q).add(hips.p)
      const reach = (l1 + l2) * 0.998
      const flat = Math.hypot(goal.x - v.x, goal.z - v.z)
      if (flat < reach) drop = Math.max(drop, v.y - goal.y - Math.sqrt(reach ** 2 - flat ** 2))
    }
    hips.p.y -= Math.min(drop, modelo.cadera.y * 0.12)
    for (const bone of bones) if (bone.padre) ubicar(bone)
    legs.forEach((leg, side) => {
      // La rodilla siempre dobla hacia el frente del muslo, como la dejo el heroe.
      pole
        .set(0, 0, 1)
        .applyQuaternion(giro(leg.de + 'UpLeg', i, D))
        .add(leg.hip.p)
      dosHuesos(leg.hip.p, leg.goal, leg.l1, leg.l2, pole, mid, end)
      leg.hip.q.premultiply(arco(leg.hip.p, leg.knee.p, mid))
      leg.knee.q.premultiply(arco(leg.knee.p, leg.foot.p, v.copy(end).sub(mid).add(leg.knee.p)))
      leg.knee.p.copy(mid)
      leg.foot.p.copy(end)
      plantas[side][i] = leg.alto < 0.004 ? ubicar(leg.toe).z : NaN
    })
    llevar(i)
    if (soporte) {
      // Como lo tiene el heroe, pero siempre por el medio del puno.
      v.copy(modelo.arma.eje).applyQuaternion(soporte.padre.q)
      soporte.q = Q().setFromUnitVectors(clip.arma[i], v).multiply(clip.soportes[i])
    }

    for (const { name, padre, q } of soporte ? [...bones, soporte] : bones) {
      const local = padre ? D.copy(padre.q).invert().multiply(q) : D.copy(q)
      const out = giros.get(name)
      // Del mismo lado que el cuadro anterior: la mezcla va por el camino corto.
      if (i && local.dot(T.fromArray(out, i * 4 - 4)) < 0) {
        local.set(-local.x, -local.y, -local.z, -local.w)
      }
      local.normalize().toArray(out, i * 4)
    }
    hips.p.toArray(cadera, i * 3)
  }
  return { nombre, tiempos: clip.tiempos, cadera, giros, velocidad: marcha(plantas) }
}

const ARRIBA_DE_LA_CADERA = /^(Spine|neck$|Head$|(Left|Right)(Shoulder|Arm|ForeArm|Hand)$)/

/**
 * Un gesto para ese cuerpo, de la cintura para arriba: { nombre, tiempos, giros }. Los
 * giros son contra una cadera derecha: las piernas siguen en lo suyo. `ocupados` son los
 * lados cuyo brazo no se mueve. `reposo` da el giro en reposo de los huesos del cuerpo; sin
 * el, van derechos, como en los archivos horneados.
 */
export function gesto(fuente, modelo, nombre, forma, resto = {}) {
  const { de, desde = 0, hasta = Infinity, tronco = 1 } = forma
  const { ocupados = [], reposo = () => Q() } = resto
  const clip = fuente.clips.get(de)
  const { cuerpo, espejo } = modelo
  // Al inclinarse con un baculo apoyado, el baculo se levantaria del piso.
  const inclina = tronco * (modelo.arma && modelo.arma.larga ? 0.25 : 1)
  const usados = [...clip.tiempos.keys()].filter(
    (i) => clip.tiempos[i] >= desde && clip.tiempos[i] <= hasta
  )
  const n = usados.length
  const bones = Object.values(cuerpo)
  const quieto = (name) => ocupados.some((side) => name.startsWith(side))
  const giros = new Map(
    bones
      .filter(({ name }) => ARRIBA_DE_LA_CADERA.test(name) && !quieto(name))
      .map(({ name }) => [name, new Float32Array(n * 4)])
  )
  const llevar = porte(nombre, clip, { ...modelo, arma: null }, 1)
  const [D, T, P, frente] = [Q(), Q(), Q(), Q()]
  // La segunda vuelta no hace falta: un gesto no se repite.
  usados.forEach((i, j) => {
    // Hacia donde mira la cadera de la original no cuenta; si se inclina, si.
    const { y, w } = clip.giros.Hips[i]
    frente.set(0, -y, 0, w).normalize()
    for (const bone of bones) {
      if (!ARRIBA_DE_LA_CADERA.test(bone.name)) {
        bone.q.identity()
        if (bone.padre) ubicar(bone)
        else bone.p.copy(modelo.cadera)
        continue
      }
      bone.q.multiplyQuaternions(frente, clip.giros[bone.de][i])
      if (espejo) bone.q.set(bone.q.x, -bone.q.y, -bone.q.z, bone.q.w)
      bone.q.multiply(bone.base)
      if (bone.name.startsWith('Spine')) bone.q.slerp(P.identity(), 1 - inclina)
      if (/^(neck|Head)$/.test(bone.name)) bone.q.slerp(P.identity(), (1 - inclina) * 0.4)
      ubicar(bone)
    }
    llevar(i)
    for (const [name, out] of giros) {
      const { q, padre } = cuerpo[name]
      P.multiplyQuaternions(padre.q, reposo(padre.name)).invert()
      const local = D.multiplyQuaternions(q, reposo(name)).premultiply(P)
      if (j && local.dot(T.fromArray(out, j * 4 - 4)) < 0) {
        local.set(-local.x, -local.y, -local.z, -local.w)
      }
      local.normalize().toArray(out, j * 4)
    }
  })
  const start = clip.tiempos[usados[0]]
  const tiempos = Float32Array.from(usados, (i) => clip.tiempos[i] - start)
  return { nombre, tiempos, cadera: null, giros }
}

// A cuanto se va para atras el pie apoyado: lo que hay que avanzar para que no patine.
function marcha(plantas) {
  const pasos = plantas.flatMap((z) => Array.from(z.subarray(1), (one, i) => (z[i] - one) * FPS))
  const fast = pasos.filter((v) => v > 0).sort((a, b) => a - b)
  return fast.length ? fast[fast.length >> 1] : 0
}

// ---------- los brazos y el arma en la mano ----------

// Lo mas que se dobla la muneca para seguir al arma, en radianes.
const MUNECA = 1.05
const PISO = 0.004
// Lo que se separan las manos del cuerpo, en largos de brazo: el heroe tiene los hombros
// mucho mas anchos y con sus angulos las manos se cruzarian.
const ANCHO = { suelta: 0.14, tunica: 0.2 }

// El baculo fuera de la pelea.
const LARGA = { Idle: 'apoyada', Walk: 'paso', Run: 'diagonal', Fall: 'caida' }

/** Lo que hacen los brazos en cada cuadro, despues de las piernas. */
function porte(nombre, clip, modelo, paso) {
  const { arma, arms, espejo, k } = modelo
  const [mid, end, goal, want, pole, f, v] = Array.from({ length: 7 }, () => V())
  const [D, swing, twist] = [Q(), Q(), Q()]

  // Pone la mano en `goal`, con el codo hacia `pole` (un punto).
  function alcanzar(limb) {
    const before = V().subVectors(limb.hand.p, limb.fore.p).normalize()
    dosHuesos(limb.arm.p, goal, limb.l1, limb.l2, pole, mid, end)
    limb.arm.q.premultiply(arco(limb.arm.p, limb.fore.p, mid))
    D.setFromUnitVectors(before, V().subVectors(end, mid).normalize())
    limb.fore.q.premultiply(D)
    limb.hand.q.premultiply(D)
    limb.fore.p.copy(mid)
    limb.hand.p.copy(end)
  }

  // Lleva el eje del arma hacia `want`. El puno puede girar alrededor del arma: queda
  // como menos dobla la muneca, y si el arma va en linea con el brazo, como estaba.
  function empunar(limb) {
    const { hand, fore } = limb
    f.subVectors(hand.p, fore.p).normalize()
    v.copy(f)
    if (arma.dedos) v.addScaledVector(arma.dedos, 0.35)
    arma.dedos = v.addScaledVector(want, -v.dot(want)).normalize().clone()
    D.copy(marco(arma.dedos, want).multiply(arma.marco)).multiply(twist.copy(hand.q).invert())
    // La vuelta alrededor del antebrazo, del lado mas cerca de la anterior: sin esto,
    // cerca de media vuelta salta. La mitad se la lleva el antebrazo.
    let angle = 2 * Math.atan2(D.x * f.x + D.y * f.y + D.z * f.z, D.w)
    angle -= Math.PI * 2 * Math.round((angle - limb.vuelta) / (Math.PI * 2))
    limb.vuelta = angle
    twist.setFromAxisAngle(f, angle)
    swing.copy(D).multiply(D.copy(twist).invert())
    if (swing.w < 0) swing.set(-swing.x, -swing.y, -swing.z, -swing.w)
    const bend = 2 * Math.acos(Math.min(1, swing.w))
    if (bend > MUNECA) swing.slerp(D.identity(), 1 - MUNECA / bend)
    hand.q.premultiply(twist).premultiply(swing)
    fore.q.premultiply(twist.setFromAxisAngle(f, angle * 0.5))
  }

  // Desde la pose T y no desde los giros del heroe: apoyada en el piso, el arma queda
  // quieta aunque el cuerpo se mueva.
  function deReposo(limb) {
    for (const bone of [limb.arm, limb.fore, limb.hand]) {
      bone.q.identity()
      if (bone !== limb.arm) ubicar(bone)
    }
  }

  function separarMano(limb) {
    const long = limb.l1 + limb.l2
    goal.copy(limb.hand.p)
    goal.x += limb.sign * (modelo.tunica ? ANCHO.tunica : ANCHO.suelta) * long
    // Nunca pegada al hombro: el brazo plegado del todo gira de golpe.
    v.subVectors(goal, limb.arm.p)
    if (v.length() < 0.42 * long) goal.copy(limb.arm.p).addScaledVector(v.normalize(), 0.42 * long)
    codo(limb)
    alcanzar(limb)
    if (modelo.tunica) colgarManga(limb)
  }

  // La manga ancha cuelga del brazo en la pose T; con el brazo bajo queda hacia la cadera
  // y se mete en la ropa. El brazo gira sobre si mismo hacia donde colgaria atras y
  // afuera, pero a medias: del todo parece un ala.
  function colgarManga({ sign, arm, fore, hand }) {
    f.subVectors(hand.p, fore.p).normalize()
    v.set(0, -1, 0).applyQuaternion(fore.q)
    v.addScaledVector(f, -v.dot(f)).normalize()
    want.set(sign * 0.5, -1, -0.8).normalize()
    want.addScaledVector(f, -want.dot(f)).normalize()
    const angle = Math.atan2(pole.crossVectors(v, want).dot(f), v.dot(want)) * 0.5
    fore.q.premultiply(twist.setFromAxisAngle(f, angle))
    f.subVectors(fore.p, arm.p).normalize()
    arm.q.premultiply(twist.setFromAxisAngle(f, angle / 2))
  }

  // El codo donde estaba; con el brazo casi estirado, afuera y abajo.
  function codo(limb) {
    pole.copy(limb.fore.p)
    pole.x += limb.sign * 0.02 * limb.l1
    pole.y -= 0.02 * limb.l1
  }

  if (!arma) return () => LADOS.forEach((side) => separarMano(arms[side]))

  const limb = arma.arm
  const modo = (arma.larga && LARGA[nombre]) || 'clip'
  // El brazo de verdad: el de un puno que agarra suele salir con la muneca corrida.
  const reach = Math.min(limb.l1 + limb.l2, arma.libre.l1 + arma.libre.l2)
  const hombro = limb.arm.resto
  arma.dedos = null
  limb.vuelta = 0

  // Al caminar, la cola pisa con el pie contrario, que ya va y viene con el piso.
  const foot = modo === 'paso' && modelo.legs.find((leg) => leg.side !== limb.side)
  const adelante = (i) => clip.lugares[foot.de + 'ToeBase'][i].z * k
  const medio =
    foot && clip.tiempos.reduce((sum, _, i) => sum + adelante(i), 0) / clip.tiempos.length

  // Cuanto cuelga la punta mas baja del arma con ese eje, desde la mano.
  const cuelga = (way) => {
    const flat = Math.sqrt(Math.max(0, 1 - way.y * way.y))
    const { punta, cola, gordo } = arma
    return Math.min(way.y * punta - flat * gordo.punta, -way.y * cola - flat * gordo.cola)
  }

  // Que ninguna punta baje del piso: sube la mano hasta el hombro y, si no alcanza,
  // acuesta el arma. Deja en `goal` la mano y en `want` el eje.
  function sobreElPiso() {
    const low = goal.y + cuelga(want)
    if (low < PISO) goal.y += Math.min(PISO - low, Math.max(0, limb.arm.p.y - goal.y))
    const most = Math.max(0, goal.y - PISO) / (want.y > 0 ? arma.cola : arma.punta)
    if (Math.abs(want.y) <= most) return
    // La cola se va para afuera y adelante, lejos de la ropa.
    v.set(want.x - limb.sign * 0.12, 0, want.z - 0.06).normalize()
    const y = Math.sign(want.y) * Math.min(1, most)
    want
      .copy(v)
      .multiplyScalar(Math.sqrt(1 - y * y))
      .setY(y)
  }

  return (i) => {
    separarMano(arma.libre)
    if (modo === 'apoyada' || modo === 'paso') {
      // La cola en el piso, al costado y adelante; la mano arriba, a su largo.
      const step = foot ? (adelante(i) - medio) * paso : 0
      const lean = step * 0.65
      const high = Math.sqrt(arma.cola ** 2 - lean ** 2)
      goal.set(
        hombro.x + limb.sign * 0.5 * reach,
        PISO + high,
        hombro.z + 0.5 * reach + step - lean
      )
      if (foot) goal.y += foot.alto
      want.set(0, high, -lean).normalize()
      deReposo(limb)
      pole.set(limb.arm.p.x + limb.sign * 0.5, limb.arm.p.y - 1, limb.arm.p.z - 0.25)
    } else if (modo === 'diagonal') {
      // Corriendo: la punta adelante, y el brazo acompana apenas.
      const { [limb.de + 'Hand']: hand, [limb.de + 'Arm']: arm } = clip.lugares
      const sway = (hand[i].z - arm[i].z) * k * 0.25
      goal
        .set(limb.sign * 0.32, -0.5, 0.45)
        .multiplyScalar(reach)
        .add(limb.arm.p)
      goal.z += sway
      want.set(0, 0.6, 0.8 + sway).normalize()
      sobreElPiso()
      deReposo(limb)
      pole.set(limb.arm.p.x + limb.sign * 0.5, limb.arm.p.y - 0.8, limb.arm.p.z - 0.8)
    } else {
      separarMano(limb)
      want.copy(clip.arma[i])
      if (espejo) want.x = -want.x
      goal.copy(limb.hand.p)
      // Parada, mas afuera: que no cruce la ropa.
      if (arma.larga) goal.x += limb.sign * 0.22 * reach * Math.max(0, want.y)
      if (modo === 'caida') {
        v.set(-limb.sign * 0.25, 0.3, 0.95).normalize()
        want.lerp(v, suave((clip.tiempos[i] - 0.1) / 0.4)).normalize()
      }
      sobreElPiso()
      codo(limb)
    }
    alcanzar(limb)
    empunar(limb)
    // La muneca puede no llegar a `want`: lo que falte lo sube el brazo.
    for (let n = 0; n < 2; n++) {
      const low = limb.hand.p.y + cuelga(v.copy(arma.eje).applyQuaternion(limb.hand.q))
      if (low >= PISO) break
      goal.copy(limb.hand.p)
      goal.y += PISO - low
      pole.copy(limb.fore.p)
      alcanzar(limb)
      empunar(limb)
    }
  }
}
