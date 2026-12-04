const { test } = require('brittle')
const { Runa, COMBAT_KEYS } = require('../lib/game.js')
const { Field } = require('../lib/field.js')
const { BossZone } = require('../lib/boss-zone.js')
const { World } = require('../lib/world.js')
const { WORLD_BOSS } = require('../lib/world-boss.js')
const { Player, SAVE_VERSION, migrate, xpToLeave } = require('../lib/shop.js')
const { items, foes } = require('../lib/content.js')
const { COMBAT_RULES, skillBlow, playTurn, gameTicks } = require('../lib/combat-rules.js')
const skills = require('../lib/skills.js')
const render = require('../lib/render.js')
const estado = require('../scripts/tripo-estado.js')
const combate = require('../scripts/tripo-combate.mjs')

// Las habilidades (L8, lib/skills.js, docs/habilidades.md).

function press(game, name) {
  return game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })
}

function xpFor(level) {
  let xp = 0
  for (let at = 1; at < level; at++) xp += xpToLeave(at)
  return xp
}

function startGame(game, name = 'Ada') {
  press(game, 'enter')
  for (const sequence of name) {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  press(game, 'enter')
}

function memorySaves() {
  const records = new Map()
  return {
    records,
    list() {
      return Array.from({ length: 3 }, (_, index) => {
        const data = records.get(index + 1)
        return data
          ? { slot: index + 1, empty: false, corrupt: false, name: data.name, savedAt: '1' }
          : { slot: index + 1, empty: true, corrupt: false }
      })
    },
    save(slot, state) {
      records.set(slot, JSON.parse(JSON.stringify(state)))
      return this.list()[slot - 1]
    },
    load(slot) {
      return JSON.parse(JSON.stringify(records.get(slot)))
    }
  }
}

// Una pelea de la pradera pegada al monstruo pedido, con la ficha que se pida.
function fightWith(kind, game) {
  game.field = new Field({ player: game.player, seed: 3 })
  game.seen = new Set()
  const foe = game.field.foes.find((candidate) => !candidate.dead && candidate.x > 4)
  foe.kind = kind
  game.field.player.x = foe.x - 1
  game.field.player.y = foe.y
  game.move(1, 0)
  return game.field.combat.world
}

// Un mundo suelto con la ficha puesta (como test/balance.test.js).
function worldWith(foe, opts = {}) {
  const player = new Player({
    xp: xpFor(opts.level || 1),
    potions: opts.potions ?? 2,
    items: opts.items || ['dagger'],
    equipped: opts.equipped || { left_hand: 'dagger' },
    skills: opts.skills
  })
  const world = player.outfit(new World(foe))
  world.foe.x = opts.dist ?? 1
  return { player, world }
}

test('skills: los puntos salen del nivel y los rangos abren en 1, 5 y 10', (t) => {
  t.is(skills.points(1), 0, 'el nivel 1 no da puntos')
  t.is(skills.points(5), 4)
  t.is(skills.points(30), 29)
  t.alike(skills.RANK_GATE, [1, 5, 10])
  t.is(skills.SKILL_IDS.length * skills.MAX_RANK, 18, 'el arbol se llena con 18 puntos')

  const ranks = skills.emptySkills()
  t.absent(skills.canLearn(ranks, 1, 'tech').ok, 'sin puntos no se aprende')
  t.is(skills.canLearn(ranks, 1, 'tech').reason, 'no tenes puntos libres: subi de nivel')
  t.ok(skills.learn(ranks, 3, 'tech').ok)
  t.is(ranks.tech, 1)
  const gate = skills.canLearn(ranks, 3, 'tech')
  t.absent(gate.ok)
  t.is(gate.reason, 'el rango 2 pide nivel 5')
  t.ok(skills.learn(ranks, 3, 'tough').ok)
  t.is(skills.freePoints(3, ranks), 0, 'nivel 3: dos puntos, dos gastados')
  t.absent(skills.learn(ranks, 3, 'quick').ok)
  t.absent(skills.canLearn(ranks, 9, 'nada').ok, 'una habilidad que no existe')
  t.is(skills.respecCost(8), 80, 'reasignar: 10 de oro por nivel')
})

test('skills: un guardado con rangos imposibles vuelve a cero gratis', (t) => {
  t.alike(skills.cleanSkills({ tech: 2, tough: 1 }, 5), {
    ...skills.emptySkills(),
    tech: 2,
    tough: 1
  })
  t.alike(skills.cleanSkills({ tech: 2 }, 4), skills.emptySkills(), 'rango 2 antes del nivel 5')
  t.alike(
    skills.cleanSkills({ tech: 1, bash: 1, wind: 1 }, 3),
    skills.emptySkills(),
    'mas que los puntos'
  )
  t.alike(skills.cleanSkills({ tech: 9.7, raro: 3 }, 30), { ...skills.emptySkills(), tech: 3 })
  t.alike(skills.cleanSkills(null, 10), skills.emptySkills())
})

test('L8: ninguna tecnica suma contra un rival con la vida llena', (t) => {
  for (const weapon of Object.keys(skills.FAMILY)) {
    for (let rank = 1; rank <= 3; rank++) {
      const full = skillBlow('tech', rank, { weapon, foeHp: 9, foeMaxHp: 9, dist: 10 })
      t.absent(full.ok, `${weapon} rango ${rank}: con la vida llena no`)
    }
  }
  const half = { weapon: 'warhammer', foeMaxHp: 20, dist: 1 }
  t.absent(skillBlow('tech', 1, { ...half, foeHp: 10 }).ok, 'Remate: justo la mitad no alcanza')
  const remate = skillBlow('tech', 2, { ...half, foeHp: 9 })
  t.ok(remate.ok, 'Remate: menos de la mitad')
  t.is(remate.bonus, 5)
  t.is(remate.cdMul, 1.25, 'ese golpe recarga x1,25')
  t.is(remate.wait, 4)
  const aimed = { weapon: 'longbow', foeHp: 10, foeMaxHp: 21 }
  t.absent(skillBlow('tech', 1, { ...aimed, dist: 3 }).ok, 'Tiro apuntado: a 3 no')
  t.is(skillBlow('tech', 3, { ...aimed, dist: 4 }).bonus, 4, 'a 4 si')
  t.is(skillBlow('tech', 1, { weapon: 'dagger', foeHp: 8, foeMaxHp: 9 }).bonus, 1, 'Doble corte')
  t.absent(skillBlow('tech', 1, { weapon: null, foeHp: 1, foeMaxHp: 9 }).ok, 'sin arma no hay')
  t.absent(skillBlow('tech', 0, { weapon: 'dagger', foeHp: 1, foeMaxHp: 9 }).ok, 'sin aprender')
  t.absent(skillBlow('bash', 1, { shield: false }).ok, 'el escudo pide escudo')
  t.is(skillBlow('bash', 3, { shield: true }).foeDelay, 15)
  t.is(skillBlow('bash', 1, { shield: true, boss: true }).reason, 'el Coloso no se aturde')
})

test('L8: la tecnica queda armada, sale con el proximo golpe y espera sus golpes', (t) => {
  const { world } = worldWith('skeleton', { level: 3, skills: { tech: 1 } })
  t.absent(world.useSkill('tech').ok, 'el esqueleto entero: no se puede')
  playTurn(world)
  const first = world.log.find((line) => line.type === 'hit' && line.by === 'hero')
  t.is(first.amount, 3, 'el primer golpe de la daga, sin tecnica')
  const armed = world.useSkill('tech')
  t.ok(armed.ok, armed.reason)
  t.is(world.log.at(-1).type, 'skill', 'el registro dice que quedo armada')
  t.is(world.skillBar()[0].state, 'armed')
  let hit = null
  for (let i = 0; i < 6 && !hit; i++) {
    playTurn(world)
    hit = world.log.find((line) => line.type === 'hit' && line.by === 'hero' && line.skill)
  }
  t.ok(hit, 'sale en un golpe del heroe')
  t.is(hit.amount, 4, 'doble corte rango 1: +1')
  t.is(hit.skill, 'tech')
  t.is(world.armed, null, 'y se gasta')
  t.is(world.skillWait.tech, 3, 'espera 3 golpes')
  const bar = world.skillBar()[0]
  t.is(bar.state, 'wait')
  t.is(bar.name, 'Corte', 'la daga hace doble corte')
  t.absent(world.useSkill('tech').ok, 'mientras espera, no')
})

test('L8: el golpe de escudo frena al rival y el aliento cura una vez', (t) => {
  const { world } = worldWith('skeleton', {
    level: 3,
    items: ['dagger', 'shield'],
    equipped: { left_hand: 'dagger', right_hand: 'shield' },
    skills: { bash: 1, wind: 1 }
  })
  t.ok(world.useSkill('bash').ok, 'el escudo no pide herida')
  let hit = null
  let foeCdBefore = 0
  for (let i = 0; i < 400 && !hit; i++) {
    foeCdBefore = world.foe.cooldownLeft
    world.step()
    hit = world.log.find((line) => line.type === 'hit' && line.by === 'hero' && line.skill)
  }
  t.ok(hit, 'sale con el golpe')
  t.is(hit.amount, 3, 'pega lo de siempre')
  t.ok(world.foe.cooldownLeft >= 9, 'el rival suma 9 ticks de recarga')
  t.ok(world.foe.cooldownLeft >= foeCdBefore - 1 + 9 - 0, 'encima de la que tenia')
  t.ok(hit.text.includes('frenas 9'))

  t.absent(world.useSkill('wind').ok, 'con la vida llena no cura')
  world.hero.hp = 5
  const potions = world.potions
  const wind = world.useSkill('wind')
  t.ok(wind.ok)
  t.is(wind.amount, 4, 'rango 1 cura 4')
  t.is(world.potions, potions, 'no gasta pocion')
  t.is(world.useSkill('wind').reason, 'ya usaste el segundo aliento en esta pelea')
  t.is(world.skillBar()[2].state, 'used')
  // La pagina lo cura como una pocion, marcado wind: ni "+pocion" ni la frase
  // del monstruo sobre las botellitas.
  const before = { logged: world.logged - 1, hp: 5, foeHp: 17, maxhp: 32, foeMaxhp: 17 }
  const after = { logged: world.logged, log: world.log.slice(-3) }
  t.alike(combate.loggedEvents(before, after), [{ who: 'potion', amount: 4, wind: true }])
})

test('L8: buen trago, piel dura y mano rapida', (t) => {
  const { player, world } = worldWith('skeleton', {
    level: 5,
    skills: { drink: 2, tough: 1, quick: 1 }
  })
  t.is(player.maxHp, 20 + 6 * 4 + 3, 'piel dura suma 3')
  t.is(world.hero.base.hp, player.maxHp, 'y la pelea la recibe')
  world.hero.hp = 1
  t.is(world.drink().amount, COMBAT_RULES.potionHeal + 4, 'la pocion cura 8 + 4')
  t.is(player.item('dagger').cooldown, Math.round(24 * 0.97), 'la daga recarga un 3% menos')
  t.is(world.held.left.cooldown, 23)
  t.is(player.item('shield'), items.shield, 'lo que no recarga queda igual')
  // El guion vuelve a pedir el arma en cada tick: la recibe con mano rapida.
  world.readIntent([{ cmd: 'equip', args: ['dagger'] }])
  t.is(world.wanted.left.cooldown, 23)
  const plain = new Player()
  t.is(plain.item('dagger'), items.dagger, 'sin habilidades es el mismo item de content.js')
  t.is(skills.quickPct({ quick: 3 }, 25), skills.QUICK_CAP, 'el tope total es 30')
})

test('save: version 7 trae habilidades, herreria y materiales', (t) => {
  t.ok(SAVE_VERSION >= 7)
  const v6 = {
    version: 6,
    gold: 50,
    xp: xpFor(3),
    hp: 30,
    potions: 1,
    items: ['dagger'],
    storage: [],
    equipped: { left_hand: 'dagger' },
    atlas: { waystones: ['runa-plaza'], fog: {} }
  }
  const up = migrate(v6)
  t.is(up.version, SAVE_VERSION)
  t.alike(up.skills, {})
  t.alike(up.forge, {})
  t.alike(up.mats, {})
  const player = Player.fromJSON(v6)
  t.is(player.skillPoints, 2, 'nivel 3: dos puntos libres')
  t.ok(player.learnSkill('tough').ok)
  const json = JSON.parse(JSON.stringify(player.toJSON()))
  t.is(json.version, SAVE_VERSION)
  t.is(json.skills.tough, 1)
  t.alike(json.mats, { bone: 0, iron: 0, steel: 0, rune: 0, shard: 0 })
  const back = Player.fromJSON(json)
  t.is(back.skills.tough, 1)
  t.is(back.maxHp, 20 + 12 + 3)
  t.is(back.skillPoints, 1)
  const greedy = Player.fromJSON({ ...json, skills: { tech: 3 } })
  t.alike(greedy.skills, skills.emptySkills(), 'rangos imposibles: a cero')
  const forged = Player.fromJSON({
    ...json,
    forge: { dagger: { plus: 9, temper: 'larga' }, sword: { plus: 1 }, x: 1 },
    mats: { bone: 140, iron: -3, rune: 2.6 }
  })
  t.alike(forged.toJSON().forge, { dagger: { plus: 5, temper: 'larga' } }, 'solo lo que se tiene')
  t.alike(forged.mats, { bone: 99, iron: 0, steel: 0, rune: 2, shard: 0 })
})

test('save: reasignar cuesta 10 por nivel y saca la vida de piel dura', (t) => {
  const player = new Player({ xp: xpFor(4), gold: 100, skills: { tough: 1, tech: 1 } })
  t.is(player.maxHp, 20 + 18 + 3)
  t.is(player.hp, player.maxHp)
  const res = player.respecSkills()
  t.ok(res.ok)
  t.is(res.cost, 40)
  t.is(player.gold, 60)
  t.alike(player.skills, skills.emptySkills())
  t.is(player.skillPoints, 3)
  t.is(player.hp, 38, 'la vida baja con la vida maxima')
  t.is(player.respecSkills().reason, 'no tenes puntos gastados')
  const poor = new Player({ xp: xpFor(4), gold: 5, skills: { tough: 1 } })
  t.is(poor.respecSkills().reason, 'te faltan 35 de oro')
})

test('juego: C abre las habilidades, Enter aprende y la pelea usa 1', (t) => {
  const saves = memorySaves()
  const game = new Runa({ presence: false, saves })
  game.update({ type: 'resize', width: 100, height: 30 })
  startGame(game)
  game.player.xp = xpFor(3)
  press(game, 'c')
  t.ok(game.skillsOpen)
  t.is(estado.overlayOf(game), 'skills', 'la pagina sabe que pantalla es')
  const screen = game.view()
  t.ok(screen.includes('HABILIDADES'))
  t.ok(screen.includes('puntos libres: 2'))
  t.ok(screen.includes('tecnica del arma: Corte'), 'la daga: doble corte')
  press(game, 'enter')
  t.is(game.player.skills.tech, 1)
  t.ok(game.log.includes('aprendiste tecnica del arma rango 1'))
  press(game, 'x')
  t.ok(game.log.includes('reasignar se hace con Sira en RUNA o con Theryn en NOX'))
  press(game, 'c')
  t.absent(game.skillsOpen, 'C la cierra')

  const world = fightWith('skeleton', game)
  press(game, 'c')
  t.absent(game.skillsOpen, 'en la pelea no se abre')
  const tick = world.tick
  press(game, COMBAT_KEYS.tech)
  t.is(world.tick, tick, 'con el esqueleto entero no pasa el turno')
  t.ok(game.log.includes('el rival tiene la vida llena'))
  press(game, 'f')
  t.ok(world.foe.hp < world.foe.base.hp)
  press(game, COMBAT_KEYS.tech)
  let hit = world.log.find((line) => line.type === 'hit' && line.by === 'hero' && line.skill)
  for (let i = 0; i < 6 && !hit && game.field && game.field.combat; i++) {
    press(game, 'f')
    hit = world.log.find((line) => line.type === 'hit' && line.by === 'hero' && line.skill)
  }
  t.ok(hit, 'la tecnica pega')
  t.is(hit.amount, items.dagger.atk + 1 + 1)
  if (game.field && game.field.combat) {
    const live = estado.live(game)
    t.is(live.skills.bar.length, 3, 'la pagina ve las tres activas')
    t.ok(game.view().includes('1 Corte'), 'la terminal muestra la linea de las activas')
  }

  game.field = null
  game.saveCurrent()
  const loaded = new Runa({ presence: false, saves })
  t.ok(loaded.loadSlot(1))
  t.is(loaded.player.skills.tech, 1, 'el rango vuelve al cargar')
  t.is(saves.records.get(1).player.version, SAVE_VERSION)
})

test('juego: Sira reasigna con dos X', (t) => {
  const game = new Runa({ presence: false })
  game.update({ type: 'resize', width: 100, height: 30 })
  startGame(game)
  game.player.xp = xpFor(3)
  game.player.gold = 100
  game.player.learnSkill('tough')
  const sira = game.walker.map.npcs.find((npc) => npc.id === 'sira')
  game.walker.placeAt('city', sira.x + 1, sira.y)
  press(game, 'c')
  t.ok(game.view().includes('x reasignar con Sira: 30 oro'))
  press(game, 'x')
  t.is(game.player.skills.tough, 1, 'la primera X avisa')
  press(game, 'x')
  t.is(game.player.skills.tough, 0, 'la segunda paga')
  t.is(game.player.gold, 70)
})

test('L8: contra el Coloso la tecnica suma antes de escalar y el escudo no frena', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  game.player.xp = xpFor(5)
  game.player.items.add('warhammer')
  game.player.items.add('shield')
  game.player.equip('warhammer')
  game.player.equip('shield')
  game.player.learnSkill('tech')
  game.player.learnSkill('bash')
  game.player.learnSkill('wind')
  game.field = new BossZone({ player: game.player })
  const boss = game.field.boss
  game.field.player.y = boss.y
  game.field.player.x = boss.x - 12
  press(game, COMBAT_KEYS.tech)
  t.ok(game.log.includes('el rival tiene la vida llena'), 'el Coloso entero: no')
  press(game, COMBAT_KEYS.bash)
  t.ok(game.log.includes('el Coloso no se aturde'))
  boss.hp = Math.floor(boss.maxhp / 2) - 1
  press(game, COMBAT_KEYS.tech)
  t.is(game.skillBar()[0].state, 'armed')
  const hp = boss.hp
  press(game, 'f')
  const raw = Math.round((1 + items.warhammer.atk + 3) * COMBAT_RULES.bossStrikeScale)
  t.is(hp - boss.hp, raw - WORLD_BOSS.stats.defense, 'remate rango 1: +3 antes de escalar')
  t.is(
    game.field.strikeCharge().max,
    gameTicks(Math.round(items.warhammer.cooldown * skills.TECHNIQUES.peso.cdMul)),
    'y ese golpe recarga mas'
  )
  t.is(game.skillBar()[0].state, 'wait')
  game.field.player.hp = 10
  press(game, COMBAT_KEYS.wind)
  t.is(game.player.hp, 14, 'el aliento cura 4')
  press(game, COMBAT_KEYS.wind)
  t.ok(game.log.includes('ya usaste el segundo aliento en esta vida'))
})

test('L8: apagado, las teclas no hacen nada y la pelea es la de siempre', (t) => {
  const saved = COMBAT_RULES.skills
  try {
    COMBAT_RULES.skills = false
    const { world } = worldWith('skeleton', { level: 3, skills: { tech: 1 } })
    playTurn(world)
    t.is(world.useSkill('tech').reason, 'las habilidades estan apagadas')
    t.ok(world.skillBar().every((skill) => skill.state === 'locked'))
  } finally {
    COMBAT_RULES.skills = saved
  }
})

test('render: la linea de las activas y la pantalla entran en la terminal minima', (t) => {
  const bar = [
    { id: 'tech', key: '1', name: 'Remate', state: 'ready', wait: 0 },
    { id: 'bash', key: '2', name: 'Escudo', state: 'wait', wait: 2 },
    { id: 'wind', key: '3', name: 'Aliento', state: 'used', wait: 0 }
  ]
  const { style } = require('bare-tui')
  const line = render.skillLine(bar, 60)
  t.is(style.width(line), 60)
  const plain = line.replace(/\x1b\[[0-9;]*m/g, '')
  t.ok(plain.startsWith('1 Remate listo  2 Escudo espera 2  3 Aliento usado'))
  const game = new Runa({ presence: false })
  game.update({ type: 'resize', width: 64, height: 16 })
  startGame(game)
  game.update({ type: 'resize', width: 64, height: 16 })
  press(game, 'c')
  const screen = game.view()
  t.is(screen.split('\n').length, 16, 'la pantalla mide 16 filas')
  t.ok(
    screen.split('\n').every((row) => style.width(row) <= 64),
    'y no pasa de 64 columnas'
  )
  t.ok(foes.slime.stats.hp === 9)
})
