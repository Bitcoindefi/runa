// Los clips de pelea en la pagina: baja assets/animaciones/heroe-pelea.glb una vez y
// arma un Fighter (golpes.js) para cada cuerpo con el esqueleto del heroe. El GLB no
// trae malla: sus clips se atan por el nombre de los huesos. Un modelo propio (gente.js)
// trae los suyos, con los mismos nombres y tiempos, hechos para sus proporciones.
import * as THREE from 'three'
import { FILE, Fighter, MOVES, SOCKET, VERSION } from './golpes.js'

// Las piernas y la cadera, que siguen con Walk o Run cuando se pega caminando.
const LEGS = /^(?:Hips|(?:Left|Right)(?:UpLeg|Leg|Foot|ToeBase))\./
// El primer hueso del torso: su giro cuelga de la cadera.
const WAIST = 'Spine02.quaternion'
const HIPS = 'Hips.quaternion'

/**
 * El clip en sus tres partes (golpes.js PARTS). La cadera de la guardia mira de
 * costado; la que camina, al frente. Para que el pecho quede igual, en la parte girada
 * la cintura se lleva el giro que la cadera deja de hacer (`rest` es el de la cadera
 * derecha).
 */
function partsOf(clip, rest) {
  const legs = clip.tracks.filter((track) => LEGS.test(track.name))
  const chest = clip.tracks.filter((track) => !LEGS.test(track.name))
  const tracks = [...chest]
  const waist = tracks.findIndex((track) => track.name === WAIST)
  const hips = clip.tracks.find((track) => track.name === HIPS)
  if (waist >= 0 && hips) {
    const own = tracks[waist]
    const [sampleHips, sampleWaist] = [hips, own].map((track) => track.createInterpolant())
    const times = [...new Set([...hips.times, ...own.times])].sort((a, b) => a - b)
    const back = rest.clone().invert()
    const hip = new THREE.Quaternion()
    const turn = new THREE.Quaternion()
    const values = []
    for (const time of times) {
      hip.fromArray(sampleHips.evaluate(time))
      turn.fromArray(sampleWaist.evaluate(time))
      values.push(...turn.premultiply(hip).premultiply(back).toArray())
    }
    tracks[waist] = new THREE.QuaternionKeyframeTrack(WAIST, times, values)
  }
  const part = (name, list) => new THREE.AnimationClip(clip.name + name, clip.duration, list)
  return {
    legs: part('_legs', legs),
    chest: part('_chest', chest),
    turned: part('_turned', tracks)
  }
}

// La flecha puesta en el arco mientras lo tensa: va del dedo que la sostiene hacia
// adelante, por el soporte del arma (su +z apunta al blanco). El GLB del arco no la
// trae. Una geometria y un material para todos.
const ARROW = { length: 0.82, from: 0.1 }
let arrowParts = null
function arrowMesh() {
  if (!arrowParts) {
    arrowParts = [
      new THREE.CylinderGeometry(0.012, 0.012, ARROW.length, 5).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xe8d8a0, roughness: 0.8 })
    ]
  }
  const mesh = new THREE.Mesh(...arrowParts)
  mesh.visible = false
  return mesh
}

// El arco de un modelo propio va cosido a su mano y no hay soporte que diga para donde
// apunta: la flecha sale de la mano que tensa hacia donde mira el cuerpo, que es a quien
// le tira, y pasa a media distancia de las dos manos.
const FRONT = new THREE.Vector3(0, 0, 1)
const ahead = new THREE.Vector3()
const across = new THREE.Vector3()
const turned = new THREE.Quaternion()
function aim(arrow, { socket, object, bow, tail }) {
  object.getWorldDirection(ahead).applyQuaternion(socket.getWorldQuaternion(turned).invert())
  socket.worldToLocal(bow.getWorldPosition(across)).sub(tail)
  across.addScaledVector(ahead, -across.dot(ahead)).multiplyScalar(0.5)
  arrow.quaternion.setFromUnitVectors(FRONT, ahead)
  arrow.position.addVectors(tail, across).addScaledVector(ahead, ARROW.length / 2)
}

/**
 * `load(url)` baja el GLB. Devuelve { load(), ready(), fighter({ object, mixer,
 * socket, own }) }: fighter arma la pelea de un cuerpo, con `mixer` el que ya mueve sus
 * pasos y `socket` el soporte de su mano izquierda (gente.js hangHands), o null si
 * los clips todavia no estan. `own` es lo de un modelo propio: sus `clips`, la cadera
 * derecha (`rest`), en que mano lleva el arma (`arma`: 'left', 'right' o null) y si la
 * lleva en el soporte y no cosida (`soporte`, los cuerpos del heroe).
 */
export function createFights({ load }) {
  let clips = null
  let asked = null
  // Los de cada modelo propio, ya en partes: una vez por GLB.
  const ownClips = new WeakMap()
  function partsIn(own) {
    if (!ownClips.has(own.clips)) {
      const fights = own.clips.filter((clip) => Object.hasOwn(MOVES, clip.name))
      const parts = fights.map((clip) => [clip.name, partsOf(clip, own.rest)])
      ownClips.set(own.clips, new Map(parts))
    }
    return ownClips.get(own.clips)
  }

  function ask() {
    if (!asked) {
      asked = load(FILE + '?v=' + VERSION)
        .then((gltf) => {
          const hips = gltf.scene.getObjectByName('Hips')
          clips = new Map(
            gltf.animations.map((clip) => [clip.name, partsOf(clip, hips.quaternion)])
          )
        })
        .catch((error) => {
          console.warn('sin los clips de pelea: quedan los golpes simples', error)
        })
    }
    return asked
  }

  function fighter({ object, mixer, socket, own = null }) {
    // El modelo propio tambien espera: sin los del heroe nadie pelea con clips (ready), y
    // pradera.js reparte los golpes con otros tiempos.
    if (!clips || !socket) return null
    const parts = own ? partsIn(own) : clips
    socket.name = SOCKET
    const { base } = socket.userData
    // El arma de un vecino va en la piel y sus clips no giran el soporte; los de un cuerpo
    // del heroe lo giran todos, tambien los pasos.
    if (base && !own) {
      // El giro de reposo del arma, siempre puesto: los pasos no traen el suyo y la
      // mezcla necesita de donde salir y adonde volver.
      const still = new THREE.AnimationClip('Arma_quieta', 1, [
        new THREE.QuaternionKeyframeTrack(SOCKET + '.quaternion', [0], base.toArray())
      ])
      mixer.clipAction(still, object).play()
    }
    const actions = new Map()
    const body = new Fighter((name, part) => {
      const key = name + ' ' + part
      if (!actions.has(key)) {
        const action = mixer.clipAction(parts.get(name)[part], object)
        // El reloj lo lleva el Fighter.
        action.timeScale = 0
        actions.set(key, action)
      }
      return actions.get(key)
    })
    // Con que mano tensa el arco: la otra lo sostiene. Sin arco en la mano no hay flecha.
    const hands = ['LeftHand', 'RightHand'].map((name) => object.getObjectByName(name))
    const [bow, fingers] = own && own.arma === 'right' ? hands.reverse() : hands
    const strung = !!bow && !!fingers && (!own || !!own.arma)
    const tail = new THREE.Vector3()
    let arrow = null
    const update = body.update
    body.update = function (...time) {
      update.apply(this, time)
      const shot = this.layers.find((layer) => layer.name === 'Shoot')
      const drawing = strung && !!shot && shot.t > ARROW.from && shot.t < MOVES.Shoot.lands
      if (drawing && !arrow) arrow = arrowMesh()
      if (!arrow) return
      // Cambiar de arma vacia el soporte: la flecha vuelve con el proximo tiro.
      if (drawing && arrow.parent !== socket) socket.add(arrow)
      arrow.visible = drawing
      if (!drawing) return
      // Con los huesos del cuadro anterior: la mano que tensa casi no se mueve en uno.
      socket.worldToLocal(fingers.getWorldPosition(tail))
      if (own && !own.soporte) return aim(arrow, { socket, object, bow, tail })
      arrow.position.set(0, 0, Math.min(0, tail.z) + ARROW.length / 2)
    }
    return body
  }

  return { load: ask, ready: () => !!clips, fighter }
}
