'use strict'

const test = require('brittle')
const { style } = require('bare-tui')

const { Runa } = require('../lib/game.js')
const { MAPS } = require('../lib/map.js')
const { Field, FIELD_GUIDES } = require('../lib/field.js')
const { ADVENTURERS } = require('../lib/aventureros.js')
const { DIALOGOS } = require('../lib/dialogos.js')
const { talks } = require('../lib/hablar.js')
const { items } = require('../lib/content.js')
const { shops } = require('../lib/shop.js')
const { World } = require('../lib/world.js')
const { t: translate, withLanguage } = require('../lib/locale.js')
const estado = require('../scripts/tripo-estado.js')
const tiendas = require('../scripts/tripo-tiendas.mjs')
const grupo = require('../scripts/tripo-grupo-datos.mjs')

const KING = DIALOGOS.aldren.quests

function press(game, name) {
  // Un Enter suelto, no el dedo apoyado.
  game.enterAt = -Infinity
  return game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })
}

function play(opts = {}) {
  const game = new Runa({ presence: false, name: 'Ada', ...opts })
  game.title = false
  return game
}

const places = new Map()
for (const map of ['city', 'castle', 'nox']) {
  for (const npc of MAPS[map].npcs) places.set(npc.id, { map, npc })
}

function stand(game, id) {
  const { map, npc } = places.get(id)
  game.walker.placeAt(map, npc.x, npc.y + 1)
}

function meet(game, id) {
  stand(game, id)
  press(game, 'e')
  return game.talk
}

const kinds = (game) => game.talk.choices.map((one) => one.kind)
const said = (game) => game.talk.choices.map((one) => one.es)

test('charla: E talks and leaves, and never accepts a quest', (t) => {
  const game = play()
  const talk = meet(game, 'aldren')
  t.alike(kinds(game), ['accept', 'ask', 'ask', 'decline'])
  t.alike(talk.lines, [places.get('aldren').npc.line, 'prueba tu valor en la pradera'])
  // La tecla apretada: abre y cierra, y no acepta nada.
  for (let i = 0; i < 9; i++) press(game, 'e')
  t.absent(game.talk)
  t.is(game.quests.king_trial.status, 'available')
  meet(game, 'aldren')
  press(game, 'escape')
  t.absent(game.talk)
  t.is(game.quests.king_trial.status, 'available')
})

test('charla: a question is answered once and the next one takes its place', (t) => {
  const game = play()
  meet(game, 'aldren')
  const [why, how] = KING.king_trial.offer
  press(game, '2')
  t.alike(game.talk.lines, [why.answers[0].es])
  t.alike(kinds(game), ['accept', 'ask', 'decline'])
  t.is(game.talk.choices[1].es, how.es)
  t.is(game.spoken.line, why.answers[0].es, 'the page reads it from here')
  t.ok(game.log.includes(`Aldren, rey de runa: ${why.answers[0].es}`))

  // Queda marcada la pregunta que sigue; arriba desde la primera va a la ultima, el no.
  t.is(game.talk.cursor, 1)
  press(game, 'up')
  press(game, 'up')
  press(game, 'enter')
  t.absent(game.talk)
  t.is(game.quests.king_trial.status, 'available', 'no is no')
  t.is(game.spoken.line, KING.king_trial.decline.answer.es)

  meet(game, 'aldren')
  t.is(game.talk.choices.length, 4, 'and he offers it again, questions and all')
  press(game, 'down')
  press(game, 'down')
  press(game, 'down')
  press(game, 'down')
  t.is(game.talk.cursor, 0, 'the list goes around')
  press(game, 'enter')
  t.is(game.quests.king_trial.status, 'active')
  t.alike(game.log.slice(-2), [
    `Aldren, rey de runa: ${KING.king_trial.accept.answer.es}`,
    'mision aceptada: elimina 3 mosquitos (0/3)'
  ])
})

test('charla: the king pays on E and the next chapter waits for a yes', (t) => {
  const game = play()
  game.quests.king_trial = { status: 'active', progress: 1 }
  t.is(meet(game, 'aldren').note, 'mosquitos 1/3')
  t.alike(kinds(game), ['ask', 'ask', 'bye'])
  press(game, 'e')

  game.quests.king_trial.progress = 3
  const { gold } = game.player
  meet(game, 'aldren')
  t.is(game.player.gold, gold + 20)
  t.alike(game.talk.lines, [KING.king_trial.paid[0].es, 'los barbaros saquean el este'])
  t.is(game.quests.barbarian_raid.status, 'available')
  press(game, '4')
  t.is(game.spoken.line, KING.barbarian_raid.decline.answer.es)
  t.is(game.quests.barbarian_raid.status, 'available')
})

test('charla: what the world already did is paid and never offered', (t) => {
  const game = play()
  game.quests.king_trial = { status: 'completed', progress: 3 }
  game.quests.barbarian_raid = { status: 'completed', progress: 2 }
  game.worldBossState = { defeated: true, hp: 0 }
  const { gold } = game.player
  meet(game, 'aldren')
  t.is(game.quests.colossus_awakening.status, 'completed')
  t.is(game.player.gold, gold + 100)
  t.alike(game.talk.lines, [
    KING.colossus_awakening.already.es,
    'RUNA te debe su paz; tu marca ya es leyenda'
  ])
  t.is(said(game)[0], DIALOGOS.aldren.topics[0].es, 'and there is still something to ask')

  const cedric = play()
  cedric.quests.mosquito_hunt = { status: 'active', progress: 20 }
  const { paid, epilogue } = DIALOGOS.cedric.quests.mosquito_hunt
  t.alike(meet(cedric, 'cedric').lines, [paid[0].es, epilogue.es])
})

test('charla: beds and prayers come first, the talk after', (t) => {
  const game = play()
  game.player.hp = 2
  stand(game, 'alma')
  press(game, 'e')
  t.is(game.player.hp, game.player.maxHp)
  t.absent(game.talk, 'one E heals')
  press(game, 'e')
  t.is(game.talk.id, 'alma', 'and the next one talks')
  press(game, 'e')

  game.player.hp = 2
  game.player.gold = 1
  t.is(meet(game, 'bruno').id, 'bruno', 'without coins for a bed he still talks')
  t.is(game.player.gold, 1)
  press(game, 'u')
  t.absent(game.talk)
  t.ok(game.partyOpen, 'U hires from the talk')
})

test('charla: P talks to the shopkeeper and the talk goes back to the shop', (t) => {
  for (const [id, open] of [
    ['brom', (game) => game.shop === 'weapons'],
    ['nox-alchemist', (game) => game.shop === 'potions'],
    ['nox-smith', (game) => game.smithy && game.smithy.id === 'nox-smith']
  ]) {
    const game = play()
    stand(game, id)
    press(game, 'e')
    t.ok(open(game) && !game.talk, id + ' opens the shop, as always')
    const lines = game.log.length
    press(game, 'p')
    t.is(game.talk.id, id)
    t.is(game.log.length, lines, 'the greeting is not said twice')
    t.is(kinds(game)[0], 'shop')
    press(game, '2')
    press(game, '1')
    t.ok(open(game) && !game.talk, id + ' goes back to the counter')
    press(game, 'p')
    press(game, 'escape')
    t.ok(open(game) && !game.talk)
    press(game, 'escape')
    t.absent(open(game))
  }

  const sira = play()
  stand(sira, 'sira')
  press(sira, 'e')
  press(sira, 'p')
  t.ok(sira.smithy && !sira.talk, 'Sira only says one line')
})

test('charla: at the counter they say what is true now, and a talk forgets a half sale', (t) => {
  const game = play()
  game.player.gold = 500
  game.player.unequip('dagger')
  meet(game, 'brom')
  const bare = game.spoken.line
  t.is(game.shop, 'weapons')
  game.cursor = 1
  press(game, 'enter')
  t.is(game.player.equipped.left_hand, 'sword')
  press(game, 'p')
  t.unlike(game.talk.lines, [bare], 'he sees the sword')
  press(game, 'escape')

  // V avisa que se pierde lo forjado; tras una charla hay que avisar de nuevo.
  game.player.forge.sword = { plus: 2, temper: null }
  press(game, 'v')
  t.is(game.shopConfirm, 'sword')
  press(game, 'p')
  press(game, 'escape')
  press(game, 'v')
  t.ok(game.player.owns('sword'), 'one V after a talk sells nothing')

  const forge = play()
  meet(forge, 'nox-smith')
  forge.smithyConfirm = 'dagger'
  press(forge, 'p')
  press(forge, 'escape')
  t.ok(forge.smithy)
  t.absent(forge.smithyConfirm)
})

test('charla: the shop footer always says how to leave', (t) => {
  for (const [language, leave] of [
    ['es', 'esc salir'],
    ['en', 'esc back']
  ]) {
    for (const width of [64, 80, 100, 120, 160]) {
      const game = play({ language })
      game.update({ type: 'resize', width, height: 30 })
      meet(game, 'brom')
      const foot = style.stripAnsi(game.view()).trimEnd().split('\n').pop().trimEnd()
      t.ok(foot.endsWith(leave), `${language} ${width}: ${foot}`)
    }
  }
})

test('charla: a held Enter says yes to nothing', (t) => {
  let at = 1000
  const enter = (game) => game.onKey({ type: 'key', is: (...keys) => keys.includes('enter') })
  const hold = (game) => {
    at += 660
    for (let i = 0; i < 40; i++) {
      enter(game)
      at += 33
    }
  }
  const game = play({ now: () => at })
  stand(game, 'aldren')
  enter(game)
  t.ok(game.talk, 'Enter also opens a talk')
  hold(game)
  t.ok(game.talk)
  t.is(game.quests.king_trial.status, 'available')

  // Despues de una pregunta queda marcada la que sigue, no el si.
  press(game, '2')
  t.is(kinds(game)[game.talk.cursor], 'ask')
  press(game, 'enter')
  t.is(kinds(game)[game.talk.cursor], 'decline', 'with no questions left, not yes either')
  t.is(game.quests.king_trial.status, 'available')

  // El desafio que corta la charla no se acepta con el Enter que iba para el rey.
  game.others = () => [{ id: 'rival', name: 'Bea', x: 1, y: 1 }]
  game.presence = { sendDuel: () => {} }
  let accepted = 0
  game.answerDuel = () => accepted++
  at += 5000
  game.handleDuelMessage({ kind: 'challenge', from: 'rival', fromName: 'Bea', duelId: 'd1' })
  t.absent(game.talk)
  at += 300
  enter(game)
  t.is(accepted, 0)
  at += 800
  enter(game)
  t.is(accepted, 1)
})

test('charla: with a challenge pending U opens no party, and a duel closes it', (t) => {
  const game = play()
  meet(game, 'bruno')
  game.duelInvite = { direction: 'out', duelId: 'd0', peerId: 'b', name: 'Beto', mine: {} }
  press(game, 'u')
  t.absent(game.partyOpen)
  t.ok(game.talk)
  game.duelInvite = null
  press(game, 'u')
  t.ok(game.partyOpen, 'without one, it does')
  game.startDuel({ id: 'b', name: 'Beto' }, { selfId: 'a' })
  t.ok(game.duel.active)
  t.absent(game.partyOpen, 'the keys go to the duel')
})

test('charla: the sheet and the log say the king is waiting for the next chapter', (t) => {
  const game = play()
  t.is(game.sheet().story, null, 'before the first one the log says it')
  game.quests.king_trial = { status: 'active', progress: 3 }
  meet(game, 'aldren')
  press(game, 'escape')
  t.is(game.quests.barbarian_raid.status, 'available')
  game.update({ type: 'resize', width: 100, height: 30 })
  t.ok(style.stripAnsi(game.view()).includes('rey: te espera'))
  t.is(
    withLanguage('en', () => translate('rey: te espera')),
    'king: awaits you'
  )
  game.log = []
  game.hintStory()
  t.alike(game.log, ['el rey Aldren te espera en el castillo'])
})

test('charla: neighbours say one line at a time and open no box', (t) => {
  const game = play()
  for (const { npc } of places.values()) {
    if (talks(npc.id)) continue
    game.interactNpc(npc)
    t.absent(game.talk, npc.id)
    game.closeSmithy()
  }
  for (const { id } of ADVENTURERS) t.absent(talks(id), id)
})

test('charla: the ranger talks in the meadow, and a monster ends it', (t) => {
  const game = play()
  const field = new Field({ player: game.player, seed: 7 })
  game.field = field
  const eira = FIELD_GUIDES[0]
  field.player.x = eira.x
  field.player.y = eira.y + 1
  press(game, 'e')
  t.is(game.talk.id, 'eira')
  game.update({ type: 'resize', width: 80, height: 24 })
  const view = style.stripAnsi(game.view())
  for (const one of game.talk.choices) t.ok(view.includes(one.es), one.es)

  field.combat = { world: new World('mosquito') }
  game.syncCombat(false)
  t.absent(game.talk)
})

test('charla: a challenge, a duel and another save close it', (t) => {
  const challenged = play()
  meet(challenged, 'aldren')
  challenged.others = () => [{ id: 'rival', name: 'Bea', x: 1, y: 1 }]
  challenged.presence = { sendDuel: () => {} }
  challenged.handleDuelMessage({
    kind: 'challenge',
    from: 'rival',
    fromName: 'Bea',
    duelId: 'd1',
    stats: null
  })
  t.absent(challenged.talk)
  t.is(challenged.duelInvite && challenged.duelInvite.direction, 'in')

  const game = play()
  meet(game, 'aldren')
  const saved = JSON.parse(JSON.stringify(game.saveState()))
  t.absent('talk' in saved, 'a talk is not saved')
  game.saves = { list: () => [], load: () => saved, save: (_, state) => state }
  t.ok(game.loadSlot(1))
  t.absent(game.talk)
})

test('charla: every talk fits the smallest terminal, in both languages', (t) => {
  const cut = []
  const offers = [
    {},
    { king_trial: 'completed' },
    { king_trial: 'completed', barbarian_raid: 'completed' }
  ]
  const active = [
    { king_trial: 'active' },
    { king_trial: 'completed', barbarian_raid: 'active' },
    { king_trial: 'completed', barbarian_raid: 'completed', colossus_awakening: 'active' }
  ]
  for (const [width, height] of [
    [64, 16],
    [80, 24]
  ]) {
    for (const language of ['en', 'es']) {
      const check = (id, quests = {}) => {
        const game = play({ language })
        game.update({ type: 'resize', width, height })
        for (const [quest, status] of Object.entries(quests)) game.quests[quest].status = status
        stand(game, id)
        press(game, 'e')
        if (!game.talk) press(game, 'p')
        // Preguntar todo, de a una, hasta que solo quede irse.
        for (;;) {
          const rows = style.stripAnsi(game.view()).split('\n')
          const view = rows.join('\n').replace(/[|\s]+/g, ' ')
          const tr = (text) => withLanguage(language, () => translate(text))
          for (const one of [...game.talk.lines, ...game.talk.choices.map(({ es }) => es)]) {
            if (width === 64 && !view.includes(tr(one))) cut.push(`${id} ${language}: ${tr(one)}`)
          }
          for (const one of game.talk.choices) {
            if (!rows.some((row) => row.includes(tr(one.es)))) cut.push(`${id}: ${tr(one.es)}`)
          }
          if (rows.length > height || rows.some((row) => row.length > width)) cut.push(id)
          const next = game.talk.choices.findIndex((one) => one.kind === 'ask')
          if (next < 0) break
          press(game, String(next + 1))
        }
      }
      for (const id of places.keys()) if (talks(id)) check(id)
      for (const quests of [...offers, ...active]) check('aldren', quests)
      check('cedric', { mosquito_hunt: 'active' })
    }
  }
  t.alike(cut, [])
})

test('charla: the page gets the words, the answers and the way in from a shop', (t) => {
  const game = play()
  t.is(estado.live(game).talk, null)
  meet(game, 'aldren')
  const st = estado.live(game)
  t.is(st.overlay, 'talk')
  t.is(st.talk.id, 'aldren')
  t.alike(st.talk.lines, game.talk.lines)
  t.is(st.talk.note, 'elimina 3 mosquitos | 20 oro, 20 exp')
  t.alike(
    st.talk.choices.map((one) => one.text),
    said(game)
  )
  press(game, 'right')
  t.is(estado.live(game).talk.cursor, 1, 'side by side, right is the next one')
  press(game, 'left')
  t.is(estado.live(game).talk.cursor, 0)
  press(game, '?')
  t.is(estado.live(game).overlay, 'controls', 'the help covers it')
  t.ok(estado.live(game).talk, 'and it is still there behind')

  const inn = play()
  meet(inn, 'bruno')
  t.is(estado.live(inn).overlay, 'talk')
  t.ok(grupo.offersHire(estado.live(inn), places.get('bruno').npc), 'U hires from the talk')

  const ids = (acts) => acts.map((act) => act.id + ':' + act.key)
  const shop = play()
  meet(shop, 'brom')
  t.ok(ids(tiendas.actionsOf(shop.shopModel())).includes('talk:p'))
  press(shop, 'p')
  t.is(estado.live(shop).overlay, 'talk', 'the talk goes in front of the shop')
  press(shop, 'e')
  t.is(estado.live(shop).overlay, 'shop')

  const forge = play()
  meet(forge, 'nox-smith')
  t.ok(ids(tiendas.forgeActionsOf(forge.smithyModel())).includes('talk:p'))
  forge.closeSmithy()
  meet(forge, 'sira')
  t.absent(ids(tiendas.forgeActionsOf(forge.smithyModel())).includes('talk:p'), 'not with Sira')
})

test('charla: the page card counts the hunt of sir Cedric', (t) => {
  const game = play()
  t.is(estado.live(game).quest, null)
  meet(game, 'cedric')
  press(game, 'enter')
  t.alike(estado.live(game).quest, { label: 'mosquitos', progress: 0, count: 20, ready: false })
  game.quests.mosquito_hunt.progress = 20
  t.ok(estado.live(game).quest.ready)
  game.title = true
  t.is(estado.live(game).quest, null)
})

test('charla: what they answer about the game is true', (t) => {
  const answers = (id, topic) =>
    DIALOGOS[id].topics.find((one) => one.id === topic).answers.map((one) => one.en)
  const price = (id) =>
    Object.values(shops)
      .flatMap((shop) => shop.sells)
      .find((good) => good.id === id).price
  t.is(price('sword'), 25)
  t.ok(answers('brom', 'which')[0].includes('twenty five coins'))
  t.is(price('shield'), 30)
  t.is(items.shield.defense, 2)
  t.ok(answers('vera', 'first')[0].includes('two off every blow, for thirty coins'))
  t.is(price('plate'), 110)
  t.ok(answers('vera', 'plate')[1].includes('one hundred and ten coins'))
  t.is(price('leather') + price('leather_cap'), 35)
  t.ok(answers('nox-armorer', 'which')[0].includes('thirty five coins'))
  t.ok(answers('iris', 'what')[0].includes('eight points'))
  t.is(ADVENTURERS.length, 5)
  t.ok(answers('bruno', 'hire')[0].startsWith('five of them'))
})
