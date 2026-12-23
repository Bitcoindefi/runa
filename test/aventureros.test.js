const { test } = require('brittle')
const vecinos = require('../scripts/tripo-vecinos.mjs')
const estado = require('../scripts/tripo-estado.js')
const en = require('../lib/locales/en.json')
const { items } = require('../lib/content.js')
const { ADVENTURERS, BUSY, CHATS, SAYS, STAFF, TIRED } = require('../lib/aventureros.js')
const { TPS } = require('../lib/patrullas.js')
const { metres, route } = require('../lib/paseos.js')
const { Field, FIELD_GUIDES } = require('../lib/field.js')
const { WAYSTONES } = require('../lib/discovery.js')
const { Dungeon } = require('../lib/dungeon.js')
const { BarbarianCamp } = require('../lib/barbarian-camp.js')
const { BossZone } = require('../lib/boss-zone.js')
const { Hyperborea } = require('../lib/chapter-zero/hyperborea.js')
const { BabelFloor } = require('../lib/chapter-zero/babel.js')
const { Player } = require('../lib/shop.js')
const { Runa } = require('../lib/game.js')
const render = require('../lib/render.js')

const DASHES = /[\u2012-\u2015\u2212]/

// Un campo con el heroe lejos de todos, en el porton.
function meadow(seed = 7, opts = {}) {
  const field = new Field({ seed, ...opts })
  field.graceUntil = Infinity
  return field
}

// Avanza hasta que se cumpla `done`, como mucho `most` segundos de juego.
function until(field, done, most = 600) {
  for (let i = 0; i < most * TPS; i++) {
    if (done()) return true
    field.tick()
  }
  return false
}

const bandOf = (field, id) => field.patrols.band.find((one) => one.who.id === id)

// Lo deja quieto en una celda, sin nada pendiente.
function plant(field, one, x, y) {
  field.patrols.pause(one, 60)
  Object.assign(one, { x, y, huntAt: Infinity, chatAt: Infinity, greetAt: Infinity, say: null })
}

test('adventurers: their data is whole, honest and in both languages', (t) => {
  const ids = ADVENTURERS.map((who) => who.id)
  t.is(new Set(ids).size, ids.length, 'no two share an id')
  const field = meadow()
  const { patrols } = field
  for (const who of ADVENTURERS) {
    t.ok(vecinos.CLASSES[who.craft], who.id + ' has a craft the page can dress')
    t.ok(
      who.gear.every((piece) => piece === STAFF || items[piece]),
      who.id + ' carries things that exist'
    )
    t.absent(FIELD_GUIDES.some((guide) => guide.id === who.id))
    for (const text of [who.role, ...who.tips, who.yes, who.bye]) {
      t.ok(/^[ -~]+$/.test(text), 'ASCII: ' + text)
      t.ok(text.length <= 90, 'short: ' + text)
      t.ok(en[text] && !DASHES.test(en[text]), 'in English: ' + text)
    }
    // Se camina a cada lugar de su ronda desde su campamento.
    const [cx, cy] = who.camp
    for (const [x, y] of [who.camp, ...who.spots]) {
      const at = `${who.id} ${x},${y}`
      t.ok(patrols.open(x, y) && field.canStand(x, y), at + ' is open ground')
      if (x === cx && y === cy) continue
      t.ok(route(field, patrols.free, { x: cx, y: cy }, { x, y }), at + ' can be reached')
    }
    const [x0, y0, x1, y1] = who.region
    t.ok(cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1, who.id + ' camps where they hunt')
  }
  for (const text of [BUSY, TIRED]) t.ok(en[text] && /^[ -~]+$/.test(text), text)
  const bubbles = [
    ...Object.values(SAYS).flat(),
    ...CHATS.flatMap((c) => c.lines.map((l) => l.slice(1)))
  ]
  for (const [english, spanish] of bubbles) {
    t.ok(english && spanish && english.length <= 60 && spanish.length <= 60, english)
    t.absent(DASHES.test(english + spanish))
  }
  for (const { host, lines } of CHATS) {
    t.ok(lines.length >= 2 && lines.every(([who]) => who === 0 || who === 1))
    t.ok(!host || FIELD_GUIDES.some((guide) => guide.id === host))
  }
})

test('adventurers: the meadow is the same with or without them, and only the meadow has them', (t) => {
  const plain = new Field({ seed: 11, adventurers: false })
  const field = new Field({ seed: 11 })
  t.is(plain.patrols, null)
  t.is(plain.snapshot().people, null)
  const spots = (one) => one.foes.map((f) => [f.id, f.kind, f.x, f.y, f.nextStep])
  t.alike(spots(field), spots(plain), 'same foes in the same cells')
  t.alike({ ...field.player }, { ...plain.player })

  const player = new Player()
  for (const other of [
    new Dungeon({ player, seed: 3 }),
    new BarbarianCamp({ player, seed: 3, campId: field.settlements[0].id }),
    new BossZone({ player, seed: 3 }),
    new Hyperborea({ player, seed: 3 }),
    new BabelFloor({ player, seed: 3, floor: 1 })
  ]) {
    t.is(other.patrols, null, other.mode + ' has none: its foes are counted')
    t.is(estado.meadowFolk(other), null)
  }
})

test('adventurers: they hunt, fight, chat and rest on open ground without touching the hero', (t) => {
  const seen = { kills: {}, chats: 0, rests: 0, acts: new Set() }
  for (const seed of [3, 21]) {
    const field = meadow(seed)
    const { patrols, player } = field
    const before = JSON.stringify([player.hp, player.gold, player.xp, player.kills, player.x])
    let last = patrols.band.map(({ x, y }) => ({ x, y }))
    let jump = 0
    let blocked = 0
    let odd = 0
    let least = Infinity
    for (let i = 0; i < 8 * 60 * TPS; i++) {
      for (const event of field.tick()) {
        if (event.type !== 'npc-kill') continue
        seen.kills[event.by] = (seen.kills[event.by] || 0) + 1
        const foe = field.foes.find((one) => one.id === event.id)
        if (!foe.dead || foe.taken || foe.respawnAt <= field.time) odd++
      }
      patrols.band.forEach((one, k) => {
        jump = Math.max(jump, metres(one, last[k]))
        if (!patrols.open(Math.round(one.x), Math.round(one.y))) blocked++
        if (one.hp < 1 || one.hp > one.maxhp) odd++
        if (one.fight && one.fight.foe.taken !== one.who.id) odd++
        seen.acts.add(one.act)
        if (one.task === 'camp' && !one.path) seen.rests++
      })
      seen.chats += patrols.band.filter((one) => one.chat && one.chat.on && one.say).length
      last = patrols.band.map(({ x, y }) => ({ x, y }))
      const near = field.foes.filter((f) => f.zone === field.foes[0].zone && !f.dead && !f.taken)
      least = Math.min(least, near.length)
    }
    const owners = field.foes.filter((f) => f.taken).length
    t.is(owners, patrols.band.filter((one) => one.fight).length, 'one foe for each fighter')
    t.ok(jump < 0.3, `nobody jumps (${jump.toFixed(2)} m in a tick)`)
    t.is(blocked, 0, 'nobody walks through a wall')
    t.is(odd, 0, 'every fight adds up')
    t.ok(least >= 3, `the hero always finds a foe by the gate (${least})`)
    const after = JSON.stringify([player.hp, player.gold, player.xp, player.kills, player.x])
    t.is(after, before, 'the hero neither pays nor collects')
  }
  for (const { id } of ADVENTURERS) {
    t.ok(seen.kills[id] > 0, `${id} wins fights (${seen.kills[id]})`)
  }
  t.ok(seen.chats > 0 && seen.rests > 0, 'they chat and rest')
  t.alike([...seen.acts].sort(), ['fight', 'idle', 'walk'])
})

test('adventurers: a foe they fight is theirs', (t) => {
  const field = meadow(5)
  t.ok(until(field, () => field.patrols.band.some((one) => one.fight)))
  const one = field.patrols.band.find((a) => a.fight)
  const { foe } = one.fight
  field.graceUntil = 0
  const [dx] = [-1, 1].filter((side) => field.canStand(foe.x + side, foe.y))
  Object.assign(field.player, { x: foe.x + dx, y: foe.y })
  one.say = null
  const events = field.walk(-dx, 0)
  t.is(events[0].type, 'foe-taken')
  t.ok(events[0].text.startsWith(one.who.name))
  t.ok(one.say && SAYS.mine.some(([english]) => english === one.say.en), 'and says so')
  t.is(field.combat, null, 'walking into it starts nothing')
  // Los sueltos si pelean: se corren para mirar solo al ocupado.
  for (const other of field.foes) if (other !== foe) other.dead = true
  field.tick()
  t.is(field.combat, null, 'nor does standing next to it')
  const cell = { x: foe.x, y: foe.y }
  foe.nextStep = 0
  field.tick()
  t.alike({ x: foe.x, y: foe.y }, cell, 'and it does not wander off')
  t.is(estado.foesOf(field).find((f) => f.id === foe.id).taken, one.who.id)
})

test('adventurers: they leave the hero the foe he is walking to', (t) => {
  const field = meadow(5)
  t.ok(until(field, () => field.patrols.band.some((a) => a.task === 'hunt' && a.path)))
  const one = field.patrols.band.find((a) => a.task === 'hunt' && a.path)
  const { prey } = one
  Object.assign(field.player, { x: prey.x + 2, y: prey.y })
  one.say = null
  field.tick()
  t.is(one.prey, null)
  t.not(one.task, 'hunt')
  t.ok(SAYS.yours.some(([english]) => english === one.say.en))
})

test('adventurers: one who is losing walks away and comes back rested', (t) => {
  const field = meadow(5)
  t.ok(until(field, () => field.patrols.band.some((a) => a.fight)))
  const one = field.patrols.band.find((a) => a.fight)
  const { foe } = one.fight
  one.fight.world.hero.hp = 1
  field.tick()
  t.is(one.fight, null)
  t.is(foe.taken, null, 'the foe is free again')
  t.absent(foe.dead)
  t.is(one.task, 'camp')
  const said = field.patrols.talk(one.who.id)
  t.is(said.line, TIRED)
  field.player.x = 5
  t.ok(
    until(field, () => one.hp >= one.maxhp * 0.9),
    'the camp heals'
  )
})

test('adventurers: talking to one stops them, and they go on when the hero leaves', (t) => {
  const field = meadow(9)
  const dara = bandOf(field, 'dara')
  t.ok(until(field, () => dara.path && dara.task === 'look'))
  const here = { x: Math.round(dara.x) + 1, y: Math.round(dara.y) }
  Object.assign(field.player, here)
  const near = field.personNear(here.x, here.y)
  t.is(near.id, 'dara')
  t.ok(near.passing)
  const first = field.interact()[0]
  t.is(first.type, 'field-guide')
  t.is(first.text, `Dara, ${dara.who.role}: ${dara.who.tips[0]}`)
  const spot = { x: dara.x, y: dara.y }
  for (let i = 0; i < 5 * TPS; i++) field.tick()
  t.alike({ x: dara.x, y: dara.y }, spot, 'stays while listened to')
  t.ok(field.patrols.show(dara).held)
  t.ok(field.interact()[0].text.endsWith(dara.who.tips[1]), 'and has more to say')
  field.player.x += 14
  t.ok(
    until(field, () => dara.x !== spot.x || dara.y !== spot.y, 60),
    'then walks on'
  )

  t.ok(until(field, () => dara.fight))
  t.is(field.patrols.talk('dara').line, BUSY, 'not in the middle of a fight')
  t.ok(dara.fight, 'and the fight goes on')
})

test('adventurers: two of them stop, face each other and take turns', (t) => {
  const field = meadow(4)
  const one = bandOf(field, 'dara')
  const other = bandOf(field, 'bastian')
  plant(field, one, 60, 44)
  plant(field, other, 66, 44)
  for (const host of field.patrols.hosts) host.chatAt = Infinity
  other.chatAt = 0
  t.ok(field.patrols.visit(one))
  const lines = []
  const walls = until(field, () => {
    const say = one.say || other.say
    if (say && lines[lines.length - 1] !== say.key) lines.push(say.key)
    if (one.say && other.say) lines.push('both')
    return lines.length && !one.chat
  })
  t.ok(walls)
  const talk = CHATS.find((chat) => chat.lines.length === lines.length && !chat.host)
  t.ok(talk && lines.length >= 2, `a whole talk (${lines.length} lines)`)
  t.absent(lines.includes('both'), 'one at a time')
  t.ok(one.chatAt > field.time && other.chatAt > field.time, 'and not again right away')

  // Le hablan a uno: la charla se corta y el otro queda libre.
  plant(field, one, 60, 44)
  plant(field, other, 64, 44)
  other.chatAt = 0
  t.ok(field.patrols.visit(one))
  t.ok(until(field, () => one.chat && one.chat.on, 20))
  field.patrols.talk('dara')
  t.is(one.chat, null)
  t.is(other.chat, null)
})

test('adventurers: a guide or a travel stone wins over one who is passing by', (t) => {
  const game = new Runa({ presence: false })
  const field = meadow(6)
  game.title = false
  game.field = field
  const dara = bandOf(field, 'dara')
  const eira = FIELD_GUIDES[0]
  Object.assign(field.player, { x: eira.x + 2, y: eira.y })
  plant(field, dara, eira.x + 3, eira.y)
  t.is(game.fieldPerson().id, 'dara', 'the one standing closer')
  dara.act = 'walk'
  t.is(game.fieldPerson().id, eira.id, 'unless they are on their way')

  const stone = WAYSTONES.find((one) => one.id === 'meadow-west')
  Object.assign(field.player, { x: stone.x, y: stone.y })
  Object.assign(dara, { x: stone.x + 1, y: stone.y })
  t.is(estado.nearOf(game).kind, 'waystone')
  dara.act = 'idle'
  t.is(estado.nearOf(game), null, 'one standing there talks first')
  t.alike(estado.personOf(game), { id: 'dara', name: 'Dara', kind: 'adventurer' })
})

test('adventurers: the hero fighting stops them, and their wins are not news', (t) => {
  const game = new Runa({ presence: false })
  const field = meadow(6)
  game.title = false
  game.field = field
  t.ok(until(field, () => field.patrols.band.some((one) => one.path)))
  const foe = field.foes.find((one) => !one.dead && !one.taken)
  field.startFight(foe, 1, [])
  t.ok(field.combat)
  const where = () => JSON.stringify(field.patrols.band.map((one) => [one.x, one.y, one.hp]))
  const before = where()
  field.tick()
  t.is(where(), before)
  t.is(game.fieldPerson(), null)
  t.ok(field.patrols.people().every((one) => !one.say && one.act !== 'walk'))

  const log = game.log.length
  const { gold, kills } = game.player
  game.drain([{ type: 'npc-kill', id: foe.id, kind: foe.kind, by: 'dara' }])
  t.is(game.log.length, log)
  t.alike([game.player.gold, game.player.kills], [gold, kills])
})

test('adventurers: the page gets where they are, their blows and what they say', (t) => {
  const field = meadow(5)
  let folk = null
  t.ok(until(field, () => (folk = estado.meadowFolk(field)).some((one) => one.fight)))
  t.alike(
    folk.map((one) => one.id).sort(),
    [...ADVENTURERS, ...FIELD_GUIDES].map((w) => w.id).sort()
  )
  const guide = folk.find((one) => one.id === FIELD_GUIDES[0].id)
  t.absent(guide.strolls || guide.stepped, 'a guide keeps her post')
  const { id } = folk.find((one) => one.fight)
  const one = bandOf(field, id)
  const { fight } = one
  let blows = 0
  t.ok(
    until(field, () => {
      const now = estado.meadowFolk(field).find((who) => who.id === id)
      if (now.fight) blows = Math.max(blows, now.fight.swings)
      return !one.fight
    })
  )
  t.ok(blows > 0 && blows === fight.swings, 'the last blow is seen too')
  t.ok(until(field, () => !estado.meadowFolk(field).find((who) => who.id === id).fight, 5))
})

test('adventurers: each of the five has a face, a coat and a weapon of their own', (t) => {
  const looks = ADVENTURERS.map((who) =>
    vecinos.lookOf('field', { ...who, kind: 'adventurer', color: 'green' })
  )
  t.is(new Set(looks.map((look) => JSON.stringify([look.skin, look.hair]))).size, looks.length)
  const by = (id) => looks[ADVENTURERS.findIndex((who) => who.id === id)]
  for (const id of ['dara', 'yara', 'vaelis']) t.is(by(id).beard, null, id + ' has no beard')
  for (const id of ['bastian', 'odo']) t.ok(by(id).beard, id + ' has one')
  t.is(by('vaelis').ears, true)
  t.is(by('vaelis').tunic, 0x5a3f8a, 'her robe is her color')
  for (const look of looks) t.ok(look.weapon || look.staff !== null)
})

test('adventurers: a blow winds up, lands and comes back, and running uses the run clip', (t) => {
  const { SWING, strikePose, strideOf } = vecinos
  for (const craft of Object.keys(vecinos.CLASSES)) {
    const rest = strikePose(craft, 99)
    t.alike(strikePose(craft, SWING.lasts), rest, craft + ' ends where it began')
    const poses = Array.from({ length: 51 }, (_, i) => strikePose(craft, (i / 50) * SWING.lasts))
    t.ok(
      poses.some((pose) => JSON.stringify(pose) !== JSON.stringify(rest)),
      craft + ' moves'
    )
    for (let i = 1; i < poses.length; i++) {
      for (const key of Object.keys(rest)) {
        const step = Math.abs(poses[i][key] - poses[i - 1][key])
        if (step > 0.7) t.fail(`${craft} ${key} jumps ${step.toFixed(2)}`)
      }
    }
  }
  t.is(strideOf(0.9, 1.9).clip, 'Walk')
  const rush = strideOf(2.6, 1.9)
  t.is(rush.clip, 'Run')
  t.ok(rush.scale > 0.6 && rush.scale < vecinos.RUN_MOST)
})

test('adventurers: a fight of the hero in the middle leaves nobody waiting for a dead chat', (t) => {
  const field = meadow(6)
  const { patrols } = field
  const eira = patrols.hosts[0]
  const [a, b] = [bandOf(field, 'dara'), bandOf(field, 'yara')]
  for (const one of patrols.band) plant(field, one, 200, 20 + 8 * patrols.band.indexOf(one))
  plant(field, b, eira.x + 12, eira.y)
  plant(field, a, eira.x + 40, eira.y)
  for (const one of [a, b, eira]) one.chatAt = 0
  // Dara sale a charlar con Yara, y el heroe pelea mas de lo que Yara la espera.
  eira.chatAt = Infinity
  t.ok(patrols.visit(a))
  t.is(patrols.other(a), b)
  t.is(patrols.people().find((one) => one.id === 'yara').with, null, 'not together yet')
  eira.chatAt = 0
  b.chatAt = 0
  field.time = Math.max(b.wait, field.time) + 1
  // Yara se cansa y va a lo de Eira: Dara queda libre, y nadie colgado.
  const sound = () =>
    [...patrols.band, ...patrols.hosts].every(
      (one) => !one.chat || (one.chat.pair.includes(one) && patrols.other(one).chat === one.chat)
    )
  t.ok(sound())
  for (let i = 0; i < 120 * TPS; i++) {
    field.tick()
    if (!sound()) t.fail('a chat with only one side at ' + field.time)
  }
  t.is(a.chat && a.chat.pair[1], a.chat && patrols.other(a))

  // Mientras la visita viene en camino, la guardabosques sigue atenta al heroe.
  for (const one of [a, b]) plant(field, one, eira.x + 30, eira.y)
  patrols.endChat(eira)
  a.chatAt = eira.chatAt = 0
  b.chatAt = Infinity
  t.ok(patrols.visit(a))
  t.is(patrols.other(a), eira)
  t.is(patrols.people().find((one) => one.id === eira.who.id).with, null)
  t.ok(until(field, () => a.chat && a.chat.on, 60))
  t.is(patrols.people().find((one) => one.id === eira.who.id).with, 'dara')
})

test('adventurers: whoever starts a fight stays in it', (t) => {
  for (const [seed, id, secs] of [
    [5, 'odo', 700],
    [59, 'bastian', 450]
  ]) {
    const field = meadow(seed)
    const one = bandOf(field, id)
    let wrong = 0
    let fights = 0
    for (let i = 0; i < secs * TPS; i++) {
      const before = one.fight
      field.tick()
      if (one.fight && !before) fights++
      if (one.fight && (one.path || one.act !== 'fight')) wrong++
    }
    t.ok(fights > 0, `${id} fought ${fights} times`)
    t.is(wrong, 0, id + ' never walks away from it')
  }
})

test('adventurers: in the terminal nobody hides the monster of the hero, nor offers a talk from afar', (t) => {
  const game = new Runa({ presence: false })
  const field = meadow(3)
  game.title = false
  game.field = field
  const foe = field.foes.find((one) => one.kind === 'mosquito' && !one.dead)
  Object.assign(field.player, { x: foe.x - 1, y: foe.y })
  for (const one of field.patrols.band) plant(field, one, 240, 56)
  field.startFight(foe, 1, [])
  const pane = () => {
    const rows = field.render(100, 26, false)
    return render.fieldPane({ ...field.snapshot(), rows }, 100, 26)
  }
  const alone = pane()
  const dara = bandOf(field, 'dara')
  // Los colores aparte: el monstruo de la pelea va en rojo y tiene que seguir entero.
  const red = (text) => (text.match(/\x1b\[[0-9;]*(?:31|91)m[^\x1b]*/g) || []).join('')
  t.ok(red(alone).length > 3)
  for (const dx of [-4, 3, 4, 6]) {
    Object.assign(dara, { x: foe.x + dx, y: foe.y })
    t.is(red(pane()).replace(/ /g, ''), red(alone).replace(/ /g, ''), 'with Dara at ' + dx)
  }

  const open = new Runa({ presence: false })
  open.title = false
  open.field = meadow(6)
  const near = bandOf(open.field, 'dara')
  Object.assign(open.field.player, { x: 34, y: 40 })
  plant(open.field, near, 30, 40)
  t.is(open.fieldPerson(), null)
  t.absent(open.view().includes('E hablar'), 'too far to talk')
  plant(open.field, near, 33, 40)
  t.ok(/Dara.*E hablar/.test(open.view()), 'close enough')
})

test('adventurers: the 3D tour, without a player, can stop one of them', (t) => {
  const field = meadow(6)
  t.ok(until(field, () => bandOf(field, 'dara').path))
  const dara = bandOf(field, 'dara')
  const visitor = { x: Math.round(dara.x) + 1, y: Math.round(dara.y) }
  const said = field.patrols.talk('dara', visitor)
  t.ok(dara.who.tips.includes(said.line))
  const at = [dara.x, dara.y]
  for (let i = 0; i < 5 * TPS; i++) field.tick()
  t.alike([dara.x, dara.y], at, 'she waits')
  t.ok(estado.meadowFolk(field).find((one) => one.id === 'dara').held)
  visitor.x += 10
  t.ok(
    until(field, () => dara.path, 60),
    'and goes on once they leave'
  )
})
