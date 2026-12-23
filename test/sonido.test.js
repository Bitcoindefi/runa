const { test } = require('brittle')
const crypto = require('bare-crypto')
const fs = require('bare-fs')
const path = require('bare-path')
const sonido = require('../scripts/tripo-sonido.mjs')
const { STYLES } = require('../scripts/tripo-golpes.mjs')
const { items: ITEMS, foes: FOES } = require('../lib/content.js')
const { FOES: CHAPTER_FOES } = require('../lib/chapter-zero/foes.js')
const MANIFEST = require('../assets/sfx/manifest.json')

const SFX_DIR = path.join(__dirname, '..', 'assets', 'sfx')

const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36'
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36'

// Un AudioContext de mentira: cuenta las fuentes que arrancan. Empieza
// suspendido, como en Safari, hasta que resume() lo deja sonar.
function fakeAudio(log) {
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {}
  })
  const node = (extra = {}) => ({ connect() {}, ...extra })
  return class FakeContext {
    constructor() {
      this.state = 'suspended'
      this.currentTime = 0
      this.sampleRate = 8000
      this.destination = node()
      log.created++
      log.context = this
    }

    resume() {
      this.state = 'running'
      return Promise.resolve()
    }

    suspend() {
      this.state = 'suspended'
      return Promise.resolve()
    }

    createGain() {
      return node({ gain: param() })
    }

    createDynamicsCompressor() {
      return node()
    }

    createBiquadFilter() {
      return node({ type: '', Q: param(), frequency: param() })
    }

    createBuffer(channels, length) {
      const data = new Float32Array(length)
      return { getChannelData: () => data }
    }

    createBufferSource() {
      return node({
        buffer: null,
        loop: false,
        playbackRate: param(),
        start: () => log.started++,
        stop() {}
      })
    }

    decodeAudioData(bytes) {
      log.decoded = (log.decoded || 0) + 1
      if (!bytes || !bytes.ok) return Promise.reject(new Error('bad mp3'))
      return Promise.resolve({ duration: bytes.seconds, file: bytes.file })
    }

    createOscillator() {
      return node({ type: '', frequency: param(), start: () => log.started++, stop() {} })
    }
  }
}

function fakeWindow(ua, { audio = true } = {}) {
  const log = { created: 0, started: 0, buzz: [] }
  const listeners = new Map()
  const docListeners = new Map()
  const add = (map) => (name, fn) => {
    if (!map.has(name)) map.set(name, new Set())
    map.get(name).add(fn)
  }
  const doc = {
    visibilityState: 'visible',
    addEventListener: add(docListeners),
    fire(name) {
      for (const fn of docListeners.get(name) || []) fn({})
    }
  }
  const win = {
    navigator: {
      userAgent: ua,
      vibrate: (pattern) => {
        log.buzz.push(pattern)
        return true
      }
    },
    document: doc,
    addEventListener: add(listeners),
    removeEventListener(name, fn) {
      if (listeners.has(name)) listeners.get(name).delete(fn)
    },
    fire(name) {
      for (const fn of [...(listeners.get(name) || [])]) fn({})
    },
    listening: (name) => (listeners.get(name) || new Set()).size
  }
  if (audio) win.AudioContext = fakeAudio(log)
  if (/iPhone/.test(ua)) delete win.navigator.vibrate
  return { win, log }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test('sonido: each sound has a short recipe that scales with the blow', (t) => {
  for (const kind of sonido.KINDS) {
    const list = sonido.layers(kind, 0.1)
    t.ok(list.length > 0, kind + ' has layers')
    t.ok(sonido.length(kind) > 0.05 && sonido.length(kind) < 1, kind + ' lasts under a second')
    for (const layer of list) {
      t.ok(layer.gain > 0 && layer.gain <= 1, kind + ' gain in range')
      t.ok(layer.f0 > 0 && layer.f1 > 0, kind + ' frequencies are positive')
    }
  }
  const soft = sonido.layers('hit', 0.02)
  const hard = sonido.layers('hit', 0.4)
  t.ok(hard[1].gain > soft[1].gain, 'a big hit is louder')
  t.ok(hard[1].f0 < soft[1].f0, 'a big hit is lower')
  t.alike(sonido.layers('nothing'), [], 'an unknown sound is silent')
})

test('sonido: vibration only on Android', (t) => {
  t.ok(sonido.canVibrate({ userAgent: ANDROID, vibrate() {} }), 'Android vibrates')
  t.absent(sonido.canVibrate({ userAgent: IPHONE }), 'iPhone has no vibrate')
  t.absent(sonido.canVibrate({ userAgent: DESKTOP, vibrate() {} }), 'the PC does not vibrate')
  t.absent(sonido.PATTERNS.whiff, 'a whiff does not vibrate')
  t.ok(sonido.PATTERNS.hurt.length > 0, 'getting hurt vibrates')
})

test('sonido: silent until the first gesture, then it plays', async (t) => {
  const { win, log } = fakeWindow(ANDROID)
  const settings = { sound: true, vibrate: true }
  const s = sonido.createSound({
    win,
    sound: () => settings.sound,
    vibrate: () => settings.vibrate
  })
  t.is(s.state().context, 'none', 'no audio context before a gesture')
  t.absent(s.play('hit', 0.2), 'nothing plays before the gesture')
  t.is(log.created, 0)

  win.fire('pointerdown')
  await tick()
  t.is(s.state().context, 'running', 'the first tap unlocks the audio')
  t.ok(s.state().unlocked)
  win.fire('pointerdown')
  t.is(win.listening('pointerdown'), 0, 'once running, the unlock listeners go away')

  const before = log.started
  t.ok(s.cue('hurt', 0.3), 'a cue plays')
  t.ok(log.started > before, 'the voices start')
  t.alike(log.buzz, [sonido.PATTERNS.hurt], 'and vibrates on Android')
  t.absent(s.play('hurt', 0.3), 'the same sound in the same instant plays once')

  settings.sound = false
  settings.vibrate = false
  t.absent(s.cue('kill'), 'sound off: silent')
  t.is(log.buzz.length, 1, 'vibration off: still')
  t.is(s.state().counts.hurt, 1)
})

test('sonido: no vibration on iPhone, background suspends the audio', async (t) => {
  const { win, log } = fakeWindow(IPHONE)
  const s = sonido.createSound({ win })
  t.absent(s.vibrates)
  win.fire('touchend')
  await tick()
  t.ok(s.cue('telegraph'), 'plays after a touch')
  t.is(log.buzz.length, 0, 'never vibrates on iOS')
  win.document.visibilityState = 'hidden'
  win.document.fire('visibilitychange')
  t.is(s.state().context, 'suspended', 'hidden: suspended')
  t.absent(s.play('kill'), 'nothing plays while hidden')
  win.document.visibilityState = 'visible'
  win.document.fire('visibilitychange')
  await tick()
  t.is(s.state().context, 'running', 'visible again: running')
})

test('sonido: the ElevenLabs list is short, valid and cheap', (t) => {
  const ids = new Set()
  let seconds = 0
  for (const item of sonido.SFX) {
    t.absent(ids.has(item.id), item.id + ' is unique')
    ids.add(item.id)
    t.ok(/^[a-z0-9_]+$/.test(item.id), item.id + ' is a plain file name')
    t.ok(
      item.kind === 'ambience' || sonido.KINDS.includes(item.kind),
      item.id + ' has a known kind'
    )
    t.ok(item.seconds >= 0.5 && item.seconds <= 30, item.id + ' lasts what the API accepts')
    t.ok(/^[\x20-\x7e]+$/.test(item.prompt), item.id + ' prompt is plain ASCII')
    if (item.kind === 'ambience') t.ok(item.loop, item.id + ' loops')
    else t.ok(item.seconds <= 2, item.id + ' is a short one-shot')
    seconds += item.seconds
  }
  t.ok(seconds * sonido.SFX_CREDITS_PER_SECOND < 1500, 'the whole list fits a small budget')
  for (const kind of ['whiff', 'hit', 'block', 'growl', 'hurt', 'step_stone', 'step_earth']) {
    t.ok(
      sonido.SFX.some((item) => item.kind === kind),
      kind + ' has an ElevenLabs sample'
    )
  }
})

test('sonido: every weapon has its own swing and its own hit', (t) => {
  const weapons = Object.values(ITEMS)
    .filter((item) => item.kind === 'weapon')
    .map((item) => item.id)
  t.ok(weapons.length > 5)
  const own = (kind, tag) =>
    sonido.SFX.some((item) => item.kind === kind && (item.for || []).includes(tag))
  for (const weapon of [...weapons, ...Object.keys(STYLES)]) {
    t.ok(own('whiff', weapon), weapon + ' cuts the air its own way')
    t.ok(own('hit', weapon), weapon + ' lands its own way')
  }
  const known = new Set([sonido.ANY, ...Object.keys(STYLES), ...Object.values(sonido.MATERIALS)])
  for (const item of sonido.SFX) {
    const strange = (item.for || []).filter((tag) => !known.has(tag))
    t.alike(strange, [], item.id + ' is for something real')
  }
  for (const [foe, made] of Object.entries(sonido.MATERIALS)) {
    t.ok(own('hit', made), made + ' has its own hit')
    t.ok(foe === 'colossus' || FOES[foe] || CHAPTER_FOES[foe], foe + ' is a foe of the game')
  }
  for (const kind of ['whiff', 'hit']) {
    t.ok(own(kind, sonido.ANY), kind + ' has one for whatever has none')
  }

  t.alike(sonido.tagsOf(), ['*'])
  t.alike(sonido.tagsOf({ weapon: 'spear' }), ['spear', '*'])
  t.alike(sonido.tagsOf({ weapon: null, on: 'golem' }), ['stone', 'unarmed', '*'])
  t.alike(sonido.tagsOf({ weapon: 'spear', on: 'mosquito' }), ['spear', '*'])
})

test('sonido: every mp3 of the list is there and says what it is for', (t) => {
  for (const item of sonido.SFX) {
    const entry = MANIFEST.sfx[item.id]
    t.ok(entry && fs.existsSync(path.join(SFX_DIR, entry.file)), item.id + ' is generated')
    if (!entry) continue
    t.is(entry.prompt, item.prompt, item.id + ' was made with the prompt of the list')
    t.alike(entry.for, item.for, item.id + ' keeps what it is for')
    const bytes = fs.readFileSync(path.join(SFX_DIR, entry.file))
    const made = crypto.createHash('sha256').update(bytes).digest('hex')
    t.is(entry.v, made.slice(0, 8), item.id + ' has the version of its file')
  }
  t.is(Object.keys(MANIFEST.sfx).length, sonido.SFX.length, 'and there is nothing else')
})

test('sonido: the mp3s of a weapon come with it, the rest when they are needed', async (t) => {
  const { win } = fakeWindow(DESKTOP)
  win.document.baseURI = 'http://runa.test/'
  const sfx = {
    swing: { file: 'swing.mp3', kind: 'whiff', for: ['*', 'sword'] },
    swing_spear: { file: 'swing_spear.mp3', kind: 'whiff', for: ['spear'] },
    hit: { file: 'hit.mp3', kind: 'hit' },
    hit_spear: { file: 'hit_spear.mp3', kind: 'hit', for: ['spear'] },
    hit_stone: { file: 'hit_stone.mp3', kind: 'hit', for: ['stone'] }
  }
  const asked = []
  win.fetch = (url) => {
    const name = String(url).split('/').pop()
    asked.push(name)
    if (name === 'manifest.json') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ sfx }) })
    }
    const bytes = { ok: true, file: name, seconds: 0.6 }
    return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(bytes) })
  }
  const settle = async () => {
    for (let i = 0; i < 6; i++) await tick()
  }
  const s = sonido.createSound({ win, random: () => 0 })
  s.equip('spear')
  win.fire('keydown')
  await settle()
  t.alike(
    asked.slice().sort(),
    ['hit.mp3', 'hit_spear.mp3', 'manifest.json', 'swing.mp3', 'swing_spear.mp3'],
    'what is common and what the weapon in the hand needs'
  )
  t.ok(s.play('hit', 0, { weapon: 'spear', on: 'golem' }))
  t.is(asked[asked.length - 1], 'hit_stone.mp3', 'the stone is asked when it is first hit')
  t.is(s.state().samples.played, 1, 'and meanwhile the spear sounds')
  await settle()
  const before = asked.length
  s.equip('spear')
  s.equip('spear')
  t.is(asked.length, before, 'nothing is asked twice')
})

test('sonido: an mp3 lost to the network is asked again, a few times', async (t) => {
  const { win, log } = fakeWindow(DESKTOP)
  win.document.baseURI = 'http://runa.test/'
  const sfx = {
    swing: { file: 'swing.mp3', v: 'abc', kind: 'whiff' },
    shoot: { file: 'shoot.mp3', v: 'def', kind: 'whiff', for: ['longbow'] }
  }
  const asked = []
  let online = true
  win.fetch = (url, options) => {
    const name = String(url).split('/').pop()
    asked.push(name)
    if (name === 'manifest.json') {
      t.is(options.cache, 'no-cache', 'the manifest is always the current one')
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ sfx }) })
    }
    if (!online) return Promise.reject(new Error('offline'))
    const bytes = { ok: true, file: name, seconds: 0.6 }
    return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(bytes) })
  }
  const settle = async () => {
    for (let i = 0; i < 6; i++) await tick()
  }
  const shots = () => asked.filter((name) => name.startsWith('shoot')).length
  const s = sonido.createSound({ win, random: () => 0 })
  win.fire('keydown')
  await settle()
  t.ok(asked.includes('swing.mp3?v=abc'), 'each one with its version')
  online = false
  s.equip('longbow')
  await settle()
  const later = async (seconds) => {
    log.context.currentTime += seconds
    s.play('whiff', 0, { weapon: 'longbow' })
    await settle()
  }
  await later(1)
  t.is(shots(), 1, 'not right away')
  await later(6)
  t.is(shots(), 2, 'some seconds later')
  online = true
  await later(6)
  await later(6)
  t.is(shots(), 3, 'until it comes')
  t.is(s.state().samples.loaded, 2)
})

test('sonido: the fight of somebody else is heard, not felt', (t) => {
  const { win, log } = fakeWindow(ANDROID)
  const s = sonido.createSound({ win })
  win.fire('keydown')
  t.ok(s.cue('hit', 0.1, { gain: 0.4 }), 'it sounds')
  t.is(log.buzz.length, 0, 'the phone does not shake')
  t.ok(s.cue('hit', 0.1), 'and it does not cover the blow of the hero')
  t.is(log.buzz.length, 1)
  t.absent(s.cue('hit', 0.1, { gain: 0 }), 'too far: nothing')
})

test('sonido: steps follow the walk, the floor and the map', (t) => {
  t.is(sonido.stepKind('field'), 'step_earth')
  t.is(sonido.stepKind('camp:norte'), 'step_earth')
  t.is(sonido.stepKind('city'), 'step_stone')
  t.is(sonido.stepKind('crypt-2'), 'step_stone')
  t.is(sonido.ambienceFor('field'), 'wind')
  t.is(sonido.ambienceFor('boss'), 'wind')
  t.is(sonido.ambienceFor('title'), null, 'no wind on the title')
  t.is(sonido.ambienceFor('crypt-1'), null, 'no wind underground')

  // Diez segundos a 60 cuadros por segundo, a la velocidad de cada paso.
  const cadence = (speed) => {
    const stepper = sonido.createStepper()
    let steps = 0
    for (let i = 0; i < 600; i++) if (stepper.advance(speed / 60, speed)) steps++
    return steps / 10
  }
  const walk = cadence(1.6)
  const run = cadence(7)
  t.ok(walk > 1.5 && walk < 2.5, 'walking: about two steps a second')
  t.ok(run > walk && run < 4.5, 'running: more often, but not frantic')
  const stepper = sonido.createStepper()
  t.ok(stepper.advance(0.01, 1.6), 'the first step sounds right away')
  t.absent(stepper.advance(0.01, 1.6))
  t.absent(stepper.advance(0, 1.6), 'standing still: no step')
  stepper.reset()
  t.ok(stepper.advance(0.01, 1.6), 'after a stop, the next start steps at once')
})

test('sonido: the pitch moves a little each time', (t) => {
  const low = sonido.sampleRate('whiff', 0, 0)
  const high = sonido.sampleRate('whiff', 0, 1)
  t.ok(low < 1 && high > 1, 'it goes both ways')
  t.ok(high - low <= sonido.PITCH_JITTER * 2 + 1e-9, 'but only a little')
  t.ok(sonido.sampleRate('hit', 0.5, 0.5) < sonido.sampleRate('hit', 0, 0.5), 'big hits lower')
  const byKind = sonido.samplesByKind({
    sfx: {
      a: { file: 'a.mp3', kind: 'hit' },
      b: { file: 'b.mp3', kind: 'hit' },
      w: { file: 'w.mp3', kind: 'ambience' },
      x: { file: 'x.mp3', kind: 'nope' },
      y: { kind: 'hit' }
    }
  })
  t.alike(Object.keys(byKind).sort(), ['ambience', 'hit'])
  t.is(byKind.hit.length, 2)
  t.alike(sonido.samplesByKind(null), {})
})

test('sonido: the mp3s play when they load, the recipe when they do not', async (t) => {
  const { win, log } = fakeWindow(DESKTOP)
  win.document.baseURI = 'http://runa.test/'
  const manifest = {
    sfx: {
      swing: { file: 'swing.mp3', kind: 'whiff' },
      hit_blade: { file: 'hit_blade.mp3', kind: 'hit' },
      hit_blunt: { file: 'hit_blunt.mp3', kind: 'hit' },
      block: { file: 'missing.mp3', kind: 'block' },
      wind: { file: 'wind.mp3', kind: 'ambience' }
    }
  }
  const asked = []
  win.fetch = (url) => {
    asked.push(String(url))
    const name = String(url).split('/').pop()
    if (name === 'manifest.json') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) })
    }
    if (name === 'missing.mp3') return Promise.resolve({ ok: false })
    const bytes = { ok: true, file: name, seconds: name === 'wind.mp3' ? 10 : 0.6 }
    return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(bytes) })
  }
  const settings = { sound: true }
  const s = sonido.createSound({ win, sound: () => settings.sound, random: () => 0.3 })
  t.is(asked.length, 0, 'nothing is downloaded before the first gesture')
  win.fire('keydown')
  for (let i = 0; i < 6; i++) await tick()
  t.ok(asked[0].startsWith('http://runa.test/assets/sfx/manifest.json'), 'then the manifest')
  t.absent(
    asked.some((url) => url.endsWith('wind.mp3')),
    'the ambience waits until a map asks'
  )
  t.is(s.state().samples.status, 'ready')
  t.is(s.state().samples.loaded, 3, 'the short ones are decoded')

  t.ok(s.play('whiff'))
  t.is(s.state().samples.played, 1, 'a loaded sound plays its mp3')
  t.ok(s.play('block'))
  t.is(s.state().samples.played, 1, 'one that failed to load falls back to the recipe')
  t.ok(s.play('kill'))
  t.is(s.state().samples.played, 1, 'one without an mp3 keeps its recipe')

  s.ambience('wind')
  for (let i = 0; i < 6; i++) await tick()
  t.ok(
    asked.some((url) => url.endsWith('wind.mp3')),
    'a map with wind downloads it'
  )
  t.is(s.state().ambience, 'wind', 'and it loops')
  s.ambience(null)
  t.is(s.state().ambience, null, 'a map without wind fades it out')
  s.ambience('wind')
  settings.sound = false
  s.ambience('wind')
  t.is(s.state().ambience, null, 'sound off: no ambience')
  t.ok(log.decoded >= 4)
})

test('sonido: a browser without WebAudio stays silent', (t) => {
  const { win } = fakeWindow(DESKTOP, { audio: false })
  const s = sonido.createSound({ win })
  t.absent(s.state().supported)
  t.absent(s.unlock())
  t.absent(s.cue('hit'))
})
