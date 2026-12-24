// La red de seguridad para telefonos de la pagina 2.5D (tripo-heroe.html): lo
// que evita salir del juego sin querer, perder lo jugado al cambiar de app y
// quedar con la pantalla negra cuando el sistema le saca la GPU a la pagina.
//
//  - Atras: al jugar o recorrer se apila una entrada de guardia en el
//    historial. El boton atras del telefono (o el gesto) la consume y la pagina
//    decide que hacer (abrir o cerrar la pausa, volver al titulo) en vez de irse.
//  - Ocultar: al pasar a segundo plano se guarda la partida, ademas del
//    pagehide que ya tenia la pagina (el telefono puede matar la pestana sin
//    avisar despues de ocultarla).
//  - Contexto WebGL perdido: se evita que quede asi para siempre, se avisa y
//    al recuperarlo se recarga la pagina (los modelos de la GPU ya no estan).
//  - Teclado: campos a 16 px para que iOS no acerque la pagina, la tecla Enter
//    con su nombre, y el campo enfocado a la vista cuando el teclado achica la
//    pantalla.
//
// Sin three.js ni el juego: .mjs para que las pruebas lo carguen en Bare.

// La marca de la entrada de guardia en history.state.
export const GUARD_KEY = 'runa'

// El estilo que necesita un telefono: sin rebote que recargue la pagina, sin
// letra agrandada por el navegador, los campos a 16 px y sin arrastres que
// desplacen la pagina sobre la ficha y el registro.
export const MOBILE_CSS = `
html, body {
  overscroll-behavior: none;
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
}
#hud, #stats, #log {
  touch-action: none;
}
input, select, .sheet input[type='text'] {
  font-size: 16px;
}
@media (pointer: coarse) {
  textarea, .sheet textarea {
    font-size: 16px;
  }
}
`

// El registro del juego nombra teclas, que es lo que tiene la terminal. En un
// telefono la pagina nombra lo que se toca. Van los textos ya traducidos, de lo
// mas largo a lo mas corto: el primero que calza se queda con ese pedazo.
export const TOUCH = {
  es: [
    ['usa wasd o flechas;', 'usa el joystick;'],
    ['ataca con f o espacio', 'toca Atacar'],
    ['ataca con f', 'toca Atacar'],
    ['pulsa e para hablar', 'toca el boton grande para hablar'],
    ['pulsa m para viajar', 'toca el minimapa para viajar'],
    ['el paso; pulsa f', 'el paso; toca Golpear'],
    [': enter acepta, n rechaza', ': toca Aceptar o Rechazar'],
    ['; pulsa r para rendirte', '; toca Rendirse para salir'],
    ['; pulsa enter otra vez', '; toca Confirmar para pagar'],
    ['pulsa x otra vez para despedir', 'toca Confirmar para despedir'],
    ['se contratan: pulsa u', 'se contratan: toca Contratar'],
    [' proximo golpe (f)', ' proximo golpe']
  ],
  en: [
    ['use wasd or arrows;', 'use the joystick;'],
    ['attack with f or space', 'tap Attack'],
    ['attack with f', 'tap Attack'],
    ['press e to talk', 'tap the big button to talk'],
    ['press m to travel', 'tap the minimap to travel'],
    ['the way; press f', 'the way; tap Strike'],
    [': enter accepts, n declines', ': tap Accept or Decline'],
    ['; press r to surrender', '; tap Give up to leave'],
    ['; press enter again', '; tap Confirm to pay'],
    ['press x again to dismiss', 'tap Confirm to dismiss'],
    ['for hire: press u', 'for hire: tap Hire'],
    [' next hit (f)', ' next hit']
  ]
}

/** Una linea del registro, ya traducida, con los botones en vez de las teclas. */
export function touchText(language, line) {
  let text = String(line)
  const pairs = language === 'es' ? TOUCH.es : TOUCH.en
  for (const [keys, touch] of pairs) text = text.replace(keys, touch)
  return text
}

/**
 * La clase de la etiqueta de un boton tactil: 'long' desde 8 letras (Rechazar,
 * Espera 12), que van en letra mas chica para entrar en un boton de 48 px; '' si
 * entra con la letra normal.
 */
export function labelFit(text) {
  return String(text || '').length > 7 ? 'long' : ''
}

/**
 * Lo que hace el boton atras segun donde esta el jugador. Devuelve:
 *  - 'sheet': en la pausa, lo mismo que el Volver de la hoja abierta (una hoja
 *    interna vuelve a la principal y la principal cierra la pausa);
 *  - 'pause': jugando, abre la pausa;
 *  - 'escape': en una pantalla del juego (tienda, inventario), la cierra como Esc;
 *  - 'title': en el recorrido libre, vuelve al titulo;
 *  - 'none': fuera de esas pantallas no hay guardia que atender.
 */
export function backStep({ screen, paused, roaming }) {
  if (screen === 'tour') return 'title'
  if (screen !== 'play') return 'none'
  if (paused) return 'sheet'
  return roaming ? 'pause' : 'escape'
}

// Si la entrada actual del historial es la de guardia.
const guarded = (history) => !!(history.state && history.state[GUARD_KEY])

/**
 * La guardia del boton atras. `wanted()` dice si la pantalla actual la quiere
 * (jugar, recorrer); `onBack()` atiende un atras y devuelve si la guardia se
 * vuelve a poner (en la pausa si, al volver al titulo no).
 */
export function createBackGuard(win, { wanted, onBack }) {
  const history = win.history
  // Atras pedidos por la propia pagina para sacar la guardia: no son del jugador.
  let releasing = 0
  // La ultima direccion que puso la pagina (la sala privada). La entrada de
  // abajo de la guardia tiene la de antes: al volver a ella se corrige.
  let href = ''
  // Al recargar en pleno juego la entrada sigue marcada, pero su guardia era
  // del documento anterior: se desmarca para que arm() ponga una propia.
  if (guarded(history)) {
    try {
      const rest = { ...history.state }
      delete rest[GUARD_KEY]
      history.replaceState(Object.keys(rest).length ? rest : null, '')
    } catch {
      // Sin historial no hay guardia.
    }
  }
  function arm() {
    if (guarded(history)) return
    try {
      history.pushState({ ...(history.state || {}), [GUARD_KEY]: 1 }, '')
    } catch {
      // Sin historial (un iframe con sandbox) no hay guardia: el atras sale.
    }
  }
  // Cambia la direccion de la entrada actual y la recuerda para las demas.
  function setUrl(url) {
    href = String(url)
    try {
      history.replaceState(history.state, '', href)
    } catch {
      // Sin historial la direccion queda como estaba.
    }
  }
  // Tras un atras o un adelante la entrada nueva puede tener otra sala.
  function syncUrl() {
    if (!href || !win.location || win.location.href === href) return
    try {
      history.replaceState(history.state, '', href)
    } catch {
      // Sin historial la direccion queda como estaba.
    }
  }
  function release() {
    if (!guarded(history)) return
    releasing++
    history.back()
  }
  function onPop(event) {
    syncUrl()
    // Adelante hacia una guardia vieja: no hay nada que atender.
    if (event.state && event.state[GUARD_KEY]) return
    if (releasing) {
      releasing--
      // Se volvio a jugar antes de que llegara el atras de la pagina.
      if (wanted()) arm()
      return
    }
    if (!wanted()) return
    if (onBack()) arm()
  }
  win.addEventListener('popstate', onPop)
  return { arm, release, onPop, setUrl }
}

/**
 * Prepara un campo para el teclado de un telefono: el nombre de la tecla Enter
 * y las mayusculas. `caps` es 'words' para un nombre o 'characters' para un
 * codigo de sala.
 */
export function typing(input, { hint = 'go', caps = 'none' } = {}) {
  input.setAttribute('enterkeyhint', hint)
  input.setAttribute('autocapitalize', caps)
  input.setAttribute('autocorrect', 'off')
  try {
    input.enterKeyHint = hint
    input.autocapitalize = caps
  } catch {
    // Los atributos alcanzan en los navegadores sin estas propiedades.
  }
  return input
}

/**
 * iOS acerca la pagina con dos dedos aunque el viewport no quiera (Safari
 * ignora user-scalable desde iOS 10): mientras `active()` (jugar, recorrer) el
 * pellizco no hace nada (gesturestart y gesturechange, solo de WebKit). En el
 * titulo y los textos se sigue pudiendo acercar. Devuelve el que escucha.
 */
export function blockPinch(doc, active) {
  const stop = (event) => {
    if (active()) event.preventDefault()
  }
  for (const name of ['gesturestart', 'gesturechange']) {
    doc.addEventListener(name, stop, { passive: false })
  }
  return stop
}

/**
 * Engancha todo a la pagina. Recibe:
 *  - canvas: el del renderer, para el contexto perdido;
 *  - save(): guarda la partida si hay una;
 *  - say(text): el aviso de la pagina;
 *  - lostText: el aviso al perder el contexto (un texto, o una funcion que lo da en
 *    el idioma del momento; lo mismo busyText);
 *  - busy(): si hay un duelo o una pelea con el jefe, que recargar perderia;
 *  - busyText: el aviso cuando la recarga espera a que termine esa pelea;
 *  - lostWait: cuanto se espera a que el navegador devuelva el contexto;
 *  - wanted / onBack: los de createBackGuard.
 */
export function createMobile({
  win = globalThis.window,
  canvas,
  save,
  say,
  lostText,
  busy = () => false,
  busyText = lostText,
  lostWait = 6000,
  wanted,
  onBack
}) {
  const doc = win.document
  const style = doc.createElement('style')
  style.id = 'runa-movil'
  style.textContent = MOBILE_CSS
  doc.head.append(style)

  const guard = createBackGuard(win, { wanted, onBack })
  // Un aviso puede venir como funcion: se lee recien al mostrarlo.
  const text = (value) => (typeof value === 'function' ? value() : value)
  // Solo con el dedo: el pellizco del trackpad de una Mac sigue acercando.
  const coarse = () => !win.matchMedia || win.matchMedia('(pointer: coarse)').matches
  blockPinch(doc, () => coarse() && wanted())

  // Guardar al ocultarse: el telefono puede cerrar la pestana sin otro aviso.
  const keep = () => {
    try {
      save()
    } catch {
      // Se guardo en el ultimo paso igual.
    }
  }
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') keep()
    // Se perdio la grafica en segundo plano: al volver se avisa y se recarga.
    else if (lost && !lostTimer) {
      say(text(lostText))
      lostTimer = setTimeout(reload, lostWait)
    }
  })
  // Chrome congela las pestanas de fondo: el aviso llega antes.
  doc.addEventListener('freeze', keep)

  // El contexto de WebGL perdido: sin preventDefault no vuelve nunca.
  let lost = false
  let lostTimer = 0
  let waiting = false
  // Recargar en pleno duelo es rendirse (beforeunload) y deja la pelea con el
  // jefe: la recarga espera a que termine, el estado del juego sigue en JS.
  function reload() {
    lostTimer = 0
    if (doc.visibilityState !== 'visible') return
    if (busy()) {
      if (!waiting) say(text(busyText))
      waiting = true
      lostTimer = setTimeout(reload, Math.min(1000, lostWait))
      return
    }
    keep()
    win.location.reload()
  }
  if (canvas) {
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault()
      lost = true
      keep()
      say(text(lostText))
      // Si el navegador no lo devuelve, se recarga igual. Oculta, la pagina
      // espera a volver a la vista (visibilitychange).
      clearTimeout(lostTimer)
      lostTimer = setTimeout(reload, lostWait)
    })
    canvas.addEventListener('webglcontextrestored', () => {
      clearTimeout(lostTimer)
      lostTimer = 0
      keep()
      if (doc.visibilityState === 'visible') reload()
    })
  }

  // Con el teclado abierto la pantalla visible se achica: el campo va al medio.
  const viewport = win.visualViewport
  if (viewport) {
    viewport.addEventListener('resize', () => {
      const field = doc.activeElement
      if (!field || !field.matches || !field.matches('input, textarea')) return
      try {
        field.scrollIntoView({ block: 'center', inline: 'nearest' })
      } catch {
        field.scrollIntoView()
      }
    })
  }

  return {
    arm: guard.arm,
    release: guard.release,
    setUrl: guard.setUrl,
    lost: () => lost,
    typing
  }
}

// --- Pantalla completa e instalar -------------------------------------------

/** Un iPhone o un iPad (que se presenta como Mac con pantalla tactil). */
export function isIos(nav) {
  if (!nav) return false
  const ua = nav.userAgent || ''
  if (/iPhone|iPad|iPod/i.test(ua)) return true
  return /Macintosh/i.test(ua) && (nav.maxTouchPoints || 0) > 1
}

/** Si la pagina ya corre como app instalada (sin barra del navegador). */
export function isStandalone(win) {
  if (win.navigator && win.navigator.standalone === true) return true
  try {
    return ['fullscreen', 'standalone'].some(
      (mode) => win.matchMedia && win.matchMedia(`(display-mode: ${mode})`).matches
    )
  } catch {
    return false
  }
}

/** Si se puede pedir pantalla completa (Android, la PC, el iPad; el iPhone no). */
export function canFullscreen(doc) {
  const root = doc.documentElement
  return !!(
    (doc.fullscreenEnabled || doc.webkitFullscreenEnabled) &&
    (root.requestFullscreen || root.webkitRequestFullscreen)
  )
}

/** El elemento a pantalla completa, o null. */
export function fullscreenOf(doc) {
  return doc.fullscreenElement || doc.webkitFullscreenElement || null
}

/**
 * Pide la pantalla completa y, en Android, traba la pantalla acostada (solo
 * anda a pantalla completa). Devuelve { fullscreen, locked }; nunca falla.
 */
export async function goFullscreen(win, { landscape = true } = {}) {
  const doc = win.document
  const root = doc.documentElement
  let fullscreen = !!fullscreenOf(doc)
  if (!fullscreen) {
    try {
      if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' })
      else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen()
      fullscreen = !!fullscreenOf(doc)
    } catch {
      fullscreen = false
    }
  }
  let locked = false
  const orientation = win.screen && win.screen.orientation
  if (fullscreen && landscape && orientation && typeof orientation.lock === 'function') {
    try {
      await orientation.lock('landscape')
      locked = true
    } catch {
      // Una tableta o la PC no traban: queda como este.
    }
  }
  return { fullscreen, locked }
}

/** Sale de la pantalla completa y suelta la traba de la pantalla. */
export async function leaveFullscreen(win) {
  const doc = win.document
  const orientation = win.screen && win.screen.orientation
  try {
    if (orientation && typeof orientation.unlock === 'function') orientation.unlock()
  } catch {
    // Sin traba no hay nada que soltar.
  }
  try {
    if (doc.exitFullscreen && doc.fullscreenElement) {
      await doc.exitFullscreen()
    } else if (doc.webkitExitFullscreen && doc.webkitFullscreenElement) {
      await doc.webkitExitFullscreen()
    }
  } catch {
    // Ya habia salido.
  }
}

/**
 * Instalar como app: guarda el beforeinstallprompt de Chrome (Android, la PC)
 * para mostrarlo con un boton propio. onChange() avisa cuando aparece o se va.
 * Devuelve available() y prompt() (resuelve 'accepted', 'dismissed' o
 * 'unavailable').
 */
export function createInstall(win, onChange = () => {}) {
  let deferred = null
  let installed = false
  win.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event
    onChange()
  })
  win.addEventListener('appinstalled', () => {
    deferred = null
    installed = true
    onChange()
  })
  return {
    available: () => !!deferred && !installed,
    installed: () => installed,
    setOnChange(fn) {
      onChange = fn
    },
    async prompt() {
      if (!deferred) return 'unavailable'
      const event = deferred
      deferred = null
      try {
        event.prompt()
        const choice = await event.userChoice
        onChange()
        return (choice && choice.outcome) || 'dismissed'
      } catch {
        onChange()
        return 'unavailable'
      }
    }
  }
}
