const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const {
  NPC_VOICES,
  allNpcLines,
  npcManifest,
  recordLines
} = require('../scripts/tripo-voces-npc.mjs')
const { ADVENTURERS, BUSY, TIRED } = require('../lib/aventureros.js')
const { FIELD_GUIDES } = require('../lib/field.js')
const { MAPS } = require('../lib/map.js')
const EN = require('../lib/locales/en.json')
const manifest = require('../assets/voces-npc/manifest.json')

// Los unicos nombres que sirve el visor y copia el sitio (tripo-viewer.js, que aca no
// carga: es de node).
const VOCES_NPC_FILE = /^[a-z-]+\/en\/\d+\.mp3$/

const own = manifest.own || {}
const talkOf = (who) => [...who.tips, BUSY, TIRED, who.yes, who.bye]

// La caja de dialogo busca el mp3 por el texto exacto que muestra la pagina:
// la frase del NPC traducida con lib/locales/en.json. Una mayuscula de mas deja
// al NPC mudo.
const shown = new Set()
for (const map of Object.values(MAPS)) {
  for (const npc of map.npcs || []) if (npc.line) shown.add(EN[npc.line] || npc.line)
}
for (const guide of FIELD_GUIDES) shown.add(EN[guide.line])
for (const who of ADVENTURERS) for (const line of talkOf(who)) shown.add(EN[line])

test('voces de NPC: cada frase con voz es la que muestra el juego en ingles', (t) => {
  for (const [id, voice] of Object.entries(NPC_VOICES)) {
    for (const line of voice.lines) t.ok(shown.has(line), id + ': ' + line)
  }
  for (const texts of [manifest.lines, ...Object.values(own)]) {
    for (const line of Object.keys(texts)) t.ok(shown.has(line), 'manifest: ' + line)
  }
})

test('voces de NPC: el rey Aldren tiene voz', (t) => {
  const king = Object.values(MAPS)
    .flatMap((map) => map.npcs || [])
    .find((npc) => npc.id === 'aldren')
  t.ok(king)
  t.is(manifest.lines[EN[king.line]], 'aldren/en/1.mp3')
})

test('voces de NPC: cada aventurero y cada guia dicen todo lo suyo con una voz ya hecha', (t) => {
  for (const who of ADVENTURERS) {
    const { name, voice, brief, lines } = NPC_VOICES[who.id]
    t.is(name, who.name)
    t.ok(voice && !brief, who.id + ' no se disena')
    for (const line of talkOf(who)) t.ok(EN[line] && lines.includes(EN[line]), who.id + ': ' + line)
    t.is(lines.length, talkOf(who).length)
  }
  for (const guide of FIELD_GUIDES) {
    t.ok(NPC_VOICES[guide.id] && NPC_VOICES[guide.id].voice, guide.id)
    t.alike(NPC_VOICES[guide.id].lines, [EN[guide.line]])
  }
  for (const [id, { voice, brief }] of Object.entries(NPC_VOICES)) {
    t.ok(!voice !== !brief, id + ': una voz ya hecha o un pedido, no los dos')
  }
  const voices = Object.values(NPC_VOICES).flatMap(({ voice }) => voice || [])
  t.is(new Set(voices).size, voices.length, 'nadie comparte la voz')
})

test('voces de NPC: cada frase tiene su archivo, y el visor lo sirve', (t) => {
  const files = allNpcLines().map((line) => line.file)
  t.is(new Set(files).size, files.length)
  for (const file of files) t.ok(VOCES_NPC_FILE.test(file), file)
})

test('voces de NPC: own lleva justo lo que dicen varios', (t) => {
  const all = allNpcLines()
  const full = npcManifest(all)
  const both = [EN[BUSY], EN[TIRED]].sort()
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
  const one = all.find((line) => line.id === 'dara' && line.text === EN[BUSY])
  t.alike(npcManifest([one]), { lines: {}, own: { dara: { [one.text]: one.file } } })
})

test('voces de NPC: el manifiesto nombra justo los mp3 que hay, cada uno con su frase', (t) => {
  const here = allNpcLines().filter((line) =>
    fs.existsSync(path.join(__dirname, '..', 'assets', 'voces-npc', line.file))
  )
  t.alike({ lines: manifest.lines, own }, npcManifest(here))
})

test('voces de NPC: una frase que falla no corta las demas', async (t) => {
  const line = (id, n) => ({ id, text: id + n, file: `${id}/en/${n}.mp3` })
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
