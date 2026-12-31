// El creador de personaje: el cuerpo del heroe en 3D, girando, con los cuerpos y los
// colores para elegir (lib/cuerpos.js). Va en la partida nueva y en el menu de la partida:
// es solo como se ve, asi que se cambia cuando se quiera.
//
// Tiene su propio lienzo WebGL, uno para toda la pagina, que se dibuja mientras esta a la
// vista. Sin WebGL quedan los botones. Los GLB son los del mundo (loadRig los comparte).
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { fichaDe, vestirCuerpo } from './heroes.js'

const { document, matchMedia, requestAnimationFrame } = globalThis

const CSS = `
.creador { display: flex; flex-direction: column; gap: 8px; }
.creador .vista {
  position: relative;
  height: 230px;
  border: 1px solid var(--line, #3a3a36);
  background:
    radial-gradient(60% 34% at 50% 92%, rgba(255, 150, 40, 0.2), rgba(255, 150, 40, 0) 70%),
    linear-gradient(180deg, #1a1712, #0b0b0c);
  overflow: hidden;
}
.creador canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  touch-action: pan-y;
  cursor: grab;
}
.creador canvas:active { cursor: grabbing; }
.creador .quien {
  position: absolute;
  left: 12px;
  top: 10px;
  width: 32%;
  pointer-events: none;
  text-shadow: 0 1px 3px #000, 0 0 10px #000;
}
.creador .quien b { display: block; color: var(--accent, #e0c060); font-weight: normal; }
.creador .quien span { color: var(--fg, #d8d8d0); font-size: 12px; }
.creador .pick { display: grid; grid-template-columns: repeat(4, 1fr); }
.sheet .creador .pick button {
  min-width: 0;
  min-height: 36px;
  padding: 4px 2px;
  font-size: 13px;
  text-align: center;
}
.sheet .creador .pick .azar { border-style: dashed; }
.creador .parte { display: flex; align-items: center; gap: 6px; }
.creador .parte[hidden] { display: none; }
.creador .parte > span { flex: none; width: 58px; color: var(--dim, #7a7a72); }
.sheet .creador .tono {
  flex: 0 1 30px;
  min-width: 0;
  min-height: 0;
  aspect-ratio: 1;
  padding: 0;
  border-radius: 50%;
  background: var(--tono);
}
.creador .tono[aria-pressed='true'] {
  border-color: var(--accent, #e0c060);
  box-shadow: 0 0 0 2px var(--accent, #e0c060);
}
.creador .tono:focus-visible { box-shadow: 0 0 0 2px var(--fg, #d8d8d0); }
@media (pointer: coarse) {
  .sheet .creador .tono { flex-basis: 40px; }
  .sheet .creador .pick button { min-height: 44px; }
}
`

// Lo que entra en el cuadro, en metros: un poco mas que el mas alto. Asi el enano se ve
// mas bajo que el resto.
const TALL = 2.36
const LENS = 26

let styled = false
function style() {
  if (styled) return
  styled = true
  const css = document.createElement('style')
  css.textContent = CSS
  document.head.append(css)
}

// La sombra redonda de los pies y el aro dorado del piso.
function floor() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const c = canvas.getContext('2d')
  const soft = c.createRadialGradient(64, 64, 6, 64, 64, 62)
  soft.addColorStop(0, 'rgba(0, 0, 0, 0.75)')
  soft.addColorStop(1, 'rgba(0, 0, 0, 0)')
  c.fillStyle = soft
  c.fillRect(0, 0, 128, 128)
  const group = new THREE.Group()
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false
    })
  )
  shade.position.y = 0.004
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 0.73, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xe0c060, transparent: true, opacity: 0.7 })
  )
  group.add(shade, ring)
  return group
}

/** El lienzo con el cuerpo: { canvas, show(spec) }, o null sin WebGL. */
function createStage(loadRig) {
  const canvas = document.createElement('canvas')
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
  } catch {
    return null
  }
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2))
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  pmrem.dispose()
  scene.environmentIntensity = 0.45
  const key = new THREE.DirectionalLight(0xffe6b8, 2.6)
  key.position.set(2, 3, 4)
  const rim = new THREE.DirectionalLight(0xffa850, 2.2)
  rim.position.set(-3, 2, -3)
  scene.add(new THREE.HemisphereLight(0xfff1d6, 0x2a2118, 1.3), key, rim, floor())
  const camera = new THREE.PerspectiveCamera(LENS, 1, 0.1, 30)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

  const turn = new THREE.Group()
  scene.add(turn)
  let shown = null
  let asked = 0
  let drag = 0
  let from = null
  canvas.addEventListener('pointerdown', (event) => {
    from = event.clientX
    canvas.setPointerCapture(event.pointerId)
  })
  canvas.addEventListener('pointermove', (event) => {
    if (from === null) return
    drag += (event.clientX - from) * 0.012
    from = event.clientX
  })
  for (const end of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(end, () => {
      from = null
    })
  }

  function drop() {
    if (!shown) return
    shown.mixer.stopAllAction()
    turn.remove(shown.object)
    shown.object.traverse((child) => {
      if (child.isSkinnedMesh) child.skeleton.dispose()
    })
    for (const material of shown.dress.materials) material.dispose()
    shown = null
  }

  async function show(spec) {
    const ticket = ++asked
    if (shown && shown.file === spec.file) {
      shown.dress.repintar(spec.colores)
      return
    }
    const { object, clips } = await loadRig(spec.file)
    if (ticket !== asked) return
    const greet = !!shown && !calm
    drop()
    const dress = vestirCuerpo(object, spec, clips)
    const mixer = new THREE.AnimationMixer(object)
    const clipOf = (name) => mixer.clipAction(THREE.AnimationClip.findByName(clips, name))
    const idle = clipOf('Idle').play()
    if (greet) {
      // Saluda al que lo elige y vuelve a quedarse parado.
      const cheer = clipOf('Cheer').setLoop(THREE.LoopOnce)
      cheer.clampWhenFinished = true
      idle.setEffectiveWeight(0)
      cheer.play()
      mixer.addEventListener('finished', () => {
        idle.reset().setEffectiveWeight(1).fadeIn(0.3).play()
        cheer.fadeOut(0.3)
      })
    }
    turn.add(object)
    shown = { file: spec.file, object, dress, mixer }
    drag = 0
  }

  let size = ''
  let before = 0
  let running = false
  function frame(now) {
    if (!canvas.isConnected) {
      running = false
      return
    }
    requestAnimationFrame(frame)
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const dt = Math.min(0.1, (now - before) / 1000)
    before = now
    if (!w || !h) return
    if (size !== w + 'x' + h) {
      size = w + 'x' + h
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      const far = TALL / 2 / Math.tan(THREE.MathUtils.degToRad(LENS / 2))
      camera.position.set(0, 1.3, far)
      camera.lookAt(0, 0.98, 0)
    }
    if (shown) shown.mixer.update(dt)
    turn.rotation.y = drag + (calm || from !== null ? 0 : Math.sin(now / 1900) * 0.35)
    renderer.render(scene, camera)
  }
  function run() {
    if (running) return
    running = true
    before = performance.now()
    requestAnimationFrame(frame)
  }
  return { canvas, show, run }
}

let stage

/**
 * Arma el creador adentro de `box`, con el cuerpo `value` elegido, y llama a
 * `onChange(text)` en cada cambio. `cuerpos` es lib/cuerpos.js, `has(file)` dice que GLB
 * hay y `loadRig(file)` los baja. Devuelve false si no hay ninguno: no hay que elegir.
 */
export function crearCreador({ box, value, onChange, L, lang, button, cuerpos, has, loadRig }) {
  const bodies = cuerpos ? cuerpos.CUERPOS.filter((one) => has(one.file)) : []
  if (!bodies.length) return false
  style()
  if (stage === undefined) stage = createStage(loadRig)
  const say = (text) => text[lang === 'es' ? 'es' : 'en']
  const now = cuerpos.leerCuerpo(value)

  const root = document.createElement('div')
  root.className = 'creador'
  const view = document.createElement('div')
  view.className = 'vista'
  const who = document.createElement('div')
  who.className = 'quien'
  who.setAttribute('aria-live', 'polite')
  const name = document.createElement('b')
  const note = document.createElement('span')
  who.append(name, note)
  const dice = button(L('Random', 'Al azar'), null, () => {
    const any = (list) => list[Math.floor(Math.random() * list.length)]
    const body = any(bodies)
    now.id = body.id
    // La piel se deja casi siempre como es: los tonos raros cansan.
    for (const parte of cuerpos.PARTES) {
      const own = Math.random() < (parte === 'piel' ? 0.7 : 0.35)
      now[parte] = own ? '' : any(cuerpos.COLORES[parte]).id
    }
    paint(true)
  })
  dice.classList.add('azar')
  if (stage) view.append(stage.canvas)
  view.append(who)

  const picks = document.createElement('div')
  picks.className = 'pick'
  for (const body of bodies) {
    const b = button(say(body.nombre), null, () => {
      // Otro cuerpo arranca con sus colores.
      if (now.id !== body.id) Object.assign(now, { id: body.id, ropa: '', pelo: '', piel: '' })
      paint(true)
    })
    b.dataset.cuerpo = body.id
    picks.append(b)
  }
  picks.append(dice)

  const rows = cuerpos.PARTES.map((parte) => {
    const row = document.createElement('div')
    row.className = 'parte'
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', say(cuerpos.NOMBRES[parte]))
    const title = document.createElement('span')
    title.textContent = say(cuerpos.NOMBRES[parte])
    row.append(title)
    const own = { id: '', nombre: { es: 'Original', en: 'Original' } }
    for (const color of [own, ...cuerpos.COLORES[parte]]) {
      const b = button('', null, () => {
        now[parte] = color.id
        paint(true)
      })
      b.className = 'tono'
      b.dataset.tono = color.id
      b.title = say(color.nombre)
      b.setAttribute('aria-label', say(color.nombre))
      // El del modelo no es un color: medio claro y medio oscuro.
      const half = 'linear-gradient(135deg, #8a8a80 50%, #2b2b28 50%)'
      b.style.setProperty('--tono', color.color || half)
      row.append(b)
    }
    return row
  })

  function paint(changed) {
    const text = cuerpos.escribirCuerpo(now)
    // Lo que ese cuerpo no tiene a la vista vuelve vacio.
    Object.assign(now, cuerpos.leerCuerpo(text))
    const body = cuerpos.cuerpoDe(now.id)
    name.textContent = say(body.nombre)
    note.textContent = say(body.nota)
    for (const b of picks.querySelectorAll('[data-cuerpo]')) {
      b.setAttribute('aria-pressed', String(b.dataset.cuerpo === now.id))
    }
    cuerpos.PARTES.forEach((parte, i) => {
      rows[i].hidden = !body.partes.includes(parte)
      for (const b of rows[i].querySelectorAll('.tono')) {
        b.setAttribute('aria-pressed', String(b.dataset.tono === now[parte]))
      }
    })
    if (stage) {
      stage.show(fichaDe(cuerpos, text, has)).catch((error) => {
        console.warn('el creador no pudo mostrar', text, error)
      })
    }
    if (changed) onChange(text)
  }

  root.append(view, picks, ...rows)
  box.append(root)
  paint(false)
  if (stage) stage.run()
  return true
}
