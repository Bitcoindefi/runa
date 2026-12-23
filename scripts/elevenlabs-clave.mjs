// La clave de ElevenLabs para los generadores. Nunca se imprime ni va a la pagina.
//
// Se busca en este orden, y gana la primera que haya:
//   1. --env <archivo>
//   2. la variable de entorno ELEVENLABS_API_KEY
//   3. .env en la raiz del repositorio, o en la de la copia principal si esto es otro
//      worktree (Git ignora los .env). Lo escribe:
//      npx -y @elevenlabs/cli@latest onboard init
//   4. ~/.config/elevenlabs/.env, la cuenta de antes

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const NAME = 'ELEVENLABS_API_KEY'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export const OLD_ENV = path.join(os.homedir(), '.config', 'elevenlabs', '.env')

function mainCopy() {
  try {
    const args = ['rev-parse', '--path-format=absolute', '--git-common-dir']
    const dir = execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' }).trim()
    return path.basename(dir) === '.git' ? path.dirname(dir) : ROOT
  } catch {
    return ROOT
  }
}

function keyIn(file) {
  if (!fs.existsSync(file)) return ''
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  for (const raw of text.split(/\r?\n/)) {
    const [name, ...rest] = raw.trim().split('=')
    if (name.replace(/^export\s+/, '').trim() !== NAME) continue
    const value = rest
      .join('=')
      .trim()
      .replace(/^["']|["']$/g, '')
    if (value) return value
  }
  return ''
}

/** @param {string} [file] - lo de --env: si viene, no se mira en otro lado */
export function readKey(file) {
  if (!file && process.env[NAME]) return process.env[NAME]
  const places = file
    ? [file]
    : [...new Set([ROOT, mainCopy()])].map((dir) => path.join(dir, '.env')).concat(OLD_ENV)
  for (const place of places) {
    const key = keyIn(place)
    if (key) return key
  }
  throw new Error(`No encontre ${NAME}=... en:\n  ${places.join('\n  ')}`)
}
