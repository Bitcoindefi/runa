'use strict'

// El capitulo del sur (lib/sur, docs/sur.md): el relato en orden, sin que nadie lo
// gane a golpes, y apagado mientras no se pida.

const { test } = require('brittle')
const fs = require('bare-fs')
const os = require('bare-os')
const path = require('bare-path')

const { Runa, awayMapId } = require('../lib/game.js')
const { SaveStore } = require('../lib/saves.js')
const { t: translate, withLanguage } = require('../lib/locale.js')
const sur = require('../lib/sur/index.js')
const stub = require('../scripts/navegador/sin-sur.js')
const { SOURCE, TALE, ADDED } = require('../lib/sur/relato.js')
const { PLACES, WIDTH, HEIGHT, ROWS, tileAt, isWalkable } = require('../lib/sur/costa.js')
const { Sinulu, STAGES, RULES, pieceSpots, vdist } = require('../lib/sur/sinulu.js')
const { TASKS } = require('../lib/sur/vista.js')
const { press, playUntil, think, walkTo, near } = require('./sur-heroe.js')

const root = path.join(__dirname, '..')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const plain = (text) => text.replace(new RegExp('\\u001b\\[[0-9;]*m', 'g'), '')
const words = (game) => game.log.map((line) => (typeof line === 'string' ? line : line.text))

function newGame(opts = {}) {
  const game = new Runa({ presence: false, sur: true, ...opts })
  press(game, 'enter')
  for (const sequence of 'Ilse') {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  press(game, 'enter')
  game.update({ type: 'resize', width: 110, height: 32 })
  return game
}

/** Una partida ya en la costa, con la pantalla de fuentes leida. */
function onTheCoast(opts) {
  const game = newGame(opts)
  press(game, 'b')
  press(game, 'e')
  return game
}

function tempSaves(t) {
  const dir = path.join(os.tmpdir(), `runa-sur-${Date.now()}-${Math.floor(Math.random() * 1e5)}`)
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

test('sur: se puede sacar de la partida y del paquete, sin perder el progreso', (t) => {
  const game = newGame({ sur: undefined })
  t.is(game.surEnabled, false, 'una partida sin el capitulo')
  press(game, 'b')
  t.absent(game.field, 'el bote no existe')
  t.absent(
    words(game).some((line) => /costa del sur/.test(line)),
    'ni se nombra'
  )

  const build = read('scripts/build-juego.js')
  t.ok(build.includes("const SUR = path.join(SHIMS, 'sin-sur.js')"))
  t.ok(/RUNA_SUR === '0' \? \{ path: SUR \} : undefined/.test(build), 'va salvo que se saque')
  t.ok(/sur: cmd\.flags\.chapters !== false/.test(read('bin.mjs')), 'y en la terminal tambien')
  const own = Object.keys(sur).filter((name) => read('lib/game.js').includes(`sur.${name}`))
  for (const name of own) t.ok(name in stub, `el reemplazo tiene ${name}`)
  t.is(stub.AVAILABLE, false)
  const text = read('scripts/navegador/sin-sur.js')
  t.absent(/sinulu|picaflor|alesna/i.test(text), 'el reemplazo no cuenta nada del relato')
  t.absent(
    /sinulu|picaflor|alesna/i.test(read('lib/game.js') + read('lib/locales/en.json')),
    'el texto del relato vive solo en lib/sur'
  )
  const saved = { stage: 'ojos', rewarded: false, seen: true }
  const away = { sur: null }
  t.is(stub.restore(away, { sur: saved }), false)
  t.alike(stub.saveState(away), saved, 'sin el capitulo el progreso no se pierde')
})

test('sur: la pantalla de fuentes se abre la primera vez y dice todo', (t) => {
  const game = newGame()
  press(game, 'b')
  t.is(game.field.mode, 'sur')
  t.ok(game.surPage, 'antes de jugar, de donde viene')
  const seen = plain(game.view())
  for (const part of [SOURCE.people, SOURCE.place, 'Lehmann-Nitsche', 'Martin Gusinde', '1937']) {
    t.ok(seen.includes(part), part)
  }
  t.ok(seen.includes('viven hoy en Argentina y en Chile'), 'en presente')
  for (const line of [...TALE, ...ADDED]) t.ok(seen.includes(line), line)

  game.update({ type: 'resize', width: 64, height: 16 })
  t.absent(plain(game.view()).includes('volaron lejos'), 'en una ventana chica no entra')
  for (let i = 0; i < 60; i++) press(game, 'down')
  t.ok(plain(game.view()).includes('volaron lejos'), 'pero se llega bajando')
  press(game, 'e')
  t.is(game.surPage, null)

  while (walkTo(game, near(PLACES.notice, 4)));
  press(game, 'e')
  t.ok(game.surPage, 'el cartel del bote la vuelve a abrir')
})

test('sur: el mapa se puede recorrer entero', (t) => {
  t.is(ROWS.length, HEIGHT)
  t.ok(ROWS.every((row) => row.length === WIDTH))
  const seen = new Set([PLACES.arrival.x + ',' + PLACES.arrival.y])
  const queue = [PLACES.arrival]
  while (queue.length) {
    const at = queue.shift()
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const x = at.x + dx
      const y = at.y + dy
      if (seen.has(x + ',' + y) || !isWalkable(x, y)) continue
      seen.add(x + ',' + y)
      queue.push({ x, y })
    }
  }
  const reach = (place, range) =>
    [...seen].some((id) => {
      const [x, y] = id.split(',').map(Number)
      return vdist(x, y, place.x, place.y) <= range
    })
  t.ok(seen.has(PLACES.boat.x + ',' + PLACES.boat.y), 'el bote')
  t.is(tileAt(PLACES.boat.x, PLACES.boat.y), 'B')
  t.ok(reach(PLACES.fire, 5), 'el fogon')
  t.ok(reach(PLACES.feet, RULES.reach), 'los pies de Sinulu')
  t.ok(reach(PLACES.hut, RULES.fireRadius), 'el fuego de la choza')
  const spots = pieceSpots()
  t.is(spots.length, RULES.pieces)
  t.ok(
    spots.every((spot) => seen.has(spot.x + ',' + spot.y)),
    'los ocho pedazos'
  )
})

test('sur: el relato entero, solo con las teclas, en el orden de la fuente', (t) => {
  const game = onTheCoast()
  const stages = []
  const xp = game.player.xp
  const end = playUntil(game, 'fin', 9000, (g) => {
    const { stage } = g.field.sinulu
    if (stages[stages.length - 1] !== stage) stages.push(stage)
  })
  t.ok(end > 0, `termina en ${Math.round(end / 15)} segundos`)
  t.alike(stages, STAGES.slice(), 'ninguna etapa se saltea')
  const said = words(game).join('\n')
  t.ok(said.includes('el corazon revienta'))
  t.ok(said.includes('terminaste el relato'))
  t.is(game.player.xp, xp + sur.REWARD_XP, 'la experiencia')
  t.is(game.player.gold, 30, 'sin oro: el relato no se cobra')
  t.absent(plain(game.view()).includes('=/|\\='), 'de la choza quedan cenizas')
  t.ok(plain(game.view()).includes('fin del relato'))

  // El bote devuelve a la ciudad, y volver a tomarlo empieza el relato otra vez.
  game.field.player.x = PLACES.boat.x
  game.field.player.y = PLACES.boat.y - 1
  press(game, 'down')
  t.absent(game.field)
  t.is(game.walker.mapId, 'city')
  press(game, 'b')
  t.is(game.surPage, null, 'las fuentes no se abren solas dos veces')
  t.is(game.field.sinulu.stage, 'espina')
  t.ok(playUntil(game, 'fin', 9000) > 0)
  t.is(game.player.xp, xp + sur.REWARD_XP, 'la experiencia es una sola vez')
})

test('sur: a golpes no se gana', (t) => {
  const game = onTheCoast()
  for (const stage of STAGES.slice(0, 5)) {
    game.field.sinulu.enter(stage, game.field.time, true)
    const before = JSON.stringify(game.field.sinulu.toJSON())
    game.field.player.x = Math.round(game.field.sinulu.x) - 5
    game.field.player.y = Math.round(game.field.sinulu.y) + 1
    for (let i = 0; i < 200; i++) press(game, 'f')
    t.is(JSON.stringify(game.field.sinulu.toJSON()), before, `${stage}: sigue igual`)
  }
  t.absent('hp' in game.field.snapshot().sinulu, 'no tiene barra de vida')
})

test('sur: caer no borra lo andado y se puede salir de abajo de Sinulu', (t) => {
  const game = onTheCoast()
  const { field } = game
  field.sinulu.enter('ojos', field.time, true)
  Object.assign(field.player, { x: field.sinulu.x, y: field.sinulu.y })
  const from = field.player.x
  for (let i = 0; i < 5; i++) press(game, 'left')
  t.is(field.player.x, from - 5, 'sale caminando')

  let falls = 0
  Object.assign(field.player, { x: field.sinulu.x - 2, y: field.sinulu.y + 1 })
  for (let i = 0; i < 1500 && !falls; i++) {
    game.update({ type: 'tick' })
    if (words(game).some((line) => /las mujeres te levantan/.test(line))) falls++
  }
  t.is(falls, 1, 'quieto debajo del pie, cae')
  t.is(field.sinulu.stage, 'ojos', 'la misma etapa, desde su principio')
  t.is(game.player.hp, game.player.maxHp, 'con toda la vida')
  t.is(game.field, field, 'sin volver a la ciudad ni perder nada')
  t.ok(vdist(field.player.x, field.player.y, PLACES.fire.x, PLACES.fire.y) <= 8, 'en el fogon')
})

test('sur: los golpes pesan lo mismo en cualquier nivel', (t) => {
  const share = (maxhp) => {
    const one = new Sinulu({ stage: 'ojos' })
    const player = { x: one.x, y: one.y + 1, hp: maxhp, maxhp }
    for (let time = 1; time < 200 && player.hp === maxhp; time++) one.tick(player, time)
    return (maxhp - player.hp) / maxhp
  }
  t.ok(Math.abs(share(20) - share(400)) < 0.03)
  t.ok(share(20) < 0.5, 'dos pisotones no alcanzan para caer')
})

test('sur: un pedazo olvidado se levanta, y un golpe lo vuelve pedazo', (t) => {
  const one = new Sinulu({ stage: 'pedazos' })
  // Las mujeres, quietas, para que no levanten ninguno.
  one.women = []
  const player = { x: PLACES.arrival.x, y: PLACES.arrival.y, hp: 20, maxhp: 20 }
  let time = 0
  while (!one.pieces.some((piece) => piece.state === 'de pie') && time < 2000) {
    one.tick(player, ++time)
  }
  const risen = one.pieces.find((piece) => piece.state === 'de pie')
  t.ok(risen, 'se levanta')
  Object.assign(player, { x: risen.x + 1, y: risen.y })
  one.strike(player, 1, time)
  t.is(risen.state, 'suelo', 'se quiebra')
  t.is(one.stage, 'pedazos', 'igual hay que echarlos todos al fuego')
})

test('sur: se guarda y se retoma; sin el capitulo, el heroe aparece en su ciudad', (t) => {
  const saves = tempSaves(t)
  const game = onTheCoast({ saves })
  t.ok(playUntil(game, 'ojos', 9000) > 0)
  game.saveCurrent()
  const slot = game.activeSlot

  const back = new Runa({ presence: false, sur: true, saves })
  back.loadSlot(slot)
  t.is(back.field.mode, 'sur')
  t.is(back.field.sinulu.stage, 'ojos')
  t.ok(back.field.canStand(back.field.player.x, back.field.player.y))
  t.is(back.surPage, null)

  const without = new Runa({ presence: false, saves })
  without.loadSlot(slot)
  t.absent(without.field, 'no abre lo que no tiene')
  t.is(without.walker.mapId, 'city')
  without.saveCurrent()

  const again = new Runa({ presence: false, sur: true, saves })
  again.loadSlot(slot)
  press(again, 'b')
  t.is(again.field.sinulu.stage, 'ojos', 'el progreso sobrevivio')
})

test('sur: es un lugar aparte para el resto del juego', (t) => {
  const game = onTheCoast()
  t.is(awayMapId(game.field), 'sur', 'los demas no lo ven parado en la pradera')
  t.is(game.whereabouts().region, 'sur')
  press(game, 't')
  t.ok(game.field, 't no saca de la costa')
  t.ok(words(game).some((line) => /subi al bote/.test(line)))
  t.is(game.companion(), null, 'el companero no entra')
  let fights = 0
  for (let i = 0; i < 400; i++) {
    think(game)
    game.update({ type: 'tick' })
    if (game.field.combat) fights++
  }
  t.is(fights, 0, 'nunca abre el combate por turnos')
  const inside = newGame()
  inside.walker.travel('castle')
  press(inside, 'b')
  t.absent(inside.field, 'el bote sale desde la ciudad, no desde el castillo')
})

test('sur: todo lo que se lee esta en ingles', (t) => {
  const spanish = /\b(el|la|las|los|del|una|que|para|con|tu|esta|hay|falta|fuego|pedazo)\b/i
  const lines = new Set([...sur.page().lines.map((line) => line.text), sur.page().title])
  const game = onTheCoast()
  const note = (g) => {
    const snap = g.field.snapshot()
    lines.add(sur.caption(snap)).add(sur.footer(snap)).add(sur.area(snap))
    lines.add('una mujer: ' + g.field.sinulu.womanLine())
  }
  t.ok(playUntil(game, 'fin', 9000, note) > 0)
  note(game)
  for (const line of words(game).filter((one) => !/bienvenido|rey|nivel/.test(one))) lines.add(line)
  // Lo que una partida bien jugada no llega a decir.
  for (const file of ['sinulu.js', 'zona.js', 'index.js']) {
    for (const [, text] of read('lib/sur/' + file).matchAll(/text: '([^']+)'|say\('([^']+)'\)/g)) {
      if (text) lines.add(text)
    }
  }
  for (const line of lines) {
    if (!line) continue
    const en = withLanguage('en', () => translate(line))
    // Los nombres propios no se traducen.
    const rest = en.replace(/Tierra del Fuego|Museo de La Plata/g, '')
    t.absent(spanish.test(rest), `${line} -> ${en}`)
  }
})

test('sur en 3D: la pagina no lleva ni una palabra del relato', (t) => {
  const tale = /sinulu|picaflor|alesna|hummingbird|lehmann|gusinde|yag[aá]n/i
  for (const name of fs.readdirSync(path.join(root, 'scripts'))) {
    if (!/\.(m?js|html)$/.test(name)) continue
    t.absent(tale.test(read('scripts/' + name)), `scripts/${name}`)
  }
  const viewer = read('scripts/tripo-viewer.js')
  const gate = viewer.indexOf("if (process.env.RUNA_SUR !== '0') {")
  t.ok(gate > 0)
  for (const [at] of ["'sur', 'costa-3d.js'", "'sur', 'piedra.js'"].map((x) => [
    viewer.indexOf(x)
  ])) {
    t.ok(at > gate, 'los modulos de la costa se sacan con RUNA_SUR=0')
  }
  for (const file of ['tripo-estado.js', 'tripo-juego.js']) {
    for (const [, name] of read('scripts/' + file).matchAll(/\b(?:sur|southern)\.(\w+)\(/g)) {
      t.is(typeof stub[name], 'function', `el reemplazo tiene ${name} (${file})`)
      t.absent(stub[name]({ field: null }), `${name} del reemplazo no da nada`)
    }
  }
})

test('sur en 3D: lo que ve la pagina sigue al juego y no lo toca', (t) => {
  const game = onTheCoast()
  const seen = new Map()
  const uses = []
  const { field } = game
  const interact = field.interact
  field.interact = function (...args) {
    const { near: hint } = sur.view(game)
    const out = interact.apply(this, args)
    uses.push(hint && hint.kind)
    return out
  }
  let same = true
  let bounded = true
  let lost = false
  // La marca puede ir sobre el fogon o los pies: alcanza con poder pararse al lado.
  const reachable = ({ x, y }) =>
    [-4, -2, 0, 2, 4].some((dx) => isWalkable(Math.round(x) + dx, Math.round(y)))
  const end = playUntil(game, 'fin', 9000, (g) => {
    const before = JSON.stringify(g.field.sinulu)
    const view = sur.view(g)
    same = same && JSON.stringify(g.field.sinulu) === before
    const parts = [view.x, view.y, ...view.rings.map((one) => one.charge)]
    bounded = bounded && parts.every(Number.isFinite)
    bounded = bounded && view.rings.every((one) => one.charge >= 0 && one.charge <= 1)
    if (!seen.has(view.stage)) seen.set(view.stage, { huts: new Set(), targets: 0, rings: 0 })
    const note = seen.get(view.stage)
    note.huts.add(view.hut)
    if (view.target) note.targets++
    if (view.rings.length) note.rings++
    if (view.target && !reachable(view.target)) lost = true
  })
  t.ok(end > 0)
  t.ok(same, 'mirar no cambia nada')
  t.ok(bounded, 'todo es dibujable')
  t.absent(lost, 'la marca cae siempre donde se puede llegar')
  t.ok(uses.length >= 7, `la E sirvio ${uses.length} veces`)
  t.ok(
    uses.every((kind) => kind === 'use'),
    'y la pagina decia que servia'
  )
  t.alike([...seen.keys()], STAGES.slice(), 'cada etapa')
  t.ok(seen.get('ojos').rings && seen.get('corazon').rings, 'los golpes se avisan')
  t.ok(seen.get('alesna').targets && seen.get('fuego').targets, 'dice adonde ir')
  t.alike([...seen.get('fuego').huts], ['entera', 'arde'])
  t.alike([...seen.get('fin').huts], ['ceniza'])
  t.is(sur.view(newGame()), null, 'fuera de la costa no hay nada que ver')
})

test('sur en 3D: sus carteles tambien estan en ingles', (t) => {
  const lines = [...Object.values(TASKS)]
  for (const [, text] of read('lib/sur/vista.js').matchAll(/'([a-z][a-z ]+ [a-z ]+)'/g)) {
    // 'de pie' es un estado, no un cartel.
    if (!['use strict', 'de pie'].includes(text)) lines.push(text)
  }
  t.ok(lines.length > 18)
  for (const line of lines) {
    const en = withLanguage('en', () => translate(line))
    t.ok(en && en !== line, `${line} -> ${en}`)
  }
})
