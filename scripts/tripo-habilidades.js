// Las habilidades de la partida (L8, lib/skills.js) en la pagina: el panel de
// la pantalla de habilidades (tecla C) y las tres activas en la pelea.
//
// La pagina (tripo-heroe.html) lo arma una vez con createSkills(ctx) y en cada
// cuadro de la partida llama a sync(st, session):
//
//  - Con la pantalla de habilidades abierta en el juego (st.overlay 'skills')
//    muestra el panel y devuelve true, y la pagina no abre la pantalla de
//    texto. El panel lee el modelo del juego (session.runa.skillsModel(), lo
//    mismo que dibuja la terminal) y actua con las teclas de la terminal:
//    Enter aprende, X reasigna (con Sira o Theryn al lado), Esc cierra. Lo
//    unico que escribe en el modelo es skillsCursor, al elegir una fila.
//  - En una pelea (la del campo en 3D o contra el Coloso), si se aprendio
//    alguna activa, muestra las tres: en la PC una barra con sus teclas 1, 2
//    y 3; en el telefono un boton Hab que abre un anillo de tres botones. Cada
//    boton hace lo mismo que su tecla (ctx.act): en la pelea en 3D sale en el
//    proximo turno, como la pocion; contra el Coloso, ya. Un boton apagado dice
//    cuanto falta (st.skills.bar, de Runa.skillBar).
//  - En un duelo van la tecnica (1) y el golpe de escudo (2) solo si los dos
//    lados las acordaron (L8, fase 2): un cartel dice acordadas o apagadas.
//
// Recibe `ctx`: L(en, es), tr(texto) (traduce lo que dice el juego), act(kind)
// ('tech', 'bash' o 'wind') y inFight(st) (si hay una pelea que muestra la
// pagina). window.runaSkills() cuenta que muestra, para probarlo.

import { newLine } from './grupo-datos.js'

// Este modulo corre en el navegador; el lint del repo lo revisa como codigo de Node.
const { document, performance } = globalThis

const CSS = `
.hab {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: min(560px, calc(100vw - 24px));
  max-height: calc(100vh / var(--hud, 1) - 24px);
  zoom: var(--hud, 1);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  padding: 0;
  background: var(--ui-surface-solid, rgba(18, 14, 9, 0.97));
  color: var(--ui-ink, #efe6cc);
  border: 2px solid var(--ui-edge, #a8843a);
  border-radius: var(--ui-r, 14px);
  box-shadow: var(--ui-outline, none), var(--ui-drop, none);
  z-index: 6;
  font: 14px/1.4 ui-monospace, Menlo, Consolas, monospace;
}
.hab[hidden], .hab-bar[hidden], .hab-ring[hidden], .hab-toggle[hidden] { display: none; }
.hab-head { flex: none; display: flex; align-items: center; gap: 10px; padding: 10px 16px 8px; }
.hab-head h2 { margin: 0; font-size: 16px; letter-spacing: 1px; color: var(--ui-gold-hi, #f6dc8f); }
.hab-pts { flex: 1; color: var(--ui-label, #cfc4a4); }
.hab-pts b { color: #8fd18a; }
.hab button { font: inherit; color: inherit; cursor: pointer; }
.hab-close {
  background: none; border: 1px solid var(--ui-edge, #a8843a); border-radius: 8px;
  padding: 4px 10px; min-height: 40px;
}
/* Lo del medio se desliza; el titulo y los botones quedan siempre a la vista. */
.hab-body {
  flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain;
  padding: 2px 16px 10px;
}
.hab-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.hab-row {
  width: 100%; display: grid; grid-template-columns: 30px 1fr auto; align-items: center;
  gap: 8px; text-align: left; padding: 8px 10px; min-height: 48px; box-sizing: border-box;
  background: rgba(0, 0, 0, 0.3); border: 1px solid rgba(168, 132, 58, 0.35); border-radius: 10px;
}
.hab-row.on { border-color: var(--ui-gold-hi, #f6dc8f); background: rgba(52, 40, 16, 0.85); }
.hab-row.zero { opacity: 0.72; }
.hab-key {
  display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 6px;
  border: 1px solid var(--ui-edge, #a8843a); color: var(--ui-gold-hi, #f6dc8f); font-weight: bold;
}
.hab-key.passive { border-style: dashed; color: var(--ui-label, #cfc4a4); }
.hab-name small { display: block; color: var(--ui-label, #cfc4a4); font-size: 12px; }
.hab-pips { letter-spacing: 2px; color: var(--ui-gold-hi, #f6dc8f); white-space: nowrap; }
.hab-pips i { font-style: normal; color: #4b4436; }
.hab-detail { margin: 12px 0 0; padding: 10px; border-top: 1px solid rgba(168, 132, 58, 0.35); }
.hab-detail p { margin: 2px 0; }
.hab-detail .next { color: #8fd18a; }
.hab-detail .no { color: #e07a6a; }
.hab-foot {
  flex: none; display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
  padding: 8px 16px 10px; border-top: 1px solid rgba(168, 132, 58, 0.35);
}
.hab-foot button {
  min-height: 44px; padding: 6px 14px; border-radius: 10px;
  border: 1px solid var(--ui-edge, #a8843a); background: rgba(0, 0, 0, 0.35);
}
.hab-foot button.main {
  background: linear-gradient(var(--ui-gold-hi, #f6dc8f), var(--ui-gold-lo, #b8862e));
  color: var(--ui-gold-ink, #1a1409); font-weight: bold;
}
/* Apagado se ve chato, no transparente: el texto se sigue leyendo. */
.hab-foot button:disabled {
  background: rgba(0, 0, 0, 0.35); color: var(--ui-label, #cfc4a4); border-style: dashed;
  cursor: default;
}
.hab-foot kbd { font: inherit; opacity: 0.7; margin-left: 6px; }
.hab-status { flex-basis: 100%; margin: 4px 0 0; min-height: 1.4em; color: var(--ui-label, #cfc4a4); }
.hab-bar {
  position: fixed; left: 50%; bottom: calc(var(--sab, 0px) + 18px); transform: translateX(-50%);
  display: flex; gap: 8px; z-index: 4; pointer-events: auto; zoom: var(--hud, 1);
}
.hab-bar button, .hab-ring button, .hab-toggle {
  font: 12px/1.2 ui-monospace, Menlo, Consolas, monospace; color: var(--ui-ink, #efe6cc);
  background: var(--ui-surface, rgba(18, 14, 9, 0.84)); border: 2px solid var(--ui-edge, #a8843a);
  box-shadow: var(--ui-outline, none), var(--ui-drop, none); cursor: pointer;
}
.hab-bar button { min-width: 112px; padding: 6px 10px; border-radius: 10px; text-align: left; }
.hab-bar kbd, .hab-ring kbd {
  font: inherit; font-weight: bold; color: var(--ui-gold-hi, #f6dc8f); margin-right: 6px;
}
.hab-bar small, .hab-ring small { display: block; color: var(--ui-label, #cfc4a4); }
.hab-bar .ready, .hab-ring .ready { border-color: var(--ui-gold-hi, #f6dc8f); }
.hab-bar .armed, .hab-ring .armed {
  background: linear-gradient(var(--ui-gold-hi, #f6dc8f), var(--ui-gold-lo, #b8862e));
  color: var(--ui-gold-ink, #1a1409);
}
.hab-bar .armed small, .hab-ring .armed small, .hab-bar .armed kbd, .hab-ring .armed kbd {
  color: var(--ui-gold-ink, #1a1409);
}
.hab-bar .off, .hab-ring .off { opacity: 0.5; }
.hab-toggle {
  position: fixed; right: calc(var(--sar, 0px) + var(--gut, 12px));
  bottom: var(--above-ctl, 220px); width: var(--btn, 52px); height: var(--btn, 52px);
  border-radius: 50%; z-index: 4; font-weight: bold; touch-action: manipulation;
}
.hab-toggle[aria-pressed='true'] { border-color: var(--ui-gold-hi, #f6dc8f); }
.hab-ring { position: fixed; right: 0; bottom: 0; width: 0; height: 0; z-index: 4; }
.hab-ring button {
  position: fixed; width: var(--btn, 52px); height: var(--btn, 52px); border-radius: 50%;
  padding: 0; text-align: center; touch-action: manipulation; font-size: 11px;
}
.hab-note {
  position: fixed; left: 50%; top: calc(var(--sat, 0px) + 66px); transform: translateX(-50%);
  z-index: 4; padding: 3px 10px; border-radius: 8px; pointer-events: none; white-space: nowrap;
  font: 12px/1.3 ui-monospace, Menlo, Consolas, monospace; color: var(--ui-label, #cfc4a4);
  background: var(--ui-surface, rgba(18, 14, 9, 0.84)); border: 1px solid rgba(168, 132, 58, 0.5);
  zoom: var(--hud, 1);
}
.hab-note[hidden] { display: none; }
.hab-note.off { color: #e0a06a; }
.hab-ring kbd { display: block; margin: 0; font-size: 15px; }
.hab-ring small { font-size: 10px; }
@media (max-width: 480px) {
  .hab-note { top: calc(var(--sat, 0px) + 98px); }
  .hab-head { flex-wrap: wrap; }
  .hab-head h2 { flex: 1; }
  .hab-pts { order: 3; flex-basis: 100%; }
}
/* Con el dedo en una pantalla grande (tableta): la hoja centrada entre la muesca,
   la isla y la barra de inicio. */
@media (pointer: coarse) and (min-width: 700px) and (min-height: 540px) {
  .hab {
    left: calc(50% + (var(--sal, 0px) - var(--sar, 0px)) / 2);
    top: calc(50% + (var(--sat, 0px) - var(--sab, 0px)) / 2);
    width: min(560px, calc(100vw - 24px - var(--sal, 0px) - var(--sar, 0px)));
    max-height: calc(100vh - 24px - var(--sat, 0px) - var(--sab, 0px));
    max-height: calc(100dvh - 24px - var(--sat, 0px) - var(--sab, 0px));
  }
}
/* Celular y ventanas chicas: el panel ocupa la pantalla, como el inventario
   (inventario.js). El registro, el joystick, el minimapa y los botones quedan
   debajo, sin esconder nada. */
@media (max-width: 699px), (max-height: 539px) {
  .hab {
    inset: 0; left: 0; top: 0; transform: none; width: auto; max-height: none;
    border: 0; border-radius: 0; background: rgb(18, 14, 9);
    padding: max(12px, var(--sat, 0px)) max(12px, var(--sar, 0px))
      max(10px, var(--sab, 0px)) max(12px, var(--sal, 0px));
  }
  .hab-head { padding: 0 4px 8px; }
  /* Se desliza solo la lista: lo que hace la elegida, y por que no se puede aprender,
     queda siempre a la vista. */
  .hab-body { display: flex; flex-direction: column; overflow: hidden; padding: 2px 4px 10px; }
  .hab-list { flex: 0 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; }
  .hab-detail { flex: none; max-height: 50%; overflow: auto; box-sizing: border-box; margin-top: 8px; }
  .hab-foot { padding: 8px 4px 0; }
}
/* Celular acostado: la lista a la izquierda y la elegida a la derecha. */
@media (min-width: 600px) and (max-height: 539px) {
  .hab-body {
    display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr); gap: 12px;
  }
  .hab-list { align-content: start; }
  .hab-detail { max-height: none; margin: 0; padding: 0 0 0 12px; border-top: 0; }
}
@media (pointer: coarse) {
  .hab-head kbd, .hab-foot kbd { display: none; }
  .hab-close { min-height: 44px; min-width: 44px; }
  /* Con un dialogo abierto abajo, el boton no queda encima. */
  body:has(#talk:not([hidden])) .hab-toggle,
  body:has(#bag:not([hidden])) .hab-toggle { visibility: hidden; }
}
/* El boton Hab tiene su lugar: parado, a la derecha del registro, que se
   corre para dejarle la columna; acostado, al final de la columna del medio,
   sobre el piso, y no sobre la ayuda que va encima de los botones. Acostado
   pero alto (tableta partida, 600x540) el boton queda como parado, y el
   registro, que ahi conserva su ancho de escritorio, se angosta hasta el. */
@media (pointer: coarse) and (orientation: portrait) {
  body:has(.hab-toggle:not([hidden])) #log {
    right: calc(var(--sar, 0px) + var(--gut, 12px) + var(--btn, 52px) + var(--gap, 8px));
  }
}
@media (pointer: coarse) and (orientation: landscape) and (min-height: 521px) {
  body:has(.hab-toggle:not([hidden])) #log {
    width: min(
      640px,
      calc(100vw - 16px - var(--sar, 0px) - var(--gut, 12px) - var(--btn, 52px) - var(--gap, 8px))
    );
  }
}
@media (pointer: coarse) and (max-height: 520px) {
  .hab-toggle {
    right: calc(var(--sar, 0px) + var(--gut, 12px) + var(--ctl-w, 180px) + var(--gap, 8px));
    bottom: calc(var(--sab, 0px) + var(--gut, 12px));
  }
  body:has(.hab-toggle:not([hidden])) #log {
    right: calc(
      var(--sar, 0px) + var(--gut, 12px) + var(--ctl-w, 180px) + 2 * var(--gap, 8px) +
        var(--btn, 52px)
    );
  }
}
`

const esc = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
  )
const title = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '')

// Donde va cada boton del anillo alrededor del boton Hab: a la izquierda, en
// diagonal y arriba (en anchos de boton).
const RING = [
  [-1.3, 0],
  [-0.95, -0.95],
  [0, -1.3]
]

export function createSkills(ctx) {
  if (!document || !document.body || !ctx || typeof ctx.L !== 'function') return null
  const L = ctx.L
  const tr = (text) => (text ? String((ctx.tr && ctx.tr(String(text))) || text) : '')
  const coarse = globalThis.matchMedia ? globalThis.matchMedia('(pointer: coarse)') : null
  const touch = () => !!(coarse && coarse.matches)
  // sync corre en cada cuadro: se escribe solo lo que cambia. Esconder y volver
  // a mostrar un boton le hace rehacer el estilo a toda la pagina.
  const setHidden = (element, on) => {
    if (element.hidden !== on) element.hidden = on
  }

  if (!document.getElementById('hab-style')) {
    const style = document.createElement('style')
    style.id = 'hab-style'
    style.textContent = CSS
    document.head.append(style)
  }

  // --- El panel ----------------------------------------------------------------
  const root = document.createElement('section')
  root.className = 'hab'
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.innerHTML =
    '<header class="hab-head"><h2></h2><div class="hab-pts"></div>' +
    '<button type="button" class="hab-close" data-key="escape"></button></header>' +
    '<div class="hab-body"><ul class="hab-list" role="listbox"></ul>' +
    '<article class="hab-detail"></article></div>' +
    '<footer class="hab-foot"><button type="button" class="main" data-key="enter"></button>' +
    '<button type="button" data-key="x"></button><p class="hab-status" aria-live="polite"></p></footer>'
  document.body.append(root)
  const part = (selector) => root.querySelector(selector)
  const ui = {
    title: part('h2'),
    points: part('.hab-pts'),
    close: part('.hab-close'),
    body: part('.hab-body'),
    list: part('.hab-list'),
    detail: part('.hab-detail'),
    learn: part('[data-key="enter"]'),
    respec: part('[data-key="x"]'),
    status: part('.hab-status')
  }

  // --- La barra (PC) y el anillo (telefono) de la pelea --------------------------
  const bar = document.createElement('div')
  bar.className = 'hab-bar'
  bar.hidden = true
  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.className = 'hab-toggle'
  toggle.hidden = true
  const ring = document.createElement('div')
  ring.className = 'hab-ring'
  ring.hidden = true
  // En un duelo: si las activas quedaron acordadas con el rival (L8, fase 2).
  const note = document.createElement('div')
  note.className = 'hab-note'
  note.hidden = true
  note.setAttribute('aria-live', 'polite')
  document.body.append(bar, toggle, ring, note)
  const KINDS = ['tech', 'bash', 'wind']
  const barButtons = {}
  const ringButtons = {}
  for (const kind of KINDS) {
    for (const [holder, list] of [
      [bar, barButtons],
      [ring, ringButtons]
    ]) {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.skill = kind
      holder.append(b)
      list[kind] = b
    }
  }

  let session = null
  let shown = false
  let model = null
  let drawn = ''
  // La fila elegida la ultima vez que se dibujo: si cambia, queda a la vista.
  let cursor = -1
  let heard = null
  let ringOpen = false
  let barKey = ''
  let lastBar = []
  // Lo que hace el boton Hab: 'fight' abre el anillo, 'roam' la pantalla.
  let mode = null

  function runaOpen() {
    const runa = session && session.runa
    return runa && runa.skillsOpen ? runa : null
  }

  function press(key) {
    if (runaOpen()) session.press(key)
  }

  function choose(index) {
    const runa = runaOpen()
    if (!runa || !(index >= 0 && index < 6)) return false
    runa.skillsCursor = index
    return true
  }

  root.addEventListener('click', (event) => {
    const target = event.target.closest('[data-key], [data-index]')
    if (!target || !root.contains(target)) return
    if (target.blur) target.blur()
    if (target.dataset.key) press(target.dataset.key)
    else choose(Number(target.dataset.index))
  })
  // Doble clic (o doble toque) en una fila: aprender.
  root.addEventListener('dblclick', (event) => {
    const target = event.target.closest('[data-index]')
    if (target && root.contains(target) && choose(Number(target.dataset.index))) press('enter')
  })

  function use(event) {
    const target = event.target.closest('[data-skill]')
    if (!target) return
    event.preventDefault()
    if (target.blur) target.blur()
    if (typeof ctx.act === 'function') ctx.act(target.dataset.skill)
  }
  bar.addEventListener('click', use)
  ring.addEventListener('click', use)
  toggle.addEventListener('click', () => {
    if (toggle.blur) toggle.blur()
    // Caminando, el boton abre la pantalla de habilidades (la tecla C).
    if (mode === 'roam') {
      if (session) session.press('c')
      return
    }
    ringOpen = !ringOpen
    barKey = ''
    paintFight(lastBar, true)
  })

  // --- Dibujo del panel ----------------------------------------------------------

  function pips(rank, max) {
    return '#'.repeat(rank) + `<i>${'-'.repeat(Math.max(0, max - rank))}</i>`
  }

  function paint(runa) {
    const m = model
    ui.title.textContent = L('[ SKILLS ]', '[ HABILIDADES ]')
    root.setAttribute('aria-label', L('Skills', 'Habilidades'))
    ui.points.innerHTML = `${esc(L('Free points', 'Puntos libres'))}: <b>${esc(m.free)}</b> &middot; ${esc(L('Lv', 'Nv'))} ${esc(m.level)}`
    ui.close.innerHTML = `${esc(L('Close', 'Cerrar'))}<kbd> Esc</kbd>`
    const key = JSON.stringify([m.rows, m.cursor, m.free, m.respec, L('a', 'b')])
    if (key !== drawn) {
      drawn = key
      ui.list.innerHTML = m.rows
        .map((row, index) => {
          const tag = row.kind === 'active' ? L('active', 'activa') : L('passive', 'pasiva')
          const keyBadge = row.key
            ? `<span class="hab-key">${esc(row.key)}</span>`
            : '<span class="hab-key passive">~</span>'
          return (
            `<li><button type="button" class="hab-row${index === m.cursor ? ' on' : ''}${row.rank ? '' : ' zero'}"` +
            ` data-index="${index}" role="option" aria-selected="${index === m.cursor}">` +
            `${keyBadge}<span class="hab-name">${esc(title(tr(row.name)))}<small>${esc(tag)} &middot; ${esc(tr(row.about))}</small></span>` +
            `<span class="hab-pips">${pips(row.rank, row.max)}</span></button></li>`
          )
        })
        .join('')
      const pick = m.rows[m.cursor] || m.rows[0]
      const lines = []
      if (pick.now) lines.push(`<p>${esc(L('Now', 'Ahora'))}: ${esc(tr(pick.now))}</p>`)
      if (pick.next) {
        lines.push(
          `<p class="${pick.ok ? 'next' : ''}">${esc(L('Rank', 'Rango'))} ${pick.rank + 1}: ${esc(tr(pick.next))}</p>`
        )
        if (!pick.ok && pick.reason) lines.push(`<p class="no">${esc(tr(pick.reason))}</p>`)
      } else lines.push(`<p>${esc(L('Max rank', 'Rango maximo'))}</p>`)
      ui.detail.innerHTML = lines.join('')
      ui.learn.innerHTML = `${esc(L('Learn', 'Aprender'))}<kbd>Enter</kbd>`
      ui.learn.disabled = !pick.ok
      const r = m.respec
      ui.respec.hidden = false
      ui.respec.disabled = !r.smith
      ui.respec.innerHTML = r.smith
        ? r.confirm
          ? `${esc(L(`Confirm: ${r.cost} gold`, `Confirmar: ${r.cost} oro`))}<kbd>X</kbd>`
          : `${esc(L(`Respec with ${r.smith}: ${r.cost} gold`, `Reasignar con ${r.smith}: ${r.cost} oro`))}<kbd>X</kbd>`
        : esc(
            L(`Respec: Sira or Theryn, ${r.cost} gold`, `Reasignar: Sira o Theryn, ${r.cost} oro`)
          )
      // Con las flechas o el joystick, la fila elegida queda a la vista.
      if (m.cursor !== cursor) {
        cursor = m.cursor
        const row = ui.list.querySelector('.on')
        if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' })
      }
    }
    // Lo que dijo el juego desde que se abrio el panel, abajo.
    const log = Array.isArray(runa.log) ? runa.log : []
    if (!heard) heard = log.slice()
    const text = newLine(heard, log)
    ui.status.textContent = text ? tr(text) : ''
  }

  function show() {
    if (shown) return
    shown = true
    root.hidden = false
    drawn = ''
    cursor = -1
    ui.body.scrollTop = 0
  }

  function hide() {
    if (!shown) return
    shown = false
    root.hidden = true
    drawn = ''
    heard = null
    model = null
  }

  // --- Dibujo de la pelea --------------------------------------------------------

  const WORDS = {
    ready: ['ready', 'listo'],
    armed: ['armed', 'armada'],
    used: ['used', 'usado'],
    blocked: ['not yet', 'todavia no'],
    locked: ['-', '-']
  }

  function word(skill) {
    if (skill.state === 'wait') return L(`wait ${skill.wait}`, `espera ${skill.wait}`)
    const pair = WORDS[skill.state] || WORDS.locked
    return L(pair[0], pair[1])
  }

  function paintButton(b, skill) {
    if (!skill || skill.state === 'locked') {
      b.hidden = true
      return
    }
    b.hidden = false
    b.className = skill.state === 'ready' || skill.state === 'armed' ? skill.state : 'off'
    const name = tr(skill.name)
    b.innerHTML = `<kbd>${esc(skill.key)}</kbd>${esc(name)}<small>${esc(word(skill))}</small>`
    const why = skill.reason ? ` (${tr(skill.reason)})` : ''
    b.title = `${name}: ${word(skill)}${why}`
    b.setAttribute('aria-label', b.title)
  }

  function paintFight(list, force = false) {
    lastBar = list
    const live = list.some((skill) => skill.state !== 'locked')
    const phone = touch()
    const key = JSON.stringify([list, live, phone, ringOpen, L('a', 'b')])
    if (key === barKey && !force) return
    barKey = key
    bar.hidden = !live || phone
    toggle.hidden = !live || !phone
    ring.hidden = !live || !phone || !ringOpen
    if (!live) return
    toggle.textContent = L('Skill', 'Hab')
    toggle.setAttribute('aria-pressed', String(ringOpen))
    toggle.setAttribute('aria-label', L('Skills', 'Habilidades'))
    const box = toggle.getBoundingClientRect()
    const unit = box.width || 52
    KINDS.forEach((kind, index) => {
      const skill = list.find((one) => one.id === kind)
      paintButton(barButtons[kind], skill)
      paintButton(ringButtons[kind], skill)
      const b = ringButtons[kind]
      const [dx, dy] = RING[index]
      b.style.left = `${box.left + dx * unit}px`
      b.style.top = `${box.top + dy * unit}px`
    })
  }

  function hideFight() {
    setHidden(bar, true)
    setHidden(toggle, true)
    setHidden(ring, true)
    barKey = ''
    mode = null
  }

  // En el telefono, caminando: el boton Hab abre la pantalla de habilidades.
  let openerText = ''
  function showOpener() {
    const text = L('Skill', 'Hab')
    if (mode === 'roam' && openerText === text) return
    hideFight()
    mode = 'roam'
    openerText = text
    setHidden(toggle, false)
    toggle.textContent = text
    toggle.setAttribute('aria-pressed', 'false')
    toggle.setAttribute('aria-label', L('Skills (C)', 'Habilidades (C)'))
  }

  globalThis.runaSkills = () => ({
    open: shown,
    cursor: model ? model.cursor : null,
    free: model ? model.free : null,
    rows: model ? model.rows.map((row) => `${row.id}:${row.rank}`) : [],
    learn: shown ? !ui.learn.disabled : null,
    status: ui.status.textContent,
    bar: bar.hidden ? null : KINDS.map((kind) => barButtons[kind].title),
    toggle: toggle.hidden ? null : mode,
    ring: ring.hidden ? null : { open: ringOpen, buttons: KINDS.map((k) => ringButtons[k].title) },
    note: note.hidden ? null : note.textContent,
    at: performance.now()
  })

  function sync(st, next) {
    session = next || null
    const runa = session && session.runa
    const paused = document.body.classList.contains('paused')
    // Las activas de la pelea: la del campo en 3D o el Coloso, sin pantallas encima.
    const fightBar = st && st.skills && Array.isArray(st.skills.bar) ? st.skills.bar : []
    const fighting = !!st && !st.title && !st.overlay && !paused && !!ctx.inFight && ctx.inFight(st)
    const roaming =
      !!st && !!runa && !st.title && !st.naming && !st.overlay && !paused && !st.duel && !st.combat
    if (fighting && fightBar.length) {
      if (mode !== 'fight') barKey = ''
      mode = 'fight'
      paintFight(fightBar)
    } else {
      if (!fighting) ringOpen = false
      if (roaming && !fighting && touch()) showOpener()
      else hideFight()
    }
    // En un duelo, si se aprendio la tecnica o el escudo: acordadas o apagadas.
    const duel = fighting && st.skills ? st.skills.duel : null
    const learned = fightBar.some((skill) => skill.id !== 'wind' && skill.rank > 0)
    const noteText =
      duel === null || duel === undefined || !learned
        ? ''
        : duel
          ? L('Skills: agreed (1, 2)', 'Habilidades: acordadas (1, 2)')
          : L('Skills: off in this duel', 'Habilidades: apagadas en este duelo')
    if (note.textContent !== noteText) note.textContent = noteText
    if (note.classList.contains('off') !== (duel === false)) note.classList.toggle('off')
    setHidden(note, !noteText)

    if (!st || !runa || st.title || st.naming || st.overlay !== 'skills') {
      hide()
      return false
    }
    try {
      model = runa.skillsModel()
    } catch {
      // Si el juego cambio de forma, vuelve la pantalla de texto de siempre.
      hide()
      return false
    }
    show()
    paint(runa)
    return true
  }

  return { sync }
}
