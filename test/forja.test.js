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
  let worst = 0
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
          // La mejora y mano rapida no bajan la recarga mas de 30 %, salvo el
          // tick que cede el tope para que el ultimo + pagado gane algo.
          const floor = Math.round((styled.cooldown * (100 - skills.QUICK_CAP)) / 100)
          if (made.cooldown < floor - 1) {
            t.fail(`${base.id} +${plus} ${temper} recarga ${made.cooldown}`)
          }
          if (made.atk !== styled.atk) t.fail('la mejora no cambia el golpe')
          // Cada + que se paga baja la recarga al menos un tick, tambien con
          // mano rapida contra el tope.
          if (plus > 0 && !blocked) {
            const before = forge.forgedItem(base, { plus: plus - 1, temper }, quick)
            if (made.cooldown >= before.cooldown) {
              t.fail(`${base.id} ${temper} +${plus - 1} -> +${plus} con mano ${quick} no gana nada`)
            }
          }
          // Rapida y pesada conservan el dano por segundo al mismo + y la
          // misma mano rapida, con menos de 5 % por los ticks enteros.
          if ((temper === 'rapida' || temper === 'pesada') && !blocked) {
            const plain = forge.forgedItem(base, { plus }, quick)
            const drift = Math.abs(dps(made) - dps(plain)) / dps(plain)
            worst = Math.max(worst, drift)
            if (drift >= 0.05) t.fail(`${base.id} ${temper} +${plus} mano ${quick}: ${drift}`)
          }
        }
      }
      if (!temper || blocked) continue
      const styled = forge.forgedItem(base, { temper }, 0)
      if (temper === 'larga') {
        t.is(styled.reach, base.reach + (skills.FAMILY[base.id] === 'distancia' ? 2 : 1))
        t.is(styled.cooldown, Math.round(base.cooldown * 1.1), `${base.id} larga: recarga +10 %`)
      }
    }
  }
  t.ok(checked > 400)
  t.ok(
    worst > 0 && worst < 0.05,
    `rapida y pesada: dano por segundo a menos de 5 % (${worst.toFixed(3)})`
  )
  t.is(forge.temperBlock(items.dagger, 'rapida'), 'ya es lo mas liviano que se puede forjar')
  t.is(forge.forgedItem(items.dagger, { plus: 3, temper: 'rapida' }).temper, null, 'la daga no')
  t.is(forge.temperBlock(items.crossbow, 'rapida'), '', 'la ballesta (golpe 4) si')
  const daggerCds = [0, 1, 2, 3, 4, 5].map(
    (plus) => forge.forgedItem(items.dagger, { plus }).cooldown
  )
  t.alike(daggerCds, [24, 23, 22, 20, 19, 18], 'la daga sin temple gana en cada +')
  t.is(forge.temperBlock(items.warhammer, 'pesada'), 'ya es lo mas pesado que se puede forjar')
  t.is(forge.forgedItem(items.warhammer, { temper: 'pesada' }).temper, null, 'no se aplica')
  t.is(forge.temperBlock(items.leather, 'rapida'), 'solo las armas se templan')
  // Con mano rapida 3 (9 %) el +4 ya llega a 29 %: el +5 tocaba el tope y no
  // ganaba nada. Ahora el tope cede un tick.
  const capped = [0, 1, 2, 3, 4, 5].map(
    (plus) => forge.forgedItem(items.dagger, { plus }, 9).cooldown
  )
  t.alike(capped, [22, 21, 19, 18, 17, 16], 'con mano rapida 3 cada + gana un tick')
  t.is(capped[4], Math.round(24 * 0.7), '+4 con mano rapida 3: ya en el tope de 30 %')
  t.is(forge.plusCooldown(24, 5, 9), 16, 'el +5 baja uno mas que el tope')
  t.is(forge.plusCooldown(24, 5, 0), 18, 'sin tope, el 5 % por + de siempre')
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
  // En el duelo rapida no cuenta: la mejora y mano rapida si.
  t.is(stats.atk, 1 + items.sword.atk)
  t.is(player.fairItem('sword').cooldown, forge.forgedItem(items.sword, { plus: 2 }, 3).cooldown)
  t.alike(stats.forge, { sword: { plus: 2, temper: null } }, 'se anuncia lo que vale')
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
      forge: {
        sword: { plus: 2, temper: 'rapida' },
        plate: { plus: 3 },
        dagger: { plus: 99, temper: 'mala' }
      }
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
  t.ok(SAVE_VERSION >= 7)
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
  t.is(up.version, SAVE_VERSION)
  t.alike(up.forge, {})
  t.alike(up.mats, {})
  const player = Player.fromJSON(v5)
  t.alike(player.mats, { bone: 0, iron: 0, steel: 0, rune: 0, shard: 0 })
  t.alike(player.forge, {})
  player.gainMats({ bone: 7, iron: 3, rune: 1 })
  player.gold = 200
  t.ok(player.upgradeItem('dagger', 3).ok)
  t.ok(player.upgradeItem('leather', 3).ok)
  t.ok(player.temperItem('dagger', 'larga').ok)
  const json = JSON.parse(JSON.stringify(player.toJSON()))
  t.alike(json.forge, {
    dagger: { plus: 1, temper: 'larga' },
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
  // La daga no se templa rapida: la pestana propone el primero permitido y t
  // no pasa por rapida.
  t.is(estado.live(game).smithy.temper, 'pesada', 'propone el primer temple permitido')
  press(game, 't')
  t.is(game.smithyTemper, 'larga', 't cambia el temple propuesto')
  // Sin temple ya esta: la vuelta salta tambien el que tiene.
  press(game, 't')
  t.is(game.smithyTemper, 'pesada', 'y vuelve sin pasar por rapida')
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

test('juego: Enter en Templar sin t hace el temple que muestra la pestana', (t) => {
  const game = new Runa({ presence: false })
  game.update({ type: 'resize', width: 110, height: 34 })
  startGame(game)
  game.player.xp = xpFor(5)
  game.player.gold = 500
  game.player.gainMats({ bone: 9, iron: 9, steel: 9 })
  game.player.items.add('sword')
  atSmith(game, 'city', 'sira')
  press(game, 'right')
  t.is(estado.live(game).smithy.tab, 'templar')

  // La daga va primero: la pestana propone pesada (rapida no se puede).
  const dagger = estado.live(game).smithy.temper
  t.is(dagger, 'pesada')
  press(game, 'enter')
  t.is(game.player.forge.dagger.temper, dagger, 'Enter sin t hace el temple propuesto')

  // La espada ya rapida: la pestana propone otro y Enter hace ese.
  game.player.forge.sword = { plus: 0, temper: 'rapida' }
  press(game, 'down')
  t.is(game.smithyPick().item.id, 'sword')
  const sword = estado.live(game).smithy.temper
  t.ok(sword && sword !== 'rapida', 'propone uno distinto del que tiene')
  const gold = game.player.gold
  press(game, 'enter')
  t.is(game.player.forge.sword.temper, sword)
  t.ok(game.player.gold < gold, 'y lo cobra')
})

test('forja: el inventario muestra el ataque del campo, con pesada', (t) => {
  const game = new Runa({ presence: false })
  game.update({ type: 'resize', width: 110, height: 34 })
  startGame(game)
  game.player = rich()
  game.player.temperItem('sword', 'pesada')
  const field = game.duelStats(undefined, { field: true })
  t.is(field.atk, 1 + game.player.item('sword').atk, 'los numeros del campo')
  t.ok(field.atk > game.duelStats().atk, 'el duelo no cuenta pesada')
  game.inventoryOpen = true
  t.ok(game.view().includes(`ATAQUE ${field.atk}`), 'la pantalla dice lo del campo')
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

// Las pruebas de la segunda revision: cada una ataja un hallazgo.

// El golpe de un bloque de stats del duelo contra una defensa, con el
// DuelCombat de verdad: max(1, atk - defensa).
function duelHit(stats, defense) {
  const { Duel, DuelCombat } = require('../lib/duel.js')
  const session = new Duel({ arena: MAPS.coliseum, self: 'ana', rival: 'beto' })
  session.begin({ mapId: 'city', x: 10, y: 10 })
  const fight = new DuelCombat({
    session,
    selfStats: stats,
    rivalStats: { hp: 999, maxHp: 999, atk: 1, defense, reach: 1, cooldown: 30 }
  })
  const me = fight.fighter('ana')
  const rival = fight.opponent('ana')
  me.x = rival.x - 1
  me.y = rival.y
  return fight.strike(me).damage
}

test('forja: en el duelo y contra el Coloso rapida y pesada no cambian la fuerza', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  let checked = 0
  for (const base of WEAPONS) {
    for (const plus of [0, 3, 5]) {
      const plain = rich({ items: [base.id], equipped: { left_hand: base.id } })
      plain.forge[base.id] = { plus, temper: null }
      game.player = plain
      const flat = game.duelStats()
      for (const temper of ['rapida', 'pesada']) {
        if (forge.temperBlock(base, temper)) continue
        const styled = rich({ items: [base.id], equipped: { left_hand: base.id } })
        styled.forge[base.id] = { plus, temper }
        game.player = styled
        const stats = game.duelStats()
        t.is(stats.atk, flat.atk, `${base.id} +${plus} ${temper}: el mismo golpe`)
        t.is(stats.cooldown, flat.cooldown, `${base.id} +${plus} ${temper}: la misma recarga`)
        // Contra placas, casco y escudo (defensa 9) el dano por segundo es el
        // mismo: antes la daga rapida ganaba 50 % y la espada pesada 67 %.
        for (let defense = 0; defense <= 9; defense++) {
          checked++
          const mine = duelHit(stats, defense) / stats.cooldown
          const theirs = duelHit(flat, defense) / flat.cooldown
          if (mine !== theirs) t.fail(`${base.id} ${temper} contra defensa ${defense}`)
        }
      }
    }
  }
  t.ok(checked > 200, `${checked} golpes de duelo`)

  // El Coloso: el golpe escalado del arma pesada no gana nada.
  const blows = {}
  for (const temper of [null, 'pesada', 'rapida', 'larga']) {
    const player = rich({ items: ['sword'], equipped: { left_hand: 'sword' } })
    player.forge.sword = { plus: 2, temper }
    game.player = player
    let attack = null
    game.field = {
      mode: 'boss',
      combat: null,
      boss: { hp: 100, maxhp: 100, defeated: false, distanceToBody: () => 1 },
      attackBoss: (one) => {
        attack = one
        return []
      },
      snapshot: () => ({ news: [] })
    }
    t.ok(game.attackWorldBoss())
    blows[temper || 'sin'] = attack
  }
  game.field = null
  t.alike(blows.pesada, blows.sin, 'pesada contra el Coloso: el mismo golpe y la misma recarga')
  t.alike(blows.rapida, blows.sin, 'rapida tambien')
  t.ok(blows.larga.cooldown > blows.sin.cooldown, 'larga si cuenta: mas recarga')
  t.ok(blows.larga.reach > blows.sin.reach, 'y mas alcance')
  t.is(forge.fairEntry({ plus: 4, temper: 'pesada' }).temper, null)
  t.is(forge.fairEntry({ plus: 4, temper: 'larga' }).temper, 'larga')
})

// La espada pesada con doble corte pega 9 y el arco largo con tiro apuntado
// 10, la vida del slime o mas: la tecnica no sale contra la vida llena, asi que
// el primer golpe nunca la lleva y nunca mata.
test('forja: con la tecnica arriba ningun golpe mata de una a un monstruo con vida llena', (t) => {
  let checked = 0
  let teched = 0
  for (const base of WEAPONS) {
    for (const temper of [null, ...forge.TEMPER_IDS]) {
      if (temper && forge.temperBlock(base, temper)) continue
      const tech = skills.TECHNIQUES[skills.FAMILY[base.id]]
      for (let rank = 0; rank <= 3; rank++) {
        const player = rich({
          items: [base.id],
          equipped: { left_hand: base.id },
          skills: rank ? { tech: rank } : undefined
        })
        if (temper) player.forge[base.id] = { plus: 0, temper }
        const world = player.outfit(new World('slime'))
        world.readIntent([{ cmd: 'equip', args: [base.id] }])
        // Al alcance del arma y, para tiro apuntado, a 4 o mas.
        const reach = world.hero.derive(Object.values(world.held)).reach
        world.foe.x = world.hero.x + Math.max(1, Math.min(reach, Math.max(4, tech.minDist)))
        // Armada a la fuerza: el boton ni siquiera deja armarla con la vida
        // llena, y aun asi el golpe no la lleva.
        if (rank) world.armed = { id: 'tech', rank }
        world.step()
        const hits = () => world.log.filter((one) => one.by === 'hero' && one.type === 'hit')
        const [first] = hits()
        if (!first) t.fail(`${base.id} ${temper}: no llego a pegar`)
        if (!first) continue
        checked++
        if (first.skill) t.fail(`${base.id} ${temper} rango ${rank}: la tecnica con vida llena`)
        if (world.foe.hp <= 0) t.fail(`${base.id} ${temper} rango ${rank} mata al slime de una`)
        if (first.amount > forge.maxHit()) t.fail(`${base.id} ${temper}: ${first.amount}`)
        // El segundo golpe si la lleva: la regla existe, solo que no abre.
        for (let i = 0; i < 400 && hits().length < 2 && !world.over; i++) {
          world.foe.x = world.hero.x + Math.max(1, Math.min(reach, Math.max(4, tech.minDist)))
          world.step()
        }
        if (rank && hits()[1] && hits()[1].skill) teched++
      }
    }
  }
  t.ok(checked > 60, `${checked} primeros golpes`)
  t.ok(teched > 15, `${teched} segundos golpes con la tecnica`)
})

test('juego: la herreria no abre con un desafio pendiente y uno que llega se rechaza', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  const sira = MAPS.city.npcs.find((one) => one.id === 'sira')
  const sent = []
  game.presence = { id: 'b', sendDuel: (...args) => sent.push(args), peers: () => [] }
  game.duelInvite = { direction: 'out', duelId: 'd0', peerId: 'b', name: 'Beto', mine: {} }
  game.walker.placeAt('city', sira.x + 1, sira.y)
  press(game, 'e')
  t.is(game.smithy, null, 'E al lado de Sira no la abre con el desafio en pie')
  t.absent(game.openSmithy(sira))
  press(game, 'n')
  t.is(game.duelInvite, null, 'N cancela el desafio')
  t.is(sent.shift()[2].reason, 'cancelado')
  press(game, 'e')
  t.ok(game.smithy, 'sin desafio abre')

  game.others = () => [{ id: 'a', name: 'Ada', x: game.walker.x, y: game.walker.y }]
  game.handleDuelMessage({ kind: 'challenge', from: 'a', fromName: 'Ada', duelId: 'd1', stats: {} })
  t.is(game.duelInvite, null, 'con la herreria abierta no queda cartel')
  t.is(sent.length, 1)
  t.is(sent[0][0], 'decline')
  t.is(sent[0][2].reason, 'ocupado')
  t.ok(game.smithy, 'la herreria sigue abierta')
})

test('save: un item forjado en el deposito va y vuelve', (t) => {
  const player = rich()
  t.ok(player.upgradeItem('dagger', 3).ok)
  player.items.delete('dagger')
  player.storage.add('dagger')
  const back = Player.fromJSON(JSON.parse(JSON.stringify(player.toJSON())))
  t.ok(back.storage.has('dagger'))
  t.absent(back.items.has('dagger'))
  t.alike(back.forge.dagger, { plus: 1, temper: null }, 'lo forjado del deposito no se pierde')
})

test('herreria: en ingles no queda castellano y en un telefono entra todo', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  game.player.xp = xpFor(5)
  game.player.gold = 500
  game.player.items.add('sword')
  game.player.equip('sword')
  game.player.forge.sword = { plus: 2, temper: null }
  atSmith(game, 'city', 'sira')
  const strip = (text) => text.replace(/\x1b\[[0-9;]*m/g, '') // eslint-disable-line no-control-regex
  const spanish = ['tenes', 'golpe', 'cada', 'desguazar', 'mejorar', 'costo', 'hierro', 'acero']
  for (const width of [110, 64]) {
    game.update({ type: 'resize', width, height: 34 })
    for (let tab = 0; tab < 3; tab++) {
      game.smithyTab = tab
      game.smithyCursor = 1
      game.language = 'en'
      const plain = strip(game.view()).toLowerCase()
      game.language = 'es'
      for (const word of spanish) {
        if (new RegExp(`\\b${word}\\b`).test(plain)) t.fail(`${width} pestana ${tab}: "${word}"`)
      }
    }
  }
  // A 64 columnas (un telefono) la ficha se va y lo largo se parte.
  game.smithyTab = 0
  game.smithyCursor = 1
  const narrow = strip(game.view())
  const flat = narrow.replace(/[\s|]+/g, ' ')
  t.ok(narrow.includes('esquirla'), 'los cinco materiales se ven')
  t.ok(flat.includes('2 acero barbaro'), 'el costo del +3 se ve entero, con el acero')
  for (const line of narrow.split('\n')) {
    if (line.length > 64) t.fail(`linea de ${line.length}: ${line}`)
  }
  const foot = (view) => view.trimEnd().split('\n').pop()
  t.ok(foot(narrow).trimEnd().endsWith('enter mejorar | esc salir'), 'el pie corto entra entero')
  game.smithyTab = 1
  const tempering = strip(game.view())
  const temper = tempering.replace(/[\s|]+/g, ' ')
  t.ok(/< (rapida|pesada|larga) >/.test(temper), 'el temple propuesto se ve entero')
  t.ok(foot(tempering).trimEnd().endsWith('t temple | enter templar'))
})

test('herreria: el pie entra entero en cualquier ancho, en los dos idiomas', (t) => {
  const game = new Runa({ presence: false })
  startGame(game)
  game.player.items.add('sword')
  atSmith(game, 'city', 'sira')
  // El pie mas largo: con el autoguardado apagado por otra pestana.
  game.activeSlot = 1
  const strip = (text) => text.replace(/\x1b\[[0-9;]*m/g, '') // eslint-disable-line no-control-regex
  const foot = (view) => strip(view).trimEnd().split('\n').pop().trimEnd()
  const ends = {
    es: ['esc salir', 'enter templar'],
    en: ['esc back', 'enter temper']
  }
  let checked = 0
  for (const locked of [false, true]) {
    game.saveLocked = locked
    // 64 es el minimo del juego (render.MIN_WIDTH) y de la pagina (fitTerm).
    for (let width = 64; width <= 150; width++) {
      game.update({ type: 'resize', width, height: 30 })
      for (let tab = 0; tab < 3; tab++) {
        game.smithyTab = tab
        for (const lang of ['es', 'en']) {
          game.language = lang
          const line = foot(game.view())
          checked++
          if (line.length > width) t.fail(`${lang} ${width} pestana ${tab}: ${line.length}`)
          if (!ends[lang].some((end) => line.endsWith(end))) {
            t.fail(`${lang} ${width} pestana ${tab} recortado: ${line}`)
          }
        }
      }
    }
  }
  game.language = 'es'
  t.is(checked, 2 * 87 * 3 * 2)
  // Entre 90 y 95 columnas el pie largo antes se recortaba: ahora entra el que
  // entra entero, y con lugar vuelve el autoguardado.
  game.saveLocked = false
  game.smithyTab = 0
  for (const width of [90, 92, 95]) {
    game.update({ type: 'resize', width, height: 30 })
    const line = foot(game.view())
    t.ok(line.endsWith('c habilidades | esc salir'), `${width}: el pie largo entero`)
  }
  game.update({ type: 'resize', width: 120, height: 30 })
  t.ok(foot(game.view()).includes('autoguardado R1'), 'con lugar, el autoguardado')
})

test('herreria: los botones del telefono salen de smithyButtons', (t) => {
  const upgrade = estado.smithyButtons({ tab: 'mejorar', ok: true, weapon: true })
  t.alike(upgrade.enter, {
    icon: 'hammer',
    label: ['Upgrade', 'Mejorar'],
    hot: true,
    dim: false,
    tone: ''
  })
  t.is(upgrade.t, null, 'T solo en templar')
  const temper = estado.smithyButtons({ tab: 'templar', ok: false, weapon: true })
  t.ok(temper.enter.dim, 'apagado si no se puede')
  t.alike(temper.t, { icon: 'rune', label: ['Other', 'Otro temple'] })
  t.is(estado.smithyButtons({ tab: 'templar', ok: true, weapon: false }).t, null, 'sin arma no')
  const scrap = estado.smithyButtons({ tab: 'desguazar', ok: true, confirm: true })
  t.alike(scrap.enter.label, ['Confirm', 'Confirmar'])
  t.is(scrap.enter.tone, 'stop')
  t.is(estado.smithyButtons(null), null)

  const game = new Runa({ presence: false })
  startGame(game)
  atSmith(game, 'city', 'sira')
  const live = estado.live(game)
  t.alike(live.smithy.buttons, estado.smithyButtons(live.smithy), 'live() los trae')
})
