#!/usr/bin/env node
// Genera las voces de los NPC con ElevenLabs: una voz por persona (Voice Design, o una ya
// hecha si trae `voice`) y un mp3 por frase (Text to Speech), con los datos de
// scripts/tripo-voces-npc.mjs. Corre en la compu de quien lo genera; la clave nunca sale
// de aca (scripts/elevenlabs-clave.mjs dice donde la busca).
//
//   node scripts/generar-voces-npc.mjs                    cuenta letras, no gasta
//   node scripts/generar-voces-npc.mjs --yes              genera lo que falta
//   node scripts/generar-voces-npc.mjs --yes --only lina,teo
//   node scripts/generar-voces-npc.mjs --yes --redo dara  graba otra vez todo lo suyo
//   node scripts/generar-voces-npc.mjs --yes --redo dara/en/3.mp3  o solo esa
//   otras opciones: --takes 3, --env <archivo>. --redo todos graba todo otra vez, y con
//   --only no se pide nada de los demas.
//
// Cada toma se escucha con Speech to Text (scripts/voces-oido.mjs): si no dice la frase,
// se pide otra, hasta --takes, y queda la mejor. Despues ffmpeg le saca lo que suena antes
// de la frase (un quejido, un "eh"), el silencio de las puntas, y la deja al volumen de
// todas. Al final lista las que conviene escuchar.
//
// Escribe assets/voces-npc/voces.json (id de cada voz disenada),
// assets/voces-npc/<id>/en/<n>.mp3 y assets/voces-npc/manifest.json (en lines, texto
// exacto en ingles -> mp3; en own, lo que dicen varios, por persona; en v, la version de
// los mp3 de cada una; en faces, los retratos de assets/retratos-npc). Un mp3 que ya existe no se vuelve a pedir. Una frase
// que cambio lleva un mp3 nuevo, y el de una que ya no se dice se borra. Con --yes y nada
// pendiente solo rehace el manifiesto, sin gastar.

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { OLD_ENV, readKey } from './elevenlabs-clave.mjs'
import {
  NPC_VOICES,
  allNpcLines,
  aloud,
  npcFiles,
  npcManifest,
  npcSample,
  recordLines
} from './tripo-voces-npc.mjs'
import { parseLoudness } from './voces-efectos.mjs'
import { faults, soundStretches, startOf } from './voces-oido.mjs'

const run = promisify(execFile)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'assets', 'voces-npc')
const FACES = path.join(ROOT, 'assets', 'retratos-npc')
const API = 'https://api.elevenlabs.io'
const argv = process.argv.slice(2)
const option = (name, fallback) => {
  const at = argv.indexOf('--' + name)
  return at === -1 ? fallback : argv[at + 1]
}
const ids = (name) => (option(name, '') || '').split(',').filter(Boolean)

const YES = argv.includes('--yes')
const ONLY = ids('only')
const REDO = ids('redo')
const TAKES = Number(option('takes', 3))
const MODEL = 'eleven_v4'
const DESIGN_MODEL = 'eleven_ttv_v4'
const EARS = 'scribe_v2'
const ASKED = 'mp3_44100_128'
const RATE = 32000
const KBPS = 48
const SETTINGS = { stability: 0.5, similarity_boost: 0.75 }
// Las voces que siguen en la cuenta de antes (`old`), con el motor con que se disenaron.
const OLD_MODEL = 'eleven_multilingual_v2'
const OLD_SETTINGS = { ...SETTINGS, style: 0.3 }
// El volumen de todas (LUFS) y el techo del pico (-1,5 dB).
const LEVEL = -17.4
const CEILING = 0.84
const LIMIT = 25000

const NAMES = [
  ...Object.values(NPC_VOICES).map(({ name }) => name),
  ...['Runa', 'Nox', 'Hyperborea', 'Thule', 'Ultima', 'Babel', 'Colossus']
]

// Uno que esta y no se entiende corta todo: tomarlo por vacio seria pagar de nuevo lo grabado.
const readJson = (file, fallback) => {
  if (!fs.existsSync(file)) return fallback
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`${path.relative(ROOT, file)} no se entiende: ${error.message}`)
  }
}
const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Un pedido con reintentos solo si la API esta ocupada (429, que no se cobra). Los errores
// no muestran la clave.
async function call(key, route, body, binary = false) {
  const form = body instanceof FormData
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + route, {
      method: 'POST',
      headers: {
        'xi-api-key': key,
        ...(form ? {} : { 'Content-Type': 'application/json' }),
        Accept: binary ? 'audio/mpeg' : 'application/json'
      },
      body: form ? body : JSON.stringify(body)
    })
    if (res.ok) return binary ? Buffer.from(await res.arrayBuffer()) : res.json()
    if (res.status === 429 && attempt < 6) {
      await sleep(1500 * (attempt + 1))
      continue
    }
    let detail = ''
    try {
      detail = JSON.stringify((await res.json()).detail || '').slice(0, 300)
    } catch {
      // Sin cuerpo legible.
    }
    throw new Error(`ElevenLabs ${route.split('?')[0]}: ${res.status} ${detail}`)
  }
}

async function voiceFor(key, id, voices) {
  const npc = NPC_VOICES[id]
  if (npc.voice) return npc.voice
  if (voices[id] && voices[id].voice_id) return voices[id].voice_id
  if (npc.old) throw new Error(`${id}: falta su voz en voces.json`)
  console.log(`  disenando la voz de ${id}...`)
  const designed = await call(key, '/v1/text-to-voice/design', {
    voice_description: npc.brief,
    model_id: DESIGN_MODEL,
    text: npcSample(id)
  })
  const preview = designed.previews && designed.previews[0]
  if (!preview || !preview.generated_voice_id) throw new Error(`sin muestras para ${id}`)
  const saved = await call(key, '/v1/text-to-voice', {
    voice_name: `Runa NPC ${npc.name}`,
    voice_description: npc.brief,
    generated_voice_id: preview.generated_voice_id
  })
  voices[id] = { voice_id: saved.voice_id, name: npc.name, description: npc.brief }
  writeJson(path.join(OUT, 'voces.json'), voices)
  return saved.voice_id
}

const ffmpeg = (args, options) => run('ffmpeg', args, { maxBuffer: 1 << 26, ...options })

// Los tramos con sonido de una toma.
async function stretches(file) {
  const rate = 16000
  const shape = ['-ac', '1', '-ar', String(rate), '-f', 's16le', '-']
  const quiet = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', file]
  const { stdout } = await ffmpeg([...quiet, ...shape], { encoding: 'buffer' })
  const pcm = new Int16Array(Uint8Array.from(stdout).buffer, 0, stdout.length >> 1)
  return soundStretches(pcm, rate)
}

// Lo que se oye en una toma desde que empieza la frase (`at`), y cuanto dura hablando.
async function listen(key, audio, text, file) {
  const form = new FormData()
  form.set('model_id', EARS)
  form.set('language_code', 'en')
  form.set('tag_audio_events', 'true')
  form.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'toma.mp3')
  const { words = [] } = await call(key, '/v1/speech-to-text', form)
  fs.writeFileSync(file, audio)
  const all = words.filter((one) => one.type === 'word')
  const { at, word } = startOf(text, all, await stretches(file))
  const said = all.slice(word)
  return {
    at,
    text: said.map((one) => one.text).join(' '),
    seconds: said.length ? said[said.length - 1].end - said[0].start : 0,
    events: words.filter((one) => one.type === 'audio_event' && one.end > at).map((one) => one.text)
  }
}

// Un filtro sobre `from` que deja `to`, y de paso mide como quedo (LUFS).
async function render(from, filter, coder, to) {
  const graph = `[0:a]${filter},asplit[out][ear];[ear]ebur128=peak=true[ear2]`
  const open = ['-hide_banner', '-nostdin', '-nostats', '-y', '-i', from, '-filter_complex', graph]
  const shape = ['-map', '[out]', '-map_metadata', '-1', '-ac', '1', '-ar', String(RATE)]
  const ear = ['-map', '[ear2]', '-f', 'null', '-']
  return parseLoudness((await ffmpeg([...open, ...shape, ...coder, to, ...ear])).stderr).I
}

// Desde que empieza la frase, sin silencio en las puntas y al volumen de todas, en mono.
async function finish(raw, at, file, dir) {
  const cut = path.join(dir, 'corte.wav')
  const done = path.join(dir, 'lista.mp3')
  const quiet = (kept) =>
    `silenceremove=start_periods=1:start_threshold=-50dB:start_silence=${kept}`
  const both = `atrim=start=${at.toFixed(3)},asetpts=PTS-STARTPTS,${quiet(0.06)},areverse,${quiet(0.15)},areverse`
  let gain = LEVEL - (await render(raw, both, [], cut))
  // El techo se come algo de una voz con muchos picos: se mide lo que salio y se corrige.
  for (let pass = 0; pass < 3; pass++) {
    const level = `volume=${gain.toFixed(2)}dB,alimiter=limit=${CEILING}:attack=2:release=60:level=disabled`
    const short =
      LEVEL - (await render(cut, level, ['-c:a', 'libmp3lame', '-b:a', `${KBPS}k`], done))
    if (Math.abs(short) < 0.5) break
    gain += short
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.copyFileSync(done, file)
}

// Los retratos que hay (Rosebud): la caja de dialogo no pide los que faltan.
function portraits() {
  if (!fs.existsSync(FACES)) return []
  return fs
    .readdirSync(FACES)
    .filter((name) => /^[a-z-]+\.webp$/.test(name))
    .map((name) => name.slice(0, -'.webp'.length))
    .sort()
}

// Cambia si cambia alguno de esos mp3.
function versionOf(files) {
  const hash = createHash('sha256')
  for (const file of [...files].sort()) hash.update(fs.readFileSync(path.join(OUT, file)))
  return hash.digest('hex').slice(0, 8)
}

function saveManifest(lines) {
  const format = `mp3_${RATE}_${KBPS}`
  const said = npcManifest(lines, versionOf)
  writeJson(path.join(OUT, 'manifest.json'), {
    version: 1,
    lang: 'en',
    model: MODEL,
    format,
    ...said,
    faces: portraits()
  })
}

// Los mp3 que ya no dice nadie.
function dropOld(lines) {
  const used = new Set(lines.map(({ file }) => file))
  for (const id of Object.keys(NPC_VOICES)) {
    const dir = path.join(OUT, id, 'en')
    if (!fs.existsSync(dir)) continue
    for (const name of fs.readdirSync(dir)) {
      if (!/^\d+\.mp3$/.test(name) || used.has(`${id}/en/${name}`)) continue
      fs.unlinkSync(path.join(dir, name))
      console.log(`  ya no se dice: ${id}/en/${name}`)
    }
  }
}

async function main() {
  const before = readJson(path.join(OUT, 'manifest.json'), {})
  const lines = npcFiles(before)
  const names = [...Object.keys(NPC_VOICES), 'todos', ...lines.map(({ file }) => file)]
  const odd = [...ONLY.filter((id) => !NPC_VOICES[id]), ...REDO.filter((id) => !names.includes(id))]
  if (odd.length) throw new Error(`No se quien es: ${odd.join(', ')}`)
  const known = new Set(
    [before.lines || {}, ...Object.values(before.own || {})].flatMap((texts) =>
      Object.values(texts)
    )
  )
  // Grabada es la que esta en el manifiesto: un mp3 suelto no se sabe que dice.
  const recorded = (line) => known.has(line.file) && fs.existsSync(path.join(OUT, line.file))
  const wanted = ({ id }) => !ONLY.length || ONLY.includes(id)
  const again = ({ id, file }) => [id, file, 'todos'].some((name) => REDO.includes(name))
  const todo = lines.filter((line) => wanted(line) && (again(line) || !recorded(line)))
  const ttsChars = todo.reduce((sum, line) => sum + line.text.length, 0)
  const voices = readJson(path.join(OUT, 'voces.json'), {})
  const designIds = [...new Set(todo.map((line) => line.id))].filter(
    (id) => !NPC_VOICES[id].voice && !voices[id]
  )
  const designChars = designIds.reduce((sum, id) => sum + npcSample(id).length, 0)
  console.log(
    `${todo.length} frases (${ttsChars} letras por toma) y ${designIds.length} voces nuevas (~${designChars} letras de muestra).`
  )
  if (ttsChars + designChars > LIMIT) throw new Error(`Pasa el tope de ${LIMIT} letras`)
  if (!YES) return console.log('Sin --yes no se gasta nada.')

  const kept = new Set(lines.filter(recorded).map(({ file }) => file))
  const save = () => saveManifest(lines.filter(({ file }) => kept.has(file)))
  const check = []
  let failed = []
  // Sin nada pendiente no hace falta la clave: solo se rehace el manifiesto.
  if (todo.length) {
    const key = readKey(option('env', ''))
    const oldKey = todo.some(({ id }) => NPC_VOICES[id].old) ? readKey(OLD_ENV) : ''
    await ffmpeg(['-version'])
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'runa-voces-'))
    const record = async (line, voice) => {
      const route = `/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=${ASKED}`
      const { old, settings } = NPC_VOICES[line.id]
      const body = {
        text: aloud(line.text),
        model_id: old ? OLD_MODEL : MODEL,
        voice_settings: { ...(old ? OLD_SETTINGS : SETTINGS), ...settings }
      }
      const dir = fs.mkdtempSync(path.join(temp, 't-'))
      let best = null
      for (let take = 1; take <= TAKES && (!best || best.bad > 0); take++) {
        try {
          const audio = await call(old ? oldKey : key, route, body, true)
          const raw = path.join(dir, `toma-${take}.mp3`)
          const heard = await listen(key, audio, line.text, raw)
          const bad = faults(line.text, heard, NAMES)
          if (!best || bad < best.bad) best = { raw, heard, bad, take }
        } catch (error) {
          // Ya hay una toma pagada: sirve esa.
          if (!best) throw error
          break
        }
      }
      await finish(best.raw, best.heard.at, path.join(OUT, line.file), dir)
      kept.add(line.file)
      save()
      if (best.bad > 0) check.push({ line, heard: best.heard })
      console.log(`  ${line.file}${best.take > 1 ? ` (toma ${best.take})` : ''}`)
    }
    failed = await recordLines(todo, (id) => voiceFor(key, id, voices), record, 6)
    fs.rmSync(temp, { recursive: true, force: true })
  }
  save()
  dropOld(lines)
  console.log('Listo: assets/voces-npc/manifest.json')
  if (check.length) console.log(`\nPara escuchar (${check.length}):`)
  for (const { line, heard } of check) {
    console.log(
      `  ${line.file}\n    dice: ${line.text}\n    oido: ${heard.text} ${heard.events.join(' ')}`
    )
  }
  for (const { line, error } of failed) console.error(`  ${line.file}: ${error.message}`)
  if (failed.length) {
    // Una que se queria regrabar sigue con el mp3 de antes: --yes solo no la vuelve a pedir.
    const same = failed.map(({ line }) => line.file).filter((file) => kept.has(file))
    const missing = failed.length - same.length
    if (missing) console.error(`Faltan ${missing} frases: con --yes otra vez se piden solo esas.`)
    if (same.length) console.error(`Quedaron como estaban: --yes --redo ${same.join(',')}`)
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
