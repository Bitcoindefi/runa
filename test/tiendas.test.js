const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const { Runa } = require('../lib/game.js')
const { MAPS } = require('../lib/map.js')
const { Player, shops, browse, ECONOMY } = require('../lib/shop.js')
const { items } = require('../lib/content.js')
const datos = require('../scripts/tripo-tiendas.mjs')

// Las tiendas del pueblo: vender con V en la terminal y en la tienda 3D de la
// pagina (scripts/tripo-tiendas.js), que lee Runa.shopModel() y decide como
// mostrarlo con scripts/tripo-tiendas.mjs.

function press(game, name) {
  return game.onKey({ type: 'key', is: (...keys) => keys.includes(name) })
}

function shopGame(shopId, gold = 500) {
  const game = new Runa({ presence: false })
  game.title = false
  game.width = 100
  game.height = 30
  game.player.gold = gold
  game.shop = shopId
  game.cursor = 0
  return game
}

const last = (game) => String(game.log[game.log.length - 1] || '')

test('tiendas: canSell only asks, and sell pays half the price like before', (t) => {
  const player = new Player({ gold: 0, items: ['sword'], equipped: { left_hand: 'sword' } })
  const ask = player.canSell('sword', 'weapons')
  t.ok(ask.ok)
  t.is(ask.paid, Math.floor(25 * ECONOMY.sellRate), 'half of the sword price')
  t.is(player.gold, 0, 'asking changes nothing')
  t.ok(player.owns('sword'))

  t.absent(player.canSell('sword', 'armor').ok, 'the armor shop does not buy swords')
  t.is(player.canSell('spear', 'weapons').reason, 'no tenes lanza de guerra')
  player.potions = 0
  t.is(player.canSell('potion', 'potions').reason, 'no tenes pociones')

  const sold = player.sell('sword', 'weapons')
  t.ok(sold.ok)
  t.is(sold.paid, 12)
  t.is(player.gold, 12)
  t.absent(player.owns('sword'))
  t.is(player.equipped.left_hand, null, 'selling what you wear takes it off')
})

test('tiendas: every shop price stays as it was', (t) => {
  t.alike(
    shops.weapons.sells.map((entry) => [entry.id, entry.price, entry.minLevel || 0]),
    [
      ['dagger', 15, 0],
      ['sword', 25, 0],
      ['spear', 45, 2],
      ['crossbow', 60, 2],
      ['warhammer', 85, 4],
      ['longbow', 100, 5]
    ]
  )
  t.alike(
    shops.armor.sells.map((entry) => [entry.id, entry.price, entry.minLevel || 0]),
    [
      ['leather', 15, 0],
      ['leather_cap', 20, 0],
      ['shield', 30, 0],
      ['boots', 45, 2],
      ['chainmail', 65, 3],
      ['iron_helmet', 75, 3],
      ['plate', 110, 5]
    ]
  )
  t.alike(shops.potions.sells, [{ id: 'potion', price: 10 }])
  t.is(ECONOMY.sellRate, 0.5)
})

test('tiendas: browse tells each row its slot, kind and what selling it pays', (t) => {
  const player = new Player({ gold: 100, items: ['dagger'], equipped: { left_hand: 'dagger' } })
  const cat = browse('weapons', player)
  t.is(cat.keeper, 'el herrero')
  const dagger = cat.lines.find((line) => line.id === 'dagger')
  t.is(dagger.slot, 'left_hand')
  t.is(dagger.kind, 'weapon')
  t.alike(dagger.sell, { ok: true, paid: 7, reason: '' })
  const sword = cat.lines.find((line) => line.id === 'sword')
  t.absent(sword.sell.ok, 'you cannot sell what you do not have')
  const potion = browse('potions', player).lines[0]
  t.is(potion.kind, 'consumable')
})

test('tiendas: V sells the chosen item in the terminal shop', (t) => {
  const game = shopGame('weapons', 0)
  game.player.items.add('sword')
  game.player.equip('sword')
  game.cursor = 1
  press(game, 'v')
  t.is(game.player.gold, 12)
  t.absent(game.player.owns('sword'))
  t.is(last(game), 'vendiste espada por 12 de oro')
  press(game, 'v')
  t.is(game.player.gold, 12, 'nothing left to sell')
  t.is(last(game), 'no tenes espada')
})

test('tiendas: potions are bought and sold one at a time', (t) => {
  const game = shopGame('potions', 30)
  const start = game.player.potions
  press(game, 'enter')
  t.is(game.player.potions, start + 1)
  t.is(game.player.gold, 20)
  t.is(last(game), 'compraste pocion', 'a potion is not equipped')
  press(game, 'v')
  t.is(game.player.potions, start)
  t.is(game.player.gold, 25)
})

test('tiendas: a forged item asks for a second V before it is sold', (t) => {
  const game = shopGame('weapons', 0)
  game.player.items.add('sword')
  game.player.forge.sword = { plus: 2, temper: null }
  game.cursor = 1
  press(game, 'v')
  t.ok(game.player.owns('sword'), 'the first V only warns')
  t.ok(last(game).startsWith('v otra vez para vender espada +2'))
  t.is(game.shopModel().confirm, 'sword')
  press(game, 'down')
  t.is(game.shopModel().confirm, null, 'moving the cursor forgets the warning')
  press(game, 'up')
  press(game, 'v')
  t.ok(game.player.owns('sword'))
  press(game, 'v')
  t.absent(game.player.owns('sword'))
  t.is(game.player.gold, 12, 'the shop pays the base price')
  t.absent(game.player.forge.sword, 'the forging goes with it')
})

test('tiendas: left and right walk the row like up and down, and E leaves', (t) => {
  const game = shopGame('armor')
  press(game, 'right')
  press(game, 'right')
  t.is(game.cursor, 2)
  press(game, 'left')
  t.is(game.cursor, 1)
  for (let i = 0; i < 20; i++) press(game, 'd')
  t.is(game.cursor, shops.armor.sells.length - 1, 'the cursor stops at the end')
  press(game, 'e')
  t.is(game.shop, null)
  t.is(game.shopModel(), null)
})

test('tiendas: shopModel describes the open shop like the terminal draws it', (t) => {
  const game = shopGame('armor', 40)
  game.player.items.add('leather')
  game.player.equip('leather')
  game.cursor = 99
  const model = game.shopModel()
  t.is(model.id, 'armor')
  t.is(model.name, 'armeria')
  t.is(model.gold, 40)
  t.is(model.cursor, shops.armor.sells.length - 1, 'the cursor is clamped')
  t.is(model.pick.id, 'plate')
  t.is(model.worn.chest.id, 'leather')
  t.is(model.worn.chest.label, 'cuero liviano')
  t.is(model.lines.length, shops.armor.sells.length)
  t.is(model.potionCap, ECONOMY.potionCap)

  // En NOX la tienda se llama como su edificio.
  const nox = shopGame('weapons')
  nox.walker.placeAt('nox', 42, 178)
  t.is(nox.shopModel().mapId, 'nox')
  t.ok(nox.shopModel().name.length > 0)
})

test('tiendas: walking into the weapon shop door or talking to Brom opens the same shop', (t) => {
  const game = new Runa({ presence: false })
  game.title = false
  const brom = MAPS.city.npcs.find((npc) => npc.id === 'brom')
  game.walker.placeAt('city', brom.x + 1, brom.y)
  press(game, 'e')
  t.is(game.shop, 'weapons')
  t.is(game.shopModel().id, 'weapons')
  press(game, 'escape')
  t.is(game.shop, null)
  t.is(game.walker.mapId, 'city', 'leaving the shop leaves you in town')
  t.is(game.walker.x, brom.x + 1, 'right where you were')
})

test('tiendas datos: each kind of good has its own display', (t) => {
  t.is(datos.mountOf({ kind: 'weapon' }), 'rack')
  t.is(datos.mountOf({ kind: 'shield' }), 'wall')
  t.is(datos.mountOf({ kind: 'armor' }), 'stand')
  t.is(datos.mountOf({ kind: 'helmet' }), 'head')
  t.is(datos.mountOf({ kind: 'boots' }), 'floor')
  t.is(datos.mountOf({ kind: 'consumable' }), 'shelf')
  t.is(datos.mountOf({ slot: 'chest' }), 'stand', 'the slot is enough')
  t.is(datos.mountOf(null), 'shelf')
})

test('tiendas datos: the goods go left to right on the back wall, in game order', (t) => {
  for (const id of Object.keys(shops)) {
    const lines = browse(id).lines
    const spots = datos.layoutGoods(lines)
    t.is(spots.length, lines.length, id)
    t.alike(
      spots.map((spot) => spot.id),
      lines.map((line) => line.id)
    )
    for (let i = 0; i < spots.length; i++) {
      const spot = spots[i]
      t.ok(spot.x >= datos.ROOM.goods.from - 1e-9 && spot.x <= datos.ROOM.goods.to + 1e-9, id)
      t.ok(spot.z > datos.ROOM.back && spot.z < datos.ROOM.back + 1, 'against the back wall')
      if (i) t.ok(spot.x > spots[i - 1].x, 'in order')
    }
  }
  t.alike(datos.layoutGoods([]), [])
  const one = datos.layoutGoods([{ id: 'potion', kind: 'consumable' }])[0]
  t.ok(
    Math.abs(one.x - (datos.ROOM.goods.from + datos.ROOM.goods.to) / 2) < 1e-6,
    'a single good is centered'
  )
  // El pedestal no queda delante de la pared: no tapa lo exhibido.
  t.ok(datos.ROOM.pedestal.z > datos.ROOM.back + 3)
})

test('tiendas datos: stats compare with what is worn in that slot', (t) => {
  const rows = datos.statRows(items.warhammer, items.sword)
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]))
  t.is(byId.atk.now, 4)
  t.is(byId.atk.then, 7)
  t.is(byId.atk.better, true)
  t.is(byId.cooldown.better, false, 'a slower weapon is worse there')
  t.is(byId.cooldown.then, 54 / 30)
  t.is(byId.reach.better, null, 'same reach')
  t.is(byId.speed.better, false)
  t.absent(byId.defense, 'numbers that are zero on both are left out')

  const bare = datos.statRows(items.shield, null)
  t.alike(
    bare.map((row) => row.id),
    ['defense', 'speed']
  )
  t.is(bare[0].better, true)
  t.alike(datos.statRows(null, items.sword), [])
  t.is(datos.statText(2, 'atk'), '+2')
  t.is(datos.statText(54 / 30, 'cooldown'), '1.8 s')
  t.is(datos.statText(-0.08, 'speed'), '-0.08')
  t.is(datos.statText(18, 'reach'), '18')
})

test('tiendas datos: the buttons follow what the game allows', (t) => {
  const game = shopGame('weapons', 20)
  game.player.items.clear()
  game.player.equipped.left_hand = null
  game.cursor = 1
  const ids = (model) => datos.actionsOf(model).map((a) => a.id + (a.ok ? '' : '!'))
  t.alike(ids(game.shopModel()), ['buy!', 'talk', 'leave'], 'a sword costs 25 and there are 20')
  t.is(datos.actionsOf(game.shopModel())[0].reason, 'te faltan 5 de oro')
  game.player.gold = 30
  t.alike(ids(game.shopModel()), ['buy', 'talk', 'leave'])
  press(game, 'enter')
  t.alike(ids(game.shopModel()), ['remove', 'sell', 'talk', 'leave'], 'bought and worn')
  t.is(datos.actionsOf(game.shopModel())[1].paid, 12)
  press(game, 'x')
  t.alike(ids(game.shopModel()), ['equip', 'sell', 'talk', 'leave'])
  game.cursor = 5
  t.alike(ids(game.shopModel()), ['buy!', 'talk', 'leave'], 'the longbow needs level 5')
  t.is(datos.tagOf(game.shopModel().pick, game.shopModel()), 'locked')

  const potions = shopGame('potions', 100)
  potions.player.potions = ECONOMY.potionCap
  const model = potions.shopModel()
  t.alike(ids(model), ['buy!', 'sell', 'talk', 'leave'])
  t.is(datos.tagOf(model.pick, model), 'full')
  t.alike(ids(null), ['leave'])

  // La segunda V: el boton de vender lo avisa.
  const forged = shopGame('weapons', 0)
  forged.player.items.add('sword')
  forged.player.forge.sword = { plus: 1, temper: null }
  forged.cursor = 1
  press(forged, 'v')
  t.ok(datos.actionsOf(forged.shopModel()).find((a) => a.id === 'sell').confirm)
})

test('tiendas datos: tags read the row like the terminal does', (t) => {
  const model = { gold: 10, level: 1, potions: 0, potionCap: 9 }
  t.is(datos.tagOf({ equipped: true, owned: true }, model), 'equipped')
  t.is(datos.tagOf({ owned: true }, model), 'owned')
  t.is(datos.tagOf({ stored: true }, model), 'stored')
  t.is(datos.tagOf({ minLevel: 3, price: 1 }, model), 'locked')
  t.is(datos.tagOf({ price: 25 }, model), 'poor')
  t.is(datos.tagOf({ price: 5 }, model), 'buy')
})

test('tiendas datos: who keeps each shop in RUNA and NOX', (t) => {
  t.alike(datos.keeperOf(MAPS.city.npcs, 'weapons'), { id: 'brom', name: 'Brom', role: 'herrero' })
  t.is(datos.keeperOf(MAPS.city.npcs, 'armor').name, 'Vera')
  t.is(datos.keeperOf(MAPS.city.npcs, 'potions').name, 'Iris')
  t.is(
    datos.keeperOf(MAPS.nox.npcs, 'weapons').name,
    'Theryn',
    'the NOX smith keeps the weapon door'
  )
  t.is(datos.keeperOf(MAPS.nox.npcs, 'armor').name, 'Zynrae')
  t.is(datos.keeperOf([], 'armor'), null)
  t.is(datos.KEEPER_KIND.weapons, 'smith')
  t.is(datos.themeOf('weapons', 'nox').glow !== datos.themeOf('weapons', 'city').glow, true)
  t.ok(datos.themeOf('potions', 'city').props.length > 0)
  const objects = fs.readFileSync(path.join(__dirname, '..', 'assets/naturaleza/objetos.glb'))
  const shapes = JSON.parse(objects.subarray(20, 20 + objects.readUInt32LE(12)).toString()).nodes
  for (const id of ['weapons', 'armor', 'potions']) {
    for (const { name } of datos.themeOf(id, 'city').props) {
      t.ok(
        shapes.some((shape) => shape.name === name),
        `${id}: ${name} is one of our painted objects`
      )
    }
  }
  const crowned = (map) => datos.themeOf('armor', map).props.some((p) => p.name === 'estandarte')
  t.ok(crowned('city') && !crowned('nox'), 'the crown of RUNA does not hang in NOX')
  t.ok(datos.themeOf('nope', 'city').props.length > 0, 'an unknown shop still gets a room')
})

test('tiendas datos: what happened between two readings of the shop', (t) => {
  const game = shopGame('weapons', 100)
  game.player.items.clear()
  game.player.equipped.left_hand = null
  game.cursor = 1
  const a = game.shopModel()
  press(game, 'enter')
  const b = game.shopModel()
  t.is(datos.eventOf(a, b), 'bought')
  press(game, 'x')
  const c = game.shopModel()
  t.is(datos.eventOf(b, c), 'removed')
  press(game, 'enter')
  const d = game.shopModel()
  t.is(datos.eventOf(c, d), 'equipped')
  press(game, 'v')
  t.is(datos.eventOf(d, game.shopModel()), 'sold')
  t.is(datos.eventOf(d, d), null)
  t.is(datos.eventOf(null, d), null)
  t.is(datos.eventOf(d, { ...d, id: 'armor' }), null, 'another shop is not an event')

  const potions = shopGame('potions', 100)
  const p1 = potions.shopModel()
  press(potions, 'enter')
  t.is(datos.eventOf(p1, potions.shopModel()), 'bought')
})

test('tiendas datos: the camera fits the room on wide and tall screens', (t) => {
  // En los angostos la pared no entra de punta a punta: la prueba que sigue mira
  // que entre lo que importa.
  for (const aspect of [0.3, 0.4, 0.45, 0.6, 0.9, 1.33, 1.78, 2.4]) {
    const frame = datos.frameFor(aspect)
    t.ok(frame.fov >= 38 && frame.fov <= 64, 'fov ' + aspect)
    const distance = frame.pos[2] - frame.look[2]
    const half = distance * Math.tan(((frame.fov / 2) * Math.PI) / 180) * aspect
    if (aspect > 1) {
      t.ok(half >= datos.ROOM.width / 2 - 0.2 - 0.01, 'the back wall fits at ' + aspect)
    }
    t.ok(frame.pos[2] > datos.ROOM.pedestal.z, 'the camera stays behind the pedestal')
    // Las vigas cuelgan 0.22 del techo: desde encima taparian toda la sala.
    t.ok(frame.pos[1] < datos.ROOM.height - 0.22 - 0.1, 'below the beams at ' + aspect)
  }
  t.alike(datos.frameFor('nope'), datos.frameFor(1))
})

// Un lienzo como los mide la sala: el titulo arriba, la tira abajo y, bajo el
// titulo, el lugar de una etiqueta.
function canvasOf(w, h, top, bottom = 66) {
  const frame = datos.frameFor(w / h, { top: (top + 33) / h, bottom: bottom / h })
  return { w, h, top, bottom, frame }
}
const PHONES = [
  canvasOf(390, 581, 59),
  canvasOf(390, 465, 101),
  canvasOf(360, 377, 59),
  canvasOf(360, 261, 85),
  canvasOf(554, 390, 57),
  canvasOf(554, 390, 87),
  canvasOf(377, 375, 80),
  // Los altos: la botica, que tiene la ficha baja, y una tableta parada.
  canvasOf(390, 643, 59),
  canvasOf(360, 679, 59),
  canvasOf(448, 1024, 88)
]
const DESKTOPS = [canvasOf(934, 720, 75, 68), canvasOf(1534, 1080, 75, 68)]
const ARMS = ['dagger', 'sword', 'spear', 'crossbow', 'warhammer', 'longbow']
const ARMORS = ['leather', 'leather_cap', 'shield', 'boots', 'chainmail', 'iron_helmet', 'plate']
const FORGE = ['dagger', 'sword', 'warhammer', 'shield', 'leather', 'iron_helmet', 'longbow']
// Con todas las armas, el pecho y el escudo quedan juntos y sus etiquetas se pisan.
const FULL = [...ARMS, 'leather', 'shield']
const ALL = [...ARMS, ...ARMORS]
const goodsOf = (ids) =>
  datos.layoutGoods(ids.map((id) => ({ id, kind: items[id] ? items[id].kind : 'potion' })))

test('tiendas datos: on a phone the keeper, the goods and the pedestal fit in the canvas', (t) => {
  const { keeper, pedestal } = datos.ROOM
  for (const { w, h, top, bottom, frame } of PHONES) {
    const at = (x, y, z) => datos.pointOn(frame, w, h, [x, y, z])
    const size = w + 'x' + h
    for (const one of [...goodsOf(ARMS), ...goodsOf(ARMORS)]) {
      const x = at(one.x, 1.5, one.z)[0]
      t.ok(x > 0 && x < w, one.id + ' at ' + size)
    }
    t.ok(at(keeper.x, 1.5, keeper.z)[0] > 0, 'the keeper at ' + size)
    // Las armas llegan a 2.47 de alto: arriba queda lugar para una etiqueta.
    t.ok(at(0, 2.47, datos.ROOM.back)[1] >= top + 30, 'the wall under the title at ' + size)
    t.ok(at(pedestal.x, pedestal.top, pedestal.z + 0.4)[1] <= h - bottom, 'the pedestal at ' + size)
    // Y se aprovecha: en uno angosto y alto la sala llega de borde a borde, y entre las
    // armas y lo que gira (hasta 1.29 de alto) queda aire para una etiqueta.
    if (w / h > 0.7) continue
    const last = at(datos.ROOM.goods.to + 0.6, 1.5, datos.ROOM.back + 0.75)[0]
    t.ok(last > w * 0.97 && last < w * 1.01, 'from edge to edge at ' + size)
    const air = at(pedestal.x, 1.29, pedestal.z)[1] - at(0, 1.23, datos.ROOM.back + 0.16)[1]
    t.ok(air >= 30, 'room for a tag over what spins at ' + size)
  }
  t.is(datos.frameFor(934 / 720, { top: 0.15, bottom: 0.09 }).shift, 0, 'desktop stays as it was')
})

test('tiendas datos: the tags that are shown can be read and cover nothing', (t) => {
  const over = (a, b) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  const words = [
    ['Equipado', 'Puesto'],
    ['25 ●', '25 ●'],
    ['Nivel 2', 'Nv 2'],
    ['En cofre', 'Cofre'],
    ['110 ●', '110 ●']
  ].map(([long, short]) => ({ long, short }))
  const plan = (ids, view) =>
    datos.tagPlan({ spots: goodsOf(ids), words: ids.map((id, i) => words[i % 5]), ...view })
  for (const view of [...PHONES, ...DESKTOPS]) {
    const at = (...point) => datos.pointOn(view.frame, view.w, view.h, point)
    // Lo que gira en el pedestal: una espada, o la pocion, que es mas baja.
    const { x, z } = datos.ROOM.pedestal
    const spinning = (half, high) => ({
      left: at(x - half, 0.8, z)[0],
      right: at(x + half, 0.8, z)[0],
      top: at(x, high, z)[1],
      bottom: at(x, 0.4, z)[1]
    })
    const sets = [ARMS, ARMORS, FORGE, FULL, ALL, ARMS.slice(0, 3), ['potion'], ['dagger']]
    for (const ids of sets) {
      const { tags, seen } = plan(ids, view)
      const where = ids[0] + ids.length + ' at ' + view.w + 'x' + view.h
      const piece = ids[0] === 'potion' ? spinning(0.15, 1.05) : spinning(0.14, 1.29)
      t.is(tags.length, ids.length, where)
      t.ok(
        tags.every(({ font }) => font >= (ids.length > 1 ? 13 : 15)),
        'readable: ' + where
      )
      t.ok(
        tags.every(
          ({ box }) =>
            box.left >= 0 &&
            box.right <= view.w &&
            box.top >= view.top + 1 &&
            box.bottom <= view.h - view.bottom
        ),
        'between the title and the strip: ' + where
      )
      t.absent(
        tags.some(({ letters }) => over(letters, piece)),
        'nothing spins over the words: ' + where
      )
      // Las armas de la pared, que son lo mas alto: del centro, 0.2 a cada lado.
      const hidden = goodsOf(ids).some((one, j) => {
        if (one.mount !== 'rack') return false
        const [left, top] = at(one.x - 0.2, 2.47, one.z)
        const [right, low] = at(one.x + 0.2, 1.23, one.z)
        return tags.some(({ box }, i) => i !== j && over(box, { left, right, top, bottom: low }))
      })
      t.absent(hidden, 'no tag on another weapon: ' + where)
      t.ok(
        seen.every((list, i) => list.includes(i)),
        'the chosen one always has its tag: ' + where
      )
      const crossed = seen.some((list) =>
        list.some((i) => list.some((j) => j > i && over(tags[i].box, tags[j].box)))
      )
      t.absent(crossed, 'no tag on another: ' + where)
    }
  }
  // En la compu, todas; en un telefono no entran y va solo la de lo elegido.
  for (const view of DESKTOPS) {
    for (const ids of [ARMS, ARMORS, FORGE]) {
      t.is(plan(ids, view).seen[0].length, ids.length, ids[0] + ' ' + view.w)
    }
    // Si dos se pisan, falta alguna de esas dos y no el resto.
    t.ok(
      plan(FULL, view).seen.every((list) => ARMS.every((id, i) => list.includes(i))),
      'every weapon keeps its tag at ' + view.w
    )
  }
  for (const view of PHONES) {
    t.alike(plan(ARMORS, view).seen[3], [3], 'one tag at ' + view.w)
  }
  t.alike(datos.tagPlan({ spots: [], words: [], ...PHONES[0] }).tags, [], 'an empty forge')
  t.ok(datos.plateOf('En cofre') > datos.plateOf('15 ●'), 'the plate follows its text')
})

test('tiendas datos: the pedestal shows the wall copy first and swaps the full one in', (t) => {
  const turns = datos.pedestalTurns()
  const { spare, copy, full } = datos.RANK
  const sword = turns.next()
  t.is(turns.offer(sword, copy), 'enter', 'the copy comes in at once')
  t.is(turns.offer(sword, full), 'swap', 'the full one takes its place without a new entrance')
  t.is(turns.offer(sword, copy), null, 'and never goes back to the copy')
  // El entero llega antes que la copia (la pared todavia estaba cargando).
  const spear = turns.next()
  t.is(turns.offer(spear, full), 'enter')
  t.is(turns.offer(spear, copy), null)
  // El entero no cargo: su repuesto deja lugar a la copia, llegue antes o despues.
  const hammer = turns.next()
  t.is(turns.offer(hammer, spare), 'enter')
  t.is(turns.offer(hammer, copy), 'swap')
  t.is(turns.offer(hammer, spare), null)
  // Cambios rapidos: lo que llega tarde es de otro objeto.
  const bow = turns.next()
  t.is(turns.offer(spear, full), null)
  t.is(turns.offer(sword, full), null)
  t.is(turns.offer(bow, copy), 'enter')
})

test('tiendas datos: every button has a fixed place of its own', (t) => {
  const check = (actions, spots, where) => {
    const used = actions.map(datos.spotOf)
    t.is(new Set(used).size, used.length, 'no two in one place: ' + where)
    t.ok(!used.includes('extra') || spots.extra, 'Sell or Other temper has its place: ' + where)
    t.is(used.includes('talk'), spots.talk, 'Talk is always there or never: ' + where)
    t.ok(used.includes('leave'), where)
  }
  for (const shop of ['weapons', 'armor', 'potions']) {
    const game = new Runa({ presence: false })
    game.player.gold = 40
    game.player.items.add('sword')
    game.shop = shop
    const first = datos.spotsOf(game.shopModel())
    game.shopModel().lines.forEach((line, i) => {
      game.cursor = i
      const model = game.shopModel()
      t.alike(datos.spotsOf(model), first, 'choosing moves nothing: ' + line.id)
      check(datos.actionsOf(model), first, shop + ' ' + line.id)
    })
  }
  const game = atSira()
  for (const tab of ['mejorar', 'templar', 'desguazar']) {
    const spots = datos.spotsOf(datos.smithyView(game.smithyModel(), {}))
    for (const sm of datos.smithyChoices(game)) {
      t.is(sm.tab, tab)
      check(datos.forgeActionsOf(sm), spots, tab + ' ' + sm.pick.id)
    }
    press(game, 'right')
  }
})

test('tiendas datos: the forge card is measured with every choice, without choosing', (t) => {
  const game = atSira()
  game.player.items.add('leather')
  press(game, 'right')
  const before = JSON.stringify(game.smithyModel())
  const all = datos.smithyChoices(game)
  t.is(JSON.stringify(game.smithyModel()), before, 'the game stays as it was')
  const count = (id) => all.filter((sm) => sm.pick.id === id).length
  const { options } = game.smithyModel().pick.temper
  t.is(count('sword'), options.length, 'a weapon counts once for each temper')
  t.is(count('leather'), 1)
  press(game, 'left')
  t.is(datos.smithyChoices(game).length, game.smithyModel().rows.length, 'one for each item')
})

// Al lado de Sira, con la herreria abierta.
function atSira(gold = 1000, mats = { bone: 20, iron: 20, steel: 20, rune: 20, shard: 2 }) {
  const game = new Runa({ presence: false })
  game.title = false
  game.player.gold = gold
  Object.assign(game.player.mats, mats)
  game.player.items.add('sword')
  game.player.equip('sword')
  const sira = MAPS.city.npcs.find((npc) => npc.id === 'sira')
  game.walker.placeAt('city', sira.x + 1, sira.y)
  press(game, 'e')
  return game
}

test('tiendas datos: the forge shows what you carry, with its forging', (t) => {
  const game = atSira()
  t.ok(game.smithy, 'the smithy is open')
  const view = datos.smithyView(game.smithyModel(), { mapId: 'city' })
  t.is(view.id, 'smithy')
  t.is(view.name, 'Sira')
  t.ok(view.lines.some((line) => line.id === 'sword' && line.equipped))
  t.is(datos.forgeTagOf(view.lines.find((line) => line.id === 'sword')), 'equipped')
  t.is(datos.keeperOf(MAPS.city.npcs, 'smithy').name, 'Sira')
  t.is(datos.keeperOf(MAPS.nox.npcs, 'smithy').name, 'Theryn')
  t.is(datos.KEEPER_KIND.smithy, 'smith')
  t.is(datos.mountOf(view.lines.find((line) => line.id === 'sword')), 'rack')

  // Mejorar la espada desde el boton principal (Enter).
  game.smithyCursor = view.lines.findIndex((line) => line.id === 'sword')
  const sm = game.smithyModel()
  const acts = datos.forgeActionsOf(sm)
  t.alike(
    acts.map((a) => a.id + ':' + a.key),
    ['upgrade:enter', 'leave:escape']
  )
  t.ok(acts[0].ok)
  const rows = datos.forgeRows(sm.pick.now, sm.pick.upgrade.after, sm.tps)
  t.ok(
    rows.some((row) => row.better),
    'the upgrade makes something better'
  )
  const before = datos.smithyView(sm, {})
  press(game, 'enter')
  const after = datos.smithyView(game.smithyModel(), {})
  t.is(game.player.forge.sword.plus, 1)
  t.is(datos.forgeEventOf(before, after), 'forged')
  t.ok(after.lines.find((line) => line.id === 'sword').label.includes('+1'))
  t.is(datos.forgeEventOf(after, after), null)

  // Templar: el boton de otro temple aparece con un arma.
  press(game, 'right')
  const temper = datos.forgeActionsOf(game.smithyModel())
  t.alike(
    temper.map((a) => a.id),
    ['temper', 'other', 'leave']
  )
  // Desguazar pide dos Enter: el boton lo avisa.
  press(game, 'right')
  t.is(datos.forgeActionsOf(game.smithyModel())[0].reason, 'primero sacate espada')
  game.player.unequip('sword')
  const s1 = datos.smithyView(game.smithyModel(), {})
  press(game, 'enter')
  t.ok(datos.forgeActionsOf(game.smithyModel())[0].confirm)
  press(game, 'enter')
  t.absent(game.player.owns('sword'), 'scrapped')
  t.is(datos.forgeEventOf(s1, datos.smithyView(game.smithyModel(), {})), 'scrapped')
  t.alike(datos.forgeActionsOf(null), [{ id: 'leave', key: 'escape', ok: true, main: false }])
})

test('tiendas datos: forge numbers read like the smithy screen', (t) => {
  const rows = datos.forgeRows(
    { weapon: true, hit: 5, cooldown: 36, reach: 2 },
    { weapon: true, hit: 6, cooldown: 33, reach: 2 },
    30
  )
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]))
  t.is(byId.hit.better, true)
  t.is(byId.cooldown.better, true, 'a shorter cooldown is better')
  t.is(byId.reach.better, null)
  t.is(datos.forgeText(byId.cooldown.now, 'cooldown'), '1.2 s')
  t.is(datos.forgeText(3, 'hp'), '+3')
  t.is(datos.forgeText(5, 'hit'), '5')
  const armor = datos.forgeRows(
    { weapon: false, hp: 0, defense: 3 },
    { weapon: false, hp: 2, defense: 3 }
  )
  t.alike(
    armor.map((row) => row.id),
    ['hp', 'defense']
  )
  t.alike(datos.forgeRows(null, null), [])
  t.is(datos.forgeEventOf(null, null), null)
})
