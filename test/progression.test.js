const { test } = require('brittle')
const { World, TPS } = require('../lib/world.js')
const CONTENT = require('../lib/content.js')
const { Player, xpToLeave } = require('../lib/shop.js')
const { COMBAT_RULES, playTurn } = require('../lib/combat-rules.js')
const { Runa } = require('../lib/game.js')
const skills = require('../lib/skills.js')

// Las metas de la progresion con habilidades (L8, docs/habilidades.md): el
// mismo harness que test/balance.test.js (peleas de verdad de lib/world.js con
// la ficha puesta por Player.outfit y el turno hasta el golpe), con builds por
// nivel y un bot de politica fija: usa cada activa apenas esta lista, en el
// orden 1, 2, 3, y el aliento solo con menos del 40 % de vida. Sin pociones.
// test/balance.test.js no cambia: mide las armas solas.

const WEAPONS = Object.keys(skills.FAMILY)
const FOES = Object.keys(CONTENT.foes)
const BOSSES = new Set(['skeleton_king', 'barbarian_chief', 'skeleton_elite'])
const MIN_FOE_HP = Math.min(...FOES.map((id) => CONTENT.foes[id].stats.hp))
const MAX_HIT = MIN_FOE_HP - 1

// Las builds de cada nivel: el equipo y los rangos, gastando todos los puntos.
const BUILDS = {
  1: { equipped: { left_hand: 'dagger' }, skills: {} },
  3: { equipped: { left_hand: 'sword', chest: 'leather' }, skills: { tech: 1, tough: 1 } },
  5: { equipped: { left_hand: 'warhammer', chest: 'chainmail' }, skills: { tech: 2, tough: 2 } },
  8: {
    equipped: {
      left_hand: 'warhammer',
      right_hand: 'shield',
      chest: 'plate',
      head: 'iron_helmet'
    },
    skills: { tech: 2, bash: 2, tough: 2, quick: 1 }
  }
}

// Las zonas de cada nivel: lo que un heroe de ese nivel sale a pelear.
const ZONES = {
  1: ['mosquito', 'slime', 'skeleton', 'espectro', 'barbarian_raider'],
  3: ['slime', 'skeleton', 'barbarian_raider', 'barbarian_thrower', 'barbarian_chief'],
  5: ['skeleton_knight', 'skeleton_archer'],
  8: ['skeleton_elite', 'skeleton_king', 'barbarian_chief']
}

function xpFor(level) {
  let xp = 0
  for (let at = 1; at < level; at++) xp += xpToLeave(at)
  return xp
}

function sheet(level, build, potions = 0) {
  return new Player({
    xp: xpFor(level),
    potions,
    items: Object.values(build.equipped),
    equipped: build.equipped,
    skills: build.skills
  })
}

// Una pelea con el bot. actives false: ataca siempre (las pasivas siguen).
function fight(foe, level, build, opts = {}) {
  const rules = opts.rules || COMBAT_RULES
  const player = sheet(level, build, opts.potions || 0)
  const world = player.outfit(new World(foe, rules))
  world.foe.x = 1
  while (!world.over && world.tick < TPS * 120) {
    let action = 'attack'
    if (opts.actives !== false) {
      const state = Object.fromEntries(world.skillBar().map((skill) => [skill.id, skill.state]))
      if (state.tech === 'ready') action = 'tech'
      else if (state.bash === 'ready') action = 'bash'
      else if (state.wind === 'ready' && world.hero.hp < world.hero.base.hp * 0.4) action = 'wind'
    }
    if (action !== 'attack') world.useSkill(action)
    world.stance = action === 'wind' ? 'hold' : 'attack'
    playTurn(world, undefined, rules)
    world.stance = 'attack'
  }
  const hits = world.log.filter((line) => line.type === 'hit' && line.by === 'hero')
  return {
    won: world.over === 'ganaste',
    over: world.over,
    seconds: world.tick / TPS,
    tick: world.tick,
    hp: Math.max(0, Math.ceil(world.hero.hp)),
    maxhp: player.maxHp,
    hits: hits.length,
    biggest: Math.max(0, ...hits.map((line) => line.amount)),
    foeHp: Math.ceil(world.foe.hp)
  }
}

test('progresion: la tabla de las builds contra su zona', (t) => {
  for (const level of Object.keys(ZONES)) {
    const build = BUILDS[level]
    const line = ZONES[level].map((foe) => {
      const r = fight(foe, Number(level), build)
      return `${foe} ${r.won ? 'G' : 'p'} ${r.seconds.toFixed(1)}s ${r.hp}/${r.maxhp}`
    })
    t.comment(`nivel ${level} (${Object.values(build.equipped).join(', ')}): ${line.join(' | ')}`)
  }
  t.pass('tabla impresa')
})

test('progresion: nada cae de un golpe, con cualquier arma, rango y mano rapida', (t) => {
  const biggest = Math.max(...WEAPONS.map((id) => 1 + CONTENT.items[id].atk))
  t.is(MAX_HIT, 8, 'el golpe mas grande permitido sale del slime: 9 - 1')
  t.ok(biggest <= MAX_HIT, `el golpe base mas grande (${biggest}) no pasa de ${MAX_HIT}`)
  let fights = 0
  for (const weapon of WEAPONS) {
    for (let tech = 0; tech <= skills.MAX_RANK; tech++) {
      for (const quick of [0, skills.MAX_RANK]) {
        const build = {
          equipped: { left_hand: weapon },
          skills: { tech, quick }
        }
        for (const foe of FOES) {
          const r = fight(foe, 10, build)
          if (!r.won) continue
          fights++
          if (r.hits < 2) t.fail(`${foe} cae de un golpe: ${weapon}, tecnica ${tech}`)
        }
      }
    }
  }
  t.ok(fights > 300, `${fights} peleas ganadas en el nivel 10, todas de mas de un golpe`)
})

test('progresion: el ritmo de las peleas sigue siendo de segundos', (t) => {
  const won = []
  for (const level of Object.keys(ZONES)) {
    for (const foe of ZONES[level]) {
      const r = fight(foe, Number(level), BUILDS[level])
      const what = `nivel ${level} contra ${foe}: ${r.seconds.toFixed(1)} s`
      if (!r.won) continue
      won.push(r.seconds)
      const limit = BOSSES.has(foe) ? 30 : 12
      t.ok(r.seconds <= limit, `${what}, hasta ${limit} s`)
    }
  }
  won.sort((a, b) => a - b)
  const median = won[Math.floor(won.length / 2)]
  t.ok(median >= 2 && median <= 6, `la pelea ganada tipica dura ${median.toFixed(1)} s`)
})

test('progresion: las habilidades no regalan las peleas grandes', (t) => {
  const king = fight('skeleton_king', 5, BUILDS[5])
  t.absent(king.won, `nivel 5 sin pociones pierde contra el rey esqueleto (le deja ${king.foeHp})`)
  const elite = fight('skeleton_elite', 3, BUILDS[3])
  t.absent(elite.won, `nivel 3 pierde contra el esqueleto de elite (le deja ${elite.foeHp})`)
  // El nivel 8 con placas, yelmo y escudo (defensa 9) ya termina estas peleas
  // casi entero sin habilidades: es la armadura, no L8. Se imprime para el
  // balance de la herreria (docs/habilidades.md, abierto).
  for (const foe of ['skeleton_elite', 'skeleton_king']) {
    const withSkills = fight(foe, 8, BUILDS[8])
    const without = fight(foe, 8, { ...BUILDS[8], skills: {} }, { actives: false })
    t.comment(
      `nivel 8 contra ${foe}: termina con ${withSkills.hp}/${withSkills.maxhp} con habilidades y ${without.hp}/${without.maxhp} sin`
    )
    t.ok(withSkills.won && without.won, `${foe}: lo gana con y sin habilidades`)
  }
})

test('progresion: las activas acortan el nivel 8 con medida (75 % a 95 %)', (t) => {
  let withActives = 0
  let without = 0
  for (const foe of ZONES[8]) {
    const a = fight(foe, 8, BUILDS[8])
    const b = fight(foe, 8, BUILDS[8], { actives: false })
    t.ok(a.won && b.won, `${foe}: ganada con y sin activas`)
    withActives += a.seconds
    without += b.seconds
  }
  const share = withActives / without
  t.comment(
    `zona del nivel 8: ${withActives.toFixed(1)} s con activas, ${without.toFixed(1)} s sin`
  )
  t.ok(share >= 0.75 && share <= 0.95, `con activas dura el ${(share * 100).toFixed(0)} %`)
})

test('progresion: contra el Coloso ningun golpe pasa de 30', (t) => {
  for (const weapon of WEAPONS) {
    const tech = skills.TECHNIQUES[skills.FAMILY[weapon]]
    for (let rank = 0; rank <= skills.MAX_RANK; rank++) {
      const bonus = rank ? tech.bonus[rank - 1] : 0
      const raw = Math.round((1 + CONTENT.items[weapon].atk + bonus) * COMBAT_RULES.bossStrikeScale)
      t.ok(raw <= 30, `${weapon} con la tecnica en rango ${rank}: ${raw}`)
    }
  }
})

test('progresion: en el duelo (fase 1) las pasivas pesan pero no deciden solas', (t) => {
  const statsOf = (level, build) => {
    const game = new Runa({ presence: false })
    game.player = sheet(level, build)
    return game.duelStats()
  }
  // Tiempo hasta matar en ticks del reloj del juego: golpes por recarga.
  const ttk = (attacker, target) =>
    Math.ceil(target.maxHp / Math.max(1, attacker.atk - target.defense)) * attacker.cooldown
  const mirror = { equipped: { left_hand: 'sword', chest: 'chainmail' } }
  const passives = { ...mirror, skills: { tough: 2, quick: 2, drink: 2, tech: 1 } }
  const strong = statsOf(8, passives)
  const plain = statsOf(8, { ...mirror, skills: {} })
  t.ok(strong.maxHp > plain.maxHp, 'piel dura llega al duelo en la vida')
  t.ok(strong.cooldown < plain.cooldown, 'mano rapida llega al duelo en la recarga')
  t.ok(Number.isInteger(strong.cooldown) && Number.isInteger(strong.maxHp), 'todo entero')
  const fast = ttk(strong, plain)
  const slow = ttk(plain, strong)
  t.ok(fast < slow, `gana el de las pasivas (${fast} contra ${slow} ticks)`)
  const base = ttk(plain, plain)
  t.ok(fast >= base / 1.4, `pero mata a lo sumo 1,4 veces mas rapido (${fast} contra ${base})`)
  const low = statsOf(3, { ...mirror, skills: {} })
  const hits = Math.ceil(low.maxHp / Math.max(1, strong.atk - low.defense))
  t.ok(hits >= 3, `un nivel 8 con pasivas necesita ${hits} golpes contra un nivel 3`)
})

test('progresion: sin habilidades y con L8 apagada, la pelea es la de antes', (t) => {
  const off = { ...COMBAT_RULES, skills: false }
  let same = 0
  for (const level of [1, 3, 5]) {
    for (const foe of FOES) {
      for (const weapon of WEAPONS) {
        const build = { equipped: { left_hand: weapon }, skills: {} }
        const a = fight(foe, level, build)
        const b = fight(foe, level, build, { rules: off, actives: false })
        if (a.over !== b.over || a.tick !== b.tick || a.hp !== b.hp || a.foeHp !== b.foeHp) {
          t.fail(`${weapon} contra ${foe} en el nivel ${level}`)
        } else same++
      }
    }
  }
  t.is(same, 3 * FOES.length * WEAPONS.length, 'sin rangos, las activas no cambian nada')
})
