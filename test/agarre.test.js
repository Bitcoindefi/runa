const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const { items } = require('../lib/content.js')

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file)).toString()
const grip = read('scripts/tripo-agarre.js')
const page = read('scripts/tripo-heroe.html')

test('the hero grip corrects the pose after the clips are mixed', (t) => {
  t.ok(
    read('scripts/tripo-viewer.js').includes("'agarre.js': path.join(__dirname, 'tripo-agarre.js')")
  )
  const hero = page.indexOf('avatarGrip.mover(')
  const rival = page.indexOf('entry.grip.mover(')
  t.ok(hero > page.indexOf('          mixer.update(dt * slow)\n'), 'el heroe')
  t.ok(rival > page.indexOf('          entry.mixer.update(slow)\n'), 'el rival del duelo')
  t.ok(page.includes('avatarBody = avatarDress = avatarGrip = null'), 'se suelta con el cuerpo')
})

test('each weapon that is not carried tip down is a real one', (t) => {
  // La pieza dice cual es: de ahi sale hacia donde apunta.
  t.ok(page.includes('grip.userData.grip = id\n'))
  const own = [...grip.match(/const PUNTA = \{([^}]+)\}/)[1].matchAll(/^\s+(\w+):/gm)]
  const names = own.map((m) => m[1]).filter((name) => name !== 'staff')
  t.ok(names.length >= 4)
  for (const name of names) t.ok(items[name], name)
})

test('the bones are put back before they are corrected again', (t) => {
  // El mezclador no reescribe un hueso quieto: sin esto el giro se suma cuadro a cuadro.
  const body = grip.slice(grip.indexOf('    mover(dt'))
  const order = ['devolver()', 'moverEscudo()', 'moverArma(', 'anotar()'].map((s) =>
    body.indexOf(s)
  )
  t.ok(order[0] > 0)
  t.alike(
    order,
    [...order].sort((a, b) => a - b)
  )
})
