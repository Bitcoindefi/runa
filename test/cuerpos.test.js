const { test } = require('brittle')
const os = require('bare-os')
const path = require('bare-path')
const fs = require('bare-fs')
const { Presence } = require('../lib/net.js')
const { Runa } = require('../lib/game.js')
const { SaveStore } = require('../lib/saves.js')
const { CATALOGO, LOOK_SLOTS } = require('../lib/cosmeticos.js')
const estado = require('../scripts/tripo-estado.js')
const {
  COLORES,
  CUERPOS,
  DE_SIEMPRE,
  MAX_CUERPO,
  PARTES,
  coloresDe,
  cuerpoDe,
  escribirCuerpo,
  leerCuerpo,
  validarCuerpo
} = require('../lib/cuerpos.js')

const strip = (text) => String(text).replace(/\x1b\[[0-9;]*m/g, '')
const press = (runa, name) => runa.onKey({ type: 'key', is: (...keys) => keys.includes(name) })

// El texto mas largo que se puede elegir.
function longest() {
  const long = (list) => [...list].sort((a, b) => b.length - a.length)[0]
  const ids = CUERPOS.filter((one) => one.partes.length === 3).map((one) => one.id)
  return [long(ids), ...PARTES.map((parte) => long(COLORES[parte].map((one) => one.id)))].join('.')
}

test('cuerpos: el catalogo esta completo y en ASCII', (t) => {
  t.is(new Set(CUERPOS.map((one) => one.id)).size, CUERPOS.length)
  t.ok(cuerpoDe(DE_SIEMPRE), 'el de siempre existe')
  for (const one of CUERPOS) {
    t.ok(/^[a-z]+$/.test(one.id) && one.file === `heroe-${one.id}.glb`, one.id)
    t.ok(one.alto > 1.5 && one.alto < 2.2, `${one.id} mide ${one.alto} m`)
    t.ok(one.partes.every((parte) => PARTES.includes(parte)))
    for (const text of [one.nombre.es, one.nombre.en, one.nota.es, one.nota.en]) {
      t.ok(text && /^[\x20-\x7e]+$/.test(text), text)
    }
    for (const [parte, color] of Object.entries(one.base)) {
      t.ok(
        COLORES[parte].some((entry) => entry.id === color),
        `${one.id} viene con ${parte} ${color}`
      )
    }
  }
  for (const parte of PARTES) {
    for (const { id, color, nombre } of COLORES[parte]) {
      t.ok(/^[a-z]+$/.test(id) && /^#[0-9a-f]{6}$/.test(color) && nombre.es && nombre.en, id)
    }
  }
  t.ok(longest().length <= MAX_CUERPO, `el mas largo mide ${longest().length}`)
})

test('cuerpos: el texto va y vuelve, y lo que no se conoce queda en el de siempre', (t) => {
  t.is(escribirCuerpo({ id: 'viajero' }), 'viajero', 'sin puntos que sobren')
  t.is(escribirCuerpo({ id: 'arquera', pelo: 'negro' }), 'arquera..negro')
  t.alike(leerCuerpo('arquera..negro'), { id: 'arquera', ropa: '', pelo: 'negro', piel: '' })
  t.is(validarCuerpo(longest()), longest())
  t.is(validarCuerpo('mago.azul.rubio.cobre'), 'mago.azul..cobre', 'el mago no muestra el pelo')
  t.is(validarCuerpo('enano.fucsia.rubio'), 'enano..rubio', 'un color que no esta se cae')
  for (const bad of [
    undefined,
    null,
    7,
    {},
    '',
    'dragon.rojo',
    'x'.repeat(MAX_CUERPO + 1),
    '../../x.glb',
    '__proto__'
  ]) {
    t.is(validarCuerpo(bad), DE_SIEMPRE, String(bad).slice(0, 20))
  }
  t.alike(coloresDe('viajero'), { ropa: null, pelo: null, piel: null }, 'los del modelo')
  t.alike(coloresDe('enano.azul').ropa, COLORES.ropa.find((one) => one.id === 'azul').color)
  t.ok(coloresDe('forjadora').ropa, 'la forjadora ya viene con otra ropa')
})

test('cuerpos: se elige con arriba y abajo en la partida nueva', (t) => {
  const runa = new Runa({ presence: false })
  runa.update({ type: 'resize', width: 80, height: 30 })
  runa.startNaming(1)
  const first = strip(runa.view())
  t.ok(first.includes('< Viajero >'), 'arranca en el de siempre')
  press(runa, 'down')
  t.is(runa.cuerpo, CUERPOS[1].id)
  const second = strip(runa.view())
  t.ok(second.includes(`< ${CUERPOS[1].nombre.es} >`))
  t.not(first, second, 'cambia la figura')
  press(runa, 'up')
  press(runa, 'up')
  t.is(runa.cuerpo, CUERPOS[CUERPOS.length - 1].id, 'da la vuelta')
  runa.language = 'en'
  t.ok(strip(runa.view()).includes(`< ${CUERPOS[CUERPOS.length - 1].nombre.en} >`))
  // Las siete figuras existen y son distintas, y la pantalla no se pasa de su medida.
  const seen = new Set()
  for (let i = 0; i < CUERPOS.length; i++) {
    const lines = strip(runa.view()).split('\n')
    t.is(lines.length, 30)
    t.ok(
      lines.every((line) => line.length === 80),
      runa.cuerpo
    )
    t.ok(
      lines.some((line) => line.includes('ENTER')),
      'se ve como empezar'
    )
    seen.add(lines.filter((line) => /[#%*]{2}/.test(line)).join('\n'))
    press(runa, 'down')
  }
  t.is(seen.size, CUERPOS.length)
})

test('cuerpos: queda en la partida, en su ranura y en la de antes va el de siempre', (t) => {
  const dir = path.join(os.tmpdir(), `runa-cuerpos-${Date.now()}`)
  t.teardown(() => fs.rmSync(dir, { recursive: true, force: true }))
  const saves = new SaveStore(dir)
  const runa = new Runa({ presence: false, saves })
  runa.startNaming(1)
  runa.nameInput.value = 'ana'
  runa.setCuerpo('barbaro.azul..cobre')
  runa.beginNewGame()
  t.is(runa.cuerpo, 'barbaro.azul..cobre', 'empieza con el elegido')
  runa.saveCurrent()
  t.is(saves.list()[0].cuerpo, 'barbaro.azul..cobre', 'el menu sabe cual es')

  runa.setCuerpo('elfo')
  runa.saveCurrent()
  const next = new Runa({ presence: false, saves })
  t.is(next.cuerpo, DE_SIEMPRE)
  t.ok(next.loadSlot(1))
  t.is(next.cuerpo, 'elfo', 'se cambia cuando se quiera')

  // Una partida de antes de los cuerpos.
  const file = path.join(dir, 'slot-1.json')
  const old = JSON.parse(fs.readFileSync(file, 'utf8'))
  delete old.cuerpo
  delete old.summary.cuerpo
  fs.writeFileSync(file, JSON.stringify(old))
  t.ok(next.loadSlot(1))
  t.is(next.cuerpo, DE_SIEMPRE)
  t.is(saves.list()[0].cuerpo, DE_SIEMPRE)

  next.startNaming(2)
  t.is(next.cuerpo, DE_SIEMPRE, 'otra partida nueva no hereda el de la anterior')
})

test('cuerpos: el de siempre no viaja y el resto llega saneado', (t) => {
  const ana = new Presence({ name: 'ana', offline: true })
  t.absent('cuerpo' in ana.self)
  ana.update('city', 1, 1, { cuerpo: 'elfo.negro' })
  t.is(ana.self.cuerpo, 'elfo.negro')
  ana.update('city', 1, 1, { level: 2 })
  t.is(ana.self.cuerpo, 'elfo.negro', 'un update sin cuerpo no lo borra')
  ana.setCuerpo('viajero')
  t.absent('cuerpo' in ana.self)

  const line = (msg) => ana.receive(JSON.stringify({ mapId: 'city', x: 1, y: 2, ...msg }) + '\n')
  line({ id: 'beto0001', name: 'beto', cuerpo: 'enano.rojo.blanco' })
  line({ id: 'cata0001', name: 'cata', cuerpo: { id: 'https://evil/x.glb' } })
  line({ id: 'dani0001', name: 'dani' })
  const bodies = Object.fromEntries(ana.others().map((peer) => [peer.name, peer.cuerpo]))
  t.alike(bodies, { beto: 'enano.rojo.blanco', cata: DE_SIEMPRE, dani: DE_SIEMPRE })
})

test('cuerpos: el latido mas largo sigue entrando en MAX_LINE (512)', (t) => {
  const look = {}
  for (const slot of LOOK_SLOTS) {
    const ids = CATALOGO.filter((entry) => entry.slot === slot).map((entry) => entry.id)
    look[slot] = ids.sort((a, b) => b.length - a.length)[0]
  }
  const ana = new Presence({ name: 'abcdefghijkl', offline: true })
  ana.update('m'.repeat(32), -999999, 999999, {
    level: 999,
    wins: 0x7fffffff,
    losses: 0x7fffffff,
    look,
    cuerpo: longest()
  })
  ana.pose({ px: -9999.99, pz: -9999.99, yaw: -3.141, g: 2 })
  ana.self.fresh = 1
  ana.stamp()
  ana.self.t = ana.self.s = 0x7fffffff
  const line = JSON.stringify(ana.self) + '\n'
  t.ok(line.length <= 512, `el latido mide ${line.length} bytes`)
  const beto = new Presence({ name: 'beto', offline: true })
  beto.receive(line)
  t.is(beto.others()[0].cuerpo, longest())
})

test('cuerpos: la pagina lee el propio, el de la sala y el del rival', (t) => {
  const presence = new Presence({ name: 'ana', offline: true })
  const runa = new Runa({ presence: false })
  runa.title = false
  runa.attachPresence(presence)
  runa.presenceStarted = true
  runa.setCuerpo('arquera..rubio')
  t.is(presence.self.cuerpo, 'arquera..rubio', 'la presencia lo manda ya')
  t.is(estado.live(runa).cuerpo, 'arquera..rubio')
  presence.receive(
    JSON.stringify({
      id: 'beto0001',
      name: 'beto',
      mapId: runa.walker.mapId,
      x: 2,
      y: 2,
      cuerpo: 'mago.verde'
    }) + '\n'
  )
  t.is(estado.playersOf(runa, null)[0].cuerpo, 'mago.verde')
  t.is(estado.cuerpoOf(runa, 'beto0001'), 'mago.verde')
  t.is(estado.cuerpoOf(runa, 'nadie'), DE_SIEMPRE)
})
