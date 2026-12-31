'use strict'

// Lo que la vista 2.5D sabe de una partida: el equipo, la mochila, el lugar y la
// celda del heroe. Sale igual del guardado que escribe la terminal
// (scripts/tripo-viewer.js lo lee) que del juego que corre dentro de la pagina
// (scripts/tripo-juego.js), para que las dos formas de jugar se vean igual.

const { items, foes, zones } = require('../lib/content.js')
const { validarCuerpo } = require('../lib/cuerpos.js')
const { MAPS, TILES } = require('../lib/map.js')
const { Field, FIELD, BARBARIAN_SETTLEMENTS, vdist } = require('../lib/field.js')
const { DUNGEON, floorRows } = require('../lib/dungeon.js')
const { campRows } = require('../lib/barbarian-camp.js')
const { BOSS_ZONE, volcanicRows } = require('../lib/boss-zone.js')
const { FRAME_TICKS } = require('../lib/world-boss-event.js')
const { COMBAT_RULES, turnLimit } = require('../lib/combat-rules.js')
const { DUEL_BODY_GAP } = require('../lib/duel.js')
const { WAYSTONES, BLOCK, BLOCKS, TRAVEL_FEE, fogged } = require('../lib/discovery.js')
const { HYPERBOREA, ARRIVAL, TOWER_DOOR } = require('../lib/chapter-zero/continent.js')
const { BABEL, floorPlan } = require('../lib/chapter-zero/babel.js')
const { MAX_PLUS, TEMPERS, forgeLabel } = require('../lib/forge.js')
const sur = require('../lib/sur/index.js')
const norte = require('../lib/norte/index.js')

const SLOTS = ['left_hand', 'right_hand', 'chest', 'head', 'boots']
// Los mapas fijos del juego que la pagina arma en 3D.
const WORLD_MAPS = ['city', 'nox', 'castle', 'coliseum']

// Un item por id, con lo forjado en la herreria (lib/forge.js) si la ficha lo
// trae: `forge` es el de Player.snapshot() o el del guardado.
function item(id, forge = null) {
  if (typeof id !== 'string' || !id) return null
  const known = items[id]
  if (!known) return { id, name: id, kind: 'unknown', slot: null }
  const entry = forge && typeof forge === 'object' ? forge[id] : null
  const plus = entry ? Math.max(0, Math.min(MAX_PLUS, Math.floor(Number(entry.plus) || 0))) : 0
  const temper = entry && TEMPERS[entry.temper] ? entry.temper : null
  return { id, name: known.name, kind: known.kind, slot: known.slot || null, plus, temper }
}

// Una escena por zona: el Coloso en sus ruinas, el reino en las ciudades y un
// suelo segun el resto. Durante un duelo el juego guarda la ubicacion previa.
function sceneOf(location) {
  if (location.kind === 'hyperborea' || location.kind === 'babel') return 'hiperborea'
  if (location.kind === 'boss') return 'ruinas'
  if (location.kind === 'dungeon') return 'cripta'
  if (location.kind === 'field' || location.kind === 'barbarian-camp') return 'pradera'
  return 'reino'
}

// Donde esta el heroe en un mapa que la pagina sabe armar en 3D.
function worldOf(location) {
  const at = { x: Math.floor(Number(location.x) || 0), y: Math.floor(Number(location.y) || 0) }
  if (location.kind === 'boss') return { map: 'boss', ...at }
  // Capitulo Cero: el continente por partes y los siete pisos de babel
  // (scripts/chapter-zero/hiperborea-3d.js los arma).
  if (location.kind === 'hyperborea') return { map: 'hyperborea', ...at }
  if (location.kind === 'babel') {
    const floor = Math.min(BABEL.floors, Math.max(1, Math.floor(Number(location.floor) || 1)))
    return { map: 'babel-' + floor, ...at }
  }
  if (location.kind === 'map' && WORLD_MAPS.includes(location.mapId)) {
    return { map: location.mapId, ...at }
  }
  return null
}

function wearing(worn = {}, forge = null) {
  const equipped = {}
  for (const name of SLOTS) equipped[name] = item(worn[name], forge)
  return equipped
}

// Un guardado (lib/saves.js) tal como lo describe la pagina.
function describe(slot, data) {
  const player = data.player || {}
  const summary = data.summary || {}
  const boss = data.worldBossState
  return {
    slot,
    savedAt: data.savedAt || null,
    name: String(data.name || 'viajero'),
    level: Math.max(1, Math.floor(Number(summary.level) || 1)),
    place: String(summary.place || ''),
    scene: sceneOf(data.location || {}),
    world: worldOf(data.location || {}),
    boss: boss ? { hp: Number(boss.hp) || 0, defeated: !!boss.defeated } : null,
    equipped: wearing(player.equipped, player.forge),
    bag: (Array.isArray(player.items) ? player.items : [])
      .map((id) => item(id, player.forge))
      .filter(Boolean),
    gold: Math.max(0, Math.floor(Number(player.gold) || 0))
  }
}

// La ubicacion de un juego en marcha, como la escribe saveState() pero sin
// serializar el campo: la pagina la pide en cada cuadro.
function locationOf(runa) {
  const field = runa.field
  if (field) {
    const at = { x: field.player.x, y: field.player.y }
    if (field.mode === 'boss') return { kind: 'boss', ...at }
    if (field.mode === 'hyperborea') return { kind: 'hyperborea', ...at }
    if (field.mode === 'babel') return { kind: 'babel', floor: field.floor, ...at }
    if (field.mode === 'dungeon') return { kind: 'dungeon', ...at }
    if (field.mode === 'barbarian-camp') return { kind: 'barbarian-camp', ...at }
    // El espejo de la terminal lo muestra en texto; la partida de la pagina, en 3D
    // (live(), docs/sur.md).
    if (field.mode === 'sur') return { kind: 'sur', ...at }
    if (field.mode === 'norte') return { kind: 'norte', place: field.place, ...at }
    return { kind: 'field', ...at }
  }
  const walker = runa.walker
  return { kind: 'map', mapId: walker.mapId, x: walker.x, y: walker.y }
}

// Lo que tapa el mapa con una pantalla del juego: el inventario, una tienda, el
// ranking, la wallet, los controles, las habilidades o un desafio que llega. La pagina la muestra
// entera. El desafio que uno mando no tapa nada: se sigue caminando.
/** El capitulo aparte que se esta jugando (docs/sur.md, docs/norte.md), o null. */
function chapterOf(runa) {
  return sur.view(runa) || norte.view(runa)
}

function overlayOf(runa) {
  if (runa.title) return 'title'
  if (runa.controlsOpen) return 'controls'
  if (runa.inventoryOpen) return 'inventory'
  if (runa.walletOpen) return 'wallet'
  if (runa.rankingOpen) return 'ranking'
  // Las habilidades (tecla C): la pagina las muestra en su panel (habilidades.js).
  if (runa.skillsOpen) return 'skills'
  // De donde sale el relato de un capitulo aparte: la pantalla de texto del juego.
  if (runa.surPage || runa.nortePage) return 'source'
  // El grupo (tecla U, lib/party.js): la pagina lo muestra en su panel (grupo.js).
  if (runa.partyOpen) return 'party'
  // La charla (lib/game.js openTalk): la caja de dialogo de la pagina muestra `talk`.
  // Detras puede estar la tienda de quien habla, que vuelve al terminar.
  if (runa.talk) return 'talk'
  // La herreria de Sira o Theryn (lib/forge.js): la pagina muestra la pantalla
  // de texto del juego, con los botones de `smithy` en live().
  if (runa.smithy) return 'smithy'
  if (runa.shop) return 'shop'
  // La lista de piedras de viaje: la pagina la muestra en su mapa (atlas.js).
  if (runa.travelOpen) return 'travel'
  if (runa.duelInvite && runa.duelInvite.direction === 'in') return 'duel'
  return null
}

// Lo que hay al lado para la tecla E, como lo decide reach() en game.js: una
// salida, un NPC, el ranking, una piedra de viaje y, si no, otro jugador para
// desafiar. En la pradera solo la piedra de viaje (sin una guia ni un aventurero
// parado al lado: E le habla a esa persona).
function nearOf(runa) {
  if (runa.title || (runa.duel && runa.duel.active)) return null
  const waystone = () => {
    const stone = typeof runa.nearbyWaystone === 'function' ? runa.nearbyWaystone() : null
    return stone ? { kind: 'waystone', id: stone.id, name: stone.name } : null
  }
  const field = runa.field
  if (field) {
    const chapter = chapterOf(runa)
    if (chapter) return chapter.near && { ...chapter.near, name: chapter.near.text }
    // Hiperborea habla y viaja como la pradera (lib/chapter-zero, `interactive`).
    const open = field.mode === 'field' || field.mode === 'hyperborea'
    if (!open || field.combat || !field.player) return null
    const { x, y } = field.player
    const near = typeof field.personNear === 'function' && field.personNear(x, y)
    // Un aventurero que pasa no le gana a la piedra (game.js, la tecla E).
    return near && !near.passing ? null : waystone()
  }
  const action = runa.walker.action()
  if (action) return { kind: action.kind, to: action.to || null, shop: action.shop || null }
  const { npc, landmark, waystone: stone, peer } = runa.reach()
  // Sira y Theryn abren la herreria con E (lib/forge.js).
  if (npc && npc.action && npc.action.kind === 'smithy') {
    return { kind: 'smithy', name: npc.name, role: npc.role || '', tier: npc.action.tier || 3 }
  }
  if (npc) return { kind: 'npc', name: npc.name, role: npc.role || '' }
  if (landmark) return { kind: 'ranking', name: landmark.name }
  if (stone) return waystone()
  if (peer) return { kind: 'player', id: peer.id, name: peer.name }
  return null
}

// Donde anda cada vecino del pueblo en este momento (lib/paseos.js), o cada uno de
// los que andan por la pradera (lib/patrullas.js): la celda con decimales, hacia
// donde mira, que hace y lo que dice. Los que atienden van en su puesto (`strolls`
// false): ahi la pagina los mueve un poco sola.
function folkOf(runa) {
  if (runa.title) return null
  if (runa.field) return meadowFolk(runa.field)
  if (typeof runa.residents !== 'function') return null
  return runa.residents().map(folkEntry)
}

function folkEntry(npc) {
  return {
    id: npc.id,
    name: npc.name,
    x: npc.at ? npc.at.x : npc.x,
    y: npc.at ? npc.at.y : npc.y,
    strolls: !!npc.at,
    yaw: typeof npc.yaw === 'number' ? npc.yaw : null,
    act: npc.act || 'idle',
    speed: npc.speed || 0,
    held: !!npc.held,
    with: npc.with || null,
    say: npc.say ? { key: npc.say.key, text: [npc.say.en, npc.say.es] } : null
  }
}

// La gente de la pradera, o null en un campo sin aventureros. Se mueven con el
// reloj del campo (`stepped`: 15 pasos por segundo, la pagina los suaviza) y
// `fight` cuenta su pelea: el monstruo, si pega de lejos y cuantos golpes van.
// La usa tambien el recorrido, que tiene un campo sin partida.
function meadowFolk(field) {
  if (!field || !field.patrols) return null
  return field.patrols.people().map((one) => ({
    ...folkEntry(one),
    stepped: !!one.at,
    craft: one.craft || null,
    fight: one.fight || null
  }))
}

// Con quien habla E (o Enter) en la pradera o en Hiperborea: { id, name, kind },
// una guia o un aventurero, o null. nearOf no la cuenta: la ayuda la nombra aparte.
function personOf(runa) {
  const one = typeof runa.fieldPerson === 'function' ? runa.fieldPerson() : null
  return one ? { id: one.id, name: one.name, kind: one.kind || 'guide' } : null
}

// El grupo (lib/party.js) para la pagina: `ally`, el companero con la vida de ahora;
// `beside`, si va al lado del heroe (no entra al Coliseo ni a las ruinas del Coloso);
// `hire`, con quien se puede contratar aca (el posadero avisa a cualquiera: `id`
// null; en la pradera, el que esta al lado) y `said`, lo ultimo que dijo el que se
// contrato o se fue, con `n` para saber si es nuevo.
function partyOf(runa) {
  if (runa.title || typeof runa.partySpot !== 'function') return null
  const spot = runa.partySpot()
  const ally = runa.allySheet()
  return {
    ally: ally ? { ...ally } : null,
    beside: !!runa.companion(),
    hire: spot
      ? {
          kind: spot.kind,
          name: spot.name,
          id: spot.kind === 'field' ? spot.ids[0] : null,
          busy: spot.busy
        }
      : null,
    said: runa.partySaid ? { ...runa.partySaid } : null
  }
}

// El companero en la pelea (L9, World.join), o null: su vida, su recarga y donde
// esta parado en la linea de la pelea.
function allyOf(world) {
  const { ally } = world
  if (!ally) return null
  const own = ally.derive(ally.held)
  const weapon = ally.held.find((one) => one.kind === 'weapon')
  return {
    id: ally.id,
    name: ally.name,
    hp: Math.max(0, Math.ceil(ally.hp)),
    maxhp: ally.base.hp,
    cd: Math.max(0, Math.floor(ally.cooldownLeft)),
    cdMax: own.cooldown,
    reach: own.reach,
    dist: Math.round(Math.abs(world.foe.x - ally.x) * 100) / 100,
    weapon: weapon ? weapon.id : null
  }
}

// El duelo en curso como lo cuenta DuelCombat: los dos combatientes en celdas
// del Coliseo, con su vida, alcance y recarga. En red lo ordena el host, asi
// que la pagina dibuja lo que paso y nunca lo que va a pasar.
function arenaOf(runa) {
  if (!runa.duel || !runa.duel.active || !runa.duelCombat) return null
  const snap = runa.duelCombat.snapshot(runa.duel.self)
  const fighter = (f) => ({
    id: f.id,
    name: runa.duelName(f.id),
    x: f.x,
    y: f.y,
    hp: f.hp,
    maxHp: f.maxHp,
    reach: f.reach,
    cooldown: f.cooldown,
    cooldownLeft: f.cooldownLeft,
    swinging: f.swinging,
    // L7: los ticks que le faltan al golpe que esta preparando (0 si ninguno).
    winding: f.winding || 0,
    // El arma que lleva (su id), para verla en la mano y elegir su golpe.
    weapon: f.weapon || null
  })
  const network = runa.duelNetwork
  const rival = fighter(snap.rival)
  rival.look = lookOf(runa, rival.id)
  rival.cuerpo = cuerpoOf(runa, rival.id)
  return {
    tick: snap.tick,
    distance: snap.distance,
    // Las celdas entre los dos que no cuentan en la distancia (los cuerpos): la
    // pagina dibuja el alcance desde la celda del heroe.
    gap: DUEL_BODY_GAP,
    // L7: los ticks de carga de cada golpe que acordaron los dos (0 = al toque).
    windup: runa.duelCombat.windup || 0,
    self: fighter(snap.self),
    rival,
    online: !!network,
    host: !!(network && runa.presence && network.hostId === runa.presence.id)
  }
}

// Los otros jugadores de la sala parados en el mismo mapa: en la ciudad, como
// los dibuja la terminal; afuera, los de la misma region (la pradera, un piso
// de la cripta, un campamento, las ruinas). `map` es el id del mapa 3D (el de
// regionOf) y `pose` la pose opcional para dibujarlos suave (net.cleanPose).
// Solo se desafia en la ciudad (challenge). El rival de un duelo no va aca: va
// en arena, que es la que manda.
function playersOf(runa, arena) {
  if (runa.title) return []
  const rival = arena ? arena.rival.id : null
  const map = regionOf(runa)
  const list = runa.field
    ? runa.others().filter((peer) => regionOfMapId(peer.mapId) === map)
    : runa.others(runa.walker.mapId)
  return list
    .filter((peer) => peer.id && peer.id !== rival)
    .map(({ id, name, x, y, level, pose, look, cuerpo }) => ({
      id,
      name,
      x,
      y,
      level,
      map,
      challenge: !runa.field,
      pose: pose && typeof pose === 'object' ? { ...pose } : {},
      // Los cosmeticos que lleva (ids de lib/cosmeticos.js, ya saneados).
      look: look && typeof look === 'object' ? { ...look } : {},
      // El cuerpo que eligio (el texto de lib/cuerpos.js).
      cuerpo
    }))
}

// El look de un jugador de la sala por su id (el rival del duelo sale de la
// arena, no de playersOf, pero su look es el de la presencia). {} si no esta.
function lookOf(runa, id) {
  if (!id || !runa.presence) return {}
  const peer = runa.others().find((one) => one.id === id)
  return peer && peer.look ? { ...peer.look } : {}
}

// Y su cuerpo (lib/cuerpos.js), con la misma vuelta. El de siempre si no esta.
function cuerpoOf(runa, id) {
  const peer = id && runa.presence ? runa.others().find((one) => one.id === id) : null
  return validarCuerpo(peer && peer.cuerpo)
}

// El desafio que llega trae el arma del rival con lo forjado (docs/forja.md):
// `gear` es "espada +3 rapida", o '' si no anuncia arma.
function inviteOf(runa) {
  const invite = runa.duelInvite
  if (!invite) return null
  return {
    direction: invite.direction,
    name: invite.name,
    gear: gearOf(invite.stats),
    // La apuesta (lib/stake.js): el monto, si este lado puede firmarla y en que
    // paso van los depositos ('' antes de aceptar).
    bet: invite.bet
      ? {
          stake: invite.bet.stake,
          ready: runa.bets.canBet,
          step: (invite.deal && invite.deal.step) || ''
        }
      : null
  }
}

function gearOf(stats) {
  const ids = (stats && Array.isArray(stats.items) && stats.items) || []
  const id = ids.find((one) => items[one] && items[one].kind === 'weapon')
  return id ? forgeLabel(items[id].name, stats.forge && stats.forge[id]) : ''
}

// La herreria abierta, para los botones del telefono: la pestana, si el item
// elegido se puede trabajar ahi y el temple que propone. Null si esta cerrada.
function smithyOf(runa) {
  if (!runa.smithy || typeof runa.smithyModel !== 'function') return null
  const model = runa.smithyModel()
  const pick = model.pick
  let ok = false
  if (pick && model.tab === 'mejorar') ok = pick.upgrade.ok
  else if (pick && model.tab === 'templar') ok = pick.temper.ok
  else if (pick) ok = pick.salvage.ok
  const out = {
    smith: model.smith,
    tier: model.tier,
    tab: model.tab,
    rows: model.rows.length,
    ok,
    weapon: !!(pick && pick.temper.weapon),
    temper: pick ? pick.temper.choice : '',
    confirm: !!(pick && pick.salvage.confirm)
  }
  out.buttons = smithyButtons(out)
  return out
}

// Los botones del telefono con la herreria abierta: el grande hace lo de la
// pestana (apagado si no se puede) y T cambia el temple propuesto, solo en
// templar y con un arma elegida. Los textos van [ingles, espanol]; la pagina
// elige con L(). El pad cambia de pestana y de item.
function smithyButtons(smithy) {
  if (!smithy) return null
  const work = {
    mejorar: ['hammer', 'Upgrade', 'Mejorar'],
    templar: ['hammer', 'Temper', 'Templar'],
    desguazar: [
      'x',
      smithy.confirm ? 'Confirm' : 'Scrap',
      smithy.confirm ? 'Confirmar' : 'Desguazar'
    ]
  }[smithy.tab] || ['check', 'OK', 'OK']
  return {
    enter: {
      icon: work[0],
      label: [work[1], work[2]],
      hot: !!smithy.ok,
      dim: !smithy.ok,
      tone: smithy.tab === 'desguazar' ? 'stop' : ''
    },
    t:
      smithy.tab === 'templar' && smithy.weapon
        ? { icon: 'rune', label: ['Other', 'Otro temple'] }
        : null
  }
}

// Los monstruos vivos de un campo (la pradera, la cripta, un campamento) y sus
// guias, para dibujarlos en 3D: donde esta cada uno y que es.
// Las criaturas de un campo del Capitulo Cero, con vuelo, guardian y pelea.
function actorsOf(field) {
  const fighting = field.combat && field.combat.foe
  return field.foes
    .filter((foe) => !foe.dead)
    .map((foe) => {
      const def = foes[foe.kind] || {}
      return {
        id: String(foe.id),
        kind: foe.kind,
        name: def.name || foe.kind,
        x: foe.x,
        y: foe.y,
        flying: !!def.flying,
        guardian: !!def.guardian,
        fighting: foe === fighting
      }
    })
}

function foesOf(field) {
  if (!field || !Array.isArray(field.foes)) return null
  const list = []
  for (const foe of field.foes) {
    if (foe.dead) continue
    const def = foes[foe.kind] || {}
    const one = { id: foe.id, kind: foe.kind, name: def.name || foe.kind, x: foe.x, y: foe.y }
    // El aventurero que lo esta peleando (lib/patrullas.js): no es del heroe.
    if (foe.taken) one.taken = foe.taken
    list.push(one)
  }
  return list
}

// Los ticks que resuelve cada ataque con el turno fijo: el COMBAT_TURN_TICKS de
// lib/game.js (una prueba los compara; game.js no se carga aca porque el visor
// lee este archivo en Node). Con el turno hasta el proximo golpe (L3,
// COMBAT_RULES.turnUntilBlow) un ataque resuelve hasta turnLimit() ticks.
const COMBAT_TURN = 6

// Los ticks por segundo de la pelea del campo (lib/world.js TPS): la pagina
// reproduce cada turno a este ritmo, con la barra de carga llenandose.
const FIGHT_TPS = 30

// Lo que dura un tick del juego en milisegundos: el TICK_MS de lib/game.js (una
// prueba los compara, igual que COMBAT_TURN).
const TICK = 1000 / 15

// Las celdas que de verdad recorre el golpe marcado y las que ya queman. Las
// marcas del Coloso son solo muestras (una cada dos celdas) y el poder pega a
// una celda de distancia, asi que se copia el Coloso sin tocarlo, se suelta el
// golpe en la copia y se avanzan sus poderes hasta que se apagan: "path" es lo
// que recorre el golpe nuevo y "burnt" lo que recorren los poderes que ya
// estaban sueltos.
function strikeZone(boss, action, now, total) {
  const sim = Object.assign(Object.create(Object.getPrototypeOf(boss)), boss, {
    hazards: (boss.hazards || []).map((hazard) => ({ ...hazard }))
  })
  const key = (x, y) => x + ',' + y
  const path = new Set()
  const burnt = new Set()
  const fresh = new Set()
  const record = () => {
    for (const hazard of sim.hazards) {
      const cell = key(Math.round(hazard.x), Math.round(hazard.y))
      if (fresh.has(hazard)) path.add(cell)
      else burnt.add(cell)
    }
  }
  const fire = action.startedAt + total
  record()
  for (let t = Math.min(now, fire); t <= fire + 400; t++) {
    if (t === fire) {
      const before = new Set(sim.hazards)
      sim.release(action.attack, action.target, t)
      for (const hazard of sim.hazards) if (!before.has(hazard)) fresh.add(hazard)
      record()
    }
    sim.moveHazards(t)
    record()
    if (t >= fire && !sim.hazards.length) break
  }
  return { path, burnt }
}

// La ayuda para esquivar al Coloso, solo para la vista (no cambia reglas):
// cuanto lleva cargado el golpe que marco (en ticks y en milisegundos), las
// celdas que recorre el golpe ("path", para pintar el piso entero y no solo las
// marcas) y, si el heroe esta donde lo alcanza un poder (en el recorrido o a una
// celda, como mide touch() en lib/world-boss-event.js), la celda mas cercana
// fuera de ese alcance. Tambien tiene que estar dentro del mapa y fuera del
// cuerpo del Coloso; se camina en ocho direcciones, asi que "cerca" son los
// pasos (y a igual pasos, la recta).
function bossDodge(field) {
  const boss = field && field.mode === 'boss' ? field.boss : null
  const action = boss && boss.action
  if (!action) return null
  // La carga de verdad (L6): la del telegraph del ataque, no solo sus cuadros.
  const total =
    typeof boss.windupOf === 'function'
      ? boss.windupOf(action.attack)
      : Math.max(1, ((action.attack && action.attack.frames) || ['idle']).length) * FRAME_TICKS
  const done = Math.max(0, Math.min(total, field.time - action.startedAt))
  const key = (x, y) => x + ',' + y
  const { path, burnt } = strikeZone(boss, action, field.time, total)
  const reach = new Set()
  for (const cells of [path, burnt]) {
    for (const cell of cells) {
      const [x, y] = cell.split(',').map(Number)
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) reach.add(key(x + dx, y + dy))
      }
    }
  }
  const hx = field.player.x
  const hy = field.player.y
  const danger = reach.has(key(hx, hy))
  let safe = null
  if (danger) {
    const free = (x, y) =>
      x >= 0 &&
      y >= 0 &&
      x < field.width &&
      y < field.height &&
      !reach.has(key(x, y)) &&
      !boss.occupies(x, y)
    const far = Math.max(field.width, field.height)
    for (let r = 1; r <= far && !safe; r++) {
      let best = Infinity
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
          const d = dx * dx + dy * dy
          if (d < best && free(hx + dx, hy + dy)) {
            best = d
            safe = { x: hx + dx, y: hy + dy }
          }
        }
      }
    }
  }
  return {
    // Que golpe es (lib/world-boss.js): la vista elige con eso la animacion.
    attack: (action.attack && action.attack.id) || null,
    done,
    total,
    leftMs: Math.round((total - done) * TICK),
    totalMs: Math.round(total * TICK),
    path: [...path].map((cell) => {
      const [x, y] = cell.split(',').map(Number)
      return { x, y }
    }),
    danger,
    safe
  }
}

// La pelea en curso, para animarla: contra quien, la vida de los dos, el arma en
// la mano (la elige el guion entre golpe y golpe) y las ultimas lineas de la
// pelea con su tick y, con L1, con lo que paso como dato (type, by, amount).
// Cada ataque resuelve varios ticks de una vez: hasta el proximo golpe si
// untilBlow (L3), con turn como tope, o turn ticks fijos. Para leer el turno
// (tripo-combate.mjs readout): la recarga de los dos (ticks que faltan y el
// total), la distancia, el alcance y la velocidad de cada uno, si el heroe esta
// en pleno golpe, las pociones que le quedan, lo que pega el monstruo (foeHit,
// para contar sus golpes cuando una pocion los tapa) y las acciones que acepta
// el juego (potion, guard, retreat).
function fightOf(field) {
  const combat = field && field.combat
  const world = combat && combat.world
  if (!world) return null
  const held = world.held.left
  const mine = world.hero.derive(Object.values(world.held))
  const theirs = world.foe.derive([])
  const count = (value) => Math.max(0, Math.floor(Number(value) || 0))
  const rules = world.rules || COMBAT_RULES
  return {
    turn: rules.turnUntilBlow ? turnLimit(rules) : COMBAT_TURN,
    untilBlow: !!rules.turnUntilBlow,
    tps: FIGHT_TPS,
    actions: {
      potion: !!rules.manualPotion,
      guard: !!rules.guard,
      retreat: !!rules.retreat
    },
    heroCd: count(world.hero.cooldownLeft),
    heroCdMax: mine.cooldown,
    foeCd: count(world.foe.cooldownLeft),
    foeCdMax: theirs.cooldown,
    foeHit: Math.max(1, theirs.atk - mine.defense),
    dist: Math.round(Math.abs(world.foe.x - world.hero.x) * 100) / 100,
    reach: mine.reach,
    foeReach: theirs.reach,
    speed: mine.speed,
    foeSpeed: theirs.speed,
    swinging: count(world.hero.swinging),
    potions: count(world.potions),
    id: combat.foe.id,
    kind: combat.foe.kind,
    tick: world.tick,
    // Las lineas del registro hasta ahora (L1): las de un turno son las de n mayor.
    logged: world.logged || 0,
    over: world.over || null,
    hp: Math.max(0, Math.ceil(Number(world.hero.hp) || 0)),
    maxhp: world.hero.base.hp,
    foeHp: Math.max(0, Math.ceil(Number(world.foe.hp) || 0)),
    foeMaxhp: world.foe.base.hp,
    weapon: held && held.kind === 'weapon' ? held.id : null,
    // L9: el companero y para quien va el proximo golpe del monstruo.
    ally: allyOf(world),
    target: typeof world.target === 'function' ? world.target() : 'hero',
    log: world.log.slice(-12).map((entry) => ({ ...entry }))
  }
}

// --- El atlas: la region, los portones entre regiones y el objetivo ----------
//
// Las regiones son los mapas que la pagina arma en 3D, con el mismo id: los
// mapas fijos (city, nox, castle, coliseum, dungeon = las ruinas bajo el
// castillo), la pradera ('field'), cada piso de la cripta ('crypt-1'..) y cada
// campamento ('camp:<id>'), y las ruinas del Coloso ('boss').

// La region donde esta el heroe.
function regionOf(runa) {
  const field = runa.field
  if (field) {
    if (field.mode === 'dungeon') return 'crypt-' + (Math.floor(Number(field.floor)) || 1)
    if (field.mode === 'barbarian-camp' && field.camp) return 'camp:' + field.camp.id
    if (field.mode === 'boss') return 'boss'
    if (field.mode === 'hyperborea') return 'hyperborea'
    if (field.mode === 'sur') return 'sur'
    if (field.mode === 'norte') return 'norte-' + field.place
    if (field.mode === 'babel') return 'babel-' + (Math.floor(Number(field.floor)) || 1)
    return 'field'
  }
  return runa.walker ? runa.walker.mapId : null
}

// La region del mapa que anuncia otro jugador (lib/game.js awayMapId):
// 'crypt2' es 'crypt-2' y 'camp-x' es 'camp:x'.
function regionOfMapId(mapId) {
  const id = String(mapId || '')
  const crypt = /^crypt(\d+)$/.exec(id)
  if (crypt) return 'crypt-' + crypt[1]
  const babel = /^babel(\d+)$/.exec(id)
  if (babel) return 'babel-' + babel[1]
  if (id.startsWith('camp-') && id.length > 5) return 'camp:' + id.slice(5)
  return id || null
}

// Adonde lleva un porton de un mapa fijo. Volver de las ruinas deja en el
// castillo y salir del castillo, en la ciudad (game.js enter, 'travel').
function travelTo(enter) {
  if (enter.returnTo === 'dungeon') return 'castle'
  if (enter.returnTo === 'castle') return 'city'
  return enter.to
}

// Los portones de cada region: { region: [{ to, x, y }] }, en celdas de esa
// region. Sale del juego: los mapas fijos de lib/map.js, la pradera de un Field
// (su porton de RUNA, el de NOX, la cripta, el portal y los campamentos), las
// escaleras de cada piso, la salida de cada campamento y el portal del Coloso.
let gates = null
function gateGraph() {
  if (gates) return gates
  const graph = {}
  const add = (from, to, at) => {
    if (!at || !to) return
    if (!graph[from]) graph[from] = []
    graph[from].push({ to, x: at.x, y: at.y })
  }
  for (const map of Object.values(MAPS)) {
    // MAPS.field es el campo viejo de la terminal: la pradera es un Field.
    if (map.id === 'field') continue
    map.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const tile = TILES[row[x]]
        const enter = tile && tile.enter
        if (enter && enter.kind === 'travel') add(map.id, travelTo(enter), { x, y })
      }
    })
  }
  const meadow = new Field({ seed: 1 })
  add('field', 'city', meadow.gate)
  add('field', 'nox', meadow.noxGate)
  add('field', 'crypt-1', meadow.dungeonEntrance)
  add('field', 'boss', meadow.worldBossPortal)
  for (const camp of BARBARIAN_SETTLEMENTS) {
    add('field', 'camp:' + camp.id, camp)
    add('camp:' + camp.id, 'field', campRows(camp.id).exit)
  }
  for (let floor = 1; floor <= DUNGEON.floors; floor++) {
    const plan = floorRows(floor)
    add('crypt-' + floor, floor === 1 ? 'field' : 'crypt-' + (floor - 1), plan.up)
    if (plan.down) add('crypt-' + floor, 'crypt-' + (floor + 1), plan.down)
  }
  const ruins = volcanicRows(BOSS_ZONE.width, BOSS_ZONE.height)
  add('boss', 'field', ruins.portal)
  // Capitulo Cero: la puerta boreal, la torre y sus pisos.
  add('boss', 'hyperborea', ruins.boreal)
  add('hyperborea', 'boss', ARRIVAL)
  add('hyperborea', 'babel-1', TOWER_DOOR)
  for (let floor = 1; floor <= BABEL.floors; floor++) {
    const plan = floorPlan(floor)
    add('babel-' + floor, floor === 1 ? 'hyperborea' : 'babel-' + (floor - 1), plan.down)
    if (plan.up) add('babel-' + floor, 'babel-' + (floor + 1), plan.up)
  }
  gates = graph
  return graph
}

// El camino de una region a otra, por anchura sobre los portones: la lista de
// portones a cruzar, [{ region, to, x, y }], el primero en `from`. [] si ya
// esta ahi y null si no hay camino. Si hay dos portones al mismo lado, el
// primero es el mas cercano a `at` (la celda del heroe).
function routeTo(from, to, at = null) {
  if (!from || !to) return null
  if (from === to) return []
  const graph = gateGraph()
  const back = new Map([[from, null]])
  const queue = [from]
  while (queue.length && !back.has(to)) {
    const region = queue.shift()
    for (const gate of graph[region] || []) {
      if (back.has(gate.to)) continue
      back.set(gate.to, region)
      queue.push(gate.to)
    }
  }
  if (!back.has(to)) return null
  const path = [to]
  while (back.get(path[0]) !== null) path.unshift(back.get(path[0]))
  const hops = []
  for (let i = 0; i < path.length - 1; i++) {
    const options = graph[path[i]].filter((gate) => gate.to === path[i + 1])
    let best = options[0]
    if (i === 0 && at) {
      const far = (gate) => Math.abs(gate.x - at.x) + Math.abs(gate.y - at.y)
      for (const gate of options) if (far(gate) < far(best)) best = gate
    }
    hops.push({ region: path[i], to: best.to, x: best.x, y: best.y })
  }
  return hops
}

// Los tres campamentos con su celda en la pradera y si ya quedaron despejados.
function campsOf(runa) {
  const state = runa.barbarianState
  const cleared = new Set((state && Array.isArray(state.cleared) ? state.cleared : []).map(String))
  // El campamento abierto sin nadie en pie ya cuenta, antes de salir por la U.
  const field = runa.field
  if (field && field.mode === 'barbarian-camp' && field.camp && Array.isArray(field.foes)) {
    if (field.foes.every((foe) => foe.dead)) cleared.add(field.camp.id)
  }
  return BARBARIAN_SETTLEMENTS.map((camp) => ({
    id: camp.id,
    name: camp.name,
    x: camp.x,
    y: camp.y,
    cleared: cleared.has(camp.id)
  }))
}

// Adonde manda el capitulo de la historia (st.story): { kind, region, x, y }.
// Con el capitulo por entregar o por cobrar, el rey en el castillo. Despues: el
// anillo de los mosquitos alrededor del porton de RUNA (radius en celdas
// visuales, como zoneAt), el campamento sin despejar mas cercano o el portal
// del Coloso (adentro de las ruinas, el Coloso). null sin nada que hacer.
// `at` es la celda del heroe en `here`; `boss`, donde esta el Coloso.
function storyTarget(story, here, camps = [], at = null, boss = null) {
  if (!story || story.status === 'done') return null
  if (story.status !== 'active') {
    const giver = story.giver || { map: 'castle', x: 56, y: 13 }
    return { kind: 'giver', region: giver.map, x: giver.x, y: giver.y }
  }
  const meadow = gateGraph().field
  const gateTo = (to) => meadow.find((gate) => gate.to === to)
  if (story.id === 'king_trial') {
    const gate = gateTo('city')
    return { kind: 'ring', region: 'field', x: gate.x, y: gate.y, radius: zones[0].until }
  }
  if (story.id === 'barbarian_raid') {
    const open = camps.filter((camp) => !camp.cleared)
    const inside = open.find((camp) => 'camp:' + camp.id === here)
    if (inside) return { kind: 'camp', region: here, id: inside.id, x: null, y: null }
    if (!open.length) return null
    // Desde una capital se mide desde su porton a la pradera: NOX sale por el este.
    const from = here === 'field' && at ? at : gateTo(here === 'nox' ? 'nox' : 'city')
    const far = (camp) => vdist(camp.x, camp.y, from.x, from.y)
    let best = open[0]
    for (const camp of open) if (far(camp) < far(best)) best = camp
    return { kind: 'camp', region: 'field', id: best.id, x: best.x, y: best.y }
  }
  if (story.id === 'colossus_awakening') {
    if (here === 'boss') {
      return { kind: 'boss', region: 'boss', x: boss ? boss.x : null, y: boss ? boss.y : null }
    }
    const portal = gateTo('boss')
    return { kind: 'portal', region: 'field', x: portal.x, y: portal.y }
  }
  return null
}

// Cuantos otros jugadores de la sala hay en cada region (la presencia de
// lib/net.js, ya limpiada por runa.others).
function playersByRegion(runa) {
  const counts = {}
  if (typeof runa.others !== 'function') return counts
  for (const peer of runa.others()) {
    const region = regionOfMapId(peer.mapId)
    if (region) counts[region] = (counts[region] || 0) + 1
  }
  return counts
}

// Las medidas de cada region que tiene piedras de viaje, para ubicarlas en la
// pestana Reino (u, v de 0 a 1 dentro de su caja).
function regionSize(region) {
  if (region === 'field') return { width: FIELD.width, height: FIELD.height }
  if (region === 'hyperborea') return { width: HYPERBOREA.width, height: HYPERBOREA.height }
  const map = MAPS[region]
  return map ? { width: map.width, height: map.height } : { width: 1, height: 1 }
}

// Las regiones con niebla que dibuja la pestana Reino: la pradera, los pisos de
// la cripta y los campamentos (lib/discovery.js fogged).
const FOGGY = [
  'field',
  ...Array.from({ length: DUNGEON.floors }, (_, i) => 'crypt-' + (i + 1)),
  ...BARBARIAN_SETTLEMENTS.map((camp) => 'camp:' + camp.id)
].filter(fogged)

// Lo descubierto, armado una vez por revision del atlas (lib/discovery.js): la
// pagina lo pide en cada cuadro y la niebla solo cambia al caminar.
const discoveredCache = new WeakMap()
function discoveredOf(atlas) {
  if (!atlas) {
    return { revision: 0, block: BLOCK, blocks: BLOCKS, waystones: [], fog: {}, foggy: FOGGY }
  }
  const cached = discoveredCache.get(atlas)
  if (cached && cached.revision === atlas.revision) return cached
  const saved = atlas.toJSON()
  const value = {
    revision: atlas.revision,
    block: BLOCK,
    // Las regiones con otro tamano de bloque (Hiperborea: 32).
    blocks: BLOCKS,
    waystones: saved.waystones,
    fog: saved.fog,
    foggy: FOGGY
  }
  discoveredCache.set(atlas, value)
  return value
}

// Las piedras de viaje para la pagina: donde esta cada una (celda y u, v en su
// region), si ya se descubrio y si el heroe esta parado en ella.
function waystonesOf(runa, known) {
  const here = typeof runa.nearbyWaystone === 'function' ? runa.nearbyWaystone() : null
  return WAYSTONES.map((stone) => {
    const size = regionSize(stone.region)
    return {
      id: stone.id,
      name: stone.name,
      region: stone.region,
      x: stone.x,
      y: stone.y,
      u: (stone.x + 0.5) / size.width,
      v: (stone.y + 0.5) / size.height,
      known: known.includes(stone.id),
      here: !!here && here.id === stone.id
    }
  })
}

// El atlas de un juego en marcha, para el minimapa y el mapa de la pagina: la
// region, los campamentos, el objetivo de la historia y el camino hasta el, lo
// descubierto (piedras de viaje y niebla) y si se puede viajar desde aca.
function atlasOf(runa, story = runa.storySummary()) {
  if (runa.title) return null
  const region = regionOf(runa)
  const location = locationOf(runa)
  const at = { x: location.x, y: location.y }
  const field = runa.field
  const boss = field && field.mode === 'boss' && field.boss ? field.boss : null
  const camps = campsOf(runa)
  const chapter = chapterOf(runa)
  const target = chapter
    ? chapter.target && { kind: 'chapter', region, ...chapter.target }
    : storyTarget(story, region, camps, at, boss)
  const graph = gateGraph()
  const atlas = runa.player && runa.player.atlas
  const discovered = discoveredOf(atlas)
  const blocked = typeof runa.travelBlocked === 'function' ? runa.travelBlocked() : null
  return {
    region,
    camps,
    target,
    route: target ? routeTo(region, target.region, at) : null,
    // Los portones de esta region y todos los del reino (fijos, para la pestana
    // del reino): { from, to, x, y } con la celda en `from`.
    exits: graph[region] || [],
    links: linksOf(graph),
    players: playersByRegion(runa),
    discovered,
    // La niebla de esta region ('' si nunca se entro), o null si no tiene.
    fog: fogged(region) ? { code: discovered.fog[region] || '' } : null,
    waystones: waystonesOf(runa, discovered.waystones),
    // La lista de piedras abierta en el juego (M o E) y por que no se puede
    // viajar desde aca (el texto en castellano: la pagina lo traduce).
    travel: {
      open: !!runa.travelOpen,
      blocked: blocked ? blocked.reason : null,
      text: blocked ? blocked.text : '',
      fee: TRAVEL_FEE
    }
  }
}

let links = null
function linksOf(graph) {
  if (!links) {
    links = []
    for (const [from, list] of Object.entries(graph)) {
      for (const gate of list) links.push({ from, ...gate })
    }
  }
  return links
}

// Un juego en marcha (lib/game.js Runa) tal como lo describe la pagina.
function live(runa) {
  const sheet = runa.player.snapshot()
  const location = locationOf(runa)
  const field = runa.field
  const boss = field && field.mode === 'boss' && field.boss ? field.boss.snapshot() : null
  const fight = field && field.combat && field.combat.world
  const arena = arenaOf(runa)
  // La vida que se juega ahora: la de la pelea, la del duelo (que no toca la
  // de la ficha) o la de la ficha.
  let hp = sheet.hp
  let maxhp = sheet.maxhp
  if (fight) hp = Math.max(0, Math.ceil(Number(fight.hero.hp) || 0))
  else if (arena) {
    hp = arena.self.hp
    maxhp = arena.self.maxHp
  }
  const story = runa.title ? null : runa.storySummary()
  const chapter = chapterOf(runa)
  return {
    title: !!runa.title,
    naming: !!runa.naming,
    // El campo de la direccion de la wallet (V): ahi se escribe texto, como al
    // nombrar al heroe.
    walletEditing: !!runa.walletEditing,
    name: runa.name,
    realm: runa.realm,
    slot: runa.activeSlot,
    level: sheet.level,
    hp,
    maxhp,
    gold: sheet.gold,
    xp: sheet.xpinto,
    xpneed: sheet.xpneed,
    potions: sheet.potions,
    location,
    scene: sceneOf(location),
    world: chapter
      ? { map: chapter.map || 'sur', x: location.x, y: location.y }
      : worldOf(location),
    // Un capitulo aparte (docs/sur.md, docs/norte.md), o null.
    sur: chapter,
    field: field ? field.mode : null,
    combat: !!fight,
    duel: !!(runa.duel && runa.duel.active),
    overlay: overlayOf(runa),
    talk: typeof runa.talkModel === 'function' ? runa.talkModel() : null,
    near: nearOf(runa),
    person: personOf(runa),
    folk: folkOf(runa),
    party: partyOf(runa),
    boss: boss
      ? {
          hp: boss.hp,
          maxhp: boss.maxhp,
          phase: boss.phase,
          defeated: !!boss.defeated,
          active: !!boss.active,
          x: boss.x,
          y: boss.y,
          // Donde va a pegar y lo que ya quema: la vista 3D lo marca en el piso.
          telegraphs: boss.telegraphs.map(({ x, y }) => ({ x, y })),
          hazards: boss.hazards.map(({ x, y }) => ({ x, y })),
          // La carga del golpe marcado y hacia donde salir (bossDodge).
          dodge: bossDodge(field),
          // La recarga del arma del heroe contra el Coloso (L6), en ticks del
          // reloj del juego.
          strike: typeof field.strikeCharge === 'function' ? field.strikeCharge() : null
        }
      : null,
    equipped: wearing(sheet.equipped, sheet.forge),
    bag: sheet.items.map((id) => item(id, sheet.forge)).filter(Boolean),
    // Los materiales de la herreria (lib/forge.js), por id.
    mats: { ...(sheet.mats || {}) },
    smithy: smithyOf(runa),
    foes: foesOf(field),
    // Capitulo Cero: las criaturas despiertas con lo que la vista 3D necesita
    // para dibujarlas (scripts/chapter-zero/hiperborea-3d.js).
    actors: field && field.chapterZero ? actorsOf(field) : null,
    fight: fightOf(field),
    // El capitulo del modo historia, para un rastreador: titulo, objetivo,
    // progreso y a quien volver. Los textos van en castellano y la pagina los
    // traduce con tr(). Forma completa en docs/story.md.
    story,
    // El encargo aparte (la caceria de sir Cedric): { label, progress, count, ready }.
    quest: runa.title ? null : runa.questSummary(),
    // El minimapa y el mapa de la region (tripo-atlas.mjs).
    atlas: runa.title ? null : atlasOf(runa, story),
    arena,
    players: playersOf(runa, arena),
    // Lo que se puso el heroe propio (lib/cosmeticos.js), para dibujarlo.
    look: { ...(runa.look || {}) },
    // Y su cuerpo (lib/cuerpos.js).
    cuerpo: runa.cuerpo,
    invite: inviteOf(runa),
    pvp: { ...sheet.pvp },
    // L8: los puntos libres y las tres activas de la pelea en curso (o contra el
    // Coloso, o del duelo), como las dibuja la terminal (Runa.skillBar). En un
    // duelo, `duel` dice si las activas quedaron acordadas con el rival.
    skills: {
      free: sheet.skillPoints || 0,
      bar: (typeof runa.skillBar === 'function' && !runa.title && runa.skillBar()) || [],
      duel: runa.duel && runa.duel.active && runa.duelCombat ? !!runa.duelCombat.skillsAgreed : null
    },
    lastDuel: runa.lastDuelResult ? { ...runa.lastDuelResult } : null
  }
}

module.exports = {
  COMBAT_TURN,
  FIGHT_TPS,
  TICK,
  SLOTS,
  WORLD_MAPS,
  item,
  sceneOf,
  worldOf,
  describe,
  locationOf,
  overlayOf,
  nearOf,
  folkOf,
  meadowFolk,
  personOf,
  partyOf,
  arenaOf,
  playersOf,
  cuerpoOf,
  lookOf,
  inviteOf,
  smithyOf,
  smithyButtons,
  foesOf,
  fightOf,
  bossDodge,
  regionOf,
  regionOfMapId,
  gateGraph,
  routeTo,
  campsOf,
  storyTarget,
  playersByRegion,
  atlasOf,
  live
}
