'use strict'

/**
 * La costa jugada: un Field con un solo encuentro y ningun monstruo suelto.
 *
 * Hereda de Field para que el paso, el guardado y la pantalla de siempre anden
 * sin tocarlos, como la cripta o Hiperborea. Las reglas estan en sinulu.js.
 */

const { Field } = require('../field.js')
const { WIDTH, HEIGHT, PLACES, ROWS, ASHES, SOLID, tileAt } = require('./costa.js')
const { Sinulu, vdist } = require('./sinulu.js')
const { actors } = require('./figuras.js')

function clamp(n, lo, hi) {
  return n < lo ? lo : n > hi ? hi : n
}

class CostaSur extends Field {
  /**
   * @param {object} [opts]
   * @param {{stage?: string, rewarded?: boolean}} [opts.state]
   * @param {number} [opts.x]
   * @param {number} [opts.y]
   */
  constructor(opts = {}) {
    super({ ...opts, width: WIDTH, height: HEIGHT })
    this.mode = 'sur'
    this.interactive = true
    this.settlements = []
    this.noxGate = null
    this.dungeonEntrance = null
    this.worldBossPortal = null
    this.gate = { ...PLACES.boat }
    this.foes = []
    this.boss = null
    this.rewarded = !!(opts.state && opts.state.rewarded)
    this.sinulu = new Sinulu(opts.state || {})
    this.guides = []
    const x = Math.round(Number(opts.x))
    const y = Math.round(Number(opts.y))
    const kept = Number.isFinite(x) && Number.isFinite(y) && this.canStand(x, y)
    Object.assign(this.player, kept ? { x, y } : PLACES.arrival)
    this.syncGuides()
  }

  populate() {}

  get zone() {
    return { id: 'sur', name: 'la costa del sur', leash: 0, aggro: 0, respawn: Infinity }
  }

  get ground() {
    return this.sinulu && this.sinulu.done ? ASHES : ROWS
  }

  tileAt(x, y) {
    return tileAt(x, y) === '#' ? '#' : this.ground[y][x]
  }

  isWalkable(x, y) {
    const ch = this.tileAt(x, y)
    return !SOLID.has(ch) && ch !== '*'
  }

  canStand(x, y) {
    return (
      this.isWalkable(x, y) && tileAt(x, y) !== 'B' && !(this.sinulu && this.sinulu.occupies(x, y))
    )
  }

  /** Las mujeres se dibujan como las guias, donde las tenga el encuentro. */
  syncGuides() {
    this.guides = this.sinulu.women.map((one) => ({
      id: one.id,
      name: 'una mujer',
      role: 'del fogon',
      x: one.x,
      y: one.y
    }))
  }

  /** La E de esta costa no abre las charlas de los vecinos. */
  personNear() {
    return null
  }

  walk(dx, dy) {
    const nx = clamp(this.player.x + Math.sign(dx), 0, WIDTH - 1)
    const ny = clamp(this.player.y + Math.sign(dy), 0, HEIGHT - 1)
    if (nx === this.player.x && ny === this.player.y) return []
    const ch = this.tileAt(nx, ny)
    if (!this.isWalkable(nx, ny)) {
      const text =
        ch === 'x'
          ? 'espinas: las rodeas. a Sinulu no se le va a ocurrir'
          : ch === '~'
            ? 'el agua esta helada'
            : 'por ahi no se pasa'
      return [{ type: 'sur-hint', text }]
    }
    // Si le cayo encima, se puede salir: solo no deja entrar.
    if (this.sinulu.occupies(nx, ny) && !this.sinulu.occupies(this.player.x, this.player.y)) {
      return [{ type: 'sur-hint', text: 'es como empujar un cerro' }]
    }
    if (this.guides.some((one) => one.x === nx && one.y === ny)) {
      return [{ type: 'sur-hint', text: 'una mujer. pulsa e para hablar' }]
    }
    this.player.x = nx
    this.player.y = ny
    return ch === 'B' ? [{ type: 'sur-exit' }] : []
  }

  tick() {
    this.time++
    const events = this.sinulu.tick(this.player, this.time)
    this.syncGuides()
    return events
  }

  interact() {
    const { x, y } = this.player
    if (vdist(x, y, PLACES.notice.x, PLACES.notice.y) <= 5) return [{ type: 'sur-page' }]
    const done = this.sinulu.act(this.player, this.time)
    if (done) return done
    if (this.sinulu.done && this.sinulu.marks(this.time).some((s) => vdist(s.x, s.y, x, y) <= 4)) {
      return [
        {
          type: 'sur-news',
          text: 'una piedra redonda con una ranura alrededor: una piedra de boleadora'
        }
      ]
    }
    return [{ type: 'sur-hint', text: 'aca no hay nada para hacer' }]
  }

  strike(reach) {
    return this.sinulu.strike(this.player, reach, this.time)
  }

  /** Caer: las mujeres levantan al heroe en el fogon y la etapa vuelve a empezar. */
  recover(hp) {
    this.sinulu.enter(this.sinulu.stage, this.time, true)
    this.player.x = PLACES.fire.x
    this.player.y = PLACES.fire.y + 3
    this.player.hp = hp
    this.player.maxhp = hp
    this.syncGuides()
  }

  snapshot() {
    const sinulu = this.sinulu.snapshot(this.time)
    return {
      ...super.snapshot(),
      mode: 'sur',
      zone: 'la costa del sur',
      gate: { ...this.gate },
      noxGate: null,
      dungeonEntrance: null,
      worldBossPortal: null,
      people: null,
      sinulu,
      marks: sinulu.marks,
      actors: actors(sinulu, this.time)
    }
  }

  render(cols, rows, includeActors = true) {
    const vw = clamp(cols ?? WIDTH, 8, WIDTH)
    const vh = clamp(rows ?? HEIGHT, 4, HEIGHT)
    const ox = clamp(Math.round(this.player.x) - (vw >> 1), 0, WIDTH - vw)
    const oy = clamp(Math.round(this.player.y) - (vh >> 1), 0, HEIGHT - vh)
    const grid = this.ground.slice(oy, oy + vh).map((row) => row.slice(ox, ox + vw).split(''))
    if (includeActors) {
      const put = (x, y, ch) => {
        if (grid[y - oy] && grid[y - oy][x - ox] !== undefined) grid[y - oy][x - ox] = ch
      }
      const snap = this.sinulu.snapshot(this.time)
      for (const cell of snap.marks) put(cell.x, cell.y, cell.glyph)
      if (snap.pose !== 'nada') put(snap.x, snap.y, 'S')
      for (const one of snap.women) put(one.x, one.y, 'm')
      put(this.player.x, this.player.y, '@')
    }
    return grid.map((row) => row.join(''))
  }

  toJSON() {
    return { ...this.sinulu.toJSON(), rewarded: this.rewarded }
  }
}

module.exports = { CostaSur }
