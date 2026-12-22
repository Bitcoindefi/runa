'use strict'

const test = require('brittle')
const { style } = require('bare-tui')

const { MAPS } = require('../lib/map.js')
const { PASEOS } = require('../lib/charlas.js')
const {
  CYCLE,
  GREET,
  LINGER,
  PACE,
  PHASES,
  Paseos,
  REACH,
  agendaOf,
  facing,
  metres,
  reading
} = require('../lib/paseos.js')
const { Runa } = require('../lib/game.js')

// Una hora cualquiera, al comienzo de una vuelta.
const NOON = Math.floor(1.8e12 / CYCLE) * CYCLE

const towns = Object.keys(PASEOS)
const placed = (agenda, scene) =>
  agenda.placesOf(scene).map((place, i) => ({ ...place, id: scene.who[i] }))

test('paseos: everyone in the talks lives in that town', (t) => {
  for (const town of towns) {
    const ids = new Set(MAPS[town].npcs.map((npc) => npc.id))
    const { spots, scenes } = PASEOS[town]
    for (const id of Object.keys(spots)) {
      const npc = MAPS[town].npcs.find((one) => one.id === id)
      t.ok(npc && !npc.action, `${id} exists and does not leave a counter alone`)
      t.ok(spots[id].length >= 3, `${id} has where to go`)
    }
    for (const { who, at } of scenes) {
      t.ok(who.length === 2 && who[0] !== who[1] && who.every((id) => ids.has(id)), who.join(' y '))
      t.ok(spots[who[0]], `${who[0]} walks to the meeting`)
      t.is(!!at, !!spots[who[1]], `${who[1]} is visited only if they keep a post`)
    }
  }
})

test('paseos: lines are short, in both languages and take turns', (t) => {
  for (const town of towns) {
    for (const { who, talks } of PASEOS[town].scenes) {
      for (const lines of talks) {
        t.ok(lines.length >= 2 && lines.length <= 4, `${who.join(' y ')} do not make a speech`)
        lines.forEach(([role, en, es], i) => {
          t.ok(i === 0 || role !== lines[i - 1][0], 'they take turns: ' + en)
          for (const text of [en, es]) {
            t.ok(text.length > 0 && text.length <= 60, 'fits a bubble: ' + text)
            t.absent(/[\u2013\u2014]/.test(text), 'no long dashes: ' + text)
          }
          t.not(en, es, 'translated: ' + en)
        })
      }
    }
  }
})

test('paseos: every walk is on free ground and short enough to arrive and talk', (t) => {
  for (const town of towns) {
    const agenda = agendaOf(MAPS[town])
    const free = ({ x, y }) => agenda.free[y * MAPS[town].width + x] === 1
    const { spots, scenes } = PASEOS[town]
    for (const id of Object.keys(spots)) {
      const alone = spots[id].map(([x, y]) => ({ x, y }))
      const met = scenes.flatMap((scene) => placed(agenda, scene).filter((one) => one.id === id))
      for (const place of [...alone, ...met]) {
        t.ok(free(place), `${id} can stand on ${place.x},${place.y}`)
      }
      let most = 0
      for (const a of alone) {
        for (const b of [...alone, ...met]) {
          const there = agenda.way(a, b)
          const back = agenda.way(b, a)
          if (!there.open || !back.open) {
            t.fail(`${id} cannot go from ${a.x},${a.y} to ${b.x},${b.y}`)
          }
          most = Math.max(most, there.long, back.long)
        }
      }
      t.ok(most > 0 && most <= REACH, `${id} walks ${most.toFixed(1)} m at most`)
    }
    const left = PHASES[0] / 1000 - LINGER - REACH / PACE - GREET
    for (const { who, talks } of scenes) {
      for (const lines of talks) {
        const long = lines.reduce((sum, line) => sum + reading(line), 0)
        t.ok(long <= left, `${who.join(' y ')} have time to finish`)
      }
    }
  }
})

test('paseos: nobody walks through a wall or jumps', (t) => {
  for (const town of towns) {
    const agenda = agendaOf(MAPS[town])
    const { width } = MAPS[town]
    for (const id of Object.keys(PASEOS[town].spots)) {
      let last = agenda.pose(id, NOON)
      let jump = 0
      let walls = 0
      let walked = 0
      for (let ms = 100; ms <= CYCLE * 6; ms += 100) {
        const pose = agenda.pose(id, NOON + ms)
        jump = Math.max(jump, metres(last, pose))
        if (!agenda.free[Math.round(pose.y) * width + Math.round(pose.x)]) walls++
        if (pose.act === 'walk') walked++
        last = pose
      }
      t.ok(jump <= PACE * 0.1 + 0.001, `${id} moves ${jump.toFixed(3)} m in a tenth of a second`)
      t.is(walls, 0, `${id} stays on free ground`)
      const share = walked / (CYCLE * 6 * 0.01)
      t.ok(share > 0.15 && share < 0.8, `${id} walks ${Math.round(share * 100)}% of the time`)
    }
  }
})

test('paseos: two games at the same hour see the same town', (t) => {
  const a = new Paseos()
  const b = new Paseos()
  b.residents(MAPS.nox, NOON - 5000)
  for (const ms of [0, 12345, 40000, 61000, 99999]) {
    t.alike(a.residents(MAPS.city, NOON + ms), b.residents(MAPS.city, NOON + ms))
  }
  const late = b.residents(MAPS.city, NOON + 20000)
  const now = a.residents(MAPS.city, NOON + 21000)
  const gap = Math.max(...now.map((one, i) => metres(one.at || one, late[i].at || late[i])))
  t.ok(gap <= PACE + 0.001, 'a clock one second off is one step off')
})

test('paseos: they meet, face each other and say every line once', (t) => {
  const agenda = agendaOf(MAPS.city)
  const paseos = new Paseos()
  let seen = 0
  for (let cycle = 0; cycle < 4; cycle++) {
    const start = NOON + cycle * CYCLE
    const said = new Map()
    for (let ms = 0; ms < PHASES[0]; ms += 200) {
      const list = paseos.residents(MAPS.city, start + ms)
      for (const one of list.filter((npc) => npc.say)) {
        const other = list.find((npc) => npc.id === one.with)
        const gap = metres(one.at || one, other.at || other)
        if (gap < 1.5 || gap > 2.5) t.fail(`${one.id} talks to ${other.id} from ${gap} m`)
        if (Math.cos(one.yaw - other.yaw) > -0.99) t.fail(`${one.id} does not face ${other.id}`)
        said.set(one.say.key + one.id, one.say.en)
      }
    }
    const meetings = agenda.meetingsOf(start / CYCLE)
    const lines = meetings.flatMap(({ lines: talk }) => talk.map((line) => line[1]))
    t.alike([...said.values()].sort(), lines.sort(), `vuelta ${cycle}: ${lines.length} lines`)
    const busy = meetings.flatMap(({ scene }) => scene.who)
    t.is(new Set(busy).size, busy.length, 'nobody is in two talks')
    seen += meetings.length
  }
  t.ok(seen >= 12, `${seen} talks in four rounds`)
})

test('paseos: who attends stays at the counter', (t) => {
  const paseos = new Paseos()
  for (let ms = 0; ms < CYCLE; ms += 3000) {
    const list = paseos.residents(MAPS.city, NOON + ms)
    for (const npc of MAPS.city.npcs.filter((one) => one.action)) {
      const live = list.find((one) => one.id === npc.id)
      if (live.x !== npc.x || live.y !== npc.y) t.fail(`${npc.id} left the counter`)
    }
  }
  t.pass()
})

// Un vecino que camina, la hora y un heroe parado un metro adelante suyo.
function walker(paseos, map = MAPS.city) {
  for (let ms = 0; ms < CYCLE; ms += 500) {
    const now = NOON + ms
    const one = paseos.residents(map, now).find((npc) => npc.passing)
    const next = one && agendaOf(map).pose(one.id, now + 4000)
    if (!one || next.act !== 'walk' || metres(next, one.at) < 4) continue
    const hero = { x: one.at.x + Math.sin(one.yaw) * 2, y: one.at.y + Math.cos(one.yaw) }
    return { id: one.id, now, hero }
  }
}

test('paseos: someone blocked waits a moment, goes on and catches up', (t) => {
  const paseos = new Paseos()
  const { id, now, hero } = walker(paseos)
  const at = (ms) => paseos.residents(MAPS.city, now + ms).find((npc) => npc.id === id)
  const start = at(0).at
  let ms = 0
  const run = (until, who) => {
    for (; ms <= until; ms += 66) paseos.step(MAPS.city, who, now + ms)
  }
  run(3000, hero)
  t.ok(metres(at(3000).at, start) < 0.1, 'stops in front of the hero')
  run(9000, hero)
  t.ok(metres(at(9000).at, start) > 1, 'does not wait forever')
  run(40000, { x: hero.x + 40, y: hero.y })
  t.alike(at(40000).at, new Paseos().residents(MAPS.city, now + 40000).find((n) => n.id === id).at)
})

test('paseos: someone you talk to listens until you leave', (t) => {
  const paseos = new Paseos()
  const { id, now, hero } = walker(paseos)
  const at = (ms) => paseos.residents(MAPS.city, now + ms).find((npc) => npc.id === id)
  const start = at(0).at
  paseos.listen(id, now)
  for (let ms = 0; ms <= 20000; ms += 66) paseos.step(MAPS.city, hero, now + ms)
  t.alike(at(20000).at, start, 'does not move while you talk')
  for (let ms = 20000; ms <= 23000; ms += 66) {
    paseos.step(MAPS.city, { x: hero.x + 12, y: hero.y }, now + ms)
  }
  t.ok(metres(at(23000).at, start) > 2, 'and goes back to their walk')
})

test('paseos: nobody is left behind by a duel, a trip or a locked phone', (t) => {
  for (const gap of [180000, 8 * 3600000, -3600000]) {
    const paseos = new Paseos()
    const { id, now, hero } = walker(paseos)
    paseos.listen(id, now)
    for (let ms = 0; ms <= 1000; ms += 66) paseos.step(MAPS.city, hero, now + ms)
    t.ok(paseos.timeOf(id, now + 1000) < now + 1000, 'waits for the hero')
    paseos.step(MAPS.city, hero, now + gap)
    t.is(paseos.timeOf(id, now + gap), now + gap, 'back on time after a gap of ' + gap)
  }
})

test('paseos: two who meet come from their own side and look at each other until they leave', (t) => {
  for (const map of [MAPS.city, MAPS.nox]) {
    const agenda = agendaOf(map)
    for (const scene of agenda.scenes.filter((one) => one.at)) {
      const mean = (id) =>
        agenda.spots[id].reduce((sum, [x]) => sum + x, 0) / agenda.spots[id].length
      const [a, b] = agenda.placesOf(scene)
      const [one, two] = scene.who
      t.is(a.x < b.x, mean(one) <= mean(two), `${one} and ${two} do not swap sides`)
    }
    // El encuentro termina a los 54 s; el que todavia no salio sigue de frente.
    let seen = 0
    for (let cycle = 0; cycle < 12; cycle++) {
      for (const { scene } of agenda.meetingsOf(cycle)) {
        const [id, other] = scene.who
        const end = cycle * CYCLE + PHASES[0]
        const leg = agenda.leg(id, cycle * PHASES.length + 1)
        if (leg.leaves < 0.2 || leg.way.long === 0) continue
        const pose = agenda.pose(id, end + 100)
        const [mine, theirs] = agenda.placesOf(scene)
        t.ok(
          Math.abs(Math.sin((pose.yaw - facing(mine, theirs)) / 2)) < 1e-6,
          `${id} still faces ${other}`
        )
        seen++
      }
    }
    t.ok(seen > 5)
  }
})

test('paseos: the terminal shows what is said nearby, in its language', (t) => {
  let now = NOON
  for (const language of ['es', 'en']) {
    const game = new Runa({ presence: false, now: () => now, name: 'Ada', language })
    game.title = false
    let one = null
    for (now = NOON; !one; now += 500) one = game.residents().find((npc) => npc.say)
    now -= 500
    game.walker.placeAt('city', one.x + 12, one.y + 5)
    const { name, text } = game.overheard()
    t.absent(/[^ -~]/.test(text), 'plain letters: ' + text)
    game.width = 140
    game.height = 40
    t.ok(style.stripAnsi(game.view()).includes(`${name}: ${text}`), `${name}: ${text}`)
  }
})

test('paseos: the game talks to people where they are', (t) => {
  let now = NOON
  const game = new Runa({ presence: false, now: () => now, name: 'Ada' })
  game.title = false
  const probe = walker(new Paseos())
  now = probe.now
  const live = game.residents().find((npc) => npc.id === probe.id)
  const fixed = MAPS.city.npcs.find((npc) => npc.id === probe.id)
  t.ok(metres(live, fixed) > 1, 'has left the starting cell')
  game.walker.placeAt('city', live.x, live.y + 1)
  t.is(game.nearbyNpc().id, probe.id)
  t.absent(game.npcAt(live.x, live.y), 'someone passing by does not block the way')
  game.enter()
  now += 5000
  for (let i = 0; i < 5; i++) game.onTick()
  const still = game.residents().find((npc) => npc.id === probe.id)
  t.is(still.x, live.x, 'waits while you talk')
  t.is(game.npcAt(live.x, live.y), null, 'and still lets you through')
})
