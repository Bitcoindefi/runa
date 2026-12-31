'use strict'

const fs = require('bare-fs')
const path = require('bare-path')
const { SAVE_VERSION } = require('./shop.js')
const { validarCuerpo } = require('./cuerpos.js')

const SLOT_COUNT = 3
const SAVE_FORMAT = 1

class SaveSlotError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SaveSlotError'
  }
}

// Otra pestana (u otra ventana del juego) escribio la ranura despues de que esta
// la leyo o la guardo por ultima vez. Guardar ahora borraria lo que hizo la otra.
class SaveConflictError extends SaveSlotError {
  constructor(slot) {
    super(`la ranura ${slot} se guardo desde otra pestana`)
    this.name = 'SaveConflictError'
    this.code = 'ESAVECONFLICT'
    this.slot = slot
  }
}

function slotNumber(value) {
  const slot = Math.floor(Number(value))
  if (slot < 1 || slot > SLOT_COUNT) {
    throw new SaveSlotError(`la ranura ${value} no existe`)
  }
  return slot
}

function slotPath(dir, slot) {
  return path.join(dir, `slot-${slotNumber(slot)}.json`)
}

// La copia de lo ultimo que escribio este build en cada ranura. Un build sin
// revision (la pagina v5 abierta en otra pestana, la terminal de otra copia del
// repo) no la conoce y no la toca: es lo que permite notar al cargar que la
// ranura la escribio otro.
function backupPath(dir, slot) {
  return path.join(dir, `slot-${slotNumber(slot)}.last.json`)
}

// Donde queda la ficha que pierde cuando la ranura y la copia no coinciden: nada
// de lo que hay en disco se tira sin dejarlo aparte.
function asidePath(dir, slot) {
  return path.join(dir, `slot-${slotNumber(slot)}.prev.json`)
}

function keepAside(dir, slot, text) {
  if (text === null || text === undefined) return
  try {
    fs.writeFileSync(asidePath(dir, slot), text, 'utf8')
  } catch {}
}

function isMissing(err) {
  return !!err && (err.code === 'ENOENT' || String(err.message || '').includes('ENOENT'))
}

function validate(raw) {
  if (!raw || typeof raw !== 'object') throw new SaveSlotError('el guardado no se entiende')

  const format = Math.floor(Number(raw.format) || 0)
  if (format > SAVE_FORMAT) {
    throw new SaveSlotError(
      `el guardado usa el formato ${format} y este juego llega hasta ${SAVE_FORMAT}`
    )
  }
  if (format !== SAVE_FORMAT || !raw.player || typeof raw.player !== 'object') {
    throw new SaveSlotError('el guardado esta incompleto')
  }

  return raw
}

function descriptor(slot, data) {
  const summary = (data && data.summary) || {}
  const location = (data && data.location) || {}
  // Una ficha de un build mas nuevo no se puede abrir (shop.js migrate la
  // rechaza): el menu la muestra aparte y no la ofrece para seguir ni reemplazar.
  const version = Math.floor(Number(data && data.player && data.player.version) || 0)
  return {
    slot,
    empty: false,
    corrupt: false,
    name: String((data && data.name) || 'viajero'),
    realm: String(summary.realm || (data && data.realm) || 'runa'),
    cuerpo: validarCuerpo(summary.cuerpo),
    level: Math.max(1, Math.floor(Number(summary.level) || 1)),
    pvp: {
      wins: Math.max(0, Math.floor(Number(summary.pvp && summary.pvp.wins) || 0)),
      losses: Math.max(0, Math.floor(Number(summary.pvp && summary.pvp.losses) || 0))
    },
    place: String(summary.place || location.place || location.kind || 'ciudad'),
    savedAt: String((data && data.savedAt) || ''),
    newer: version > SAVE_VERSION,
    version,
    restored: !!(data && data.restored),
    overwritten: !!(data && data.overwritten)
  }
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

function revisionOf(data) {
  return Math.max(0, Math.floor(Number(data && data.revision) || 0))
}

function versionOf(data) {
  return Math.floor(Number(data && data.player && data.player.version) || 0)
}

// Quien juega la ficha: el heroId que pone cada partida nueva y el nombre, para
// las fichas de antes del heroId (y las de la pagina v5, que no lo conoce).
function heroOf(data) {
  return {
    id: String((data && data.heroId) || ''),
    name: String((data && data.name) || '')
  }
}

// Dos fichas son del mismo heroe si tienen el mismo heroId; si a alguna le
// falta, se comparan los nombres.
function sameHero(a, b) {
  if (a.id && b.id) return a.id === b.id
  return a.name === b.name
}

function parseSave(text) {
  if (text === null) return null
  try {
    return validate(JSON.parse(text))
  } catch {
    return null
  }
}

/**
 * Las ranuras en una carpeta (en la pagina, localStorage por bare-fs).
 *
 * Dos pestanas del mismo origen comparten las ranuras y cada una autoguarda en
 * cada tecla. Para que una no pise a la otra, la tienda recuerda el texto exacto
 * que leyo (load con claim) o escribio en cada ranura, y antes de escribir la
 * relee: si cambio, la escribio otro y save() tira SaveConflictError en vez de
 * pisarla. Una ranura que esta tienda nunca abrio (una partida nueva) se escribe
 * sin preguntar: elegirla ya es decidir reemplazarla.
 *
 * localStorage no tiene cerrojo entre pestanas, y una que estuvo congelada en
 * segundo plano puede leerlo atrasado y guardar encima sin notarlo. Esa
 * escritura sale con una `revision` que no pasa la ultima de quien si estaba al
 * dia: esa no cuenta como conflicto, se guarda encima, y la atrasada se entera
 * por el evento storage (tripo-juego.js) y deja de guardar.
 *
 * Una escritura que parece atrasada pero trae otro heroe (una partida nueva en
 * otra pestana despues de borrar los datos del sitio, que reinicia la revision)
 * tampoco se pisa: es conflicto. Cada partida nueva lleva un `heroId` propio,
 * asi que una con el mismo nombre tambien cuenta como otro heroe.
 *
 * El limite: un build sin revision (la pagina v5 publicada, o la terminal de
 * otra copia del repo, que comparte %APPDATA%/runa/saves) no relee nada y pisa
 * lo que encuentre, y desde aca no se lo puede frenar. Lo que si se puede es
 * notarlo despues: cada guardado de este build lleva un `revision` y deja una
 * copia en slot-N.last.json. Si al cargar la ranura trae una ficha sin
 * `revision` y la copia existe, la escribio otro build:
 *  - con una ficha del mismo heroe y de version menor que la copia, es una
 *    pestana vieja que guardo su estado de antes: se carga la copia (`restored`);
 *  - con la misma version o una mayor, lo suyo es lo ultimo que se jugo: se
 *    sigue desde ahi y solo se avisa (`overwritten`);
 *  - con otro heroe, la otra copia empezo una partida nueva en la ranura: es
 *    lo ultimo que se jugo y se sigue desde ahi (`overwritten.newHero`).
 * En los dos casos, al reclamar la ranura, la ficha que pierde queda en
 * slot-N.prev.json.
 */
class SaveStore {
  constructor(dir) {
    if (!dir) throw new SaveSlotError('falta el directorio de partidas')
    this.dir = String(dir)
    // ranura -> { text, revision } de la ranura la ultima vez que esta tienda
    // la leyo o la escribio.
    this.known = new Map()
  }

  /**
   * Olvidar lo que se sabia de una ranura: la proxima escritura la reemplaza
   * aunque otro la haya cambiado (una partida nueva elegida a proposito).
   * @param {number} slot
   */
  forget(slot) {
    this.known.delete(slotNumber(slot))
  }

  ensure() {
    fs.mkdirSync(this.dir, { recursive: true })
  }

  list() {
    const slots = []
    for (let slot = 1; slot <= SLOT_COUNT; slot++) {
      try {
        slots.push(descriptor(slot, this.load(slot)))
      } catch (err) {
        if (isMissing(err)) {
          slots.push({ slot, empty: true, corrupt: false })
        } else {
          slots.push({
            slot,
            empty: false,
            corrupt: true,
            name: 'GUARDADO DANADO',
            level: 1,
            place: 'usa N para reemplazarlo',
            error: String(err && err.message ? err.message : err)
          })
        }
      }
    }
    return slots
  }

  /**
   * Una ranura, ya validada. Si un build sin revision la escribio despues de lo
   * ultimo que escribio este, la marca con `overwritten`, o devuelve la copia
   * marcada con `restored` si lo que escribio es de una version anterior.
   *
   * @param {number} slot
   * @param {object} [opts]
   * @param {boolean} [opts.claim] - la partida se va a jugar desde esta tienda:
   *   lo que hay ahora en la ranura es lo que sus guardados pueden reemplazar
   * @returns {object}
   */
  load(slot, opts = {}) {
    const number = slotNumber(slot)
    const text = this.read(number)
    const data = this.parse(number, text)
    if (opts.claim) {
      this.known.set(number, { text, revision: revisionOf(data), hero: heroOf(data) })
    }
    if (data.revision !== undefined) return data

    const backupText = readText(backupPath(this.dir, number))
    const backup = parseSave(backupText)
    if (!backup || revisionOf(backup) <= 0) return data

    const theirs = { version: versionOf(data), savedAt: String(data.savedAt || '') }
    // Otro heroe no es un estado viejo de este: es una partida nueva que otra
    // copia del juego empezo en la ranura, y esa no se tapa con la copia.
    const another = !sameHero(heroOf(data), heroOf(backup))
    if (!another && theirs.version < versionOf(backup)) {
      if (opts.claim) keepAside(this.dir, number, text)
      return { ...backup, restored: theirs }
    }
    if (opts.claim) keepAside(this.dir, number, backupText)
    const overwritten = { savedAt: String(backup.savedAt || '') }
    if (another) overwritten.newHero = true
    return { ...data, overwritten }
  }

  read(slot) {
    const file = slotPath(this.dir, slot)
    let text = ''
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch (err) {
      if (isMissing(err)) throw err
      throw new SaveSlotError(`no se pudo leer la ranura ${slotNumber(slot)}`)
    }
    return text
  }

  parse(slot, text) {
    try {
      return validate(JSON.parse(text))
    } catch (err) {
      if (err instanceof SaveSlotError) throw err
      throw new SaveSlotError(`la ranura ${slotNumber(slot)} tiene JSON invalido`)
    }
  }

  save(slot, state) {
    const number = slotNumber(slot)
    this.ensure()

    const file = slotPath(this.dir, number)
    const current = readText(file)
    const stored = parseSave(current)
    const mine = this.known.get(number)
    if (mine && current !== null && current !== mine.text) {
      // La escribio otro. Solo se le gana a una escritura armada sobre una copia
      // anterior a la ultima de esta tienda y del mismo heroe; una sin revision
      // (la v5), mas nueva o de otro heroe gana ella.
      const theirs = revisionOf(stored)
      const stale = theirs > 0 && theirs <= mine.revision && sameHero(heroOf(stored), mine.hero)
      if (!stale) throw new SaveConflictError(number)
    }

    // revision sube con cada guardado de la ranura; la copia cuenta tambien,
    // por si la ranura la piso un build que no la escribe.
    const backup = parseSave(readText(backupPath(this.dir, number)))
    const revision = Math.max(revisionOf(stored), revisionOf(backup), mine ? mine.revision : 0) + 1
    const { restored, overwritten, ...rest } = state || {}
    const data = validate({
      ...rest,
      format: SAVE_FORMAT,
      revision,
      savedAt: new Date().toISOString()
    })
    const temporary = file + '.tmp'
    const text = JSON.stringify(data, null, 2) + '\n'

    fs.writeFileSync(temporary, text, 'utf8')
    try {
      fs.renameSync(temporary, file)
    } catch (err) {
      try {
        fs.unlinkSync(temporary)
      } catch {}
      throw new SaveSlotError(`no se pudo escribir la ranura ${number}: ${err.message}`)
    }
    this.known.set(number, { text, revision, hero: heroOf(data) })
    // La copia va despues: si falla, la ranura ya quedo bien guardada.
    try {
      fs.writeFileSync(backupPath(this.dir, number), text, 'utf8')
    } catch {}

    return descriptor(number, data)
  }
}

module.exports = {
  SaveStore,
  SaveSlotError,
  SaveConflictError,
  backupPath,
  asidePath,
  SLOT_COUNT,
  SAVE_FORMAT,
  descriptor
}
