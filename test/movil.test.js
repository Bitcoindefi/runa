const { test } = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const movil = require('../scripts/tripo-movil.mjs')

// Un historial de mentira con pushState, replaceState y back como el del
// navegador: back dispara popstate con el estado de la entrada anterior, y cada
// entrada tiene su direccion (pushState sin direccion copia la actual).
function fakeWindow(state = null, href = 'https://runa.test/jugar') {
  const listeners = []
  const entries = [{ state, href }]
  let at = 0
  const win = {
    addEventListener(name, fn) {
      if (name === 'popstate') listeners.push(fn)
    },
    location: {
      get href() {
        return entries[at].href
      }
    },
    history: {
      get state() {
        return entries[at].state
      },
      get length() {
        return entries.length
      },
      pushState(next, title, url) {
        entries.length = at + 1
        entries.push({ state: next, href: url ? String(url) : entries[at].href })
        at++
      },
      replaceState(next, title, url) {
        entries[at] = { state: next, href: url ? String(url) : entries[at].href }
      },
      back() {
        if (at === 0) return
        at--
        for (const fn of listeners) fn({ state: entries[at].state })
      }
    }
  }
  return win
}

// Una pagina de mentira para createMobile: visibilidad, eventos y recarga.
function fakePage() {
  const win = fakeWindow()
  const on = {}
  const canvasOn = {}
  const doc = {
    visibilityState: 'visible',
    head: { append() {} },
    createElement: () => ({}),
    addEventListener(name, fn) {
      on[name] = fn
    }
  }
  win.document = doc
  win.reloads = 0
  const href = win.location
  win.location = {
    get href() {
      return href.href
    },
    reload() {
      win.reloads++
    }
  }
  const canvas = {
    addEventListener(name, fn) {
      canvasOn[name] = fn
    }
  }
  const page = {
    win,
    canvas,
    said: [],
    hide() {
      doc.visibilityState = 'hidden'
      on.visibilitychange()
    },
    show() {
      doc.visibilityState = 'visible'
      on.visibilitychange()
    },
    lose: () => canvasOn.webglcontextlost({ preventDefault() {} }),
    restore: () => canvasOn.webglcontextrestored({})
  }
  return page
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function mobileOn(page, opts = {}) {
  return movil.createMobile({
    win: page.win,
    canvas: page.canvas,
    save() {},
    say: (text) => page.said.push(text),
    lostText: 'perdida',
    busyText: 'al terminar',
    lostWait: 20,
    wanted: () => true,
    onBack: () => true,
    ...opts
  })
}

test('movil: el atras decide segun la pantalla', (t) => {
  t.is(movil.backStep({ screen: 'tour' }), 'title')
  t.is(movil.backStep({ screen: 'menu' }), 'none')
  t.is(movil.backStep({ screen: 'play', paused: true, roaming: true }), 'sheet')
  t.is(movil.backStep({ screen: 'play', paused: false, roaming: true }), 'pause')
  t.is(movil.backStep({ screen: 'play', paused: false, roaming: false }), 'escape')
})

test('movil: la guardia se repone al jugar y el atras no sale', (t) => {
  const win = fakeWindow()
  let screen = 'play'
  let backs = 0
  const guard = movil.createBackGuard(win, {
    wanted: () => screen === 'play',
    onBack: () => {
      backs++
      return true
    }
  })
  guard.arm()
  guard.arm()
  t.is(win.history.length, 2, 'una sola guardia aunque se arme dos veces')
  win.history.back()
  t.is(backs, 1, 'la pagina atendio el atras')
  t.ok(win.history.state && win.history.state.runa, 'y la guardia volvio')
  t.is(win.history.length, 2)
  // Al salir al titulo la pagina saca su guardia: ese atras no es del jugador.
  screen = 'menu'
  guard.release()
  t.is(backs, 1, 'el atras de la pagina no se atiende')
  t.is(win.history.state, null)
})

test('movil: volver a jugar antes de que llegue el atras de la pagina', (t) => {
  const win = fakeWindow()
  let screen = 'play'
  const guard = movil.createBackGuard(win, { wanted: () => screen === 'play', onBack: () => true })
  guard.arm()
  // La pagina pide sacar la guardia y el navegador tarda: se vuelve a jugar.
  const back = win.history.back
  let pending = null
  win.history.back = () => {
    pending = back
  }
  screen = 'menu'
  guard.release()
  screen = 'play'
  guard.arm()
  t.is(win.history.length, 2, 'la guardia vieja todavia esta arriba')
  pending.call(win.history)
  t.ok(win.history.state && win.history.state.runa, 'llego el atras y la guardia se repuso')
})

test('movil: al recargar en pleno juego la marca vieja se borra', (t) => {
  const win = fakeWindow({ runa: 1, otro: 2 })
  movil.createBackGuard(win, { wanted: () => false, onBack: () => true })
  t.alike(win.history.state, { otro: 2 })
  const bare = fakeWindow({ runa: 1 })
  movil.createBackGuard(bare, { wanted: () => false, onBack: () => true })
  t.is(bare.history.state, null)
})

test('movil: en el recorrido el atras va al titulo sin reponer la guardia', (t) => {
  const win = fakeWindow()
  let screen = 'tour'
  const guard = movil.createBackGuard(win, {
    wanted: () => screen === 'tour',
    onBack: () => {
      screen = 'menu'
      return false
    }
  })
  guard.arm()
  win.history.back()
  t.is(screen, 'menu')
  t.is(win.history.state, null, 'el proximo atras ya sale de la pagina')
})

test('movil: pellizcar no acerca la pagina mientras se juega (iOS)', (t) => {
  const on = {}
  const doc = {
    addEventListener(name, fn, opts) {
      on[name] = { fn, opts }
    }
  }
  let playing = true
  movil.blockPinch(doc, () => playing)
  t.ok(on.gesturestart && on.gesturechange, 'escucha el pellizco de WebKit')
  t.is(on.gesturestart.opts.passive, false, 'puede cancelarlo')
  const gesture = () => {
    const event = {
      prevented: false,
      preventDefault() {
        this.prevented = true
      }
    }
    on.gesturestart.fn(event)
    return event.prevented
  }
  t.ok(gesture(), 'jugando no acerca')
  playing = false
  t.absent(gesture(), 'en el titulo se puede acercar')

  // createMobile lo engancha con la misma pantalla que la guardia del atras,
  // y solo con el dedo: el trackpad de una Mac sigue acercando.
  const page = fakePage()
  const seen = {}
  page.win.document.addEventListener = (name, fn) => {
    seen[name] = fn
  }
  let coarse = true
  page.win.matchMedia = () => ({ matches: coarse })
  mobileOn(page)
  t.ok(seen.gesturestart && seen.gesturechange)
  const pinch = () => {
    let prevented = false
    seen.gesturestart({ preventDefault: () => (prevented = true) })
    return prevented
  }
  t.ok(pinch(), 'telefono jugando')
  coarse = false
  t.absent(pinch(), 'con mouse o trackpad no se toca')
})

test('movil: los campos piden la tecla Enter y las mayusculas', (t) => {
  const attrs = {}
  const input = { setAttribute: (name, value) => (attrs[name] = value) }
  movil.typing(input, { hint: 'go', caps: 'characters' })
  t.is(attrs.enterkeyhint, 'go')
  t.is(attrs.autocapitalize, 'characters')
  t.is(attrs.autocorrect, 'off')
  t.is(input.enterKeyHint, 'go')
  t.ok(/font-size: 16px/.test(movil.MOBILE_CSS), 'los campos a 16 px: iOS no acerca la pagina')
})

test('movil: el campo de 44 px es solo el de la sala, no el del titulo', (t) => {
  const html = fs.readFileSync(path.join(__dirname, '../scripts/tripo-heroe.html'), 'utf8')
  t.ok(
    /class="sheet"[^>]*id="menu-page"|id="menu-page"[^>]*class="sheet"/.test(html),
    'el titulo tambien es .sheet'
  )
  const coarse = html
    .slice(html.indexOf('@media (pointer: coarse)'))
    .replace(/\/\*[\s\S]*?\*\//g, '')
  const tall = [...coarse.matchAll(/([^{}]+)\{[^{}]*min-height:\s*44px/g)].map((m) => m[1].trim())
  const inputs = tall.filter((sel) => /input/.test(sel))
  t.ok(inputs.length > 0, 'hay una regla de 44 px para el campo')
  for (const sel of inputs) {
    t.ok(
      sel.split(',').every((one) => /#pause\b/.test(one)),
      `solo en la pausa: ${sel}`
    )
  }
})

test('movil: el atras no le saca la sala privada a la direccion', (t) => {
  const win = fakeWindow()
  const guard = movil.createBackGuard(win, { wanted: () => true, onBack: () => true })
  guard.arm()
  // linkRoom de la pagina: la sala va sobre la entrada de guardia.
  guard.setUrl('https://runa.test/jugar?room=VPROBE7')
  win.history.back()
  t.ok(win.history.state && win.history.state.runa, 'la guardia volvio')
  t.is(win.location.href, 'https://runa.test/jugar?room=VPROBE7', 'y la sala sigue')
  win.history.back()
  t.is(win.location.href, 'https://runa.test/jugar?room=VPROBE7', 'tambien al segundo atras')
})

test('movil: el atras no trae de vuelta la sala que se dejo', (t) => {
  const win = fakeWindow(null, 'https://runa.test/jugar?room=ABC')
  let screen = 'play'
  const guard = movil.createBackGuard(win, { wanted: () => screen === 'play', onBack: () => true })
  guard.arm()
  // Se paso a una sala publica: la direccion pierde la privada.
  guard.setUrl('https://runa.test/jugar')
  win.history.back()
  t.is(win.location.href, 'https://runa.test/jugar', 'el atras no la repone')
  // Guardar y salir al titulo saca la guardia con un atras de la pagina.
  screen = 'menu'
  guard.release()
  t.is(win.history.state, null)
  t.is(win.location.href, 'https://runa.test/jugar', 'ni al salir al titulo')
})

test('movil: la grafica perdida en segundo plano recarga al volver', async (t) => {
  const page = fakePage()
  const mobile = mobileOn(page)
  page.hide()
  page.lose()
  t.ok(mobile.lost())
  await wait(40)
  t.is(page.win.reloads, 0, 'oculta no recarga')
  page.show()
  t.is(page.said.at(-1), 'perdida', 'al volver se avisa otra vez')
  await wait(40)
  t.is(page.win.reloads, 1, 'y se recarga')
})

test('movil: la grafica devuelta en pleno duelo espera a que termine', async (t) => {
  const page = fakePage()
  let fighting = true
  mobileOn(page, { busy: () => fighting })
  page.lose()
  page.restore()
  t.is(page.win.reloads, 0, 'no recarga: seria rendirse')
  t.is(page.said.at(-1), 'al terminar')
  fighting = false
  await wait(60)
  t.is(page.win.reloads, 1, 'termino la pelea y recarga')
})

test('movil: la grafica devuelta fuera de una pelea recarga enseguida', (t) => {
  const page = fakePage()
  mobileOn(page)
  page.lose()
  page.restore()
  t.is(page.win.reloads, 1)
})

test('movil: el aviso de la grafica sale en el idioma del momento', async (t) => {
  const page = fakePage()
  let lang = 'en'
  let fighting = true
  mobileOn(page, {
    busy: () => fighting,
    lostText: () => (lang === 'es' ? 'perdida' : 'lost'),
    busyText: () => (lang === 'es' ? 'al terminar' : 'when it ends')
  })
  page.lose()
  t.is(page.said.at(-1), 'lost')
  // El idioma se cambio en Opciones despues de armar la pagina.
  lang = 'es'
  page.restore()
  t.is(page.said.at(-1), 'al terminar', 'el texto se lee al mostrarlo')
  // Termina la pelea: la recarga pendiente no deja un reloj dando vueltas.
  fighting = false
  await wait(60)
  t.is(page.win.reloads, 1)
})

test('movil: la etiqueta de un boton tactil se achica desde 8 letras', (t) => {
  t.is(movil.labelFit('Give up'), '', '7 letras entran con la letra normal')
  t.is(movil.labelFit('Rechazar'), 'long', '8 letras')
  t.is(movil.labelFit('Contratar'), 'long', '9 letras')
  t.is(movil.labelFit('Wait (12)'), 'long')
  t.is(movil.labelFit(''), '')
  t.is(movil.labelFit(undefined), '', 'un boton sin texto no rompe')
})

// El contraste WCAG de un color de texto sobre una superficie casi opaca, con lo peor
// detras (blanco): los paneles que tapan el juego se leen sobre cualquier escena.
function contrastOnWhite(ink, surface) {
  const hex = (value) => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16))
  const [r, g, b, a] = surface.match(/[\d.]+/g).map(Number)
  const back = [r, g, b].map((channel) => channel * a + 255 * (1 - a))
  const light = (rgb) => {
    const [x, y, z] = rgb.map((channel) => {
      const c = channel / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  const [hi, lo] = [light(hex(ink)), light(back)].sort((p, q) => q - p)
  return (hi + 0.05) / (lo + 0.05)
}

test('movil: la tinta de los paneles se lee sobre la superficie solida', (t) => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'tripo-heroe.html'), 'utf8')
  const root = page.slice(page.indexOf(':root {'), page.indexOf('}', page.indexOf(':root {')))
  const token = (name) => {
    const found = root.match(new RegExp('--' + name + ':\\s*([^;]+);'))
    return found ? found[1].trim() : null
  }
  const solid = token('ui-surface-solid')
  t.ok(/^rgba\(/.test(solid || ''), '--ui-surface-solid esta en :root')
  t.ok(Number(solid.match(/[\d.]+/g)[3]) >= 0.97, 'casi opaca: lo de atras no se lee')
  const ink = contrastOnWhite(token('ui-ink'), solid)
  const label = contrastOnWhite(token('ui-label'), solid)
  t.ok(ink >= 7, 'el texto: ' + ink.toFixed(1) + ' a 1')
  t.ok(label >= 4.5, 'los rotulos: ' + label.toFixed(1) + ' a 1')
  // Los dos paneles la usan: si alguno vuelve a la translucida, se nota aca.
  for (const file of ['tripo-habilidades.js', 'tripo-grupo.js']) {
    const css = fs.readFileSync(path.join(__dirname, '..', 'scripts', file), 'utf8')
    t.ok(css.includes('background: var(--ui-surface-solid, rgba(18, 14, 9, 0.97));'), file)
  }
})

// Una ventana para la pantalla completa: fullscreen y la traba de la pantalla
// se pueden negar, como en un navegador que no las tiene.
function fullWindow({ ua = '', fullscreen = true, lock = true, touch = 0 } = {}) {
  const log = []
  const doc = {
    fullscreenEnabled: fullscreen,
    fullscreenElement: null,
    documentElement: {},
    exitFullscreen() {
      log.push('exit')
      doc.fullscreenElement = null
      return Promise.resolve()
    }
  }
  if (fullscreen) {
    doc.documentElement.requestFullscreen = (options) => {
      log.push(['request', options])
      doc.fullscreenElement = doc.documentElement
      return Promise.resolve()
    }
  }
  const listeners = new Map()
  const win = {
    document: doc,
    navigator: { userAgent: ua, maxTouchPoints: touch },
    matchMedia: () => ({ matches: false }),
    screen: {
      orientation: {
        lock(kind) {
          if (!lock) return Promise.reject(new Error('NotSupportedError'))
          log.push(['lock', kind])
          return Promise.resolve()
        },
        unlock() {
          log.push('unlock')
        }
      }
    },
    addEventListener(name, fn) {
      listeners.set(name, fn)
    },
    fire(name, event) {
      listeners.get(name)(event)
    }
  }
  return { win, log }
}

test('movil: iOS and installed app detection', (t) => {
  t.ok(movil.isIos({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }))
  t.ok(
    movil.isIos({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      maxTouchPoints: 5
    }),
    'an iPad says Macintosh but has touch'
  )
  t.absent(movil.isIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }))
  t.absent(movil.isIos({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7)' }))
  const { win } = fullWindow()
  t.absent(movil.isStandalone(win), 'a browser tab')
  win.matchMedia = (query) => ({ matches: query === '(display-mode: fullscreen)' })
  t.ok(movil.isStandalone(win), 'opened from the home screen')
  t.ok(movil.isStandalone({ navigator: { standalone: true } }), 'iOS home screen app')
})

test('movil: fullscreen locks landscape and leaves cleanly', async (t) => {
  const { win, log } = fullWindow()
  t.ok(movil.canFullscreen(win.document))
  const done = await movil.goFullscreen(win)
  t.alike(done, { fullscreen: true, locked: true })
  t.alike(log[0], ['request', { navigationUI: 'hide' }], 'without the navigation bar')
  t.alike(log[1], ['lock', 'landscape'], 'locked sideways')
  t.ok(movil.fullscreenOf(win.document))
  await movil.leaveFullscreen(win)
  t.alike(log.slice(2), ['unlock', 'exit'])
  t.absent(movil.fullscreenOf(win.document))
})

test('movil: fullscreen without a lock or without the API never throws', async (t) => {
  const noLock = fullWindow({ lock: false })
  t.alike(await movil.goFullscreen(noLock.win), { fullscreen: true, locked: false })
  const iphone = fullWindow({ fullscreen: false })
  t.absent(movil.canFullscreen(iphone.win.document), 'the iPhone has no element fullscreen')
  t.alike(await movil.goFullscreen(iphone.win), { fullscreen: false, locked: false })
})

test('movil: the install prompt is kept for our own button', async (t) => {
  const { win } = fullWindow()
  let changes = 0
  const install = movil.createInstall(win, () => changes++)
  t.absent(install.available())
  t.is(await install.prompt(), 'unavailable')
  let prevented = false
  let prompted = 0
  win.fire('beforeinstallprompt', {
    preventDefault: () => (prevented = true),
    prompt: () => prompted++,
    userChoice: Promise.resolve({ outcome: 'accepted' })
  })
  t.ok(prevented, 'the browser banner waits for the button')
  t.ok(install.available())
  t.is(changes, 1)
  t.is(await install.prompt(), 'accepted')
  t.is(prompted, 1)
  t.absent(install.available(), 'a prompt is used once')
  win.fire('appinstalled', {})
  t.ok(install.installed())
})

test('movil: el registro nombra botones, no teclas, y sigue los textos del juego', (t) => {
  t.is(
    movil.touchText('en', 'welcome, Ada of RUNA. use wasd or arrows; the border lies west.'),
    'welcome, Ada of RUNA. use the joystick; the border lies west.'
  )
  t.is(
    movil.touchText('es', 'mosquito te corta el paso: ataca con f o espacio'),
    'mosquito te corta el paso: toca Atacar'
  )
  t.is(movil.touchText('en', 'you hit for 3 with dagger'), 'you hit for 3 with dagger')
  // Si alguien cambia una linea del juego, el reemplazo dejaria de calzar callado:
  // cada texto que se busca tiene que seguir en lib/ y en su traduccion.
  const lib = path.join(__dirname, '..', 'lib')
  const read = (file) => fs.readFileSync(path.join(lib, file), 'utf8')
  const source = fs
    .readdirSync(lib)
    .filter((file) => file.endsWith('.js'))
    .map(read)
    .join('\n')
  const english = read('locales/en.json')
  for (const [keys] of movil.TOUCH.es) t.ok(source.includes(keys), 'lib/ dice: ' + keys)
  for (const [keys] of movil.TOUCH.en) t.ok(english.includes(keys), 'en.json dice: ' + keys)
})
