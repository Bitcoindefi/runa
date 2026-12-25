// El grupo de la partida (lib/party.js) en la pagina: el panel de la tecla U, donde se
// contrata y se despide al aventurero que va con el heroe, y su ficha chica debajo de
// la del heroe.
//
// La pagina (tripo-heroe.html) lo arma una vez con createParty(ctx):
//
//  - sync(st, session), en cada cuadro de la partida: con el grupo abierto en el juego
//    (st.overlay 'party') muestra el panel y devuelve true, y la pagina no abre la
//    pantalla de texto. El panel lee el modelo del juego (session.runa.partyModel(), lo
//    mismo que dibuja la terminal) y actua con las teclas de la terminal: Enter
//    contrata, X despide (las dos piden confirmar) y Esc cierra. Lo unico que escribe
//    en el modelo es partyCursor, al elegir una fila, y ahi borra partyConfirm: lo que
//    se iba a pagar era otro.
//  - hud(st, hp): el HTML de la ficha del companero (nombre, vida y peleas que quedan),
//    o '' si no va nadie. En una pelea, con la vida que tiene ahi; `hp`, si viene, es la
//    que se ve (pradera.js allyHp).
//
// Recibe `ctx`: L(en, es) y tr(texto) (traduce lo que dice el juego). Los textos salen
// de grupo-datos.js, que se prueba en Bare. window.runaGrupo() cuenta que muestra.

import { panelOf, cardOf, cardText, newLine } from './grupo-datos.js'

// Este modulo corre en el navegador; el lint del repo lo revisa como codigo de Node.
const { document, performance } = globalThis

const CSS = `
.grp {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: min(720px, calc(100vw - 24px));
  max-height: calc(100vh / var(--hud, 1) - 24px);
  zoom: var(--hud, 1);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  background: var(--ui-surface-solid, rgba(18, 14, 9, 0.97));
  color: var(--ui-ink, #efe6cc);
  border: 2px solid var(--ui-edge, #a8843a);
  border-radius: var(--ui-r, 14px);
  box-shadow: var(--ui-outline, none), var(--ui-drop, none);
  z-index: 6;
  font: 14px/1.4 ui-monospace, Menlo, Consolas, monospace;
}
.grp[hidden] { display: none; }
.grp button { font: inherit; color: inherit; cursor: pointer; touch-action: manipulation; }
.grp-head { flex: none; display: flex; align-items: center; gap: 10px; padding: 10px 16px 8px; }
.grp-head h2 { margin: 0; font-size: 16px; letter-spacing: 1px; color: var(--ui-gold-hi, #f6dc8f); }
.grp-gold { flex: 1; color: var(--ui-label, #cfc4a4); }
.grp-close {
  background: none; border: 1px solid var(--ui-edge, #a8843a); border-radius: 8px;
  padding: 4px 10px; min-width: 44px; min-height: 44px;
}
/* Lo del medio se desliza; el titulo y los botones quedan siempre a la vista. */
.grp-body {
  flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain;
  display: grid; gap: 10px; align-content: start; padding: 2px 16px 10px;
}
.grp-mate {
  margin: 0 0 8px; padding: 8px 10px; border: 1px solid rgba(168, 132, 58, 0.6);
  border-radius: 10px; background: rgba(0, 0, 0, 0.3);
}
.grp-mate p { margin: 0; }
.grp-mate small, .grp-row small { display: block; color: var(--ui-label, #cfc4a4); font-size: 12px; }
.grp-mate .out { color: #f0a090; }
.grp-life {
  position: relative; height: 16px; margin: 6px 0 4px; background: #1a1a1c;
  border: 1px solid rgba(168, 132, 58, 0.5);
}
.grp-life i { position: absolute; inset: 0 auto 0 0; background: #3f7d57; }
.grp-life span { position: relative; padding-left: 6px; font-size: 12px; line-height: 16px; }
.grp-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.grp-row {
  width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px;
  align-items: center; text-align: left; padding: 6px 10px; min-height: 52px;
  box-sizing: border-box; background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(168, 132, 58, 0.35); border-radius: 10px;
}
.grp-row.on { border-color: var(--ui-gold-hi, #f6dc8f); background: rgba(52, 40, 16, 0.85); }
.grp-row.on b::before { content: '> '; }
.grp-row b { color: var(--ui-gold-hi, #f6dc8f); }
.grp-row em { font-style: normal; color: var(--ui-label, #cfc4a4); }
.grp-pay { text-align: right; white-space: nowrap; }
.grp-pay .state { color: var(--ui-ink, #efe6cc); }
.grp-row.ok .state, .grp-row.hired .state { color: #8fd18a; }
.grp-detail { margin: 0; padding: 8px 10px; border-top: 1px solid rgba(168, 132, 58, 0.35); }
.grp-detail p { margin: 2px 0; }
.grp-detail .yes { color: #8fd18a; }
.grp-detail .no { color: #f0a090; }
.grp-foot {
  flex: none; display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
  padding: 8px 16px 10px; border-top: 1px solid rgba(168, 132, 58, 0.35);
}
.grp-foot button {
  min-height: 44px; padding: 6px 14px; border-radius: 10px;
  border: 1px solid var(--ui-edge, #a8843a); background: rgba(0, 0, 0, 0.35);
}
.grp-foot button[hidden] { display: none; }
.grp-foot button.main {
  background: linear-gradient(var(--ui-gold-hi, #f6dc8f), var(--ui-gold-lo, #b8862e));
  color: var(--ui-gold-ink, #1a1409); font-weight: bold;
}
/* Apagado se ve chato, no transparente: el texto se sigue leyendo. */
.grp-foot button:disabled {
  background: rgba(0, 0, 0, 0.35); color: var(--ui-label, #cfc4a4); border-style: dashed;
  cursor: default;
}
.grp-foot button.sure { outline: 2px dashed var(--ui-gold-hi, #f6dc8f); outline-offset: 2px; }
.grp kbd { font: inherit; opacity: 0.7; margin-left: 6px; }
.grp-status { flex-basis: 100%; margin: 0; min-height: 1.4em; }
/* A lo ancho, los aventureros a la izquierda y el elegido a la derecha. */
@media (min-width: 700px), (min-width: 600px) and (max-height: 539px) {
  .grp-body { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); }
  .grp-detail { position: sticky; top: 0; align-self: start; border-top: 0; }
}
/* Con el dedo en una pantalla grande (tableta): la hoja centrada entre la muesca,
   la isla y la barra de inicio. */
@media (pointer: coarse) and (min-width: 700px) and (min-height: 540px) {
  .grp {
    left: calc(50% + (var(--sal, 0px) - var(--sar, 0px)) / 2);
    top: calc(50% + (var(--sat, 0px) - var(--sab, 0px)) / 2);
    width: min(720px, calc(100vw - 24px - var(--sal, 0px) - var(--sar, 0px)));
    max-height: calc(100vh - 24px - var(--sat, 0px) - var(--sab, 0px));
    max-height: calc(100dvh - 24px - var(--sat, 0px) - var(--sab, 0px));
  }
}
/* Celular y ventanas chicas: el panel ocupa la pantalla, como el inventario
   (inventario.js). El registro, el joystick, el minimapa y los botones quedan
   debajo, sin esconder nada. */
@media (max-width: 699px), (max-height: 539px) {
  .grp {
    inset: 0; left: 0; top: 0; transform: none; width: auto; max-height: none;
    border: 0; border-radius: 0; background: rgb(18, 14, 9);
    padding: max(12px, var(--sat, 0px)) max(12px, var(--sar, 0px))
      max(10px, var(--sab, 0px)) max(12px, var(--sal, 0px));
  }
  .grp-head { padding: 0 4px 8px; }
  .grp-body { padding: 2px 4px 10px; }
  .grp-foot { padding: 8px 4px 0; }
}
/* En una columna el elegido va debajo de la lista y siempre a la vista, con el por que
   no se puede contratar: lo que se desliza es solo la lista. */
@media (max-width: 599px), (max-width: 699px) and (min-height: 540px) {
  .grp-body { display: flex; flex-direction: column; overflow: hidden; padding-bottom: 14px; }
  .grp-pack { flex: 0 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; }
  .grp-detail { flex: none; max-height: 45%; overflow: auto; box-sizing: border-box; }
}
@media (pointer: coarse) {
  .grp kbd { display: none; }
}
@media (max-width: 480px) {
  .grp-pay { max-width: 88px; white-space: normal; }
}
@media (max-height: 520px) {
  .grp-head { padding: 0 4px 4px; }
  .grp-body { padding: 2px 4px 6px; }
  .grp-foot { padding: 6px 4px 0; }
}
/* La ficha del companero, debajo de las barras del heroe. */
.grp-card { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
.grp-card .bar { flex: 1 1 auto; min-width: 84px; margin-top: 0; }
.grp-card .bar i { background: #3f7d57; }
.grp-card .bar span { white-space: nowrap; }
.grp-card small { flex: none; font-size: 11px; color: var(--dim, #7a7a72); white-space: nowrap; }
.grp-card.dim { opacity: 0.7; }
.grp-card.out .bar { border-style: dashed; }
/* Celular parado: la ficha del heroe es un solo renglon y la del companero cuelga
   debajo, sin apretarla. La ayuda de la pelea (pradera.js) baja para no taparla. */
@media (pointer: coarse) and (orientation: portrait) {
  #stats .grp-card {
    position: absolute; left: -1px; right: -1px; top: calc(100% + 4px); min-width: 200px;
    margin: 0; padding: 3px 8px; box-sizing: border-box;
    background: var(--panel); border: 1px solid var(--line);
  }
  body:has(.grp-card) #meadow-hint.fight { top: calc(var(--sat) + var(--gut) + 110px); }
}
`

const esc = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
  )

// Entre pedir confirmar y confirmar pasa al menos esto: un doble toque no paga.
const SURE_MS = 350

export function createParty(ctx) {
  if (!document || !document.body || !ctx || typeof ctx.L !== 'function') return null
  const L = ctx.L
  const tr = (text) => (text ? String((ctx.tr && ctx.tr(String(text))) || text) : '')

  if (!document.getElementById('grp-style')) {
    const style = document.createElement('style')
    style.id = 'grp-style'
    style.textContent = CSS
    document.head.append(style)
  }

  const root = document.createElement('section')
  root.className = 'grp'
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.innerHTML =
    '<header class="grp-head"><h2></h2><div class="grp-gold"></div>' +
    '<button type="button" class="grp-close" data-key="escape"></button></header>' +
    '<div class="grp-body"><div class="grp-pack"><article class="grp-mate"></article>' +
    '<ul class="grp-list" role="listbox"></ul></div><article class="grp-detail"></article></div>' +
    '<footer class="grp-foot"><button type="button" class="main" data-key="enter"></button>' +
    '<button type="button" class="bye" data-key="x"></button>' +
    '<p class="grp-status" aria-live="polite"></p></footer>'
  document.body.append(root)
  const part = (selector) => root.querySelector(selector)
  const ui = {
    title: part('h2'),
    gold: part('.grp-gold'),
    close: part('.grp-close'),
    body: part('.grp-body'),
    mate: part('.grp-mate'),
    list: part('.grp-list'),
    detail: part('.grp-detail'),
    hire: part('[data-key="enter"]'),
    dismiss: part('[data-key="x"]'),
    status: part('.grp-status')
  }

  let session = null
  let shown = false
  let view = null
  let drawn = ''
  // El registro del juego al abrir o al cambiar de fila: lo de despues va abajo.
  let before = null
  let cursor = -1
  let card = null
  let asked = -Infinity

  function runaOpen() {
    const runa = session && session.runa
    return runa && runa.partyOpen ? runa : null
  }

  function press(key) {
    if (runaOpen()) session.press(key)
  }

  function choose(index) {
    const runa = runaOpen()
    if (!runa || !view || !(index >= 0 && index < view.rows.length)) return
    runa.partyCursor = index
    runa.partyConfirm = ''
    // Tocar la misma fila cancela: el pedido de confirmar no queda abajo.
    before = null
  }

  root.addEventListener('click', (event) => {
    const target = event.target.closest('[data-key], [data-index]')
    if (!target || !root.contains(target)) return
    // Con el foco en el boton, Enter o Espacio lo volverian a apretar ademas de ir al
    // juego.
    if (target.blur) target.blur()
    const { key, index } = target.dataset
    if (!key) return choose(Number(index))
    if (key === 'escape') return press(key)
    // Un doble clic o un doble toque no contrata ni despide: confirmar es otro toque.
    const now = performance.now()
    if (event.detail > 1 || now - asked < SURE_MS) return
    asked = now
    press(key)
  })

  // --- Dibujo --------------------------------------------------------------------

  function mateHtml(mate) {
    if (!mate) return `<p>${esc(view.nobody)}</p>`
    const craft = mate.craft ? ` &middot; ${esc(mate.craft)}` : ''
    return (
      `<p><b>${esc(mate.name)}</b>${craft} &middot; ${esc(mate.level)}</p>` +
      `<small>${esc(mate.role)}</small>` +
      `<div class="grp-life"><i style="width:${(mate.share * 100).toFixed(1)}%"></i><span>${esc(mate.life)}</span></div>` +
      `<small>${esc(mate.left)}</small>` +
      (mate.out ? `<p class="out">${esc(mate.out)}</p>` : '')
    )
  }

  function rowHtml(row, index) {
    const on = index === view.cursor
    const kinds = ['grp-row', on && 'on', row.ok && 'ok', row.hired && 'hired']
    return (
      `<li role="none"><button type="button" class="${kinds.filter(Boolean).join(' ')}"` +
      ` data-index="${index}" role="option" aria-selected="${on}">` +
      `<span><b>${esc(row.name)}</b> <em>${esc(row.level)} &middot; ${esc(row.life)}</em>` +
      `<small>${esc(row.role)}</small>` +
      `<small>${esc(row.weapon)}: ${esc(row.blow)}, ${esc(row.reach)}</small></span>` +
      `<span class="grp-pay">${esc(row.price)}<small>${esc(row.fights)}</small>` +
      `<small class="state">${esc(row.state)}</small></span></button></li>`
    )
  }

  function detailHtml(detail) {
    return (
      `<p><b>${esc(detail.name)}</b></p>` +
      detail.lines.map((line) => `<p>${esc(line)}</p>`).join('') +
      (detail.yes ? `<p class="yes">${esc(detail.yes)}</p>` : '') +
      (detail.no ? `<p class="no">${esc(detail.no)}</p>` : '')
    )
  }

  function paint(runa) {
    const log = Array.isArray(runa.log) ? runa.log : []
    const moved = view.cursor !== cursor
    if (moved || !before) before = log.slice()
    cursor = view.cursor
    // Lo que hay que confirmar, o lo ultimo que dijo el juego.
    const status = view.warn || tr(newLine(before, log))
    if (ui.status.textContent !== status) ui.status.textContent = status

    const key = JSON.stringify(view)
    if (key === drawn) return
    drawn = key
    ui.title.textContent = view.title
    root.setAttribute('aria-label', L('Party', 'Grupo'))
    ui.gold.textContent = view.gold
    ui.close.innerHTML = `${esc(L('Close', 'Cerrar'))}<kbd>Esc</kbd>`
    ui.mate.innerHTML = mateHtml(view.mate)
    ui.list.setAttribute('aria-label', L('Adventurers for hire', 'Aventureros de alquiler'))
    ui.list.innerHTML = view.rows.map(rowHtml).join('')
    ui.detail.innerHTML = detailHtml(view.detail)
    ui.hire.innerHTML = `${esc(view.hire.label)}<kbd>Enter</kbd>`
    ui.hire.disabled = !view.hire.ok
    ui.hire.classList.toggle('sure', view.hire.confirm)
    ui.dismiss.hidden = !view.dismiss
    if (view.dismiss) ui.dismiss.innerHTML = `${esc(view.dismiss.label)}<kbd>X</kbd>`
    ui.dismiss.classList.toggle('sure', !!view.dismiss && view.dismiss.confirm)
    // Con las flechas o el joystick, la fila elegida queda a la vista.
    if (moved) {
      const row = ui.list.querySelector('.on')
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' })
    }
  }

  function hide() {
    if (!shown) return
    shown = false
    root.hidden = true
    view = null
    drawn = ''
    before = null
    cursor = -1
    ui.status.textContent = ''
  }

  function sync(st, next) {
    session = next || null
    const runa = session && session.runa
    if (!st || !runa || st.title || st.naming || st.overlay !== 'party') {
      hide()
      return false
    }
    try {
      view = panelOf(runa.partyModel(), L, tr)
    } catch {
      // Si el juego cambio de forma, vuelve la pantalla de texto de siempre.
      hide()
      return false
    }
    if (!shown) {
      shown = true
      root.hidden = false
      ui.body.scrollTop = 0
    }
    paint(runa)
    return true
  }

  function hud(st, hp = null) {
    const one = cardOf(st, hp)
    card = one
    if (!one) return ''
    const text = cardText(one, L)
    const share = one.maxhp > 0 ? Math.max(0, Math.min(1, one.hp / one.maxhp)) : 0
    const kinds = ['grp-card', (one.out || !one.beside) && 'dim', one.out && 'out']
    return (
      `<div class="${kinds.filter(Boolean).join(' ')}" role="img" aria-label="${esc(text.full)}">` +
      `<div class="bar"><i style="width:${(share * 100).toFixed(1)}%"></i>` +
      `<span>${esc(text.bar)}</span></div><small>${esc(text.side)}</small></div>`
    )
  }

  globalThis.runaGrupo = () => ({
    open: shown,
    cursor: view ? view.cursor : null,
    gold: view ? view.gold : null,
    mate: view ? view.mate : null,
    rows: view ? view.rows.map((row) => `${row.id}: ${row.state}`) : [],
    detail: view ? view.detail : null,
    hire: view ? { ...view.hire } : null,
    dismiss: view && view.dismiss ? { ...view.dismiss } : null,
    status: ui.status.textContent,
    card,
    at: performance.now()
  })

  return { sync, hud }
}
