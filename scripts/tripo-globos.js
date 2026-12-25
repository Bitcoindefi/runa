// Las charlas entre vecinos en la pagina 3D (tripo-heroe.html): un globo chico
// sobre el que habla, solo texto. Lo que dicen y cuando sale del juego
// (lib/charlas.js y lib/paseos.js, en live().folk).
//
//  - Es de fondo: va debajo de todos los paneles, no se puede tocar y el lector
//    de pantalla no lo lee. El del monstruo que habla en una pelea es otro
//    (voces-player.js).
//  - Se ve de cerca y se apaga de lejos; fuera de la pantalla no va.
//  - Uno a la vez en el telefono, dos en la computadora: el de la charla mas
//    cercana.

// Hasta aca se ve entero, y desde aca ya no se ve (m del heroe).
const NEAR = 11
const FAR = 17
// Lo mas arriba que llega, en px: debajo del borde de la ventana.
const TOP = 8
// Lo que queda entre el globo y el borde o el panel que esquiva, en px.
const GAP = 6
// Cada cuanto se vuelve a mirar donde estan los paneles (s).
const LOOK = 0.5

const STYLE = `
.charla {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 0;
  box-sizing: border-box;
  width: max-content;
  max-width: min(64vw, 250px);
  zoom: var(--hud, 1);
  padding: 4px 9px 5px;
  border-radius: 9px;
  background: rgba(250, 244, 228, 0.93);
  color: #2a2118;
  font: 500 13.5px/1.28 system-ui, -apple-system, 'Segoe UI', sans-serif;
  text-align: center;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  pointer-events: none;
  user-select: none;
  will-change: transform, opacity;
}
.charla::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: -6px;
  margin-left: -6px;
  border: 6px solid transparent;
  border-bottom: 0;
  border-top-color: rgba(250, 244, 228, 0.93);
}
@media (pointer: coarse) {
  .charla { font-size: 12.5px; max-width: min(56vw, 210px); }
}
`

// Corre un globo lo menos posible para que no lo tape ninguna de las cajas.
function dodge(x, y, w, h, boxes, width) {
  // Dos vueltas: esquivar una caja puede llevarlo abajo de otra.
  for (const box of [...boxes, ...boxes]) {
    if (x >= box.right + GAP || x + w + GAP <= box.left) continue
    if (y >= box.bottom + GAP || y + h + GAP <= box.top) continue
    const ways = [
      { x: box.right + GAP, y, far: box.right + GAP - x },
      { x: box.left - w - GAP, y, far: x + w + GAP - box.left },
      { x, y: box.bottom + GAP, far: box.bottom + GAP - y }
    ].filter((way) => way.x >= GAP && way.x + w <= width - GAP)
    const [best] = ways.sort((a, b) => a.far - b.far)
    if (best) [x, y] = [best.x, best.y]
  }
  return [x, y]
}

/**
 * `project(at)` da el punto de la pantalla de un punto del mundo, o null si queda
 * detras de la camara; `lang()` el idioma ('en' o 'es'); `most` cuantos a la vez;
 * `panels()`, las cajas de los paneles que esquiva el que tiene que leerse (`whole`).
 */
export function createChatter({ win, project, lang, most = 2, panels = () => [] }) {
  const doc = win.document
  const pool = []
  let boxes = []
  let looked = Infinity

  function make() {
    if (!pool.length) {
      const style = doc.createElement('style')
      style.textContent = STYLE
      doc.head.appendChild(style)
    }
    const box = doc.createElement('div')
    box.className = 'charla'
    box.setAttribute('aria-hidden', 'true')
    box.hidden = true
    // Primero en el cuerpo: cualquier panel de la pagina queda arriba.
    doc.body.prepend(box)
    const slot = { box, id: null, text: '', w: 0, h: 0, z: 1, seen: 0 }
    pool.push(slot)
    return slot
  }

  function hide(slot) {
    if (slot.id === null) return
    slot.id = null
    slot.seen = 0
    slot.box.hidden = true
  }

  return {
    /**
     * Cada cuadro. `lines` son los que hablan ahora: { id, text: [en, es], at (el
     * punto sobre su cabeza), far (m del heroe), whole }; vacio, se apagan todos.
     */
    update(lines, dt) {
      const near = lines.filter((line) => line.far < FAR).sort((a, b) => a.far - b.far)
      // Los mas cercanos de los que se ven: uno a espaldas de la camara no ocupa
      // el lugar de otro.
      const shown = []
      for (const line of near) {
        if (shown.length === most) break
        const spot = project(line.at)
        if (!spot || spot.x < 0 || spot.x > win.innerWidth || spot.y > win.innerHeight) continue
        shown.push({ ...line, spot })
      }
      for (const slot of pool) if (!shown.some((line) => line.id === slot.id)) hide(slot)
      looked += dt
      if (looked > LOOK && shown.some((line) => line.whole)) {
        boxes = panels()
        looked = 0
      }
      for (const line of shown) {
        const { spot } = line
        let slot = pool.find((one) => one.id === line.id)
        if (!slot) {
          slot = pool.find((one) => one.id === null) || make()
          slot.id = line.id
          slot.text = ''
          slot.box.hidden = false
        }
        const text = line.text[lang() === 'es' ? 1 : 0]
        if (slot.text !== text) {
          slot.text = text
          slot.seen = 0
          slot.box.textContent = text
          // Medirlo obliga a acomodar la pagina: una vez por frase.
          // En una pantalla grande crece (--hud): z lleva sus medidas a la ventana.
          slot.z = slot.box.currentCSSZoom || 1
          slot.w = slot.box.offsetWidth * slot.z
          slot.h = slot.box.offsetHeight * slot.z
        }
        slot.seen += dt
        const fade = Math.min(1, slot.seen / 0.18) * Math.min(1, (FAR - line.far) / (FAR - NEAR))
        let x = Math.max(GAP, Math.min(win.innerWidth - slot.w - GAP, spot.x - slot.w / 2))
        let y = Math.max(TOP, spot.y - slot.h - 8)
        if (line.whole) [x, y] = dodge(x, y, slot.w, slot.h, boxes, win.innerWidth)
        const at = [x / slot.z, y / slot.z].map((px) => px.toFixed(1) + 'px')
        slot.box.style.transform = `translate(${at.join(', ')})`
        slot.box.style.opacity = fade.toFixed(2)
      }
    },
    /** Para las pruebas: lo que se lee ahora. */
    state: () => pool.filter((slot) => slot.id !== null).map(({ id, text }) => ({ id, text }))
  }
}
