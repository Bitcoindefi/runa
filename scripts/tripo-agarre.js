// Como lleva el heroe lo que tiene en las manos. Los clips mueven los brazos como si no
// llevaran nada: con un agarre fijo el escudo queda detras del codo y la espada, acostada a
// la altura del cinto. Aca se corrige despues de mezclarlos, en cada cuadro:
//
//  - El brazo del escudo se dobla por delante del cuerpo y el escudo va derecho, con la
//    cara hacia afuera. En guardia sube y cubre el pecho.
//  - Fuera de la pelea el arma baja: la punta al piso y adelante, o parada si es larga. En
//    la pelea manda el clip, que la trae apuntada.
//
// Las direcciones van en los ejes del cuerpo: +x su izquierda, +y arriba y +z adelante.
import * as THREE from 'three'

const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize()

// El brazo del escudo en cada momento: hacia donde van el brazo y el antebrazo, adonde mira
// la cara del escudo y cuanto manda esto sobre el clip (lo que falta es su balanceo).
const ESCUDO = {
  quieto: {
    brazo: dir(-0.26, -0.92, 0.28),
    antebrazo: dir(0.66, -0.2, 0.72),
    cara: dir(-0.5, 0.05, 0.86),
    manda: 0.9
  },
  corre: {
    brazo: dir(-0.34, -0.9, 0.2),
    antebrazo: dir(0.58, -0.06, 0.81),
    cara: dir(-0.58, 0.05, 0.81),
    manda: 0.78
  },
  guardia: {
    brazo: dir(-0.3, -0.66, 0.69),
    antebrazo: dir(0.84, 0.14, 0.52),
    cara: dir(-0.25, 0.06, 0.97),
    manda: 0.85
  }
}

// El brazo del arma fuera de la pelea.
const ARMA = {
  quieto: { brazo: dir(0.3, -0.95, 0.02), antebrazo: dir(0.16, -0.88, 0.44), manda: 0.85 },
  corre: { brazo: dir(0.3, -0.95, 0.02), antebrazo: dir(0.16, -0.88, 0.44), manda: 0.3 }
}

// Hacia donde apunta cada arma cuando no se pelea. Las largas van paradas.
const ABAJO = dir(0.2, -0.74, 0.64)
const PARADA = dir(0.05, 1, 0.1)
const PUNTA = {
  spear: PARADA,
  staff: PARADA,
  longbow: PARADA,
  warhammer: dir(0.2, -0.56, 0.8),
  crossbow: dir(0.1, -0.5, 0.86)
}

// Lo que dobla la muneca para apuntar el arma, en radianes: el resto lo gira el puno.
const MUNECA = 0.6
// Donde va el centro del escudo: del codo a la muneca, y despegado del brazo (en metros, en
// un cuerpo de 2,1).
const ALTURA = 0.7
const AIRE = 0.11

/** Hacia donde apunta un arma (su id) fuera de la pelea. */
export const puntaDe = (arma) => PUNTA[arma] || ABAJO

/**
 * El agarre de un cuerpo del heroe ya con sus soportes (gente.js hangHands, heroes.js
 * tomarArma). Devuelve { mover(dt, lleva) }, que va despues de mezclar los clips. `lleva` es
 * { corre, fighter }: si corre y su Fighter (golpes.js), o null. Que arma es lo dice la
 * pieza (`userData.grip`, de handPiece en la pagina).
 */
export function crearAgarre(object, { left_hand: mano, right_hand: brazo }, height) {
  const hueso = (name) => object.getObjectByName(name)
  const [lArm, lFore, lHand] = ['LeftArm', 'LeftForeArm', 'LeftHand'].map(hueso)
  const [rArm, rFore, rHand] = ['RightArm', 'RightForeArm', 'RightHand'].map(hueso)
  if (![lArm, lFore, lHand, rArm, rFore, rHand, mano, brazo].every(Boolean)) return null

  // El mezclador solo escribe un hueso si su clip cambio: antes de corregirlo otra vez hay
  // que dejarlo como lo puso, o el giro se suma cuadro a cuadro.
  const tocados = [lArm, lFore, lHand, rArm, rFore, mano].map((node) => ({
    node,
    era: new THREE.Quaternion(),
    puse: null
  }))
  function devolver() {
    for (const one of tocados) {
      if (one.puse && one.node.quaternion.equals(one.puse)) one.node.quaternion.copy(one.era)
      one.era.copy(one.node.quaternion)
    }
  }
  function anotar() {
    for (const one of tocados) {
      one.puse = (one.puse || new THREE.Quaternion()).copy(one.node.quaternion)
    }
  }

  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const want = new THREE.Vector3()
  const up = new THREE.Vector3()
  const side = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  const world = new THREE.Quaternion()
  const host = new THREE.Quaternion()
  const nada = new THREE.Quaternion()
  const basis = new THREE.Matrix4()
  const alMundo = (out, v) => out.copy(v).transformDirection(object.matrixWorld)

  // Suma `turn`, que esta en los ejes del mundo, al giro de un hueso.
  function girar(node) {
    node.getWorldQuaternion(world).premultiply(turn)
    node.parent.getWorldQuaternion(host).invert()
    node.quaternion.copy(host.multiply(world))
    node.updateMatrixWorld(true)
  }
  function apuntar(node, hacia, v, k) {
    node.getWorldPosition(a)
    b.setFromMatrixPosition(hacia.matrixWorld).sub(a).normalize()
    turn.setFromUnitVectors(b, alMundo(want, v))
    turn.slerpQuaternions(nada, turn.clone(), k)
    girar(node)
  }

  // De 0 a 1, suavizados: si corre, si esta en guardia y si se cae.
  const va = { corre: 0, guardia: 0, cae: 0 }
  const mezcla = new THREE.Vector3()
  const entre = (poses, parte) => {
    mezcla.copy(poses.quieto[parte]).lerp(poses.corre[parte], va.corre)
    if (poses.guardia) mezcla.lerp(poses.guardia[parte], va.guardia)
    return mezcla.normalize()
  }
  const manda = (poses) => {
    const k = THREE.MathUtils.lerp(poses.quieto.manda, poses.corre.manda, va.corre)
    return poses.guardia ? THREE.MathUtils.lerp(k, poses.guardia.manda, va.guardia) : k
  }

  function moverEscudo() {
    const pieza = brazo.children[0]
    if (!pieza) return
    const k = 1 - va.cae
    apuntar(rArm, rFore, entre(ESCUDO, 'brazo'), manda(ESCUDO) * k)
    apuntar(rFore, rHand, entre(ESCUDO, 'antebrazo'), manda(ESCUDO) * k)
    // La cara sale derecho del antebrazo, lo mas cerca que se pueda de la pedida, y el
    // escudo queda parado. Al caerse acompana al cuerpo, no al piso.
    a.setFromMatrixPosition(rFore.matrixWorld)
    b.setFromMatrixPosition(rHand.matrixWorld)
    const eje = side.subVectors(b, a).normalize()
    alMundo(want, entre(ESCUDO, 'cara'))
    want.addScaledVector(eje, -want.dot(eje)).normalize()
    alMundo(up, object.up)
    up.addScaledVector(want, -up.dot(want)).normalize()
    a.lerp(b, ALTURA).addScaledVector(want, (AIRE * height) / 2.1)
    basis.makeBasis(side.crossVectors(up, want), up, want)
    world.setFromRotationMatrix(basis)
    brazo.parent.getWorldQuaternion(host).invert()
    brazo.quaternion.copy(host.multiply(world))
    brazo.position.copy(brazo.parent.worldToLocal(a))
    // El giro y el lugar de la pieza son para el agarre fijo de los vecinos.
    pieza.position.set(0, 0, 0)
    pieza.quaternion.identity()
  }

  function moverArma(pelea) {
    const pieza = mano.children.find((one) => one.userData.grip)
    const k = (1 - pelea) * (1 - va.guardia) * (1 - va.cae)
    if (!pieza || k < 0.001) return
    apuntar(lArm, lFore, entre(ARMA, 'brazo'), manda(ARMA) * k)
    apuntar(lFore, lHand, entre(ARMA, 'antebrazo'), manda(ARMA) * k)
    // La punta: primero dobla la muneca, hasta donde da, y el resto gira en el puno.
    for (const [node, tope] of [
      [lHand, MUNECA],
      [mano, Math.PI]
    ]) {
      b.set(0, 1, 0).applyQuaternion(pieza.getWorldQuaternion(world))
      turn.setFromUnitVectors(b, alMundo(want, puntaDe(pieza.userData.grip)))
      const lejos = nada.angleTo(turn)
      const parte = lejos > tope ? tope / lejos : 1
      // La muneca va por su parte; el puno cierra lo que quede.
      turn.slerpQuaternions(nada, turn.clone(), parte * k)
      girar(node)
    }
  }

  return {
    mover(dt, { corre = false, fighter = null } = {}) {
      const paso = Math.min(1, dt * 9)
      const cae = fighter ? fighter.layers.find((layer) => layer.name === 'Fall') : null
      va.corre += ((corre ? 1 : 0) - va.corre) * paso
      va.guardia += ((fighter && fighter.style ? 1 : 0) - va.guardia) * paso
      va.cae = cae ? cae.k : 0
      devolver()
      object.updateWorldMatrix(true, true)
      moverEscudo()
      moverArma(fighter ? fighter.share : 0)
      anotar()
    }
  }
}
