// Las voces de la gente de RUNA, NOX, el camino real, Hiperborea y Babel: datos, sin red
// ni three.js. Cada persona tiene un nombre y una de dos: `brief`, un pedido para Voice
// Design de ElevenLabs (solo voces adultas), o `voice`, el id de una voz ya hecha (con
// `settings` si pide otros ajustes). Las que llevan `old` siguen en la cuenta de antes de
// ElevenLabs: la nueva pide verificar su copia (docs/voces.md). Lo que dice sale del juego: su linea del mapa, las
// de los aventureros y lib/dialogos.js, en ingles como las muestra la pagina en ese idioma,
// que busca el mp3 por esa frase exacta en assets/voces-npc/manifest.json. En castellano la
// pagina muestra la frase del juego y busca la voz por la misma frase en ingles.

import aventureros from '../lib/aventureros.js'
import babel from '../lib/chapter-zero/babel.js'
import continente from '../lib/chapter-zero/continent.js'
import dialogos from '../lib/dialogos.js'
import campo from '../lib/field.js'
import locale from '../lib/locale.js'
import mapa from '../lib/map.js'
import misiones from '../lib/quests.js'

const { ADVENTURERS, BUSY, TIRED } = aventureros
const { DIALOGOS } = dialogos
const { QUESTS } = misiones

// Lo que muestra la pagina en ingles: la misma cuenta que juego.translate.
const english = (text) => locale.withLanguage('en', () => locale.t(text))

// La linea de siempre de cada uno: la de su mapa.
const LINE = new Map(
  [
    ...Object.values(mapa.MAPS).flatMap((map) => map.npcs || []),
    ...campo.FIELD_GUIDES,
    ...continente.GUIDES,
    ...Object.values(babel.DWELLERS)
  ].map((npc) => [npc.id, npc.line])
)

// Lo que contesta en una charla (lib/dialogos.js): nunca lo que dice el heroe. Cada frase
// como la lleva el juego (`es`) y como esta grabada (`en`).
function talkLines(id) {
  const { greet = [], topics = [], quests = {} } = DIALOGOS[id] || {}
  const answers = (list) => list.flatMap((one) => one.answers)
  const said = [...greet.filter((one) => !one.own), ...answers(topics)]
  for (const [quest, words] of Object.entries(quests)) {
    const { intro, epilogue } = QUESTS[quest]
    said.push(
      ...(intro ? [{ es: intro }] : []),
      ...answers(words.offer),
      words.accept.answer,
      words.decline.answer,
      ...answers(words.active),
      ...words.paid,
      ...(words.already ? [words.already] : []),
      ...(words.epilogue ? [words.epilogue] : epilogue ? [{ es: epilogue }] : [])
    )
  }
  return said.map((one) => ({ es: one.es, en: one.en || english(one.es) }))
}

// Todo lo que dice una persona: { es, en }, la frase del juego y la grabada.
function saidBy(id) {
  const who = ADVENTURERS.find((one) => one.id === id)
  const fixed = who
    ? [BUSY, TIRED, who.yes, who.bye, ...who.tips]
    : LINE.has(id)
      ? [LINE.get(id)]
      : []
  return [...fixed.map((es) => ({ es, en: english(es) })), ...talkLines(id)]
}

// Las frases grabadas de una persona, sin repetir.
const linesOf = (id) => [...new Set(saidBy(id).map((one) => one.en))]

const VOICES = {
  aldren: {
    name: 'King Aldren',
    old: true,
    brief:
      'An older man in his sixties, a wise medieval king. Deep, regal, warm and calm voice with a gentle British accent, slow and dignified.'
  },
  cedric: {
    name: 'Sir Cedric',
    brief:
      'A middle aged knight, strong and confident baritone, slightly gruff, British accent, speaks with urgency and courage.'
  },
  elian: {
    name: 'Elian',
    brief:
      'An adult man, royal herald, clear projecting tenor voice, cheerful and formal, British accent.'
  },
  brom: {
    name: 'Brom',
    brief:
      'A burly adult blacksmith, deep rough bass voice, friendly and blunt, northern English accent.'
  },
  vera: {
    name: 'Vera',
    brief:
      'An adult woman armorer in her forties, firm and practical alto voice, confident, Scottish accent.'
  },
  iris: {
    name: 'Iris',
    brief:
      'An adult woman alchemist, soft curious mezzo voice, thoughtful and a little mysterious, British accent.'
  },
  bruno: {
    name: 'Bruno',
    brief:
      'A jolly adult innkeeper, warm hearty baritone with a laugh in it, welcoming, English accent.'
  },
  alma: {
    name: 'Sister Alma',
    brief:
      'An older woman priestess, serene gentle and kind voice, slow and soothing, British accent.'
  },
  roan: {
    name: 'Roan',
    brief: 'An adult male town guard, stern steady voice, disciplined and direct, English accent.'
  },
  'nox-smith': {
    name: 'Theryn',
    old: true,
    brief:
      'An adult male dark elf weaponsmith, low cold smooth voice, quiet intensity, elegant accent.'
  },
  'nox-armorer': {
    name: 'Zynrae',
    brief:
      'An adult female dark elf armor master, sharp proud alto voice, precise and cool, elegant accent.'
  },
  'nox-alchemist': {
    name: 'Mirael',
    brief:
      'An adult female elf alchemist, airy whispering mezzo voice, calm and otherworldly, elegant accent.'
  },
  'nox-merchant': {
    name: 'Nym',
    old: true,
    brief: 'An adult male elf merchant, sly silky voice, hushed and conspiratorial, elegant accent.'
  },
  'nox-priestess': {
    name: 'Ilyra',
    brief:
      'An adult female elf moon priestess, soft ethereal and serene voice, slow and melodic, elegant accent.'
  },
  'nox-mycologist': {
    name: 'Sael',
    brief: 'An adult male elf gardener, gentle warm low voice, patient and kind, elegant accent.'
  },
  'nox-sentinel': {
    name: 'Veyra',
    brief:
      'An adult female dark elf sentinel, firm watchful low voice, solemn and proud, elegant accent.'
  },
  lina: {
    name: 'Lina',
    brief:
      'A woman in her late fifties, a village neighbour. Warm, wry, slightly raspy alto voice, unhurried, with dry humour. Rural English accent.'
  },
  nora: {
    name: 'Nora',
    brief:
      'A woman in her thirties, a seasoned traveller. Earthy, relaxed mezzo voice, a little tired and amused, friendly. Light Irish accent.'
  },
  teo: {
    name: 'Teo',
    brief:
      'A man in his forties, a royal gardener. Soft-spoken, mild baritone, tender and protective of his roses, patient. West Country English accent.'
  },
  mara: {
    name: 'Mara',
    brief:
      'A woman in her forties, a town baker. Bright, brisk, teasing mezzo voice, lively and practical, with a smile in it. London accent.'
  },
  gael: {
    name: 'Gael',
    brief:
      'A man in his thirties, a map maker. Light, precise tenor voice, absent-minded and curious, slightly bookish. Southern English accent.'
  },
  ines: {
    name: 'Ines',
    brief:
      'A woman in her forties, a herbalist. Low, velvety, very calm voice, slow and reassuring. Very light Spanish accent.'
  },
  tadeo: {
    name: 'Tadeo',
    brief:
      'A man in his sixties, a town lamplighter. Gentle, husky, tender voice, quiet and fond, a little shy. Welsh accent.'
  },
  olmo: {
    name: 'Olmo',
    brief:
      'A man in his seventies, a council scribe. Thin, dry, papery tenor voice, pedantic and precise, dead serious. Formal British accent.'
  },
  sira: {
    name: 'Sira',
    brief:
      'An adult woman in her mid twenties, a blacksmith apprentice. Energetic, eager, proud mezzo voice, quick and bright. Northern English accent.'
  },
  hermitana: {
    name: 'Ilse',
    brief:
      'A woman in her seventies, a hermit of the frozen north. Weathered, low, gravelly voice, sparse and wise, slow. Light Scandinavian accent.'
  },
  peregrino: {
    name: 'Oren',
    brief:
      'A man in his fifties, a pilgrim who has walked for years. Rough but soft baritone voice, contemplative and kind. Soft Scottish accent.'
  },
  pescadora: {
    name: 'Saga',
    brief:
      'A woman in her thirties, an ice fisher. Clear, low mezzo voice, calm and laconic, steady. Light Scandinavian accent.'
  },
  nabu: {
    name: 'Nabu',
    brief:
      'A man in his fifties, a scribe of clay bricks in ancient Babylon. Resonant, patient, solemn bass baritone voice with quiet wit. Light Middle Eastern accent.'
  },
  enhedu: {
    name: 'Enhedu',
    brief:
      'A woman in her forties, an interpreter in the tower of Babel. Clear, musical, commanding contralto voice, serene. Light Middle Eastern accent.'
  },
  tabni: {
    name: 'Tabni',
    brief:
      'A woman in her forties, a bronze smith. Strong, hearty, gritty contralto voice, blunt and warm. Light Middle Eastern accent.'
  },
  dara: { name: 'Dara', voice: 'FGY2WhTYpPnrIDTdsKH5' },
  bastian: { name: 'Bastian', voice: 'SOYHLrjzK2X1ezoPC6cr' },
  yara: { name: 'Yara', voice: 'EXAVITQu4vr4xnSDxMaL' },
  odo: { name: 'Odo', voice: 'nPczCjzI2devNBz1zQrb' },
  vaelis: { name: 'Vaelis', voice: 'pFZP5JQG7iQjIQuC4Bku' },
  eira: { name: 'Eira', voice: 'Xb7hH8MSUJpSbSDYk0k2' }
}

export const NPC_VOICES = Object.fromEntries(
  Object.entries(VOICES).map(([id, voice]) => [id, { ...voice, lines: linesOf(id) }])
)

// Cada frase como la lleva el juego, en castellano, con la que nombra su voz: { id, es,
// en }. La pagina llega de `es` a `en` con juego.translate('en', es), en los dos idiomas.
export function npcSources() {
  return Object.keys(NPC_VOICES).flatMap((id) => saidBy(id).map((one) => ({ id, ...one })))
}

// Todas las frases: { id, text }.
export function allNpcLines() {
  return Object.entries(NPC_VOICES).flatMap(([id, { lines }]) =>
    lines.map((text) => ({ id, text }))
  )
}

// Cada frase con su mp3 (`file`, relativo a assets/voces-npc): el que dice el manifiesto o,
// si es nueva o cambio, un numero que esa persona no uso. Asi una frase agregada en el
// medio de lib/dialogos.js no le cambia el mp3 a ninguna otra.
export function npcFiles({ lines: shared = {}, own = {} } = {}, lines = allNpcLines()) {
  const last = new Map()
  const files = [shared, ...Object.values(own)].flatMap((texts) => Object.values(texts))
  for (const file of files) {
    const [id, , name] = file.split('/')
    last.set(id, Math.max(last.get(id) || 0, parseInt(name, 10)))
  }
  return lines.map(({ id, text }) => {
    const known = (own[id] && own[id][text]) || shared[text]
    if (known && known.startsWith(id + '/')) return { id, text, file: known }
    last.set(id, (last.get(id) || 0) + 1)
    return { id, text, file: `${id}/en/${last.get(id)}.mp3` }
  })
}

// La frase como se le pide a la voz: con mayusculas y punto final, que en pantalla no van.
// NOX y RUNA son palabras, no siglas.
export function aloud(text) {
  const said = text
    .replace(/\b(NOX|RUNA)\b/g, (name) => name[0] + name.slice(1).toLowerCase())
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, before, letter) => before + letter.toUpperCase())
  return /[.!?]$/.test(said) ? said : said + '.'
}

// Las frases grabadas como las lee la pagina: `lines` (texto -> mp3) y, para un texto
// que dicen varios, `own` (id -> texto -> mp3), que si no sonaria con la voz de otro.
// Compartido es lo que dicen varios en el juego, aunque falte grabar a alguno.
// `v` es la version de los mp3 de cada persona (id -> lo que da `versionOf`): cambia si
// se graba de nuevo alguno, y la pagina la pone en la direccion.
export function npcManifest(recorded, versionOf) {
  const speakers = new Map()
  for (const { id, text } of [...allNpcLines(), ...recorded]) {
    speakers.set(text, (speakers.get(text) || new Set()).add(id))
  }
  const lines = {}
  const own = {}
  for (const { id, text, file } of recorded) {
    if (speakers.get(text).size > 1) own[id] = { ...own[id], [text]: file }
    else lines[text] = file
  }
  if (!versionOf) return { lines, own }
  const v = {}
  for (const id of new Set(recorded.map((line) => line.id))) {
    v[id] = versionOf(recorded.filter((line) => line.id === id).map(({ file }) => file))
  }
  return { v, lines, own }
}

// Graba las frases, de a `size` a la vez: `voiceOf(id)` da el id de la voz, una vez por
// persona, y `record(line, voice)` graba una. La que falla no corta las demas: vuelve en
// la lista, { line, error }.
export async function recordLines(todo, voiceOf, record, size = 4) {
  const failed = []
  const voices = new Map()
  const queue = [...todo]
  const work = async () => {
    for (let line = queue.shift(); line; line = queue.shift()) {
      try {
        const { id } = line
        if (!voices.has(id)) voices.set(id, Promise.resolve(id).then(voiceOf))
        await record(line, await voices.get(id))
      } catch (error) {
        failed.push({ line, error })
      }
    }
  }
  await Promise.all(Array.from({ length: size }, work))
  return failed
}

// El texto de muestra para disenar la voz (Voice Design pide de 100 a 1000 letras): lo
// primero que dice esa persona.
export function npcSample(id) {
  const { name, lines } = NPC_VOICES[id]
  let text = ''
  for (const line of lines) if (text.length < 180) text += aloud(line) + ' '
  return text + `I am ${name}. Welcome to Runa, traveler, and may the road be kind to you.`
}
