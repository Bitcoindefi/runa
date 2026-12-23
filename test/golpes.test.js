const { test } = require('brittle')
const crypto = require('bare-crypto')
const fs = require('bare-fs')
const path = require('bare-path')
const golpes = require('../scripts/tripo-golpes.mjs')
const { ADVENTURERS } = require('../lib/aventureros.js')
const { items } = require('../lib/content.js')

const { CRAFTS, FILE, Fighter, MOVES, PARTS, SOCKET, STYLES, VERSION } = golpes
const { arcOf, blowOf, landsOf, styleOf, weights } = golpes

// Los huesos de heroe-anim.glb que mueven los clips: ese GLB no esta en git.
const sides = (names) => names.flatMap((name) => ['Left' + name, 'Right' + name])
const BONES = new Set([
  ...['Hips', 'Spine', 'Spine01', 'Spine02', 'neck', 'Head', 'head_end', 'headfront', SOCKET],
  ...sides(['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase'])
])

// El GLB: su JSON y una funcion que lee los numeros de un accessor.
function readGlb(file) {
  const data = fs.readFileSync(path.join(__dirname, '..', file))
  const size = data.readUInt32LE(12)
  const json = JSON.parse(data.subarray(20, 20 + size).toString())
  const body = 20 + size + 8
  const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }
  const read = (index) => {
    const { bufferView, byteOffset = 0, componentType, count, type } = json.accessors[index]
    const view = json.bufferViews[bufferView]
    const start = body + (view.byteOffset || 0) + byteOffset
    const short = componentType === 5122
    const step = view.byteStride || width[type] * (short ? 2 : 4)
    return Array.from({ length: count }, (_, i) =>
      Array.from({ length: width[type] }, (_, j) =>
        short
          ? data.readInt16LE(start + i * step + j * 2) / 32767
          : data.readFloatLE(start + i * step + j * 4)
      )
    )
  }
  return { json, read, bytes: data.length }
}

// Una accion de mentira: anota lo que three.js haria con ella.
function stage() {
  const actions = new Map()
  const fighter = new Fighter((name, part) => {
    const key = name + ' ' + part
    if (!actions.has(key)) {
      const action = { on: false, weight: 0, time: 0 }
      action.play = () => (action.on = true)
      action.stop = () => (action.on = false)
      action.setEffectiveWeight = (weight) => (action.weight = weight)
      actions.set(key, action)
    }
    return actions.get(key)
  })
  const run = (seconds, moving = false) => {
    for (let t = 0; t < seconds - 1e-9; t += 0.02) fighter.update(0.02, moving)
  }
  // Los clips que suenan: las tres partes de cada uno van juntas.
  const playing = () => {
    const on = [...actions].filter(([, action]) => action.on).map(([key]) => key)
    const names = [...new Set(on.map((key) => key.split(' ')[0]))]
    return on.length === names.length * PARTS.length ? names : on
  }
  return { actions, fighter, run, playing }
}

test('the fight clips are bones and motion only, and match the table', (t) => {
  const { json, read, bytes } = readGlb(FILE)
  t.absent(json.meshes || json.skins || json.images, 'no mesh of the hero inside')
  t.ok(bytes < 300 * 1024, `${bytes} bytes`)
  t.alike(json.animations.map((clip) => clip.name).sort(), Object.keys(MOVES).sort())
  const strays = new Set()
  for (const clip of json.animations) {
    const times = clip.samplers.map((sampler) => read(sampler.input).flat())
    const ends = Math.max(...times.map((list) => list.at(-1)))
    t.ok(times.every((list) => list[0] === 0) && Math.abs(ends - MOVES[clip.name].lasts) < 0.002)
    for (const { target, sampler } of clip.channels) {
      const bone = json.nodes[target.node].name
      if (!BONES.has(bone)) strays.add(bone)
      if (!MOVES[clip.name].loop) continue
      const values = read(clip.samplers[sampler].output)
      const gap = Math.max(...values[0].map((v, i) => Math.abs(v - values.at(-1)[i])))
      if (gap > (target.path === 'rotation' ? 0.002 : 0.05)) strays.add(clip.name + ' ' + bone)
    }
  }
  t.alike([...strays], [], 'every bone is one of the hero, and the loops close')
  const made = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', FILE)))
  t.is(VERSION, made.digest('hex').slice(0, 8), 'the version is the one of this file')
})

test('the blows land where golpes_heroe.py says', (t) => {
  // El momento del golpe no esta en el GLB: sale de donde se lo dibuja.
  const file = path.join(__dirname, '..', 'scripts', 'blender', 'golpes_heroe.py')
  const source = fs.readFileSync(file, 'utf8')
  const lands = {}
  for (const [, name, maker] of source.matchAll(/^ {4}"(\w+)": (\w+)\(/gm)) {
    const body = source.split(new RegExp(`^def ${maker}\\(`, 'm'))[1].split(/^(?:def |\w+ = )/m)[0]
    const blow = /golpe=([\d.]+)/.exec(body)
    if (blow) lands[name] = Number(blow[1])
  }
  const table = Object.entries(MOVES).filter(([, move]) => move.lands)
  t.alike(lands, Object.fromEntries(table.map(([name, move]) => [name, move.lands])))
})

test('every weapon and every craft has its guard and its blows', (t) => {
  for (const item of Object.values(items).filter((one) => one.kind === 'weapon')) {
    t.is(styleOf(item.id), item.id, item.id + ' has a style')
  }
  for (const who of ADVENTURERS) t.ok(STYLES[CRAFTS[who.craft]], who.craft + ' has a style')
  t.is(styleOf(null), 'unarmed')
  t.is(styleOf('constructor'), 'unarmed')
  for (const [style, { guard, blows, arcs }] of Object.entries(STYLES)) {
    t.ok(MOVES[guard].loop, style + ' waits in a loop')
    for (const blow of blows) t.ok(MOVES[blow].lands > 0 && MOVES[blow].lands < MOVES[blow].lasts)
    t.ok(!arcs || arcs.length === blows.length)
  }
  t.alike(
    [1, 2, 3].map((n) => blowOf('sword', n)),
    ['Slash', 'Slash_Back', 'Slash']
  )
  t.is(landsOf('sword', 2), MOVES.Slash_Back.lands)
  t.is(arcOf('spear', 1), null, 'a thrust leaves no arc')
})

test('the weights give each layer its share over the walking clip', (t) => {
  for (const legs of [0, 0.4, 1]) {
    const shares = [0.2, 0.5]
    const parts = weights(shares, legs)
    const low = parts.reduce((sum, one) => sum + one.legs, 0)
    const all = parts.reduce((sum, one) => sum + one.chest + one.turned, 0)
    parts.forEach((one, i) => {
      const high = one.chest + one.turned
      t.ok(Math.abs(high / (1 + all) - shares[i]) < 1e-9, 'from the chest up')
      t.ok(Math.abs(one.legs / (1 + low) - shares[i] * (1 - legs)) < 1e-9, 'the legs')
      // Lo que la cadera deja de girar lo gira la cintura: el pecho apunta igual.
      t.ok(Math.abs(one.turned / high - legs) < 1e-9, 'the waist makes up for the hips')
    })
  }
  const [cover] = weights([1])
  t.ok(Number.isFinite(cover.legs + cover.chest), 'covering all of it is still a number')
})

test('a blow lands when it was asked to', (t) => {
  for (const wait of [0.05, 0.2, 0.3, 0.9]) {
    const { fighter, run } = stage()
    fighter.guard('sword')
    run(0.5)
    const name = fighter.strike('sword', { in: wait })
    t.is(name, 'Slash')
    // El cuadro del pedido no suma: dt es de lo que ya paso.
    fighter.update(0.02)
    run(wait)
    const layer = fighter.layers.find((one) => one.name === name)
    t.ok(Math.abs(layer.t - MOVES.Slash.lands) < 0.021, `asked in ${wait}, at ${layer.t}`)
  }
  const { fighter } = stage()
  fighter.guard('sword')
  t.alike(
    [1, 2].map(() => fighter.strike('sword')),
    ['Slash', 'Slash_Back'],
    'they alternate'
  )
  t.is(fighter.strike('sword', { n: 3 }), 'Slash', 'or follow the count they are given')
})

test('the hit stop of a duel does not hold a blow that is on its way', (t) => {
  const { fighter } = stage()
  fighter.guard('sword')
  fighter.strike('sword', { in: 0.3 })
  // El dano sale a los 0.3 s de reloj, con 0.1 s de pausa en el medio.
  for (let i = 0; i <= 15; i++) fighter.update(i > 4 && i < 10 ? 0.001 : 0.02, false, 0.02)
  const { t: at } = fighter.layers.find((one) => one.name === 'Slash')
  t.ok(Math.abs(at - MOVES.Slash.lands) < 0.021, `lands with the damage, at ${at}`)
  fighter.update(0.001, false, 0.02)
  fighter.update(0.001, false, 0.02)
  t.ok(fighter.layers.find((one) => one.name === 'Slash').t - at < 0.03, 'and then it holds')
})

test('the guard comes back after the blow, and everything stops at the end', (t) => {
  const { actions, fighter, run, playing } = stage()
  fighter.guard('spear')
  run(0.4)
  t.is(fighter.share, 1, 'the guard covers the idle')
  fighter.strike('spear')
  run(0.2)
  t.ok(actions.get('Thrust chest').weight > 50 && actions.get('Guard_Spear chest').weight < 1)
  run(1)
  t.alike(playing(), ['Guard_Spear'])
  fighter.block(true)
  run(0.5)
  t.alike(playing(), ['Block'], 'covering replaces the guard')
  t.is(fighter.hurt(), false, 'a covered blow does not open the guard')
  fighter.block(false)
  fighter.guard(null)
  run(0.5)
  t.alike(playing(), [])
  t.is(fighter.share, 0)
})

test('taking a hit never cuts the blow on its way', (t) => {
  const { fighter, run } = stage()
  fighter.guard('warhammer')
  fighter.strike('warhammer')
  run(0.2)
  t.is(fighter.hurt(), false)
  run(0.4)
  t.is(fighter.hurt(), true, 'after it lands, it shows')
  fighter.strike('warhammer', { in: 1 })
  run(0.1)
  t.is(fighter.hurt(), true, 'and while the next one is far')
})

test('on the move only the chest fights', (t) => {
  const { actions, fighter, run } = stage()
  fighter.guard('sword')
  run(0.4, true)
  t.ok(fighter.share < 0.05, 'running lowers the guard')
  run(0.6, true)
  fighter.strike('sword')
  run(0.24, true)
  t.ok(actions.get('Slash legs').weight < 0.05, 'the legs keep running')
  t.ok(actions.get('Slash turned').weight > 50, 'the arms strike')
})

test('the cheer waits, and walking away or a new fight calls it off', (t) => {
  const { fighter, run } = stage()
  const shown = () => fighter.layers.some((layer) => layer.name === 'Cheer')
  fighter.cheer(0.4)
  run(0.3)
  t.absent(shown())
  run(0.3)
  t.ok(shown())
  run(0.5, true)
  t.absent(shown(), 'walking away ends it')
  fighter.cheer(0.4)
  fighter.guard('dagger')
  run(0.8)
  t.absent(shown(), 'a new fight forgets it')
  fighter.fall()
  run(3)
  t.is(fighter.layers.at(-1).name, 'Fall', 'the fallen stay down')
  fighter.rise()
  run(0.4)
  t.absent(fighter.layers.some((layer) => layer.name === 'Fall'))
  fighter.reset()
  t.is(fighter.layers.length + fighter.waiting.length, 0)
})
