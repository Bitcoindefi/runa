'use strict'

/**
 * Un lugar del norte jugado: un Field con un solo encuentro y ningun monstruo
 * suelto. Hereda de Field para que el paso, el guardado y la pantalla de siempre
 * anden sin tocarlos. Las reglas estan en monte.js y valle.js.
 */

const { Field } = require('../field.js')
const { MAPS, tileAt, isWalkable } = require('./mapas.js')
const { near } = require('./encuentro.js')
const { Monte } = require('./monte.js')
const { Valle } = require('./valle.js')
const { marks, actors } = require('./figuras.js')

const SCENES = { monte: Monte, valle: Valle }
const NOTICE = 5

const WALLS = Object.freeze({
  '~': 'el agua es honda',
  T: 'monte cerrado: por ahi no se pasa',
  Q: 'un quebracho. duro como piedra',
  K: 'un cardon: pincha',
  '^': 'puro cerro: por ahi no se pasa',
  H: 'una pared de adobe',
  p: 'una pirca: piedra sobre piedra'
})

function clamp(n, lo, hi) {
  return n < lo ? lo : n > hi ? hi : n
}

class Norte extends Field {
  /**
   * @param {object} opts
   * @param {string} opts.place - 'monte' o 'valle'
   * @param {{stage?: string, rewarded?: boolean}} [opts.state]
   * @param {number} [opts.x]
   * @param {number} [opts.y]
   */
  constructor(opts) {
    const map = MAPS[opts.place]
    super({ ...opts, width: map.width, height: map.height })
    this.mode = 'norte'
    this.place = opts.place
    this.map = map
    this.interactive = true
    this.settlements = []
    this.noxGate = null
    this.dungeonEntrance = null
    this.worldBossPortal = null
    this.gate = { ...map.places.exits[0] }
    this.guides = []
    this.foes = []
    this.boss = null
    this.rewarded = !!(opts.state && opts.state.rewarded)
    this.scene = new SCENES[opts.place](opts.state || {})
    const x = Math.round(Number(opts.x))
    const y = Math.round(Number(opts.y))
    const kept = Number.isFinite(x) && Number.isFinite(y) && this.canStand(x, y)
    const start = this.scene.step > 1 ? this.scene.camp : map.places.arrival
    Object.assign(this.player, kept ? { x, y } : start)
  }

  populate() {}

  get zone() {
    return { id: 'norte', name: this.map.name, leash: 0, aggro: 0, respawn: Infinity }
  }

  tileAt(x, y) {
    return tileAt(this.map, x, y)
  }

  isWalkable(x, y) {
    return isWalkable(this.map, x, y)
  }

  canStand(x, y) {
    return this.isWalkable(x, y) && this.tileAt(x, y) !== '<'
  }

  personNear() {
    return null
  }

  walk(dx, dy) {
    const nx = clamp(this.player.x + Math.sign(dx), 0, this.width - 1)
    const ny = clamp(this.player.y + Math.sign(dy), 0, this.height - 1)
    if (nx === this.player.x && ny === this.player.y) return []
    if (!this.isWalkable(nx, ny)) {
      return [{ type: 'norte-hint', text: WALLS[this.tileAt(nx, ny)] || 'por ahi no se pasa' }]
    }
    this.player.x = nx
    this.player.y = ny
    return this.tileAt(nx, ny) === '<' ? [{ type: 'norte-exit' }] : []
  }

  tick() {
    this.time++
    return this.scene.tick(this.player, this.time)
  }

  get atNotice() {
    return near(this.player, this.map.places.notice, NOTICE)
  }

  interact() {
    if (this.atNotice) return [{ type: 'norte-page' }]
    const done = this.scene.act(this.player, this.time)
    return done || [{ type: 'norte-hint', text: 'aca no hay nada para hacer' }]
  }

  strike(reach) {
    return this.scene.strike(this.player, reach, this.time)
  }

  /** Caer: el heroe despierta a la entrada de la etapa, que vuelve a empezar. */
  recover(hp) {
    this.scene.enter(this.scene.stage, this.time, true)
    Object.assign(this.player, this.scene.camp, { hp, maxhp: hp })
  }

  snapshot() {
    const { scene } = this
    return {
      ...super.snapshot(),
      mode: 'norte',
      zone: this.map.name,
      gate: { ...this.gate },
      noxGate: null,
      dungeonEntrance: null,
      worldBossPortal: null,
      people: null,
      norte: {
        place: this.place,
        stage: scene.stage,
        step: scene.step,
        steps: scene.steps,
        count: scene.count,
        carrying: scene.carrying
      },
      marks: marks(scene, this.player, this.time),
      actors: actors(scene, this.time)
    }
  }

  render(cols, rows, includeActors = true) {
    const vw = clamp(cols ?? this.width, 8, this.width)
    const vh = clamp(rows ?? this.height, 4, this.height)
    const ox = clamp(Math.round(this.player.x) - (vw >> 1), 0, this.width - vw)
    const oy = clamp(Math.round(this.player.y) - (vh >> 1), 0, this.height - vh)
    const grid = this.map.rows.slice(oy, oy + vh).map((row) => row.slice(ox, ox + vw).split(''))
    const put = (x, y, ch) => {
      if (grid[y - oy] && grid[y - oy][x - ox] !== undefined) grid[y - oy][x - ox] = ch
    }
    if (includeActors) put(this.player.x, this.player.y, '@')
    return grid.map((row) => row.join(''))
  }

  toJSON() {
    return { ...this.scene.toJSON(), rewarded: this.rewarded }
  }
}

module.exports = { Norte, SCENES }
