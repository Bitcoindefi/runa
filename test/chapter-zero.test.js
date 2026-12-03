'use strict'

// Chapter Zero: Hyperborea and the tower of Babel.

const { test } = require('brittle')
const { style } = require('bare-tui')
const fs = require('bare-fs')
const os = require('bare-os')
const path = require('bare-path')

const { Runa } = require('../lib/game.js')
const { BossZone } = require('../lib/boss-zone.js')
const { SaveStore } = require('../lib/saves.js')
const CONTENT = require('../lib/content.js')
const {
  HYPERBOREA,
  TILES,
  TOWER_DOOR,
  ARRIVAL,
  WAYSTONES,
  ROADS,
  Continent,
  generateChunk,
  chunkSpawns
} = require('../lib/chapter-zero/continent.js')
const { Hyperborea } = require('../lib/chapter-zero/hyperborea.js')
const { BabelFloor, BABEL, floorPlan } = require('../lib/chapter-zero/babel.js')
const { FOES, GUARDIANS } = require('../lib/chapter-zero/foes.js')

function startGame(game, name = 'Ilse') {
  game.onKey({ type: 'key', is: (...keys) => keys.includes('enter') })
  for (const sequence of name) {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  game.onKey({ type: 'key', is: (...keys) => keys.includes('enter') })
}

const walkable = (ch) => !!TILES[ch] && !TILES[ch].solid

/** Breadth-first search on the continent, inside a bounding box. */
function reachable(continent, from, to, pad = 60) {
  const x0 = Math.min(from.x, to.x) - pad
  const x1 = Math.max(from.x, to.x) + pad
  const y0 = Math.min(from.y, to.y) - pad
  const y1 = Math.max(from.y, to.y) + pad
  const seen = new Set([from.x + ',' + from.y])
  const queue = [from]
  while (queue.length) {
    const cell = queue.shift()
    if (Math.abs(cell.x - to.x) <= 1 && Math.abs(cell.y - to.y) <= 1) return true
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const x = cell.x + dx
      const y = cell.y + dy
      if (x < x0 || x > x1 || y < y0 || y > y1) continue
      const key = x + ',' + y
      if (seen.has(key)) continue
      seen.add(key)
      if (!walkable(continent.charAt(x, y))) continue
      queue.push({ x, y })
    }
  }
  return false
}

test('chapter zero: the continent is several kilometres and deterministic', (t) => {
  const km = (HYPERBOREA.width * HYPERBOREA.metresPerColumn) / 1000
  const kmTall = (HYPERBOREA.height * HYPERBOREA.metresPerRow) / 1000
  t.ok(km >= 4 && kmTall >= 4, `${km} x ${kmTall} km`)

  const a = new Continent()
  const b = new Continent()
  t.alike(a.chunk(20, 30), b.chunk(20, 30), 'same chunk on two instances')
  t.alike(a.chunk(20, 30), generateChunk(20, 30), 'cached chunk equals a fresh one')
  t.is(a.chunk(3, 4).length, HYPERBOREA.chunkH)
  t.ok(
    a.chunk(3, 4).every((row) => row.length === HYPERBOREA.chunkW),
    'every chunk row is rectangular'
  )
  t.is(a.charAt(-1, 5), '~', 'off the map is open sea')
})

test('chapter zero: the chunk cache stays bounded while walking far', (t) => {
  const continent = new Continent({ cacheChunks: 16 })
  for (let x = 0; x < HYPERBOREA.width; x += 50) continent.region(x, 1000, 120, 34)
  t.ok(continent.cache.size <= 16, `cache holds ${continent.cache.size} chunks`)
  t.ok(continent.generated > 16, 'old chunks were evicted and regenerated on demand')
})

test('chapter zero: the critical path and every road are walkable', (t) => {
  const continent = new Continent()
  t.ok(
    reachable(
      continent,
      { x: ARRIVAL.x, y: ARRIVAL.y + 2 },
      { x: TOWER_DOOR.x, y: TOWER_DOOR.y + 1 }
    ),
    'arrival portal to the tower door'
  )
  for (const road of ROADS) {
    const first = road.points[0]
    const last = road.points[road.points.length - 1]
    t.ok(reachable(continent, first, last, 40), road.id)
  }
  for (const stone of WAYSTONES) {
    t.is(continent.charAt(stone.x, stone.y), 'W', `${stone.id} stands where it says`)
  }
})

test('chapter zero: creatures are data and spawn deterministically per chunk', (t) => {
  for (const id of Object.keys(FOES)) t.ok(CONTENT.foes[id], `${id} is registered`)
  t.is(GUARDIANS.length, BABEL.floors, 'one guardian per floor')
  const continent = new Continent()
  t.alike(chunkSpawns(continent, 40, 20), chunkSpawns(continent, 40, 20))
  const near = chunkSpawns(
    continent,
    Math.floor(ARRIVAL.x / HYPERBOREA.chunkW),
    Math.floor(ARRIVAL.y / HYPERBOREA.chunkH)
  )
  t.is(near.length, 0, 'the arrival is safe')
})

test('chapter zero: hyperborea streams creatures around the player only', (t) => {
  const field = new Hyperborea({ seed: 7 })
  t.is(field.mode, 'hyperborea')
  t.is(field.player.x, ARRIVAL.x)
  const awake = field.awake.size
  t.ok(awake <= 35, `${awake} chunks awake`)
  for (let i = 0; i < 80; i++) field.walk(1, 0)
  t.ok(field.awake.size <= 35, 'still bounded after walking')
  for (const foe of field.foes) {
    const [cx, cy] = foe.chunk.split(',').map(Number)
    t.ok(field.awake.has(cx + ',' + cy), 'every live creature belongs to an awake chunk')
  }
})

test('chapter zero: waystones attune on touch and travel with e', (t) => {
  const field = new Hyperborea({ seed: 7 })
  const torre = WAYSTONES.find((w) => w.id === 'torre')
  field.player.x = torre.x
  field.player.y = torre.y + 1
  field.walk(0, -1)
  t.ok(field.state.waystones.includes('torre'), 'touching attunes')
  const events = field.interact()
  t.is(events[0].type, 'hyperborea-travel')
  t.ok(Math.abs(field.player.x - torre.x) > 10, 'travelled to another stone')
})

test('chapter zero: babel has seven floors, each sealed by its guardian', (t) => {
  for (let floor = 1; floor <= BABEL.floors; floor++) {
    const plan = floorPlan(floor)
    t.ok(
      plan.rows.every((row) => row.length === plan.width),
      `floor ${floor} is rectangular`
    )
    if (floor > 1) t.ok(plan.width < floorPlan(floor - 1).width, `floor ${floor} is narrower`)
  }
  const floor = new BabelFloor({ floor: 2, seed: 3 })
  const { up } = floor.layout
  floor.foes = floor.foes.filter((foe) => foe.id === 'b2-guardian')
  floor.foes[0].x = 2
  floor.foes[0].y = 2
  floor.player.x = up.x
  floor.player.y = up.y + 1
  t.is(floor.walk(0, -1)[0].type, 'babel-sealed', 'sealed while the guardian stands')
  floor.state.defeated[2].push('b2-guardian')
  floor.player.y = up.y + 1
  const events = floor.walk(0, -1)
  t.is(events[0].type, 'babel-floor')
  t.is(events[0].floor, 3)
  t.absent(new BabelFloor({ floor: 7 }).layout.up, 'the summit has no stairs up')
})

test('chapter zero: the same game reaches hyperborea, babel and back', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  game.field = new BossZone({ player: game.player, seed: game.fieldSeed() })
  const gate = game.field.borealGate
  game.field.player.x = gate.x
  game.field.player.y = gate.y + 1
  game.move(0, -1)
  t.is(game.field.mode, 'hyperborea', 'the boreal gate opens hyperborea')
  const view = style.stripAnsi(game.view())
  t.ok(view.includes('HIPERBOREA'), 'the hud names the continent')

  game.field.player.x = TOWER_DOOR.x
  game.field.player.y = TOWER_DOOR.y + 1
  game.move(0, -1)
  t.is(game.field.mode, 'babel', 'the tower door opens the first floor')
  t.is(game.field.floor, 1)
  t.ok(style.stripAnsi(game.view()).includes('TORRE DE BABEL 1/7'))

  const { down } = game.field.layout
  game.field.player.x = down.x
  game.field.player.y = down.y - 1
  game.move(0, 1)
  t.is(game.field.mode, 'hyperborea', 'the stairs down on floor one leave the tower')

  game.field.player.x = ARRIVAL.x
  game.field.player.y = ARRIVAL.y + 1
  game.move(0, -1)
  t.is(game.field.mode, 'boss', 'the arrival portal returns to the volcanic ruins')
  t.is(game.field.player.y, gate.y + 2, 'beside the boreal gate')
})

test('chapter zero: defeat wakes the player at the last waystone, not in town', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  game.field = new Hyperborea({ player: game.player, seed: 1 })
  game.chapterZero.visited = true
  game.player.hp = 0
  t.ok(require('../lib/chapter-zero/index.js').respawn(game))
  t.is(game.field.mode, 'hyperborea')
  t.is(game.player.hp, game.player.maxHp)
  t.is(game.field.player.x, WAYSTONES[0].x)
})

test('chapter zero: progress and location survive save and load', (t) => {
  const dir = path.join(
    os.tmpdir(),
    `runa-chapter-zero-${Date.now()}-${Math.floor(Math.random() * 1e5)}`
  )
  const saves = new SaveStore(dir)
  try {
    const game = new Runa({ presence: false, saves })
    startGame(game)
    game.field = new BossZone({ player: game.player, seed: game.fieldSeed() })
    game.field.player.x = game.field.borealGate.x
    game.field.player.y = game.field.borealGate.y + 1
    game.move(0, -1)
    const torre = WAYSTONES.find((w) => w.id === 'torre')
    game.field.player.x = torre.x
    game.field.player.y = torre.y + 1
    game.move(0, -1)
    t.ok(game.saveCurrent(), 'saved inside hyperborea')

    const onDisk = saves.load(1)
    t.is(onDisk.location.kind, 'hyperborea')
    t.ok(onDisk.chapterZero.hyperborea.waystones.includes('torre'))

    const loaded = new Runa({ presence: false, saves })
    t.ok(loaded.loadSlot(1))
    t.is(loaded.field.mode, 'hyperborea')
    t.is(loaded.field.player.x, torre.x)
    t.ok(loaded.field.state.waystones.includes('torre'), 'attuned stones come back')

    loaded.drain([{ type: 'babel-enter', floor: 1 }])
    loaded.field.state.defeated[1].push('b1-guardian')
    loaded.drain([{ type: 'babel-floor', floor: 2, direction: 'up' }])
    t.ok(loaded.saveCurrent())
    const again = new Runa({ presence: false, saves })
    t.ok(again.loadSlot(1))
    t.is(again.field.mode, 'babel')
    t.is(again.field.floor, 2)
    t.ok(again.chapterZero.babel.defeated[1].includes('b1-guardian'), 'the climb is remembered')
  } finally {
    for (let slot = 1; slot <= 3; slot++) {
      for (const suffix of ['', '.tmp']) {
        try {
          fs.unlinkSync(path.join(dir, `slot-${slot}.json${suffix}`))
        } catch {}
      }
    }
    try {
      fs.rmdirSync(dir)
    } catch {}
  }
})
