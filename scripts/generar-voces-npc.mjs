#!/usr/bin/env node
// Genera las voces de los NPC con ElevenLabs: una voz por NPC (Voice Design, o una
// ya hecha si trae `voice`) y un mp3 por frase (Text to Speech), con los datos de
// scripts/tripo-voces-npc.mjs.
// Corre en la compu de quien lo genera; la clave nunca sale de aca.
//
//   node scripts/generar-voces-npc.mjs            cuenta letras, no gasta
//   node scripts/generar-voces-npc.mjs --yes      genera lo que falta
//
// Escribe assets/voces-npc/voces.json (id de cada voz disenada),
// assets/voces-npc/<id>/en/<n>.mp3 y assets/voces-npc/manifest.json (en lines,
// texto exacto en ingles -> mp3; en own, lo que dicen varios, por NPC; en faces,
// los retratos de assets/retratos-npc). Un mp3 que ya existe no se vuelve a pedir,
// salvo que haya cambiado su texto. Con --yes y nada pendiente solo rehace el
// manifiesto, sin gastar.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NPC_VOICES, allNpcLines, npcManifest, npcSample, recordLines } from './tripo-voces-npc.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'assets', 'voces-npc')
const FACES = path.join(ROOT, 'assets', 'retratos-npc')
const API = 'https://api.elevenlabs.io'
const YES = process.argv.includes('--yes')
const MODEL = 'eleven_multilingual_v2'
const DESIGN_MODEL = 'eleven_multilingual_ttv_v2'
const FORMAT = 'mp3_22050_32'
const SETTINGS = { stability: 0.5, similarity_boost: 0.75, style: 0.3 }
const ENV = path.join(os.homedir(), '.config', 'elevenlabs', '.env')
const LIMIT = 25000

function readKey() {
  const text = fs.readFileSync(ENV, 'utf8').replace(/^﻿/, '')
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line.startsWith('ELEVENLABS_API_KEY') || !line.includes('=')) continue
    const value = line
      .slice(line.indexOf('=') + 1)
      .trim()
      .replace(/^["']|["']$/g, '')
    if (value) return value
  }
  throw new Error('Falta ELEVENLABS_API_KEY en el .env')
}

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}
const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Un pedido con reintentos si la API esta ocupada; los errores no muestran la clave.
async function call(key, route, body, binary = false) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + route, {
      method: 'POST',
      headers: {
        'xi-api-key': key,
        'Content-Type': 'application/json',
        Accept: binary ? 'audio/mpeg' : 'application/json'
      },
      body: JSON.stringify(body)
    })
    if (res.ok) return binary ? Buffer.from(await res.arrayBuffer()) : res.json()
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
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
    generated_voice_id: preview.generated_voice_id,
    labels: { game: 'runa', npc: id }
  })
  voices[id] = { voice_id: saved.voice_id, name: npc.name, description: npc.brief }
  writeJson(path.join(OUT, 'voces.json'), voices)
  return saved.voice_id
}

const recorded = (line) => fs.existsSync(path.join(OUT, line.file))

// Lo que dice cada mp3 segun el ultimo manifiesto: archivo -> texto.
function spokenTexts() {
  const { lines = {}, own = {} } = readJson(path.join(OUT, 'manifest.json'), {})
  const all = [lines, ...Object.values(own)].flatMap((texts) => Object.entries(texts))
  return new Map(all.map(([text, file]) => [file, text]))
}

// Un mp3 con el texto viejo (fallo al rehacerlo) queda anotado con lo que dice.
function buildManifest(spoken) {
  const here = allNpcLines()
    .filter(recorded)
    .map((line) => ({ ...line, text: spoken.get(line.file) || line.text }))
  // Los retratos que hay (Rosebud): la caja de dialogo no pide los que faltan.
  const faces = fs.existsSync(FACES)
    ? fs
        .readdirSync(FACES)
        .filter((name) => /^[a-z-]+\.webp$/.test(name))
        .map((name) => name.slice(0, -'.webp'.length))
        .sort()
    : []
  return { version: 1, lang: 'en', model: MODEL, format: FORMAT, ...npcManifest(here), faces }
}

async function main() {
  const spoken = spokenTexts()
  const changed = (line) => spoken.has(line.file) && spoken.get(line.file) !== line.text
  const todo = allNpcLines().filter((line) => !recorded(line) || changed(line))
  const ttsChars = todo.reduce((sum, line) => sum + line.text.length, 0)
  const voices = readJson(path.join(OUT, 'voces.json'), {})
  const ids = [...new Set(todo.map((line) => line.id))]
  const designIds = ids.filter((id) => !NPC_VOICES[id].voice && !voices[id])
  const designChars = designIds.reduce((sum, id) => sum + npcSample(id).length, 0)
  console.log(
    `${todo.length} frases (${ttsChars} letras) y ${designIds.length} voces nuevas (~${designChars} letras de muestra).`
  )
  if (ttsChars + designChars > LIMIT) throw new Error(`Pasa el tope de ${LIMIT} letras`)
  if (!YES) return console.log('Sin --yes no se gasta nada.')
  // Sin nada pendiente no hace falta la clave: solo se rehace el manifiesto.
  const key = todo.length ? readKey() : null
  const record = async (line, voice) => {
    const audio = await call(
      key,
      `/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=${FORMAT}`,
      {
        text: line.text,
        model_id: MODEL,
        voice_settings: { ...SETTINGS, ...NPC_VOICES[line.id].settings }
      },
      true
    )
    const file = path.join(OUT, line.file)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, audio)
    spoken.set(line.file, line.text)
    console.log(`  ${line.file}`)
  }
  const failed = await recordLines(todo, (id) => voiceFor(key, id, voices), record)
  for (const { line, error } of failed) console.error(`  ${line.file}: ${error.message}`)
  writeJson(path.join(OUT, 'manifest.json'), buildManifest(spoken))
  console.log('Listo: assets/voces-npc/manifest.json')
  if (failed.length) {
    console.error(`Faltan ${failed.length} frases: con --yes otra vez se piden solo esas.`)
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
