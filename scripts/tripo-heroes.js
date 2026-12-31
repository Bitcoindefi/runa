// Los cuerpos del heroe en la pagina (lib/cuerpos.js dice cuales hay). Salen del horno de
// personajes (scripts/personajes/heroes.mjs): 1 de alto, parados en y = 0, mirando a +z,
// con sus pasos y todos los golpes, y un nodo `Arma` en la mano izquierda por donde pasa
// lo que lleva. Aca se los pone a su tamano, se les cambian los colores y se les acomoda lo
// que se cuelga: el arma, el escudo, el yelmo y los cosmeticos.
import * as THREE from 'three'
import { SOCKET } from './golpes.js'

const PARTES = ['ropa', 'pelo', 'piel']

// El color nuevo toma lo claro y lo oscuro de lo que habia, que ya trae la luz pintada. Las
// partes vienen en la textura de sombras del modelo, apagada: cada canal es una (color.mjs).
const REPINTAR = `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  #ifdef USE_AOMAP
  {
    vec3 zone = texture2D( aoMap, vAoMapUv ).rgb;
    vec3 before = pow( sampledDiffuseColor.rgb, vec3( 1.0 / 2.2 ) );
    float light = max( before.r, max( before.g, before.b ) );
    for ( int i = 0; i < 3; i ++ ) {
      if ( heroInk[ i ].a <= 0.0 ) continue;
      float shade = min( 1.35, 0.25 + 0.75 * light / heroInk[ i ].a );
      vec3 after = pow( min( heroInk[ i ].rgb * shade, vec3( 1.0 ) ), vec3( 2.2 ) );
      sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, after, zone[ i ] );
    }
  }
  #endif
  diffuseColor *= sampledDiffuseColor;
#endif
`

/**
 * Un material propio de ese cuerpo, que se puede repintar. `runa` es lo que trae el modelo
 * (userData.runa). Devuelve el material, con `repintar({ ropa, pelo, piel })` en userData.
 */
export function pielDe(base, runa) {
  const material = base.clone()
  material.metalness = 0
  // Cada parte: el color, y en `a` el brillo medio que tenia (0 si va como es).
  const ink = { value: PARTES.map(() => new THREE.Vector4()) }
  const color = new THREE.Color()
  const brillos = (runa && runa.partes) || {}
  material.onBeforeCompile = (shader) => {
    shader.uniforms.heroInk = ink
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 heroInk[ 3 ];')
      .replace('#include <map_fragment>', REPINTAR)
  }
  material.customProgramCacheKey = () => 'runa-heroe'
  material.userData.repintar = (colores = {}) => {
    PARTES.forEach((parte, i) => {
      const to = colores[parte]
      const mean = to ? brillos[parte] || 0 : 0
      if (mean) color.setStyle(to, THREE.LinearSRGBColorSpace)
      ink.value[i].set(color.r, color.g, color.b, mean)
    })
  }
  return material
}

// Lo que se mide de cada GLB en su pose de reposo, una vez por geometria y en su propio
// alto (1): la cabeza y la espalda, para colgar ahi el yelmo y los cosmeticos.
const medidas = new WeakMap()
function medir(object) {
  let skin = null
  object.traverse((child) => {
    if (child.isSkinnedMesh) skin = child
  })
  if (medidas.has(skin.geometry)) return medidas.get(skin.geometry)
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const bones = skin.skeleton.bones
  // En reposo los huesos no giran: el lugar de cada uno es la suma de los de arriba.
  const at = (name) => {
    const out = new THREE.Vector3()
    for (
      let bone = bones.find((one) => one.name === name);
      bone && bone.isBone;
      bone = bone.parent
    ) {
      out.add(bone.position)
    }
    return out
  }
  const head = bones.findIndex((bone) => bone.name === 'Head')
  const chest = at('Spine')
  const cabeza = new THREE.Box3()
  const v = new THREE.Vector3()
  let espalda = 0
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i)
    if (Math.abs(v.y - chest.y) < 0.04 && Math.abs(v.x) < 0.06) espalda = Math.min(espalda, v.z)
    let own = 0
    for (let k = 0; k < 4; k++) {
      if (skinIndex.getComponent(i, k) === head) own += skinWeight.getComponent(i, k)
    }
    if (own > 0.6) cabeza.expandByPoint(v)
  }
  const out = { cabeza, espalda, Head: at('Head'), Spine: chest, Spine02: at('Spine02') }
  medidas.set(skin.geometry, out)
  return out
}

// Los cosmeticos de Blender se hicieron sobre el heroe anterior (heroe-anim.glb), en los
// ejes de estos dos huesos. Asi estaba: el giro del hueso con el del exportador, lo que
// miden ahi sus unidades y, en metros, el lugar que ocupaba alrededor del hueso.
const TUMBADO = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)
const ANTES = {
  Head: {
    giro: new THREE.Quaternion(0.0337, -0.0204, -0.0204, 0.999),
    unidad: 0.01235,
    tapa: 0.59,
    ancho: 0.56
  },
  Spine02: {
    giro: new THREE.Quaternion(-0.0126, 0.0027, 0.0027, 0.9999),
    unidad: 0.01235,
    torso: 0.46,
    espalda: -0.198
  }
}

/**
 * Donde va en un cuerpo nuevo una pieza hecha para ese hueso del anterior: { hueso,
 * position, quaternion, scale }. La capa se estira con el torso, se corre a su espalda y
 * cuelga del pecho: estos se encorvan y desde la cintura quedaba lejos de los hombros. Lo
 * de la cabeza sube o baja con la coronilla.
 */
function colgar(hueso, m, alto) {
  const antes = ANTES[hueso]
  const quaternion = antes.giro.clone().multiply(TUMBADO)
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  if (hueso === 'Head') {
    const size = m.cabeza.getSize(new THREE.Vector3())
    const grow = Math.min(1, Math.max(0.7, (size.x * alto) / antes.ancho))
    scale.setScalar(grow)
    position.y = (m.cabeza.max.y - m.Head.y) * alto - antes.tapa * grow
  } else {
    const grow = ((m.Head.y - m.Spine02.y) * alto) / antes.torso
    // En los ejes de la pieza, acostada: su z es el alto.
    scale.set(1, 1, grow)
    position.copy(m.Spine02).sub(m.Spine).multiplyScalar(alto)
    position.z += (m.espalda - m.Spine02.z) * alto - antes.espalda + 0.04
  }
  return {
    hueso: hueso === 'Head' ? hueso : 'Spine',
    position: position.divideScalar(alto),
    quaternion,
    scale: scale.multiplyScalar(antes.unidad / alto)
  }
}

// Como le va el yelmo de hierro a cada cuerpo, en metros y desde el hueso de la cabeza:
// cuanto mide de ancho, hasta donde sube y cuanto se corre hacia la nuca (`fits` en la
// pagina). null: no se le pone, porque ya lleva algo que no deja lugar.
const YELMOS = {
  viajero: { grow: 0.39, lift: 0.32, back: 0.05 },
  arquera: { grow: 0.38, lift: 0.32, back: 0.035 },
  barbaro: { grow: 0.38, lift: 0.32, back: 0.035 },
  forjadora: { grow: 0.41, lift: 0.33, back: 0.055 },
  enano: null,
  elfo: { grow: 0.39, lift: 0.32, back: 0.02 },
  mago: null
}

/**
 * El cuerpo que pide ese texto (lib/cuerpos.js, que llega con el juego), o el de siempre si
 * falta su GLB: `tiene(file)` dice cuales hay. null si no hay ninguno.
 */
export function fichaDe(cuerpos, text, tiene) {
  if (!cuerpos) return null
  const read = cuerpos.leerCuerpo(text)
  for (const id of new Set([read.id, cuerpos.DE_SIEMPRE])) {
    const { file, alto } = cuerpos.cuerpoDe(id)
    if (!tiene(file)) continue
    return {
      id,
      file,
      height: alto,
      yaw: 0,
      rigged: true,
      own: true,
      colores: cuerpos.coloresDe(id === read.id ? text : id),
      fits: { iron_helmet: YELMOS[id] }
    }
  }
  return null
}

/**
 * Deja listo un clon de ese GLB: a su alto, con materiales propios y sus colores. Devuelve
 * { materials, pelea, pace, repintar(colores), colgar(hueso) }: `pelea` es lo suyo para
 * golpes-player.js y `pace`, a que velocidad pisa sin patinar cada paso, en m/s.
 */
export function vestirCuerpo(object, spec, clips) {
  const { height } = spec
  const runa = object.userData.runa || {}
  const m = medir(object)
  const materials = []
  object.scale.setScalar(height)
  object.traverse((child) => {
    if (!child.isMesh) return
    child.castShadow = true
    child.material = pielDe(child.material, runa)
    child.material.userData.base = child.material.color.clone()
    materials.push(child.material)
  })
  const repintar = (colores) => {
    for (const material of materials) material.userData.repintar(colores)
  }
  repintar(spec.colores)
  return {
    materials,
    pelea: {
      clips,
      rest: object.getObjectByName('Hips').quaternion.clone(),
      arma: 'left',
      soporte: true
    },
    pace: { Walk: runa.paso * height, Run: runa.carrera * height },
    cabeza: m.Head.clone().multiplyScalar(height),
    repintar,
    colgar: (hueso) => colgar(hueso, m, height)
  }
}

/**
 * El viajero quieto, festejando con lo que da `espada()` en alto: la estatua de la plaza.
 * { object, clips } como lo pide mundo.js, sin clips porque no se mueve.
 */
export async function estatua(loadRig, espada) {
  const [{ object, clips }, piece] = await Promise.all([loadRig('heroe-viajero.glb'), espada()])
  if (piece) {
    piece.scale.setScalar(1 / 2.1)
    object.getObjectByName(SOCKET).add(piece)
  }
  const mixer = new THREE.AnimationMixer(object)
  mixer.clipAction(THREE.AnimationClip.findByName(clips, 'Cheer')).play()
  mixer.setTime(0.5)
  return { object, clips: [] }
}

/**
 * El soporte del arma pasa al nodo `Arma` del modelo, que es el que mueven sus clips, y los
 * dos soportes quedan a la medida del cuerpo (las piezas son para uno de 2,1 m). Va despues
 * de hangHands y antes de armar los clips.
 */
export function tomarArma(object, { left_hand: left, right_hand: right }, height) {
  const baked = object.getObjectByName(SOCKET)
  baked.parent.add(left)
  left.position.copy(baked.position)
  left.quaternion.copy(baked.quaternion)
  left.scale.setScalar(1 / 2.1)
  left.userData.base = left.quaternion.clone()
  baked.removeFromParent()
  left.name = SOCKET
  right.scale.multiplyScalar(height / 2.1)
}
