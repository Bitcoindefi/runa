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
const { SAVE_VERSION } = require('../lib/shop.js')
const CONTENT = require('../lib/content.js')
const discovery = require('../lib/discovery.js')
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
const chapterZero = require('../lib/chapter-zero/index.js')

function startGame(game, name = 'Ilse') {
  game.onKey({ type: 'key', is: (...keys) => keys.includes('enter') })
  for (const sequence of name) {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  game.onKey({ type: 'key', is: (...keys) => keys.includes('enter') })
}

function press(game, name) {
  return game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })
}

/** The volcanic ruins with the Colossus already down, the gate open. */
function ruinsAfterColossus(game) {
  game.field = new BossZone({
    player: game.player,
    seed: game.fieldSeed(),
    state: { hp: 0, defeated: true }
  })
  game.worldBossState = game.field.toJSON()
  return game.field
}

function tempSaves(t) {
  const dir = path.join(
    os.tmpdir(),
    `runa-chapter-zero-${Date.now()}-${Math.floor(Math.random() * 1e5)}`
  )
  t.teardown(() => {
    for (let slot = 1; slot <= 3; slot++) {
      for (const suffix of ['', '.tmp', '.bak']) {
        try {
          fs.unlinkSync(path.join(dir, `slot-${slot}.json${suffix}`))
        } catch {}
      }
    }
    try {
      fs.rmdirSync(dir)
    } catch {}
  })
  return new SaveStore(dir)
}

const stone = (short) => WAYSTONES.find((w) => w.id === 'hyperborea-' + short)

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
})

test('chapter zero: the waystones are the shared ones, stamped where discovery says', (t) => {
  const shared = discovery.WAYSTONES.filter((w) => w.region === 'hyperborea')
  t.is(WAYSTONES.length, 6)
  t.alike(
    WAYSTONES.map((w) => w.id),
    shared.map((w) => w.id),
    'one list'
  )
  const continent = new Continent()
  for (const w of WAYSTONES) {
    t.is(continent.charAt(w.x, w.y), 'W', `${w.id} stands where it says`)
    t.ok(continent.isWalkable(w.x, w.y + 1), `${w.id}: the arrival cell is open ground`)
  }
  t.is(WAYSTONES[0].id, 'hyperborea-arribo', 'the arrival stone comes first')
  t.ok(discovery.fogged('hyperborea'), 'the continent has fog')
  t.is(discovery.blockOf('hyperborea'), 32, 'with coarse blocks')
  const atlas = new discovery.Atlas()
  atlas.reveal('hyperborea', ARRIVAL.x, ARRIVAL.y, HYPERBOREA.width, HYPERBOREA.height)
  const code = atlas.fogCode('hyperborea')
  t.ok(code.startsWith('128x64:'), 'one bit per 32 x 32 cells')
  t.ok(code.length < 1500, `the whole continent's fog is ${code.length} characters`)
  t.ok(atlas.revealed('hyperborea', ARRIVAL.x, ARRIVAL.y))
  t.absent(atlas.revealed('hyperborea', 100, 100), 'the far west is still dark')
  t.is(
    discovery.travelBlocked({ region: 'babel-3' }).reason,
    'tower',
    'no travel from inside the tower'
  )
  t.is(discovery.travelBlocked({ region: 'hyperborea' }), null, 'travel from the continent')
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

test('chapter zero: the boreal gate stays sealed until the Colossus falls', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  game.field = new BossZone({ player: game.player, seed: game.fieldSeed() })
  const gate = game.field.borealGate
  game.field.player.x = gate.x
  game.field.player.y = gate.y + 1
  game.move(0, -1)
  t.is(game.field.mode, 'boss', 'still in the ruins')
  t.is(game.field.player.y, gate.y + 1, 'the gate does not let the hero step in')
  t.ok(
    game.log.some((line) => String(line.text || line).includes('vence al Coloso')),
    'the log says why'
  )
  t.ok(style.stripAnsi(game.view()).includes('PUERTA BOREAL'), 'the hud names the sealed gate')

  game.field.boss.defeated = true
  game.field.boss.hp = 0
  game.move(0, -1)
  t.is(game.field.mode, 'hyperborea', 'with the Colossus down the gate opens')
})

test('chapter zero: the same game reaches hyperborea, babel and back', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  ruinsAfterColossus(game)
  const gate = game.field.borealGate
  game.field.player.x = gate.x
  game.field.player.y = gate.y + 1
  game.move(0, -1)
  t.is(game.field.mode, 'hyperborea', 'the boreal gate opens hyperborea')
  const view = style.stripAnsi(game.view())
  t.ok(view.includes('HIPERBOREA') || view.includes('PIEDRA DE VIAJE'), 'the hud names the place')

  game.field.player.x = TOWER_DOOR.x
  game.field.player.y = TOWER_DOOR.y + 1
  game.move(0, -1)
  t.is(game.field.mode, 'babel', 'the tower door opens the first floor')
  t.is(game.field.floor, 1)
  t.ok(style.stripAnsi(game.view()).includes('TORRE DE BABEL 1/7'))
  t.is(game.whereabouts().region, 'babel-1')
  t.absent(game.openTravel(), 'no fast travel from inside the tower')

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
  t.ok(game.field.boss.defeated, 'the Colossus stays down')
})

test('chapter zero: waystones are discovered and used through the shared travel list', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  chapterZero.enterHyperborea(game)
  game.explore()
  t.ok(game.player.atlas.knows('hyperborea-arribo'), 'the arrival stone is found on arrival')
  t.is(game.whereabouts().region, 'hyperborea')

  const torre = stone('torre')
  game.field.player.x = torre.x
  game.field.player.y = torre.y + 2
  game.move(0, -1)
  t.ok(game.player.atlas.knows('hyperborea-torre'), 'passing a stone discovers it')
  t.is(game.field.state.lastWaystone, 'hyperborea-torre', 'and marks it for waking')
  t.ok(game.player.atlas.explored('hyperborea') > 0, 'the fog clears as the hero walks')

  press(game, 'e')
  t.ok(game.travelOpen, 'e on a waystone opens the same travel list as in the kingdom')
  const list = game.travelList()
  t.ok(
    list.some((entry) => entry.id === 'hyperborea-arribo' && entry.known && entry.ok),
    'the arrival stone is in the list'
  )
  t.ok(
    list.some((entry) => entry.id === 'runa-plaza' && entry.known && entry.ok),
    'and so is home'
  )
  press(game, 'escape')

  const res = game.fastTravel('hyperborea-arribo')
  t.ok(res.ok, 'travel inside the continent')
  t.is(game.field.mode, 'hyperborea')
  t.is(game.field.player.x, stone('arribo').x)

  t.ok(game.fastTravel('runa-plaza').ok, 'travel home from the continent')
  t.is(game.field, null)
  t.is(game.walker.mapId, 'city')

  t.ok(game.fastTravel('hyperborea-torre').ok, 'and back to a stone already found')
  t.is(game.field.mode, 'hyperborea')
  t.is(game.field.player.x, torre.x)
  t.is(game.field.player.y, torre.y + 1)

  const unknown = game.fastTravel('hyperborea-thule')
  t.absent(unknown.ok, 'an undiscovered stone is refused')
  t.is(unknown.reason, 'unknown')
})

test('chapter zero: defeat wakes the player at the last waystone, not in town', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  game.field = new Hyperborea({ player: game.player, seed: 1 })
  game.chapterZero.visited = true
  game.player.hp = 0
  t.ok(chapterZero.respawn(game))
  t.is(game.field.mode, 'hyperborea')
  t.is(game.player.hp, game.player.maxHp)
  t.is(game.field.player.x, WAYSTONES[0].x)
})

test('chapter zero: a real defeat tells what it cost and where the hero wakes', (t) => {
  const { withLanguage, t: tr } = require('../lib/locale.js')
  for (const [where, at] of [
    ['hyperborea', 'waystone'],
    ['babel', 'floor']
  ]) {
    const game = new Runa({ presence: false })
    startGame(game)
    if (where === 'hyperborea') {
      chapterZero.enterHyperborea(game)
      game.field.player.x = 2000
      game.field.player.y = 1064
    } else {
      chapterZero.openBabel(game, 1, 'up')
    }
    const field = game.field
    const from = { x: field.player.x, y: field.player.y }
    field.foes = [
      {
        id: 'test-foe',
        kind: where === 'hyperborea' ? 'lobo_boreal' : 'albanil_maldito',
        zone: where,
        x: from.x + 1,
        y: from.y,
        home: { x: from.x + 1, y: from.y },
        dead: false,
        respawnAt: Infinity,
        nextStep: Infinity
      }
    ]
    game.player.gold = 100
    game.move(1, 0)
    const world = field.combat.world
    const carried = world.potions
    for (let i = 0; i < 400 && field.combat; i++) {
      world.hero.hp = Math.min(world.hero.hp, 1)
      game.advanceCombat('guard')
    }
    t.is(world.over, 'moriste', `${where}: the hero fell`)
    t.is(game.field, field, `${where}: still on the same field, not in church`)
    // The script drinks by itself when life runs low: those count too.
    const drunk = carried - world.potions
    t.ok(drunk > 0, `${where}: the script drank in this fight`)
    t.alike(game.lastFall, { at, gold: 25, potions: drunk })
    t.is(game.player.gold, 75)
    const line = game.log.map((l) => String(l.text || l)).find((l) => l.includes('te cuesta'))
    t.is(line, 'la caida te cuesta 25 de oro')
    t.is(
      withLanguage('en', () => tr(line)),
      'the fall costs you 25 gold'
    )
  }
})

test('chapter zero: retreat with b leaves the fight where it was, no respawn', (t) => {
  for (const where of ['hyperborea', 'babel']) {
    const game = new Runa({ presence: false })
    startGame(game)
    if (where === 'hyperborea') {
      chapterZero.enterHyperborea(game)
      game.field.player.x = 2000
      game.field.player.y = 1064
      game.field.foes = []
    } else {
      chapterZero.openBabel(game, 1, 'up')
      game.field.foes = []
      game.field.player.x = game.field.layout.down.x
      game.field.player.y = game.field.layout.down.y - 6
    }
    const field = game.field
    const kind = where === 'hyperborea' ? 'lobo_boreal' : 'albanil_maldito'
    const at = { x: field.player.x, y: field.player.y }
    field.foes.push({
      id: 'test-foe',
      kind,
      zone: where,
      x: at.x + 1,
      y: at.y,
      home: { x: at.x + 1, y: at.y },
      dead: false,
      respawnAt: Infinity,
      nextStep: Infinity
    })
    game.move(1, 0)
    t.ok(game.field.combat, `${where}: walking into the foe starts the fight`)
    t.ok(game.advanceCombat('retreat'), `${where}: b retreats`)
    t.absent(game.field.combat, `${where}: the fight is over`)
    t.is(game.field, field, `${where}: still on the same field`)
    t.ok(
      Math.abs(game.field.player.x - at.x) <= 3 && Math.abs(game.field.player.y - at.y) <= 3,
      `${where}: a step or two back, not at a waystone or the stairs`
    )
    t.ok(game.player.hp > 0, `${where}: alive`)
    t.ok(field.isWalkable(field.player.x, field.player.y), `${where}: on open ground`)
    t.absent(
      game.log.some((line) => String(line.text || line).includes('caes y despertas')),
      `${where}: no defeat line`
    )
    t.is(field.lastFight.over, 'retirada', `${where}: the fight ended as a retreat`)
  }
})

test('chapter zero: progress and location survive save and load', (t) => {
  const saves = tempSaves(t)
  const game = new Runa({ presence: false, saves })
  startGame(game)
  ruinsAfterColossus(game)
  game.field.player.x = game.field.borealGate.x
  game.field.player.y = game.field.borealGate.y + 1
  game.move(0, -1)
  const torre = stone('torre')
  game.field.player.x = torre.x
  game.field.player.y = torre.y + 2
  game.move(0, -1)
  t.ok(game.saveCurrent(), 'saved inside hyperborea')

  const onDisk = saves.load(1)
  t.is(onDisk.location.kind, 'hyperborea')
  t.is(onDisk.player.version, SAVE_VERSION, 'saved at the current version')
  t.ok(onDisk.player.atlas.waystones.includes('hyperborea-torre'), 'the stone is in the atlas')
  t.ok(onDisk.player.atlas.fog.hyperborea, 'and so is the fog of the continent')
  t.is(onDisk.chapterZero.hyperborea.lastWaystone, 'hyperborea-torre')

  const loaded = new Runa({ presence: false, saves })
  t.ok(loaded.loadSlot(1))
  t.is(loaded.field.mode, 'hyperborea')
  t.is(loaded.field.player.x, torre.x)
  t.ok(loaded.player.atlas.knows('hyperborea-torre'), 'discovered stones come back')

  loaded.drain([{ type: 'babel-enter', floor: 1 }])
  loaded.field.state.defeated[1].push('b1-guardian')
  loaded.drain([{ type: 'babel-floor', floor: 2, direction: 'up' }])
  t.ok(loaded.saveCurrent())
  const again = new Runa({ presence: false, saves })
  t.ok(again.loadSlot(1))
  t.is(again.field.mode, 'babel')
  t.is(again.field.floor, 2)
  t.ok(again.chapterZero.babel.defeated[1].includes('b1-guardian'), 'the climb is remembered')
})

test('chapter zero: a save from before the travel merge keeps its attuned stones', (t) => {
  const saves = tempSaves(t)
  const game = new Runa({ presence: false, saves })
  startGame(game)
  chapterZero.enterHyperborea(game)
  t.ok(game.saveCurrent())
  const data = saves.load(1)
  // The shape the PR branch wrote: short ids, attuned inside the continent state.
  data.chapterZero.hyperborea = {
    waystones: ['arribo', 'lago', 'nope'],
    defeated: ['h1.2.0'],
    lastWaystone: 'lago'
  }
  data.player.atlas.waystones = ['runa-plaza']
  saves.save(1, data)

  const loaded = new Runa({ presence: false, saves })
  t.ok(loaded.loadSlot(1))
  t.ok(loaded.player.atlas.knows('hyperborea-lago'), 'the old attuned stone is discovered')
  t.ok(loaded.player.atlas.knows('hyperborea-arribo'))
  t.is(loaded.field.state.lastWaystone, 'hyperborea-lago', 'the short id is understood')
  t.ok(loaded.field.defeated.has('h1.2.0'), 'defeated creatures stay down')
})

test('chapter zero: a save without chapter zero loads as before', (t) => {
  const saves = tempSaves(t)
  const game = new Runa({ presence: false, saves })
  startGame(game)
  t.ok(game.saveCurrent())
  const data = saves.load(1)
  delete data.chapterZero
  saves.save(1, data)
  const loaded = new Runa({ presence: false, saves })
  t.ok(loaded.loadSlot(1))
  t.is(loaded.field, null, 'still in town')
  t.alike(loaded.chapterZero, chapterZero.emptyState(), 'empty progress')
})

test('chapter zero: a hero who started there takes the arrival portal home, not to the Colossus', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  game.field = null
  chapterZero.startChapterZero(game)
  t.is(game.worldBossState, null, 'the ruins were never crossed')
  game.field.player.x = ARRIVAL.x
  game.field.player.y = ARRIVAL.y + 1
  game.move(0, -1)
  t.is(game.field, null, 'out of the continent and not in the boss arena')
  t.is(game.walker.mapId, 'city', 'back in the capital')
  t.absent(
    game.log.some((line) => String(line.text || line).includes('Coloso')),
    'the Colossus did not wake'
  )
  const back = game.fastTravel('hyperborea-arribo')
  t.ok(back.ok, 'the arrival stone still takes the hero back')
  t.is(game.field.mode, 'hyperborea')
})

test('chapter zero: a save from this build is newer than a build without the chapter', (t) => {
  const saves = tempSaves(t)
  const game = new Runa({ presence: false, saves })
  startGame(game)
  ruinsAfterColossus(game)
  game.field.player.x = game.field.borealGate.x
  game.field.player.y = game.field.borealGate.y + 1
  game.move(0, -1)
  t.ok(game.saveCurrent())
  const onDisk = saves.load(1)
  t.is(onDisk.location.kind, 'hyperborea')
  t.ok(onDisk.player.version > 7, 'a build that stops at version 7 refuses this save')
})

test('chapter zero: the hyperborea footer names where the arrival portal goes', (t) => {
  const { withLanguage, t: tr } = require('../lib/locale.js')
  const footerOf = (game) => chapterZero.footer(game.field.snapshot(), game)
  const crossPortal = (game) => {
    game.field.player.x = ARRIVAL.x
    game.field.player.y = ARRIVAL.y + 1
    game.move(0, -1)
  }

  // A hero who started straight in Chapter Zero: the portal goes home.
  const kit = new Runa({ presence: false })
  startGame(kit)
  kit.field = null
  chapterZero.startChapterZero(kit)
  t.ok(chapterZero.portalLeadsHome(kit), 'no way back and the Colossus stands')
  t.ok(footerOf(kit).includes('P vuelve a tu reino'), 'the footer says home')
  t.absent(footerOf(kit).includes('ruinas'), 'and not the ruins')
  kit.width = 220
  t.ok(
    style.stripAnsi(kit.view()).includes('P vuelve a tu reino'),
    'the screen shows the same footer'
  )
  t.is(
    withLanguage('en', () => tr(footerOf(kit))),
    'wasd move | e talk | m travel | B enters the tower | P back to your kingdom',
    'and in English'
  )
  crossPortal(kit)
  t.is(kit.field, null, 'and the portal does take the hero home')

  // A hero who came through the boreal gate: the portal goes back to the ruins.
  const walker = new Runa({ presence: false })
  startGame(walker)
  ruinsAfterColossus(walker)
  walker.field.player.x = walker.field.borealGate.x
  walker.field.player.y = walker.field.borealGate.y + 1
  walker.move(0, -1)
  t.is(walker.field.mode, 'hyperborea')
  t.absent(chapterZero.portalLeadsHome(walker), 'the ruins are behind the portal')
  t.ok(footerOf(walker).includes('P vuelve a las ruinas'), 'the footer says the ruins')
  t.is(
    withLanguage('en', () => tr(footerOf(walker))),
    'wasd move | e talk | m travel | B enters the tower | P back to the ruins'
  )
  crossPortal(walker)
  t.is(walker.field && walker.field.mode, 'boss', 'and the portal does lead to the ruins')

  // A kit hero who later beat the Colossus has the ruins open behind the portal.
  const later = new Runa({ presence: false })
  startGame(later)
  later.field = null
  chapterZero.startChapterZero(later)
  later.worldBossState = { hp: 0, defeated: true }
  t.absent(chapterZero.portalLeadsHome(later), 'with the Colossus down the gate is open')
  t.ok(footerOf(later).includes('P vuelve a las ruinas'))

  // Without the game the old wording stays, and Babel does not mention the portal.
  t.ok(chapterZero.footer({ mode: 'hyperborea' }).includes('P vuelve a las ruinas'))
  t.absent(chapterZero.footer({ mode: 'babel' }).includes('P vuelve'))
  t.is(
    withLanguage('en', () => tr('atraviesas el portal del arribo y vuelves a tu reino')),
    'you pass through the arrival portal back to your kingdom',
    'the line on the way home is translated whole'
  )
})

test('chapter zero: the overview draws the whole continent in a few thousand characters', (t) => {
  const { overview } = require('../lib/chapter-zero/continent.js')
  const coarse = overview(16)
  t.is(coarse.step, 16)
  t.is(coarse.width, HYPERBOREA.width / 16)
  t.is(coarse.height, HYPERBOREA.height / 16)
  t.is(coarse.rows.length, coarse.height)
  t.ok(
    coarse.rows.every((row) => row.length === coarse.width),
    'every row is as wide as the map'
  )
  t.is(overview(16), coarse, 'sampled once and kept')
  // The page asks for one character per fog block (32 cells): 128 x 64.
  const page = overview(32)
  t.alike([page.step, page.width, page.height], [32, HYPERBOREA.width / 32, HYPERBOREA.height / 32])
  t.ok(
    page.rows.length === page.height && page.rows.every((row) => row.length === page.width),
    'the page overview is whole'
  )
  t.ok(
    coarse.rows.every((row) => [...row].every((ch) => TILES[ch])),
    'every character is a tile of the continent'
  )
  t.is(coarse.rows[0][0], '~', 'the corner is open sea')
  // The first road leaves the arrival: its block is drawn as road.
  t.is(coarse.rows[Math.floor(ARRIVAL.y / 16)][Math.floor(ARRIVAL.x / 16)], ':')
  // Away from roads, rivers and stamps a sample is the same cell the chunks hold.
  const continent = new Continent()
  let same = 0
  let total = 0
  for (let by = 4; by < coarse.height - 4; by += 9) {
    for (let bx = 4; bx < coarse.width - 4; bx += 13) {
      const ch = coarse.rows[by][bx]
      if (ch === ':' || ch === '~') continue
      total++
      if (continent.charAt(bx * 16 + 8, by * 16 + 8) === ch) same++
    }
  }
  t.ok(total > 100, `${total} samples`)
  t.ok(same >= total * 0.97, `${same} of ${total} samples match the chunks`)
})

test('chapter zero: the page map shows hyperborea and clears its fog as the hero walks', (t) => {
  const estado = require('../scripts/tripo-estado.js')
  const atlasPage = require('../scripts/tripo-atlas.mjs')
  const game = new Runa({ presence: false })
  startGame(game)
  game.field = null
  chapterZero.startChapterZero(game)
  const first = estado.live(game).atlas
  t.is(first.region, 'hyperborea')
  t.ok(first.fog && first.fog.code, 'the continent has a fog to draw')
  const block = first.discovered.blocks.hyperborea
  t.is(block, 32)
  const at = estado.live(game).location
  const seen = (code, x, y) =>
    atlasPage.fogSeen(atlasPage.decodeFog(code), Math.floor(x / block), Math.floor(y / block))
  t.ok(seen(first.fog.code, at.x, at.y), 'the arrival is clear')
  t.absent(seen(first.fog.code, at.x, at.y - 160), 'the north is dark')
  t.is(
    first.waystones.filter((stone) => stone.region === 'hyperborea').length,
    6,
    'the six stones of the continent'
  )
  t.ok(
    first.exits.some((exit) => exit.to === 'babel-1'),
    'the door of Babel is on the map'
  )
  t.ok(
    first.exits.some((exit) => exit.to === 'boss'),
    'and so is the arrival portal'
  )
  // Up the road towards the tower: a step there opens the fog around it.
  const revision = first.discovered.revision
  t.absent(seen(first.fog.code, 1931, 1120), 'the road to the tower starts dark')
  game.field.player.x = 1930
  game.field.player.y = 1120
  game.move(1, 0)
  const after = estado.live(game).atlas
  t.ok(after.discovered.revision > revision, 'the atlas changed')
  const now = estado.live(game).location
  t.alike([now.x, now.y], [1931, 1120], 'the hero is on the road')
  t.ok(seen(after.fog.code, now.x, now.y), 'where the hero stands is clear now')
  t.ok(seen(after.fog.code, ARRIVAL.x, ARRIVAL.y), 'and the arrival stays clear')
})

test('chapter zero: the atlas picture of a large map and its detail window', (t) => {
  const atlasPage = require('../scripts/tripo-atlas.mjs')
  const { pictureOf, detailWindow, tileColor, DETAIL } = atlasPage
  // A map with rows is drawn cell by cell, as before.
  const small = pictureOf({ rows: ['ab'], tiles: { a: { id: 'grass' } } })
  t.is(small.step, 1)
  t.alike(small.rows, ['ab'])
  t.is(small.detail, null)
  // Hyperborea brings its picture instead of rows.
  const rows = ['~:', '.,']
  const detail = () => ['..']
  const big = pictureOf({
    rows: [],
    picture: { tiles: TILES, whole: () => ({ step: 16, rows }), detail, always: ['babel-1'] }
  })
  t.is(big.step, 16)
  t.is(big.rows, rows)
  t.is(big.detail, detail)
  t.alike(big.always, ['babel-1'])
  t.is(pictureOf({ rows: [] }), null, 'no rows and no picture: nothing to draw')
  t.is(pictureOf({ rows: [], picture: { whole: () => ({ rows: [] }) } }), null)
  t.is(pictureOf(null), null)

  // Every tile of the continent and of Babel has its own colour on the map.
  const fallback = [tileColor({ id: 'x', solid: false }), tileColor({ id: 'x', solid: true })]
  for (const tile of Object.values(TILES)) {
    if (tile.id.startsWith('door.')) continue
    t.absent(fallback.includes(tileColor(tile)), `${tile.id} has a colour`)
  }
  for (const id of ['floor', 'garden', 'plank', 'lava']) {
    t.absent(fallback.includes(tileColor({ id })), `${id} has a colour`)
  }

  // The window centres on the hero and stays while the hero is a quarter in.
  const size = { width: HYPERBOREA.width, height: HYPERBOREA.height }
  const win = detailWindow({ x: 1700, y: 1262 }, null, size)
  t.alike(win, { x: 1700 - DETAIL.w / 2, y: 1262 - DETAIL.h / 2, w: DETAIL.w, h: DETAIL.h })
  t.is(detailWindow({ x: 1700 + 60, y: 1262 - 30 }, win, size), win, 'a few steps: same window')
  const moved = detailWindow({ x: 1700 + 70, y: 1262 }, win, size)
  t.not(moved, win, 'near the east edge: a new window')
  t.is(moved.x, 1770 - DETAIL.w / 2, 'centred on the hero again')
  // Against the edge of the map it is clamped and does not chase the hero.
  const corner = detailWindow({ x: 3, y: 2 }, null, size)
  t.alike([corner.x, corner.y], [0, 0])
  t.is(detailWindow({ x: 0, y: 0 }, corner, size), corner)
  // A map smaller than the window fits whole.
  t.alike(detailWindow({ x: 5, y: 5 }, null, { width: 40, height: 20 }), {
    x: 0,
    y: 0,
    w: 40,
    h: 20
  })

  // The fog of the meadow keeps one pixel per block; Hyperborea's coarse blocks
  // get four, so the soft edge does not dim the next block whole.
  t.is(atlasPage.fogScale(discovery.BLOCK), 1)
  t.is(atlasPage.fogScale(discovery.blockOf('hyperborea')), 4)
  t.is(atlasPage.fogScale(undefined), 1)
})

test('chapter zero: the guardian of every floor is announced in one language', (t) => {
  const { withLanguage, t: tr } = require('../lib/locale.js')
  for (const guardian of GUARDIANS) {
    const name = CONTENT.foes[guardian.id].name
    const [stairs, first] = withLanguage('en', () => [
      tr('custodia la subida: ' + name),
      tr('la escalera no te entiende. derrota primero a: ' + name)
    ])
    t.ok(stairs.startsWith('guarding the stairs: '), stairs)
    t.ok(first.startsWith('the stairs do not understand you. first defeat: '), first)
    t.absent(stairs.includes(name), 'and so is the name')
  }
})
