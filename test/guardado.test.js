const { test } = require('brittle')
const { style } = require('bare-tui')
const fs = require('bare-fs')
const os = require('bare-os')
const path = require('bare-path')
const { Runa } = require('../lib/game.js')
const { SaveStore, SaveConflictError, backupPath, asidePath } = require('../lib/saves.js')
const { SAVE_VERSION, Player } = require('../lib/shop.js')
const { t: tr, withLanguage } = require('../lib/locale.js')

// Dos pestanas sobre las mismas ranuras (lib/saves.js): ninguna pisa lo que
// guardo la otra, y lo que pisa la pagina v5 vieja se recupera al cargar.

function press(game, name) {
  return game.update({ type: 'key', is: (...keys) => keys.includes(name) })
}

function startGame(game, name) {
  press(game, 'enter')
  for (const sequence of name) {
    game.onKey({ type: 'key', sequence, ctrl: false, meta: false, is: () => false })
  }
  press(game, 'enter')
}

function scratch() {
  return path.join(os.tmpdir(), `runa-guardado-${Date.now()}-${Math.floor(Math.random() * 1e6)}`)
}

function cleanup(dir) {
  for (let slot = 1; slot <= 3; slot++) {
    for (const suffix of ['.json', '.json.tmp', '.last.json', '.prev.json']) {
      try {
        fs.unlinkSync(path.join(dir, `slot-${slot}${suffix}`))
      } catch {}
    }
  }
  try {
    fs.rmdirSync(dir)
  } catch {}
}

function onDisk(dir, slot = 1) {
  return JSON.parse(fs.readFileSync(path.join(dir, `slot-${slot}.json`), 'utf8'))
}

// Lo que escribe la pagina v5 publicada: sin revision ni copia, ficha version 5.
function oldPageSave(dir, slot, from, gold) {
  const raw = { ...from, player: { ...from.player, version: 5, gold } }
  delete raw.revision
  delete raw.player.skills
  delete raw.player.forge
  delete raw.player.mats
  raw.savedAt = new Date(Date.now() + 60000).toISOString()
  fs.writeFileSync(path.join(dir, `slot-${slot}.json`), JSON.stringify(raw, null, 2))
}

// Lo que escribe un build de la misma version sin revision (la SaveStore de
// ca445be: otra copia del repo, o la terminal instalada, sobre la misma carpeta).
function noRevisionSave(dir, slot, from, gold, level) {
  const raw = { ...from, player: { ...from.player, gold }, summary: { ...from.summary, level } }
  delete raw.revision
  raw.savedAt = new Date(Date.now() + 60000).toISOString()
  fs.writeFileSync(path.join(dir, `slot-${slot}.json`), JSON.stringify(raw, null, 2))
}

test('una tienda no pisa la ranura que otra escribio despues', (t) => {
  const dir = scratch()
  try {
    const first = new SaveStore(dir)
    first.save(1, { name: 'Ada', player: { gold: 1 } })
    const a = new SaveStore(dir)
    const b = new SaveStore(dir)
    a.load(1, { claim: true })
    b.load(1, { claim: true })

    b.save(1, { name: 'Ada', player: { gold: 50 } })
    t.exception(
      () => a.save(1, { name: 'Ada', player: { gold: 2 } }),
      SaveConflictError,
      'la que leyo antes no escribe encima'
    )
    t.is(onDisk(dir).player.gold, 50, 'queda lo de la otra pestana')
    t.is(onDisk(dir).revision, 2, 'cada guardado sube la revision')

    b.save(1, { name: 'Ada', player: { gold: 60 } })
    t.is(onDisk(dir).player.gold, 60, 'la que guardo ultima sigue guardando')

    // Una pestana que estuvo congelada lee la ranura atrasada (revision 1) y
    // guarda encima la 2 sin notarlo: la que iba adelante (3) le gana.
    const stale = new SaveStore(dir)
    stale.load(1, { claim: true })
    const frozen = JSON.parse(fs.readFileSync(path.join(dir, 'slot-1.json'), 'utf8'))
    fs.writeFileSync(
      path.join(dir, 'slot-1.json'),
      JSON.stringify({ ...frozen, revision: 2, player: { gold: 7 } }, null, 2)
    )
    b.save(1, { name: 'Ada', player: { gold: 61 } })
    t.is(onDisk(dir).player.gold, 61, 'la atrasada no frena a la que iba adelante')
    t.is(onDisk(dir).revision, 4)
    t.exception(
      () => stale.save(1, { name: 'Ada', player: { gold: 8 } }),
      SaveConflictError,
      'y la atrasada ya no escribe'
    )

    a.forget(1)
    a.save(1, { name: 'Bo', player: { gold: 0 } })
    t.is(onDisk(dir).name, 'Bo', 'olvidar la ranura (partida nueva) la reemplaza a proposito')

    const fresh = new SaveStore(dir)
    fresh.save(2, { name: 'Cy', player: {} })
    t.is(onDisk(dir, 2).name, 'Cy', 'una ranura que la tienda nunca abrio se escribe sin preguntar')
  } finally {
    cleanup(dir)
  }
})

test('dos pestanas del juego: la vieja deja de autoguardar y lo dice', (t) => {
  const dir = scratch()
  try {
    const maker = new Runa({ presence: false, saves: new SaveStore(dir) })
    startGame(maker, 'Ada')

    const tabA = new Runa({ presence: false, saves: new SaveStore(dir) })
    const tabB = new Runa({ presence: false, saves: new SaveStore(dir) })
    t.ok(tabA.loadSlot(1))
    t.ok(tabB.loadSlot(1))

    tabB.player.gold = 999
    press(tabB, '?')
    t.is(onDisk(dir).player.gold, 999, 'la pestana B guarda su oro')

    tabA.player.gold = 3
    press(tabA, '?')
    t.ok(tabA.saveLocked, 'la pestana A se bloquea al ver que la ranura cambio')
    t.is(onDisk(dir).player.gold, 999, 'y no pisa el oro de B')
    const notices = tabA.log.filter((line) => line.includes('otra pestana o ventana'))
    t.is(notices.length, 1, 'el aviso sale una sola vez')
    t.ok(
      withLanguage('en', () => tr(notices[0])).includes('saved from another tab'),
      'y tiene su linea en ingles'
    )

    press(tabA, '?')
    t.absent(tabA.saveCurrent(), 'bloqueada no guarda mas, ni al cerrar la pagina')
    t.is(tabA.log.filter((line) => line.includes('otra pestana o ventana')).length, 1)
    t.ok(style.stripAnsi(tabA.view()).includes('sin autoguardado R1'), 'el pie lo dice')

    // El evento storage de la pagina llama a lockSaves: la otra pestana se
    // entera sin esperar a su proximo guardado.
    t.ok(tabB.lockSaves())
    t.absent(tabB.lockSaves(), 'bloquear dos veces no repite el aviso')

    t.ok(tabA.loadSlot(1), 'recargar la ranura la vuelve a abrir')
    t.absent(tabA.saveLocked)
    t.is(tabA.player.gold, 999, 'con lo ultimo que se guardo')
    tabA.player.gold = 1000
    t.ok(tabA.saveCurrent())
    t.is(onDisk(dir).player.gold, 1000)
  } finally {
    cleanup(dir)
  }
})

test('lo que piso la pagina v5 se recupera al cargar, y se dice', (t) => {
  const dir = scratch()
  try {
    const game = new Runa({ presence: false, saves: new SaveStore(dir) })
    startGame(game, 'Ada')
    game.player.gold = 777
    t.ok(game.saveCurrent())
    const latest = onDisk(dir)
    t.is(latest.player.version, SAVE_VERSION)
    t.ok(fs.existsSync(backupPath(dir, 1)), 'cada guardado deja su copia')

    // La pestana v5 vieja guarda su estado de antes encima.
    oldPageSave(dir, 1, latest, 5)
    const stored = new SaveStore(dir)
    const listed = stored.list()[0]
    t.is(listed.restored, true, 'el menu ya muestra la partida recuperada')

    const again = new Runa({ presence: false, saves: new SaveStore(dir) })
    t.ok(again.loadSlot(1))
    t.is(again.player.gold, 777, 'vuelve lo que habia guardado este build')
    const notice = again.log.find((line) => line.includes('version vieja del juego'))
    t.ok(notice, 'y el jugador sabe que paso')
    t.ok(withLanguage('en', () => tr(notice)).includes('older version of the game'))

    const aside = JSON.parse(fs.readFileSync(asidePath(dir, 1), 'utf8'))
    t.is(aside.player.gold, 5, 'lo que escribio la v5 queda aparte, no se tira')
    t.absent(notice.includes('pestana'), 'el aviso no da por hecho que hay pestanas')

    t.ok(again.saveCurrent(), 'la recuperada se puede guardar encima de la v5')
    t.is(onDisk(dir).player.gold, 777)
    t.ok(onDisk(dir).revision > latest.revision)

    // Una v5 sin copia (nunca abierta por este build) se carga como siempre.
    const legacy = scratch()
    try {
      fs.mkdirSync(legacy, { recursive: true })
      oldPageSave(legacy, 1, latest, 12)
      const old = new Runa({ presence: false, saves: new SaveStore(legacy) })
      t.ok(old.loadSlot(1))
      t.is(old.player.gold, 12)
      t.absent(old.log.some((line) => line.includes('version vieja del juego')))
    } finally {
      cleanup(legacy)
    }
  } finally {
    cleanup(dir)
  }
})

test('una ranura de un build mas nuevo no se ofrece para seguir', (t) => {
  const dir = scratch()
  try {
    const saves = new SaveStore(dir)
    saves.save(1, { name: 'Futuro', player: { version: SAVE_VERSION + 1, gold: 1 } })
    saves.save(2, { name: 'Hoy', player: { version: SAVE_VERSION, gold: 1 } })

    const [newer, current] = saves.list()
    t.is(newer.newer, true)
    t.is(newer.version, SAVE_VERSION + 1)
    t.is(current.newer, false)

    const game = new Runa({ presence: false, saves })
    t.alike(
      game.playableSlots().map((slot) => slot.slot),
      [2],
      'continuar y cargar solo ven la que este build sabe abrir'
    )
    t.is(game.latestSlot().slot, 2)
    game.menuPage = 'slots'
    t.ok(style.stripAnsi(game.view()).includes('VERSION MAS NUEVA'), 'la lista de ranuras la marca')
    game.menuPage = 'main'

    t.absent(game.loadSlot(1))
    t.ok(game.menuMessage.includes('el guardado es version'))
    t.is(
      withLanguage('en', () => tr(game.menuMessage)),
      `could not load slot 1: the save is version ${SAVE_VERSION + 1} and this build only goes up to ${SAVE_VERSION}`
    )

    saves.save(3, { name: 'Otro', player: { version: SAVE_VERSION } })
    game.refreshSlots()
    game.beginNewFromMenu()
    t.is(game.slotCursor, 1, 'con todo lleno el reemplazo no empieza por la mas nueva')
  } finally {
    cleanup(dir)
  }
})

test('una ficha editada a mano se acomoda al cargar', (t) => {
  const player = Player.fromJSON({
    version: SAVE_VERSION,
    gold: '50.9',
    xp: -30,
    potions: 99,
    items: ['dagger', 'espada_inventada', 'dagger'],
    storage: ['fantasma', 'leather_cap'],
    equipped: { left_hand: 'espada_inventada' }
  })
  t.is(player.gold, 50, 'el oro en texto pasa a numero entero')
  t.is(player.xp, 0, 'la experiencia no baja de cero')
  t.is(player.potions, player.econ.potionCap, 'las pociones no pasan del tope')
  t.alike([...player.items], ['dagger'], 'solo quedan los items que existen')
  t.alike([...player.storage], ['leather_cap'])
  t.is(player.equipped.left_hand, null, 'y no se equipa uno inventado')

  t.is(Player.fromJSON({ version: SAVE_VERSION, gold: -5, potions: -2 }).gold, 0)
  t.is(Player.fromJSON({ version: SAVE_VERSION, gold: 'mucho', potions: -2 }).potions, 0)
  t.is(new Player().gold, new Player().econ.startGold, 'una partida nueva sigue igual')
})

test('lo que guarda despues un build sin revision de la misma version se respeta', (t) => {
  const dir = scratch()
  try {
    const saves = new SaveStore(dir)
    saves.save(1, {
      name: 'Ada',
      summary: { level: 3 },
      player: { version: SAVE_VERSION, gold: 100 }
    })
    noRevisionSave(dir, 1, onDisk(dir), 5000, 12)

    const listed = new SaveStore(dir).list()[0]
    t.is(listed.level, 12, 'el menu muestra lo ultimo que se jugo')
    t.absent(listed.restored)
    t.is(listed.overwritten, true)
    t.absent(fs.existsSync(asidePath(dir, 1)), 'listar no escribe nada')

    const game = new Runa({ presence: false, saves: new SaveStore(dir) })
    t.ok(game.loadSlot(1))
    t.is(game.player.gold, 5000, 'se sigue desde lo que guardo el otro build')
    const notice = game.log.find((line) => line.includes('otra copia del juego'))
    t.ok(notice, 'y se avisa')
    t.ok(withLanguage('en', () => tr(notice)).includes('another copy of the game'))
    t.is(
      JSON.parse(fs.readFileSync(asidePath(dir, 1), 'utf8')).player.gold,
      100,
      'lo anterior de este build queda aparte'
    )

    t.ok(game.saveCurrent())
    t.is(onDisk(dir).player.gold, 5000, 'el primer autoguardado no vuelve atras')
    t.ok(onDisk(dir).revision > 1)
    t.absent(new SaveStore(dir).list()[0].overwritten, 'y el aviso no se repite')
  } finally {
    cleanup(dir)
  }
})

test('una partida importada o nueva de otro heroe no la pisa la pestana que jugaba', (t) => {
  const dir = scratch()
  try {
    const playing = new SaveStore(dir)
    playing.save(1, { name: 'Pagina', player: { gold: 777 } })
    playing.load(1, { claim: true })
    for (let i = 0; i < 10; i++) playing.save(1, { name: 'Pagina', player: { gold: 777 } })
    t.is(onDisk(dir).revision, 11)

    // La pagina importa la de la terminal con una revision por encima de la ranura.
    const imported = { format: 1, name: 'Terminal', revision: 12, player: { gold: 5 } }
    fs.writeFileSync(path.join(dir, 'slot-1.json'), JSON.stringify(imported, null, 2))
    t.exception(() => playing.save(1, { name: 'Pagina', player: { gold: 778 } }), SaveConflictError)
    t.is(onDisk(dir).name, 'Terminal', 'la importada queda')

    // Borrar los datos del sitio reinicia la revision: una partida nueva de otro
    // heroe parece atrasada, pero tampoco se pisa.
    const other = new SaveStore(dir)
    other.load(1, { claim: true })
    other.save(1, { name: 'Terminal', player: { gold: 6 } })
    fs.unlinkSync(backupPath(dir, 1))
    fs.writeFileSync(
      path.join(dir, 'slot-1.json'),
      JSON.stringify({ format: 1, name: 'Doble', revision: 1, player: {} }, null, 2)
    )
    t.exception(() => other.save(1, { name: 'Terminal', player: { gold: 7 } }), SaveConflictError)
    t.is(onDisk(dir).name, 'Doble')
  } finally {
    cleanup(dir)
  }
})

test('una partida nueva con el mismo nombre tampoco se pisa: cada una trae su heroId', (t) => {
  const dir = scratch()
  try {
    const tabA = new Runa({ presence: false, saves: new SaveStore(dir) })
    startGame(tabA, 'Ada')
    t.ok(tabA.heroId, 'la partida nueva tiene su heroId')
    for (let i = 0; i < 5; i++) t.ok(tabA.saveCurrent())
    t.is(onDisk(dir).heroId, tabA.heroId, 'y va en la ficha')

    // Se borran los datos del sitio y otra pestana empieza otra Ada.
    fs.unlinkSync(path.join(dir, 'slot-1.json'))
    fs.unlinkSync(backupPath(dir, 1))
    const tabB = new Runa({ presence: false, saves: new SaveStore(dir) })
    startGame(tabB, 'Ada')
    tabB.player.gold = 3
    t.ok(tabB.saveCurrent())
    t.ok(onDisk(dir).revision < 5, 'la revision volvio a empezar')
    t.not(tabB.heroId, tabA.heroId)

    tabA.player.gold = 504
    t.absent(tabA.saveCurrent(), 'la pestana A no la pisa')
    t.ok(tabA.saveLocked)
    t.is(onDisk(dir).player.gold, 3, 'queda la Ada nueva')

    // Cargar la ranura trae el heroId: los guardados siguen siendo de esa Ada.
    const again = new Runa({ presence: false, saves: new SaveStore(dir) })
    t.ok(again.loadSlot(1))
    t.is(again.heroId, tabB.heroId)
    t.ok(again.saveCurrent())
    t.is(onDisk(dir).heroId, tabB.heroId)
  } finally {
    cleanup(dir)
  }
})

test('la pagina v5 que empieza otro heroe en la ranura no se tapa con la copia', (t) => {
  const dir = scratch()
  try {
    const game = new Runa({ presence: false, saves: new SaveStore(dir) })
    startGame(game, 'Ada')
    game.player.gold = 900
    t.ok(game.saveCurrent())

    // La v5 empieza a Bruno en la misma ranura: version 5, sin revision ni heroId.
    const bruno = { ...onDisk(dir), name: 'Bruno' }
    delete bruno.heroId
    oldPageSave(dir, 1, bruno, 40)

    const listed = new SaveStore(dir).list()[0]
    t.is(listed.name, 'Bruno', 'el menu muestra al heroe nuevo')
    t.absent(listed.restored)
    t.is(listed.overwritten, true)

    const again = new Runa({ presence: false, saves: new SaveStore(dir) })
    t.ok(again.loadSlot(1))
    t.is(again.name, 'Bruno')
    t.is(again.player.gold, 40)
    const notice = again.log.find((line) => line.includes('partida nueva en esta ranura'))
    t.ok(notice, 'el aviso dice que es otra partida')
    t.ok(withLanguage('en', () => tr(notice)).includes('started a new game in this slot'))
    t.absent(again.log.some((line) => line.includes('version vieja del juego')))
    const aside = JSON.parse(fs.readFileSync(asidePath(dir, 1), 'utf8'))
    t.is(aside.name, 'Ada', 'Ada queda aparte')
    t.is(aside.player.gold, 900)

    // El mismo heroe (Ada) guardado por la v5 si se recupera, como siempre.
    const same = scratch()
    try {
      const ada = new Runa({ presence: false, saves: new SaveStore(same) })
      startGame(ada, 'Ada')
      ada.player.gold = 900
      t.ok(ada.saveCurrent())
      const old = { ...onDisk(same) }
      delete old.heroId
      oldPageSave(same, 1, old, 40)
      t.is(new SaveStore(same).list()[0].restored, true, 'sin heroId vale el nombre')
    } finally {
      cleanup(same)
    }
  } finally {
    cleanup(dir)
  }
})

test('el oro o la experiencia infinitos de una ficha editada valen cero', (t) => {
  const player = Player.fromJSON(
    JSON.parse('{"version": ' + SAVE_VERSION + ', "gold": 1e999, "xp": 1e999}')
  )
  t.is(player.gold, 0)
  t.is(player.xp, 0)
})

test('herreria: un guardado 5 o un 7 sin forja cargan sin nada forjado ni materiales', (t) => {
  const zero = { bone: 0, iron: 0, steel: 0, rune: 0, shard: 0 }
  const v5 = Player.fromJSON({ version: 5, gold: 40, xp: 0, items: ['dagger'], potions: 1 })
  t.alike(v5.forge, {}, 'la ficha 5 llega sin nada forjado')
  t.alike(v5.mats, zero, 'y con los materiales en cero')
  const v7 = Player.fromJSON({ version: 7, gold: 40, xp: 0, items: ['dagger'], skills: {} })
  t.alike(v7.forge, {}, 'una 7 sin forge (otro build) tambien')
  t.alike(v7.mats, zero)
  const odd = Player.fromJSON({
    version: SAVE_VERSION,
    items: ['dagger'],
    forge: { dagger: { plus: 9, temper: 'rapida' }, sword: { plus: 2 } },
    mats: { bone: -3, iron: '4', rune: 500, polvo: 3 }
  })
  t.alike(odd.forge, { dagger: { plus: 5, temper: null } }, 'el + al tope, sin la daga rapida')
  t.alike(odd.mats, { ...zero, iron: 4, rune: 99 }, 'materiales enteros de 0 a 99')

  // Lo mismo por la ranura entera, como la carga la pagina.
  const dir = scratch()
  try {
    const game = new Runa({ presence: false, saves: new SaveStore(dir) })
    startGame(game, 'Ada')
    game.player.gainMats({ bone: 5 })
    t.ok(game.player.upgradeItem('dagger', 3).ok)
    t.ok(game.saveCurrent())
    const latest = onDisk(dir)
    t.alike(latest.player.forge, { dagger: { plus: 1, temper: null } })

    oldPageSave(dir, 2, latest, 9)
    const sevenNoForge = { ...latest, player: { ...latest.player } }
    delete sevenNoForge.player.forge
    delete sevenNoForge.player.mats
    fs.writeFileSync(path.join(dir, 'slot-3.json'), JSON.stringify(sevenNoForge, null, 2))
    for (const slot of [2, 3]) {
      const other = new Runa({ presence: false, saves: new SaveStore(dir) })
      t.ok(other.loadSlot(slot))
      t.alike(other.player.forge, {}, `ranura ${slot}: sin forja`)
      t.alike(other.player.mats, zero, `ranura ${slot}: materiales en cero`)
      t.is(other.player.item('dagger').plus, undefined, 'la daga de content.js')
    }
  } finally {
    cleanup(dir)
  }
})

test('herreria: lo forjado sobrevive al guardado, al bloqueo de dos pestanas y a recargar', (t) => {
  const dir = scratch()
  try {
    const maker = new Runa({ presence: false, saves: new SaveStore(dir) })
    startGame(maker, 'Ada')
    const plain = maker.player.item('dagger').cooldown

    const tabA = new Runa({ presence: false, saves: new SaveStore(dir) })
    const tabB = new Runa({ presence: false, saves: new SaveStore(dir) })
    t.ok(tabA.loadSlot(1))
    t.ok(tabB.loadSlot(1))

    tabB.player.gainMats({ bone: 4 })
    t.ok(tabB.player.upgradeItem('dagger', 3).ok, 'la pestana B forja la daga +1')
    t.ok(tabB.saveCurrent())
    t.alike(onDisk(dir).player.forge, { dagger: { plus: 1, temper: null } })
    t.is(onDisk(dir).player.mats.bone, 1)

    // La pestana A no forjo nada: al guardar se bloquea y no borra la forja.
    press(tabA, '?')
    t.ok(tabA.saveLocked)
    t.absent(tabA.saveCurrent())
    t.alike(onDisk(dir).player.forge, { dagger: { plus: 1, temper: null } }, 'la +1 sigue')

    t.ok(tabA.loadSlot(1), 'recargar la ranura trae lo forjado')
    t.alike(tabA.player.forge, { dagger: { plus: 1, temper: null } })
    t.is(tabA.player.mats.bone, 1)
    t.ok(tabA.player.item('dagger').cooldown < plain, 'la daga +1 recarga mas rapido')

    const reload = new Runa({ presence: false, saves: new SaveStore(dir) })
    t.ok(reload.loadSlot(1), 'y una pagina recargada tambien')
    t.is(reload.player.item('dagger').plus, 1)
    t.ok(reload.saveCurrent(), 'la recargada guarda')
    t.alike(onDisk(dir).player.forge, { dagger: { plus: 1, temper: null } }, 'con la +1')
  } finally {
    cleanup(dir)
  }
})
