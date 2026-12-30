'use strict'

/**
 * Lo que comparten el monte y el valle: etapas que se guardan, golpes que avisan y
 * pasos de a una celda. Determinista y sin saber de red, guardados ni pantallas:
 * recibe un tick, la E y la F, y devuelve eventos.
 */

const { MAPS, vdist, isWalkable } = require('./mapas.js')

/** Ticks de gracia entre dos golpes al heroe. El juego va a 15 por segundo. */
const GRACE = 10

class Encuentro {
  /**
   * @param {string} place - 'monte' o 'valle'
   * @param {string[]} stages
   * @param {{stage?: string}} [state] - se retoma desde el principio de la etapa
   */
  constructor(place, stages, state) {
    this.place = place
    this.map = MAPS[place]
    this.stages = stages
    this.action = null
    this.hurtAt = -Infinity
    const wanted = state && state.stage
    this.enter(stages.includes(wanted) ? wanted : stages[0], 0, true)
  }

  get done() {
    return this.stage === 'fin'
  }

  get step() {
    return this.stages.indexOf(this.stage) + 1
  }

  /** `fin` no cuenta como un paso. */
  get steps() {
    return this.stages.length - 1
  }

  enter(stage, time) {
    this.stage = stage
    this.since = time
    this.action = null
    this.carrying = null
  }

  /** Pasa a la etapa que sigue y lo cuenta. */
  next(time, events, text) {
    this.enter(this.stages[this.stages.indexOf(this.stage) + 1], time, false)
    events.push({ type: this.done ? 'norte-win' : 'norte-stage', stage: this.stage, text })
  }

  /** `part` es la parte de la vida total que saca: pesa igual en cualquier nivel. */
  hurt(player, part, time, events, text) {
    if (time - this.hurtAt < GRACE) return false
    this.hurtAt = time
    const damage = Math.max(1, Math.round((Number(player.maxhp) || 20) * part))
    player.hp = Math.max(0, player.hp - damage)
    events.push({ type: 'norte-hit', damage, hp: player.hp, text: `${text}: -${damage} hp` })
    if (player.hp === 0) events.push({ type: 'norte-down', text: this.fallen })
    return true
  }

  /** Carga un golpe sobre donde esta parado el heroe: hay que salirse del circulo. */
  aim(player, time, rule, events, text) {
    const { x, y } = player
    this.action = { x, y, radius: rule.radius, from: time, at: time + rule.windup }
    events.push({ type: 'norte-windup', text })
  }

  /** El golpe cargado cae cuando le toca: null si todavia no, o { x, y, hit }. */
  land(player, time, part, events, text) {
    if (!this.action || time < this.action.at) return null
    const { x, y, radius } = this.action
    this.action = null
    const inside = vdist(player.x, player.y, x, y) <= radius
    return { x, y, hit: inside && this.hurt(player, part, time, events, text) }
  }

  /** Un paso hacia `goal`, sin salir de `zone` ni meterse en lo que no se pisa. */
  stepTo(who, goal, time, every, zone = null) {
    if (time % every) return
    const dx = Math.sign(goal.x - who.x)
    // Una fila vale dos columnas: sube o baja cada dos pasos.
    const dy = Math.floor(time / every) % 2 ? 0 : Math.sign(goal.y - who.y)
    const free = (x, y) =>
      isWalkable(this.map, x, y) && (!zone || vdist(x, y, zone.x, zone.y) <= zone.r)
    if (free(who.x + dx, who.y + dy)) {
      who.x += dx
      who.y += dy
    } else if (free(who.x + dx, who.y)) who.x += dx
    else if (free(who.x, who.y + dy)) who.y += dy
  }

  rings(time) {
    if (!this.action) return []
    const { x, y, radius, from, at } = this.action
    return [{ x, y, radius, charge: Math.min(1, Math.max(0, (time - from) / (at - from))) }]
  }

  toJSON() {
    return { stage: this.stage }
  }
}

const near = (player, at, range) => vdist(player.x, player.y, at.x, at.y) <= range

module.exports = { Encuentro, near }
