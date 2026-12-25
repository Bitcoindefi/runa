// La caja de dialogo de los NPC, como en un RPG clasico: retrato a la
// izquierda, nombre en dorado, el texto que aparece letra por letra al ritmo de
// la voz, una flecha que titila al terminar. Tocar, clic o Enter adelanta: si
// todavia escribe, completa el texto y la voz sigue; si ya termino, cierra.
//
// Todo es perezoso: el manifiesto de voces, el mp3 y el retrato se piden solo
// cuando se habla con ese NPC. Sin mp3 o con el sonido apagado, el texto se
// escribe solo. Sin retrato (no esta en faces del manifiesto), un marco dorado
// con la inicial y ningun pedido.
//
//   const dialogue = createDialogue({ sound: () => settings.sound !== false })
//   dialogue.show({ id: 'cedric', name: 'sir Cedric, square knight', text })
//   dialogue.show({ ..., text: 'bienvenido', voice: 'welcome' })   // lo que se lee y, aparte,
//                     // el texto que nombra la voz: las voces estan grabadas en ingles y el
//                     // manifiesto las busca por esa frase. Sin `voice`, es el mismo texto
//   dialogue.say('dara', text)   // solo la voz, sin abrir la caja (text: una linea o varias,
//                     // como estan en el manifiesto: en ingles)
//   dialogue.hush()              // callarla
//   dialogue.show({ ..., action: { label: 'Hire', run } })   // un boton en la caja:
//                     // tocarlo corre run() y no adelanta ni cierra el texto
//   dialogue.show({ ..., text: [una, otra], choices: ['I accept', 'not now'], cursor,
//     choose: (index) => {} })   // la charla: las respuestas son botones, y mientras
//                     // esten la caja no se cierra sola: eso lo decide el juego
//   dialogue.mark(1)    // la respuesta marcada con las flechas
//   dialogue.writing()  // true mientras el texto todavia se escribe
//   dialogue.open()   // true mientras la caja esta a la vista
//   dialogue.onTop()  // true si la caja va arriba (celular): tapa lo de arriba
//   dialogue.hide()

// En el celular, o con el dedo, la caja va arriba, debajo de la ficha, para no
// tapar los botones de abajo.
const TOP = '(max-width: 700px), (pointer: coarse)'

const CSS = `
#dialogo {
  position: fixed;
  left: 50%;
  bottom: 72px;
  transform: translateX(-50%);
  width: min(620px, calc(100vw - 32px));
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 18px;
  background: linear-gradient(180deg, rgba(22, 18, 12, 0.94), rgba(10, 8, 6, 0.94));
  border: 2px solid #c9a24a;
  border-radius: 8px;
  box-shadow: 0 0 0 1px #3a2c10, 0 8px 24px rgba(0, 0, 0, 0.6);
  color: #f3ead6;
  font: 16px/1.4 Georgia, 'Times New Roman', serif;
  z-index: 40;
  zoom: var(--hud, 1);
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
#dialogo[hidden] { display: none; }
#dialogo .dice { flex: none; display: flex; gap: 12px; align-items: flex-start; }
#dialogo .cara {
  flex: 0 0 auto;
  width: 84px;
  height: 84px;
  border: 2px solid #c9a24a;
  border-radius: 6px;
  background: radial-gradient(circle, #3b2e16, #120d06);
  overflow: hidden;
  display: grid;
  place-items: center;
  color: #e7c56a;
  font: bold 40px Georgia, serif;
}
#dialogo .cara img { width: 100%; height: 100%; object-fit: cover; display: block; }
#dialogo .cuerpo { flex: 1; min-width: 0; }
#dialogo .nombre { color: #e7c56a; font-weight: bold; letter-spacing: 0.02em; }
#dialogo .texto { margin: 4px 0 0; min-height: 2.8em; white-space: pre-line; }
/* Lo que falta escribir ya ocupa su lugar: los botones de abajo no se corren. */
#dialogo .falta { visibility: hidden; }
#dialogo .nota { display: block; margin-top: 4px; color: #a99a7a; font-size: 13px; }
#dialogo .nota:empty { display: none; }
#dialogo .accion {
  display: block;
  margin-top: 8px;
  min-height: 36px;
  padding: 4px 16px;
  border: 1px solid #e7c56a;
  border-radius: 6px;
  background: linear-gradient(180deg, #4a3816, #2a1f0c);
  color: #f7dc92;
  font: inherit;
  font-weight: bold;
  cursor: pointer;
  touch-action: manipulation;
}
#dialogo .accion[hidden] { display: none; }
#dialogo .accion:active { background: #5a4520; }
#dialogo .accion:focus-visible { outline: 3px solid #fff0bf; outline-offset: 2px; }
/* La charla: las respuestas van abajo, a todo el ancho. Si no entran, corren adentro. */
#dialogo.elige { padding-bottom: 14px; max-height: calc(100dvh / var(--hud, 1) - 150px); }
#dialogo:not(.elige) .respuestas { display: none; }
#dialogo .respuestas {
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin: 0;
  padding: 2px;
  overflow-y: auto;
  overscroll-behavior: contain;
  touch-action: pan-y;
}
/* Hay mas abajo de lo que entra: el borde se apaga. */
#dialogo .respuestas.sigue {
  -webkit-mask-image: linear-gradient(#000 calc(100% - 36px), rgba(0, 0, 0, 0.25));
  mask-image: linear-gradient(#000 calc(100% - 36px), rgba(0, 0, 0, 0.25));
}
#dialogo .respuestas button {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  padding: 4px 12px;
  border: 1px solid #6d5728;
  border-radius: 6px;
  background: rgba(58, 44, 16, 0.6);
  color: #f3ead6;
  font: inherit;
  text-align: left;
  cursor: pointer;
  touch-action: pan-y;
}
#dialogo .respuestas button:hover { background: rgba(90, 69, 32, 0.8); }
#dialogo .respuestas button.marcada {
  border-color: #e7c56a;
  background: linear-gradient(180deg, #4a3816, #2a1f0c);
  color: #f7dc92;
  box-shadow: 0 0 0 1px #e7c56a;
}
#dialogo .respuestas kbd { font: inherit; font-size: 13px; color: #c9a24a; }
#dialogo .flecha {
  position: absolute;
  right: 12px;
  bottom: 4px;
  color: #e7c56a;
  font-size: 14px;
  animation: dialogo-titila 0.8s steps(2, start) infinite;
}
#dialogo .flecha[hidden] { display: none; }
@keyframes dialogo-titila { to { visibility: hidden; } }
@media ${TOP} {
  #dialogo {
    bottom: auto;
    top: calc(env(safe-area-inset-top, 0px) + 64px);
    width: calc(100vw - 32px);
    font-size: 15px;
    padding: 10px 10px 16px;
  }
  #dialogo .dice { gap: 10px; }
  #dialogo .cara { width: 64px; height: 64px; font-size: 30px; }
  #dialogo .accion { min-height: 44px; min-width: 120px; }
  /* Debajo del minimapa (atlas.js) y sin tapar los controles. */
  #dialogo.elige {
    padding-bottom: 10px;
    max-height: calc(100dvh - env(safe-area-inset-top, 0px) - 128px - 190px);
  }
  #dialogo .respuestas { grid-template-columns: 1fr; }
  #dialogo .respuestas button { min-height: 44px; }
  #dialogo .respuestas kbd { display: none; }
}
/* En un telefono angosto (360 px) las cuatro respuestas entran sin deslizar: el boton
   de la caja va en el renglon del nombre y cada respuesta baja a 40 px. */
@media (max-width: 400px) {
  #dialogo .cuerpo {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 8px;
    align-items: center;
  }
  #dialogo .texto, #dialogo .nota { grid-column: 1 / -1; }
  #dialogo .accion {
    grid-column: 2; grid-row: 1; margin: 0; min-width: 0; min-height: 40px; padding: 4px 12px;
  }
  #dialogo .respuestas button { min-height: 40px; }
}
/* En un telefono acostado el boton va al costado: abajo haria crecer la caja hasta los
   botones de la grilla. */
@media (pointer: coarse) and (max-height: 520px) {
  #dialogo .accion { position: absolute; top: 10px; right: 10px; margin: 0; }
  #dialogo:has(.accion:not([hidden])) .cuerpo { padding-right: 132px; }
  #dialogo.elige {
    top: calc(env(safe-area-inset-top, 0px) + 12px);
    max-height: calc(100dvh - env(safe-area-inset-top, 0px) - 12px - 146px);
    gap: 6px;
    padding: 8px 10px;
  }
  #dialogo.elige .texto { min-height: 0; }
  #dialogo .respuestas { grid-template-columns: 1fr 1fr; }
  #dialogo .respuestas button { min-height: 40px; }
}
`

// El mp3 (relativo a assets/voces-npc) con el que `id` dice ese texto, o null. Lo que dicen
// varios (own) va por NPC; lo demas, por el texto solo (lines). El texto es el que nombra
// la voz: la frase en ingles, se lea en el idioma que se lea.
export function voiceFile(data, id, text) {
  const own = data && data.own && data.own[id]
  return (own && own[text]) || (data && data.lines && data.lines[text]) || null
}

export function createDialogue({
  sound = () => true,
  voices = 'assets/voces-npc/',
  faces = 'assets/retratos-npc/',
  win = globalThis.window,
  doc = win.document
} = {}) {
  const voicesRoot = new URL(voices, doc.baseURI)
  const facesRoot = new URL(faces, doc.baseURI)
  const style = doc.createElement('style')
  style.textContent = CSS
  doc.head.append(style)

  const box = doc.createElement('div')
  box.id = 'dialogo'
  box.hidden = true
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-live', 'polite')
  const face = doc.createElement('div')
  face.className = 'cara'
  const body = doc.createElement('div')
  body.className = 'cuerpo'
  const name = doc.createElement('div')
  name.className = 'nombre'
  const words = doc.createElement('p')
  words.className = 'texto'
  const small = doc.createElement('small')
  small.className = 'nota'
  const arrow = doc.createElement('span')
  arrow.className = 'flecha'
  arrow.textContent = '▼'
  const act = doc.createElement('button')
  act.type = 'button'
  act.className = 'accion'
  act.hidden = true
  body.append(name, words, small, act)
  const says = doc.createElement('div')
  says.className = 'dice'
  says.append(face, body)
  const answers = doc.createElement('div')
  answers.className = 'respuestas'
  box.append(says, answers, arrow)
  doc.body.append(box)

  let manifest = null
  let audio = null
  let full = ''
  let shown = 0
  let speed = 32
  let started = 0
  let frame = 0
  let onClose = null
  let onAction = null
  let onChoose = null

  // El manifiesto se pide una sola vez: al empezar la partida (preload) o, si
  // no, la primera vez que alguien habla. Si la red falla, se vuelve a pedir la
  // proxima vez (un 404 si queda como nulo).
  function loadManifest() {
    if (!manifest) {
      // Siempre el de ahora: dice que mp3 hay y su version.
      manifest = fetch(new URL('manifest.json', voicesRoot), { cache: 'no-cache' })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => {
          manifest = null
          return null
        })
    }
    return manifest
  }

  // Quien esta diciendo sus lineas: al callarlo no sigue con la que falta.
  let saying = null
  function hush() {
    saying = null
    if (!audio) return
    audio.pause()
    audio.src = ''
    audio = null
  }

  // El retrato se pide solo si esta en faces del manifiesto (un manifiesto viejo
  // sin la lista lo pide igual). Si mientras tanto habla otro, no se mezclan.
  let faceId = ''
  function setFace(id, label) {
    const initial = (
      label.replace(/^(sir|sister|hermana|king|rey)\s+/i, '')[0] || '?'
    ).toUpperCase()
    faceId = id || ''
    face.replaceChildren()
    face.textContent = initial
    if (!id) return
    loadManifest().then((data) => {
      const faces = data && data.faces
      if (faceId !== id || (Array.isArray(faces) && !faces.includes(id))) return
      const img = doc.createElement('img')
      img.alt = ''
      img.decoding = 'async'
      img.onload = () => {
        if (faceId === id) face.replaceChildren(img)
      }
      img.src = new URL(id + '.webp', facesRoot).href
    })
  }

  const written = doc.createTextNode('')
  const missing = doc.createElement('span')
  missing.className = 'falta'
  missing.setAttribute('aria-hidden', 'true')
  words.append(written, missing)
  function write(count) {
    shown = count
    written.data = full.slice(0, shown)
    missing.textContent = full.slice(shown)
  }

  function tick(now) {
    if (box.hidden) return
    const count = Math.min(full.length, Math.floor(((now - started) / 1000) * speed))
    if (count !== shown) write(count)
    if (shown < full.length) frame = win.requestAnimationFrame(tick)
    else arrow.hidden = !!onChoose
  }

  function finish() {
    win.cancelAnimationFrame(frame)
    write(full.length)
    // Con respuestas para elegir, la flecha no va: Enter dice la marcada.
    arrow.hidden = !!onChoose
  }

  // La direccion del mp3 con el que `id` dice ese texto, o null. La version (v) de esa
  // persona va en la direccion: un mp3 grabado otra vez no sale del cache del navegador.
  function voiceOf(data, id, text) {
    const file = voiceFile(data, id, text)
    if (!file) return null
    const url = new URL(file, voicesRoot)
    const version = data.v && data.v[file.split('/')[0]]
    if (version) url.searchParams.set('v', version)
    return url.href
  }

  // La voz del NPC, una linea detras de otra, en lugar de la que este sonando. En la
  // primera sin voz se calla. `pace` recibe cuanto dura la primera.
  async function speak(id, said, pace) {
    hush()
    const mine = (saying = {})
    const data = await loadManifest()
    const next = (index) => {
      if (saying !== mine || index >= said.length) return
      const url = voiceOf(data, id, said[index])
      if (!url || !sound()) return
      const voice = (audio = new win.Audio(url))
      voice.addEventListener('loadedmetadata', () => {
        const known = isFinite(voice.duration) && voice.duration > 0
        if (!index && pace && audio === voice && known) pace(voice.duration)
      })
      voice.addEventListener('ended', () => {
        if (audio === voice) next(index + 1)
      })
      voice.play().catch(() => {})
    }
    next(0)
  }

  // La voz sola, sin abrir la caja: el que se contrata o se va, o la charla con la
  // pantalla de texto a la vista.
  const say = (id, text) => speak(id, [].concat(text))

  // Las respuestas de la charla, o ninguna.
  function setChoices(choices, choose) {
    onChoose = choices && choices.length && typeof choose === 'function' ? choose : null
    box.classList.toggle('elige', !!onChoose)
    answers.replaceChildren(
      ...(onChoose ? choices : []).map((text, index) => {
        const button = doc.createElement('button')
        button.type = 'button'
        // Las flechas y los numeros eligen: Tab no hace falta.
        button.tabIndex = -1
        const number = doc.createElement('kbd')
        number.textContent = String(index + 1)
        const label = doc.createElement('span')
        label.textContent = text
        button.append(number, label)
        button.addEventListener('click', () => {
          button.blur()
          if (!box.hidden && onChoose) onChoose(index)
        })
        return button
      })
    )
  }

  function more() {
    const { scrollHeight, scrollTop, clientHeight } = answers
    answers.classList.toggle('sigue', scrollHeight - scrollTop - clientHeight > 6)
  }
  answers.addEventListener('scroll', more, { passive: true })
  win.addEventListener('resize', more)

  function mark(cursor) {
    const buttons = [...answers.children]
    buttons.forEach((button, index) => {
      button.classList.toggle('marcada', index === cursor)
      if (index === cursor) button.setAttribute('aria-current', 'true')
      else button.removeAttribute('aria-current')
    })
    if (cursor > 0 && buttons[cursor]) buttons[cursor].scrollIntoView({ block: 'nearest' })
    else answers.scrollTop = 0
    more()
  }

  // El boton de la caja, o ninguno.
  function setAction(action) {
    if (doc.activeElement === act) act.blur()
    onAction = action && typeof action.run === 'function' ? action.run : null
    act.textContent = onAction ? action.label || '' : ''
    act.hidden = !onAction
  }

  function runAction() {
    // Sin el foco: la tecla que viene es del juego.
    act.blur()
    if (!box.hidden && onAction) onAction()
  }

  // `still`: ya se dijo; vuelve a la vista entero y callado. `voice`: la frase que nombra
  // el mp3 de cada linea de `text`, si no es la misma (en castellano se lee una y suena la
  // grabada en ingles). Una linea sin la suya queda callada, nunca con la voz de otra.
  function show({
    id,
    name: label,
    text,
    voice,
    note,
    close,
    action,
    choices,
    cursor,
    choose,
    still
  } = {}) {
    hush()
    win.cancelAnimationFrame(frame)
    const lines = [].concat(text || []).map(String)
    if (!lines.length) lines.push('...')
    const said = voice === undefined || voice === null ? lines : [].concat(voice).map(String)
    full = lines.join('\n')
    speed = 32
    onClose = close || null
    name.textContent = label || ''
    small.textContent = note || ''
    setAction(action)
    setChoices(choices, choose)
    write(0)
    arrow.hidden = true
    setFace(id, label || '')
    box.hidden = false
    mark(cursor || 0)
    if (still) return finish()
    started = performance.now()
    frame = win.requestAnimationFrame(tick)
    speak(id, said, (seconds) => {
      // Un poco mas rapido que la voz, para que el texto no quede atras. Cuenta las letras
      // que se leen, no las de la frase grabada: una traduccion mas larga se escribe mas
      // rapido y termina con la voz igual.
      speed = Math.max(12, (lines[0].length / seconds) * 1.05)
      started = performance.now() - (shown / speed) * 1000
    })
  }

  function hide() {
    if (box.hidden) return
    hush()
    win.cancelAnimationFrame(frame)
    box.hidden = true
    setAction(null)
    setChoices(null)
    const done = onClose
    onClose = null
    if (done) done()
  }

  // Adelantar: completa el texto y la voz sigue; si ya estaba completo, cierra. Con
  // respuestas para elegir no cierra: falta contestar.
  function advance() {
    if (box.hidden) return false
    if (shown < full.length) finish()
    else if (!onChoose) hide()
    return true
  }

  box.addEventListener('pointerdown', (event) => {
    event.stopPropagation()
    // El toque en el boton es del boton.
    if (act.contains(event.target) || answers.contains(event.target)) return
    event.preventDefault()
    advance()
  })
  act.addEventListener('click', runAction)
  // Con el teclado: Tab va al boton y otro Tab vuelve al juego; con el foco ahi, Enter
  // o Espacio lo aprietan. Antes que la pagina (capture), que usa esas teclas.
  win.addEventListener(
    'keydown',
    (event) => {
      if (box.hidden || act.hidden || event.ctrlKey || event.metaKey || event.altKey) return
      const { target } = event
      if (target && target.closest && target.closest('input, textarea')) return
      const on = doc.activeElement === act
      if (event.key === 'Tab') on ? act.blur() : act.focus()
      else if (on && (event.key === 'Enter' || event.key === ' ')) {
        if (!event.repeat) runAction()
      } else return
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    true
  )

  return {
    show,
    say,
    hush,
    hide,
    advance,
    // Pedir el manifiesto antes de la primera charla, para que la voz y el
    // retrato no esperen la red.
    preload: () => {
      loadManifest()
    },
    mark,
    writing: () => !box.hidden && shown < full.length,
    open: () => !box.hidden,
    onTop: () => !!(win.matchMedia && win.matchMedia(TOP).matches),
    element: box
  }
}
