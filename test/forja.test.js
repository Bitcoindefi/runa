const { test } = require('brittle')
const { Runa } = require('../lib/game.js')
const { World } = require('../lib/world.js')
const { MAPS } = require('../lib/map.js')
const { Player, SAVE_VERSION, migrate, xpToLeave, reward } = require('../lib/shop.js')
const { items, foes } = require('../lib/content.js')
const { normalizeDuelMessage, DUEL_TEMPERS } = require('../lib/net.js')
const forge = require('../lib/forge.js')
const skills = require('../lib/skills.js')
const estado = require('../scripts/tripo-estado.js')

// La herreria (lib/forge.js, docs/forja.md).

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

function rich(opts = {}) {
  return new Player({
    xp: xpFor(opts.level || 10),
    gold: opts.gold ?? 1000,
    items: opts.items || ['dagger', 'sword', 'leather'],
    equipped: opts.equipped || { left_hand: 'sword' },
    mats: opts.mats || { bone: 20, iron: 20, steel: 20, rune: 20, shard: 2 },
    skills: opts.skills
  })
}

// Al lado del herrero pedido, con la herreria abierta.
function atSmith(game, mapId, id) {
  const npc = MAPS[mapId].npcs.find((one) => one.id === id)
  game.walker.placeAt(mapId, npc.x + 1, npc.y)
  press(game, 'e')
  return npc
}

const WEAPONS = Object.values(items).filter((item) => item.kind === 'weapon')
const dps = (item) => (1 + item.atk) / item.cooldown

test('forja: la tabla de mejoras, los materiales y el golpe que nunca se alcanza', (t) => {
  t.is(forge.MAX_PLUS, 5)
  t.alike(
    forge.FORGE.map((step) => step.plus),
    [1, 2, 3, 4, 5]
  )
  t.alike(
    forge.FORGE.map((step) => step.tier),
    [3, 3, 3, 5, 5],
    'Sira llega a +3 y Theryn a +5'
  )
  for (const step of forge.FORGE) {
    for (const id of Object.keys(step.mats)) t.ok(forge.MATERIALS[id], `${id} existe`)
  }
  t.alike(forge.MATERIAL_IDS, ['bone', 'iron', 'steel', 'rune', 'shard'])
  t.is(forge.minFoeHp(), foes.slime.stats.hp)
  t.is(forge.maxHit(), foes.slime.stats.hp - 1, 'MAX_HIT: la vida mas chica menos uno')
  t.alike(DUEL_TEMPERS, forge.TEMPER_IDS, 'la red conoce los mismos temples')
  t.is(forge.forgeLabel('espada', { plus: 2, temper: 'rapida' }), 'espada +2 rapida')
  t.is(forge.forgeLabel('espada', null), 'espada')
})

test('forja: invariantes para cada arma, mejora, temple y mano rapida', (t) => {
  let checked = 0
  for (const base of WEAPONS) {
    for (const temper of [null, ...forge.TEMPER_IDS]) {
      const blocked = temper ? forge.temperBlock(base, temper) : ''
      for (let plus = 0; plus <= forge.MAX_PLUS; plus++) {
        for (const quick of [0, 3, 6, 9]) {
          const made = forge.forgedItem(base, { plus, temper }, quick)
          checked++
          // Nada cae de un golpe.
          if (1 + made.atk > forge.maxHit()) t.fail(`${base.id} pega ${1 + made.atk}`)
          const styled = forge.forgedItem(base, { plus: 0, temper }, 0)
          // La mejora y mano rapida no bajan la recarga mas de 30 %.
          const floor = Math.round((styled.cooldown * (100 - skills.QUICK_CAP)) / 100)
          if (made.cooldown < floor) {
            t.fail(`${base.id} +${plus} ${temper} recarga ${made.cooldown}`)
          }
          if (made.atk !== styled.atk) t.fail('la mejora no cambia el golpe')
        }
      }
      if (!temper || blocked) continue
      const styled = forge.forgedItem(base, { temper }, 0)
      if (temper === 'larga') {
        t.is(styled.reach, base.reach + (skills.FAMILY[base.id] === 'distancia' ? 2 : 1))
        t.is(styled.cooldown, Math.round(base.cooldown * 1.1), `${base.id} larga: recarga +10 %`)
      } else {
        const drift = Math.abs(dps(styled) - dps(base)) / dps(base)
        t.ok(drift < 0.02, `${base.id} ${temper}: dano por segundo igual (${drift.toFixed(3)})`)
      }
    }
  }
  t.ok(checked > 400)
  t.is(forge.temperBlock(items.warhammer, 'pesada'), 'ya es lo mas pesado que se puede forjar')
  t.is(forge.forgedItem(items.warhammer, { temper: 'pesada' }).temper, null, 'no se aplica')
  t.is(forge.temperBlock(items.leather, 'rapida'), 'solo las armas se templan')
  const top = forge.forgedItem(items.dagger, { plus: 5 }, 9)
  t.is(top.cooldown, Math.round(24 * 0.7), '+5 con mano rapida 3: tope de 30 %')
  t.is(forge.forgedItem(items.leather, { plus: 3 }).hpBonus, 6, 'la armadura da vida')
  t.is(forge.forgedItem(items.leather, { plus: 3 }).defense, items.leather.defense, 'no defensa')
})

test('forja: mejorar cobra, sube un + y pide nivel, oro, materiales y herrero', (t) => {
  const player = rich({ level: 2, gold: 100, mats: { bone: 4, iron: 1 } })
  const first = player.canUpgrade('sword', 3)
  t.ok(first.ok)
  t.alike(first.cost.mats, { bone: 3 })
  t.ok(player.upgradeItem('sword', 3).ok)
  t.alike(player.forge.sword, { plus: 1, temper: null })
  t.is(player.gold, 80)
  t.is(player.mats.bone, 1)
  t.is(player.canUpgrade('sword', 3).reason, 'falta nivel 3')
  player.xp = xpFor(3)
  t.is(player.canUpgrade('sword', 3).reason, 'te faltan 2 hueso')
  player.mats.bone = 9
  t.is(player.canUpgrade('sword', 3).reason, 'te faltan 1 hierro')
  player.mats.iron = 2
  player.gold = 10
  t.is(player.canUpgrade('sword', 3).reason, 'te faltan 30 de oro')
  t.is(player.gold, 10, 'una mejora que no se puede no cobra')
  t.is(player.canUpgrade('longbow', 3).reason, 'no tenes arco largo')
  t.is(player.canUpgrade('nada', 3).reason, 'no existe "nada"')

  const smith = rich()
  for (let i = 0; i < 3; i++) t.ok(smith.upgradeItem('sword', 3).ok)
  t.is(smith.canUpgrade('sword', 3).reason, 'eso se forja en NOX')
  t.ok(smith.upgradeItem('sword', 5).ok)
  t.ok(smith.upgradeItem('sword', 5).ok)
  t.is(smith.forge.sword.plus, 5)
  t.is(smith.canUpgrade('sword', 5).reason, 'espada ya esta a +5')
  t.is(smith.item('sword').cooldown, Math.round(36 * 0.75), '+5: 25 % menos de recarga')
  t.is(smith.item('sword').atk, items.sword.atk, 'y el mismo golpe')
  const spent = forge.spentOn(smith.forge.sword)
  t.is(spent.gold, 20 + 40 + 70 + 110 + 160)
  t.alike(spent.mats, { bone: 6, iron: 6, steel: 5, rune: 5, shard: 1 })
})

test('forja: templar cuesta, quitarlo es gratis y la armadura no se templa', (t) => {
  const player = rich({ gold: 40, mats: { iron: 3 } })
  t.alike(forge.TEMPER_COST, { gold: 30, mats: { iron: 2 } })
  t.is(player.canTemperItem('sword', null).reason, 'no tiene temple')
  t.ok(player.temperItem('sword', 'rapida').ok)
  t.is(player.gold, 10)
  t.is(player.mats.iron, 1)
  t.is(player.item('sword').atk, items.sword.atk - 1)
  t.is(player.canTemperItem('sword', 'rapida').reason, 'ya esta templada rapida')
  t.is(player.canTemperItem('sword', 'pesada').reason, 'te faltan 20 de oro')
  t.is(player.canTemperItem('leather', 'larga').reason, 'solo las armas se templan')
  const off = player.temperItem('sword', null)
  t.ok(off.ok)
  t.is(off.cost.gold, 0, 'volver a sin temple es gratis')
  t.is(player.forge.sword, undefined, 'sin nada forjado no queda entrada')
  t.is(player.item('sword'), items.sword, 'vuelve a ser el item de content.js')
})

test('forja: desguazar devuelve lo de la tienda y la mitad de los materiales', (t) => {
  const player = rich()
  player.upgradeItem('dagger', 3)
  player.upgradeItem('dagger', 3)
  player.temperItem('dagger', 'larga')
  const gold = player.gold
  const mats = { ...player.mats }
  const check = player.canSalvage('dagger')
  t.ok(check.ok)
  t.is(check.gold, Math.floor(15 * player.econ.sellRate), 'lo que paga la tienda')
  // +1 y +2: 6 hueso y 2 hierro; el temple 2 hierro. La mitad, para abajo.
  t.alike(check.mats, { bone: 3, iron: 2 })
  t.ok(player.salvageItem('dagger').ok)
  t.absent(player.hasItem('dagger'))
  t.is(player.forge.dagger, undefined, 'lo forjado se va con el item')
  t.is(player.gold, gold + check.gold)
  t.is(player.mats.bone, mats.bone + 3)
  t.is(player.mats.iron, mats.iron + 2)
  t.is(player.canSalvage('sword').reason, 'primero sacate espada')
  player.unequip('sword')
  t.is(player.canSalvage('sword').reason, 'es tu ultima arma')
  t.ok(player.canSalvage('leather').ok, 'la armadura si')
  const before = player.mats.bone
  t.is(forge.addMats(player.mats, { bone: 500 }).bone, forge.MATERIAL_CAP - before)
  t.is(player.mats.bone, forge.MATERIAL_CAP, 'tope de 99')
  player.items.add('sword')
  player.upgradeItem('sword', 3)
  player.sell('sword')
  t.is(player.forge.sword, undefined, 'vender tambien borra lo forjado')
})

test('forja: lo forjado llega a la pelea del campo, al duelo y a la vida maxima', (t) => {
  const player = rich({ items: ['sword', 'leather', 'dagger'], skills: { quick: 1 } })
  player.equip('leather')
  player.upgradeItem('sword', 5)
  player.upgradeItem('sword', 5)
  player.temperItem('sword', 'rapida')
  const hp = player.maxHp
  player.upgradeItem('leather', 5)
  t.is(player.maxHp, hp + forge.ARMOR_HP.chest, 'la armadura +1 suma vida maxima')
  const world = player.outfit(new World('skeleton'))
  const sword = forge.forgedItem(items.sword, { plus: 2, temper: 'rapida' }, 3)
  t.is(world.held.left.cooldown, sword.cooldown, 'la pelea recibe la recarga forjada')
  t.is(world.held.left.atk, items.sword.atk - 1)
  t.is(world.hero.base.hp, player.maxHp)
  world.readIntent([{ cmd: 'equip', args: ['sword'] }])
  t.is(world.wanted.left.cooldown, sword.cooldown, 'el guion tambien')
  player.unequip('leather')
  t.is(player.maxHp, hp, 'sacarse la armadura saca su vida')
  t.ok(player.hp <= player.maxHp)

  const game = new Runa({ presence: false })
  startGame(game)
  game.player = player
  player.equip('sword')
  const stats = game.duelStats()
  t.is(stats.atk, 1 + items.sword.atk - 1)
  t.alike(stats.forge, { sword: { plus: 2, temper: 'rapida' } })
  const message = normalizeDuelMessage({
    type: 'duel',
    kind: 'challenge',
    messageId: 'm1',
    from: 'a',
    fromName: 'Ada',
    to: 'b',
    duelId: 'd1',
    stats: {
      ...stats,
      forge: { ...stats.forge, plate: { plus: 3 }, dagger: { plus: 99, temper: 'mala' } }
    }
  })
  t.alike(message.stats.forge, { sword: { plus: 2, temper: 'rapida' } }, 'solo lo anunciado')
  t.is(message.stats.cooldown, stats.cooldown, 'los numeros ya traen lo forjado')
  const old = normalizeDuelMessage({ ...message, messageId: 'm2', stats: { atk: 3 } })
  t.absent(old.stats.forge, 'un par viejo no lo manda')
})

test('forja: los materiales caen de los monstruos, del campamento y del Coloso', (t) => {
  t.alike(reward('skeleton').mats, { bone: 1 })
  t.alike(reward('mosquito').mats, {})
  t.alike(reward('nada').mats, {})
  for (const foe of Object.values(foes)) {
    for (const id of Object.keys(foe.mats || {})) t.ok(forge.MATERIALS[id], `${foe.id}: ${id}`)
  }
  const player = new Player()
  const world = player.outfit(new World('skeleton_knight'))
  world.over = 'ganaste'
  const res = player.settle(world)
  t.alike(res.mats, { bone: 1, iron: 1 })
  t.is(player.mats.bone, 1)
  t.alike(forge.EVENT_MATS, { camp: { steel: 2 }, boss: { shard: 1 } })

  const game = new Runa({ presence: false })
  startGame(game)
  game.drain([{ type: 'boss-win', gold: 10, xp: 5, text: 'el Coloso cae' }])
  t.is(game.player.mats.shard, 1, 'el Coloso deja una esquirla')
  t.ok(game.log.includes('materiales: +1 esquirla de Coloso'))
})

test('save: la forja y los materiales van y vuelven; un guardado 5 llega vacio', (t) => {
  t.is(SAVE_VERSION, 7)
  const v5 = {
    version: 5,
    gold: 40,
    xp: xpFor(4),
    hp: 30,
    potions: 2,
    items: ['dagger', 'leather'],
    storage: [],
    equipped: { left_hand: 'dagger', chest: 'leather' },
    pvp: { wins: 1, losses: 0 }
  }
  const up = migrate(v5)
  t.is(up.version, 7)
  t.alike(up.forge, {})
  t.alike(up.mats, {})
  const player = Player.fromJSON(v5)
  t.alike(player.mats, { bone: 0, iron: 0, steel: 0, rune: 0, shard: 0 })
  t.alike(player.forge, {})
  player.gainMats({ bone: 7, iron: 3, rune: 1 })
  player.gold = 200
  t.ok(player.upgradeItem('dagger', 3).ok)
  t.ok(player.upgradeItem('leather', 3).ok)
  t.ok(player.temperItem('dagger', 'rapida').ok)
  const json = JSON.parse(JSON.stringify(player.toJSON()))
  t.alike(json.forge, {
    dagger: { plus: 1, temper: 'rapida' },
    leather: { plus: 1, temper: null }
  })
  t.alike(json.mats, { bone: 1, iron: 1, steel: 0, rune: 1, shard: 0 })
  const back = Player.fromJSON(json)
  t.alike(back.forge, json.forge)
  t.alike(back.mats, json.mats)
  t.is(back.maxHp, player.maxHp, 'la vida de la armadura forjada vuelve')
  t.is(back.item('dagger').cooldown, player.item('dagger').cooldown)
  const odd = Player.fromJSON({ ...json, forge: { leather: { temper: 'pesada', plus: 1 } } })
  t.alike(odd.forge, { leather: { plus: 1, temper: null } }, 'un temple de armadura se descarta')
})

test('juego: Sira abre la herreria, mejora, templa y desguaza con teclas', (t) => {
  const game = new Runa({ presence: false })
  game.update({ type: 'resize', width: 110, height: 34 })
  startGame(game)
  game.player.xp = xpFor(5)
  game.player.gold = 500
  game.player.gainMats({ bone: 9, iron: 9, steel: 9 })
  game.player.items.add('sword')
  game.player.equip('sword')
  atSmith(game, 'city', 'sira')
  t.ok(game.smithy, 'E al lado de Sira abre la herreria')
  t.is(game.smithy.tier, 3)
  t.is(estado.overlayOf(game), 'smithy', 'la pagina sabe que pantalla es')
  const screen = game.view()
  t.ok(screen.includes('HERRERIA DE SIRA'))
  t.ok(screen.includes('costo: 20 oro, 3 hueso (tenes 9)'))
  const live = estado.live(game)
  t.is(live.smithy.tab, 'mejorar')
  t.ok(live.smithy.ok)
  t.is(live.mats.bone, 9)

  // La daga va primero (la mochila en orden): Enter la mejora.
  press(game, 'enter')
  t.is(game.player.forge.dagger.plus, 1)
  t.ok(game.log.includes('forjado: daga +1 (-20 oro, -3 hueso)'))
  t.ok(game.view().includes('daga +1'))

  press(game, 'right')
  t.is(estado.live(game).smithy.tab, 'templar')
  press(game, 't')
  t.is(game.smithyTemper, 'pesada', 't cambia el temple propuesto')
  press(game, 'enter')
  t.is(game.player.forge.dagger.temper, 'pesada')
  t.is(game.player.item('dagger').atk, items.dagger.atk + 1)

  press(game, 'right')
  press(game, 'x')
  t.ok(game.player.hasItem('dagger'), 'la primera x avisa')
  t.ok(game.smithyConfirm)
  t.ok(estado.live(game).smithy.confirm)
  press(game, 'x')
  t.absent(game.player.hasItem('dagger'), 'la segunda desguaza')
  t.is(game.player.mats.bone, 9 - 3 + 1)
  press(game, 'escape')
  t.is(game.smithy, null, 'Esc la cierra')

  // Sira no llega a +4: Theryn en NOX si.
  game.player.forge.sword = { plus: 3, temper: null }
  game.player.gainMats({ rune: 5 })
  atSmith(game, 'city', 'sira')
  game.smithyCursor = 0
  press(game, 'enter')
  t.ok(game.log.includes('eso se forja en NOX'))
  t.is(game.player.forge.sword.plus, 3)
  press(game, 'escape')
  game.player.xp = xpFor(7)
  atSmith(game, 'nox', 'nox-smith')
  t.is(game.smithy.tier, 5)
  press(game, 'enter')
  t.is(game.player.forge.sword.plus, 4, 'Theryn llega a +4')
})

test('juego: la herreria no abre en el campo y el desafio muestra lo forjado', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  const sira = MAPS.city.npcs.find((one) => one.id === 'sira')
  t.ok(game.openSmithy(sira))
  game.closeSmithy()
  game.field = { mode: 'field' }
  t.absent(game.openSmithy(sira), 'en el campo no')
  game.field = null
  game.walker.placeAt('city', sira.x + 1, sira.y)
  const near = estado.nearOf(game)
  t.is(near.kind, 'smithy', 'la pagina pone Forja en el boton de usar')

  const sent = []
  game.presence = {
    id: 'b',
    sendDuel: (...args) => sent.push(args),
    peers: () => []
  }
  game.others = () => [{ id: 'a', name: 'Ada', x: game.walker.x, y: game.walker.y }]
  game.handleDuelMessage({
    kind: 'challenge',
    from: 'a',
    fromName: 'Ada',
    duelId: 'd1',
    stats: { items: ['sword'], forge: { sword: { plus: 3, temper: 'rapida' } } }
  })
  t.ok(game.log.includes('Ada llega al duelo con espada +3 rapida'))
  t.is(estado.inviteOf(game).gear, 'espada +3 rapida')
})
