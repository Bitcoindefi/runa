// La pantalla de texto dentro de la pagina 2.5D (scripts/tripo-juego.js): con el
// mundo en 3D a la vista el juego no la arma, y al pedirla sale al dia.

const { test } = require('brittle')
const fs = require('bare-fs')
const os = require('bare-os')

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('pantalla: sin mostrarla el juego sigue y no la arma', async (t) => {
  const juego = require('../scripts/tripo-juego.js')
  const dir = `${os.tmpdir()}/runa-pantalla-${Date.now()}-${Math.random().toString(36).slice(2)}`
  t.teardown(() => fs.rmSync(dir, { recursive: true, force: true }))
  let frames = 0
  const game = juego.start({ saves: dir, onFrame: () => frames++ })
  game.begin({ name: 'Ada', realm: 'runa' })
  for (let i = 0; i < 100 && (game.runa.title || game.runa.naming); i++) await pause(20)
  await pause(60)
  t.ok(frames > 1, 'a la vista, cada paso la dibuja')

  let built = 0
  const view = game.runa.view.bind(game.runa)
  game.runa.view = () => {
    built++
    return view()
  }
  game.drawText(false)
  await pause(40)
  built = 0
  frames = 0
  const tick = game.runa.animationTick
  const x = game.state().location.x
  const y = game.state().location.y
  for (const step of ['left', 'right', 'up', 'down', 'left', 'left']) {
    game.press(step)
    await pause(40)
  }
  const at = game.state().location
  t.ok(game.runa.animationTick > tick, 'el reloj del juego sigue')
  t.ok(at.x !== x || at.y !== y, 'las teclas llegan')
  t.is(built, 0, 'nadie arma la pantalla')
  t.is(frames, 0, 'ni avisa que cambio')

  // Los vecinos pasean por el reloj de verdad: con el reloj quieto, ninguno cambia
  // de casilla entre un dibujo y el otro.
  const now = game.runa.now
  const still = now()
  game.runa.now = () => still
  const shown = game.frame()
  t.is(built, 1, 'al pedirla se arma una vez')
  t.is(shown, view(), 'y es la de ahora')
  game.runa.now = now
  game.frame()
  t.is(built, 1, 'sin cambios no se rehace')

  game.drawText(true)
  await pause(160)
  t.ok(built > 1 && frames > 0, 'de vuelta a la vista se dibuja sola')
  await game.quit()
})
