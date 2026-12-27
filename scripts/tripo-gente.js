// Los NPC en 3D: cada uno es una copia del heroe de Tripo con esqueleto
// (heroe-anim.glb, clonado con SkeletonUtils: la geometria y la textura son una
// sola para todos), pintado y vestido como el (ropa.js), a su medida, con su
// arma o su baculo, y vivo: respira en Idle, pasea alrededor de su celda, mira al
// heroe que se acerca y asiente al hablarle. Lo que decide como se ve y por donde
// camina esta en vecinos.js (tripo-vecinos.mjs), sin three.js.
//
// El que tiene modelo propio (vecinos.js modelOf) va con su GLB tal cual: su ropa, su
// arma en la mano y sus clips. Si el sitio no lo tiene o no carga, va como los demas.
//
// tripo-mundo.js arma primero el dibujo de cada NPC (assets/npcs) y esto lo
// cambia por el modelo cuando llega. Si el modelo no llega, queda el dibujo.
import * as THREE from 'three'
import {
  BUDGET,
  FACE,
  Gestures,
  SWING,
  TALK,
  createWander,
  gesture,
  greet as greetWander,
  lookOf,
  modelOf,
  paceOf,
  pickActive,
  seeded,
  stepWander,
  strideOf,
  strikePose,
  turnToward,
  walkScale,
  wanderSpots,
  yawTo
} from './vecinos.js'
import { FILE as GESTURE_FILE, GESTURES, Talker, gestureOf, greetingOf } from './gestos.js'
import { CRAFTS, STYLES, landsOf } from './golpes.js'
import { seeThrough } from './murallas.js'
import { BODY, paint, sew } from './ropa.js'

const RIG = 'heroe-anim.glb'
// Cuantos modelos propios se bajan a la vez.
const OWN_AT_ONCE = 3
// Fuera del presupuesto el que camina igual se mueve, pero de a saltos: cada
// cuantos cuadros, hasta WALKERS metros del heroe y mas lejos.
const WALKERS = 70
const EVERY = [4, 30]
// Cuanto gira por segundo, en radianes.
const TURN = 6

/**
 * Cuelga de los huesos del antebrazo un soporte por mano, con los ejes del brazo
 * caido en la pose de reposo (+y hacia el codo, +z al frente). `space` es el
 * grupo donde se miden; los soportes (holders.left_hand, holders.right_hand)
 * siguen despues la animacion. El arma va en la palma, pasando la muneca hacia
 * los dedos; el escudo, en el medio del antebrazo. Lo usan el heroe y los NPC.
 */
export function hangHands(object, space, holders) {
  space.updateMatrixWorld(true)
  const spot = (name) => {
    const bone = object.getObjectByName(name)
    return bone && space.worldToLocal(bone.getWorldPosition(new THREE.Vector3()))
  }
  for (const [slot, elbow, wrist, bone, reach] of [
    ['left_hand', 'LeftForeArm', 'LeftHand', 'LeftHand', 1.3],
    ['right_hand', 'RightForeArm', 'RightHand', 'RightForeArm', 0.55]
  ]) {
    const from = spot(elbow)
    const to = spot(wrist)
    const holder = holders[slot]
    const host = object.getObjectByName(bone)
    if (!from || !to || !host || !holder) continue
    const up = from.clone().sub(to).normalize()
    const front = new THREE.Vector3(0, 0, 1)
    front.addScaledVector(up, -front.dot(up)).normalize()
    const side = new THREE.Vector3().crossVectors(up, front)
    holder.position.copy(from).lerp(to, reach)
    holder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, front))
    holder.updateMatrixWorld(true)
    host.attach(holder)
    // El giro de reposo, para sumarle el tajo en la pelea.
    holder.userData.base = holder.quaternion.clone()
  }
}

// --- Lo que llevan en la mano -----------------------------------------------------

// Piezas hechas a mano, compartidas: el baculo, el cetro y, en el telefono, las armas (los GLB de Tripo pesan de 3 a 5 MB cada uno).
const kit = {}
function stuff() {
  if (kit.wood) return kit
  kit.wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.85 })
  kit.iron = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, metalness: 0.75, roughness: 0.35 })
  kit.gold = new THREE.MeshStandardMaterial({
    color: 0xe2b84a,
    metalness: 0.8,
    roughness: 0.3,
    emissive: 0x5a3a08,
    emissiveIntensity: 0.4
  })
  kit.face = new THREE.MeshStandardMaterial({ color: 0x8a2a24, roughness: 0.7 })
  kit.gems = new Map()
  kit.rod = new THREE.CylinderGeometry(0.024, 0.03, 1, 6)
  kit.cone = new THREE.ConeGeometry(0.05, 0.22, 6)
  kit.box = new THREE.BoxGeometry(1, 1, 1)
  kit.gem = new THREE.IcosahedronGeometry(0.07, 0)
  kit.disc = new THREE.CylinderGeometry(0.3, 0.3, 0.045, 14).rotateX(Math.PI / 2)
  kit.arc = new THREE.TorusGeometry(0.62, 0.022, 5, 14, Math.PI).rotateZ(-Math.PI / 2)
  kit.ring = new THREE.CylinderGeometry(1, 0.9, 1, 12, 1, true)
  return kit
}
function gemOf(color) {
  const k = stuff()
  if (!k.gems.has(color)) {
    k.gems.set(
      color,
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.1,
        roughness: 0.25
      })
    )
  }
  return k.gems.get(color)
}
function bit(geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(sx, sy, sz)
  mesh.castShadow = true
  return mesh
}

// Un arma parada sobre +y con el agarre en el origen, como fitWeapon.
function simpleWeapon(id) {
  const k = stuff()
  const g = new THREE.Group()
  if (id === 'spear') {
    g.add(bit(k.rod, k.wood, 0, 0.4, 0, 1, 2.1, 1), bit(k.cone, k.iron, 0, 1.55, 0))
  } else if (id === 'warhammer') {
    g.add(
      bit(k.rod, k.wood, 0, 0.3, 0, 1, 0.95, 1),
      bit(k.box, k.iron, 0, 0.78, 0, 0.3, 0.16, 0.16)
    )
  } else if (id === 'longbow') {
    g.add(bit(k.arc, k.wood, 0, 0, 0), bit(k.rod, k.iron, -0.02, 0, 0, 0.15, 1.24, 0.15))
  } else {
    // La espada.
    g.add(
      bit(k.box, k.iron, 0, 0.5, 0, 0.06, 0.8, 0.015),
      bit(k.box, k.gold, 0, 0.08, 0, 0.22, 0.04, 0.05),
      bit(k.rod, k.wood, 0, -0.02, 0, 1, 0.16, 1)
    )
  }
  return g
}

// El baculo llega al suelo desde la mano (a `hand` metros del piso). El cetro
// del rey es igual de largo pero de oro, con una gema grande en un aro: un baston
// corto se perdia contra su ropa dorada.
function staffOf(look, hand) {
  const k = stuff()
  const g = new THREE.Group()
  const top = look.height * 0.55
  const length = hand + top
  if (look.scepter) {
    g.add(
      bit(k.rod, k.gold, 0, (top - hand) / 2, 0, 1.5, length, 1.5),
      bit(k.ring, k.gold, 0, top + 0.02, 0, 0.09, 0.06, 0.09),
      bit(k.gem, gemOf(look.staff), 0, top + 0.1, 0, 1.7, 1.7, 1.7)
    )
    return g
  }
  g.add(
    bit(k.rod, k.wood, 0, (top - hand) / 2, 0, 1.1, length, 1.1),
    bit(k.gem, gemOf(look.staff), 0, top + 0.06, 0, 1.2, 1.2, 1.2)
  )
  return g
}

// Pone la pieza en el soporte de la mano. 'up' (la lanza) y 'bow' (el arco) van
// parados: townsfolk los deja verticales. 'rest': el arma al frente y un poco
// abajo, como el heroe que corre. El escudo va en el antebrazo, mirando afuera y
// adelante.
function gripOf(object, slot, hold) {
  const grip = new THREE.Group()
  grip.add(object)
  if (slot === 'right_hand') {
    grip.rotation.y = -0.85
    grip.position.set(-0.07, 0, 0.05)
  } else if (hold === 'rest') grip.rotation.x = Math.PI / 2 + 0.3
  return grip
}

// --- Los modelos propios -----------------------------------------------------------

// El material de un modelo propio: su textura tal cual, sin nada de metal, como la del
// heroe, y calado si queda entre la camara y el (igual que ropa.js paint). Uno por GLB,
// compartido, y un solo shader para todos.
const skins = new Map()
function skinOf(base) {
  if (!skins.has(base.uuid)) {
    const material = base.clone()
    material.metalness = 0
    material.onBeforeCompile = (shader) => seeThrough(shader, { from: '0.45', to: '0.8' })
    material.customProgramCacheKey = () => 'runa-npc-own'
    skins.set(base.uuid, material)
  }
  return skins.get(base.uuid)
}

// Los gestos de unos clips, listos para posar: nombre -> { lasts, tracks: [[hueso, fn]] },
// con fn(t) el giro del hueso en ese momento. No se mueven los brazos de `busy` (los que
// llevan algo). Un gesto sin su clip no esta: ese NPC solo asiente.
function gesturesOf(clips, object, busy = []) {
  const all = new Map()
  for (const name of GESTURES) {
    const clip = clips.find((one) => one.name === name)
    if (!clip) continue
    const tracks = []
    for (const track of clip.tracks) {
      const bone = track.name.slice(0, track.name.lastIndexOf('.'))
      if (busy.some((side) => bone.startsWith(side))) continue
      const target = object.getObjectByName(bone)
      if (!target) continue
      const at = track.createInterpolant()
      tracks.push([target, (t) => at.evaluate(t)])
    }
    all.set(name, { lasts: clip.duration, tracks })
  }
  return all
}

// Los clips que la pelea le puede pedir a un aventurero de ese oficio (clash).
function fightClips(craft) {
  const { guard, blows } = STYLES[CRAFTS[craft]]
  return [guard, ...blows, 'Hit', 'Fall', 'Cheer']
}

// --- Los NPC ---------------------------------------------------------------------

// El grupo de un NPC. Quieto (`still`), three.js no vuelve a recorrer sus huesos
// en cada cuadro: apagar matrixAutoUpdate no alcanza, porque el mapa que lo
// contiene se rehace igual y arrastra a todos los de adentro. Quien lo mueva
// tiene que sacarle `still` antes (settle y greet).
class StillGroup extends THREE.Group {
  constructor() {
    super()
    this.still = false
  }

  updateMatrixWorld(force) {
    if (!this.still) super.updateMatrixWorld(force)
  }
}

/**
 * Los NPC de un mapa en 3D. `entries` son los de tripo-mundo.js: { npc, home
 * (Vector3 del centro de su celda), tag (el cartel del nombre), sprite, body,
 * rig }. `walkable(x, y)` dice que celdas se pisan. `extras` trae de la pagina
 * rig(file) (el GLB con esqueleto, clonado), has(file) (si el sitio tiene ese GLB),
 * prop(id) (el GLB de un arma o escudo ya parado y medido, o null), budget ('phone' o
 * 'desktop') y fights (los clips de pelea, golpes-player.js; sin ellos los aventureros
 * pelean con poses).
 * Devuelve { update(time, hero, folk), greet(id), fighter(id), info(), dispose() }.
 * Una entrada con `away` no se ve (el aventurero que va con el heroe). `folk` es
 * un Map de id a donde anda ese vecino en la partida (tripo-mundo.js), o null en
 * el recorrido sin partida: ahi cada uno pasea alrededor de su celda.
 */
export function townsfolk({ mapId, entries, group, walkable, cx, cz, extras, moveBlob }) {
  const phone = extras.budget === 'phone'
  const budget = phone ? BUDGET.phone : BUDGET.desktop
  const homes = new Set(entries.map((entry) => entry.npc.x + ',' + entry.npc.y))
  const rigs = []
  let alive = true
  let loading = entries.length
  let failed = 0
  let ownFailed = 0
  const props = new Map()

  // Un arma de Tripo, medida una vez por mapa y copiada para cada NPC.
  const propOf = (id, slot) => {
    if (phone || !extras.prop) return Promise.resolve(null)
    const key = id + ':' + slot
    if (!props.has(key)) {
      props.set(
        key,
        extras.prop(id, slot).catch(() => null)
      )
    }
    return props.get(key).then((piece) => (piece ? piece.clone(true) : null))
  }

  // Arma a uno: con su modelo propio (`model`, de modelOf) o con el cuerpo del heroe.
  // No toca la entrada hasta el final: si falla se puede volver a intentar.
  async function dress(entry, index, model) {
    const { npc } = entry
    const look = lookOf(mapId, npc)
    const rand = seeded(look.seed)
    const file = model ? model.file : RIG
    const { object, clips } = await extras.rig(file)
    if (!alive) return
    const craft = npc.kind === 'adventurer' ? npc.craft || 'sword' : null
    const height = (model && model.height) || look.height
    let own = null
    if (model) {
      // Ya viene parado en y = 0, centrado en la cadera y de 1 m de los pies a la cabeza.
      object.scale.multiplyScalar(height)
      const { arma = null } = object.userData.runa || {}
      own = { clips, rest: object.getObjectByName('Hips').quaternion.clone(), arma }
      // Sin alguno de sus golpes, el dano saldria a destiempo (pradera.js spar).
      const missing = craft
        ? fightClips(craft).filter((name) => !clips.some((clip) => clip.name === name))
        : []
      if (missing.length) throw new Error(file + ' no trae ' + missing.join(', '))
    } else {
      // A su medida, con los pies en el suelo y centrado en la celda.
      object.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(object)
      object.scale.multiplyScalar(height / box.getSize(new THREE.Vector3()).y)
      object.scale.x *= look.slim
      object.scale.z *= look.slim
      object.updateMatrixWorld(true)
      const placed = new THREE.Box3().setFromObject(object)
      const mid = placed.getCenter(new THREE.Vector3())
      object.position.x -= mid.x
      object.position.z -= mid.z
      object.position.y -= placed.min.y
    }
    const root = new StillGroup()
    // Para encontrarlo desde la consola: scene.getObjectByName('npc:alma').
    root.name = 'npc:' + npc.id
    root.add(object)
    root.position.copy(entry.home)
    // Comparte geometria y materiales con el heroe: el mapa no los libera.
    root.userData.shared = true
    let skinned = null
    root.updateMatrixWorld(true)
    object.traverse((child) => {
      if (!child.isMesh) return
      child.castShadow = !phone
      if (own) child.material = skinOf(child.material)
      if (!child.isSkinnedMesh) return
      skinned = child
      // El cuadro de la pose de reposo, agrandado para los brazos al caminar:
      // asi el recorte deja afuera a los que no se ven.
      child.computeBoundingSphere()
      child.boundingSphere.radius *= 1.3
      child.frustumCulled = true
    })
    let clothes = null
    let tall = height
    if (skinned && !own) {
      const body = paint(skinned, look, object)
      const sewn = sew(look, body, skinned)
      clothes = sewn.mesh
      tall = (height * sewn.top) / BODY
      if (clothes) {
        clothes.castShadow = !phone
        clothes.boundingSphere = skinned.boundingSphere
        clothes.position.copy(skinned.position)
        clothes.quaternion.copy(skinned.quaternion)
        clothes.scale.copy(skinned.scale)
        skinned.parent.add(clothes)
      }
    }
    const holders = { left_hand: new THREE.Group(), right_hand: new THREE.Group() }
    root.add(holders.left_hand, holders.right_hand)
    hangHands(object, root, holders)
    // Idle con su fase y su ritmo; Walk para pasear y Run para el que se le va
    // encima a un monstruo.
    const mixer = new THREE.AnimationMixer(object)
    const actions = {}
    for (const name of craft ? ['Idle', 'Walk', 'Run'] : ['Idle', 'Walk']) {
      const clip = THREE.AnimationClip.findByName(clips, name)
      if (clip) actions[name] = mixer.clipAction(clip)
    }
    if (!actions.Idle) throw new Error(file + ' no trae Idle')
    const idleRate = 0.85 + rand() * 0.3
    actions.Idle.timeScale = idleRate
    actions.Idle.play()
    actions.Idle.time = rand() * actions.Idle.getClip().duration
    mixer.update(0)
    // Lo que va en la mano, medido con el heroe de 2,1 m. La lanza, el arco, el
    // baculo y el cetro van parados (`stands`): siguen a la mano por el piso pero
    // no se inclinan con el antebrazo, que en Idle cae en diagonal. La palma se
    // mide ya en Idle: a esa altura queda el agarre y el baculo llega al suelo.
    root.updateMatrixWorld(true)
    const palm = root.worldToLocal(holders.left_hand.getWorldPosition(new THREE.Vector3()))
    const stands = []
    const stand = (piece) => {
      const holder = new THREE.Group()
      holder.position.copy(palm)
      holder.add(piece)
      root.add(holder)
      stands.push(holder)
    }
    const scale = look.height / 2.1
    // El modelo propio ya trae lo suyo.
    const { weapon, shield, staff } = own ? {} : look
    const pieces = []
    if (weapon) pieces.push(['left_hand', weapon, look.hold])
    if (shield) pieces.push(['right_hand', 'shield', 'rest'])
    for (const [slot, id, hold] of pieces) {
      let piece = await propOf(id, slot)
      if (!alive) return
      if (!piece && id === 'shield') piece = bit(stuff().disc, stuff().face, 0, 0, 0)
      if (!piece) piece = simpleWeapon(id)
      // La pieza de la pagina ya trae su agarre (handPiece).
      const grip = piece.userData.grip ? piece : gripOf(piece, slot, hold)
      grip.scale.multiplyScalar(scale)
      if (hold === 'up' || hold === 'bow') {
        grip.rotation.set(0, 0, 0)
        stand(grip)
      } else holders[slot].add(grip)
    }
    if (staff) stand(staffOf(look, palm.y))
    // En el telefono el cuerpo no da sombra: lo que lleva en la mano tampoco.
    if (phone) root.traverse((child) => (child.castShadow = false))
    // Los gestos: los suyos, o los del cuerpo del heroe con el brazo del arma quieto.
    let moves = null
    if (own) moves = gesturesOf(clips, object)
    else if (extras.has && extras.has(GESTURE_FILE)) {
      const shared = await extras.rig(GESTURE_FILE).catch(() => null)
      if (!alive) return
      const busy = [(weapon || staff) && 'Left', shield && 'Right'].filter(Boolean)
      if (shared) moves = gesturesOf(shared.clips, object, busy)
    }
    const spots = wanderSpots({ x: npc.x, y: npc.y }, walkable, rand, {
      cx,
      cz,
      radius: look.roam,
      count: 2 + Math.floor(rand() * 2),
      avoid: (x, y) => homes.has(x + ',' + y)
    })
    const wander = createWander(spots, rand, (rand() - 0.5) * 1.2)
    root.rotation.y = wander.yaw
    if (!alive) return
    group.add(root)
    // El dibujo o la figura de antes se van: queda el modelo.
    if (entry.sprite) group.remove(entry.sprite)
    if (entry.body) group.remove(entry.body)
    // El modelo esta parado de verdad (el dibujo se inclinaba hacia la camara):
    // el nombre va justo sobre la cabeza o el gorro, como el de los otros jugadores.
    entry.tag.position.y = tall + 0.32
    entry.rig = {
      index,
      // El modelo propio: { clips, rest (la cadera derecha), arma (la mano que la lleva) },
      // o null si va con el cuerpo del heroe.
      own,
      height,
      pace: paceOf(object.userData.runa),
      root,
      object,
      clothes,
      mixer,
      gestures: new Gestures(),
      moves,
      talker: new Talker(),
      actions,
      idleRate,
      gait: 'Idle',
      wander,
      palm: holders.left_hand,
      stands,
      head: object.getObjectByName('Head'),
      // El brazo del arma y el soporte de la mano, para la pelea.
      arm: object.getObjectByName(own && own.arma === 'right' ? 'RightArm' : 'LeftArm'),
      craft,
      // La pelea con los clips de Blender (golpes.js), cuando llegan.
      fighter: null,
      blow: null,
      pose: null,
      spine: object.getObjectByName('Spine01') || object.getObjectByName('Spine'),
      active: false,
      // Ya lo movio la partida; los segundos que se le deben al que va de a saltos.
      placed: false,
      owed: 0
    }
    root.visible = !entry.away
    settle(entry.rig, true)
    rigs.push(entry.rig)
  }

  // Lo que va parado sigue a la palma por el piso (x, z), siempre vertical. En la
  // pelea tambien a su altura, y con la pose del golpe: la lanza baja la punta y
  // se adelanta.
  const at = new THREE.Vector3()
  function holdUp(rig, pose = null, share = 0) {
    if (!rig.stands.length) return
    rig.root.worldToLocal(rig.palm.getWorldPosition(at))
    for (const holder of rig.stands) {
      if (holder.userData.rest === undefined) holder.userData.rest = holder.position.y
      const { rest } = holder.userData
      holder.position.x = at.x
      holder.position.y = rest + (at.y - rest) * share
      holder.position.z = at.z + (pose ? pose.push * share : 0)
      holder.rotation.x = pose ? pose.tip * share : 0
    }
  }

  // Lo que va parado, en la pelea con clips: pasa del piso a la mano, con el agarre
  // del arma, tanto como los clips lleven el cuerpo (`share`).
  const grasp = new THREE.Quaternion()
  const hilt = new THREE.Quaternion()
  const tilt = new THREE.Vector3(1, 0, 0)
  function carry(rig, share) {
    if (!rig.stands.length) return
    rig.root.worldToLocal(rig.palm.getWorldPosition(at))
    rig.root.getWorldQuaternion(grasp).invert()
    grasp.multiply(rig.palm.getWorldQuaternion(hilt))
    grasp.multiply(hilt.setFromAxisAngle(tilt, STYLES[CRAFTS[rig.craft]].grip))
    for (const holder of rig.stands) {
      if (holder.userData.rest === undefined) holder.userData.rest = holder.position.y
      const { rest } = holder.userData
      holder.position.set(at.x, rest + (at.y - rest) * share, at.z)
      holder.quaternion.identity().slerp(grasp, share)
    }
  }

  // Quieto en su pose (fuera del presupuesto): three.js deja de rehacer en cada
  // cuadro las matrices de sus huesos y de lo que lleva, que siguen valiendo.
  function settle(rig, still) {
    rig.root.still = false
    if (still) {
      // Con la pose en que quedo: el que pelea lejos tambien lleva el arma en la mano.
      if (rig.fighter) carry(rig, rig.fighter.share)
      else holdUp(rig, rig.pose, rig.pose ? rig.blow.on : 0)
      rig.root.updateMatrixWorld(true)
    }
    rig.root.traverse((node) => {
      node.matrixAutoUpdate = !still
    })
    rig.root.still = still
  }

  // Trae a uno. Si su modelo propio falla, va con el cuerpo del heroe.
  function bring(entry, index, model) {
    return dress(entry, index, model)
      .catch((error) => {
        if (!model) throw error
        ownFailed++
        console.warn('sin su modelo propio', entry.npc.name, error)
        return dress(entry, index, null)
      })
      .catch((error) => {
        failed++
        console.warn('NPC sin modelo 3D', entry.npc.name, error)
      })
      .finally(() => {
        loading--
      })
  }

  // Los de modelo propio esperan al primer cuadro, que dice donde esta el heroe: cada
  // uno baja su archivo, y van de a pocos, el mas cercano primero y el ausente al final.
  const waiting = []
  let busy = 0
  function feed(hero) {
    const far = ({ tag, away }) => {
      if (away) return 1e6
      return hero ? Math.hypot(tag.position.x - hero.x, tag.position.z - hero.z) : 0
    }
    while (waiting.length && busy < OWN_AT_ONCE) {
      waiting.sort((a, b) => far(a.entry) - far(b.entry))
      const { entry, index, model } = waiting.shift()
      busy++
      bring(entry, index, model).finally(() => busy--)
    }
  }
  entries.forEach((entry, index) => {
    const model = modelOf(entry.npc)
    if (model && extras.has && extras.has(model.file)) {
      waiting.push({ entry, index, model })
      return
    }
    if (model) console.warn(`falta ${model.file}: ${entry.npc.name} va con el cuerpo del heroe`)
    bring(entry, index, null)
  })

  // Cambia de clip con un fundido corto.
  function play(rig, name, scale) {
    const next = rig.actions[name] || rig.actions.Idle
    if (rig.gait === name) {
      if (name !== 'Idle') next.timeScale += (scale - next.timeScale) * 0.2
      return
    }
    const last = rig.actions[rig.gait]
    next.reset()
    next.timeScale = name === 'Idle' ? rig.idleRate : scale
    next.fadeIn(0.25).play()
    if (last && last !== next) last.fadeOut(0.25)
    rig.gait = name
  }

  const axis = new THREE.Vector3()
  const parentTurn = new THREE.Quaternion()
  const bend = new THREE.Quaternion()
  // Gira un hueso sobre un eje del mundo, sumado a lo que puso la animacion.
  function lean(rig, bone, worldAxis, angle) {
    if (!bone || !angle) return
    rig.gestures.hold(bone)
    bone.parent.getWorldQuaternion(parentTurn).invert()
    axis.copy(worldAxis).applyQuaternion(parentTurn).normalize()
    bone.quaternion.premultiply(bend.setFromAxisAngle(axis, angle))
  }

  let last = null
  let kept = new Set()
  let frame = 0
  const right = new THREE.Vector3()
  const forward = new THREE.Vector3()

  // Asiente con la cabeza y se mece un poco; `left` son los segundos de gesto.
  function nod(rig, left, share = 1) {
    const g = gesture(left)
    if (!g.nod && !g.sway) return
    const yaw = rig.root.rotation.y
    right.set(Math.cos(yaw), 0, -Math.sin(yaw))
    forward.set(Math.sin(yaw), 0, Math.cos(yaw))
    lean(rig, rig.head, right, g.nod * share)
    lean(rig, rig.spine, forward, g.sway * share)
  }

  // Empieza un gesto, si lo tiene.
  function start(rig, name) {
    const move = rig.moves && rig.moves.get(name)
    if (move) rig.talker.start(name, move.lasts)
  }

  const turned = new THREE.Quaternion()
  // El gesto de este cuadro, encima de lo que dejaron los clips. El que camina o pelea
  // (`free` en false) lo termina enseguida. Devuelve cuanto pesa.
  function act(rig, dt, say, free) {
    const { talker } = rig
    // La frase viene en los dos idiomas; el gesto va por la inglesa.
    const line = say ? say.text[0] : null
    if (talker.says(line) && free) start(rig, gestureOf(line))
    // Al que le hablan mientras camina se le da un momento para frenar.
    if (!free && talker.t > 0.25) talker.stop()
    const now = talker.step(dt)
    if (!now) return 0
    for (const [bone, at] of rig.moves.get(now.name).tracks) {
      rig.gestures.hold(bone)
      bone.quaternion.slerp(turned.fromArray(at(now.t)), now.weight)
    }
    return now.weight
  }

  // La pelea de un aventurero: la guardia, y encima el golpe que lanza o el que
  // recibe. `fight` cuenta los dos desde que empezo (lib/patrullas.js). Devuelve
  // la pose del arma, o null si no hay nada que mostrar.
  const up = new THREE.Vector3(0, 1, 0)
  const twist = new THREE.Quaternion()
  const pitch = new THREE.Vector3(1, 0, 0)
  function spar(rig, dt, fight) {
    const blow = rig.blow || (rig.blow = { foe: null, swings: 0, hurts: 0, t: 9, hurt: 9, on: 0 })
    if (fight) {
      if (blow.foe !== fight.foe) Object.assign(blow, { foe: fight.foe, swings: 0, hurts: 0 })
      if (fight.swings > blow.swings) blow.t = 0
      if (fight.hurts > blow.hurts) blow.hurt = 0
      blow.swings = fight.swings
      blow.hurts = fight.hurts
    } else blow.foe = null
    blow.t += dt
    blow.hurt += dt
    // El ultimo golpe termina aunque la pelea ya haya terminado.
    const want = fight || blow.t < SWING.lasts ? 1 : 0
    blow.on += (want - blow.on) * Math.min(1, dt * 9)
    const hold = rig.palm.userData.base
    if (blow.on < 0.01) {
      if (hold && rig.palm.userData.turned) rig.palm.quaternion.copy(hold)
      rig.palm.userData.turned = false
      return null
    }
    const pose = strikePose(rig.craft, blow.t)
    const yaw = rig.root.rotation.y
    right.set(Math.cos(yaw), 0, -Math.sin(yaw))
    const back = blow.hurt < 0.3 ? Math.sin((blow.hurt / 0.3) * Math.PI) * 0.28 : 0
    lean(rig, rig.spine, right, (pose.lean - back) * blow.on)
    lean(rig, rig.spine, up, pose.twist * blow.on)
    lean(rig, rig.arm, right, -pose.arm * blow.on)
    if (!rig.stands.length && hold) {
      rig.palm.quaternion.copy(hold).multiply(twist.setFromAxisAngle(pitch, pose.tip * blow.on))
      rig.palm.userData.turned = true
    }
    return pose
  }

  // La misma pelea con los clips de Blender: la guardia de su arma, el golpe que
  // lanza, el que recibe y el festejo si gano. El golpe numero `swings` elige el
  // clip, y con el cuando da: pradera.js hace la misma cuenta (landsOf). Al companero
  // del heroe (`now.squad`, companero.js) los golpes se los pide pradera.js derecho a
  // su Fighter: aca va solo la guardia, tambien mientras camina a su lugar.
  function clash(rig, dt, now) {
    const { fighter } = rig
    const fight = (!now.squad && now.fight) || null
    const style = CRAFTS[rig.craft]
    const blow = rig.blow || (rig.blow = { foe: null, swings: 0, hurts: 0, won: false })
    if (fight) {
      if (blow.foe !== fight.foe) {
        Object.assign(blow, { foe: fight.foe, swings: 0, hurts: 0, won: false })
      }
      if (fight.swings > blow.swings) fighter.strike(style, { n: fight.swings })
      if (fight.hurts > blow.hurts) fighter.hurt()
      blow.swings = fight.swings
      blow.hurts = fight.hurts
      // Sin pelear y con la pelea a la vista: gano, y ese fue el ultimo golpe
      // (lib/patrullas.js `ended`). El que se retira no la muestra.
      if (now.act !== 'fight' && !blow.won) {
        blow.won = true
        fighter.cheer(landsOf(style, fight.swings) + 0.4)
      }
    } else blow.foe = null
    fighter.guard(now.act === 'fight' || (now.squad && now.fight) ? style : null)
    fighter.update(dt, now.act === 'walk')
  }

  // Uno que pasea por el pueblo: va donde dice la partida, mira hacia donde
  // camina o al que le habla, y al heroe si se le para al lado.
  function follow(rig, dt, hero, now) {
    const { root, wander } = rig
    const fresh = !rig.placed
    rig.placed = true
    rig.gestures.release()
    root.position.x = now.at.x
    root.position.z = now.at.z
    wander.talk = Math.max(0, wander.talk - dt)
    const far = hero ? Math.hypot(hero.x - now.at.x, hero.z - now.at.z) : Infinity
    const walking = now.act === 'walk'
    // Si el heroe se fue y el ya sigue su camino, no camina de espaldas.
    // Y el que pelea no le saca los ojos a su monstruo.
    const free = !walking && now.act !== 'fight' && !now.fight
    const greets = now.held || (free && (wander.talk > 0 || (!now.with && far < FACE)))
    const yaw = greets && hero ? yawTo(now.at.x, now.at.z, hero.x, hero.z) : now.yaw
    root.rotation.y = fresh ? yaw : turnToward(root.rotation.y, yaw, TURN * dt)
    const stride = walking ? strideOf(now.speed, rig.height, rig.pace) : null
    play(rig, stride ? stride.clip : 'Idle', stride ? stride.scale : 1)
    if (rig.craft && !rig.fighter && extras.fights) {
      rig.fighter = extras.fights.fighter({
        object: rig.object,
        mixer: rig.mixer,
        socket: rig.palm,
        own: rig.own
      })
    }
    if (rig.fighter) clash(rig, dt, now)
    rig.mixer.update(dt)
    const shown = act(rig, dt, now.say, free)
    if (rig.fighter) carry(rig, rig.fighter.share)
    else {
      const pose = rig.craft ? spar(rig, dt, now.fight || null) : null
      rig.pose = pose
      holdUp(rig, pose, pose ? rig.blow.on : 0)
    }
    // El que quedo fuera de combate anda agachado hasta que se cura.
    if (now.weary) {
      right.set(Math.cos(root.rotation.y), 0, -Math.sin(root.rotation.y))
      lean(rig, rig.spine, right, 0.34)
      lean(rig, rig.head, right, 0.3)
    }
    // Mientras dice su frase va asintiendo, mas suave que al saludar.
    rig.said = now.say ? (rig.said || 0) + dt : 0
    // Con un gesto, menos: ya mueve la cabeza.
    if (wander.talk > 0 && !walking) nod(rig, wander.talk, 1 - shown * 0.7)
    else if (now.say) nod(rig, TALK - (rig.said % TALK), 0.6 - shown * 0.4)
  }

  // Con que se ve a uno: su modelo propio, el cuerpo del heroe o lo de mientras tanto.
  function shownAs({ rig, sprite, body }) {
    if (rig) return rig.own ? 'own' : '3d'
    return sprite ? 'sprite' : body ? 'figure' : 'none'
  }

  return {
    update(time, hero, folk = null) {
      frame++
      const dt = last === null ? 0 : Math.min(0.1, Math.max(0, time - last))
      last = time
      feed(hero)
      if (!rigs.length) return
      const list = rigs.map((rig) => ({
        i: rig.index,
        d: hero ? Math.hypot(rig.root.position.x - hero.x, rig.root.position.z - hero.z) : 0
      }))
      const active = pickActive(list, budget.rigs, budget.range, kept)
      kept = active
      for (const rig of rigs) {
        const on = active.has(rig.index)
        if (entries[rig.index].away) continue
        const now = folk && folk.get(entries[rig.index].npc.id)
        if (now && now.strolls) {
          if (on) {
            if (!rig.active) settle(rig, false)
            rig.active = true
            follow(rig, dt + rig.owed, hero, now)
            rig.owed = 0
            continue
          }
          rig.active = false
          rig.owed = Math.min(0.5, rig.owed + dt)
          const every = EVERY[list[rigs.indexOf(rig)].d < WALKERS ? 0 : 1]
          if (rig.placed && (frame + rig.index) % every) continue
          settle(rig, false)
          follow(rig, rig.owed, hero, now)
          rig.owed = 0
          settle(rig, true)
          continue
        }
        if (!on) {
          // Fuera del presupuesto: quieto en Idle, sin gastar en el esqueleto.
          if (rig.active) {
            rig.active = false
            rig.gestures.release()
            play(rig, 'Idle', 1)
            for (const action of Object.values(rig.actions)) {
              if (action !== rig.actions.Idle) action.stop()
            }
            rig.actions.Idle.setEffectiveWeight(1)
            rig.mixer.update(0)
            settle(rig, true)
          }
          continue
        }
        if (!rig.active) {
          rig.active = true
          settle(rig, false)
        }
        const home = entries[rig.index].home
        const guest = now && now.with && folk.get(now.with)
        rig.wander.guest = guest ? { x: guest.at.x - home.x, z: guest.at.z - home.z } : null
        const w = stepWander(
          rig.wander,
          dt,
          hero ? { x: hero.x - home.x, z: hero.z - home.z } : null
        )
        rig.root.position.set(home.x + w.x, home.y, home.z + w.z)
        rig.root.rotation.y = w.yaw
        rig.gestures.release()
        play(rig, w.gait, walkScale(w.speed, rig.height, rig.pace))
        rig.mixer.update(dt)
        const shown = act(rig, dt, now && now.say, w.gait === 'Idle')
        holdUp(rig)
        // El nombre y la sombra lo siguen, solo si se movio.
        const tag = entries[rig.index].tag
        if (tag.position.x !== rig.root.position.x || tag.position.z !== rig.root.position.z) {
          tag.position.x = rig.root.position.x
          tag.position.z = rig.root.position.z
          if (moveBlob) moveBlob(rig.index, rig.root.position.x, rig.root.position.z)
        }
        // El gesto de hablar.
        rig.said = now && now.say ? (rig.said || 0) + dt : 0
        if (w.talk > 0) nod(rig, w.talk, 1 - shown * 0.7)
        else if (rig.said > 0) nod(rig, TALK - (rig.said % TALK), 0.6 - shown * 0.4)
      }
    },
    // Al hablarle: a su celda y el gesto. El que pasea se queda donde esta. Sin
    // modelo, el dibujo da un saltito.
    greet(id) {
      const entry = entries.find((one) => one.npc.id === id)
      if (!entry) return false
      entry.talk = 0.5
      if (!entry.rig) return true
      start(entry.rig, greetingOf(id))
      if (entry.rig.placed) {
        entry.rig.wander.talk = TALK
        return true
      }
      greetWander(entry.rig.wander)
      const rig = entry.rig
      rig.root.position.copy(entry.home)
      // Quieto, sus matrices no se rehacen solas.
      if (!rig.active) {
        rig.root.still = false
        rig.root.updateMatrix()
        rig.root.updateMatrixWorld(true)
        rig.root.still = true
      }
      entry.tag.position.x = entry.home.x
      entry.tag.position.z = entry.home.z
      if (moveBlob) moveBlob(rig.index, entry.home.x, entry.home.z)
      return true
    },
    // El que lleva los clips de pelea de uno (golpes.js Fighter), o null.
    fighter(id) {
      const rig = rigs.find((one) => entries[one.index].npc.id === id)
      return (rig && rig.fighter) || null
    },
    info() {
      return {
        loading,
        failed,
        // Los de modelo propio que fueron con el cuerpo del heroe porque el suyo no cargo.
        ownFailed,
        rigs: rigs.length,
        animated: rigs.filter((rig) => rig.active).length,
        budget,
        list: entries.map((entry) => {
          const rig = entry.rig
          const at = (rig ? rig.root : entry.sprite || entry.body || entry.tag).position
          return {
            id: entry.npc.id,
            look: shownAs(entry),
            active: !!(rig && rig.active),
            away: !!entry.away,
            gait: rig ? rig.gait : null,
            // El gesto que hace, o null.
            gesture: rig ? rig.talker.name : null,
            talking: !!(rig && rig.wander.talk > 0),
            home: Number(Math.hypot(at.x - entry.home.x, at.z - entry.home.z).toFixed(2)),
            at: at.toArray().map((n) => Number(n.toFixed(2))),
            yaw: rig ? Number(rig.root.rotation.y.toFixed(2)) : null
          }
        })
      }
    },
    dispose() {
      alive = false
      waiting.length = 0
      for (const rig of rigs) {
        rig.mixer.stopAllAction()
        rig.mixer.uncacheRoot(rig.object)
        rig.object.traverse((child) => {
          if (child.isSkinnedMesh) child.skeleton.dispose()
        })
        // La tela es de cada uno; el cuerpo es el del GLB, compartido, y queda.
        if (rig.clothes) rig.clothes.geometry.dispose()
      }
      rigs.length = 0
    }
  }
}
