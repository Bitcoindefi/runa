'use strict'

const test = require('brittle')

const { Runa } = require('../lib/game.js')
const { MAPS } = require('../lib/map.js')
const { Field, FIELD_GUIDES } = require('../lib/field.js')
const { ADVENTURERS } = require('../lib/aventureros.js')
const { GUIDES } = require('../lib/chapter-zero/continent.js')
const { DWELLERS } = require('../lib/chapter-zero/babel.js')
const { DIALOGOS } = require('../lib/dialogos.js')
const { PASEOS } = require('../lib/charlas.js')
const { CYCLE, PHASES, Paseos } = require('../lib/paseos.js')
const { QUESTS, STORY, questState } = require('../lib/quests.js')
const { FORGE } = require('../lib/forge.js')
const { shops, ECONOMY } = require('../lib/shop.js')
const { t: translate, withLanguage } = require('../lib/locale.js')
const {
  CHOICES,
  CONDITIONS,
  answer,
  asides,
  choices,
  greeting,
  holds,
  metFrom,
  payment,
  talkState
} = require('../lib/hablar.js')

const english = (text) => withLanguage('en', () => translate(text))

const crew = new Set(ADVENTURERS.map((one) => one.id))
const people = new Map()
const towns = ['city', 'castle', 'nox'].flatMap((map) => MAPS[map].npcs)
for (const npc of [
  ...towns,
  ...FIELD_GUIDES,
  ...ADVENTURERS,
  ...GUIDES,
  ...Object.values(DWELLERS)
]) {
  people.set(npc.id, npc)
}

// Todo lo que dice la gente y todo lo que puede decir el heroe: [donde, frase].
const lines = []
const asks = []
for (const [id, { greet, topics = [], shop, bye, quests = {} }] of Object.entries(DIALOGOS)) {
  const learn = (scope, list) => {
    for (const one of list) {
      asks.push([`${id}.${scope}.${one.id}`, one])
      one.answers.forEach((said, i) => lines.push([`${id}.${scope}.${one.id}.${i}`, said]))
    }
  }
  for (const one of greet) lines.push([`${id}.${one.id}`, one])
  learn('topics', topics)
  for (const one of [shop, bye]) if (one) asks.push([`${id}.leave`, one])
  for (const [quest, words] of Object.entries(quests)) {
    learn(`${quest}.offer`, words.offer)
    learn(`${quest}.active`, words.active)
    for (const key of ['accept', 'decline']) {
      asks.push([`${id}.${quest}.${key}`, words[key]])
      lines.push([`${id}.${quest}.${key}`, words[key].answer])
    }
    words.paid.forEach((one, i) => lines.push([`${id}.${quest}.paid.${i}`, one]))
    for (const key of ['already', 'epilogue']) {
      if (words[key]) lines.push([`${id}.${quest}.${key}`, words[key]])
    }
  }
}
const written = lines.filter(([, one]) => !one.own)

test('dialogos: everyone in the game has something to say, and nobody else', (t) => {
  t.alike(Object.keys(DIALOGOS).sort(), [...people.keys()].sort())
  for (const [id, { greet, quests = {} }] of Object.entries(DIALOGOS)) {
    t.is(new Set(greet.map((one) => one.id)).size, greet.length, id + ' names each line once')
    if (greet.some((one) => one.own)) t.ok(people.get(id).line, id + ' has a line of their own')
    else t.ok(crew.has(id), id + ' keeps their tips')
    for (const quest of Object.keys(quests)) t.is(QUESTS[quest].giver, id, quest)
  }
  for (const { id, giver } of Object.values(QUESTS)) t.ok(DIALOGOS[giver].quests[id], id)
})

test('dialogos: every line fits the terminal in both languages', (t) => {
  const pairs = { en: new Map(), es: new Map() }
  for (const [list, most] of [
    [written, 90],
    [asks, 24]
  ]) {
    for (const [where, one] of list) {
      for (const [lang, other] of [
        ['en', 'es'],
        ['es', 'en']
      ]) {
        const text = one[lang]
        const size = text.length > 0 && text.length <= most
        const fine = size && text === text.trim() && /^[\x20-\x7e]+$/.test(text)
        if (!fine || /--| - |\.$/.test(text)) t.fail(`${where} ${lang}: ${text}`)
        // Una frase tiene una sola traduccion: el registro se traduce por la frase.
        const known = pairs[lang].get(text)
        if (known && known !== one[other]) t.fail(`${where} has two translations: ${text}`)
        pairs[lang].set(text, one[other])
      }
    }
  }
  t.alike(
    asks.filter(([, one]) => english(one.es) !== one.en).map(([where]) => where),
    [],
    'what the hero can say is read whole in English'
  )
  for (const [id, { line }] of people) if (line) t.ok(/^[\x20-\x7e]+$/.test(line), id)
})

test('dialogos: the English log keeps every sentence whole', (t) => {
  const broken = []
  for (const [where, one] of lines) {
    const npc = people.get(where.split('.')[0])
    const es = one.own ? npc.line : one.es
    const said = english(`${npc.name}, ${npc.role}: ${es}`)
    const want = one.own ? english(npc.line) : one.en
    if (!said.endsWith(': ' + want)) broken.push(said)
  }
  t.alike(broken, [])
  const { name, role, line } = people.get('bruno')
  t.is(
    english(`${name}, ${role}: ${line}`),
    'Bruno, innkeeper: three coins restore your health; the golden mug welcomes all royal road travelers'
  )
})

test('dialogos: every condition is one the rules know', (t) => {
  const used = new Set([...lines, ...asks].flatMap(([, one]) => Object.keys(one.when || {})))
  for (const key of used) t.ok(CONDITIONS[key], key)
  for (const key of Object.keys(CONDITIONS)) t.ok(used.has(key), key + ' is used')
})

// Cada combinacion de una opcion de cada lista.
function* mixes([head, ...rest]) {
  for (const one of head) {
    if (!rest.length) yield [one]
    else for (const tail of mixes(rest)) yield [one, ...tail]
  }
}

// Los estados de una partida que cambian una linea.
function* states() {
  const stories = STORY.flatMap((_, i) => ['available', 'active', 'ready'].map((s) => [i + 1, s]))
  stories.push([STORY.length, 'done'])
  const hunts = [
    ['available', 0],
    ['active', 0],
    ['active', 7],
    ['active', 16],
    ['ready', 20],
    ['done', 20]
  ]
  const bodies = [
    [false, false],
    [false, true],
    [true, true]
  ]
  const allies = [
    [false, false],
    [true, false],
    [true, true]
  ]
  const bare = { noArmor: true, noShield: true, fullSet: false, shard: false }
  const clad = { noArmor: false, noShield: false, fullSet: false, shard: false }
  const gears = [
    { ...bare, level: 1, weapon: null, plus: 0, forged: false, bones: 0, gold: 0, potions: 0 },
    { ...bare, level: 2, weapon: 'dagger', plus: 0, forged: false, bones: 0, gold: 30, potions: 2 },
    {
      ...clad,
      level: 3,
      weapon: 'crossbow',
      plus: 0,
      forged: false,
      bones: 0,
      gold: 30,
      potions: 0
    },
    { ...clad, level: 4, weapon: 'sword', plus: 5, forged: true, bones: 9, gold: 4, potions: 1 },
    {
      ...clad,
      noShield: true,
      level: 5,
      weapon: 'sword',
      plus: 3,
      forged: true,
      bones: 5,
      gold: 99,
      potions: 9
    },
    {
      ...clad,
      fullSet: true,
      shard: true,
      level: 9,
      weapon: 'warhammer',
      plus: 5,
      forged: true,
      bones: 5,
      gold: 99,
      potions: 4
    }
  ]
  const flags = [false, true]
  const all = [stories, hunts, bodies, gears, allies, flags, ['runa', 'nox'], flags, flags]
  for (const [story, hunting, body, gear, company, first, realm, colossus, summit] of mixes(all)) {
    yield {
      ...gear,
      story: { chapter: story[0], status: story[1] },
      hunt: hunting[0],
      hunted: hunting[1],
      hurt: body[0],
      wounded: body[1],
      ally: company[0],
      allyHurt: company[1],
      first,
      realm,
      colossus,
      summit,
      doorkeeper: summit ? 'down' : 'up'
    }
  }
}

// Que mira cada condicion del estado, para probar una sola vez lo que a alguien le da igual.
const READS = {
  levelUnder: 'level',
  huntUnder: 'hunted',
  unarmed: 'weapon',
  plusFrom: 'plus',
  plusUnder: 'plus',
  goldUnder: 'gold',
  potionsUnder: 'potions',
  potionsFrom: 'potions',
  bonesUnder: 'bones'
}

test('dialogos: nobody is left without words, and no line is out of reach', (t) => {
  const reads = new Map()
  for (const id of Object.keys(DIALOGOS)) {
    const own = [...lines, ...asks].filter(([where]) => where.startsWith(id + '.'))
    const keys = own.flatMap(([, one]) =>
      Object.keys(one.when || {}).map((key) => READS[key] || key)
    )
    if (id === 'aldren') keys.push('story')
    if (id === 'cedric') keys.push('hunt')
    reads.set(id, { keys: [...new Set(keys)], done: new Set() })
  }
  const heard = new Set()
  const silent = new Set()
  for (const state of states()) {
    for (const [id, { bye, quests = {} }] of Object.entries(DIALOGOS)) {
      const { keys, done } = reads.get(id)
      const stamp = keys.map((key) => JSON.stringify(state[key])).join('|')
      if (done.has(stamp)) continue
      done.add(stamp)
      const status = id === 'cedric' ? state.hunt : state.story.status
      const quest = id === 'cedric' ? 'mosquito_hunt' : STORY[state.story.chapter - 1]
      const words = quests[quest]
      if (words && status === 'ready') {
        const one = payment(id, quest, state)
        if (one) heard.add(one)
        else silent.add(`${id} paga ${quest}`)
        continue
      }
      // Preguntar todo, de a uno, hasta que solo quede irse.
      const asked = new Set()
      for (let more = !!bye; more; ) {
        const shown = choices(id, state, { quest: words && quest, status, shop: true, asked })
        if (shown.length < 1 || shown.length > CHOICES) silent.add(`${id}: ${shown.length}`)
        for (const one of shown) {
          const said = answer(one, state)
          if (said) heard.add(said)
          else if (!['bye', 'shop'].includes(one.kind)) silent.add(`${id}.${one.key}`)
        }
        const next = shown.find((one) => one.kind === 'ask')
        if (next) asked.add(next.key)
        more = !!next
      }
      for (let turn = 0; turn < 4; turn++) {
        const one = greeting(id, state, turn)
        if (one) heard.add(one)
        else if (!crew.has(id)) silent.add(`${id}: ${stamp}`)
      }
    }
  }
  t.alike([...silent], [])
  t.alike(
    lines
      .filter(([where, one]) => !heard.has(one) && !/\.(already|epilogue)$/.test(where))
      .map(([where]) => where),
    [],
    'each line has a moment'
  )
})

test('dialogos: what they say about prices is true', (t) => {
  const says = (id, line, words) => {
    const one = DIALOGOS[id].greet.find((entry) => entry.id === line)
    t.ok(one.en.includes(words), `${id}.${line}: ${words}`)
  }
  const cheapest = (shop) => Math.min(...shops[shop].sells.map((good) => good.price))
  const under = (id) => DIALOGOS[id].greet.find((one) => one.id === 'broke').when.goldUnder
  t.is(under('brom'), cheapest('weapons'))
  t.is(under('vera'), cheapest('armor'))
  t.is(under('iris'), shops.potions.sells.find((good) => good.id === 'potion').price)
  t.is(under('bruno'), 3)
  t.is(shops.armor.sells.find((good) => good.id === 'leather').price, 15)
  says('vera', 'no-armor', 'fifteen coins')
  t.is(ECONOMY.potionCap, 9)
  says('iris', 'full', 'nine bottles')
  t.alike([FORGE[0].gold, FORGE[0].mats.bone, FORGE[2].tier], [20, 3, 3])
  t.ok(
    DIALOGOS.sira.greet.some((one) => (one.en || '').includes('three bones and twenty coins')),
    'Sira'
  )
})

// --- En la partida -------------------------------------------------------------

function press(game, name) {
  // Un Enter suelto, no el dedo apoyado.
  game.enterAt = -Infinity
  return game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })
}

function play(opts = {}) {
  const game = new Runa({ presence: false, ...opts })
  press(game, 'enter')
  for (const sequence of 'Ada') {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  press(game, 'enter')
  return game
}

function talkTo(game, id) {
  game.shop = null
  game.closeSmithy()
  game.closeTalk()
  const npc = people.get(id)
  game.interactNpc(npc)
  return game.spoken.line
}

const lineOf = (id, line) => DIALOGOS[id].greet.find((one) => one.id === line).es

test('dialogos: the wounded are looked after first and introduced later', (t) => {
  const game = play()
  const { player } = game
  player.hp = 2
  t.is(talkTo(game, 'alma'), lineOf('alma', 'hurt'))
  t.is(player.hp, player.maxHp, 'she saw the wound, then healed it')
  t.absent(game.met.has('alma'))
  t.is(talkTo(game, 'alma'), people.get('alma').line, 'her own line, the one with a voice')
  t.ok(game.met.has('alma'))
  t.is(talkTo(game, 'alma'), lineOf('alma', 'back'))
  t.ok(
    game.log.includes(`${people.get('alma').name}, ${people.get('alma').role}: ${game.spoken.line}`)
  )
})

test('dialogos: lines that take turns do not repeat back to back', (t) => {
  const game = play()
  talkTo(game, 'bruno')
  game.worldBossState = { defeated: true, hp: 0 }
  const said = [talkTo(game, 'bruno'), talkTo(game, 'bruno'), talkTo(game, 'bruno')]
  t.alike(said, [lineOf('bruno', 'fallen'), lineOf('bruno', 'back'), lineOf('bruno', 'fallen')])
})

test('dialogos: the king follows the story and pays with his own words', (t) => {
  const game = play()
  t.is(talkTo(game, 'aldren'), people.get('aldren').line)
  t.is(talkTo(game, 'aldren'), lineOf('aldren', 'again-1'), 'he waits for an answer')
  press(game, 'enter')
  t.is(game.quests.king_trial.status, 'active')
  t.is(talkTo(game, 'aldren'), lineOf('aldren', 'active-1'))
  game.quests.king_trial.progress = QUESTS.king_trial.count
  t.is(talkTo(game, 'aldren'), DIALOGOS.aldren.quests.king_trial.paid[0].es)
  t.is(game.quests.king_trial.status, 'completed')
  t.is(talkTo(game, 'aldren'), lineOf('aldren', 'again-2'))

  const cedric = play()
  cedric.met.add('cedric')
  cedric.quests.mosquito_hunt = { status: 'active', progress: 20 }
  t.is(talkTo(cedric, 'cedric'), DIALOGOS.cedric.quests.mosquito_hunt.paid[0].es)
  t.is(talkTo(cedric, 'cedric'), lineOf('cedric', 'done'))
})

test('dialogos: who the hero met is saved, and nothing else gets in', (t) => {
  const game = play()
  talkTo(game, 'lina')
  const saved = JSON.parse(JSON.stringify(game.saveState()))
  t.alike(saved.met, ['lina'])
  const loaded = (met) => {
    const store = { list: () => [], load: () => ({ ...saved, met }), save: (_, state) => state }
    const next = new Runa({ presence: false, saves: store })
    t.ok(next.loadSlot(1))
    return next
  }
  t.is(talkTo(loaded(['lina']), 'lina'), lineOf('lina', 'back'))
  t.is(talkTo(loaded(undefined), 'lina'), people.get('lina').line, 'a save from before meets again')
  t.alike([...metFrom(['lina', 'nadie', 'toString', 7, null, 'lina'])], ['lina'])
  t.alike([...metFrom('lina')], [])
  t.is(play().met.size, 0, 'a new hero knows nobody')
})

test('dialogos: the ranger and the adventurers know how the game goes', (t) => {
  const game = play()
  const field = new Field({ seed: 7 })
  game.field = field
  const eira = FIELD_GUIDES[0]
  const ask = () => {
    game.closeTalk()
    field.player.x = eira.x
    field.player.y = eira.y + 1
    press(game, 'e')
    return game.spoken
  }
  t.alike(ask(), { id: 'eira', line: eira.line })
  t.is(ask().line, lineOf('eira', 'back'))
  game.quests = questState({ king_trial: { status: 'active', progress: 0 } })
  t.is(ask().line, lineOf('eira', 'ch1'))

  const { id, tips } = ADVENTURERS[0]
  const fallen = asides(id, { ...game.talkState(id), colossus: true }).map((one) => one.es)
  t.is(fallen.length, 1)
  const said = Array.from(
    { length: tips.length + 1 },
    () => field.patrols.talk(id, null, fallen).line
  )
  t.alike(said.sort(), [...tips, ...fallen].sort(), 'the tips and the news take turns')
})

test('dialogos: the state reads the hero as they stand', (t) => {
  const game = play()
  const state = game.talkState('aldren')
  t.alike(
    [state.first, state.realm, state.hurt, state.wounded, state.ally, state.colossus],
    [true, 'runa', false, false, false, false]
  )
  t.ok(holds({ weapon: 'dagger', noArmor: true, noShield: true }, state))
  const sheet = game.player.snapshot()
  const tower = { complete: true, defeated: { 6: ['b6-guardian'] } }
  const quests = questState()
  const late = talkState({
    sheet,
    ally: { hp: 1, maxhp: 9 },
    realm: 'nox',
    quests,
    colossus: true,
    tower
  })
  t.ok(holds({ allyHurt: true, summit: true, doorkeeper: 'down', colossus: true }, late))
})

test('dialogos: neighbours stop gossiping about what is over', (t) => {
  const { city } = PASEOS
  const stale = city.scenes.filter((scene) => scene.until)
  t.is(stale.length, 3)
  const dated = stale.flatMap(({ talks, until }) => Object.keys(until).map((i) => talks[i]))
  t.ok(dated.length === 4 && dated.every(Boolean), 'those talks exist')

  // Una vuelta en la que se dice una charla vieja: con el Coloso caido, silencio.
  const spoken = (now, past) =>
    new Paseos()
      .residents(MAPS.city, now, past)
      .map((npc) => npc.say)
      .filter(Boolean)
  const start = Math.floor(1.8e12 / CYCLE) * CYCLE
  let heard = null
  for (let cycle = 0; cycle < 40 && !heard; cycle++) {
    for (let at = 0; at < PHASES[0] && !heard; at += 2000) {
      const now = start + cycle * CYCLE + at
      const say = spoken(now, {}).find((one) => one.until)
      if (say) heard = { now, say }
    }
  }
  t.ok(heard, 'somebody gossips about it while it lasts')
  const after = spoken(heard.now, { [heard.say.until]: true })
  t.absent(after.some((one) => one.until === heard.say.until))
})
