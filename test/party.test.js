const { test } = require('brittle')
const party = require('../lib/party.js')
const en = require('../lib/locales/en.json')
const { ADVENTURERS } = require('../lib/aventureros.js')
const { COMBAT_RULES, RETREAT, playTurn } = require('../lib/combat-rules.js')
const { Field } = require('../lib/field.js')
const { t: translated, withLanguage } = require('../lib/locale.js')
const { MAPS } = require('../lib/map.js')
const { Player, SAVE_VERSION, migrate, xpToLeave } = require('../lib/shop.js')
const { Runa } = require('../lib/game.js')
const { TPS, World } = require('../lib/world.js')

const press = (game, name) => game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })
const bare = (text) => text.replace(/\x1b\[[0-9;]*m/g, '')
const xpFor = (level) =>
  Array.from({ length: level - 1 }, (_, i) => xpToLeave(i + 1)).reduce((a, b) => a + b, 0)

// Una pelea entera con F apretada. `mate` va con el contrato de ese nivel.
function brawl(kind, { weapon = 'sword', level = 3, mate = null, gold = 1000 } = {}) {
  const player = new Player({
    xp: xpFor(level),
    gold,
    potions: 0,
    items: [weapon],
    equipped: { left_hand: weapon }
  })
  if (mate) player.hire(mate)
  const world = player.outfit(new World(kind, COMBAT_RULES))
  world.foe.x = 1
  while (!world.over && world.tick < TPS * 120) playTurn(world, undefined, world.rules)
  return { player, world }
}

function newGame() {
  const game = new Runa({ presence: false, scripts: false })
  game.update({ type: 'resize', width: 100, height: 30 })
  press(game, 'enter')
  for (const sequence of 'Ada') {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  press(game, 'enter')
  return game
}

// Al lado del posadero de la ciudad.
function atTavern(game) {
  const { x, y } = MAPS.city.npcs.find((npc) => npc.id === 'bruno')
  game.walker.placeAt('city', x, y + 1)
}

test('party: what each one asks for grows with the level, and is honest', (t) => {
  for (const who of ADVENTURERS) {
    const low = party.terms(who.id, 1)
    t.is(low.level, who.level, who.id + ' never goes below their own level')
    t.is(low.price, party.PRICE.base + party.PRICE.perLevel * low.level)
    const high = party.terms(who.id, 12)
    t.is(high.level, 12, 'and keeps up with the hero')
    t.ok(high.price > low.price && high.maxhp > low.maxhp)
    t.is(high.damage, low.damage, 'the weapon is the same')
    t.ok(low.damage >= 1 && low.seconds > 0 && low.weapon, who.id + ' has a weapon')
    t.is(low.ranged, ['bow', 'staff'].includes(who.craft), who.id)
  }
  t.is(party.terms('nadie', 3), null)
  t.is(party.terms('constructor', 3), null)
})

test('party: the lines of the companion are whole in english', (t) => {
  const said = new Set()
  for (const who of ADVENTURERS) {
    const { world } = brawl('golem', { weapon: 'dagger', mate: who.id })
    for (const line of world.log) {
      if (line.by === 'ally' || line.target === 'ally') said.add(line.text)
    }
  }
  t.ok(said.size > 4)
  for (const text of said) {
    const english = withLanguage('en', () => translated(text))
    t.absent(/\b(de|dano|golpea|pega|con|baculo)\b/.test(english), english)
  }
})

test('party: hiring pays up front, one at a time, and dismissing gives nothing back', (t) => {
  const player = new Player({ gold: 100 })
  t.is(player.ally, null)
  t.is(player.canHire('nadie').ok, false)
  const poor = new Player({ gold: 10 }).hire('dara')
  t.absent(poor.ok)
  t.ok(/^te faltan \d+ de oro$/.test(poor.reason), poor.reason)

  const { price } = party.terms('dara', 1)
  t.ok(player.hire('dara').ok)
  t.is(player.gold, 100 - price)
  t.is(player.ally.hp, player.ally.maxhp)
  t.is(player.ally.left, party.CONTRACT)
  player.gold = 1000
  t.is(player.hire('dara').reason, 'Dara ya va con vos')
  t.is(player.hire('odo').reason, 'Dara ya va con vos: entra uno solo')
  t.is(player.gold, 1000, 'a refusal is free')
  t.is(player.dismiss().id, 'dara')
  t.is(player.ally, null)
  t.is(player.gold, 1000)
})

test('party: the save keeps the contract, and an old or broken one is put right', (t) => {
  const player = new Player({ gold: 500 })
  player.hire('yara')
  player.party[0].hp = 5
  player.party[0].left = 4
  const raw = JSON.parse(JSON.stringify(player.toJSON()))
  t.is(raw.version, SAVE_VERSION)
  t.alike(Object.keys(raw.party[0]).sort(), ['hp', 'id', 'left', 'level'], 'only what changes')
  t.alike(Player.fromJSON(raw).party, player.party)

  const old = { ...raw, version: 8 }
  delete old.party
  t.is(migrate(old).version, SAVE_VERSION)
  t.alike(Player.fromJSON(old).party, [])
  t.is(Player.fromJSON(old).gold, player.gold)

  const full = party.allyLife(4)
  for (const [broken, want] of [
    [null, []],
    ['dara', []],
    [[null, 3, { id: 'nadie', left: 5 }], []],
    [[{ id: 'yara', level: 4, hp: 5, left: 0 }], []],
    [[{ id: 'yara', level: 4, hp: 1e9, left: 99 }], [{ id: 'yara', level: 4, hp: full, left: 10 }]],
    [[{ id: 'yara', level: 4, hp: -3, left: 2 }], [{ id: 'yara', level: 4, hp: 0, left: 2 }]],
    [[{ id: 'yara', level: 'x', left: 2 }], [{ id: 'yara', level: 4, hp: full, left: 2 }]]
  ]) {
    t.alike(party.cleanParty(broken), want, JSON.stringify(broken))
  }
  const two = ['dara', 'odo'].map((id) => ({ id, level: 5, hp: 9, left: 3 }))
  t.is(party.cleanParty(two).length, party.PARTY_MAX)
})

test('party: a contract counts finished fights, not retreats', (t) => {
  const { player, world } = brawl('slime', { mate: 'dara' })
  t.is(world.over, 'ganaste')
  const first = player.settle(world)
  t.is(first.party.left, party.CONTRACT - 1)
  t.is(first.party.fought, true)
  t.is(first.gold, new Player().settle(brawl('slime').world).gold, 'the hero keeps all the gold')

  const flight = player.outfit(new World('slime', COMBAT_RULES))
  flight.over = RETREAT
  t.is(player.settle(flight).party.left, party.CONTRACT - 1, 'a retreat is not a fight')

  player.party[0].left = 1
  const last = player.outfit(new World('slime', COMBAT_RULES))
  last.over = 'ganaste'
  const end = player.settle(last).party
  t.ok(end.gone)
  t.is(player.ally, null, 'and then they move on')
})

test('party: whoever falls waits for a healer, and falling with the hero heals both', (t) => {
  const player = new Player({ gold: 500 })
  player.hire('dara')
  player.party[0].hp = 0
  t.ok(player.ally.out)
  const world = player.outfit(new World('slime', COMBAT_RULES))
  t.is(world.ally, null, 'out of the fight')
  world.over = 'ganaste'
  const crew = player.settle(world).party
  t.is(crew.fought, false)
  t.is(crew.left, party.CONTRACT - 1, 'the contract is by fights')
  t.ok(player.healParty())
  t.absent(player.healParty(), 'once')
  t.is(player.ally.hp, player.ally.maxhp)

  player.party[0].hp = 3
  const lost = player.outfit(new World('slime', COMBAT_RULES))
  lost.over = 'moriste'
  player.settle(lost)
  t.is(player.ally.hp, player.ally.maxhp)
})

test('party: a fight without a companion is the same as ever', (t) => {
  const log = (rules) => {
    const world = new World('golem', rules)
    world.foe.x = 1
    while (!world.over && world.tick < TPS * 60) playTurn(world, undefined, world.rules)
    return world.log.map((one) => [one.tick, one.text])
  }
  t.alike(log(COMBAT_RULES), log({ ...COMBAT_RULES, allyDraw: 0 }))
})

test('party: the companion fights beside the hero without taking over the turn', (t) => {
  const { world } = brawl('golem', { mate: 'dara' })
  const log = world.log
  const mine = log.filter((one) => one.type === 'hit' && one.by === 'ally')
  t.ok(mine.length >= 2, 'they strike')
  t.ok(mine.every((one) => one.who === 'dara' && one.weapon === 'spear' && one.amount >= 1))
  t.ok(/^Dara pega \d+ con lanza/.test(mine[0].text), mine[0].text)

  // Uno de cada allyDraw golpes del monstruo es para el companero.
  const theirs = log.filter((one) => one.type === 'hit' && one.by === 'foe')
  theirs.forEach((one, i) => {
    const turn = i % COMBAT_RULES.allyDraw === COMBAT_RULES.allyDraw - 1
    t.is(one.target === 'ally', turn, `blow ${i + 1}`)
  })
  const heroBlows = log.filter((one) => one.type === 'hit' && one.by === 'hero').length
  t.is(world.blows, heroBlows + theirs.length, 'their blows do not end the turn')
})

test('party: with the guard up every blow is for the hero, and a fallen one draws none', (t) => {
  const world = new World('golem', COMBAT_RULES)
  world.join(party.fighter(party.contract('dara', 3)))
  world.foe.x = world.hero.x + 1
  world.foeBlows = COMBAT_RULES.allyDraw - 1
  t.is(world.target(), 'ally')
  world.stance = 'guard'
  t.is(world.target(), 'hero')
  world.stance = null
  world.ally.hp = 1
  world.foe.cooldownLeft = 0
  world.hero.cooldownLeft = 99
  world.step()
  t.is(world.ally.hp, 0)
  t.is(world.log.at(-1).type, 'down')
  t.is(world.log.at(-1).text, 'Dara queda fuera de combate')
  world.foeBlows = COMBAT_RULES.allyDraw - 1
  t.is(world.target(), 'hero')
  t.is(world.over, null, 'the fight goes on')

  const far = new World('skeleton', COMBAT_RULES)
  far.join(party.fighter(party.contract('yara', 3)))
  far.foe.x = far.hero.x + 1
  far.foeBlows = COMBAT_RULES.allyDraw - 1
  t.is(far.target(), 'hero', 'an archer stands out of reach')
})

test('party: they help, and the hardest foes still win', (t) => {
  for (const { id } of ADVENTURERS) {
    for (const [kind, weapon, level] of [
      ['golem', 'dagger', 1],
      ['skeleton_knight', 'sword', 3]
    ]) {
      const alone = brawl(kind, { weapon, level }).world
      const both = brawl(kind, { weapon, level, mate: id }).world
      t.is(both.over, 'ganaste', `${id} against ${kind}`)
      t.ok(both.hero.hp > alone.hero.hp && both.tick < alone.tick, 'better off than alone')
    }
    const king = brawl('skeleton_king', { weapon: 'spear', level: 5, mate: id }).world
    t.is(king.over, 'moriste', id + ' does not carry a hero to the king')
  }
})

test('party: at the tavern, U offers all of them and asks twice for the money', (t) => {
  const game = newGame()
  game.player.gold = 100
  atTavern(game)
  t.ok(bare(game.view()).includes('u contratar'))
  game.update({ type: 'resize', width: 80, height: 24 })
  t.ok(bare(game.view()).includes('u contratar'), 'whole at 80 columns too')
  press(game, 'u')
  t.ok(game.partyOpen)
  const model = game.partyModel()
  t.is(model.spot.kind, 'tavern')
  t.alike(
    model.rows.map((row) => row.id),
    ADVENTURERS.map((who) => who.id)
  )
  t.ok(model.rows[0].ok && model.rows[0].here)

  const { x } = game.walker
  press(game, 'd')
  t.is(game.walker.x, x, 'the hero stands still while the list is open')
  press(game, 'enter')
  t.is(game.player.ally, null)
  t.is(game.partyModel().confirm, 'hire:dara')
  press(game, 'down')
  t.is(game.partyModel().confirm, '', 'moving on calls it off')
  press(game, 'up')
  press(game, 'enter')
  press(game, 'enter')
  t.is(game.player.ally.id, 'dara')
  t.is(game.player.gold, 100 - party.terms('dara', 1).price)
  t.absent(game.partyOpen, 'the deal closes the list')
  t.is(game.partySaid.text, party.adventurer('dara').yes)
  press(game, 'u')
  t.ok(game.partyModel().rows[0].hired)
  // El contrato no sube de nivel con el heroe; lo que piden los demas, si.
  const { level, maxhp } = game.player.ally
  game.player.xp = xpFor(8)
  const [mine, other] = game.partyModel().rows
  t.alike([mine.level, mine.maxhp], [level, maxhp], 'the contract stays as it was signed')
  t.is(other.level, party.terms(other.id, 8).level)
  game.player.xp = 0

  press(game, 'x')
  t.ok(game.player.ally, 'the first X only warns')
  press(game, 'x')
  t.is(game.player.ally, null)
  t.is(game.partySaid.text, party.adventurer('dara').bye)
  t.is(game.partySaid.n, 2)
  press(game, 'u')
  press(game, 'escape')
  t.absent(game.partyOpen)

  game.walker.placeAt('city', MAPS.city.spawn.x, MAPS.city.spawn.y)
  press(game, 'u')
  press(game, 'enter')
  press(game, 'enter')
  t.is(game.player.ally, null, 'far from the tavern nobody is hired')
})

test('party: in the meadow the one beside the hero can be hired, and leaves the patrol', (t) => {
  const game = newGame()
  game.player.gold = 500
  const field = (game.field = new Field({ player: game.player, seed: 7 }))
  field.graceUntil = Infinity
  const band = () => field.patrols.band.map((one) => one.who.id)
  const odo = field.patrols.band.find((one) => one.who.id === 'odo')
  field.patrols.pause(odo, 60)
  Object.assign(field.player, { x: odo.x - 1, y: odo.y })
  t.is(game.partySpot().name, 'Odo')
  press(game, 'u')
  t.is(game.partyModel().rows[game.partyCursor].id, 'odo', 'it opens on who is there')
  t.absent(game.partyModel().rows[0].ok, 'and nobody else is offered')
  press(game, 'enter')
  press(game, 'enter')
  t.is(game.player.ally.id, 'odo')
  field.tick()
  t.absent(band().includes('odo'))
  t.absent((field.snapshot().people || []).some((one) => one.id === 'odo'))
  t.is(game.companion().id, 'odo')

  game.player.dismiss()
  field.tick()
  t.ok(band().includes('odo'), 'back to the round when it is over')
  const back = field.patrols.band.find((one) => one.who.id === 'odo')
  t.ok(Math.hypot(back.x - field.player.x, back.y - field.player.y) < 12, 'from where they were')
  t.is(game.companion(), null)
})

test('party: a fight in the meadow counts, closes the list and is saved half way', (t) => {
  const game = newGame()
  game.player.gold = 500
  game.player.xp = xpFor(3)
  game.player.hire('dara')
  const field = (game.field = new Field({ player: game.player, seed: 7 }))
  press(game, 'u')
  t.ok(game.partyOpen)
  const foe = field.foes.find((one) => !one.dead && one.kind === 'mosquito') || field.foes[0]
  Object.assign(field.player, { x: foe.x - 1, y: foe.y })
  field.graceUntil = 0
  for (let i = 0; i < 30 && !field.combat; i++) {
    game.partyOpen = false
    Object.assign(field.player, { x: foe.x, y: foe.y })
    game.update({ type: 'tick' })
    field.tick()
  }
  t.ok(field.combat, 'a fight starts')
  if (!field.combat) return
  const { world } = field.combat
  t.is(world.ally.id, 'dara')
  press(game, 'u')
  t.absent(game.partyOpen, 'nobody bargains in a fight')
  world.ally.hp = 7
  t.is(game.saveState().player.party[0].hp, 7)
  t.is(game.allySheet().hp, 7)
  t.ok(bare(game.view()).includes('Dara'))
})

test('party: healers heal both', (t) => {
  const game = newGame()
  game.player.gold = 100
  game.player.hire('dara')
  game.player.party[0].hp = 2
  game.interactNpc(MAPS.city.npcs.find((npc) => npc.id === 'alma'))
  t.is(game.player.ally.hp, game.player.ally.maxhp)
  game.player.party[0].hp = 2
  const { gold } = game.player
  game.interactNpc(MAPS.city.npcs.find((npc) => npc.id === 'bruno'))
  t.is(game.player.ally.hp, game.player.ally.maxhp, 'the bed is for two')
  t.is(game.player.gold, gold - 3)
})

test('party: the screen fits and is whole in both languages', (t) => {
  const game = newGame()
  game.player.gold = 60
  atTavern(game)
  press(game, 'u')
  const hire = () => {
    press(game, 'enter')
    press(game, 'u')
  }
  const states = [() => {}, () => press(game, 'enter'), hire, () => press(game, 'x')]
  states.push(() => press(game, 'down'))
  for (const [width, height] of [
    [100, 30],
    [80, 24],
    [64, 18],
    [64, 16]
  ]) {
    game.update({ type: 'resize', width, height })
    if (game.player.ally) game.player.dismiss()
    game.player.gold = 60
    game.partyCursor = 0
    game.partyConfirm = ''
    for (const step of states) {
      step()
      for (const language of ['es', 'en']) {
        game.language = language
        const lines = bare(game.view()).split('\n')
        t.ok(lines.length <= height, `${lines.length} lines of ${height}`)
        const { ally, confirm } = game.partyModel()
        const ask = { es: confirm === 'dismiss' ? 'x otra vez' : 'enter otra vez' }
        ask.en = confirm === 'dismiss' ? 'x again' : 'enter again'
        if (confirm) {
          t.ok(lines.join('\n').includes(ask[language]), `${width}x${height}: ${confirm}`)
        }
        if (ally) t.ok(lines.join('\n').includes(`${ally.hp}/${ally.maxhp}`), 'the life is whole')
        t.ok(
          lines.every((line) => line.length <= width),
          `nothing wider than ${width}`
        )
        if (language === 'es') continue
        const panel = lines.slice(1, 18).map((line) => line.slice(0, Math.floor(width * 0.6)))
        const left = /\b(oro|peleas|vida|nivel|contratar|otra vez|vos)\b/.exec(panel.join('\n'))
        t.is(left && left[0], null)
      }
    }
  }
})

test('party: every line it can say has its English', (t) => {
  for (const text of [
    'cumplio su contrato y sigue su camino',
    'necesita curarse: la iglesia o la taberna',
    'le queda 1 pelea de contrato',
    'le quedan 3 peleas de contrato',
    'en la pelea no se negocia: el grupo se arma fuera',
    'el duelo es de a dos: el grupo se arma fuera',
    'anda por la pradera; en la taberna le avisan',
    'queda fuera de combate',
    'recupera toda la vida',
    'te espera afuera del portal',
    'ya va con vos: entra uno solo'
  ]) {
    t.ok(en[text], text)
  }
})
