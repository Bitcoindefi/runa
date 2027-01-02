const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const vecinos = require('../scripts/tripo-vecinos.mjs')
const { MAPS, NPC_SPRITES, tileAt } = require('../lib/map.js')
const { FIELD_GUIDES } = require('../lib/field.js')
const { ADVENTURERS } = require('../lib/aventureros.js')
const { GUIDES } = require('../lib/chapter-zero/continent.js')
const { DWELLERS } = require('../lib/chapter-zero/babel.js')

const CX = 0.5
const CZ = 1

// Los NPC como los arma el visor (/world/<id>.json): el tipo sale del dibujo.
function npcsOf(mapId) {
  const kindOf = (sprite) =>
    Object.keys(NPC_SPRITES).find((kind) => NPC_SPRITES[kind] === sprite) || 'villager'
  return MAPS[mapId].npcs.map((npc) => ({
    id: npc.id,
    name: npc.name,
    kind: kindOf(npc.sprite),
    x: npc.x,
    y: npc.y,
    color: npc.color
  }))
}

function walkableOf(map) {
  return (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height && !tileAt(map, x, y).solid
}

// Los moldes que sabe coser ropa.js, leidos de su codigo: usa three.js y aca no
// se puede cargar.
const PATTERNS = (() => {
  const source = fs.readFileSync(path.join(__dirname, '../scripts/tripo-ropa.js'), 'utf8')
  const list = {}
  for (const name of ['HAIR', 'BEARD', 'HAT', 'WEAR']) {
    const from = source.indexOf(`const ${name} = {`)
    const body = source.slice(from, source.indexOf('\n}\n', from))
    list[name] = new Set([...body.matchAll(/^ {2}(\w+)\(s/gm)].map((found) => found[1]))
  }
  return list
})()

// Todo lo que lleva existe y tiene color.
function dressed(t, id, look) {
  const wrong = []
  for (const part of ['skin', 'tunic', 'sleeve', 'pad', 'legs', 'boots', 'belt', 'brow']) {
    if (!Number.isInteger(look[part])) wrong.push(part)
  }
  if (!PATTERNS.HAIR.has(look.hair.cut) || !Number.isInteger(look.hair.color)) wrong.push('hair')
  if (look.beard && !PATTERNS.BEARD.has(look.beard)) wrong.push(look.beard)
  if (look.hat && !PATTERNS.HAT.has(look.hat.kind)) wrong.push(look.hat.kind)
  for (const piece of [look.hat, ...look.wear].filter(Boolean)) {
    if (piece.kind !== look.hat?.kind && !PATTERNS.WEAR.has(piece.kind)) wrong.push(piece.kind)
    if (!Number.isInteger(piece.color)) wrong.push(piece.kind + ' colour')
    if ('cloth' in piece) wrong.push(piece.kind + ' cloth')
  }
  t.alike(wrong, [], `${id} is dressed`)
}

// La celda donde esta un NPC que se corrio (x, z) metros de su celda.
const cellAt = (home, w) => ({ x: home.x + Math.round(w.x / CX), y: home.y + Math.round(w.z / CZ) })

test('vecinos: every NPC of the city, NOX, the castle and the meadow gets its own look', (t) => {
  const all = []
  for (const mapId of ['city', 'nox', 'castle']) {
    for (const npc of npcsOf(mapId)) all.push([mapId, npc])
  }
  for (const guide of FIELD_GUIDES) {
    all.push(['field', { id: guide.id, name: guide.name, kind: 'resident', color: 'green' }])
  }
  // Los del Capitulo Cero, para cuando falta su modelo.
  for (const { id, name } of GUIDES) {
    const kind = { hermitana: 'priest', pescadora: 'resident' }[id] || 'villager'
    all.push(['hyperborea', { id, name, kind }])
  }
  for (const { id, name } of Object.values(DWELLERS)) {
    all.push(['babel', { id, name, kind: 'priest' }])
  }
  t.ok(all.length >= 25, 'all the inhabited maps are covered')
  const looks = new Map()
  for (const [mapId, npc] of all) {
    const look = vecinos.lookOf(mapId, npc)
    looks.set(npc.id, look)
    dressed(t, npc.id, look)
    t.ok(look.height >= 1.7 && look.height <= 2.4, `${npc.id} has a human height`)
    t.ok(look.roam > 0 && look.roam <= vecinos.RADIUS, `${npc.id} strolls within the radius`)
    t.alike(vecinos.lookOf(mapId, npc), look, `${npc.id} looks the same every time`)
  }

  const king = looks.get('aldren')
  t.ok(king.crown && king.scepter, 'King Aldren has a crown and a scepter')
  t.ok(
    [...looks.values()].every((look) => look === king || look.height < king.height),
    'the king is the tallest'
  )
  t.is(king.hat.kind, 'crown')
  t.is(king.tunic, 0xe0b34a, 'the king dresses in gold')
  t.is(looks.get('roan').weapon, 'spear', 'the guard carries a spear')
  t.is(looks.get('roan').hold, 'up', 'and holds it upright')
  t.is(looks.get('brom').weapon, 'warhammer', 'the smith carries a hammer')
  t.ok(
    looks.get('cedric').weapon === 'sword' && looks.get('cedric').shield,
    'the knight has sword and shield'
  )
  t.ok(looks.get('alma').staff, 'the priestess has a staff')
  t.is(looks.get('eira').weapon, 'longbow', 'Eira carries the longbow')
  t.ok(looks.get('nox-mycologist').staff, 'the NOX druid has a staff')
  for (const npc of npcsOf('nox')) {
    t.is(looks.get(npc.id).slim, 0.9, `${npc.id} is a slender elf`)
    t.ok(looks.get(npc.id).ears, `${npc.id} has pointed ears`)
  }
  t.not(
    looks.get('nox-sentinel').tunic,
    looks.get('roan').tunic,
    'the two kingdoms dress differently'
  )

  // Nadie se confunde con otro: ninguna pareja comparte cabeza y ropa.
  const seen = new Map()
  for (const [id, look] of looks) {
    const face = JSON.stringify([look.skin, look.hair, look.beard, look.hat])
    const clothes = JSON.stringify([look.tunic, look.sleeve, look.legs, look.wear])
    t.absent(seen.get(face + clothes), `${id} is not dressed as ${seen.get(face + clothes)}`)
    seen.set(face + clothes, id)
  }
  t.ok(new Set([...looks.values()].map((look) => look.skin)).size >= 7, 'all kinds of skin')
  // Como en su retrato del dialogo.
  t.is(looks.get('brom').beard, 'full')
  t.is(looks.get('bruno').beard, 'moustache')
  t.is(looks.get('vera').hair.cut, 'braids')
  t.is(looks.get('elian').hat.kind, 'tricorne')
  t.is(looks.get('alma').hat.kind, 'hood')
  for (const id of ['hermitana', 'pescadora', 'enhedu', 'tabni']) t.absent(looks.get(id).beard, id)
})

test('vecinos: adventurers dress for their craft and no two are the same', (t) => {
  const crafts = Object.keys(vecinos.CLASSES)
  t.is(crafts.length, 5)
  const seen = new Set()
  for (const craft of crafts) {
    for (const id of ['ada', 'bo', 'cy', 'dan', 'eli', 'fay']) {
      const npc = { id, name: id, kind: 'adventurer', craft }
      const look = vecinos.lookOf('field', npc)
      dressed(t, craft + ' ' + id, look)
      t.ok(look.weapon || look.staff, `${craft} ${id} is armed`)
      t.alike(vecinos.lookOf('city', npc), look, `${craft} ${id} is the same on any map`)
      seen.add(JSON.stringify([look.skin, look.hair, look.beard, look.wear, look.hat]))
    }
  }
  t.is(seen.size, 30, 'thirty different people')
  const mine = vecinos.lookOf('field', {
    id: 'ada',
    kind: 'adventurer',
    craft: 'spear',
    cloth: 0x123456
  })
  t.is(mine.tunic, 0x123456, 'and can wear a given colour')
  t.absent('cloth' in mine)
})

test('vecinos: a stranger is always somebody', (t) => {
  for (const mapId of ['city', 'nox', 'castle', 'field', 'nowhere']) {
    for (const kind of ['guard', 'smith', 'armorer', 'priest', 'alchemist', 'tavern', 'x']) {
      for (let i = 0; i < 6; i++) dressed(t, kind + i, vecinos.lookOf(mapId, { id: 'n' + i, kind }))
    }
  }
})

test('vecinos: wander spots stay within the radius, on walkable cells, with a clear path', (t) => {
  let total = 0
  for (const mapId of ['city', 'nox', 'castle']) {
    const map = MAPS[mapId]
    const walkable = walkableOf(map)
    const npcs = npcsOf(mapId)
    const homes = new Set(npcs.map((npc) => npc.x + ',' + npc.y))
    for (const npc of npcs) {
      const look = vecinos.lookOf(mapId, npc)
      const rand = vecinos.seeded(look.seed)
      const spots = vecinos.wanderSpots({ x: npc.x, y: npc.y }, walkable, rand, {
        cx: CX,
        cz: CZ,
        radius: look.roam,
        count: 3,
        avoid: (x, y) => homes.has(x + ',' + y)
      })
      t.ok(spots.length <= 3, `${npc.id}: at most three spots`)
      for (const spot of spots) {
        total++
        const d = Math.hypot(spot.dx * CX, spot.dy * CZ)
        if (d > look.roam + 1e-9) t.fail(`${npc.id}: spot ${spot.dx},${spot.dy} is ${d} m away`)
        if (!walkable(npc.x + spot.dx, npc.y + spot.dy)) t.fail(`${npc.id}: spot on a wall`)
        if (homes.has(npc.x + spot.dx + ',' + (npc.y + spot.dy))) t.fail(`${npc.id}: on a home`)
        if (!vecinos.clearPath({ x: npc.x, y: npc.y }, spot.dx, spot.dy, walkable)) {
          t.fail(`${npc.id}: no straight path to ${spot.dx},${spot.dy}`)
        }
        t.is(spot.x, spot.dx * CX)
        t.is(spot.z, spot.dy * CZ)
      }
      for (let i = 0; i < spots.length; i++) {
        for (let j = i + 1; j < spots.length; j++) {
          const gap = Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z)
          if (gap < 1.2) t.fail(`${npc.id}: two spots ${gap} m apart`)
        }
      }
    }
  }
  t.ok(total > 40, 'most NPCs have somewhere to stroll')

  // Encerrado entre paredes: se queda en su celda.
  const boxed = vecinos.wanderSpots({ x: 5, y: 5 }, (x, y) => x === 5 && y === 5, Math.random)
  t.alike(boxed, [], 'a walled-in NPC has no spots')
  // Una pared en el medio corta el camino recto aunque la otra punta se pise.
  const wall = (x, y) => !(x === 6 && y === 5)
  t.absent(vecinos.clearPath({ x: 5, y: 5 }, 2, 0, wall), 'a wall blocks the straight path')
  t.ok(vecinos.clearPath({ x: 5, y: 5 }, 0, 2, wall), 'another direction is free')
  // En diagonal se miran solo las celdas que la recta cruza: de (5,5) a (7,6)
  // pasa por (6,5) y no por (5,6).
  const crossed = (x, y) => !(x === 6 && y === 5)
  const beside = (x, y) => !(x === 5 && y === 6)
  t.absent(vecinos.clearPath({ x: 5, y: 5 }, 2, 1, crossed), 'a crossed corner cell blocks')
  t.ok(vecinos.clearPath({ x: 5, y: 5 }, 2, 1, beside), 'a cell beside the line does not')
})

test('vecinos: a long stroll never leaves the radius nor steps off walkable ground', (t) => {
  const map = MAPS.city
  const walkable = walkableOf(map)
  const npcs = npcsOf('city')
  const homes = new Set(npcs.map((npc) => npc.x + ',' + npc.y))
  let walked = 0
  for (const npc of npcs) {
    const look = vecinos.lookOf('city', npc)
    const rand = vecinos.seeded(look.seed)
    const spots = vecinos.wanderSpots({ x: npc.x, y: npc.y }, walkable, rand, {
      cx: CX,
      cz: CZ,
      radius: look.roam,
      count: 3,
      avoid: (x, y) => homes.has(x + ',' + y)
    })
    const w = vecinos.createWander(spots, rand, 0)
    let far = 0
    let bad = null
    let moved = 0
    for (let step = 0; step < 30 * 120; step++) {
      vecinos.stepWander(w, 1 / 30, null)
      far = Math.max(far, Math.hypot(w.x, w.z))
      if (w.gait === 'Walk') moved++
      const cell = cellAt(npc, w)
      if (!bad && !walkable(cell.x, cell.y)) bad = cell
    }
    t.ok(far <= look.roam + 1e-6, `${npc.id} stays within ${look.roam} m (${far.toFixed(2)})`)
    t.absent(bad, `${npc.id} only steps on walkable cells`)
    if (spots.length) {
      t.ok(moved > 0, `${npc.id} walks in two minutes`)
      walked++
    }
  }
  t.ok(walked >= 12, 'most of the city strolls')
})

test('vecinos: the hero brings the NPC home, it faces the hero and nods when greeted', (t) => {
  const rand = vecinos.seeded(0.25)
  const w = vecinos.createWander([{ dx: 4, dy: 0, x: 2, z: 0 }], rand, 0)
  // Que llegue a su punto de paseo.
  for (let i = 0; i < 30 * 30 && !(w.x === 2 && w.mode === 'pause'); i++) {
    vecinos.stepWander(w, 1 / 30, null)
  }
  t.is(w.x, 2, 'it reached its spot')
  // El heroe aparece a 3 m de la celda, al sur: vuelve y lo mira.
  const hero = { x: 0.5, z: 3 }
  for (let i = 0; i < 30 * 5; i++) vecinos.stepWander(w, 1 / 30, hero)
  t.is(w.x, 0, 'back on its cell')
  t.is(w.z, 0)
  t.is(w.gait, 'Idle')
  const want = vecinos.yawTo(0, 0, hero.x, hero.z)
  t.ok(Math.abs(vecinos.wrapAngle(w.yaw - want)) < 0.01, 'it faces the hero')

  // Lejos de FACE pero cerca de ATTEND: espera en su celda sin pasear.
  const near = { x: 0, z: (vecinos.FACE + vecinos.ATTEND) / 2 }
  for (let i = 0; i < 30 * 20; i++) vecinos.stepWander(w, 1 / 30, near)
  t.is(Math.hypot(w.x, w.z), 0, 'it waits on its cell while the hero is around')

  vecinos.greet(w)
  t.is(w.talk, vecinos.TALK, 'greeting starts the talk gesture')
  let nodded = 0
  for (let i = 0; i < 30 * 3; i++) {
    const g = vecinos.gesture(w.talk)
    nodded = Math.max(nodded, g.nod)
    vecinos.stepWander(w, 1 / 30, hero)
    t.is(Math.hypot(w.x, w.z), 0)
  }
  t.ok(nodded > 0.2, 'it nods')
  t.is(w.talk, 0, 'the gesture ends')
  t.alike(vecinos.gesture(0), { nod: 0, sway: 0 }, 'no gesture when not talking')

  // Se va el heroe: despues de una pausa sigue paseando.
  let strolled = false
  for (let i = 0; i < 30 * 15; i++) {
    vecinos.stepWander(w, 1 / 30, null)
    if (w.gait === 'Walk') strolled = true
  }
  t.ok(strolled, 'it strolls again once the hero leaves')
})

test('vecinos: the phone budget animates only the nearest rigs within range', (t) => {
  const { rigs, range } = vecinos.BUDGET.phone
  t.ok(rigs <= 8, 'at most eight animated rigs on a phone')
  t.ok(range <= 25, 'only within 25 m')
  const list = []
  for (let i = 0; i < 17; i++) list.push({ i, d: (i * 7) % 40 })
  const active = vecinos.pickActive(list, rigs, range)
  const expected = list
    .filter((entry) => entry.d <= range)
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, rigs)
    .map((entry) => entry.i)
  t.alike(
    [...active].sort((a, b) => a - b),
    expected.sort((a, b) => a - b),
    'the nearest ones'
  )
  t.ok(active.size <= rigs)
  t.ok(
    [...active].every((i) => list[i].d <= range),
    'nobody beyond the range'
  )
  t.is(vecinos.pickActive(list, 0, range).size, 0)

  // Al borde: el que ya se animaba no se apaga por centimetros.
  const edge = [
    { i: 0, d: 10 },
    { i: 1, d: 10.5 }
  ]
  t.alike([...vecinos.pickActive(edge, 1, range)], [0])
  t.alike([...vecinos.pickActive(edge, 1, range, new Set([1]))], [1], 'hysteresis keeps it')
  t.alike([...vecinos.pickActive([{ i: 3, d: range + 1 }], 8, range, new Set([3]))], [3])
  t.is(vecinos.pickActive([{ i: 3, d: range + 2 }], 8, range, new Set([3])).size, 0)
})

test('vecinos: the walk clip follows the ground speed without skating', (t) => {
  const pace = (vecinos.WALK_PACE * 1.8) / vecinos.WALK_HEIGHT
  t.ok(Math.abs(vecinos.walkScale(pace, 1.8) - 1) < 1e-9, 'at its pace the clip plays as is')
  t.is(vecinos.walkScale(100, 1.8), vecinos.WALK_MOST, 'never faster than the cap')
  t.is(vecinos.walkScale(0, 1.8), 0.5, 'never slower than half')
  t.ok(
    vecinos.walkScale(vecinos.STROLL, 2.3) < vecinos.walkScale(vecinos.STROLL, 1.8),
    'tall legs step slower'
  )
})

test('vecinos: who has a model of their own, and who does not', (t) => {
  const people = new Map()
  for (const mapId of ['city', 'nox', 'castle']) {
    for (const npc of npcsOf(mapId)) people.set(npc.id, npc.name)
  }
  for (const who of [...FIELD_GUIDES, ...ADVENTURERS]) people.set(who.id, who.name)
  const files = new Set()
  for (const [id, model] of Object.entries(vecinos.MODELS)) {
    t.ok(people.has(id), `${id} lives in the game`)
    t.alike(vecinos.modelOf({ id }), model)
    // El visor y las copias livianas saltean cualquier otro nombre.
    t.ok(/^[\w-]+\.glb$/.test(model.file) && vecinos.PERSON.test(model.file), model.file)
    const [name] = model.file.slice(3, -4).split('-')
    t.ok((people.get(id) || '').toLowerCase().includes(name), `${model.file} is ${people.get(id)}`)
    t.absent(files.has(model.file), `${model.file} is nobody else's`)
    files.add(model.file)
    const { height } = model
    t.ok(height === undefined || (height > 0.9 && height < 2.6), `${id} fits through a door`)
  }
  const nox = ['priestess', 'smith', 'alchemist', 'merchant', 'sentinel', 'mycologist', 'armorer']
  const court = ['aldren', 'cedric', 'roan']
  const town = [
    'brom',
    'bruno',
    'sira',
    'alma',
    'olmo',
    'iris',
    'lina',
    'ines',
    'tadeo',
    'teo',
    'mara',
    'gael',
    'nora',
    'vera',
    'elian'
  ]
  const field = ['vaelis', 'yara', 'odo', 'bastian', 'dara']
  for (const id of [...nox.map((one) => 'nox-' + one), ...court, ...town, ...field]) {
    t.ok(vecinos.modelOf({ id }), `${id} has one`)
  }
  // Los demas van con el cuerpo del heroe.
  for (const id of ['nobody', 'constructor', undefined]) t.is(vecinos.modelOf({ id }), null)
  t.absent(vecinos.PERSON.test('npc-ilse.glb') || vecinos.PERSON.test('heroe-anim.glb'))
})

test('vecinos: whoever has a body has its own drawing, and nobody is left from before', (t) => {
  const dir = path.join(__dirname, '..', 'assets', 'npcs')
  const drawn = fs.readdirSync(dir).sort()
  t.alike(
    drawn,
    Object.keys(vecinos.MODELS)
      .map((id) => id + '.webp')
      .sort()
  )
  // El visor y el armado del sitio dejan pasar estos nombres: minusculas y guiones.
  t.ok(drawn.every((file) => /^[a-z-]+\.webp$/.test(file)))
  t.ok(drawn.every((file) => fs.statSync(path.join(dir, file)).size < 40000))
})

test('vecinos: a model of their own walks at the pace its file says', (t) => {
  const near = (a, b) => Math.abs(a - b) < 1e-9
  const mine = vecinos.paceOf({ version: 1, paso: 0.5, carrera: 1.4, arma: 'right' })
  t.alike(mine, { walk: 0.5, run: 1.4 })
  // A su paso, el clip va como es, mida lo que mida.
  for (const height of [1.2, 1.9]) {
    t.ok(near(vecinos.walkScale(0.5 * height, height, mine), 1), `walks at ${height} m`)
    const run = vecinos.strideOf(1.4 * height, height, mine)
    if (1.4 * height >= vecinos.RUN_FROM) t.ok(run.clip === 'Run' && near(run.scale, 1), 'runs')
  }
  t.is(vecinos.strideOf(100, 1.9, mine).scale, vecinos.RUN_MOST, 'with the same caps')
  // Un archivo que no lo dice, o lo dice mal, camina como el heroe.
  for (const runa of [undefined, null, {}, { paso: 0, carrera: -1 }, { paso: 'x' }]) {
    const pace = vecinos.paceOf(runa)
    t.is(vecinos.walkScale(0.7, 1.9, pace), vecinos.walkScale(0.7, 1.9))
    t.alike(vecinos.strideOf(2.6, 1.9, pace), vecinos.strideOf(2.6, 1.9))
  }
})

test('vecinos: a nod does not pile up on a bone its clip leaves still', (t) => {
  // Un giro de un solo numero, y un mezclador que como el de three.js escribe el hueso
  // solo cuando el clip cambio.
  const turn = (angle) => ({
    angle,
    clone() {
      return turn(this.angle)
    },
    copy(other) {
      this.angle = other.angle
    }
  })
  const clip = (at) => (at < 5 ? 0.5 : 0.5 + at / 100)
  const nodding = (gestures) => {
    const bone = { quaternion: turn(0) }
    let written = null
    const seen = []
    for (let frame = 0; frame < 10; frame++) {
      if (gestures) gestures.release()
      if (clip(frame) !== written) bone.quaternion.angle = written = clip(frame)
      // Dos giros en el mismo cuadro, como el que asiente agachado.
      for (const by of [0.1, 0.2]) {
        if (gestures) gestures.hold(bone)
        bone.quaternion.angle += by
      }
      seen.push(bone.quaternion.angle - clip(frame))
    }
    return seen
  }
  t.ok(Math.max(...nodding(null)) > 1, 'without giving the bone back the head comes off')
  t.ok(
    nodding(new vecinos.Gestures()).every((by) => Math.abs(by - 0.3) < 1e-9),
    'every frame leans the same'
  )
})
