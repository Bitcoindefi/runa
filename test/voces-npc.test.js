const { test } = require('brittle')
const crypto = require('bare-crypto')
const fs = require('bare-fs')
const path = require('bare-path')
const {
  NPC_VOICES,
  allNpcLines,
  aloud,
  npcFiles,
  npcManifest,
  npcSample,
  recordLines
} = require('../scripts/tripo-voces-npc.mjs')
const { faults, missed, plainWords, soundStretches, startOf } = require('../scripts/voces-oido.mjs')
const { ADVENTURERS, BUSY, TIRED } = require('../lib/aventureros.js')
const { DWELLERS } = require('../lib/chapter-zero/babel.js')
const { GUIDES } = require('../lib/chapter-zero/continent.js')
const { DIALOGOS } = require('../lib/dialogos.js')
const { FIELD_GUIDES } = require('../lib/field.js')
const { t: translate, withLanguage } = require('../lib/locale.js')
const { MAPS } = require('../lib/map.js')
const { QUESTS } = require('../lib/quests.js')
const manifest = require('../assets/voces-npc/manifest.json')
const voces = require('../assets/voces-npc/voces.json')

// Los unicos nombres que sirve el visor y copia el sitio (tripo-viewer.js, que aca no
// carga: es de node).
const VOCES_NPC_FILE = /^[a-z-]+\/en\/\d+\.mp3$/

const english = (text) => withLanguage('en', () => translate(text))
const own = manifest.own || {}
const talkOf = (who) => [...who.tips, BUSY, TIRED, who.yes, who.bye]
const lines = npcFiles(manifest)
const ROOT = path.join(__dirname, '..', 'assets', 'voces-npc')

// La caja de dialogo busca el mp3 por el texto exacto que muestra la pagina en ingles (en
// castellano la pagina le pasa esa misma frase aparte, test/dialogo-voz.test.js): la frase
// traducida con la misma cuenta que lib/locale.js. Una mayuscula de mas deja a alguien mudo.
test('voces de NPC: todos los que hablan tienen voz, y cada frase es la que muestra el juego', (t) => {
  t.alike(Object.keys(NPC_VOICES).sort(), Object.keys(DIALOGOS).sort())
  const heroes = new Set()
  const said = (id, one) => {
    if (one.own) return
    t.is(english(one.es), one.en)
    t.ok(NPC_VOICES[id].lines.includes(one.en), id + ': ' + one.en)
  }
  const talk = (id, list = []) => {
    for (const one of list) {
      heroes.add(one.en)
      for (const each of one.answers) said(id, each)
    }
  }
  for (const [id, { greet, topics, shop, bye, quests = {} }] of Object.entries(DIALOGOS)) {
    for (const one of greet) said(id, one)
    talk(id, topics)
    for (const one of [shop, bye]) if (one) heroes.add(one.en)
    for (const words of Object.values(quests)) {
      talk(id, words.offer)
      talk(id, words.active)
      for (const one of [words.accept, words.decline]) {
        heroes.add(one.en)
        said(id, one.answer)
      }
      for (const one of words.paid) said(id, one)
      for (const one of [words.already, words.epilogue]) if (one) said(id, one)
    }
  }
  for (const { giver, intro, epilogue } of Object.values(QUESTS)) {
    if (intro) t.ok(NPC_VOICES[giver].lines.includes(english(intro)), intro)
    if (epilogue) t.ok(NPC_VOICES[giver].lines.includes(english(epilogue)), epilogue)
  }
  // Lo del heroe se lee, no se oye.
  for (const { text } of allNpcLines()) t.absent(heroes.has(text), text)
})

test('voces de NPC: nadie queda mudo', (t) => {
  for (const { id, text } of allNpcLines()) {
    t.ok((own[id] && own[id][text]) || manifest.lines[text], id + ': ' + text)
  }
  for (const id of Object.keys(NPC_VOICES)) {
    if (NPC_VOICES[id].brief) t.ok(voces[id] && voces[id].voice_id, id + ' tiene voz')
  }
})

test('voces de NPC: cada uno dice su linea de siempre con su voz', (t) => {
  const people = [
    ...Object.values(MAPS).flatMap((map) => map.npcs || []),
    ...FIELD_GUIDES,
    ...GUIDES,
    ...Object.values(DWELLERS)
  ]
  for (const { id, line } of people) {
    const file = manifest.lines[english(line)] || ''
    t.ok(file.startsWith(id + '/'), id + ': ' + english(line) + ' -> ' + file)
  }
})

test('voces de NPC: los aventureros y la guia usan una voz ya hecha', (t) => {
  for (const who of ADVENTURERS) {
    const { name, voice, brief, lines: said } = NPC_VOICES[who.id]
    t.is(name, who.name)
    t.ok(voice && !brief, who.id + ' no se disena')
    for (const line of talkOf(who)) t.ok(said.includes(english(line)), who.id + ': ' + line)
  }
  for (const guide of FIELD_GUIDES) {
    t.ok(NPC_VOICES[guide.id] && NPC_VOICES[guide.id].voice, guide.id)
    t.is(NPC_VOICES[guide.id].lines[0], english(guide.line))
  }
  for (const [id, { voice, brief }] of Object.entries(NPC_VOICES)) {
    t.ok(!voice !== !brief, id + ': una voz ya hecha o un pedido, no los dos')
  }
  const voices = Object.values(NPC_VOICES).flatMap(({ voice }) => voice || [])
  t.is(new Set(voices).size, voices.length, 'nadie comparte la voz')
})

test('voces de NPC: cada frase tiene su archivo, y el visor lo sirve', (t) => {
  const files = lines.map((line) => line.file)
  t.is(new Set(files).size, files.length)
  for (const file of files) t.ok(VOCES_NPC_FILE.test(file), file)
})

test('voces de NPC: own lleva justo lo que dicen varios', (t) => {
  const all = lines
  const full = npcManifest(all)
  const both = [english(BUSY), english(TIRED)].sort()
  t.alike(Object.keys(full.own).sort(), ADVENTURERS.map((who) => who.id).sort())
  for (const [id, texts] of Object.entries(full.own)) {
    t.alike(Object.keys(texts).sort(), both)
    for (const file of Object.values(texts)) t.ok(file.startsWith(id + '/'), file)
  }
  for (const text of both) t.absent(text in full.lines)
  // Ninguna se pierde en el camino.
  const count = Object.values(full.own).reduce((sum, texts) => sum + Object.keys(texts).length, 0)
  t.is(Object.keys(full.lines).length + count, all.length)

  // Con una sola grabada tambien va en own: en lines la dirian todos con su voz.
  const one = all.find((line) => line.id === 'dara' && line.text === english(BUSY))
  t.alike(npcManifest([one]), { lines: {}, own: { dara: { [one.text]: one.file } } })
})

test('voces de NPC: el manifiesto nombra justo los mp3 que hay, cada uno con su frase', (t) => {
  const folders = fs.readdirSync(ROOT).filter((name) => !name.includes('.'))
  const files = folders.flatMap((id) =>
    fs.readdirSync(path.join(ROOT, id, 'en')).map((name) => `${id}/en/${name}`)
  )
  t.alike(files.sort(), lines.map((line) => line.file).sort())
  t.alike({ lines: manifest.lines, own }, npcManifest(lines))
})

// La pagina la pone en la direccion del mp3: sin ella, el navegador sigue con el de antes.
test('voces de NPC: los mp3 de cada persona llevan version', (t) => {
  t.alike(Object.keys(manifest.v).sort(), Object.keys(NPC_VOICES).sort())
  for (const [id, v] of Object.entries(manifest.v)) {
    // Una frase sin grabar ya falla arriba: aca se saltea, para no cortar la corrida.
    const files = lines
      .filter((line) => line.id === id && fs.existsSync(path.join(ROOT, line.file)))
      .map((line) => line.file)
    const hash = crypto.createHash('sha256')
    for (const file of files.sort()) hash.update(fs.readFileSync(path.join(ROOT, file)))
    t.is(hash.digest('hex').slice(0, 8), v, id)
  }
  const said = [
    { id: 'a', text: 'uno', file: 'a/en/1.mp3' },
    { id: 'b', text: 'dos', file: 'b/en/1.mp3' },
    { id: 'a', text: 'tres', file: 'a/en/2.mp3' }
  ]
  t.alike(npcManifest(said, (files) => files.join()).v, {
    a: 'a/en/1.mp3,a/en/2.mp3',
    b: 'b/en/1.mp3'
  })
})

test('voces de NPC: una frase nueva no le cambia el mp3 a las demas', (t) => {
  const was = {
    lines: { uno: 'a/en/1.mp3', dos: 'a/en/2.mp3' },
    own: { b: { hola: 'b/en/1.mp3' } }
  }
  const now = [
    { id: 'a', text: 'uno' },
    { id: 'a', text: 'en el medio' },
    { id: 'a', text: 'dos' },
    { id: 'b', text: 'hola' },
    { id: 'c', text: 'hola' }
  ]
  t.alike(
    npcFiles(was, now).map((line) => line.file),
    ['a/en/1.mp3', 'a/en/3.mp3', 'a/en/2.mp3', 'b/en/1.mp3', 'c/en/1.mp3']
  )
  // Una que cambio tampoco reusa el numero: ese mp3 dice lo viejo.
  t.is(npcFiles(was, [{ id: 'a', text: 'dos!' }])[0].file, 'a/en/3.mp3')
})

test('voces de NPC: a la voz se le pide la frase con mayusculas y punto', (t) => {
  t.is(aloud('RUNA again. keep it! see NOX'), 'Runa again. Keep it! See Nox.')
  t.is(aloud('almost!'), 'Almost!')
  for (const id of Object.keys(NPC_VOICES)) {
    const { length } = npcSample(id)
    t.ok(length >= 100 && length <= 1000, id + ': ' + length)
  }
})

test('voces de NPC: una toma que no dice la frase se nota', (t) => {
  t.alike(plainWords("Don't pay 15 or 120 coins!"), [
    ...['dont', 'pay', 'fifteen', 'or', 'one', 'hundred', 'twenty', 'coins']
  ])
  // Escrito de otra manera, suena igual.
  t.is(missed('kill 110 mosquitos', 'Kill one hundred and ten mosquitoes.'), 0)
  t.alike(plainWords('one hundred and you'), ['one', 'hundred', 'and', 'you'])
  t.is(missed('the leather is fifteen coins', 'The leather is 15 coins.'), 0)
  t.is(missed('see Theryn, in NOX', 'See Therin in Nox.', ['Theryn']), 0)
  t.ok(missed('see Theryn, in NOX', 'See Bruno in Nox.', ['Theryn']) > 0)
  t.is(missed('a hero in my hall', 'A hero in my hole.'), 0.2)
  t.is(missed('touch every waystone', 'Touch every way stone.'), 0)
  const good = { text: 'Mind the small ones.', seconds: 1.4 }
  t.is(faults('mind the small ones', good), 0)
  t.ok(faults('mind the small ones', { ...good, seconds: 9 }) > 0, 'arrastrada')
  t.ok(faults('mind the small ones', { ...good, events: ['(laughs)'] }) > 0, 'con ruidos')
})

test('voces de NPC: los tramos con sonido de una toma', (t) => {
  const rate = 1000
  const hum = (seconds, level) =>
    Array.from({ length: seconds * rate }, (_, i) => (i % 2 ? level : -level))
  const pcm = [hum(0.2, 1), hum(0.4, 900), hum(0.3, 1), hum(0.5, 1000), hum(0.06, 1), hum(0.3, 800)]
  const near = ([from, to]) => [Math.round(from * 10) / 10, Math.round(to * 10) / 10]
  t.alike(soundStretches(pcm.flat(), rate).map(near), [
    [0.2, 0.6],
    [0.9, 1.8]
  ])
  t.alike(soundStretches(new Int16Array(500), rate), [], 'silencio')
})

test('voces de NPC: se corta lo que suena antes de la frase, y nada de ella', (t) => {
  const word = (text, start) => ({ text, start, end: start + 0.2 })
  const cut = (text, words, stretches) => {
    const { at, word: from } = startOf(text, words, stretches)
    return [Math.round(at * 100) / 100, from]
  }
  const two = [
    [0.02, 0.6],
    [1, 3]
  ]
  // Un "eh" que se oye como palabra, y un quejido que no.
  t.alike(
    cut('you are back', [word('Eh?', 0.1), word('You', 1.05), word('are', 1.3)], two),
    [0.94, 1]
  )
  t.alike(cut('you are back', [word('You', 1.05), word('are', 1.3)], two), [0.94, 0])
  t.alike(cut('south gate', [word('Th-Southgate,', 1.02)], two), [0.94, 0], 'pegada a otra')
  // Limpia: queda entera. Tambien si no hay silencio donde cortar, o si no aparece.
  t.alike(cut('you are back', [word('You', 0.05), word('are', 0.3)], two), [0, 0])
  t.alike(cut('you are back', [word('So', 1.02), word('you', 1.4)], two), [0, 0])
  t.alike(cut('you are back', [word('Two', 1.05), word('are', 1.3)], two), [0, 0])
  t.alike(cut('a hero of NOX', [word('Harkasat', 0.1), word('a', 1.05)], two), [0.94, 1])
  t.alike(cut('you are back', [], []), [0, 0])
})

test('voces de NPC: una frase que falla no corta las demas', async (t) => {
  const line = (id, n) => ({ id, text: id + n })
  const todo = [line('a', 1), line('a', 2), line('a', 3), line('b', 1), line('c', 1), line('d', 1)]
  const done = []
  const failed = await recordLines(
    todo,
    (id) => {
      if (id === 'b') throw new Error('sin voz')
      return 'voz-' + id
    },
    ({ text }, voice) => {
      if (text === 'a2') throw new Error('ocupado')
      done.push(text + ' ' + voice)
    }
  )
  t.alike(done.sort(), ['a1 voz-a', 'a3 voz-a', 'c1 voz-c', 'd1 voz-d'])
  t.alike(failed.map((one) => one.line.text + ': ' + one.error.message).sort(), [
    'a2: ocupado',
    'b1: sin voz'
  ])
})

test('voces de NPC: faces lista justo los retratos que hay', (t) => {
  const dir = path.join(__dirname, '..', 'assets', 'retratos-npc')
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.webp'))
    .map((name) => name.slice(0, -'.webp'.length))
    .sort()
  t.alike(manifest.faces, files)
  const ids = new Set(Object.values(MAPS).flatMap((map) => (map.npcs || []).map((npc) => npc.id)))
  for (const id of manifest.faces) t.ok(ids.has(id), 'retrato de un NPC del juego: ' + id)
})
