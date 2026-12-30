// El sonido y la vibracion de la pagina 2.5D (tripo-heroe.html): lo que se oye
// y se siente al pegar, al recibir, al errar, al voltear a un enemigo y cuando el
// Coloso marca donde va a caer su golpe.
//
//  - Sonidos sintetizados con WebAudio: osciladores y ruido filtrado, sin
//    archivos que bajar. Cada uno es una receta (RECIPES) de capas cortas.
//  - El audio se destraba con el primer toque o tecla: los navegadores (Safari
//    sobre todo) no dejan sonar una pagina antes de un gesto de quien juega.
//  - La vibracion solo en Android: iOS no tiene navigator.vibrate y en la PC no
//    vibra nada.
//  - Los dos se apagan en Opciones (settings.sound, settings.vibrate).
//  - Si estan los mp3 de ElevenLabs (assets/sfx/, scripts/generar-sfx.mjs),
//    suenan ellos en vez de la receta: se bajan despues del primer gesto, cada
//    vez con el tono un poco corrido. Si un mp3 no carga, sigue la receta.
//  - Cada arma suena distinto al tirar y al pegar, y la piedra y el hueso suenan a
//    lo suyo: `for` en SFX. Esos mp3 se bajan con el arma en la mano (equip) o la
//    primera vez que hacen falta; mientras tanto suena el de siempre.
//  - Un fondo que se repite (el viento) en los mapas al aire libre.
//
// Sin three.js ni el juego: .mjs para que las pruebas lo carguen en Bare.

// Lo que suena. strength (0 a 1) es la parte de la vida que se llevo el golpe:
// un golpe grande suena mas grave y mas fuerte.
export const KINDS = [
  'hit',
  'hurt',
  'whiff',
  'kill',
  'telegraph',
  'block',
  'growl',
  'step_stone',
  'step_earth',
  'levelup',
  'coin'
]

// Los efectos de ElevenLabs (POST /v1/sound-generation): id del mp3, el sonido
// que reemplaza (kind) o 'ambience' si es un fondo que se repite, el pedido y
// los segundos. En orden de prioridad: si se corta la generacion, los primeros
// ya estan. scripts/generar-sfx.mjs los pide; docs/voces.md anota lo gastado.
// `for` es para que arma (las de lib/content.js, 'unarmed' sin ninguna) o contra que
// material (MATERIALS) va ese mp3. ANY, o no tener `for`, es para lo que no tiene
// uno propio.
export const ANY = '*'
export const SFX = [
  {
    id: 'swing',
    kind: 'whiff',
    for: [ANY, 'sword'],
    prompt: 'Fast sword swoosh cutting through the air, short clean whoosh, fantasy game',
    seconds: 0.6
  },
  {
    id: 'hit_blade',
    kind: 'hit',
    for: [ANY, 'sword', 'dagger'],
    prompt:
      'Sword striking a monster, short punchy thud with a light slash, stylized fantasy game impact, not gory',
    seconds: 0.6
  },
  {
    id: 'hit_blunt',
    kind: 'hit',
    for: [ANY, 'warhammer'],
    prompt: 'Heavy weapon smacking a creature, short dull punch impact, stylized fantasy game',
    seconds: 0.6
  },
  {
    id: 'block',
    kind: 'block',
    prompt: 'Sword hitting a wooden shield with an iron rim, short solid clank',
    seconds: 0.6
  },
  {
    id: 'growl',
    kind: 'growl',
    prompt: 'Short angry growl of a fantasy monster before it attacks, stylized creature snarl',
    seconds: 1
  },
  {
    id: 'hurt',
    kind: 'hurt',
    prompt: 'Young male warrior short pained grunt when struck, no words',
    seconds: 0.6
  },
  {
    id: 'kill',
    kind: 'kill',
    prompt: 'Monster defeated, short dying groan fading into a soft magical poof',
    seconds: 1.2
  },
  {
    id: 'step_stone_1',
    kind: 'step_stone',
    prompt: 'One single footstep of a leather boot on stone pavement, dry and close',
    seconds: 0.5
  },
  {
    id: 'step_stone_2',
    kind: 'step_stone',
    prompt: 'One single soft footstep of a leather boot on cobblestone, slight scuff',
    seconds: 0.5
  },
  {
    id: 'step_earth_1',
    kind: 'step_earth',
    prompt: 'One single footstep of a leather boot on a dry dirt path, soft crunch',
    seconds: 0.5
  },
  {
    id: 'step_earth_2',
    kind: 'step_earth',
    prompt: 'One single footstep of a boot on grassy earth, muffled soft thud',
    seconds: 0.5
  },
  {
    id: 'wind',
    kind: 'ambience',
    prompt:
      'Gentle wind blowing over an open plain, soft steady breeze with occasional light gusts, calm ambience',
    seconds: 10,
    loop: true
  },
  {
    id: 'levelup',
    kind: 'levelup',
    prompt: 'Fantasy level up chime, bright magical shimmer rising, short and rewarding',
    seconds: 1.5
  },
  {
    id: 'coin',
    kind: 'coin',
    prompt: 'A few gold coins picked up, short bright jingle',
    seconds: 0.5
  },
  // Lo que tira cada arma.
  {
    id: 'swing_sword_2',
    kind: 'whiff',
    for: ['sword'],
    prompt: 'Steel sword slash through the air, sharp airy swish with a faint metallic ring, short',
    seconds: 0.6
  },
  {
    id: 'swing_dagger',
    kind: 'whiff',
    for: ['dagger'],
    prompt:
      'Loud fast knife swipe through the air, sharp short swish, close microphone, game sound effect',
    seconds: 0.5
  },
  {
    id: 'swing_spear',
    kind: 'whiff',
    for: ['spear'],
    prompt:
      'Loud fast spear thrust, deep tight whoosh of a long wooden pole, close microphone, game sound effect',
    seconds: 0.5
  },
  {
    id: 'swing_hammer',
    kind: 'whiff',
    for: ['warhammer'],
    prompt: 'Huge war hammer swinging down, slow heavy low whoosh of displaced air, no impact',
    seconds: 0.8
  },
  {
    id: 'swing_fist',
    kind: 'whiff',
    for: ['unarmed'],
    prompt: 'Fast punch through the air, short soft swish of a sleeve, no impact',
    seconds: 0.5
  },
  {
    id: 'shoot_longbow',
    kind: 'whiff',
    for: ['longbow'],
    prompt:
      'Bow shot, loud twang of the string and a fast arrow whoosh right away, game sound effect',
    seconds: 0.6
  },
  {
    id: 'shoot_crossbow',
    kind: 'whiff',
    for: ['crossbow'],
    prompt:
      'Crossbow shot, loud wooden snap of the string and a fast bolt whoosh right away, game sound effect',
    seconds: 0.6
  },
  {
    id: 'cast_staff',
    kind: 'whiff',
    for: ['staff'],
    prompt:
      'Magic staff casting a small arcane bolt, short bright whoosh with a sparkle, fantasy game',
    seconds: 0.8
  },
  // Lo que hace al llegar.
  {
    id: 'hit_blade_2',
    kind: 'hit',
    for: ['sword', 'dagger'],
    prompt:
      'Sword cutting into a leather hide, short crisp slash with a dull thump, stylized, not gory',
    seconds: 0.6
  },
  {
    id: 'hit_spear',
    kind: 'hit',
    for: ['spear'],
    prompt:
      'Spear tip stabbing a creature, short sharp puncture with a dull thump, stylized, not gory',
    seconds: 0.6
  },
  {
    id: 'hit_hammer',
    kind: 'hit',
    for: ['warhammer'],
    prompt:
      'War hammer crushing impact on a creature, deep heavy thud with a short crunch, big weight',
    seconds: 0.8
  },
  {
    id: 'hit_fist',
    kind: 'hit',
    for: ['unarmed'],
    prompt: 'Bare fist punch landing on a body, short tight smack, stylized fighting game',
    seconds: 0.5
  },
  {
    id: 'hit_arrow',
    kind: 'hit',
    for: ['longbow', 'crossbow'],
    prompt:
      'Arrow hitting a body, loud punchy thunk with a short wooden vibration, game sound effect',
    seconds: 0.6
  },
  {
    id: 'hit_magic',
    kind: 'hit',
    for: ['staff'],
    prompt:
      'Magic bolt exploding on impact, loud punchy arcane burst with sparks, game sound effect',
    seconds: 0.7
  },
  {
    id: 'hit_stone_1',
    kind: 'hit',
    for: ['stone'],
    prompt:
      'Sword hitting a rock golem, loud hard stone clank with rubble falling, game sound effect',
    seconds: 0.7
  },
  {
    id: 'hit_stone_2',
    kind: 'hit',
    for: ['stone'],
    prompt: 'Heavy hit breaking rock, loud punchy stone crack with debris, game sound effect',
    seconds: 0.7
  },
  {
    id: 'hit_bone_1',
    kind: 'hit',
    for: ['bone'],
    prompt: 'Weapon smashing a skeleton, loud dry bone crunch and rattle, game sound effect',
    seconds: 0.6
  },
  {
    id: 'hit_bone_2',
    kind: 'hit',
    for: ['bone'],
    prompt: 'Hard hit on bones, loud hollow wooden crack with bones clattering, game sound effect',
    seconds: 0.6
  },
  {
    id: 'block_2',
    kind: 'block',
    prompt: 'Weapon parried by a metal shield, short bright ringing clang',
    seconds: 0.6
  },
  {
    id: 'hurt_2',
    kind: 'hurt',
    prompt: 'Young man grunting in pain when hit, one loud short "ugh", game character voice',
    seconds: 0.6
  },
  {
    id: 'hurt_3',
    kind: 'hurt',
    prompt: 'Young man taking a punch, one loud short "oof", game character voice',
    seconds: 0.6
  }
]

// De que esta hecho el que recibe el golpe, por su id: lo demas suena segun el arma.
export const MATERIALS = {
  golem: 'stone',
  colossus: 'stone',
  centinela_runico: 'stone',
  skeleton: 'bone',
  skeleton_knight: 'bone',
  skeleton_archer: 'bone',
  skeleton_elite: 'bone',
  skeleton_king: 'bone'
}

/**
 * Para que se busca un mp3, de lo mas propio a lo comun: el material de `on` (el id
 * del que recibe), el arma y ANY.
 */
export function tagsOf({ weapon, on } = {}) {
  const made = Object.hasOwn(MATERIALS, on || '') ? MATERIALS[on] : null
  return [made, weapon === undefined ? null : weapon || 'unarmed', ANY].filter(Boolean)
}

// Lo que cuesta un segundo de efecto con la duracion fija, en creditos, segun la
// documentacion de ElevenLabs: el tope para estimar. Con eleven_text_to_sound_v3
// la cuenta cobro menos (105 creditos por los primeros 19,2 s, en 2026-12).
export const SFX_CREDITS_PER_SECOND = 40

// El volumen de cada mp3 frente a las recetas (los de ElevenLabs llegan mas
// fuertes), y cuanto se corre el tono al azar en cada vez (0,06 = 6 %).
export const SAMPLE_GAIN = {
  whiff: 0.55,
  hit: 0.8,
  block: 0.75,
  growl: 0.6,
  hurt: 0.7,
  kill: 0.7,
  step_stone: 0.32,
  step_earth: 0.32,
  levelup: 0.6,
  coin: 0.55
}
export const PITCH_JITTER = 0.06
// El fondo: el mp3 del viento llega muy bajo (unos -48 dB de media), asi que se
// sube; igual queda bien por debajo de los golpes y de la musica.
export const AMBIENCE_GAIN = 4

/** Los mp3 de cada sonido segun el manifiesto ({ id: { file, kind, for } }). */
export function samplesByKind(manifest) {
  const out = {}
  const list = (manifest && manifest.sfx) || {}
  for (const [id, entry] of Object.entries(list)) {
    if (!entry || typeof entry.file !== 'string' || !entry.kind) continue
    if (entry.kind !== 'ambience' && !KINDS.includes(entry.kind)) continue
    const tags = Array.isArray(entry.for) && entry.for.length ? entry.for : [ANY]
    // La version (v) va en la direccion: un mp3 rehecho no sale del cache del navegador.
    const file = entry.file + (entry.v ? '?v=' + entry.v : '')
    ;(out[entry.kind] ||= []).push({ id, file, tags })
  }
  return out
}

/**
 * La velocidad de un mp3: el tono corrido al azar (rand de 0 a 1) y, en los
 * golpes, mas grave cuanto mas fuerte.
 */
export function sampleRate(kind, strength = 0, rand = Math.random()) {
  const jitter = 1 + (rand * 2 - 1) * PITCH_JITTER
  const k = Math.min(1, clamp01(strength) * 4)
  const heavy = kind === 'hit' || kind === 'hurt' ? 1.04 - 0.1 * k : 1
  return jitter * heavy
}

/** El paso segun el piso del mapa: tierra en la pradera y los campamentos. */
export function stepKind(mapId) {
  const id = String(mapId || '').toLowerCase()
  const open = ['field', 'meadow', 'pradera', 'sur', 'norte-monte', 'norte-valle']
  if (open.includes(id) || id.startsWith('camp')) {
    return 'step_earth'
  }
  return 'step_stone'
}

/** El fondo de un mapa: viento al aire libre; nada en el titulo ni bajo techo. */
export function ambienceFor(mapId) {
  const id = String(mapId || '').toLowerCase()
  if (!id || id === 'title' || id === 'menu' || id.startsWith('crypt') || id === 'castle') {
    return null
  }
  return 'wind'
}

/**
 * Los pasos siguen lo que se camina: uno cada tanto de distancia, y la
 * zancada crece con la velocidad (al correr pisa mas seguido, pero no el doble).
 * advance(moved, speed) devuelve true cuando toca un paso.
 */
export function strideLength(speed) {
  return 0.5 + 0.22 * Math.max(0, Number(speed) || 0)
}
// El primer paso al arrancar suena enseguida; reset() al quedarse quieto.
export function createStepper() {
  const FIRST = 1e9
  let walked = FIRST
  return {
    advance(moved, speed) {
      if (!(moved > 0)) return false
      walked += moved
      const stride = strideLength(speed)
      if (walked < stride) return false
      walked = walked >= FIRST ? 0 : walked - stride
      if (walked > stride) walked = 0
      return true
    },
    reset() {
      walked = FIRST
    }
  }
}

// Cada capa: 'tone' (un oscilador que va de f0 a f1) o 'noise' (ruido blanco por
// un filtro que barre de f0 a f1). dur y delay en segundos, gain de 0 a 1.
export const RECIPES = {
  // El golpe que entra: un chasquido de ruido y un golpe grave.
  hit: [
    { type: 'noise', filter: 'bandpass', f0: 2400, f1: 900, q: 1.2, dur: 0.07, gain: 0.5 },
    { type: 'tone', wave: 'sine', f0: 170, f1: 55, dur: 0.14, gain: 0.8 }
  ],
  // El golpe que recibe el heroe: mas oscuro, con un zumbido aspero.
  hurt: [
    { type: 'tone', wave: 'sawtooth', f0: 210, f1: 90, dur: 0.2, gain: 0.32, lowpass: 900 },
    { type: 'noise', filter: 'lowpass', f0: 1400, f1: 300, q: 0.7, dur: 0.16, gain: 0.45 },
    { type: 'tone', wave: 'sine', f0: 110, f1: 45, dur: 0.22, gain: 0.6 }
  ],
  // El tajo al aire: ruido que sube, sin golpe.
  whiff: [{ type: 'noise', filter: 'bandpass', f0: 500, f1: 2600, q: 2.2, dur: 0.15, gain: 0.32 }],
  // El enemigo que cae: dos notas que suben, como una campana.
  kill: [
    { type: 'tone', wave: 'triangle', f0: 523, f1: 523, dur: 0.16, gain: 0.35 },
    { type: 'tone', wave: 'triangle', f0: 784, f1: 784, dur: 0.32, gain: 0.35, delay: 0.1 },
    { type: 'tone', wave: 'sine', f0: 1568, f1: 1568, dur: 0.26, gain: 0.12, delay: 0.1 }
  ],
  // El aviso del Coloso: un rumor grave que crece.
  telegraph: [
    { type: 'tone', wave: 'sawtooth', f0: 62, f1: 98, dur: 0.6, gain: 0.3, lowpass: 420 },
    { type: 'tone', wave: 'sine', f0: 124, f1: 196, dur: 0.6, gain: 0.18, attack: 0.25 }
  ],
  // La guardia que para el golpe: un clanc metalico corto.
  block: [
    { type: 'tone', wave: 'square', f0: 1320, f1: 1180, dur: 0.12, gain: 0.14, lowpass: 3200 },
    { type: 'noise', filter: 'highpass', f0: 3000, f1: 2000, q: 0.8, dur: 0.06, gain: 0.35 }
  ],
  // El monstruo que va a pegar: un grunido grave y aspero.
  growl: [{ type: 'tone', wave: 'sawtooth', f0: 95, f1: 70, dur: 0.35, gain: 0.22, lowpass: 600 }],
  // Los pasos: un golpecito sordo, en piedra un poco mas seco.
  step_stone: [
    { type: 'noise', filter: 'bandpass', f0: 1300, f1: 700, q: 1.4, dur: 0.06, gain: 0.12 }
  ],
  step_earth: [
    { type: 'noise', filter: 'lowpass', f0: 700, f1: 300, q: 0.7, dur: 0.07, gain: 0.14 }
  ],
  // Subir de nivel: tres notas que suben.
  levelup: [
    { type: 'tone', wave: 'triangle', f0: 523, f1: 523, dur: 0.14, gain: 0.3 },
    { type: 'tone', wave: 'triangle', f0: 659, f1: 659, dur: 0.14, gain: 0.3, delay: 0.1 },
    { type: 'tone', wave: 'triangle', f0: 1047, f1: 1047, dur: 0.4, gain: 0.3, delay: 0.2 }
  ],
  // Oro: dos tintineos.
  coin: [
    { type: 'tone', wave: 'sine', f0: 1976, f1: 1976, dur: 0.08, gain: 0.16 },
    { type: 'tone', wave: 'sine', f0: 2637, f1: 2637, dur: 0.16, gain: 0.16, delay: 0.06 }
  ]
}

// Lo que vibra cada uno, en milisegundos (vibrar, pausa, vibrar...). El tajo al
// aire no vibra.
export const PATTERNS = {
  hit: [14],
  hurt: [45],
  whiff: null,
  kill: [30, 50, 70],
  telegraph: [20, 80, 20],
  block: [20],
  growl: null,
  step_stone: null,
  step_earth: null,
  levelup: [30, 40, 30],
  coin: null
}

// Lo minimo entre dos sonidos iguales, en segundos: una rafaga de golpes en el
// mismo cuadro suena una vez.
export const MIN_GAP = 0.05
// Algunos piden mas aire: el grunido de cada monstruo que ataca no se encima.
export const MIN_GAPS = { growl: 0.9, levelup: 0.5, coin: 0.12 }

// Un mp3 que no bajo (se corto la red) se pide de nuevo, con el sonido que lo
// necesita: los segundos de espera y las veces en total.
const RETRY = 5
const TRIES = 4

// El volumen de todos los sonidos juntos.
const MASTER = 0.55

const clamp01 = (value) => Math.max(0, Math.min(1, Number(value) || 0))

/**
 * Las capas de un sonido para un golpe de esa fuerza: mas fuerte, un poco mas
 * fuerte y mas grave. Sin receta, una lista vacia.
 */
export function layers(kind, strength = 0) {
  const recipe = RECIPES[kind]
  if (!recipe) return []
  const s = clamp01(strength)
  // Un golpe que se lleva un cuarto de la vida o mas ya suena entero.
  const k = Math.min(1, s * 4)
  const loud = kind === 'hit' || kind === 'hurt' ? 0.7 + 0.3 * k : 1
  const pitch = kind === 'hit' || kind === 'hurt' ? 1.1 - 0.25 * k : 1
  return recipe.map((layer) => ({
    ...layer,
    delay: layer.delay || 0,
    attack: layer.attack || 0.005,
    gain: layer.gain * loud,
    f0: layer.f0 * pitch,
    f1: layer.f1 * pitch
  }))
}

// Lo que dura un sonido entero, en segundos.
export function length(kind) {
  return layers(kind).reduce((most, layer) => Math.max(most, layer.delay + layer.dur), 0)
}

/** Si este navegador vibra: navigator.vibrate y Android (iOS no la tiene). */
export function canVibrate(nav) {
  return !!(nav && typeof nav.vibrate === 'function' && /Android/i.test(nav.userAgent || ''))
}

/**
 * El sonido de la pagina. Recibe:
 *  - win: la ventana (AudioContext, navigator, document);
 *  - sound(): si el sonido esta prendido (Opciones);
 *  - vibrate(): si la vibracion esta prendida (Opciones);
 *  - base: donde estan los mp3 de ElevenLabs (assets/sfx/, relativo a la
 *    pagina), o null para usar solo las recetas;
 *  - random(): el azar del tono (las pruebas lo fijan).
 * Devuelve cue(kind, strength, about) (suena y vibra), play, buzz, unlock(),
 * equip(weapon) (baja los de esa arma), ambience(id) (el fondo que se repite, o
 * null) y state(). `about` es { weapon, on, gain }: con que se pega, a quien (su id)
 * y cuanto se oye de 0 a 1 (la pelea de otro, de lejos).
 */
export function createSound({
  win = globalThis.window,
  sound = () => true,
  vibrate = () => true,
  base = 'assets/sfx/',
  random = Math.random
}) {
  const Context = win.AudioContext || win.webkitAudioContext || null
  const nav = win.navigator
  const doc = win.document
  const vibrates = canVibrate(nav)
  let ctx = null
  let master = null
  let noise = null
  const last = new Map()
  const counts = {}
  let unlocked = false
  // Los mp3: el manifiesto se pide despues del primer gesto; cada sonido guarda
  // sus buffers ya decodificados. Lo que no carga queda con su receta.
  let samplesStatus = base ? 'idle' : 'off'
  let byKind = {}
  // id del mp3 -> { buffer, tries, again }: buffer es null mientras baja o si fallo, y
  // `again` desde cuando se puede volver a pedir.
  const takes = new Map()
  const lastPick = {}
  let equipped
  let samplesPlayed = 0
  // El fondo: el que se quiere, el que suena y su volumen.
  let ambienceWanted = null
  let ambienceNow = null

  // El primer gesto crea el contexto (o lo reanuda) y toca un silencio: asi
  // Safari deja sonar lo que venga despues, fuera de un gesto.
  function unlock() {
    if (!Context) return false
    try {
      if (!ctx) {
        ctx = new Context()
        master = ctx.createGain()
        master.gain.value = MASTER
        // Sin recortes cuando suenan varios a la vez.
        const squeeze = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null
        if (squeeze) {
          master.connect(squeeze)
          squeeze.connect(ctx.destination)
        } else master.connect(ctx.destination)
      }
      if (ctx.state !== 'running' && ctx.resume) {
        const resumed = ctx.resume()
        if (resumed && resumed.catch) resumed.catch(() => {})
      }
      const quiet = ctx.createBufferSource()
      quiet.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100)
      quiet.connect(ctx.destination)
      quiet.start(0)
      unlocked = true
      loadSamples()
    } catch {
      // Sin audio la pagina sigue igual, en silencio.
      return false
    }
    return true
  }

  // Los gestos que destraban: se quedan hasta que el contexto suena (iOS a veces
  // lo deja suspendido despues del primero).
  const GESTURES = ['pointerdown', 'touchend', 'keydown', 'click']
  function onGesture() {
    unlock()
    if (ctx && ctx.state === 'running') {
      for (const name of GESTURES) win.removeEventListener(name, onGesture, true)
    }
  }
  function listen() {
    for (const name of GESTURES) win.addEventListener(name, onGesture, true)
  }
  if (Context) listen()

  // En segundo plano se suspende (no gasta bateria); al volver, se reanuda o
  // espera otro gesto.
  if (doc && doc.addEventListener) {
    doc.addEventListener('visibilitychange', () => {
      if (!ctx) return
      try {
        if (doc.visibilityState === 'hidden') ctx.suspend && ctx.suspend()
        else if (ctx.resume) {
          const resumed = ctx.resume()
          if (resumed && resumed.catch) resumed.catch(() => {})
          listen()
        }
      } catch {
        // Igual vuelve con el proximo gesto.
      }
    })
  }

  // Un mp3 bajado y decodificado, o null si falla (queda la receta).
  function fetchBuffer(file) {
    const url = new URL(file, new URL(base, doc.baseURI)).href
    return win
      .fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((bytes) => {
        if (!bytes || !ctx) return null
        // decodeAudioData con promesa (o con callbacks, en Safari viejo).
        return new Promise((resolve) => {
          try {
            const done = ctx.decodeAudioData(bytes, resolve, () => resolve(null))
            if (done && done.then) done.then(resolve, () => resolve(null))
          } catch {
            resolve(null)
          }
        })
      })
      .catch(() => null)
  }

  // El manifiesto y, enseguida, los mp3 cortos (pocos KB cada uno). El fondo se
  // baja recien cuando un mapa lo pide.
  function loadSamples() {
    if (samplesStatus !== 'idle' || !win.fetch || !doc) return
    samplesStatus = 'loading'
    let root
    try {
      root = new URL(base, doc.baseURI)
    } catch {
      samplesStatus = 'missing'
      return
    }
    // Siempre el de ahora: dice que mp3 hay y su version.
    win
      .fetch(new URL('manifest.json', root).href, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        byKind = samplesByKind(data)
        samplesStatus = Object.keys(byKind).length ? 'ready' : 'missing'
        for (const tag of [ANY, equipped]) if (tag) loadTag(tag)
        refreshAmbience()
      })
      .catch(() => {
        samplesStatus = 'missing'
      })
  }

  function load({ id, file }) {
    const take = takes.get(id) || { buffer: null, tries: 0, again: 0 }
    if (take.buffer || take.tries >= TRIES || ctx.currentTime < take.again) return
    takes.set(id, take)
    take.tries++
    take.again = Infinity
    fetchBuffer(file).then((buffer) => {
      take.buffer = buffer
      take.again = ctx.currentTime + RETRY
    })
  }

  // Todo lo de un arma, un material o lo comun.
  function loadTag(tag) {
    for (const [kind, list] of Object.entries(byKind)) {
      if (kind === 'ambience') continue
      for (const entry of list) if (entry.tags.includes(tag)) load(entry)
    }
  }

  /** El arma que lleva el heroe: sus mp3 se bajan antes del primer golpe. */
  function equip(weapon) {
    const tag = weapon || 'unarmed'
    if (tag === equipped) return
    equipped = tag
    if (samplesStatus === 'ready') loadTag(tag)
  }

  // Uno de los mp3 del sonido, sin repetir el anterior si hay mas de uno: de los
  // mas propios que ya esten. Los que faltan se piden para la proxima.
  function pickBuffer(kind, about) {
    for (const tag of tagsOf(about)) {
      const own = (byKind[kind] || []).filter((entry) => entry.tags.includes(tag))
      own.forEach(load)
      const list = own.filter((entry) => takes.get(entry.id).buffer)
      if (!list.length) continue
      let at = Math.floor(random() * list.length) % list.length
      if (list.length > 1 && list[at].id === lastPick[kind]) at = (at + 1) % list.length
      lastPick[kind] = list[at].id
      return takes.get(list[at].id).buffer
    }
    return null
  }

  function playSample(kind, strength, now, about) {
    const buffer = pickBuffer(kind, about)
    if (!buffer) return false
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = sampleRate(kind, strength, random())
    const gain = ctx.createGain()
    const k = Math.min(1, clamp01(strength) * 4)
    const loud = kind === 'hit' || kind === 'hurt' ? 0.75 + 0.25 * k : 1
    gain.gain.value = (SAMPLE_GAIN[kind] ?? 0.6) * loud * (about.gain ?? 1)
    source.connect(gain)
    gain.connect(master)
    source.start(now)
    samplesPlayed++
    return true
  }

  // El fondo que se repite: sube despacio al llegar, baja al irse o al apagar
  // el sonido. Un mp3 que no carga deja el mapa sin fondo.
  function refreshAmbience() {
    if (!ctx || !master) return
    const want = sound() ? ambienceWanted : null
    const file = want && (byKind.ambience || []).find((entry) => entry.id === want)
    if (ambienceNow && (!file || ambienceNow.id !== want)) {
      const old = ambienceNow
      ambienceNow = null
      try {
        const now = ctx.currentTime
        old.gain.gain.cancelScheduledValues && old.gain.gain.cancelScheduledValues(now)
        old.gain.gain.setValueAtTime(old.gain.gain.value, now)
        old.gain.gain.linearRampToValueAtTime(0.0001, now + 1)
        if (old.source) old.source.stop(now + 1.05)
      } catch {
        // Se corta de una.
      }
    }
    if (!file || ambienceNow || ctx.state !== 'running') return
    const gain = ctx.createGain()
    gain.gain.value = 0.0001
    gain.connect(master)
    const track = { id: want, gain, source: null }
    ambienceNow = track
    fetchBuffer(file.file).then((buffer) => {
      if (!buffer || ambienceNow !== track) return
      try {
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        // Sin el relleno del mp3 en las puntas: la costura no hace clic.
        const trim = Math.min(0.05, (buffer.duration || 0) / 20)
        if (buffer.duration) {
          source.loopStart = trim
          source.loopEnd = buffer.duration - trim
        }
        source.connect(gain)
        source.start(ctx.currentTime, trim)
        const now = ctx.currentTime
        gain.gain.setValueAtTime(0.0001, now)
        gain.gain.linearRampToValueAtTime(AMBIENCE_GAIN, now + 2)
        track.source = source
      } catch {
        ambienceNow = null
      }
    })
  }

  /** El fondo del mapa (ambienceFor), o null para ninguno. */
  function ambience(id) {
    ambienceWanted = id || null
    refreshAmbience()
    return ambienceNow ? ambienceNow.id : null
  }

  function noiseBuffer() {
    if (noise) return noise
    const rate = ctx.sampleRate || 44100
    noise = ctx.createBuffer(1, Math.floor(rate * 0.5), rate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    return noise
  }

  // Una capa: la fuente, su filtro si tiene, y un volumen que sube y se apaga.
  function voice(layer, now, level) {
    const start = now + layer.delay
    const end = start + layer.dur
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.linearRampToValueAtTime(layer.gain * level, start + layer.attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    gain.connect(master)
    let source
    let head = gain
    if (layer.type === 'noise') {
      source = ctx.createBufferSource()
      source.buffer = noiseBuffer()
      const filter = ctx.createBiquadFilter()
      filter.type = layer.filter || 'bandpass'
      filter.Q.value = layer.q || 1
      filter.frequency.setValueAtTime(layer.f0, start)
      filter.frequency.exponentialRampToValueAtTime(Math.max(1, layer.f1), end)
      filter.connect(gain)
      head = filter
    } else {
      source = ctx.createOscillator()
      source.type = layer.wave || 'sine'
      source.frequency.setValueAtTime(layer.f0, start)
      source.frequency.exponentialRampToValueAtTime(Math.max(1, layer.f1), end)
      if (layer.lowpass) {
        const filter = ctx.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = layer.lowpass
        filter.connect(gain)
        head = filter
      }
    }
    source.connect(head)
    source.start(start)
    source.stop(end + 0.02)
  }

  function play(kind, strength = 0, about = {}) {
    if (!sound() || !ctx || ctx.state !== 'running') return false
    const { gain = 1 } = about
    if (!(gain > 0)) return false
    const now = ctx.currentTime
    // La pelea de otro no le tapa el sonido a la del heroe.
    const slot = gain < 1 ? kind + ':far' : kind
    if (now - (last.get(slot) ?? -Infinity) < (MIN_GAPS[kind] ?? MIN_GAP)) return false
    const list = layers(kind, strength)
    if (!list.length) return false
    last.set(slot, now)
    try {
      // El mp3 de ElevenLabs si ya esta; si no (o si falla), la receta.
      let sampled = false
      try {
        sampled = playSample(kind, strength, now, about)
      } catch {
        sampled = false
      }
      if (!sampled) for (const layer of list) voice(layer, now, gain)
    } catch {
      return false
    }
    counts[kind] = (counts[kind] || 0) + 1
    return true
  }

  function buzz(kind) {
    const pattern = PATTERNS[kind]
    if (!pattern || !vibrates || !vibrate()) return false
    try {
      return nav.vibrate(pattern) !== false
    } catch {
      return false
    }
  }

  function cue(kind, strength = 0, about = {}) {
    const heard = play(kind, strength, about)
    // Lo de otro se oye, pero no se siente en la mano.
    if ((about.gain ?? 1) >= 1) buzz(kind)
    return heard
  }

  // Baja los golpes mientras habla un monstruo (tripo-voces-player.js): level
  // de 0 a 1 sobre el volumen de siempre, en un cuarto de segundo.
  function duck(level = 1) {
    if (!ctx || !master) return false
    const want = MASTER * Math.max(0, Math.min(1, Number(level)))
    try {
      const now = ctx.currentTime
      if (master.gain.cancelScheduledValues) master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(want, now + 0.25)
    } catch {
      master.gain.value = want
    }
    return true
  }

  // El contexto de audio ya destrabado (o null): las voces suenan por el mismo.
  const context = () => ctx

  function state() {
    return {
      supported: !!Context,
      unlocked,
      context: ctx ? ctx.state : 'none',
      vibrates,
      counts: { ...counts },
      samples: {
        status: samplesStatus,
        loaded: [...takes.values()].filter((take) => take.buffer).length,
        played: samplesPlayed
      },
      ambience: ambienceNow ? ambienceNow.id : null
    }
  }

  return { cue, play, buzz, unlock, equip, state, vibrates, duck, context, ambience }
}
