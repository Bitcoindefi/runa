const { test } = require('brittle')
const { style } = require('bare-tui')
const { Runa } = require('../lib/game.js')
const { MAPS, TILES } = require('../lib/map.js')
const field = require('../lib/field.js')
const { Dungeon } = require('../lib/dungeon.js')
const { BarbarianCamp } = require('../lib/barbarian-camp.js')
const { BossZone } = require('../lib/boss-zone.js')
const { Player, SAVE_VERSION, migrate } = require('../lib/shop.js')
const discovery = require('../lib/discovery.js')
const estado = require('../scripts/tripo-estado.js')
const atlasPage = require('../scripts/tripo-atlas.mjs')

const { Atlas, WAYSTONES, BLOCK, DISCOVER_RADIUS, waystoneById, travelCheck } = discovery

function press(game, name) {
  return game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })
}

// Una partida nueva por el menu, como en la terminal: Enter, el nombre, el reino
// (derecha elige NOX) y Enter.
function newGame(realm = 'runa', saves = null) {
  const game = new Runa({ presence: false, saves })
  press(game, 'enter')
  for (const sequence of 'Ada') {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  if (realm === 'nox') press(game, 'right')
  press(game, 'enter')
  return game
}

function memorySaves() {
  const records = new Map()
  return {
    records,
    list() {
      return Array.from({ length: 3 }, (_, index) => {
        const data = records.get(index + 1)
        return data
          ? { slot: index + 1, empty: false, corrupt: false, name: data.name, savedAt: '1' }
          : { slot: index + 1, empty: true, corrupt: false }
      })
    },
    save(slot, state) {
      records.set(slot, JSON.parse(JSON.stringify(state)))
      return this.list()[slot - 1]
    },
    load(slot) {
      return JSON.parse(JSON.stringify(records.get(slot)))
    }
  }
}

// Una presencia de mentira que anota cada anuncio.
function listen(game) {
  const said = []
  game.presence = {
    update: (mapId, x, y) => said.push({ mapId, x, y }),
    others: () => [],
    conns: new Set()
  }
  game.presenceStarted = true
  return said
}

const stone = (id) => waystoneById(id)

test('waystones: every stone stands on a walkable cell where E reaches it', (t) => {
  t.is(discovery.Y_SCALE, field.Y_SCALE, 'the same visual distance as the meadow')
  t.is(new Set(WAYSTONES.map((s) => s.id)).size, WAYSTONES.length, 'ids are unique')
  t.is(WAYSTONES.length, 13)
  const meadow = new field.Field({ seed: 1 })
  for (const s of WAYSTONES) {
    // Las seis de Hiperborea las prueba test/chapter-zero.test.js sobre el continente.
    if (s.region === 'hyperborea') continue
    if (s.region === 'field') {
      t.ok(s.x > 0 && s.y > 0 && s.x < meadow.width - 1 && s.y < meadow.height - 1, s.id)
      t.ok(meadow.canStand(s.x, s.y), `${s.id}: free, no door, no camp wall`)
      t.absent(meadow.guideAt(s.x, s.y, 3), `${s.id}: no guide next to it`)
      // Ningun monstruo nace ni pasea donde llega quien viaja.
      t.absent(
        meadow.foes.some((foe) => Math.max(Math.abs(foe.x - s.x), Math.abs(foe.y - s.y)) <= 3),
        `${s.id}: no foe at the arrival`
      )
      continue
    }
    const map = MAPS[s.region]
    t.ok(map, `${s.id} is on a fixed map`)
    const tile = TILES[map.rows[s.y][s.x]]
    t.ok(tile && !tile.solid && !tile.enter, `${s.id}: open ground, not a door`)
    const npcs = (map.npcs || []).filter(
      (npc) => Math.max(Math.abs(npc.x - s.x), Math.abs(npc.y - s.y)) <= 3
    )
    t.is(npcs.length, 0, `${s.id}: no resident takes the E`)
    for (const mark of map.landmarks || []) {
      const b = mark.bounds
      const dx = Math.max(b.x1 - s.x, 0, s.x - b.x2)
      const dy = Math.max(b.y1 - s.y, 0, s.y - b.y2)
      t.ok(Math.max(dx, dy) > 2, `${s.id}: away from ${mark.id}`)
    }
  }
  const meadowStones = WAYSTONES.filter((s) => s.region === 'field').map((s) => s.id)
  t.alike(meadowStones, ['meadow-west', 'meadow-east', 'crypt-entrance', 'colossus-portal'])
  // Salir de la cripta o del portal ya deja al lado de su piedra.
  const exitCrypt = { x: meadow.dungeonEntrance.x - 3, y: meadow.dungeonEntrance.y }
  t.is(discovery.nearWaystone('field', exitCrypt.x, exitCrypt.y).id, 'crypt-entrance')
  const exitPortal = {
    x: meadow.worldBossPortal.x - field.WORLD_BOSS_PORTAL_CLEARANCE + 1,
    y: meadow.worldBossPortal.y
  }
  t.is(discovery.nearWaystone('field', exitPortal.x, exitPortal.y).id, 'colossus-portal')
})

test('fog: base64 bitsets round trip and stay compact', (t) => {
  t.is(discovery.toBase64(new Uint8Array([0, 1, 2, 3])), 'AAECAw==')
  t.alike([...discovery.fromBase64('AAECAw==')], [0, 1, 2, 3])
  t.alike([...discovery.fromBase64('/w')], [255])
  t.is(discovery.fromBase64('a$b'), null, 'not base64')

  const grid = discovery.fogGrid(260, 72)
  t.is(grid.cols, 65)
  t.is(grid.rows, 18)
  t.is(grid.bits.length, 147, 'the whole meadow is 147 bytes')
  grid.bits[0] = 5
  grid.bits[146] = 2
  const code = discovery.encodeFog(grid)
  t.ok(code.startsWith('65x18:'))
  t.ok(code.length < 210, 'under 210 characters in the save')
  const back = discovery.decodeFog(code)
  t.is(back.cols, 65)
  t.alike([...back.bits], [...grid.bits])
  t.is(discovery.decodeFog('65x18:AA'), null, 'too few bits')
  t.is(discovery.decodeFog('nonsense'), null)

  // La pagina decodifica lo mismo (scripts/tripo-atlas.mjs).
  const page = atlasPage.decodeFog(code)
  t.is(page.cols, 65)
  t.is(page.rows, 18)
  t.alike([...page.bits], [...grid.bits], 'the page reads the same bits')
  t.ok(atlasPage.fogSeen(page, 0, 0), 'block 0 seen')
  t.absent(atlasPage.fogSeen(page, 1, 0), 'block 1 not seen')
  t.ok(atlasPage.fogSeen(page, 2, 0), 'block 2 seen')
  t.ok(atlasPage.fogSeen(page, 64, 17), 'the last block seen')
})

test('fog: only the meadow, crypt floors and camps are fogged', (t) => {
  const atlas = new Atlas()
  t.ok(discovery.fogged('field'))
  t.ok(discovery.fogged('crypt-2'))
  t.ok(discovery.fogged('camp:hachas-negras'))
  for (const region of ['city', 'nox', 'castle', 'coliseum', 'dungeon', 'boss']) {
    t.absent(discovery.fogged(region), `${region} has no fog`)
    t.ok(atlas.revealed(region, 10, 10), `${region} is revealed from the start`)
    t.is(atlas.reveal(region, 10, 10, 100, 100), 0)
  }
  t.absent(atlas.revealed('field', 0, 36), 'the meadow starts dark')

  const before = atlas.revision
  const opened = atlas.reveal('field', 1, 36, 260, 72)
  t.ok(opened > 4, 'arriving clears a patch')
  t.ok(atlas.revision > before, 'and bumps the revision')
  t.ok(atlas.revealed('field', 1, 36), 'the cell of the hero')
  t.ok(atlas.revealed('field', 14, 36), 'a few columns east (sight is 16 visual cells)')
  t.ok(atlas.revealed('field', 1, 30), 'three rows north')
  t.absent(atlas.revealed('field', 1, 20), 'eight rows north is too far (rows count double)')
  t.absent(atlas.revealed('field', 40, 36), 'forty columns east is too far')
  t.is(atlas.reveal('field', 1, 36, 260, 72), 0, 'standing still clears nothing new')

  const walked = new Atlas()
  for (let x = 1; x < 260; x += 4) walked.reveal('field', x, 36, 260, 72)
  t.ok(walked.revealed('field', 130, 36) && walked.revealed('field', 258, 38))
  t.absent(walked.revealed('field', 130, 2), 'the road east does not show the north edge')
  t.ok(walked.explored('field') < 65 * 18, 'not the whole meadow')

  // Un mapa que cambio de tamano empieza de nuevo.
  const resized = new Atlas({ fog: { field: walked.fogCode('field') } })
  resized.reveal('field', 5, 5, 300, 72)
  t.is(resized.fog.get('field').cols, 75)
  t.absent(resized.revealed('field', 130, 36), 'old bits dropped')
})

test('atlas: save shape, validation and round trip', (t) => {
  const atlas = new Atlas()
  t.ok(atlas.discover('colossus-portal'))
  t.ok(atlas.discover('runa-plaza'))
  t.absent(atlas.discover('runa-plaza'), 'once')
  t.absent(atlas.discover('narnia'), 'unknown ids are ignored')
  atlas.reveal('crypt-1', 10, 10, 112, 40)
  atlas.reveal('field', 0, 36, 260, 72)
  const saved = JSON.parse(JSON.stringify(atlas))
  t.alike(saved.waystones, ['runa-plaza', 'colossus-portal'], 'in WAYSTONES order')
  t.alike(Object.keys(saved.fog), ['crypt-1', 'field'])
  t.ok(saved.fog['crypt-1'].startsWith('28x10:'))

  const back = new Atlas(saved)
  t.ok(back.knows('runa-plaza') && back.knows('colossus-portal'))
  t.absent(back.knows('nox-plaza'))
  t.ok(back.revealed('field', 0, 36))
  t.alike(back.toJSON(), saved)

  const dirty = new Atlas({
    waystones: ['nox-plaza', 'nope', 42],
    fog: { field: 'garbage', city: '1x1:/w==', 'crypt-2': '28x10:' + 'A'.repeat(48) }
  })
  t.alike(dirty.toJSON().waystones, ['nox-plaza'])
  t.alike(Object.keys(dirty.toJSON().fog), ['crypt-2'], 'bad codes and unfogged regions drop')
  t.is(Atlas.from(back), back)
  t.alike(Atlas.from(null).toJSON(), { waystones: [], fog: {} })
})

test('save: version 6 and later keep waystones and fog; old saves learn their plaza', (t) => {
  t.ok(SAVE_VERSION >= 6)
  const player = new Player()
  player.atlas.discover('meadow-east')
  player.atlas.reveal('field', 250, 38, 260, 72)
  const json = JSON.parse(JSON.stringify(player.toJSON()))
  t.is(json.version, SAVE_VERSION)
  t.alike(json.atlas.waystones, ['meadow-east'])
  const loaded = Player.fromJSON(json)
  t.ok(loaded.atlas.knows('meadow-east'))
  t.ok(loaded.atlas.revealed('field', 250, 38))

  const v5 = { version: 5, gold: 40, xp: 12, hp: 20, potions: 1, items: ['dagger'], storage: [] }
  const runa = Player.fromJSON(v5)
  t.alike(runa.atlas.toJSON(), { waystones: ['runa-plaza'], fog: {} }, 'RUNA plaza known')
  t.ok(runa.atlas.revealed('city', 0, 0) && runa.atlas.revealed('nox', 300, 190))
  t.absent(runa.atlas.revealed('field', 1, 36), 'the meadow still to explore')
  const nox = Player.fromJSON(v5, { realm: 'nox' })
  t.alike(nox.atlas.toJSON().waystones, ['nox-plaza'], 'NOX plaza for a NOX save')
  t.is(migrate(v5, { realm: 'nox' }).version, SAVE_VERSION)
  const ancient = Player.fromJSON({ level: 2, xp: 3, gold: 9 })
  t.alike(ancient.atlas.toJSON().waystones, ['runa-plaza'], 'the chain reaches v6 from v0')
})

test('discovery: walking near a stone discovers it once and the slot keeps it', (t) => {
  const saves = memorySaves()
  const game = newGame('runa', saves)
  t.alike(game.player.atlas.toJSON().waystones, ['runa-plaza'], 'a new hero knows home')
  const gate = stone('castle-gate')
  game.walker.placeAt('city', gate.x - DISCOVER_RADIUS - 1, gate.y)
  t.is(game.explore(), null, 'six columns west is not close enough to the castle gate stone')
  press(game, 'right')
  t.ok(game.player.atlas.knows('castle-gate'), 'one step closer finds it')
  t.ok(
    game.log.some((line) => line.includes('descubriste una piedra de viaje: porton del castillo'))
  )
  const lines = game.log.length
  press(game, 'right')
  t.is(game.log.length, lines, 'no second announcement')

  const nox = newGame('nox')
  t.alike(nox.player.atlas.toJSON().waystones, ['nox-plaza'], 'a NOX hero knows the NOX plaza')

  // El campo: la piedra oeste aparece caminando por el camino.
  game.field = new field.Field({ player: game.player, seed: 1 })
  for (let i = 0; i < 12; i++) press(game, 'right')
  t.ok(game.player.atlas.knows('meadow-west'))
  t.ok(game.player.atlas.revealed('field', 12, 36))
  game.saveCurrent()
  const loaded = new Runa({ presence: false, saves })
  t.ok(loaded.loadSlot(1))
  t.ok(loaded.player.atlas.knows('castle-gate') && loaded.player.atlas.knows('meadow-west'))
  t.ok(loaded.player.atlas.revealed('field', 12, 36), 'fog survives the slot')
  t.alike(saves.records.get(1).player.atlas.waystones, ['runa-plaza', 'castle-gate', 'meadow-west'])
})

test('travel rules: what refuses a trip', (t) => {
  const knows = (id) => id !== 'nox-plaza'
  const city = { knows, region: 'city', x: 10, y: 10 }
  t.ok(travelCheck(city, 'meadow-east').ok)
  t.is(travelCheck(city, 'nox-plaza').reason, 'unknown')
  t.is(travelCheck(city, 'atlantis').reason, 'missing')
  t.is(travelCheck({ ...city, fighting: true }, 'meadow-east').reason, 'combat')
  t.is(travelCheck({ ...city, duel: true }, 'meadow-east').reason, 'duel')
  t.is(travelCheck({ ...city, challenge: true }, 'meadow-east').reason, 'challenge')
  t.is(travelCheck({ ...city, region: 'crypt-2' }, 'meadow-east').reason, 'crypt')
  t.is(travelCheck({ ...city, region: 'camp:colmillo-rojo' }, 'meadow-east').reason, 'camp')
  t.is(travelCheck({ ...city, region: 'boss' }, 'meadow-east').reason, 'boss')
  const plaza = stone('runa-plaza')
  t.is(travelCheck({ ...city, x: plaza.x + 2, y: plaza.y }, 'runa-plaza').reason, 'here')
  t.ok(travelCheck({ ...city, x: plaza.x + 9, y: plaza.y }, 'runa-plaza').ok, 'farther is a trip')
  t.ok(travelCheck({ ...city, region: 'castle' }, 'runa-plaza').ok, 'the castle can travel')
  t.ok(travelCheck({ ...city, region: 'coliseum' }, 'runa-plaza').ok, 'outside a duel')
  t.is(discovery.TRAVEL_FEE, 0, 'travel is free')
  t.is(travelCheck({ ...city, fee: 5, gold: 4 }, 'meadow-east').reason, 'gold', 'a fee needs gold')
  t.ok(travelCheck({ ...city, fee: 5, gold: 5 }, 'meadow-east').ok)
  for (const reason of Object.keys(discovery.REASONS)) {
    t.ok(discovery.REASONS[reason].length > 10, `${reason} has a sentence`)
  }
})

test('fast travel: city to meadow to NOX, and within the meadow', (t) => {
  const game = newGame()
  const said = listen(game)
  for (const id of ['meadow-west', 'meadow-east', 'crypt-entrance', 'nox-plaza']) {
    game.player.atlas.discover(id)
  }
  const west = stone('meadow-west')
  t.ok(game.fastTravel('meadow-west').ok)
  t.is(game.field.mode, 'field', 'a fresh meadow')
  t.alike({ x: game.field.player.x, y: game.field.player.y }, { x: west.x, y: west.y })
  t.alike(said[said.length - 1], { mapId: 'field', x: west.x, y: west.y }, 'presence hears it')
  t.ok(game.player.atlas.revealed('field', west.x, west.y), 'the arrival clears the fog')
  t.ok(game.log.some((line) => line.includes('viaje rapido: porton oeste de la pradera')))

  const meadow = game.field
  const crypt = stone('crypt-entrance')
  t.ok(game.fastTravel('crypt-entrance').ok)
  t.is(game.field, meadow, 'the same meadow: foes stay where they were')
  t.alike({ x: game.field.player.x, y: game.field.player.y }, { x: crypt.x, y: crypt.y })
  t.is(game.fastTravel('crypt-entrance').reason, 'here', 'already there')

  const plaza = stone('nox-plaza')
  t.ok(game.fastTravel('nox-plaza').ok)
  t.is(game.field, null, 'off the meadow')
  t.alike(
    { map: game.walker.mapId, x: game.walker.x, y: game.walker.y },
    { map: 'nox', x: plaza.x, y: plaza.y }
  )
  t.alike(said[said.length - 1], { mapId: 'nox', x: plaza.x, y: plaza.y })

  const east = stone('meadow-east')
  t.ok(game.fastTravel('meadow-east').ok)
  t.alike({ x: game.field.player.x, y: game.field.player.y }, { x: east.x, y: east.y })
  t.ok(game.fastTravel('runa-plaza').ok, 'home again')
  t.is(game.walker.mapId, 'city')
  t.is(game.player.gold, 30, 'free: the purse did not move')

  // Desde el castillo tambien se viaja.
  game.walker.placeAt('castle', 56, 36)
  game.castleReturn = { mapId: 'city', x: 160, y: 54 }
  t.ok(game.fastTravel('meadow-west').ok)
  t.is(game.castleReturn, null, 'the castle door return is forgotten')
})

test('fast travel: refused in a fight, a duel, a challenge, the crypt, a camp and the ruins', (t) => {
  const game = newGame()
  for (const s of WAYSTONES) game.player.atlas.discover(s.id)
  t.ok(game.fastTravel('meadow-west').ok)
  const foe = game.field.foes.find((f) => !f.dead)
  game.field.player.x = foe.x - 1
  game.field.player.y = foe.y
  game.move(1, 0)
  t.ok(game.field.combat, 'a fight started')
  const at = { x: game.field.player.x, y: game.field.player.y }
  const refused = game.fastTravel('runa-plaza')
  t.is(refused.reason, 'combat')
  t.ok(game.field.combat, 'still fighting')
  t.alike({ x: game.field.player.x, y: game.field.player.y }, at, 'did not move')
  t.ok(game.log[game.log.length - 1].includes('no podes viajar durante un combate'))
  press(game, 'm')
  t.absent(game.travelOpen, 'm in a fight does not open the list')
  t.is(estado.live(game).atlas.travel.blocked, 'combat', 'the page knows why')

  const inside = (place) => {
    game.field = place
    return game.fastTravel('runa-plaza').reason
  }
  t.is(inside(new Dungeon({ player: game.player, floor: 1 })), 'crypt')
  t.is(inside(new BarbarianCamp({ player: game.player, campId: 'colmillo-rojo' })), 'camp')
  t.is(inside(new BossZone({ player: game.player })), 'boss')

  game.field = null
  game.walker.placeAt('city', 160, 130)
  game.duelInvite = { direction: 'out', duelId: 'x', peerId: 'p', name: 'Beto' }
  t.is(game.fastTravel('meadow-west').reason, 'challenge')
  game.duelInvite = null
  game.startDuel({ id: 'rival', name: 'Beto' })
  t.ok(game.duel && game.duel.active)
  t.is(game.fastTravel('meadow-west').reason, 'duel')
  t.is(game.walker.mapId, 'coliseum', 'the duel keeps the hero in the Coliseum')
})

test('terminal: M lists the stones, Enter travels, E at a stone opens it', (t) => {
  const game = newGame()
  game.update({ type: 'resize', width: 100, height: 30 })
  game.player.atlas.discover('meadow-east')
  press(game, 'm')
  t.ok(game.travelOpen)
  const screen = style.stripAnsi(game.view())
  const lines = screen.split('\n')
  t.is(lines.length, 30, 'exactly the terminal height')
  t.ok(screen.includes('PIEDRAS DE VIAJE'))
  t.ok(screen.includes('conocidas 2/7'))
  t.ok(screen.includes('plaza de RUNA') && screen.includes('porton este de la pradera'))
  t.ok(screen.includes('??? 5 sin descubrir'), 'the missing ones are counted, not named')
  t.absent(screen.includes('porton del castillo'), 'an unknown stone is not named')
  t.is(estado.overlayOf(game), 'travel', 'the page sees the list as an overlay')
  t.ok(estado.live(game).atlas.travel.open)

  // Un idioma u otro: la lista sale en ingles con la tabla de lib/locales.
  game.language = 'en'
  const english = style.stripAnsi(game.view())
  t.ok(english.includes('WAYSTONES') && english.includes('RUNA plaza'), 'translated')
  game.language = 'es'

  const list = game.travelList()
  t.is(list[game.travelCursor].id, 'runa-plaza', 'the cursor starts on a known stone')
  press(game, 'down')
  t.is(list[game.travelCursor].id, 'meadow-east', 'down skips the unknown ones')
  press(game, 'down')
  t.is(list[game.travelCursor].id, 'meadow-east', 'and stops at the last known')
  press(game, 'enter')
  t.absent(game.travelOpen, 'travelling closes the list')
  t.is(game.field.mode, 'field')
  t.is(game.field.player.x, stone('meadow-east').x)

  press(game, 'm')
  t.ok(game.travelOpen)
  press(game, 'escape')
  t.absent(game.travelOpen, 'escape closes it')

  // E sobre la piedra abre la lista; un paso al costado de la piedra tambien.
  const near = estado.nearOf(game)
  t.alike(near, { kind: 'waystone', id: 'meadow-east', name: 'porton este de la pradera' })
  press(game, 'e')
  t.ok(game.travelOpen, 'E at the stone opens the list')
  t.ok(style.stripAnsi(game.view()).includes('estas aca'), 'the current stone is marked')
  press(game, 'e')
  t.absent(game.travelOpen)

  t.ok(game.fastTravel('runa-plaza').ok)
  const plaza = stone('runa-plaza')
  t.alike({ x: game.walker.x, y: game.walker.y }, { x: plaza.x, y: plaza.y })
  t.alike(estado.nearOf(game), { kind: 'waystone', id: 'runa-plaza', name: 'plaza de RUNA' })
  t.ok(style.stripAnsi(game.view()).includes('piedra de viaje plaza de RUNA | e viajar'))
  press(game, 'e')
  t.ok(game.travelOpen, 'E at the city stone opens the list too')
  press(game, 'escape')

  // En el mapa de la terminal cada piedra es (*) si se conoce y (?) si no.
  const marks = game.waystoneMarks('city')
  t.is(marks.length, 6, 'three cells per stone in RUNA')
  const at = (x, y) => marks.find((mark) => mark.x === x && mark.y === y)
  t.is(at(plaza.x, plaza.y).glyph, '*')
  t.is(at(stone('castle-gate').x, stone('castle-gate').y).glyph, '?')
  game.walker.placeAt('city', plaza.x + 12, plaza.y)
  t.ok(style.stripAnsi(game.view()).includes('(*)'), 'the city view draws the stone')
  const meadow = new field.Field({ seed: 1 })
  const portal = stone('colossus-portal')
  const rows = meadow.render(meadow.width, meadow.height, false, game.waystoneMarks('field'))
  t.is(rows[portal.y].slice(portal.x - 1, portal.x + 2), '(?)', 'the portal stone beside its art')
  const west = stone('meadow-west')
  t.is(
    rows[west.y][west.x],
    meadow.render(meadow.width, meadow.height, false)[west.y][west.x],
    'a gate drawing covers its stone'
  )
})

test('estado: the page gets stones, fog and travel state', (t) => {
  const game = newGame()
  let atlas = estado.live(game).atlas
  t.is(atlas.discovered.block, BLOCK)
  t.alike(atlas.discovered.waystones, ['runa-plaza'])
  t.alike(atlas.discovered.fog, {}, 'nothing explored yet')
  t.ok(atlas.discovered.foggy.includes('field') && atlas.discovered.foggy.includes('crypt-3'))
  t.ok(atlas.discovered.foggy.includes('camp:cuervos-ceniza'))
  t.is(atlas.fog, null, 'RUNA has no fog')
  t.is(atlas.waystones.length, WAYSTONES.length)
  const plaza = atlas.waystones.find((s) => s.id === 'runa-plaza')
  t.ok(plaza.known && !plaza.here)
  t.ok(plaza.u > 0 && plaza.u < 1 && plaza.v > 0 && plaza.v < 1)
  t.alike(atlas.travel, { open: false, blocked: null, text: '', fee: 0 })
  const first = estado.live(game).atlas.discovered
  t.is(estado.live(game).atlas.discovered, first, 'cached while nothing changes')

  game.player.atlas.discover('meadow-west')
  t.ok(game.fastTravel('meadow-west').ok)
  atlas = estado.live(game).atlas
  t.not(atlas.discovered, first, 'rebuilt after a change')
  t.ok(atlas.fog.code.startsWith('65x18:'), 'the meadow fog for the minimap')
  t.is(atlas.discovered.fog.field, atlas.fog.code)
  const west = atlas.waystones.find((s) => s.id === 'meadow-west')
  t.ok(west.here, 'standing on it')
  t.is(estado.live(game).near.kind, 'waystone')
  t.ok(DISCOVER_RADIUS >= 4)
})
