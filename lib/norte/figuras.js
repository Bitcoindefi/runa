'use strict'

/** Los dibujos de la terminal para el capitulo del norte. */

const { MAPS, CHANNEL } = require('./mapas.js')

const FOES = Object.freeze({
  jaguar: {
    acecha: ['~w~'],
    agazapado: [' ^__^  ', '(o.o)=~'],
    aturdido: ['  *  * ', ' (x_x) ', '=/_||_\\']
  },
  hierro: {
    pie: [' [###] ', ' (o o) ', '/|###|\\', ' |_ _| '],
    carga: ['       ', '[###]_ ', ' o o |\\', '  |_|_|']
  },
  lanza: {
    pie: ['  (oo) ', ' /|##|\\', '  | \\  ', ' _|  V '],
    alza: ['  (OO) ', ' /|##|=', '  |  \\>', ' _|    '],
    clavado: ['  (xx) ', '--|##|\\', '  |  \\ ', ' _|   V']
  },
  ave: {
    vuela: ['\\__   __/', '   \\V/   ', '    "    '],
    baja: [' \\_   _/ ', '   \\V/   ', '    v    '],
    pelea: ['\\__ * __/', '  *\\V/*  ', '    "    ']
  }
})
const BIRD = Object.freeze(['\\,/', '-,-'])
const CHILD = Object.freeze(['o', '|'])
const PERSON = Object.freeze([' o ', '/|\\', '/ \\'])
const LLAMA = Object.freeze([" ,'", '=|=', '| |'])
const GUARD = Object.freeze([' o *', '/|-|', '/ \\ '])

/** Los avisos en el suelo: el circulo de un golpe, la luz de un farol, el resguardo. */
function circle(list, at, radius, glyph, color) {
  const steps = Math.max(12, Math.round(radius * 4))
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2
    list.push({
      x: Math.round(at.x + Math.cos(a) * radius),
      y: Math.round(at.y + (Math.sin(a) * radius) / 2),
      glyph,
      color
    })
  }
}

function marks(scene, player, time) {
  const list = []
  const snap = scene.snapshot(time)
  const { places } = MAPS[scene.place]
  if (scene.place === 'monte') {
    for (const ring of scene.rings(time)) circle(list, ring, ring.radius, '!', 'red')
    if (scene.stage === 'fuego') {
      const lacks = (name) => !snap.placed.includes(name) && scene.carrying !== name
      if (lacks('palos')) list.push({ ...places.sticks, glyph: '/', color: 'yellow' })
      if (lacks('yesca')) list.push({ ...places.tinder, glyph: '%', color: 'yellow' })
    }
    if (scene.done) list.push({ ...places.hearth, glyph: '*', color: 'red' })
  } else {
    const wet = scene.wet
    for (const cell of CHANNEL) {
      if (cell.leg <= wet) list.push({ x: cell.x, y: cell.y, glyph: '~', color: 'cyan' })
    }
    places.blocks.forEach((one, i) => {
      if (i >= snap.opened) list.push({ ...one, glyph: 'O', color: 'yellow' })
    })
    for (const i of snap.sown) {
      const { x, y } = places.terraces[i]
      for (let dx = -4; dx <= 4; dx += 2) list.push({ x: x + dx, y, glyph: 'i', color: 'green' })
    }
    if (scene.stage === 'aviso' || scene.stage === 'cuesta') {
      for (const one of snap.patrols) circle(list, one.light, snap.light, ':', 'yellow')
    }
    if (snap.gust.phase !== 'calma') {
      for (const one of places.pircas) circle(list, one, snap.cover, '+', 'green')
    }
  }
  const target = scene.target(player)
  if (target) list.push({ x: target.x, y: target.y, glyph: 'v', color: 'yellow' })
  return list
}

function actors(scene, time) {
  const snap = scene.snapshot(time)
  const list = []
  if (scene.place === 'monte') {
    for (const one of snap.children) {
      if (one.state !== 'mano') list.push({ x: one.x, y: one.y, lines: CHILD, color: 'cyan' })
    }
    if (snap.foe && FOES[scene.stage]) {
      const { x, y, pose } = snap.foe
      const color = pose === 'aturdido' || pose === 'clavado' ? 'yellow' : 'red'
      list.push({ x, y, lines: FOES[scene.stage][pose], color })
    }
    const far = scene.done && snap.since > 60
    if (!far) {
      const lines = [BIRD[Math.floor(time / 4) % 2]]
      list.push({ x: snap.bird.x, y: snap.bird.y, lines, color: 'magenta' })
    }
    return list
  }
  snap.people.forEach((one, i) => {
    list.push({ x: one.x, y: one.y, lines: PERSON, color: i % 2 ? 'cyan' : 'green' })
  })
  if (snap.people.length) {
    const tail = snap.people[snap.people.length - 1]
    const at = scene.step > 2 ? MAPS.valle.places.load : { x: tail.x + 3, y: tail.y }
    list.push({ ...at, lines: LLAMA, color: 'yellow' })
  }
  if (scene.step <= 2) {
    for (const one of snap.patrols) list.push({ x: one.x, y: one.y, lines: GUARD, color: 'red' })
  }
  return list
}

module.exports = { FOES, marks, actors }
