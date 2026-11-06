'use strict'

const fs = require('bare-fs')
const path = require('bare-path')
const { SAVE_VERSION } = require('./shop.js')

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

// La copia de lo ultimo que escribio este build en cada ranura. Un build viejo
// (la pagina v5 abierta en otra pestana) no la conoce y no la toca: es lo que
// permite notar al cargar que la ranura volvio atras y recuperar lo pisado.
function backupPath(dir, slot) {
  return path.join(dir, `slot-${slotNumber(slot)}.last.json`)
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
    level: Math.max(1, Math.floor(Number(summary.level) || 1)),
    pvp: {
      wins: Math.max(0, Math.floor(Number(summary.pvp && summary.pvp.wins) || 0)),
      losses: Math.max(0, Math.floor(Number(summary.pvp && summary.pvp.losses) || 0))
    },
    place: String(summary.place || location.place || location.kind || 'ciudad'),
    savedAt: String((data && data.savedAt) || ''),
    newer: version > SAVE_VERSION,
    version,
    restored: !!(data && data.restored)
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
 * El limite: la pagina v5 que ya esta publicada no relee nada y pisa lo que
 * encuentre, y desde aca no se la puede frenar. Lo que si se puede es notarlo
 * despues: cada guardado de este build lleva un `revision` y deja una copia en
 * slot-N.last.json; si al cargar la ranura trae una ficha sin `revision` y la
 * copia existe, la piso un build viejo, y se carga la copia (`restored`).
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
   * Una ranura, ya validada. Si un build viejo la piso despues de lo ultimo que
   * escribio este, devuelve esa copia marcada con `restored`.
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
    if (opts.claim) this.known.set(number, { text, revision: revisionOf(data) })

    const backup = parseSave(readText(backupPath(this.dir, number)))
    if (backup && Number(backup.revision) > 0 && data.revision === undefined) {
      return {
        ...backup,
        restored: {
          version: Math.floor(Number(data.player && data.player.version) || 0),
          savedAt: String(data.savedAt || '')
        }
      }
    }
    return data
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
      // anterior a la ultima de esta tienda; una sin revision (la v5) o mas
      // nueva gana ella.
      const theirs = revisionOf(stored)
      if (!(theirs > 0 && theirs <= mine.revision)) throw new SaveConflictError(number)
    }

    // revision sube con cada guardado de la ranura; la copia cuenta tambien,
    // por si la ranura la piso un build que no la escribe.
    const backup = parseSave(readText(backupPath(this.dir, number)))
    const revision = Math.max(revisionOf(stored), revisionOf(backup), mine ? mine.revision : 0) + 1
    const { restored, ...rest } = state || {}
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
    this.known.set(number, { text, revision })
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
  SLOT_COUNT,
  SAVE_FORMAT,
  descriptor
}
