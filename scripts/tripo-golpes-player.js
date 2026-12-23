// Los clips de pelea en la pagina: baja assets/animaciones/heroe-pelea.glb una vez y
// arma un Fighter (golpes.js) para cada cuerpo con el esqueleto del heroe. El GLB no
// trae malla: sus clips se atan por el nombre de los huesos.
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

/**
 * `load(url)` baja el GLB. Devuelve { load(), ready(), fighter({ object, mixer,
 * socket }) }: fighter arma la pelea de un cuerpo, con `mixer` el que ya mueve sus
 * pasos y `socket` el soporte de su mano izquierda (gente.js hangHands), o null si
 * los clips todavia no estan.
 */
export function createFights({ load }) {
  let clips = null
  let asked = null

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

  function fighter({ object, mixer, socket }) {
    if (!clips || !socket) return null
    socket.name = SOCKET
    const { base } = socket.userData
    if (base) {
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
        const action = mixer.clipAction(clips.get(name)[part], object)
        // El reloj lo lleva el Fighter.
        action.timeScale = 0
        actions.set(key, action)
      }
      return actions.get(key)
    })
    const fingers = object.getObjectByName('RightHand')
    const tail = new THREE.Vector3()
    let arrow = null
    const update = body.update
    body.update = function (...time) {
      update.apply(this, time)
      const shot = this.layers.find((layer) => layer.name === 'Shoot')
      const drawing = !!shot && shot.t > ARROW.from && shot.t < MOVES.Shoot.lands
      if (drawing && !arrow) arrow = arrowMesh()
      if (!arrow) return
      // Cambiar de arma vacia el soporte: la flecha vuelve con el proximo tiro.
      if (drawing && arrow.parent !== socket) socket.add(arrow)
      arrow.visible = drawing
      if (!drawing) return
      // Con los huesos del cuadro anterior: la mano que tensa casi no se mueve en uno.
      socket.worldToLocal(fingers.getWorldPosition(tail))
      arrow.position.set(0, 0, Math.min(0, tail.z) + ARROW.length / 2)
    }
    return body
  }

  return { load: ask, ready: () => !!clips, fighter }
}
