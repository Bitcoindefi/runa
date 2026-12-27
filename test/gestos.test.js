// Los gestos de la gente al hablar (scripts/tripo-gestos.mjs): que cada frase de la tabla
// exista en el juego y como entra y sale un gesto. Lo que se ve lo pone gente.js.
const { test } = require('brittle')
const gestos = require('../scripts/tripo-gestos.mjs')
const { PASEOS } = require('../lib/charlas.js')
const { ADVENTURERS, CHATS, SAYS } = require('../lib/aventureros.js')
const { MAPS } = require('../lib/map.js')

test('gestos: every line of the table is said in the game', (t) => {
  const said = new Set()
  for (const { scenes } of Object.values(PASEOS)) {
    for (const { talks } of scenes) for (const [, en] of talks.flat()) said.add(en)
  }
  for (const { lines } of CHATS) for (const [, en] of lines) said.add(en)
  for (const [en] of Object.values(SAYS).flat()) said.add(en)
  t.ok(gestos.lines.size > 50)
  for (const [line, name] of gestos.lines) {
    t.ok(said.has(line), line)
    t.ok(gestos.GESTURES.includes(name), name)
  }
  // Y toda frase del juego tiene uno.
  for (const line of said) t.ok(gestos.GESTURES.includes(gestos.gestureOf(line)), line)
  t.is(gestos.gestureOf('Is that so?'), 'Shrug')
  t.is(gestos.gestureOf('That is so.'), 'Agree')
})

test('gestos: how everyone receives the hero', (t) => {
  const people = new Set(ADVENTURERS.map(({ id }) => id))
  for (const { npcs = [] } of Object.values(MAPS)) for (const { id } of npcs) people.add(id)
  for (const id of people) t.ok(gestos.GESTURES.includes(gestos.greetingOf(id)), id)
  t.is(gestos.greetingOf('aldren'), 'Agree', 'the king does not wave')
  t.is(gestos.greetingOf('bruno'), 'Wave')
})

test('gestos: a gesture comes in, stays and leaves without a jump', (t) => {
  const talker = new gestos.Talker()
  t.is(talker.step(0.1), null, 'nothing to do yet')
  t.ok(talker.start('Wave', 2))
  t.absent(talker.start('Bow', 2), 'one at a time')
  let [last, top, steps] = [0, 0, 0]
  for (let now = talker.step(1 / 60); now; now = talker.step(1 / 60)) {
    steps++
    t.ok(Math.abs(now.weight - last) < 0.12 && now.t <= 2)
    ;[last, top] = [now.weight, Math.max(top, now.weight)]
  }
  t.is(top, 1)
  t.ok(last < 0.02, 'gone before it ends')
  t.ok(steps > 100 && steps < 130, 'it lasts what its clip lasts')

  talker.start('Bow', 3)
  for (let i = 0; i < 40; i++) talker.step(1 / 60)
  talker.stop()
  for (let i = 0; i < 30; i++) talker.step(1 / 60)
  t.is(talker.step(1 / 60), null, 'one that walks away cuts it short')
})

test('gestos: a line starts its gesture once', (t) => {
  const talker = new gestos.Talker()
  t.ok(talker.says('Running.'))
  t.absent(talker.says('Running.'))
  t.absent(talker.says(null))
  t.ok(talker.says('Running.'), 'said again later, it counts again')
})
