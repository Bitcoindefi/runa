'use strict'

// El capitulo del norte (lib/norte, docs/norte.md): el monte y el valle, cada uno con
// lo suyo.

const { test } = require('brittle')
const fs = require('bare-fs')
const os = require('bare-os')
const path = require('bare-path')

const { Runa, awayMapId } = require('../lib/game.js')
const { SaveStore } = require('../lib/saves.js')
const { t: translate, withLanguage } = require('../lib/locale.js')
const norte = require('../lib/norte/index.js')
const stub = require('../scripts/navegador/sin-norte.js')
const { STORIES } = require('../lib/norte/relato.js')
const { MAPS, CHANNEL, isWalkable, tileAt, vdist } = require('../lib/norte/mapas.js')
const { Monte } = require('../lib/norte/monte.js')
const { Valle } = require('../lib/norte/valle.js')
const { TASKS, USES } = require('../lib/norte/vista.js')
const { press, playUntil, walkTo, near } = require('./norte-heroe.js')

const { PLACES, STAGES } = norte
const root = path.join(__dirname, '..')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const plain = (text) => text.replace(new RegExp('\\u001b\\[[0-9;]*m', 'g'), '')
const words = (game) => game.log.map((line) => (typeof line === 'string' ? line : line.text))
const OWN = /carancho|pilaga|qaqadel|calchaqu|pata de lanza|frente de hierro|spear leg/i

function newGame(opts = {}) {
  const game = new Runa({ presence: false, norte: true, ...opts })
  press(game, 'enter')
  for (const sequence of 'Ilse') {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  press(game, 'enter')
  game.update({ type: 'resize', width: 110, height: 32 })
  return game
}

function choose(game, place) {
  press(game, 'n')
  if (place === 'valle') press(game, 'down')
  press(game, 'e')
}

/** Una partida ya en el lugar, con la pantalla de fuentes leida. */
function at(place, opts) {
  const game = newGame(opts)
  choose(game, place)
  press(game, 'e')
  return game
}

function tempSaves(t) {
  const dir = path.join(os.tmpdir(), `runa-norte-${Date.now()}-${Math.floor(Math.random() * 1e5)}`)
  t.teardown(() => fs.rmSync(dir, { recursive: true, force: true }))
  return new SaveStore(dir)
}

test('norte: se puede sacar de la partida y del paquete, sin perder el progreso', (t) => {
  const game = newGame({ norte: undefined })
  t.is(game.norteEnabled, false, 'una partida sin el capitulo')
  press(game, 'n')
  t.is(game.nortePage, null, 'el camino no existe')
  t.absent(
    words(game).some((line) => /capitulo del norte/.test(line)),
    'ni se nombra'
  )
  t.ok(/RUNA_NORTE === '0' \? \{ path: NORTE \} : undefined/.test(read('scripts/build-juego.js')))
  t.ok(/norte: cmd\.flags\.chapters !== false/.test(read('bin.mjs')), 'va tambien en la terminal')
  for (const file of ['lib/game.js', 'scripts/tripo-estado.js', 'scripts/tripo-juego.js']) {
    for (const [, name] of read(file).matchAll(/\b(?:norte|northern)\.(\w+)\(/g)) {
      t.is(typeof stub[name], 'function', `el reemplazo tiene ${name} (${file})`)
    }
  }
  const files = ['bin.mjs', 'lib/game.js', 'lib/render.js', 'lib/locales/en.json']
  const pages = fs.readdirSync(path.join(root, 'scripts')).filter((x) => /\.(m?js|html)$/.test(x))
  for (const file of [...files, ...pages.map((name) => 'scripts/' + name)]) {
    t.absent(OWN.test(read(file)), `${file}: el texto del capitulo vive solo en lib/norte`)
  }
  t.absent(OWN.test(read('scripts/navegador/sin-norte.js')))
  const viewer = read('scripts/tripo-viewer.js')
  const gate = viewer.indexOf("if (process.env.RUNA_NORTE !== '0') {")
  t.ok(gate > 0 && viewer.indexOf("'monte-3d.js'") > gate && viewer.indexOf("'valle-3d.js'") > gate)

  const saved = { monte: { stage: 'ave' }, valle: { stage: 'agua' } }
  const away = {}
  t.is(stub.restore(away, { norte: saved }), false)
  t.alike(stub.saveState(away), saved, 'sin el capitulo el progreso no se pierde')
})

test('norte: se elige un lugar y antes de jugar dice de donde viene', (t) => {
  const game = newGame()
  press(game, 'n')
  const fork = plain(game.view())
  for (const place of PLACES) t.ok(fork.includes(STORIES[place].title), STORIES[place].title)
  press(game, 'escape')
  t.is(game.nortePage, null)
  t.absent(game.field, 'se puede no ir')

  for (const place of PLACES) {
    choose(game, place)
    t.is(game.field.place, place)
    const seen = plain(game.view())
    const { head, sources, today, tells, added } = STORIES[place]
    for (const line of [head, ...sources, today, ...tells, ...added]) {
      t.ok(seen.includes(line), line)
    }
    t.ok(/viven hoy/.test(today), 'en presente')
    const other = STORIES[PLACES.find((one) => one !== place)]
    t.absent(seen.includes(other.head), 'cada pueblo en su lugar')
    game.update({ type: 'resize', width: 64, height: 16 })
    for (let i = 0; i < 60; i++) press(game, 'down')
    t.ok(plain(game.view()).includes(tells[tells.length - 1].slice(0, 30)), 'se llega bajando')
    game.update({ type: 'resize', width: 110, height: 32 })
    press(game, 'e')
    while (walkTo(game, near(MAPS[place].places.notice, 3)));
    press(game, 'e')
    t.is(game.nortePage.place, place, 'el cartel de la entrada la vuelve a abrir')
    press(game, 'escape')
    norte.leave(game)
  }
})

test('norte: los mapas se pueden recorrer enteros', (t) => {
  for (const place of PLACES) {
    const map = MAPS[place]
    const { places } = map
    t.is(map.rows.length, map.height)
    t.ok(map.rows.every((row) => row.length === map.width))
    const seen = new Set([places.arrival.x + ',' + places.arrival.y])
    const queue = [places.arrival]
    while (queue.length) {
      const one = queue.shift()
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ]) {
        const [x, y] = [one.x + dx, one.y + dy]
        if (seen.has(x + ',' + y) || !isWalkable(map, x, y)) continue
        seen.add(x + ',' + y)
        queue.push({ x, y })
      }
    }
    const reach = (goal, range) =>
      [...seen].some((id) => {
        const [x, y] = id.split(',').map(Number)
        return vdist(x, y, goal.x, goal.y) <= range
      })
    for (const exit of places.exits) {
      t.is(tileAt(map, exit.x, exit.y), '<')
      t.ok(seen.has(exit.x + ',' + exit.y), `${place}: la salida de ${exit.x}`)
    }
    const goals =
      place === 'monte'
        ? [...places.trunks, ...places.children, places.shelter, places.hearth]
        : [...places.houses, ...places.pircas, ...places.blocks, ...places.terraces, places.load]
    for (const goal of goals) t.ok(reach(goal, 4), `${place}: ${goal.x},${goal.y}`)
  }
  const legs = new Set(CHANNEL.map((cell) => cell.leg))
  t.ok(legs.size >= 3, 'la acequia tiene un tramo por tapon')
})

test('norte: los dos lugares enteros, solo con las teclas', (t) => {
  const game = newGame()
  const { xp } = game.player
  let won = 0
  for (const place of PLACES) {
    choose(game, place)
    press(game, 'e')
    const stages = []
    const end = playUntil(game, 'fin', 9000, (g) => {
      const { stage } = g.field.scene
      if (stages[stages.length - 1] !== stage) stages.push(stage)
      if (g.field.combat) t.fail('abrio el combate por turnos')
    })
    t.ok(end > 0, `${place} termina en ${Math.round(end / 15)} segundos`)
    t.alike(stages, STAGES[place].slice(), 'ninguna etapa se saltea')
    won++
    t.is(game.player.xp, xp + won * norte.REWARD_XP, 'la experiencia')
    t.is(game.player.gold, 30, 'sin oro: esto no se cobra')
    t.ok(plain(game.view()).includes(TASKS[place].fin.slice(0, 20)))

    // La salida del otro lado devuelve a la ciudad.
    const exit = MAPS[place].places.exits[1]
    for (let i = 0; i < 400 && game.field; i++) {
      if (!walkTo(game, near(exit, 1))) press(game, place === 'monte' ? 'right' : 'left')
    }
    t.absent(game.field)
    t.is(game.walker.mapId, 'city')
  }
  // Volver a entrar lo empieza otra vez, y la experiencia es una sola vez.
  choose(game, 'valle')
  t.is(game.nortePage, null, 'las fuentes no se abren solas dos veces')
  t.is(game.field.scene.stage, 'aviso')
  t.ok(playUntil(game, 'fin', 9000) > 0)
  t.is(game.player.xp, xp + 2 * norte.REWARD_XP)
})

test('norte: en el monte a golpes no se gana, y caer no borra lo andado', (t) => {
  const game = at('monte')
  const { field } = game
  for (const stage of ['hierro', 'lanza', 'ave']) {
    field.scene.enter(stage, field.time, true)
    Object.assign(field.player, { x: field.scene.foe.x - 2, y: field.scene.foe.y })
    for (let i = 0; i < 200; i++) press(game, 'f')
    t.is(field.scene.stage, stage, `${stage}: sigue igual`)
    t.is(field.scene.score, 0)
  }
  field.scene.enter('jaguar', field.time, true)
  Object.assign(field.player, { x: field.scene.foe.x - 2, y: field.scene.foe.y })
  for (let i = 0; i < 50; i++) press(game, 'f')
  t.is(field.scene.score, 0, 'al jaguar hay que esperarlo')

  let fell = false
  for (let i = 0; i < 1500 && !fell; i++) {
    game.update({ type: 'tick' })
    fell = words(game).some((line) => /te cuida hasta que te levantas/.test(line))
  }
  t.ok(fell, 'quieto en el pasto, cae')
  t.is(field.scene.stage, 'jaguar', 'la misma etapa, desde su principio')
  t.is(game.player.hp, game.player.maxHp, 'con toda la vida')
  t.is(game.field, field, 'sin volver a la ciudad')
})

test('norte: los golpes del monte pesan lo mismo en cualquier nivel', (t) => {
  const share = (maxhp) => {
    const one = new Monte({ stage: 'hierro' })
    const player = { x: one.foe.x - 4, y: one.foe.y, hp: maxhp, maxhp }
    for (let time = 1; time < 300 && player.hp === maxhp; time++) one.tick(player, time)
    return (maxhp - player.hp) / maxhp
  }
  t.ok(share(20) > 0)
  t.ok(Math.abs(share(20) - share(400)) < 0.03)
  t.ok(share(20) < 0.5, 'dos golpes no alcanzan para caer')
})

test('norte: en el valle nadie pega; la guardia y el viento te hacen volver', (t) => {
  const { places } = MAPS.valle
  const one = new Valle()
  const player = { x: 120, y: 20, hp: 20, maxhp: 20 }
  const seen = []
  for (let time = 1; time < 600 && !seen.length; time++) seen.push(...one.tick(player, time))
  t.is(seen[0].type, 'norte-caught')
  t.alike({ x: player.x, y: player.y }, places.arrival, 'a la entrada, sin un golpe')
  t.is(player.hp, 20)

  // Entre las canas no se lo ve, aunque el farol le pase por arriba.
  const cane = { x: 0, y: 0 }
  const row = MAPS.valle.rows.findIndex((text, y) => y > 19 && text.slice(112).includes('c'))
  Object.assign(cane, { x: 112 + MAPS.valle.rows[row].slice(112).indexOf('c') + 2, y: row })
  t.is(tileAt(MAPS.valle, cane.x, cane.y), 'c')
  const hidden = { ...cane, hp: 20, maxhp: 20 }
  const night = new Valle()
  let lit = 0
  for (let time = 1; time < 900; time++) {
    t.absent(night.tick(hidden, time).length && 'algo lo vio')
    if (night.patrols.some((p) => near(night.lightOf(p), 9)(hidden.x, hidden.y))) lit++
  }
  t.ok(lit > 0, `la luz le paso por arriba ${lit} cuadros`)

  const hill = new Valle({ stage: 'cuesta' })
  t.is(hill.people.length, 6, 'la caravana entera')
  const open = { x: 88, y: 21, hp: 20, maxhp: 20 }
  const safe = { x: places.pircas[1].x, y: places.pircas[1].y + 1, hp: 20, maxhp: 20 }
  const other = new Valle({ stage: 'cuesta' })
  for (let time = 1; time < 165; time++) {
    hill.tick(open, time)
    other.tick(safe, time)
  }
  t.ok(open.x > 92, 'al descubierto el viento lo baja')
  t.is(safe.x, places.pircas[1].x, 'atras de la pirca no')
  t.is(open.hp, 20)
  t.alike(
    hill.strike().map((e) => e.type),
    ['norte-hint'],
    'la F no hace nada'
  )

  const water = new Valle({ stage: 'agua' })
  const last = { ...places.blocks[2], hp: 20, maxhp: 20 }
  t.is(water.act(last, 1)[0].type, 'norte-hint', 'el agua se destapa de arriba para abajo')
  t.is(water.opened, 0)
})

test('norte: se guarda y se retoma; sin el capitulo, el heroe aparece en su ciudad', (t) => {
  const saves = tempSaves(t)
  const game = at('monte', { saves })
  t.ok(playUntil(game, 'lanza', 9000) > 0)
  game.saveCurrent()
  const slot = game.activeSlot

  const back = new Runa({ presence: false, norte: true, saves })
  back.loadSlot(slot)
  t.is(back.field.place, 'monte')
  t.is(back.field.scene.stage, 'lanza')
  t.ok(back.field.canStand(back.field.player.x, back.field.player.y))
  t.is(back.nortePage, null)

  const without = new Runa({ presence: false, saves })
  without.loadSlot(slot)
  t.absent(without.field, 'no abre lo que no tiene')
  t.is(without.walker.mapId, 'city')
  without.saveCurrent()

  const again = new Runa({ presence: false, norte: true, saves })
  again.loadSlot(slot)
  choose(again, 'monte')
  t.is(again.field.scene.stage, 'lanza', 'el progreso sobrevivio')
  norte.leave(again)
  choose(again, 'valle')
  t.is(again.field.scene.stage, 'aviso', 'cada lugar guarda el suyo')
})

test('norte: es un lugar aparte para el resto del juego', (t) => {
  for (const place of PLACES) {
    const game = at(place)
    t.is(awayMapId(game.field), 'norte-' + place, 'los demas no lo ven parado en la pradera')
    t.is(game.whereabouts().region, 'norte-' + place)
    press(game, 't')
    t.ok(game.field, 't no saca de ahi')
    t.ok(words(game).some((line) => /segui el camino hasta la salida/.test(line)))
    t.is(game.companion(), null, 'el companero no entra')
  }
  const inside = newGame()
  inside.walker.travel('castle')
  press(inside, 'n')
  t.is(inside.nortePage, null, 'el camino sale desde la ciudad, no desde el castillo')
})

test('norte: todo lo que se lee esta en ingles', (t) => {
  const spanish = /\b(el|la|las|los|del|una|que|para|con|tu|esta|hay|falta|fuego|agua|chicos)\b/i
  const lines = new Set([USES, ...PLACES.map((p) => TASKS[p])].flatMap(Object.values))
  const page = (state) => {
    const { title, footer, lines: all } = norte.page(state)
    for (const text of [title, footer, ...all.map((line) => line.text)]) lines.add(text)
  }
  page({ choose: true, cursor: 0 })
  page({ choose: true, cursor: 1 })
  for (const place of PLACES) {
    page({ place })
    const game = at(place)
    const note = (g) => {
      const snap = g.field.snapshot()
      lines.add(norte.caption(snap)).add(norte.footer(snap)).add(norte.area(snap)).add(snap.zone)
    }
    t.ok(playUntil(game, 'fin', 9000, note) > 0)
    for (const line of words(game).filter((one) => !/bienvenido|rey|nivel/.test(one))) {
      lines.add(line)
    }
  }
  // Lo que una partida bien jugada no llega a decir.
  for (const file of ['monte.js', 'valle.js', 'zona.js', 'index.js', 'vista.js']) {
    for (const line of read('lib/norte/' + file).split('\n')) {
      if (/^\s*(\*|\/)|use strict/.test(line)) continue
      for (const [, text] of line.matchAll(/'([^']*)'/g)) if (/\w \w/.test(text)) lines.add(text)
    }
  }
  t.ok(lines.size > 130, `${lines.size} carteles`)
  for (const line of lines) {
    if (!line || !/[a-z]/.test(line)) continue
    const en = withLanguage('en', () => translate(line))
    t.ok(en !== line, `traducido: ${line}`)
    t.absent(spanish.test(en), `${line} -> ${en}`)
  }
})

test('norte en 3D: lo que ve la pagina sigue al juego y no lo toca', (t) => {
  t.is(norte.view(newGame()), null, 'fuera del norte no hay nada que ver')
  for (const place of PLACES) {
    const game = at(place)
    const { field } = game
    const seen = new Map()
    let same = true
    let bounded = true
    let lost = null
    const reachable = ({ x, y }) =>
      [-4, -2, 0, 2, 4].some((dx) => field.isWalkable(Math.round(x) + dx, Math.round(y)))
    const end = playUntil(game, 'fin', 9000, (g) => {
      const before = JSON.stringify(g.field.scene)
      const view = norte.view(g)
      JSON.stringify(view)
      same = same && JSON.stringify(g.field.scene) === before
      const spots = [view.creature, view.bird, ...(view.patrols || []), ...(view.people || [])]
      for (const one of spots.filter(Boolean)) {
        bounded = bounded && one.x >= 0 && one.y >= 0 && one.x < field.width && one.y < field.height
      }
      bounded = bounded && view.rings.every((one) => one.charge >= 0 && one.charge <= 1)
      if (view.target && !reachable(view.target)) lost = view.target
      const note = seen.get(view.stage) || { targets: 0, rings: 0 }
      if (view.target) note.targets++
      note.rings += view.rings.length
      seen.set(view.stage, note)
    })
    t.ok(end > 0)
    t.ok(same, 'mirar no cambia nada')
    t.ok(bounded, 'todo queda adentro del mapa')
    t.absent(lost, 'la marca cae siempre donde se puede llegar')
    t.alike([...seen.keys()], STAGES[place].slice())
    t.ok(
      [...seen].every(([, note]) => note.targets),
      'cada etapa dice adonde ir'
    )
    const warned = [...seen].filter(([, note]) => note.rings).map(([stage]) => stage)
    t.alike(warned, place === 'monte' ? ['jaguar', 'hierro', 'lanza', 'ave'] : [])
  }
})
