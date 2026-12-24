'use strict'

// En castellano la gente habla con su voz grabada en ingles: la caja de dialogo
// (scripts/tripo-dialogo.mjs) muestra un texto y busca el mp3 por otro, la misma frase en
// ingles, que la pagina saca de juego.translate('en', frase del juego).

const test = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')

const { createDialogue, voiceFile } = require('../scripts/tripo-dialogo.mjs')
const { NPC_VOICES, npcFiles, npcSources } = require('../scripts/tripo-voces-npc.mjs')
const juego = require('../scripts/tripo-juego.js')
const { Runa } = require('../lib/game.js')
const { MAPS } = require('../lib/map.js')
const { DIALOGOS } = require('../lib/dialogos.js')
const manifest = require('../assets/voces-npc/manifest.json')

// Lo que hace la pagina (tripo-heroe.html): tr() es lo que se lee y voiced() la frase que
// nombra la voz.
const tr = (lang, text) => juego.translate(lang, text)
const voiced = (text) => juego.translate('en', text)

// Un documento de mentira: lo justo para armar la caja.
function fakeNode(tag) {
  const node = {
    tag,
    hidden: false,
    children: [],
    attributes: {},
    listeners: {},
    textContent: '',
    data: '',
    classes: new Set(),
    append: (...more) => node.children.push(...more),
    replaceChildren: (...more) => {
      node.children = more
    },
    setAttribute: (name, value) => {
      node.attributes[name] = value
    },
    removeAttribute: (name) => {
      delete node.attributes[name]
    },
    addEventListener: (name, fn) => {
      node.listeners[name] = fn
    },
    contains: () => false,
    blur: () => {},
    scrollIntoView: () => {},
    scrollHeight: 0,
    scrollTop: 0,
    clientHeight: 0
  }
  node.classList = {
    toggle: (name, on) => (on ? node.classes.add(name) : node.classes.delete(name))
  }
  return node
}

// La pagina de mentira: `played` junta los mp3 que se piden y `frames` los cuadros que
// esperan. `seconds` es lo que dura cada voz. El reloj es de mentira y no corre solo: Bare
// no trae `performance`.
function fakePage(data, { seconds = 2, sound = true } = {}) {
  const played = []
  const frames = []
  const nodes = []
  const doc = {
    baseURI: 'https://runa.test/jugar/',
    head: fakeNode('head'),
    body: fakeNode('body'),
    activeElement: null,
    createElement: (tag) => {
      const node = fakeNode(tag)
      nodes.push(node)
      return node
    },
    createTextNode: (text) => ({ data: text })
  }
  class Audio {
    constructor(url) {
      // hush() le vacia src: la direccion pedida queda aparte.
      this.src = this.url = url
      this.duration = seconds
      this.listeners = {}
      played.push(this)
    }

    addEventListener(name, fn) {
      this.listeners[name] = fn
    }

    play() {
      return Promise.resolve()
    }

    pause() {}
  }
  const win = {
    document: doc,
    Audio,
    requestAnimationFrame: (fn) => frames.push(fn),
    cancelAnimationFrame: () => {},
    addEventListener: () => {}
  }
  const before = { fetch: globalThis.fetch, performance: globalThis.performance }
  const clock = 1000
  globalThis.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(data) })
  globalThis.performance = { now: () => clock }
  const dialogue = createDialogue({ sound: () => sound, win, doc })
  const words = nodes.find((node) => node.classes && node.tag === 'p')
  return {
    dialogue,
    played,
    // El archivo de cada voz pedida, como esta en el manifiesto.
    files: () => played.map((voice) => new URL(voice.url).pathname.split('/voces-npc/')[1]),
    // Lo que ya se escribio y lo que falta, que ocupa su lugar sin verse.
    written: () => words.children[0].data,
    missing: () => words.children[1].textContent,
    // El cuadro que sigue, `ms` despues de ahora. Con el texto completo no espera ninguno.
    frame: (ms) => {
      const next = frames.pop()
      if (next) next(clock + ms)
    },
    restore: () => {
      globalThis.fetch = before.fetch
      globalThis.performance = before.performance
    }
  }
}

// El manifiesto se pide y la voz arranca en la vuelta siguiente.
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

const SMALL = {
  v: { cedric: 'abc' },
  lines: { 'the gate is open': 'cedric/en/1.mp3', 'come back soon': 'cedric/en/2.mp3' },
  own: { dara: { 'not now': 'dara/en/1.mp3' }, yara: { 'not now': 'yara/en/1.mp3' } }
}

test('dialogo: la caja busca el mp3 por la frase de la voz y muestra la otra', async (t) => {
  const page = fakePage(SMALL)
  t.teardown(page.restore)
  page.dialogue.show({
    id: 'cedric',
    name: 'sir Cedric',
    text: 'la puerta esta abierta',
    voice: 'the gate is open'
  })
  await settle()
  t.alike(page.files(), ['cedric/en/1.mp3'], 'the English recording')
  t.is(new URL(page.played[0].url).searchParams.get('v'), 'abc', 'with its version')
  t.is(page.written() + page.missing(), 'la puerta esta abierta', 'and the Spanish words')
  page.dialogue.advance()
  t.is(page.written(), 'la puerta esta abierta')
  t.is(page.missing(), '')
})

test('dialogo: varias lineas, cada una con su voz, y la de varios con la suya', async (t) => {
  const page = fakePage(SMALL)
  t.teardown(page.restore)
  page.dialogue.show({
    id: 'cedric',
    text: ['la puerta esta abierta', 'volve pronto'],
    voice: ['the gate is open', 'come back soon']
  })
  await settle()
  page.played[0].listeners.ended()
  t.alike(page.files(), ['cedric/en/1.mp3', 'cedric/en/2.mp3'])
  t.is(page.written() + page.missing(), 'la puerta esta abierta\nvolve pronto')

  page.dialogue.show({ id: 'yara', text: 'ahora no', voice: 'not now' })
  await settle()
  t.is(page.files()[2], 'yara/en/1.mp3', 'her own take of a shared line')
  page.dialogue.say('dara', 'not now')
  await settle()
  t.is(page.files()[3], 'dara/en/1.mp3', 'the voice alone takes the English words')
})

test('dialogo: sin la frase de la voz, todo como antes', async (t) => {
  const page = fakePage(SMALL)
  t.teardown(page.restore)
  page.dialogue.show({ id: 'cedric', text: 'the gate is open' })
  await settle()
  t.alike(page.files(), ['cedric/en/1.mp3'], 'the shown text names the voice')
  t.is(page.written() + page.missing(), 'the gate is open')

  // Un texto que no esta grabado no suena: ni con el suyo ni con otro.
  page.dialogue.show({ id: 'cedric', text: 'la puerta esta abierta' })
  await settle()
  t.is(page.played.length, 1, 'Spanish words alone find no voice')
  page.dialogue.show({ id: 'cedric', text: 'la puerta esta abierta', voice: 'never recorded' })
  await settle()
  t.is(page.played.length, 1, 'and a voice text without an mp3 stays silent')
  page.dialogue.show({ id: 'cedric', text: 'the gate is open', voice: null })
  await settle()
  t.is(page.played.length, 2, 'null is no voice text')
})

test('dialogo: con el sonido apagado no se pide ninguna voz', async (t) => {
  const page = fakePage(SMALL, { sound: false })
  t.teardown(page.restore)
  page.dialogue.show({ id: 'cedric', text: 'la puerta esta abierta', voice: 'the gate is open' })
  await settle()
  t.is(page.played.length, 0)
  t.is(page.written() + page.missing(), 'la puerta esta abierta')
})

// El texto termina con la voz aunque la traduccion sea mas larga o mas corta que la frase
// grabada: el ritmo cuenta las letras que se leen.
test('dialogo: el texto en castellano termina cuando termina la voz en ingles', async (t) => {
  for (const text of ['la puerta de la ciudad ya esta abierta para vos, viajero', 'pasa']) {
    const page = fakePage(SMALL, { seconds: 4 })
    page.dialogue.show({ id: 'cedric', text, voice: 'the gate is open' })
    await settle()
    page.played[0].listeners.loadedmetadata()
    const expected = Math.max(12, (text.length / 4) * 1.05)
    page.frame(2000)
    const half = page.written().length
    const want = Math.min(text.length, Math.floor(2 * expected))
    t.ok(Math.abs(half - want) <= 2, `halfway through the voice: ${half} of ${text.length}`)
    page.frame(4000)
    t.is(page.written(), text, 'all of it by the end of the voice')
    page.restore()
  }
})

// Todas las frases grabadas, una por una: por el camino del castellano y por el del ingles
// se llega al mismo mp3, el de esa persona.
test('dialogo: cada frase grabada suena igual en castellano que en ingles', (t) => {
  const files = new Map(npcFiles(manifest).map(({ id, text, file }) => [id + '\n' + text, file]))
  const sources = npcSources()
  const lost = []
  const seen = new Set()
  for (const { id, es, en } of sources) {
    const recorded = files.get(id + '\n' + en)
    // En ingles la pagina muestra tr('en') y busca la voz por eso mismo.
    const english = voiceFile(manifest, id, tr('en', es))
    // En castellano muestra la frase del juego y busca la voz por la frase en ingles.
    const spanish = voiceFile(manifest, id, voiced(es))
    const fine =
      tr('es', es) === es &&
      !!spanish &&
      spanish === english &&
      spanish === recorded &&
      spanish.startsWith(id + '/')
    if (!fine) lost.push(`${id}: ${es} -> ${voiced(es)} (${spanish || 'sin voz'})`)
    seen.add(id + '\n' + en)
  }
  t.alike(lost, [], 'no line loses its voice in Spanish')
  t.is(seen.size, files.size, 'every recorded line was walked')
  t.alike(
    [...new Set(sources.map((one) => one.id))].sort(),
    Object.keys(NPC_VOICES).sort(),
    'for every person with a voice'
  )
  const differ = sources.filter(({ es, en }) => es !== en).length
  t.ok(differ > sources.length * 0.9, 'and what is read in Spanish is not what names the voice')
})

// Lo mismo desde una partida de verdad: lo que el juego le da a la pagina cuando se le
// habla a alguien (spoken y talk.lines) llega a un mp3 de esa persona.
test('dialogo: lo que dice la gente en una partida tiene voz en castellano', (t) => {
  const silent = []
  let heard = 0
  for (const map of ['city', 'castle', 'nox']) {
    for (const npc of MAPS[map].npcs) {
      if (!DIALOGOS[npc.id]) continue
      const game = new Runa({ presence: false, name: 'Ada' })
      game.title = false
      game.interactNpc(npc)
      const said = game.talk ? game.talk.lines : [game.spoken.line]
      // Las preguntas de la charla, una por una, y lo que contesta a cada una.
      for (let asked = 0; game.talk && asked < 8; asked++) {
        const ask = game.talk.choices.findIndex((one) => one.kind === 'ask')
        if (ask < 0) break
        game.chooseTalk(ask)
        if (game.talk) said.push(...game.talk.lines)
      }
      for (const line of said) {
        const file = voiceFile(manifest, npc.id, voiced(line))
        if (file && file.startsWith(npc.id + '/')) heard++
        else silent.push(`${npc.id}: ${line}`)
      }
    }
  }
  t.alike(silent, [])
  t.ok(heard > 30, `${heard} lines heard`)
})

// La pagina no se carga en Bare: se lee. Cada lugar donde arranca una voz le pasa la frase
// en ingles; una caja nueva que pase solo lo que muestra dejaria muda a esa persona en
// castellano, y voiced() de arriba tiene que ser la de la pagina, no otra cuenta.
test('dialogo: en la pagina toda voz arranca con la frase en ingles', (t) => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '../scripts', file), 'utf8')
  const page = read('tripo-heroe.html')
  t.ok(
    page.includes(
      "const voiced = (text) => (juego && text ? juego.translate('en', text) : text || '')"
    ),
    'voiced() is the English wording, whatever the language'
  )

  // Cada dialogue.show({ ... }), hasta la llave que lo cierra.
  const boxes = []
  for (let from = page.indexOf('dialogue.show({'); from >= 0; ) {
    let depth = 0
    let end = page.indexOf('{', from)
    do depth += page[end] === '{' ? 1 : page[end] === '}' ? -1 : 0
    while (depth && ++end < page.length)
    boxes.push(page.slice(from, end + 1))
    from = page.indexOf('dialogue.show({', end)
  }
  t.ok(boxes.length >= 3, `${boxes.length} boxes`)
  for (const box of boxes) {
    const told = /^\s+voice(,|: line \? voiced\(line\) : '\.\.\.',?)$/m.test(box)
    t.ok(told, box.replace(/\s+/g, ' ').slice(0, 60))
  }
  t.ok(page.includes('const voice = talk.lines.map((line) => voiced(line))'))

  // La voz sola: lo que recibe es la frase en ingles.
  const alone = [...page.matchAll(/dialogue\.say\((.*)\)$/gm)].map((found) => found[1])
  t.ok(alone.length >= 2, `${alone.length} voices without a box`)
  for (const said of alone) t.ok(/, (voice|voiced\(\w+\))$/.test(said), said)

  // El companero le da a la pagina la frase del juego, sin traducir: la traduce ella.
  t.ok(read('tripo-companero.js').includes('ctx.voice(said.id, said.text)'))
})
