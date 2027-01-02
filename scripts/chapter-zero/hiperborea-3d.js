// Chapter Zero in 2.5D: Hyperborea streamed in tiles, the tower of Babel on the
// horizon, and each of Babel's seven floors as its own 3D map.
//
// Browser module, loaded by the 2.5D page next to mundo.js. The terrain of
// every tile comes from the same chunk generator the game walks on
// (lib/chapter-zero/continent.js, bundled in juego.js), translated into the
// vocabulary of mundo.js's buildWorld: the renderer that already draws the
// kingdom draws Hyperborea too, one 64 x 64 m tile at a time.
import * as THREE from 'three'
import { buildWorld, CX, CZ, label } from './mundo.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clipRoles } from './combate.js'
import { parapet, plantDensity } from './lugares.js'

const { document } = globalThis

// Cells per 3D tile and how many tiles stay built around the hero.
const TILE_W = 128
const TILE_H = 64
// Tiles kept around the hero: one to each side, two ahead to the north (the
// camera stands south of the hero and looks north) and one behind.
const RING = { west: 1, east: 1, north: 2, south: 1 }

// The continent's characters, as the renderer understands them.
const SNOW_TILES = {
  s: { id: 'snow', name: 'nieve', solid: false },
  i: { id: 'ice', name: 'hielo', solid: false },
  '`': { id: 'moss', name: 'musgo', solid: false },
  ',': { id: 'moss', name: 'musgo', solid: false },
  '"': { id: 'tundra', name: 'tundra', solid: false },
  '.': { id: 'road', name: 'camino', solid: false },
  '%': { id: 'cobble', name: 'calzada', solid: false },
  '=': { id: 'bridge', name: 'puente', solid: false },
  '~': { id: 'water', name: 'agua helada', solid: true },
  T: { id: 'tree', name: 'pino', solid: true },
  Q: { id: 'rock', name: 'roca', solid: true },
  '#': { id: 'wall', name: 'muro', solid: true },
  '|': { id: 'wall', name: 'columna', solid: true },
  L: { id: 'portal', name: 'runa', solid: true },
  W: { id: 'waystone', name: 'piedra de paso', solid: false },
  P: { id: 'door.portal', name: 'puerta boreal', solid: false },
  B: { id: 'door.babel', name: 'torre de babel', solid: false }
}

const SNOW_LOOK = {
  // Forests and rock massifs thin out with distance (thinPlants below).
  thin: true,
  // Snow and ice are new ground kinds: smooth, and nothing grows on them. Scree is
  // the ground inside the rock massifs (soilTexture in tripo-mundo.js).
  soil: {
    s: { grain: 0.03, family: 1 },
    i: { grain: 0.015, family: 7 },
    scree: { grain: 0.09, family: 8, pattern: -0.55 }
  },
  ground: {
    s: 0xd4dde6,
    i: 0xa9cfe2,
    '`': 0xc9d1cc,
    ',': 0x8e9b86,
    '"': 0x9c9a6e,
    '.': 0x958c70,
    '%': 0x8a8a7c,
    scree: 0x7f8078
  },
  mood: { tint: [1, 1, 1.02], patch: [1.15, 1.15, 1.2], patchLight: [0.84, 0.88, 0.95] },
  // Water about to freeze: pale, almost still, a little foam at the edge.
  liquid: {
    shallow: [0.5, 0.68, 0.76],
    abyss: [0.16, 0.36, 0.48],
    edge: [0.66, 0.8, 0.86],
    foam: 0.25,
    speed: 0.15,
    sky: 0xbcd0de
  },
  leaves: [
    [0x2f4f45, 0x2c4a42, 0x355a4c],
    [0x3e5a44, 0x4a6648, 0x6f7f74],
    [0x46624e, 0x52705a]
  ],
  blooms: [0xdfe9f2, 0xa9c8e8, 0xf2f2f2],
  palette: {
    wall: 0x9aa3ab,
    roofs: [0x4f5b66],
    glow: 0x9fd8ff,
    stone: 0x7f8890,
    trim: 0xc8d0d6,
    frame: 0x4a5058,
    door: 0x3a4148,
    arch: ['round'],
    pitch: 0.8,
    floor: 2.8,
    chimneys: 0
  }
}

function translateCell(ch, inTower) {
  if (inTower) return ch === 'B' ? 'B' : '%'
  switch (ch) {
    case '.':
    // Under the sleeping Colossus: snow; the statue itself is the Tripo model.
    case '`':
    case '^':
    case '&':
    case '$':
      return 's'
    case '-':
      return 'i'
    case ':':
      return '.'
    case 't':
      return 'T'
    case 'o':
      return 'Q'
    case '_':
    case '/':
    case '\\':
      return '#'
    case '*':
      return 'L'
    case ',':
    case '"':
    case '%':
    case '=':
    case '~':
    case '#':
    case '|':
    case 'W':
    case 'P':
    case 'B':
      return ch
    default:
      return '`'
  }
}

const NPC_KINDS = {
  hermitana: 'priest',
  peregrino: 'villager',
  pescadora: 'resident'
}

// Chapter Zero's own Tripo models (scripts/chapter-zero/tripo-assets.json):
// file, height in metres and, when it is not FACING, the turn that makes it
// face +z. Each one replaces its stand-in as soon as the GLB is in
// assets/tripo; rigged ones play their Tripo animations.
const CREATURE_MODELS = {
  // Tripo's quadruped rig already faces +z.
  lobo_boreal: ['lobo-boreal.glb', 1.2, 0],
  espectro_de_escarcha: ['fantasma-de-escarcha.glb', 2.2],
  centinela_runico: ['centinela-runico.glb', 2.6],
  albanil_maldito: ['albanil-maldito.glb', 1.9],
  eco: ['eco.glb', 1.3],
  capataz_de_ladrillo: ['guardian-1-capataz.glb', 3],
  guardiana_del_betun: ['guardian-2-betun.glb', 3],
  heraldo_de_las_lenguas: ['guardian-3-heraldo.glb', 3.2],
  jardinero_colgante: ['guardian-4-jardinero.glb', 3.2],
  astrologo_caldeo: ['guardian-5-astrologo.glb', 3.2],
  portero_de_bronce: ['guardian-6-portero.glb', 3.8],
  voz_de_todas_las_lenguas: ['guardian-7-voz.glb', 4.2]
}
const NPC_MODELS = {
  hermitana: 'npc-ilse.glb',
  peregrino: 'npc-oren.glb',
  pescadora: 'npc-saga.glb',
  nabu: 'npc-nabu.glb',
  enhedu: 'npc-enhedu.glb',
  tabni: 'npc-tabni.glb'
}
// Tripo's humanoid models face +x; the figures here face +z.
const FACING = -Math.PI / 2

/** Scale a loaded model to a height, centre it and stand it on the ground. */
function fit(object, height) {
  object.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(object)
  object.scale.multiplyScalar(height / Math.max(0.001, box.getSize(new THREE.Vector3()).y))
  object.updateMatrixWorld(true)
  const placed = new THREE.Box3().setFromObject(object)
  const mid = placed.getCenter(new THREE.Vector3())
  object.position.x -= mid.x
  object.position.z -= mid.z
  object.position.y -= placed.min.y
  object.traverse((child) => {
    if (child.isMesh) child.castShadow = true
  })
  return object
}

/** Whether the page has this model; without the hint, ask and find out. */
function available(extras, file) {
  return typeof extras.has === 'function' ? extras.has(file) : !!extras.glb
}

/**
 * One instance of a model, rigged when the page can load rigs: a holder turned
 * to face +z, and the animation clips that came with it.
 */
function loadModel(extras, file, height, facing = FACING) {
  if (!available(extras, file)) return Promise.resolve(null)
  const load = extras.rig
    ? extras.rig(file)
    : extras.glb
      ? extras.glb(file).then((object) => object && { object, clips: [] })
      : Promise.resolve(null)
  return load
    .then((loaded) => {
      if (!loaded || !loaded.object) return null
      const holder = new THREE.Group()
      const turn = new THREE.Group()
      turn.rotation.y = facing
      turn.add(loaded.object)
      holder.add(turn)
      fit(holder, height)
      // Geometry and materials belong to the page's GLB cache.
      loaded.object.userData.shared = true
      return { object: holder, clips: loaded.clips || [], rigged: loaded.object }
    })
    .catch(() => null)
}

/**
 * Plays idle, walk or attack from whatever clips Tripo's retarget produced,
 * mapped by combate.js clipRoles: the boreal wolf only has
 * 'preset:quadruped:walk', which then also serves as a slow idle.
 */
function animator(model, extras = {}) {
  if (!model || !model.clips.length) return null
  const mixer = new THREE.AnimationMixer(model.rigged)
  const roles = clipRoles(model.clips)
  const clips = {
    idle: model.clips[roles.idle],
    walk: model.clips[roles.walk],
    attack: model.clips[roles.attack]
  }
  let current = null
  let playing = null
  return {
    play(state) {
      if (state === playing) return
      const clip = clips[state] || clips.idle
      if (!clip) return
      playing = state
      const speed = state === 'idle' ? roles.idleSpeed : 1
      const next = mixer.clipAction(clip)
      if (clip === current) {
        next.setEffectiveTimeScale(speed)
        return
      }
      next.reset().setEffectiveTimeScale(speed).setEffectiveWeight(1).fadeIn(0.2).play()
      if (current) mixer.clipAction(current).fadeOut(0.2)
      current = clip
    },
    update(dt) {
      mixer.update(dt)
    },
    stop() {
      mixer.stopAllAction()
      mixer.uncacheRoot(model.rigged)
      // The bones of this copy; geometry and textures stay in the GLB cache.
      if (extras.dropRig) extras.dropRig(model.rigged)
    }
  }
}

/** Characters as rigged Tripo models, standing at their cell and breathing idle. */
function npcLayer(group, toWorld, text, extras, list) {
  const shown = []
  for (const npc of list) {
    const file = NPC_MODELS[npc.id]
    if (!file || !available(extras, file)) continue
    loadModel(extras, file, 1.85).then((model) => {
      if (!model) return
      const at = toWorld(npc.x, npc.y)
      model.object.position.set(at.x, 0, at.z)
      const tag = label(text(npc.name), '#e0c060')
      tag.position.set(0, 2.4, 0)
      model.object.add(tag)
      group.add(model.object)
      const anim = animator(model, extras)
      if (anim) anim.play('idle')
      shown.push({ model, anim })
    })
  }
  return {
    /** Ids drawn as models, so the renderer skips their sprite. */
    has: (id) => !!NPC_MODELS[id] && available(extras, NPC_MODELS[id]),
    update(dt) {
      for (const entry of shown) if (entry.anim) entry.anim.update(dt)
    },
    dispose() {
      for (const entry of shown) {
        if (entry.anim) entry.anim.stop()
        group.remove(entry.model.object)
        dispose(entry.model.object)
      }
    }
  }
}

// --- Creatures -------------------------------------------------------------

const LOOKS = {
  lobo_boreal: { color: 0xd8dde2, shape: 'beast', size: 0.9 },
  espectro_de_escarcha: { color: 0x9fe0ff, shape: 'wraith', size: 1.3, glow: 0.6 },
  centinela_runico: { color: 0x6f7780, shape: 'golem', size: 1.6, glow: 0.8, rune: 0x7fd4ff },
  albanil_maldito: { color: 0xa0674a, shape: 'humanoid', size: 1.1 },
  eco: { color: 0xb38cff, shape: 'orb', size: 0.8, glow: 0.9 },
  capataz_de_ladrillo: { color: 0xb0613a, shape: 'humanoid', size: 1.6 },
  guardiana_del_betun: { color: 0x2b2522, shape: 'humanoid', size: 1.6, glow: 0.2 },
  heraldo_de_las_lenguas: { color: 0xe0c060, shape: 'wraith', size: 1.8, glow: 0.7 },
  jardinero_colgante: { color: 0x4f8a3a, shape: 'humanoid', size: 1.7 },
  astrologo_caldeo: { color: 0x3a4ab0, shape: 'wraith', size: 1.8, glow: 0.8 },
  portero_de_bronce: { color: 0xb08a3a, shape: 'golem', size: 2.1, metal: true },
  voz_de_todas_las_lenguas: { color: 0xfff1c0, shape: 'wraith', size: 2.4, glow: 1.2 }
}

function material(look, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color: look.color,
    roughness: look.metal ? 0.35 : 0.8,
    metalness: look.metal ? 0.7 : 0,
    emissive: look.glow ? look.color : 0x000000,
    emissiveIntensity: look.glow || 0,
    transparent: look.shape === 'wraith' || look.shape === 'orb',
    opacity: look.shape === 'wraith' ? 0.82 : 1,
    flatShading: true,
    ...extra
  })
}

function creature(kind) {
  const look = LOOKS[kind] || { color: 0xc04040, shape: 'humanoid', size: 1 }
  const body = new THREE.Group()
  const mat = material(look)
  const add = (geometry, x, y, z, m = mat) => {
    const mesh = new THREE.Mesh(geometry, m)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    body.add(mesh)
    return mesh
  }
  if (look.shape === 'beast') {
    add(new THREE.BoxGeometry(0.5, 0.45, 1.1), 0, 0.55, 0)
    add(new THREE.BoxGeometry(0.38, 0.36, 0.45), 0, 0.78, 0.68)
    add(new THREE.ConeGeometry(0.08, 0.2, 4), -0.12, 1.02, 0.62)
    add(new THREE.ConeGeometry(0.08, 0.2, 4), 0.12, 1.02, 0.62)
    for (const [x, z] of [
      [-0.17, 0.4],
      [0.17, 0.4],
      [-0.17, -0.4],
      [0.17, -0.4]
    ]) {
      add(new THREE.BoxGeometry(0.12, 0.4, 0.12), x, 0.2, z)
    }
    add(new THREE.BoxGeometry(0.1, 0.1, 0.5), 0, 0.7, -0.7)
  } else if (look.shape === 'wraith') {
    add(new THREE.ConeGeometry(0.45, 1.5, 7, 1, true), 0, 0.9, 0)
    add(new THREE.IcosahedronGeometry(0.3, 0), 0, 1.8, 0)
  } else if (look.shape === 'orb') {
    add(new THREE.IcosahedronGeometry(0.35, 1), 0, 1.2, 0)
    const ring = add(new THREE.TorusGeometry(0.55, 0.04, 6, 24), 0, 1.2, 0)
    ring.rotation.x = Math.PI / 2.5
  } else if (look.shape === 'golem') {
    add(new THREE.BoxGeometry(0.9, 1.1, 0.6), 0, 1.15, 0)
    add(new THREE.BoxGeometry(0.5, 0.45, 0.5), 0, 1.95, 0)
    add(new THREE.BoxGeometry(0.3, 0.9, 0.3), -0.65, 1.1, 0)
    add(new THREE.BoxGeometry(0.3, 0.9, 0.3), 0.65, 1.1, 0)
    add(new THREE.BoxGeometry(0.32, 0.6, 0.32), -0.22, 0.3, 0)
    add(new THREE.BoxGeometry(0.32, 0.6, 0.32), 0.22, 0.3, 0)
    if (look.rune) {
      const rune = new THREE.MeshBasicMaterial({ color: look.rune })
      add(new THREE.PlaneGeometry(0.35, 0.35), 0, 1.25, 0.31, rune)
    }
  } else {
    add(new THREE.CylinderGeometry(0.28, 0.34, 0.85, 6), 0, 0.95, 0)
    add(new THREE.IcosahedronGeometry(0.24, 0), 0, 1.55, 0)
    add(new THREE.BoxGeometry(0.12, 0.6, 0.12), -0.36, 0.95, 0)
    add(new THREE.BoxGeometry(0.12, 0.6, 0.12), 0.36, 0.95, 0)
    add(new THREE.BoxGeometry(0.14, 0.55, 0.14), -0.13, 0.28, 0)
    add(new THREE.BoxGeometry(0.14, 0.55, 0.14), 0.13, 0.28, 0)
  }
  body.scale.setScalar(look.size)
  const root = new THREE.Group()
  root.add(body)
  return { root, body, mat, look }
}

/** Keeps one figure per awake creature and moves it toward its cell. */
function actorLayer(group, toWorld, text, extras = {}) {
  let last = null
  const live = new Map()
  const red = new THREE.Color(0xff3020)
  return {
    sync(list, time) {
      const dt = last === null ? 0 : Math.min(0.1, Math.max(0, time - last))
      last = time
      const seen = new Set()
      for (const actor of list || []) {
        seen.add(actor.id)
        let entry = live.get(actor.id)
        if (!entry) {
          entry = creature(actor.kind)
          // The Tripo model, once it loads, takes the place of the primitives.
          const spec = CREATURE_MODELS[actor.kind]
          if (spec) {
            const pending = entry
            loadModel(extras, spec[0], spec[1], spec[2]).then((model) => {
              if (!model) return
              if (pending.gone) {
                // It left while loading: its copy's bones are freed all the same.
                if (extras.dropRig) extras.dropRig(model.rigged)
                return
              }
              pending.body.visible = false
              pending.body = model.object
              pending.anim = animator(model, extras)
              // Without a skeleton (the frost wraith, the echo) it floats a little.
              pending.floaty = !pending.anim
              pending.root.add(model.object)
            })
          }
          const at = toWorld(actor.x, actor.y)
          entry.root.position.copy(at)
          if (actor.guardian) {
            const tag = label(text(actor.name), '#ffcf6a')
            tag.position.set(0, 2 + entry.look.size * 2, 0)
            entry.root.add(tag)
          }
          group.add(entry.root)
          live.set(actor.id, entry)
        }
        const target = toWorld(actor.x, actor.y)
        const from = entry.root.position
        const dx = target.x - from.x
        const dz = target.z - from.z
        if (entry.anim) {
          const moving = Math.abs(dx) + Math.abs(dz) > 0.08
          entry.anim.play(actor.fighting ? 'attack' : moving ? 'walk' : 'idle')
          entry.anim.update(dt)
        }
        if (Math.abs(dx) + Math.abs(dz) > 0.01) entry.root.rotation.y = Math.atan2(dx, dz)
        from.x += dx * 0.18
        from.z += dz * 0.18
        let hover = actor.flying ? 0.35 + Math.sin(time * 2.4 + from.x) * 0.15 : 0
        if (entry.floaty && !actor.flying) hover = 0.12 + Math.sin(time * 1.7 + from.x) * 0.08
        entry.body.position.y = hover
        if (actor.fighting) {
          entry.mat.emissive.copy(red)
          entry.mat.emissiveIntensity = 0.5 + Math.sin(time * 10) * 0.3
        } else if (!entry.look.glow) {
          entry.mat.emissiveIntensity = 0
        }
      }
      for (const [id, entry] of live) {
        if (seen.has(id)) continue
        entry.gone = true
        if (entry.anim) entry.anim.stop()
        group.remove(entry.root)
        dispose(entry.root)
        live.delete(id)
      }
    },
    /** Take every figure off the map (the meadow's crowd draws them instead). */
    clear() {
      this.sync([], last === null ? 0 : last)
    },
    dispose() {
      for (const entry of live.values()) dispose(entry.root)
      live.clear()
    }
  }
}

/** Free what this module made; stop at anything shared with the GLB cache. */
function dispose(node) {
  if (node.userData && node.userData.shared) return
  if (node.geometry) node.geometry.dispose()
  for (const m of node.material ? [node.material].flat() : []) {
    if (m.map) m.map.dispose()
    m.dispose()
  }
  for (const child of node.children) dispose(child)
}

// --- The tower of Babel -----------------------------------------------------

// The stone platform the tower stands on, in metres, and the stair cut into its
// south face that climbs from the door cell to the gate.
const PODIUM = 2.6
const STAIR = { width: 8, steps: 10, run: 0.5 }
// The Tripo tower is fitted to the platform, but never taller than this.
const BABEL_HEIGHT = 80

// The haze of the landmark. Its foot sits in the same fog as the snow around it,
// so it never floats over a fogged plain; higher up only a thin air haze
// remains (from x to y metres, at most z), reached at w metres of height, so
// the tower still stands on the horizon from anywhere on the continent.
const HAZE = { babelAir: { value: new THREE.Vector4(160, 1400, 0.45, 32) } }

/** Give a material the tower's haze instead of the scene's plain fog. */
function hazy(material) {
  material.fog = true
  material.onBeforeCompile = (shader) => {
    shader.uniforms.babelAir = HAZE.babelAir
    shader.vertexShader =
      'varying float vBabelY;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vBabelY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;'
      )
    shader.fragmentShader =
      'uniform vec4 babelAir;\nvarying float vBabelY;\n' +
      shader.fragmentShader.replace(
        '#include <fog_fragment>',
        [
          '#ifdef USE_FOG',
          '  float groundFog = smoothstep( fogNear, fogFar, vFogDepth );',
          '  float airFog = smoothstep( babelAir.x, babelAir.y, vFogDepth ) * babelAir.z;',
          '  float rise = smoothstep( 0.0, babelAir.w, vBabelY );',
          '  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, mix( groundFog, airFog, rise ) );',
          '#endif'
        ].join('\n')
      )
  }
  material.customProgramCacheKey = () => 'babel-haze'
  material.needsUpdate = true
  return material
}

/** A canvas texture that repeats, in sRGB. */
function canvasTexture(size, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  paint(canvas.getContext('2d'), size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

// A seeded random, so the bricks look the same on every visit.
function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Sun-dried mud brick in courses, 3 m of wall per repeat. */
function brickTexture() {
  return canvasTexture(256, (g, size) => {
    const rnd = seeded(7)
    const tones = ['#9c7656', '#a37d5a', '#93704f', '#aa8560', '#8c6a4b', '#9f7a55']
    g.fillStyle = '#6e5440'
    g.fillRect(0, 0, size, size)
    const course = size / 10
    const brick = size / 5
    for (let row = 0; row < 10; row++) {
      const shift = row % 2 ? brick / 2 : 0
      for (let i = -1; i < 6; i++) {
        g.fillStyle = tones[Math.floor(rnd() * tones.length)]
        g.fillRect(i * brick + shift + 2, row * course + 2, brick - 3, course - 3)
      }
    }
    // Weathering: straw specks, dark stains and a darker damp foot (the
    // bottom of the canvas is the foot of a wall up to 3 m high).
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = rnd() < 0.6 ? 'rgba(50, 34, 20, 0.22)' : 'rgba(225, 196, 150, 0.14)'
      g.fillRect(rnd() * size, rnd() * size, 2 + rnd() * 3, 1 + rnd() * 2)
    }
    const damp = g.createLinearGradient(0, size, 0, size * 0.55)
    damp.addColorStop(0, 'rgba(40, 28, 18, 0.45)')
    damp.addColorStop(1, 'rgba(40, 28, 18, 0)')
    g.fillStyle = damp
    g.fillRect(0, 0, size, size)
  })
}

/** Large worn paving slabs for the top of the platform and the stair treads. */
function pavingTexture() {
  return canvasTexture(256, (g, size) => {
    const rnd = seeded(11)
    g.fillStyle = '#5e4a36'
    g.fillRect(0, 0, size, size)
    const slab = size / 4
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const l = 50 + rnd() * 9
        g.fillStyle = `hsl(30, 30%, ${l}%)`
        g.fillRect(x * slab + 2, y * slab + 2, slab - 4, slab - 4)
      }
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = 'rgba(60, 44, 28, 0.2)'
      g.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 3, 1 + rnd() * 2)
    }
  })
}

/**
 * Boxes [w, h, d, x, y, z] as two geometries, the walls and the tops, with UVs
 * in metres (one repeat every `tile`), so every wall shows the same bricks and
 * the whole platform costs two draw calls.
 */
function slabs(boxes, tile) {
  const walls = []
  const tops = []
  for (const [w, h, d, x, y, z] of boxes) {
    const box = new THREE.BoxGeometry(w, h, d)
    const uv = box.attributes.uv
    // BoxGeometry's faces: +x, -x, +y, -y, +z, -z, four vertices each.
    const spans = [
      [d, h],
      [d, h],
      [w, d],
      [w, d],
      [w, h],
      [w, h]
    ]
    for (let face = 0; face < 6; face++) {
      for (let v = face * 4; v < face * 4 + 4; v++) {
        uv.setXY(v, (uv.getX(v) * spans[face][0]) / tile, (uv.getY(v) * spans[face][1]) / tile)
      }
    }
    box.translate(x, y, z)
    const groups = box.groups.slice()
    const flat = box.toNonIndexed()
    for (const group of groups) {
      const part = new THREE.BufferGeometry()
      for (const name of ['position', 'normal', 'uv']) {
        const a = flat.attributes[name]
        const from = group.start * a.itemSize
        const to = (group.start + group.count) * a.itemSize
        part.setAttribute(name, new THREE.BufferAttribute(a.array.slice(from, to), a.itemSize))
      }
      ;(group.materialIndex === 2 ? tops : walls).push(part)
    }
    box.dispose()
    flat.dispose()
  }
  const out = [mergeGeometries(walls), mergeGeometries(tops)]
  for (const part of [...walls, ...tops]) part.dispose()
  return out
}

/** Several geometries, each moved to [x, y, z], as one. */
function merged(parts) {
  const out = mergeGeometries(parts.map(([geometry, x, y, z]) => geometry.translate(x, y, z)))
  for (const [geometry] of parts) geometry.dispose()
  return out
}

/** A soft round spot, for the trampled ground. */
function softSpot(inner, outer, pixels = 128) {
  return canvasTexture(pixels, (g, size) => {
    const r = size / 2
    const grad = g.createRadialGradient(r, r, 0, r, r, r)
    grad.addColorStop(0, inner)
    grad.addColorStop(0.55, inner)
    grad.addColorStop(1, outer)
    g.fillStyle = grad
    g.fillRect(0, 0, size, size)
  })
}

/** A lapis banner with a gold border and the eight-pointed star of Ishtar. */
function bannerTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 192
  const g = canvas.getContext('2d')
  g.fillStyle = '#25407e'
  g.fillRect(0, 0, 64, 192)
  g.strokeStyle = '#d9b45a'
  g.lineWidth = 5
  g.strokeRect(5, 5, 54, 172)
  g.fillStyle = '#e2bf62'
  g.beginPath()
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8
    const r = i % 2 ? 9 : 22
    g.lineTo(32 + Math.sin(a) * r, 62 - Math.cos(a) * r)
  }
  g.fill()
  // The swallowtail at the bottom.
  g.clearRect(0, 182, 64, 10)
  g.fillStyle = '#25407e'
  g.beginPath()
  g.moveTo(0, 176)
  g.lineTo(64, 176)
  g.lineTo(64, 192)
  g.lineTo(32, 176)
  g.lineTo(0, 192)
  g.fill()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/**
 * What stands around the tower, whichever tower is drawn: the brick platform
 * with its stair to the gate, braziers and lapis banners on the terrace, the
 * trampled ground of the works and swifts around its upper levels. `update(time)` moves what moves.
 */
function babelGrounds(TOWER) {
  const group = new THREE.Group()
  const W = (TOWER.halfW * 2 - 1) * CX
  const D = (TOWER.halfH * 2 - 1) * CZ
  const solid = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }

  // The platform: one block behind the stair, two wings beside it, and the
  // stair itself, one tread per step from the door cell up to the terrace.
  const deep = STAIR.steps * STAIR.run
  const half = STAIR.width / 2
  const wingW = W / 2 - half
  const boxes = [[W, PODIUM, D - deep, 0, PODIUM / 2, -deep / 2]]
  for (const side of [-1, 1]) {
    boxes.push([wingW, PODIUM, deep, side * (half + wingW / 2), PODIUM / 2, D / 2 - deep / 2])
  }
  const rise = PODIUM / STAIR.steps
  for (let i = 0; i < STAIR.steps; i++) {
    const h = rise * (i + 1)
    boxes.push([STAIR.width, h, STAIR.run, 0, h / 2, D / 2 - STAIR.run / 2 - i * STAIR.run])
  }
  const [walls, tops] = slabs(boxes, 3)
  solid(walls, hazy(new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.95 })))
  solid(tops, hazy(new THREE.MeshStandardMaterial({ map: pavingTexture(), roughness: 0.9 })))

  // A dark bitumen course along the top of the platform, broken by the stair.
  const band = 0.32
  const lip = 0.2
  const y = PODIUM - band / 2 + 0.04
  const course = [
    [new THREE.BoxGeometry(W + lip * 2, band, lip * 2), 0, y, -D / 2],
    [new THREE.BoxGeometry(lip * 2, band, D + lip * 2), -W / 2, y, 0],
    [new THREE.BoxGeometry(lip * 2, band, D + lip * 2), W / 2, y, 0]
  ]
  for (const side of [-1, 1]) {
    course.push([
      new THREE.BoxGeometry(wingW + lip, band, lip * 2),
      side * (half + wingW / 2),
      y,
      D / 2
    ])
  }
  solid(merged(course), hazy(new THREE.MeshStandardMaterial({ color: 0x2c241d, roughness: 0.6 })))

  // Two braziers on the terrace, either side of the stair head.
  const feet = []
  const bowls = []
  const flames = []
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xff7a1e,
    transparent: true,
    opacity: 0.88
  })
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffd56a })
  for (const side of [-1, 1]) {
    const x = side * (half + 1.4)
    const z = D / 2 - 1.2
    feet.push([new THREE.BoxGeometry(1.1, 1.2, 1.1), x, PODIUM + 0.6, z])
    bowls.push([new THREE.CylinderGeometry(0.85, 0.45, 0.55, 10), x, PODIUM + 1.45, z])
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.8, 7), flameMat)
    flame.position.set(x, PODIUM + 2.55, z)
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1, 6), coreMat)
    core.position.set(x, PODIUM + 2.15, z)
    group.add(flame, core)
    flames.push(flame, core)
  }
  solid(merged(feet), hazy(new THREE.MeshStandardMaterial({ color: 0x8f6f4f, roughness: 0.9 })))
  solid(
    merged(bowls),
    hazy(new THREE.MeshStandardMaterial({ color: 0x9a7438, roughness: 0.45, metalness: 0.6 }))
  )

  // Lapis banners on tall poles: two by the stair, two at the front corners.
  // One geometry for the poles, one for the cloth, which waves in update().
  const poleH = 9
  const bannerH = 5.2
  const wood = []
  const cloths = []
  for (const [x, z] of [
    [-(half + 3.6), D / 2 - 0.8],
    [half + 3.6, D / 2 - 0.8],
    [-W / 2 + 1.2, D / 2 - 1.2],
    [W / 2 - 1.2, D / 2 - 1.2]
  ]) {
    wood.push([new THREE.CylinderGeometry(0.1, 0.13, poleH, 6), x, PODIUM + poleH / 2, z])
    wood.push([new THREE.BoxGeometry(2, 0.12, 0.12), x, PODIUM + poleH - 0.4, z + 0.1])
    cloths.push([
      new THREE.PlaneGeometry(1.7, bannerH, 1, 8).translate(0, -bannerH / 2, 0),
      x,
      PODIUM + poleH - 0.45,
      z + 0.16
    ])
  }
  solid(merged(wood), hazy(new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.85 })))
  const clothGeo = merged(cloths)
  solid(
    clothGeo,
    hazy(
      new THREE.MeshStandardMaterial({
        map: bannerTexture(),
        roughness: 0.8,
        side: THREE.DoubleSide,
        alphaTest: 0.5
      })
    )
  )
  const clothBase = clothGeo.attributes.position.array.slice()
  // How far down its banner each vertex hangs (0 at the bar), and its phase.
  const sway = []
  const perBanner = clothBase.length / 3 / cloths.length
  for (let v = 0; v < clothBase.length; v += 3) {
    const top = PODIUM + poleH - 0.45
    sway.push((top - clothBase[v + 1]) / bannerH, Math.floor(v / 3 / perBanner) * 1.9)
  }

  // The trampled, muddy ground of the works around the platform.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(W, D) * 0.95, 48).rotateX(-Math.PI / 2),
    hazy(
      new THREE.MeshStandardMaterial({
        map: softSpot('rgba(112, 96, 74, 0.72)', 'rgba(112, 96, 74, 0)'),
        transparent: true,
        depthWrite: false,
        roughness: 1,
        polygonOffset: true,
        polygonOffsetFactor: -2
      })
    )
  )
  ground.position.y = 0.05
  ground.receiveShadow = true
  ground.renderOrder = -1
  group.add(ground)

  const rnd = seeded(23)

  // Swifts wheeling round the upper levels: two triangles each, one buffer.
  const SWIFTS = 16
  const wings = new Float32Array(SWIFTS * 6 * 3)
  const birdGeo = new THREE.BufferGeometry()
  birdGeo.setAttribute('position', new THREE.BufferAttribute(wings, 3))
  const birdMat = hazy(new THREE.MeshBasicMaterial({ color: 0x2b2622, side: THREE.DoubleSide }))
  const birds = new THREE.Mesh(birdGeo, birdMat)
  birds.frustumCulled = false
  group.add(birds)
  const flock = Array.from({ length: SWIFTS }, () => ({
    radius: 30 + rnd() * 18,
    height: 40 + rnd() * 30,
    speed: (0.18 + rnd() * 0.12) * (rnd() < 0.3 ? -1 : 1),
    phase: rnd() * Math.PI * 2,
    flap: 7 + rnd() * 4,
    size: 0.7 + rnd() * 0.35
  }))

  return {
    group,
    update(time) {
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i]
        const s = 1 + Math.sin(time * 13 + i * 1.7) * 0.12 + Math.sin(time * 7.3 + i) * 0.08
        f.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s))
      }
      const cloth = clothGeo.attributes.position.array
      for (let v = 0, k = 0; v < cloth.length; v += 3, k += 2) {
        const down = sway[k]
        cloth[v + 2] =
          clothBase[v + 2] + Math.sin(time * 2.2 + sway[k + 1] + down * 4.5) * 0.35 * down
      }
      clothGeo.attributes.position.needsUpdate = true
      for (let i = 0; i < SWIFTS; i++) {
        const b = flock[i]
        const a = b.phase + time * b.speed
        const x = Math.sin(a) * b.radius
        const z = Math.cos(a) * b.radius
        const y = b.height + Math.sin(time * 0.7 + b.phase) * 3
        // Heading along the circle; the wings beat up and down.
        const dir = Math.sign(b.speed)
        const hx = Math.cos(a) * dir
        const hz = -Math.sin(a) * dir
        const lift = Math.sin(time * b.flap + b.phase) * 0.6 * b.size
        const span = 1.1 * b.size
        const nose = 0.45 * b.size
        const o = i * 18
        // Left wing: nose, tip, tail; right wing the same mirrored.
        const sides = [
          [hz, -hx],
          [-hz, hx]
        ]
        for (let w = 0; w < 2; w++) {
          const [sx, sz] = sides[w]
          const k = o + w * 9
          wings.set(
            [
              x + hx * nose,
              y,
              z + hz * nose,
              x + sx * span - hx * 0.2,
              y + lift,
              z + sz * span - hz * 0.2,
              x - hx * nose,
              y,
              z - hz * nose
            ],
            k
          )
        }
      }
      birdGeo.attributes.position.needsUpdate = true
    }
  }
}

/**
 * A stepped ziggurat with a spiral ramp and a shrine on top, from the same
 * TOWER numbers the ascii stamp uses, on its brick platform: what stands until
 * the Tripo model arrives, or instead of it. Its haze (`hazy`) lets it rise out
 * of the snow's fog and still stand on the horizon from anywhere on the
 * continent, the way a landmark should.
 */
function babelTower(TOWER, text) {
  const group = new THREE.Group()
  const tiers = new THREE.Group()
  group.add(tiers)
  const tierHeight = 6.5
  const colors = [0xb89a6a, 0xa88a5c, 0xc4a676, 0x9c7f55, 0xb9996b, 0xa58658, 0xd1b483]
  const ramp = hazy(new THREE.MeshStandardMaterial({ color: 0x8a6d48, roughness: 0.9 }))
  const dark = hazy(new THREE.MeshBasicMaterial({ color: 0x2b2118 }))
  for (let tier = 0; tier < TOWER.tiers; tier++) {
    // Inside the platform's edge, behind the stair.
    const w = (TOWER.halfW * 2 - 1 - tier * TOWER.stepW * 2) * CX - STAIR.steps * STAIR.run * 2
    const d = (TOWER.halfH * 2 - 1 - tier * TOWER.stepH * 2) * CZ - STAIR.steps * STAIR.run * 2
    const mat = hazy(
      new THREE.MeshStandardMaterial({
        color: colors[tier % colors.length],
        roughness: 0.95,
        flatShading: true
      })
    )
    const block = new THREE.Mesh(new THREE.BoxGeometry(w, tierHeight, d), mat)
    block.position.y = PODIUM + tier * tierHeight + tierHeight / 2
    block.castShadow = true
    block.receiveShadow = true
    tiers.add(block)
    // A row of dark arches around each terrace gives the tower its scale.
    const arches = Math.max(4, Math.floor(w / 5))
    for (let i = 0; i < arches; i++) {
      const x = -w / 2 + (i + 0.5) * (w / arches)
      for (const z of [d / 2 + 0.02, -d / 2 - 0.02]) {
        const arch = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.6), dark)
        arch.position.set(x, PODIUM + tier * tierHeight + 1.6, z)
        if (z < 0) arch.rotation.y = Math.PI
        tiers.add(arch)
      }
    }
    // The ramp climbs one face per terrace, turning around the tower.
    if (tier < TOWER.tiers - 1) {
      const face = tier % 4
      const long = face % 2 === 0 ? w : d
      const slope = new THREE.Mesh(new THREE.BoxGeometry(long * 0.8, 0.6, 2.4), ramp)
      const half = face % 2 === 0 ? d / 2 : w / 2
      slope.position.y = PODIUM + tier * tierHeight + tierHeight / 2
      slope.rotation.z = Math.atan2(tierHeight, long * 0.8)
      const pivot = new THREE.Group()
      pivot.add(slope)
      slope.position.z = half + 1.2
      pivot.rotation.y = (-face * Math.PI) / 2
      tiers.add(pivot)
    }
  }
  const top = PODIUM + TOWER.tiers * tierHeight
  const shrine = new THREE.Mesh(
    new THREE.BoxGeometry(6, 5, 6),
    hazy(new THREE.MeshStandardMaterial({ color: 0x3a5fa0, roughness: 0.5 }))
  )
  shrine.position.y = top + 2.5
  tiers.add(shrine)
  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.6, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd36a, fog: false })
  )
  beacon.position.y = top + 7
  tiers.add(beacon)
  const tag = label(text('torre de babel'), '#ffd36a')
  tag.position.y = top + 11
  tag.material.fog = false
  group.add(tag)
  const grounds = babelGrounds(TOWER)
  group.add(grounds.group)
  group.userData.beacon = beacon
  group.userData.tiers = tiers
  group.userData.tag = tag
  group.userData.grounds = grounds
  group.userData.top = top
  return group
}

// --- The mountains at the end of the world ----------------------------------

// Metres from the hero to the ranges: past the tower from the farthest corner of the
// continent (1464 m) and inside the camera's far plane (2000 m, chapterZeroData in the
// page).
const RANGE_AT = 1850
// Each range: peaks around the circle, lowest and highest in metres, and its colour.
// Low on purpose, 2 to 5 degrees over the horizon: the landmark is the tower.
const RANGES = [
  { peaks: 34, low: 95, high: 178, color: 0xa4b8cc, seed: 11 },
  { peaks: 27, low: 48, high: 112, color: 0x8ba2b8, seed: 29 }
]
// The colour of the haze at their feet: the fog of Hyperborea (MOODS in tripo-efectos.js).
const RANGE_HAZE = 0xc9d4de
// Up to this height the ranges are pure haze, and over the next RANGE_FADE metres they
// turn to rock. The trees past the fog (120 m) are that same colour and reach 1.4
// degrees, 46 m at this distance: against bare rock they would stand out as white
// cut-outs.
const RANGE_CLEAR = 50
const RANGE_FADE = 40

/**
 * Two jagged ranges on the horizon, the far one pale and the near one a little darker,
 * both sunk in the haze: one mesh, one draw call, 488 triangles. They turn with nobody
 * and walk with the hero, so they never get closer.
 */
function mountains() {
  const points = []
  const shades = []
  const haze = new THREE.Color(RANGE_HAZE)
  const at = (angle, height, radius, color) => {
    points.push(Math.sin(angle) * radius, height, Math.cos(angle) * radius)
    shades.push(color.r, color.g, color.b)
  }
  RANGES.forEach(({ peaks, low, high, color, seed }, row) => {
    const next = seeded(seed)
    const rock = new THREE.Color(color)
    const tint = (tall) =>
      haze.clone().lerp(rock, Math.min(1, Math.max(0, (tall - RANGE_CLEAR) / RANGE_FADE)))
    const radius = RANGE_AT - row * 40
    // Peak, saddle, peak: uneven steps and heights, and the last point is the first.
    const ridge = []
    for (let i = 0; i < peaks * 2; i++) {
      const tall = low + (high - low) * next()
      ridge.push([
        ((i + 0.3 + 0.4 * next()) / (peaks * 2)) * Math.PI * 2,
        i % 2 ? low * 0.45 + tall * 0.2 : tall
      ])
    }
    ridge.push([ridge[0][0] + Math.PI * 2, ridge[0][1]])
    for (let i = 0; i < ridge.length - 1; i++) {
      const [a, ha] = ridge[i]
      const [b, hb] = ridge[i + 1]
      // The foot, all haze, and over it the slope that clears.
      const ma = Math.min(ha, RANGE_CLEAR)
      const mb = Math.min(hb, RANGE_CLEAR)
      at(a, -20, radius, haze)
      at(a, ma, radius, haze)
      at(b, mb, radius, haze)
      at(a, -20, radius, haze)
      at(b, mb, radius, haze)
      at(b, -20, radius, haze)
      at(a, ma, radius, haze)
      at(a, ha, radius, tint(ha))
      at(b, hb, radius, tint(hb))
      at(a, ma, radius, haze)
      at(b, hb, radius, tint(hb))
      at(b, mb, radius, haze)
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3))
  const mesh = new THREE.Mesh(
    geometry,
    // The haze is painted on them: the scene's own fog would hide them whole.
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })
  )
  mesh.frustumCulled = false
  return mesh
}

// --- Hyperborea, streamed ---------------------------------------------------

/**
 * @param {object} juego - the bundled game module (scripts/tripo-juego.js)
 * @param {object} opts
 * @param {object} [opts.extras] - what the page passes to buildWorld (text, glb...)
 * @param {boolean} [opts.few] fewer plants far away (a phone)
 * @param {THREE.Camera} [opts.camera]
 * @param {{x: number, y: number}} [opts.at] - the hero's cell
 */
export function buildHyperborea(juego, opts = {}) {
  const cz = juego.chapterZero
  const { continent, TOWER, WAYSTONES, GUIDES, ARRIVAL } = cz
  const extras = opts.extras || {}
  const text = extras.text || ((name) => name)
  const group = new THREE.Group()
  const toWorld = (x, y) => new THREE.Vector3(x * CX + CX / 2, 0, y * CZ + CZ / 2)
  const tiles = new Map()
  const queue = []
  // Characters with a Tripo model are drawn rigged; the rest stay sprites.
  const people = npcLayer(group, toWorld, text, extras, GUIDES)
  const towerBox = {
    x0: TOWER.x - TOWER.halfW,
    x1: TOWER.x + TOWER.halfW,
    y0: TOWER.y - TOWER.halfH,
    y1: TOWER.y + TOWER.halfH
  }

  function tileData(tx, ty) {
    const x0 = tx * TILE_W
    const y0 = ty * TILE_H
    // Two cells more on each side: the ground of the next tiles, so a road along
    // the seam is not cut in a straight line (soilTexture in mundo.js).
    const source = continent.region(x0 - 2, y0 - 2, TILE_W + 4, TILE_H + 4)
    const wide = source.map((row, j) => {
      let out = ''
      for (let i = 0; i < row.length; i++) {
        const x = x0 + i - 2
        const y = y0 + j - 2
        const inTower = x >= towerBox.x0 && x <= towerBox.x1 && y >= towerBox.y0 && y <= towerBox.y1
        out += translateCell(row[i], inTower)
      }
      return out
    })
    const rows = wide.slice(2, -2).map((row) => row.slice(2, -2))
    // The hero stands right below a waystone: the two posts beside it on that row
    // would cover his feet, so there the ground shows. The game's own cells stay.
    for (const stone of WAYSTONES) {
      const [i, j] = [stone.x - x0, stone.y - y0]
      if (i < 1 || j < 0 || i >= TILE_W - 1 || j >= TILE_H) continue
      const below = translateCell(continent.region(stone.x, stone.y + 1, 1, 1)[0], false)
      if (!SNOW_TILES[below] || SNOW_TILES[below].solid) continue
      rows[j] = rows[j].slice(0, i - 1) + below + rows[j][i] + below + rows[j].slice(i + 2)
    }
    const npcs = GUIDES.filter(
      (g) => g.x >= x0 && g.x < x0 + TILE_W && g.y >= y0 && g.y < y0 + TILE_H && !people.has(g.id)
    ).map((g) => ({
      id: g.id,
      name: g.name,
      role: g.role,
      line: g.line,
      kind: NPC_KINDS[g.id] || 'villager',
      x: g.x - x0,
      y: g.y - y0
    }))
    return {
      data: {
        id: 'hyperborea',
        kind: 'map',
        name: 'hiperborea',
        width: TILE_W,
        height: TILE_H,
        rows,
        around: { at: [x0, y0], rows: wide },
        tiles: SNOW_TILES,
        npcs,
        ...SNOW_LOOK
      }
    }
  }

  function buildTile(tx, ty) {
    const key = tx + ',' + ty
    if (tiles.has(key)) return
    const { data } = tileData(tx, ty)
    // A tile sits beside its neighbours: no landscape around it (terreno.js).
    const built = buildWorld(data, { ...extras, terrain: false })
    built.group.position.set(tx * TILE_W * CX, 0, ty * TILE_H * CZ)
    // Each waystone in the tile gets its standing stone and name. Whether it is
    // discovered is drawn by the page's shared waystone marks (piedras.js), the
    // same halo and gem as in the kingdom.
    for (const stone of WAYSTONES) {
      if (stone.x < tx * TILE_W || stone.x >= (tx + 1) * TILE_W) continue
      if (stone.y < ty * TILE_H || stone.y >= (ty + 1) * TILE_H) continue
      const pillar = runestone(tx + ',' + ty)
      const p = toWorld(stone.x, stone.y - 1)
      pillar.position.set(p.x - built.group.position.x, 0, p.z - built.group.position.z)
      built.group.add(pillar)
      const tag = label(text(stone.name), '#9fd8ff')
      tag.position.set(pillar.position.x, 4.6, pillar.position.z)
      built.group.add(tag)
    }
    group.add(built.group)
    built.plants = []
    built.group.traverse((child) => {
      if (child.userData.plants) built.plants.push(child)
    })
    tiles.set(key, built)
    thinPlants(built)
  }

  // How much of each plant zone is drawn, by its distance to the hero. Runs when
  // the hero changes cell or a tile appears, never every frame.
  const few = !!opts.few
  const DENSE = 150 // of one kind, in a zone of 32 x 32 m
  function thinPlants(built) {
    const h = toWorld(hero.x, hero.y)
    const { x, z } = built.group.position
    for (const mesh of built.plants) {
      const zone = mesh.userData.plants
      // To the nearest side of the zone, 0 inside it.
      const gap = (away) => Math.max(0, Math.abs(away) - zone.half)
      const d = Math.hypot(gap(x + zone.x - h.x), gap(z + zone.z - h.z))
      const dense = zone.full > DENSE * (zone.half / 16) ** 2
      const part = plantDensity(d, zone.kind, { few, dense })
      mesh.count = Math.ceil(zone.full * part)
      mesh.visible = mesh.count > 0
      mesh.castShadow = zone.shadow && d < 26
    }
  }

  function runestone() {
    const stone = new THREE.Group()
    if (stoneTemplate) {
      stone.add(stoneTemplate.clone(true))
      return stone
    }
    const rock = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 3, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x7c858c, roughness: 0.9, flatShading: true })
    )
    rock.position.y = 1.5
    rock.castShadow = true
    const rune = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 1.4),
      new THREE.MeshBasicMaterial({ color: 0x7fd4ff })
    )
    rune.position.set(0, 1.7, 0.31)
    stone.add(rock, rune)
    return stone
  }

  // Tripo models of the waystone and the gate, when they exist.
  let stoneTemplate = null
  if (extras.glb) {
    extras
      .glb('piedra-de-paso.glb')
      .then((object) => {
        if (!object) return
        stoneTemplate = fit(object, 3.4)
        stoneTemplate.traverse((child) => {
          child.userData.shared = true
        })
      })
      .catch(() => {})
    extras
      .glb('puerta-boreal.glb')
      .then((object) => {
        if (!object) return
        const gate = new THREE.Group()
        gate.add(fit(object, 7))
        object.userData.shared = true
        const at = toWorld(ARRIVAL.x, ARRIVAL.y - 1)
        gate.position.set(at.x, 0, at.z)
        group.add(gate)
      })
      .catch(() => {})
  }

  // The arrival portal: a ring of light where the boreal gate opens.
  const portal = new THREE.Mesh(
    new THREE.TorusGeometry(2.4, 0.25, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0x7fe8ff })
  )
  const pp = toWorld(ARRIVAL.x, ARRIVAL.y)
  portal.position.set(pp.x, 2.6, pp.z + 0.6)
  group.add(portal)

  const tower = babelTower(TOWER, text)
  const centre = toWorld(TOWER.x, TOWER.y)
  tower.position.set(centre.x, 0, centre.z)
  group.add(tower)
  // When the Tripo model of the tower exists, it replaces the procedural one:
  // as broad as the platform allows, on top of it, its gate at the stair head.
  if (extras.glb) {
    extras
      .glb('babel.glb')
      .then((object) => {
        if (!object) return
        object.updateMatrixWorld(true)
        const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3())
        const W = (TOWER.halfW * 2 - 1) * CX
        const D = (TOWER.halfH * 2 - 1) * CZ
        const ledge = STAIR.steps * STAIR.run * 2
        object.scale.multiplyScalar(
          Math.min((W - ledge) / size.x, (D - ledge) / size.z, BABEL_HEIGHT / size.y)
        )
        object.updateMatrixWorld(true)
        const placed = new THREE.Box3().setFromObject(object)
        const mid = placed.getCenter(new THREE.Vector3())
        object.position.x -= mid.x
        object.position.z += D / 2 - ledge / 2 - placed.max.z
        object.position.y += PODIUM - placed.min.y
        object.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true
            child.receiveShadow = true
            for (const m of [child.material].flat()) hazy(m)
          }
        })
        object.userData.shared = true
        tower.userData.tiers.visible = false
        tower.userData.tag.position.y = PODIUM + placed.max.y - placed.min.y + 6
        tower.add(object)
      })
      .catch(() => {})
  }

  // The ground goes on under and beyond the tiles, into the fog, in the colour of
  // the soil around the hero: the world does not end where the tiles end.
  const beyond = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: SNOW_LOOK.ground.s, roughness: 1 })
  )
  beyond.position.y = -0.05
  group.add(beyond)
  const range = mountains()
  group.add(range)
  const soilUnder = new THREE.Color(SNOW_LOOK.ground.s)

  // Falling snow around the camera target.
  const FLAKES = 600
  const flakePos = new Float32Array(FLAKES * 3)
  for (let i = 0; i < FLAKES; i++) {
    flakePos.set(
      [(Math.random() - 0.5) * 60, Math.random() * 25, (Math.random() - 0.5) * 60],
      i * 3
    )
  }
  const flakeGeo = new THREE.BufferGeometry()
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3))
  const snow = new THREE.Points(
    flakeGeo,
    new THREE.PointsMaterial({
      color: 0xffffff,
      map: softSpot('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 32),
      size: 0.16,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    })
  )
  group.add(snow)

  const actors = actorLayer(group, toWorld, text, extras)
  let clock = null

  // The sleeping Colossus: the São Paulo Tripo model, reused and frozen.
  const { COLOSSUS } = cz
  const frozen = []
  if (COLOSSUS && extras.glb) {
    const at = toWorld(COLOSSUS.x + COLOSSUS.width / 2, COLOSSUS.y + COLOSSUS.height / 2)
    extras
      .glb('coloso.glb')
      .then((object) => {
        if (!object) return
        fit(object, 13)
        const ice = new THREE.Color(0x9fd6f2)
        object.traverse((child) => {
          if (!child.isMesh) return
          child.material = [child.material].flat().map((m) => {
            const icy = m.clone()
            // The texture stays (it is Tripo's work); the tint and glow turn it to ice.
            if (icy.color) icy.color.copy(ice)
            if (icy.emissive) icy.emissive.setHex(0x2a5a70)
            icy.roughness = 0.25
            icy.metalness = 0.05
            frozen.push(icy)
            return icy
          })
          if (child.material.length === 1) child.material = child.material[0]
        })
        const statue = new THREE.Group()
        statue.add(object)
        statue.position.set(at.x, 0, at.z)
        statue.rotation.y = -Math.PI / 3
        const tag = label(text('el coloso dormido'), '#bfe3f2')
        tag.position.set(at.x, 15, at.z)
        // The geometry belongs to the GLB cache; only the icy materials are ours.
        object.userData.shared = true
        group.add(statue, tag)
      })
      .catch(() => {})
  }

  // A golden arrow at the hero's feet points to the tower while it is far and out
  // of the picture: behind the camera, to a side, or under the 2.5D camera, which
  // looks down. The fog, the light and the far plane are the page's (the map data
  // asks for them: `air` and `far`).
  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.8, 3).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffcf4a, transparent: true, opacity: 0.6 })
  )
  arrow.position.y = 0.06
  group.add(arrow)
  const camera = opts.camera
  const spire = new THREE.Vector3(centre.x, BABEL_HEIGHT / 2, centre.z)
  const seen = new THREE.Vector3()
  function towerInView() {
    if (!camera) return false
    // Looking down more than 35 degrees the horizon is out of the picture.
    if (camera.getWorldDirection(seen).y < -0.574) return false
    seen.copy(spire).project(camera)
    return seen.z < 1 && Math.abs(seen.x) < 1 && Math.abs(seen.y) < 1.2
  }

  let hero = opts.at ? { ...opts.at } : { x: ARRIVAL.x, y: ARRIVAL.y + 2 }
  function follow(at) {
    if (at) hero = { x: at.x, y: at.y }
    const tx = Math.floor(hero.x / TILE_W)
    const ty = Math.floor(hero.y / TILE_H)
    const wanted = new Set()
    for (let y = ty - RING.north; y <= ty + RING.south; y++) {
      for (let x = tx - RING.west; x <= tx + RING.east; x++) {
        const outside = x < 0 || y < 0 || x * TILE_W >= continent.width
        if (outside || y * TILE_H >= continent.height) continue
        const key = x + ',' + y
        wanted.add(key)
        if (!tiles.has(key) && !queue.includes(key)) queue.push(key)
      }
    }
    // Nearest first: the tile under the hero is built before the ring around it.
    queue.sort((a, b) => {
      const [ax, ay] = a.split(',').map(Number)
      const [bx, by] = b.split(',').map(Number)
      return Math.hypot(ax - tx, ay - ty) - Math.hypot(bx - tx, by - ty)
    })
    for (let i = queue.length - 1; i >= 0; i--) if (!wanted.has(queue[i])) queue.splice(i, 1)
    for (const [key, built] of tiles) {
      if (wanted.has(key)) continue
      group.remove(built.group)
      built.dispose()
      tiles.delete(key)
    }
    for (const built of tiles.values()) thinPlants(built)
    const [ch = ' '] = continent.region(Math.floor(hero.x), Math.floor(hero.y), 1, 1)
    const soil = SNOW_LOOK.ground[translateCell(ch, false)]
    if (soil !== undefined) soilUnder.setHex(soil)
  }
  follow(hero)
  // The tile under the hero is ready before the first frame.
  if (queue.length) buildTile(...queue.shift().split(',').map(Number))

  // While the meadow's combat view (chapterZeroPlaces) draws the creatures, the
  // figures of this module stay off.
  let handed = false
  return {
    group,
    toWorld,
    chapterZero: true,
    follow,
    actors: (list, time) => (handed ? null : actors.sync(list, time)),
    handOver(on) {
      handed = !!on
      if (handed) actors.clear()
    },
    update(time) {
      const dt = clock === null ? 0 : Math.min(0.1, Math.max(0, time - clock))
      clock = time
      people.update(dt)
      // One tile per frame keeps walking smooth while the ring fills in.
      if (queue.length) buildTile(...queue.shift().split(',').map(Number))
      for (const built of tiles.values()) if (built.update) built.update(time)
      tower.userData.beacon.rotation.y = time * 0.6
      tower.userData.grounds.update(time)
      portal.material.color.setHSL(0.53, 0.9, 0.62 + Math.sin(time * 2) * 0.1)
      const h = toWorld(hero.x, hero.y)
      snow.position.set(h.x, 0, h.z)
      const dx = centre.x - h.x
      const dz = centre.z - h.z
      const far = Math.hypot(dx, dz)
      beyond.position.set(h.x, -0.05, h.z)
      range.position.set(h.x, 0, h.z)
      beyond.material.color.lerp(soilUnder, Math.min(1, dt * 1.5))
      arrow.visible = far > 45 && !towerInView()
      if (arrow.visible) {
        const yaw = Math.atan2(dx, dz)
        const lead = 3.2 + Math.sin(time * 3) * 0.25
        arrow.position.set(h.x + Math.sin(yaw) * lead, 0.06, h.z + Math.cos(yaw) * lead)
        arrow.rotation.y = yaw
      }
      for (let i = 0; i < FLAKES; i++) {
        const y = i * 3 + 1
        flakePos[y] -= 0.03 + (i % 5) * 0.004
        flakePos[i * 3] += Math.sin(time + i) * 0.01
        if (flakePos[y] < 0) flakePos[y] = 25
      }
      flakeGeo.attributes.position.needsUpdate = true
    },
    dispose() {
      for (const built of tiles.values()) built.dispose()
      tiles.clear()
      actors.dispose()
      people.dispose()
      dispose(tower)
      dispose(portal)
      dispose(arrow)
      for (const m of frozen) m.dispose()
      dispose(beyond)
      dispose(range)
      flakeGeo.dispose()
      snow.material.map.dispose()
      snow.material.dispose()
    }
  }
}

// --- The floors of Babel ----------------------------------------------------

const BABEL_TILES = {
  '`': { id: 'floor', name: 'suelo', solid: false },
  '%': { id: 'floor', name: 'suelo', solid: false },
  '"': { id: 'garden', name: 'jardin', solid: false },
  '=': { id: 'plank', name: 'tablon', solid: false },
  '#': { id: 'wall', name: 'muro', solid: true },
  '|': { id: 'wall', name: 'columna', solid: true },
  K: { id: 'masonry', name: 'horno', solid: true },
  M: { id: 'masonry', name: 'altar', solid: true },
  F: { id: 'lava', name: 'fuego', solid: true },
  '~': { id: 'water', name: 'betun', solid: true },
  '+': { id: 'ornament', name: 'bronce', solid: true },
  T: { id: 'tree', name: 'arbol', solid: true },
  '^': { id: 'door.up', name: 'subida', solid: false },
  v: { id: 'door.down', name: 'bajada', solid: false }
}

const BABEL_LOOK = {
  // `bed` is the shore of the cisterns: sand soaked in bitumen.
  ground: { '`': 0xb79a6c, '%': 0xa3865b, '"': 0x6f8a45, '=': 0x6b4a2e, bed: 0x4a3a28 },
  mood: { tint: [1.02, 0.98, 0.92], patch: [1.2, 1.1, 1] },
  // The cisterns hold bitumen, the mortar of the tower: black, thick and slow.
  liquid: {
    shallow: [0.035, 0.028, 0.022],
    abyss: [0.008, 0.007, 0.007],
    edge: [0.1, 0.07, 0.045],
    foam: 0,
    speed: 0.12,
    sky: 0x8a7a60
  },
  blooms: [0xf2d24b, 0xd9493b, 0xf4efe6],
  // Outside the walls, the plain of Shinar: low dunes in the haze, no forest and
  // no snow on the peaks.
  land: {
    seed: 21,
    hills: 3,
    peaks: 14,
    far: [70, 150],
    span: 90,
    snow: 99,
    meadow: [0xb79a6c, 0xc4a877, 0xd6bd8c],
    forest: 0xa3865b,
    rock: 0x9a7f58,
    top: 0xb89b6e,
    snowColor: 0xd6bd8c,
    trees: 0,
    oak: 0,
    rocks: 0.15
  },
  // Mud brick, square towers without a roof and lapis banners. The camera
  // rises over walls of this height (BABEL_TOPS below).
  style: {
    stone: 0xb08a5a,
    walk: 0x94744a,
    trim: 0xcaa878,
    dark: 0x3a2a18,
    curtain: 4.2,
    tower: 'square',
    roof: 'none',
    banner: 0x2a4a9e,
    accent: 0xe7b84a,
    voussoir: 0x8a6a44
  },
  // The gardens stay lush; on the sand, a few dry tufts.
  grass: {
    soils: { '"': 0.9, '`': 0.2 },
    tall: { '"': 0.8, '`': 0.35 },
    tip: 0xc9b46a,
    // Four, like every grass of terreno.js: its shader reads four.
    blooms: [0xf2d24b, 0xd9493b, 0xf4efe6, 0xe8a03e],
    bloom: [0.02, 0]
  }
}

function translateFloorCell(ch) {
  switch (ch) {
    case '.':
      return '`'
    case ',':
      return '%'
    case '[':
    case ']':
      return 'K'
    case '_':
      return 'M'
    case '*':
      return 'F'
    case 't':
      return 'T'
    default:
      return ch
  }
}

// What the camera must see over on a floor, with its height in metres: bricks
// and bronze. Columns are drawn as low walls, and rising over every tree would
// make the camera jump at each step. The south wall is a low parapet: not here.
const BABEL_TOPS = { '#': 4.2, '+': 1.8 }

// The boxes of those cells ({ x0, x1, z0, z1, top }): runs along a row, joined
// with the same run of the row above.
function floorBlocks(rows, toWorld) {
  const out = []
  let above = new Map()
  rows.slice(0, -1).forEach((row, y) => {
    const here = new Map()
    for (const run of row.matchAll(/#+|\++/g)) {
      const key = run.index + ':' + run[0]
      const z1 = toWorld(0, y).z + CZ / 2
      let box = above.get(key)
      if (box) box.z1 = z1
      else {
        const x0 = toWorld(run.index, y).x - CX / 2
        box = { x0, x1: x0 + run[0].length * CX, z0: z1 - CZ, z1, top: BABEL_TOPS[run[0][0]] }
        out.push(box)
      }
      here.set(key, box)
    }
    above = here
  })
  return out
}

// --- The page's minimap and map ---------------------------------------------

/**
 * What the page's minimap and map (tripo-atlas.mjs pictureOf) draw for a
 * Chapter Zero place, whose 3D data carries no rows.
 *
 * Hyperborea: the whole continent sampled every 32 cells, the size of its
 * fog blocks (continent.js
 * overview, built on the first look and kept), the cells around the hero from
 * the same chunks the 3D tiles use, and the door of Babel always on the map:
 * the tower is seen from anywhere. A floor of Babel: its plan, whole.
 *
 * @param {object} juego - the bundled game module (scripts/tripo-juego.js)
 * @param {string} id - 'hyperborea' or 'babel-N'
 * @returns {object|null} data.picture for the atlas
 */
export function atlasPicture(juego, id) {
  const cz = juego && juego.chapterZero
  if (!cz) return null
  if (id === 'hyperborea') {
    if (typeof cz.overview !== 'function') return null
    return {
      tiles: cz.TILES,
      whole: () => cz.overview(32),
      detail: (x0, y0, w, h) => cz.continent.region(x0, y0, w, h),
      always: ['babel-1']
    }
  }
  const floor = /^babel-(\d+)$/.exec(String(id || ''))
  if (!floor) return null
  let rows = null
  return {
    tiles: BABEL_TILES,
    whole() {
      if (!rows) {
        const plan = cz.floorPlan(Number(floor[1]))
        rows = plan.rows.map((row) => [...row].map(translateFloorCell).join(''))
      }
      return { step: 1, rows }
    }
  }
}

/**
 * One floor of the tower as a 3D map, built whole: the largest is 96 x 36.
 * @param {object} juego
 * @param {number} floor - 1..7
 * @param {object} [opts]
 */
export function buildBabel(juego, floor, opts = {}) {
  const plan = juego.chapterZero.floorPlan(floor)
  const extras = opts.extras || {}
  const text = extras.text || ((name) => name)
  const dwellers = plan.dweller ? [plan.dweller] : []
  const modelled = dwellers.filter((d) => NPC_MODELS[d.id] && available(extras, NPC_MODELS[d.id]))
  const built = buildWorld(
    {
      id: 'babel',
      kind: 'map',
      name: plan.name,
      width: plan.width,
      height: plan.height,
      // The south wall is a low parapet between two bronze posts: the camera looks
      // in over it.
      rows: parapet(plan.rows.map((row) => [...row].map(translateFloorCell).join(''))),
      tiles: BABEL_TILES,
      // Dwellers without their Tripo model yet are drawn as sprites.
      npcs: dwellers
        .filter((d) => !modelled.includes(d))
        .map((d) => ({
          id: d.id,
          name: d.name,
          role: d.role,
          line: d.line,
          kind: 'priest',
          x: d.x,
          y: d.y
        })),
      ...BABEL_LOOK
    },
    extras
  )
  const actors = actorLayer(built.group, built.toWorld, text, extras)
  const people = npcLayer(built.group, built.toWorld, text, extras, modelled)
  let clock = null
  const title = label(text(`babel ${floor}/7: ${plan.name}`), '#ffd36a')
  const mid = built.toWorld(plan.width / 2, plan.height / 2)
  title.position.set(mid.x, 9, built.toWorld(0, 0).z - 2)
  built.group.add(title)
  let handed = false
  return {
    ...built,
    chapterZero: true,
    // An open tower, like the crypt: with bricks or bronze in the way
    // the camera rises over them instead of looking at them.
    overhead: true,
    blocks: floorBlocks(plan.rows, built.toWorld),
    follow() {},
    actors: (list, time) => (handed ? null : actors.sync(list, time)),
    handOver(on) {
      handed = !!on
      if (handed) actors.clear()
    },
    update(time) {
      const dt = clock === null ? 0 : Math.min(0.1, Math.max(0, time - clock))
      clock = time
      people.update(dt)
      if (built.update) built.update(time)
    },
    dispose() {
      actors.dispose()
      people.dispose()
      built.dispose()
    }
  }
}

// --- The fights, in the meadow's 3D combat ----------------------------------
//
// A fight in Hyperborea or on a Babel floor is shown the way the meadow, the
// crypt and the barbarian camps show theirs: tripo-pradera.js's crowd draws the
// creatures, its effects play every turn (blows, numbers, hp bars, the charge
// rings, the second wind) and its pace sends one F per turn. Each mode is an
// "indoor place" of pradera.js (addPlace, or ctx.places): the map is still the
// page's (chapterZeroData builds it with buildHyperborea or buildBabel), so
// data() gives nothing, and while the place is shown the figures of actorLayer
// step aside (handOver). The rules stay the game's: Field.retreat, endFight,
// Runa.syncCombat and the mats of each foe are untouched.

// Stand-ins in the crowd's format (pradera.js FOE_MODELS): one merged geometry
// per kind, built from the same LOOKS as the figures above, plus the kind's
// Tripo model (glb) that the crowd draws rigged in their place when it exists.
const CROWD_STYLE = {
  beast: 'walk',
  humanoid: 'walk',
  golem: 'stomp',
  wraith: 'float',
  orb: 'float'
}
const CROWD_TAG = { beast: 'gray', humanoid: 'red', golem: 'gray', wraith: 'cyan', orb: 'magenta' }

function crowdModel(PARTS, kind, guardian) {
  const { Kit, THREE: T } = PARTS
  const look = LOOKS[kind]
  const body = new Kit()
  const arms = new Kit()
  const tone = look.color
  const glow = look.glow || 0
  const eye = (x, y, z, r = 0.05) => body.ball(r, x, y, z, 0xfff4c0, { detail: 0, glow: 1.6 })
  let height = 1.8
  let girth = 0.4
  let hover = 0
  let material = 'solid'
  let pivot = null
  if (look.shape === 'beast') {
    body.box(0.5, 0.45, 1.1, 0, 0.55, 0, tone)
    body.box(0.38, 0.36, 0.45, 0, 0.78, 0.68, tone)
    body.cone(0.08, 0.2, 4, -0.12, 1.02, 0.62, tone)
    body.cone(0.08, 0.2, 4, 0.12, 1.02, 0.62, tone)
    for (const [x, z] of [
      [-0.17, 0.4],
      [0.17, 0.4],
      [-0.17, -0.4],
      [0.17, -0.4]
    ]) {
      body.box(0.12, 0.4, 0.12, x, 0.2, z, tone)
    }
    body.box(0.1, 0.1, 0.5, 0, 0.7, -0.7, tone)
    eye(0.09, 0.84, 0.91, 0.04)
    eye(-0.09, 0.84, 0.91, 0.04)
    height = 1.1
    girth = 0.5
  } else if (look.shape === 'wraith') {
    body.add(new T.ConeGeometry(0.45, 1.5, 7, 1, true), tone, 0, 0.9, 0, { glow })
    body.ball(0.3, 0, 1.8, 0, tone, { detail: 0, glow })
    eye(0.1, 1.84, 0.24)
    eye(-0.1, 1.84, 0.24)
    height = 2.1
    hover = 0.3
    material = 'ghost'
  } else if (look.shape === 'orb') {
    body.ball(0.35, 0, 1.2, 0, tone, { detail: 1, glow })
    body.add(new T.TorusGeometry(0.55, 0.04, 6, 24), tone, 0, 1.2, 0, { rx: Math.PI / 2.5, glow })
    eye(0.12, 1.26, 0.3)
    eye(-0.12, 1.26, 0.3)
    height = 1.6
    girth = 0.55
    material = 'gloss'
  } else if (look.shape === 'golem') {
    body.box(0.9, 1.1, 0.6, 0, 1.15, 0, tone)
    body.box(0.5, 0.45, 0.5, 0, 1.95, 0, tone)
    body.box(0.32, 0.6, 0.32, -0.22, 0.3, 0, tone)
    body.box(0.32, 0.6, 0.32, 0.22, 0.3, 0, tone)
    if (look.rune) body.box(0.35, 0.35, 0.04, 0, 1.25, 0.31, look.rune, { glow: 1.4 })
    eye(0.12, 2.0, 0.26)
    eye(-0.12, 2.0, 0.26)
    arms.box(0.3, 0.9, 0.3, -0.65, 1.1, 0, tone)
    arms.box(0.3, 0.9, 0.3, 0.65, 1.1, 0, tone)
    pivot = [0, 1.5, 0]
    height = 2.2
    girth = 0.6
    if (look.metal) material = 'gloss'
  } else {
    body.cyl(0.28, 0.34, 0.85, 6, 0, 0.95, 0, tone, { glow })
    body.ball(0.24, 0, 1.55, 0, tone, { detail: 0, glow })
    body.box(0.14, 0.55, 0.14, -0.13, 0.28, 0, tone)
    body.box(0.14, 0.55, 0.14, 0.13, 0.28, 0, tone)
    eye(0.08, 1.58, 0.2, 0.04)
    eye(-0.08, 1.58, 0.2, 0.04)
    arms.box(0.12, 0.6, 0.12, -0.36, 0.95, 0, tone)
    arms.box(0.12, 0.6, 0.12, 0.36, 0.95, 0, tone)
    pivot = [0, 1.25, 0]
  }
  const parts = [{ geometry: body.geometry(), motion: 'body', material }]
  if (pivot) parts.push({ geometry: arms.geometry(), motion: 'arms', material, pivot })
  const spec = CREATURE_MODELS[kind]
  return {
    parts,
    height,
    girth,
    hover,
    scale: look.size,
    // The Tripo model: the crowd shows it (rigged and animated, one copy per
    // creature) once the GLB is on the site; until then, or without it (the
    // guardians still being made), these primitives stand in.
    glb: spec
      ? { file: spec[0], height: spec[1], facing: spec[2] === undefined ? FACING : spec[2] }
      : null,
    style: CROWD_STYLE[look.shape] || 'walk',
    // The name tag: gold for a guardian, as in the hud of the tower.
    color: guardian ? 'yellow' : CROWD_TAG[look.shape] || 'gray'
  }
}

function addCrowdModels(PARTS) {
  const models = PARTS.FOE_MODELS
  if (!models) return
  const guardians = new Set([
    'capataz_de_ladrillo',
    'guardiana_del_betun',
    'heraldo_de_las_lenguas',
    'jardinero_colgante',
    'astrologo_caldeo',
    'portero_de_bronce',
    'voz_de_todas_las_lenguas'
  ])
  for (const kind of Object.keys(LOOKS)) {
    if (!models[kind]) models[kind] = () => crowdModel(PARTS, kind, guardians.has(kind))
  }
}

const near = (spot, at, rx, ry) =>
  !!spot && Math.abs(spot.x - at.x) <= rx && Math.abs(spot.y - at.y) <= ry

/** The help line out of a fight, in Hyperborea. */
function hyperboreaHint(page, st, field, touch, L) {
  const at = st.location
  if (!at || !field) return ''
  const text = (page && page.text) || ((name) => name)
  const key = (letter) => (touch ? '' : letter + ' · ')
  for (const guide of field.guides || []) {
    if (near(guide, at, 2, 2)) return key('E') + L('talk to ', 'hablar con ') + text(guide.name)
  }
  if (near(field.towerDoor, at, 5, 3)) {
    return L(
      'Step on the door to enter the tower of Babel',
      'Pisa la puerta para entrar a la torre de Babel'
    )
  }
  if (near(field.portal, at, 5, 3)) {
    const game = page && page.session ? page.session() : null
    const juego = page && page.bundle ? page.bundle() : null
    const leads = juego && juego.chapterZero && juego.chapterZero.portalLeadsHome
    return leads && game && game.runa && leads(game.runa)
      ? L('The arrival portal: back to your kingdom', 'El portal del arribo: vuelve a tu reino')
      : L(
          'The arrival portal: back to the volcanic ruins',
          'El portal del arribo: vuelve a las ruinas volcanicas'
        )
  }
  // The page already says 'travel from ...' in the same spot when a stone is at hand.
  const said = st.near && st.near.kind === 'waystone'
  if (!said && typeof field.waystoneAt === 'function' && field.waystoneAt(at.x, at.y)) {
    return key('M') + L('travel between waystones', 'viajar entre piedras de paso')
  }
  return ''
}

/** The help line out of a fight, on a floor of Babel. */
function babelHint(page, st, field, touch, L) {
  const at = st.location
  if (!at || !field || !field.layout) return ''
  const text = (page && page.text) || ((name) => name)
  const key = (letter) => (touch ? '' : letter + ' · ')
  for (const guide of field.guides || []) {
    if (near(guide, at, 2, 2)) return key('E') + L('talk to ', 'hablar con ') + text(guide.name)
  }
  const { up, down } = field.layout
  if (near(up, at, 3, 2)) {
    return field.guardianDown
      ? L(
          `Step on ^ to climb to floor ${field.floor + 1}`,
          `Pisa la ^ para subir al piso ${field.floor + 1}`
        )
      : L(
          'The stairs up stay sealed until the guardian falls',
          'La subida sigue sellada hasta que caiga el guardian'
        )
  }
  if (near(down, at, 3, 2)) {
    return field.floor === 1
      ? L('Step on v to leave the tower', 'Pisa la v para salir de la torre')
      : L(
          `Step on v to go down to floor ${field.floor - 1}`,
          `Pisa la v para bajar al piso ${field.floor - 1}`
        )
  }
  return ''
}

function chapterZeroPlace(PARTS, mode) {
  addCrowdModels(PARTS)
  // The page's ctx (text, session, bundle), from the last landmarks() call.
  let page = null
  return {
    mode,
    // The map is the page's own (chapterZeroData, data.build): nothing here.
    data: () => null,
    landmarks(world, ctx) {
      page = ctx
      const built = world.built
      if (built && built.handOver) built.handOver(true)
      return {
        group: null,
        dispose() {
          if (built && built.handOver) built.handOver(false)
        }
      }
    },
    hint: (st, field, touch, L) =>
      (mode === 'babel' ? babelHint : hyperboreaHint)(page, st, field, touch, L)
  }
}

/**
 * The two Chapter Zero places for createMeadow({ places }) in pradera.js:
 * Hyperborea and the floors of Babel fight in 3D like the meadow.
 * @returns {Function[]} factories that take pradera.js PARTS
 */
export function chapterZeroPlaces() {
  return ['hyperborea', 'babel'].map((mode) => (PARTS) => chapterZeroPlace(PARTS, mode))
}
