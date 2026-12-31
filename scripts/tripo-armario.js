// El armario de la pagina 2.5D y como se ven los cosmeticos (lib/cosmeticos.js).
//
// Dos piezas, aparte de tripo-heroe.html para no engordarla:
//  - armarioPage: la hoja del menu de la partida con lo que se puede poner. Lo
//    propio se pone y se saca; lo pago aparece recien cuando se puede comprar
//    (`armario.compras`), y en las versiones sin tienda (Steam, patch.gg) nunca.
//  - createLooks: viste a un portador (el heroe propio o un jugador de la sala)
//    con su look: el tinte del cuerpo, el aura a los pies y las piezas 3D de
//    Blender (assets/cosmeticos/) colgadas de su hueso. Cada GLB se baja recien
//    cuando alguien lo lleva puesto. Nada de esto toca el combate.
//
// Solo se dibujan ids del catalogo: el look ya llega saneado (validarLook) y lo
// que no se encuentra en `items` no se dibuja.

const { document } = globalThis

// Donde estan los GLB de los cosmeticos (los copia scripts/build-web.js).
export const COSMETICOS = 'assets/cosmeticos/'
// El giro de las piezas de Blender sobre su hueso (ver hang).
const BLENDER_UP = Math.PI / 2

let styled = false
function style() {
  if (styled || !document) return
  styled = true
  const css = document.createElement('style')
  css.textContent = `
    .armario h3 { margin: 14px 0 6px; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.75; }
    .armario .pick { flex-wrap: wrap; }
    .armario .pick button { min-width: 0; flex: 1 1 140px; }
    .armario .swatch { display: inline-block; width: 0.8em; height: 0.8em; margin-right: 0.4em; border-radius: 2px; vertical-align: -0.05em; }
  `
  document.head.append(css)
}

// El nombre en el idioma de la pagina: {es, en} o un texto suelto.
export function nombre(text, lang) {
  if (!text || typeof text !== 'object') return String(text || '')
  return text[lang === 'es' ? 'es' : 'en'] || text.en || text.es || ''
}

// El color de la muestra de un item, si tiene uno que mostrar.
function swatchOf(entry) {
  if (entry.color) return entry.color
  if (Array.isArray(entry.tinte)) {
    const [r, g, b] = entry.tinte.map((v) => Math.round(Math.min(1, v * 0.8) * 255))
    return `rgb(${r}, ${g}, ${b})`
  }
  return null
}

/**
 * Lo que muestra una ranura del armario: lo gratis, lo propio y, si se vende, lo demas.
 * Un renglon apagado que dice "proximamente" no le sirve a nadie.
 */
export function aLaVista(items, vende) {
  return items.filter((entry) => vende || entry.gratis || entry.propio)
}

/**
 * La hoja del armario. `armario` es el de tripo-juego.js (modelo, equipar,
 * quitar); `tienda` dice si esta version puede mostrar lo pago (false en Steam
 * y en patch.gg: ahi solo va lo gratis). `sheet`, `button` y `line` son los de
 * la pagina, asi la hoja se ve y se maneja con teclas como las demas.
 */
export function armarioPage({ box, back, L, lang, sheet, button, line, armario, tienda }) {
  style()
  const paint = (focusId = null) => {
    const done = sheet(box, L('Wardrobe', 'Armario'), back)
    box.classList.add('armario')
    line(
      box,
      L(
        'Cosmetics only change how other players see your hero. They never change combat.',
        'Los cosmeticos solo cambian como te ven los demas jugadores. Nunca cambian el combate.'
      )
    )
    const model = armario.modelo()
    let focus = null
    for (const slot of model.slots) {
      const items = aLaVista(slot.items, tienda && !!armario.compras)
      if (!items.length) continue
      const h = document.createElement('h3')
      h.textContent = nombre(slot.nombre, lang)
      box.append(h)
      const row = document.createElement('div')
      row.className = 'pick'
      for (const entry of items) {
        let note = ''
        let action = () => {}
        let disabled = false
        if (entry.equipado) {
          note = L('Wearing it. Tap to take it off', 'Puesto. Toca para sacarlo')
          action = () => {
            armario.quitar(slot.slot)
            paint(entry.id)
          }
        } else if (entry.propio) {
          note = entry.gratis ? L('Free', 'Gratis') : L('Yours', 'Tuyo')
          action = () => {
            armario.equipar(entry.id)
            paint(entry.id)
          }
        } else if (entry.reino) {
          const realm = entry.reino.toUpperCase()
          note = L(`Free for ${realm} heroes`, `Gratis para los heroes de ${realm}`)
          disabled = true
        } else {
          note = L('Coming soon', 'Proximamente') + (entry.precio ? ` (US$ ${entry.precio})` : '')
          disabled = true
        }
        const b = button(nombre(entry.nombre, lang), note, action, disabled)
        b.dataset.item = entry.id
        b.setAttribute('aria-pressed', String(!!entry.equipado))
        const color = swatchOf(entry)
        if (color) {
          const swatch = document.createElement('span')
          swatch.className = 'swatch'
          swatch.style.background = color
          b.prepend(swatch)
        }
        if (entry.id === focusId) focus = b
        row.append(b)
      }
      box.append(row)
    }
    done()
    ;(focus || box.querySelector('button:not([disabled])')).focus()
  }
  paint()
}

/**
 * Lo que se dibuja de un look. `items` es el catalogo por id (juego.cosmeticos
 * .ITEMS, o una funcion que lo devuelve); `load(url)` baja un GLB
 * (GLTFLoader.loadAsync). Cada portador es un
 * objeto de portador() que guarda lo que ya tiene puesto, asi vestir() en cada
 * cuadro no hace nada si el look no cambio.
 */
export function createLooks({ THREE, items, load }) {
  const glbs = new Map()
  const rings = new Map()

  // Cada GLB una vez; si falla se puede volver a pedir.
  function modelo(file) {
    if (!glbs.has(file)) {
      glbs.set(
        file,
        load(COSMETICOS + file).catch((error) => {
          glbs.delete(file)
          throw error
        })
      )
    }
    return glbs.get(file)
  }

  // `items` puede ser una funcion: el catalogo llega con juego.js, despues.
  const itemOf = (id) => {
    const all = (typeof items === 'function' ? items() : items) || {}
    return typeof id === 'string' && Object.hasOwn(all, id) ? all[id] : null
  }

  function portador() {
    return { key: '', rig: null, materials: null, pieces: {}, ring: null, token: 0 }
  }

  // Los materiales del cuerpo con su color sin tenir. Los del heroe propio se
  // clonan aca (son los del GLB en cache, compartidos); los de un jugador ya
  // vienen clonados (dressRival) con su color de base en userData.base. Solo
  // las mallas con esqueleto: lo que cuelga de un hueso (el yelmo, el arma, un
  // cosmetico) no se tine.
  function materialsOf(rig, clone) {
    const out = []
    rig.traverse((child) => {
      if (!child.isSkinnedMesh || !child.material || child.userData.cosmetico) return
      const list = [child.material].flat().map((material) => {
        const own = clone ? material.clone() : material
        if (own.color && !own.userData.base) own.userData.base = own.color.clone()
        return own
      })
      if (clone) child.material = Array.isArray(child.material) ? list : list[0]
      out.push(...list)
    })
    return out
  }

  function tint(p, rig, dye, fallback, clone) {
    if (!rig) return
    if (p.rig !== rig || !p.materials) p.materials = materialsOf(rig, clone)
    const color = dye ? new THREE.Color(...dye) : fallback
    for (const material of p.materials) {
      if (!material.color || !material.userData.base) continue
      material.color.copy(material.userData.base)
      if (color) material.color.multiply(color)
    }
  }

  function ringFor(id, color) {
    if (!rings.has(id)) {
      rings.set(id, {
        geometry: new THREE.RingGeometry(0.62, 0.76, 48).rotateX(-Math.PI / 2),
        material: new THREE.MeshBasicMaterial({
          color: new THREE.Color(color),
          transparent: true,
          opacity: 0.7,
          depthWrite: false,
          toneMapped: false
        })
      })
    }
    const shared = rings.get(id)
    const mesh = new THREE.Mesh(shared.geometry, shared.material)
    mesh.position.y = 0.035
    mesh.renderOrder = 2
    mesh.userData.cosmetico = true
    return mesh
  }

  function dropPiece(p, slot) {
    const piece = p.pieces[slot]
    if (!piece) return
    if (piece.object && piece.object.parent) piece.object.parent.remove(piece.object)
    delete p.pieces[slot]
  }

  // Una pieza 3D colgada de su hueso: el GLB ya viene en el espacio local del
  // hueso en reposo y compensa la escala 0,01 del esqueleto. Solo falta un giro:
  // el exportador de Blender pasa el +Z de Blender a +Y, pero los huesos de
  // heroe-anim.glb ya traen esa conversion adentro. Medido en los GLB: la
  // aureola queda centrada en (0, 0, -64) del hueso Head, o sea 64 cm detras de
  // la cabeza y parada; girada 90 grados en x queda 64 cm arriba y acostada, y
  // la capa y el estandarte cuelgan de la espalda (z negativo).
  // Un cuerpo nuevo tiene otros huesos: `colgar` dice donde va ahi (heroes.js).
  function hang(p, slot, entry, rig, colgar) {
    const own = colgar && colgar(entry.modelo.hueso)
    const bone = rig.getObjectByName(own ? own.hueso : entry.modelo.hueso)
    if (!bone) return
    const token = p.token
    const piece = { id: entry.id, rig, object: null }
    p.pieces[slot] = piece
    modelo(entry.modelo.file)
      .then((gltf) => {
        if (p.token !== token || p.pieces[slot] !== piece) return
        const object = gltf.scene.clone(true)
        object.name = 'cosmetico:' + entry.id
        if (own) {
          object.position.copy(own.position)
          object.quaternion.copy(own.quaternion)
          object.scale.copy(own.scale)
        } else object.rotation.x = BLENDER_UP
        object.traverse((child) => {
          child.userData.cosmetico = true
          if (child.isMesh) child.castShadow = true
        })
        bone.add(object)
        piece.object = object
      })
      .catch((error) => {
        if (p.pieces[slot] === piece) delete p.pieces[slot]
        console.warn('el cosmetico no cargo', entry.id, error)
      })
  }

  /**
   * Viste a un portador. `rig` es el cuerpo con esqueleto (null con la figura
   * liviana: ahi solo va el aura), `root` el grupo que pisa el piso (el aura
   * cuelga de ahi), `fallback` el tenido sin tinte (THREE.Color o null) y
   * `clone` si los materiales del rig todavia son los compartidos. `colgar` va
   * con los cuerpos nuevos.
   */
  function vestir(p, look, opts = {}) {
    const { rig = null, root = null, fallback = null, clone = false, colgar = null } = opts
    const clean = look && typeof look === 'object' ? look : {}
    const key = JSON.stringify(clean)
    if (p.key === key && p.rig === rig) return false
    const rigChanged = p.rig !== rig
    // Lo que colgaba de otro rig (el anterior, ya soltado) no vale mas.
    if (rigChanged) {
      p.token++
      for (const slot of Object.keys(p.pieces)) dropPiece(p, slot)
    }
    const dye = itemOf(clean.s)
    tint(p, rig, dye && dye.tinte, fallback, clone)
    p.rig = rig
    p.key = key
    // El aura: un aro de su color a los pies.
    const aura = itemOf(clean.a)
    if (p.ring && (!aura || p.ring.userData.id !== aura.id)) {
      if (p.ring.parent) p.ring.parent.remove(p.ring)
      p.ring = null
    }
    if (aura && aura.color && root && !p.ring) {
      p.ring = ringFor(aura.id, aura.color)
      p.ring.userData.id = aura.id
      root.add(p.ring)
    }
    // Las piezas 3D (espalda y cabeza), solo con esqueleto.
    for (const slot of ['e', 'c']) {
      const entry = itemOf(clean[slot])
      const want = entry && entry.modelo ? entry : null
      const has = p.pieces[slot]
      if (has && (!want || has.id !== want.id || has.rig !== rig)) dropPiece(p, slot)
      if (want && rig && !p.pieces[slot]) hang(p, slot, want, rig, colgar)
    }
    return true
  }

  // Lo que va en la etiqueta del nombre: el color del marco y el titulo.
  function etiqueta(look, lang) {
    const clean = look && typeof look === 'object' ? look : {}
    const frame = itemOf(clean.f)
    const title = itemOf(clean.t)
    return {
      borde: frame && frame.color ? frame.color : null,
      titulo: title && title.titulo ? nombre(title.titulo, lang) : null
    }
  }

  // Suelta lo propio de un portador (el aura y las piezas; los GLB quedan).
  function soltar(p) {
    p.token++
    for (const slot of Object.keys(p.pieces)) dropPiece(p, slot)
    if (p.ring && p.ring.parent) p.ring.parent.remove(p.ring)
    p.ring = null
    p.rig = null
    p.materials = null
    p.key = ''
  }

  return { portador, vestir, etiqueta, soltar, modelo }
}
