#!/usr/bin/env node
// Genera los efectos de sonido de la pagina 2.5D con ElevenLabs (POST
// /v1/sound-generation): los golpes, la guardia, los pasos, el viento y unos de
// la interfaz, con los pedidos de SFX en scripts/tripo-sonido.mjs. Corre en la
// compu de quien los genera, nunca en la pagina: la clave no sale de aca.
//
//   node scripts/generar-sfx.mjs                         cuenta y estima, no gasta
//   node scripts/generar-sfx.mjs --yes                   genera lo que falta
//   node scripts/generar-sfx.mjs --yes --budget 900      sin pasar de 900 creditos
//   node scripts/generar-sfx.mjs --yes --only swing,hit_blade
//   node scripts/generar-sfx.mjs --tune swing,hit_blade  los recorta y nivela otra vez
//
// La clave se lee de ~/.config/elevenlabs/.env (ELEVENLABS_API_KEY=...) o de
// --env <archivo>. No se imprime nunca.
//
// Escribe assets/sfx/<id>.mp3 y assets/sfx/manifest.json (que mp3 hay, de que
// sonido, con que pedido, cuantos segundos y su version). Un mp3 que ya existe no se vuelve
// a pedir. Un pedido que falla corta todo: no se reintenta a ciegas (cada
// intento se cobra). Antes y despues dice los creditos de la cuenta.
//
// Los golpes llegan con silencio adelante (sonarian despues del golpe) y cada uno a su
// volumen: ffmpeg les saca lo que sobra y los empareja (tune). Uno que llega casi mudo
// no se arregla subiendolo: se borra y se pide de nuevo con otro pedido. Sin ffmpeg en
// el PATH no se pide nada.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SFX, SFX_CREDITS_PER_SECOND } from './tripo-sonido.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'assets', 'sfx')
const API = 'https://api.elevenlabs.io'
const argv = process.argv.slice(2)
const option = (name, fallback) => {
  const at = argv.indexOf('--' + name)
  return at === -1 ? fallback : argv[at + 1]
}
const flag = (name) => argv.includes('--' + name)

const YES = flag('yes')
const ONLY = option('only', null)
const TUNE = option('tune', null)
const BUDGET = Number(option('budget', Infinity))
const MODEL = option('model', 'eleven_text_to_sound_v3')
const FORMAT = option('format', 'mp3_44100_128')
const INFLUENCE = Number(option('influence', 0.5))
const ENV = option('env', path.join(os.homedir(), '.config', 'elevenlabs', '.env'))

function fail(message) {
  console.error(message)
  process.exit(1)
}

// La clave del .env, sin mostrarla. Solo ELEVENLABS_API_KEY.
function readKey() {
  if (!fs.existsSync(ENV)) {
    fail(`No encontre ${ENV}.\nCrealo con una linea ELEVENLABS_API_KEY=...`)
  }
  const text = fs.readFileSync(ENV, 'utf8').replace(/^ï»¿/, '')
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line.startsWith('ELEVENLABS_API_KEY')) continue
    const value = line
      .slice(line.indexOf('=') + 1)
      .trim()
      .replace(/^["']|["']$/g, '')
    if (line.includes('=') && value) return value
  }
  fail(`${ENV} no tiene ELEVENLABS_API_KEY=... (o esta vacia).`)
}

// Un pedido a la API, una sola vez. Los errores dicen el codigo y el detalle
// del servidor, nunca la clave.
async function call(key, method, route, body, binary = false) {
  const res = await fetch(API + route, {
    method,
    headers: {
      'xi-api-key': key,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      Accept: binary ? 'audio/mpeg' : 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  })
  if (res.ok) return binary ? Buffer.from(await res.arrayBuffer()) : res.json()
  let detail = ''
  try {
    detail = JSON.stringify((await res.json()).detail || '').slice(0, 400)
  } catch {
    // Sin cuerpo legible.
  }
  if (res.status === 401) throw new Error('ElevenLabs rechazo la clave (401). Revisa el .env.')
  throw new Error(`ElevenLabs ${method} ${route.split('?')[0]}: ${res.status} ${detail}`)
}

async function credits(key) {
  const sub = await call(key, 'GET', '/v1/user/subscription')
  return { used: sub.character_count, limit: sub.character_limit }
}

// El volumen de los 200 ms mas fuertes de cada clase, en dB. Lo demas solo se recorta.
const LEVEL = { hit: -16, whiff: -18, block: -17, hurt: -15 }
const FAINT = -24
const RATE = 44100

function ffmpeg(args) {
  try {
    return execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 26 })
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    throw new Error('Falta ffmpeg en el PATH: recorta y nivela los mp3.')
  }
}

// Donde empieza a oirse, donde esta el pico y que tan fuerte es.
function hear(file) {
  const raw = ffmpeg(['-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'])
  const wave = new Int16Array(raw.buffer, raw.byteOffset, raw.length >> 1)
  let top = 0
  wave.forEach((v, i) => {
    if (Math.abs(v) > Math.abs(wave[top])) top = i
  })
  const peak = Math.max(1, Math.abs(wave[top]))
  const onset = wave.findIndex((v) => Math.abs(v) > peak / 10)
  const span = Math.min(wave.length, RATE / 5)
  let power = 0
  let most = 0
  for (let i = 0; i < wave.length; i++) {
    power += wave[i] ** 2 - (i >= span ? wave[i - span] ** 2 : 0)
    most = Math.max(most, power)
  }
  const dB = (value) => 20 * Math.log10(Math.max(1e-6, value / 32768))
  return {
    onset: Math.max(0, onset) / RATE,
    top: top / RATE,
    peak: dB(peak),
    loud: dB(Math.sqrt(most / span)),
    lasts: wave.length / RATE
  }
}

// Un golpe suena apenas arranca. Lo que corta el aire crece, y tiene que estar en lo
// mas alto cuando el arma llega: una decima despues de empezar (la pagina lo larga ahi).
function tune(item) {
  if (item.kind === 'ambience') return
  const file = path.join(OUT, item.id + '.mp3')
  const { onset, top, peak, loud, lasts } = hear(file)
  if (peak < FAINT) return console.log(`  ${item.id}: llego casi mudo (${peak.toFixed(0)} dB)`)
  const lead = Math.max(onset - 0.01, item.kind === 'whiff' ? top - 0.1 : 0)
  const start = lead < 0.02 ? 0 : lead
  const want = LEVEL[item.kind] ? LEVEL[item.kind] - loud : 0
  const gain = Math.max(-12, Math.min(want, 4 - peak))
  const end = lasts - start
  const filters = [
    `atrim=start=${start.toFixed(4)}`,
    'asetpts=PTS-STARTPTS',
    ...(start ? ['afade=t=in:d=0.006'] : []),
    `afade=t=out:st=${(end - 0.04).toFixed(4)}:d=0.04`,
    `volume=${gain.toFixed(2)}dB`,
    'alimiter=limit=0.89:level=false:attack=1:release=40'
  ]
  const made = file + '.tmp.mp3'
  ffmpeg(['-i', file, '-af', filters.join(','), '-ar', String(RATE), '-b:a', '128k', made])
  fs.renameSync(made, file)
  console.log(`  ${item.id}: ${Math.round(start * 1000)} ms menos, ${gain.toFixed(1)} dB`)
}

const cost = (item) => Math.ceil(item.seconds * SFX_CREDITS_PER_SECOND)

function manifestOf() {
  const sfx = {}
  for (const item of SFX) {
    const file = path.join(OUT, item.id + '.mp3')
    if (!fs.existsSync(file)) continue
    sfx[item.id] = {
      file: item.id + '.mp3',
      v: createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8),
      kind: item.kind,
      ...(item.for ? { for: item.for } : {}),
      prompt: item.prompt,
      seconds: item.seconds,
      ...(item.loop ? { loop: true } : {})
    }
  }
  return { model: MODEL, sfx }
}

function writeManifest() {
  if (!fs.existsSync(OUT)) return
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifestOf(), null, 2) + '\n')
}

async function main() {
  // Antes de gastar: sin ffmpeg el mp3 quedaria pago y sin recortar.
  if (YES || TUNE) ffmpeg(['-version'])
  if (TUNE) {
    const ids = TUNE.split(',')
    for (const id of ids) {
      if (!SFX.some((item) => item.id === id)) fail(`No hay ningun efecto ${id}.`)
    }
    for (const item of SFX) if (ids.includes(item.id)) tune(item)
    writeManifest()
    return
  }
  const only = ONLY ? new Set(ONLY.split(',')) : null
  const todo = SFX.filter(
    (item) => (!only || only.has(item.id)) && !fs.existsSync(path.join(OUT, item.id + '.mp3'))
  )
  const total = todo.reduce((sum, item) => sum + cost(item), 0)
  console.log(`Efectos por generar: ${todo.length}, unos ${total} creditos.`)
  for (const item of todo) console.log(`  ${item.id} (${item.seconds} s, ~${cost(item)})`)
  if (!YES || !todo.length) {
    if (todo.length) console.log('Para generarlos: --yes (y --budget N para un tope).')
    // Por si una corrida anterior se corto antes de anotar sus mp3.
    if (YES) writeManifest()
    return
  }
  const key = readKey()
  const before = await credits(key)
  console.log(`Creditos: ${before.limit - before.used} de ${before.limit}.`)
  fs.mkdirSync(OUT, { recursive: true })
  let spent = 0
  for (const item of todo) {
    if (spent + cost(item) > BUDGET) {
      console.log(`Tope de ${BUDGET} creditos: ${item.id} y lo que sigue quedan sin pedir.`)
      break
    }
    const audio = await call(
      key,
      'POST',
      `/v1/sound-generation?output_format=${FORMAT}`,
      {
        text: item.prompt,
        duration_seconds: item.seconds,
        prompt_influence: INFLUENCE,
        model_id: MODEL,
        ...(item.loop ? { loop: true } : {})
      },
      true
    )
    fs.writeFileSync(path.join(OUT, item.id + '.mp3'), audio)
    tune(item)
    writeManifest()
    spent += cost(item)
    console.log(`  ${item.id}: ${Math.round(audio.length / 1024)} KB`)
  }
  const after = await credits(key)
  console.log(
    `Creditos: ${after.limit - after.used} de ${after.limit} (se gastaron ${after.used - before.used}).`
  )
}

main().catch((error) => {
  if (YES || TUNE) writeManifest()
  fail(error.message)
})
