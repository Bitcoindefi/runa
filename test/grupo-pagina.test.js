const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const { ADVENTURERS } = require('../lib/aventureros.js')
const { Field } = require('../lib/field.js')
const { Runa } = require('../lib/game.js')
const { t: say, withLanguage } = require('../lib/locale.js')
const { MAPS } = require('../lib/map.js')
const { CONTRACT, terms } = require('../lib/party.js')
const estado = require('../scripts/tripo-estado.js')
const datos = require('../scripts/tripo-grupo-datos.mjs')
const movil = require('../scripts/tripo-movil.mjs')

// Lo que la pagina 3D muestra del grupo (lib/party.js): lo que sabe de la partida
// (tripo-estado.js) y lo que se lee en el panel, la ficha y los botones.

const en = (a) => a
const es = (a, b) => b
const trIn = (language) => (text) => withLanguage(language, () => say(String(text)))
const same = (text) => text

const press = (game, name) => game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })

function newGame(gold = 500) {
  const game = new Runa({ presence: false, scripts: false })
  game.update({ type: 'resize', width: 100, height: 30 })
  press(game, 'enter')
  for (const sequence of 'Ada') {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  press(game, 'enter')
  game.player.gold = gold
  return game
}

const bruno = MAPS.city.npcs.find((npc) => npc.id === 'bruno')
const atTavern = (game) => game.walker.placeAt('city', bruno.x, bruno.y + 1)

// Al lado de Odo en la pradera, quieto un rato.
function besideOdo(game) {
  const field = (game.field = new Field({ player: game.player, seed: 7 }))
  field.graceUntil = Infinity
  const odo = field.patrols.band.find((one) => one.who.id === 'odo')
  field.patrols.pause(odo, 60)
  Object.assign(field.player, { x: odo.x - 1, y: odo.y })
  return field
}

test('grupo: at the tavern the page knows who can be asked, until someone is hired', (t) => {
  const game = newGame()
  t.is(estado.partyOf(game).hire, null, 'nobody to ask at the start')
  t.is(datos.hireHere(estado.live(game)), null)

  atTavern(game)
  const st = estado.live(game)
  t.alike(st.party.hire, { kind: 'tavern', name: bruno.name, id: null, busy: false })
  t.is(st.party.ally, null)
  t.is(st.overlay, null)
  t.is(datos.hireHere(st).kind, 'tavern')
  t.ok(datos.offersHire(st, bruno), 'the innkeeper has the button')
  t.absent(datos.offersHire(st, { id: 'alma', name: 'Alma' }), 'and nobody else')
  t.absent(datos.offersHire(st, null))

  press(game, 'u')
  t.is(estado.overlayOf(game), 'party')
  t.is(datos.hireHere(estado.live(game)), null, 'the list is open already')
  press(game, 'enter')
  press(game, 'enter')
  const after = estado.live(game)
  t.is(after.overlay, null, 'the deal closes it')
  t.is(after.party.ally.id, 'dara')
  t.ok(after.party.beside)
  t.is(after.party.said.id, 'dara')
  t.ok(after.party.hire, 'the innkeeper is still there')
  t.is(datos.hireHere(after), null, 'but one goes at a time')
  t.absent(datos.offersHire(after, bruno))
})

test('grupo: in the meadow only the one beside the hero has the button', (t) => {
  const game = newGame()
  besideOdo(game)
  const st = estado.live(game)
  t.alike(st.party.hire, { kind: 'field', name: 'Odo', id: 'odo', busy: false })
  t.is(st.person.id, 'odo')
  t.ok(datos.offersHire(st, { id: 'odo', name: 'Odo' }))
  t.absent(datos.offersHire(st, { id: 'dara', name: 'Dara' }))

  const busy = { ...st, party: { ...st.party, hire: { ...st.party.hire, busy: true } } }
  t.is(datos.hireHere(busy), null, 'not while they fight')
  for (const more of [
    { overlay: 'inventory' },
    { invite: { direction: 'out', name: 'Eva' } },
    { duel: true },
    { combat: true },
    { fight: {} },
    { title: true },
    { naming: true }
  ]) {
    t.is(datos.hireHere({ ...st, ...more }), null, 'U would not open: ' + Object.keys(more)[0])
  }
  t.is(datos.hireHere(null), null)
  t.is(datos.hireHere({}), null)

  press(game, 'u')
  press(game, 'enter')
  press(game, 'enter')
  t.is(estado.live(game).party.ally.id, 'odo')
})

test('grupo: the card shows the life of the fight, and says when they are out', (t) => {
  const game = newGame()
  t.is(datos.cardOf(estado.live(game)), null)
  t.is(datos.cardOf(null), null)
  game.player.hire('dara')
  const st = estado.live(game)
  const full = game.player.ally.maxhp
  t.alike(datos.cardOf(st), {
    id: 'dara',
    name: 'Dara',
    hp: full,
    maxhp: full,
    left: CONTRACT,
    out: false,
    beside: true
  })
  const fight = { ...st, fight: { ally: { id: 'dara', hp: 3, maxhp: full } } }
  t.is(datos.cardOf(fight).hp, 3)
  t.is(datos.cardOf(fight, 9).hp, 9, 'what is seen goes first')
  t.is(datos.cardOf({ ...st, fight: { ally: null } }).hp, full)

  const card = datos.cardOf(fight)
  t.is(datos.cardText(card, en).bar, `Dara 3/${full}`)
  t.is(datos.cardText(card, en).side, '10 fights')
  t.is(datos.cardText({ ...card, left: 1 }, es).side, '1 pelea')
  t.is(datos.cardText({ ...card, beside: false }, en).side, 'waits outside')

  game.player.party[0].hp = 0
  const down = datos.cardOf(estado.live(game))
  t.ok(down.out)
  t.is(datos.cardText(down, en).bar, 'Dara out', 'in words, not only a color')
  t.is(datos.cardText(down, es).bar, 'Dara fuera')
  t.ok(datos.cardText(down, en).full.includes('healed at the church or the tavern'))
})

test('grupo: the panel says why not, and asks twice for the money and for goodbye', (t) => {
  const game = newGame(60)
  press(game, 'u')
  let view = datos.panelOf(game.partyModel(), en, trIn('en'))
  t.is(view.rows.length, ADVENTURERS.length)
  t.is(view.mate, null)
  t.is(view.dismiss, null)
  t.is(view.rows[0].state, 'not here')
  t.is(view.hire.ok, false)
  t.is(view.detail.no, 'Not now: Dara is out in the meadow; the tavern can send word')

  press(game, 'escape')
  atTavern(game)
  press(game, 'u')
  view = datos.panelOf(game.partyModel(), en, trIn('en'))
  const deal = terms('dara', 1)
  t.is(view.gold, 'Gold 60')
  t.is(view.rows[0].state, 'for hire')
  t.is(view.detail.no, '')
  t.is(view.hire.label, `Hire for ${deal.price} gold`)
  t.absent(view.hire.confirm)
  t.is(view.warn, '')
  const poor = view.rows.find((row) => !row.ok)
  t.is(poor.state, 'not enough gold')

  press(game, 'enter')
  view = datos.panelOf(game.partyModel(), en, trIn('en'))
  t.ok(view.hire.confirm)
  t.is(view.hire.label, `Confirm: pay ${deal.price} gold`)
  t.ok(view.warn.includes('does not come back'))
  // Lo que hace el panel al elegir otra fila.
  game.partyCursor = 1
  game.partyConfirm = ''
  view = datos.panelOf(game.partyModel(), en, trIn('en'))
  t.is(view.cursor, 1)
  t.is(view.detail.name, ADVENTURERS[1].name)
  t.is(view.warn, '', 'the deal was with another one')
  game.partyCursor = 0
  press(game, 'enter')
  press(game, 'enter')
  t.is(game.player.ally.id, 'dara')

  press(game, 'u')
  view = datos.panelOf(game.partyModel(), en, trIn('en'))
  t.is(view.mate.name, 'Dara')
  t.is(view.mate.craft, 'Spear')
  t.is(view.mate.left, '10 fights left')
  t.is(view.mate.out, '')
  t.is(view.mate.share, 1)
  t.is(view.rows[0].state, 'with you')
  t.is(view.rows[1].state, 'one at a time')
  t.is(view.hire.ok, false)
  t.is(view.dismiss.label, 'Dismiss Dara')
  press(game, 'x')
  view = datos.panelOf(game.partyModel(), en, trIn('en'))
  t.ok(view.dismiss.confirm)
  t.ok(view.warn.includes('gold you paid does not come back'))
  press(game, 'x')
  t.is(game.player.ally, null)

  game.player.gold = 60
  game.player.hire('dara')
  game.player.party[0].hp = 0
  view = datos.panelOf(game.partyModel(), es, trIn('es'))
  t.ok(view.mate.out.includes('iglesia o en la taberna'))
  t.is(view.mate.share, 0)
})

test('grupo: the panel is whole in both languages', (t) => {
  const game = newGame(60)
  atTavern(game)
  press(game, 'u')
  const texts = (value) =>
    typeof value === 'string'
      ? [value]
      : value && typeof value === 'object'
        ? Object.values(value).flatMap(texts)
        : []
  const spanish = /\b(oro|peleas?|vida|nivel|contratar|vos|lanza|espada|arco|martillo|de|la|del)\b/i
  const check = (label) => {
    for (let i = 0; i < ADVENTURERS.length; i++) {
      game.partyCursor = i
      const english = texts(datos.panelOf(game.partyModel(), en, trIn('en')))
      const left = english.filter((text) => spanish.test(text))
      t.alike(left, [], `${label}, ${ADVENTURERS[i].id}: nothing in Spanish`)
      const all = [...english, ...texts(datos.panelOf(game.partyModel(), es, trIn('es')))]
      t.absent(
        all.some((text) => /undefined|NaN|null/.test(text)),
        'nothing missing'
      )
    }
  }
  check('tavern')
  game.partyCursor = 0
  press(game, 'enter')
  check('asking')
  game.player.hire('dara')
  check('hired')
  t.is(datos.seconds(es, 1.25), '1,3')
  t.is(datos.seconds(en, 2), '2.0')
  for (const { craft } of ADVENTURERS) t.ok(datos.craftName(es, craft), craft)
  t.is(datos.craftName(en, 'constructor'), '')
})

test('grupo: the last line of the game is seen also with a full log', (t) => {
  const log = Array.from({ length: 40 }, (_, i) => 'line ' + i)
  const before = log.slice()
  t.is(datos.newLine(before, log), '')
  log.push('te faltan 20 de oro')
  log.shift()
  t.is(datos.newLine(before, log), 'te faltan 20 de oro')
  t.is(datos.newLine(null, log), '')
  t.is(datos.newLine([], []), '')
})

test('grupo: on a phone the log names buttons, not keys', (t) => {
  const game = newGame()
  const lines = []
  const last = () => lines.push(game.log.at(-1))
  atTavern(game)
  game.interactNpc(bruno)
  lines.push(game.log.find((line) => line.includes('se contratan')))
  press(game, 'u')
  press(game, 'enter')
  last()
  press(game, 'enter')
  press(game, 'u')
  press(game, 'x')
  last()
  t.is(lines.filter(Boolean).length, 3)
  for (const [language, tr, keys] of [
    ['es', same, /pulsa|\bx\b|\bu\b|enter/],
    ['en', trIn('en'), /press|\bx\b|\bu\b|enter/]
  ]) {
    for (const line of lines) {
      const text = movil.touchText(language, tr(line))
      t.absent(keys.test(text), text)
    }
  }
})

test('grupo: the page has every module it imports, and the panel is wired', (t) => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '../scripts', file), 'utf8')
  const viewer = read('tripo-viewer.js')
  const page = read('tripo-heroe.html')
  for (const source of [page, read('tripo-grupo.js'), read('tripo-pradera.js')]) {
    for (const [, name] of source.matchAll(/^\s*(?:import|\}).* from '\.\/([\w-]+\.js)'/gm)) {
      t.ok(viewer.includes(`'${name}':`), name)
    }
  }
  t.ok(page.includes('partyUi.sync(st, session)'))
  t.ok(page.includes('partyUi.hud(st'))
})
