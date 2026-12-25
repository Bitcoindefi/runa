#!/usr/bin/env node
// Audita la interfaz de la pagina 2.5D: abre un sitio ya armado (scripts/build-web.js)
// en un Chrome sin ventana, en una PC y en tres telefonos, en los dos idiomas, recorre
// las pantallas (titulo, ficha, pausa, habilidades, grupo, inventario, mapa, charla,
// herreria, pantalla de texto) y mide que nada se pise, que los paneles se lean y que
// los botones principales queden a la vista.
//
//   node scripts/build-web.js
//   node scripts/auditar-interfaz.mjs                          audita out/web
//   node scripts/auditar-interfaz.mjs --sitio otra/carpeta     otro build
//   node scripts/auditar-interfaz.mjs --url http://host:8831   un sitio ya servido
//   node scripts/auditar-interfaz.mjs --tamanos 360x640,844x390 --idiomas es
//   node scripts/auditar-interfaz.mjs --contra otra/carpeta    el titulo, igual al de otro build
//   node scripts/auditar-interfaz.mjs --fotos carpeta          una captura por pantalla
//   node scripts/auditar-interfaz.mjs --json archivo           las medidas crudas
//
// Un tamano con el lado corto de menos de 600 px se abre como telefono (dedo, DPR 2);
// el resto, como computadora (mouse). Un navegador por vez. Imita un telefono con el
// Chrome de esta computadora: no reemplaza probar en uno de verdad (las zonas seguras
// de la muesca, por ejemplo, aca valen cero). Los cuadros por segundo no se miden aca:
// eso es scripts/medir-web.mjs.

/* global window, document, getComputedStyle, innerWidth, innerHeight */

import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { labelFit } from './tripo-movil.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const option = (name, fallback) => {
  const at = argv.indexOf('--' + name)
  return at === -1 ? fallback : argv[at + 1]
}
const SITE = path.resolve(option('sitio', path.join(ROOT, 'out', 'web')))
const URL_BASE = option('url', null)
const AGAINST = option('contra', null)
const SIZES = option('tamanos', '1920x1080,390x844,360x640,844x390').split(',')
const LANGS = option('idiomas', 'en,es').split(',')
const SHOTS = option('fotos', null)
const JSON_OUT = option('json', null)
const CHROME =
  option('chrome', process.env.CHROME) ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].find((file) => fs.existsSync(file))
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'runa-auditar-'))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg'
}

function serve(folder) {
  const server = http.createServer((req, res) => {
    let name = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (name.endsWith('/')) name += 'index.html'
    const file = path.join(folder, name)
    if (!file.startsWith(folder + path.sep)) return res.writeHead(403).end()
    fs.readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end()
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] || 'application/octet-stream'
      })
      res.end(data)
    })
  })
  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () =>
      resolve({
        origin: `http://127.0.0.1:${server.address().port}`,
        close: () => server.close()
      })
    )
  })
}

async function connect(url) {
  const ws = new WebSocket(url)
  const pending = new Map()
  const errors = []
  let seq = 0
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails
      errors.push((details.exception && details.exception.description) || details.text)
    }
    if (!pending.has(message.id)) return
    const { resolve, reject } = pending.get(message.id)
    pending.delete(message.id)
    if (message.error) reject(new Error(message.error.message))
    else resolve(message.result)
  }
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = () => reject(new Error('Chrome no contesta'))
  })
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++seq, { resolve, reject })
      ws.send(JSON.stringify({ id: seq, method, params }))
    })
  // Corre una funcion en la pagina, con sus argumentos como JSON.
  const run = async (fn, ...args) => {
    const expression = `(${fn})(${args.map((arg) => JSON.stringify(arg)).join(', ')})`
    const result = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    })
    if (result.exceptionDetails) {
      const { exception, text } = result.exceptionDetails
      throw new Error((exception && exception.description) || text)
    }
    return result.result.value
  }
  const wait = async (fn, what, ms = 60000) => {
    const until = Date.now() + ms
    while (Date.now() < until) {
      if (await run(`() => { try { return !!(${fn})() } catch { return false } }`)) return
      await sleep(100)
    }
    throw new Error(`no llego: ${what}`)
  }
  const CODES = { Escape: 27, Tab: 9, Enter: 13, ArrowDown: 40, ArrowUp: 38 }
  // Una tecla, como la del teclado: Tab mueve el foco y las letras llegan al juego.
  const key = async (name, shift = false) => {
    const special = CODES[name]
    const base = special
      ? { key: name, code: name, windowsVirtualKeyCode: special }
      : {
          key: name,
          code: 'Key' + name.toUpperCase(),
          windowsVirtualKeyCode: name.toUpperCase().charCodeAt(0)
        }
    const modifiers = shift ? 8 : 0
    await send('Input.dispatchKeyEvent', {
      type: special ? 'rawKeyDown' : 'keyDown',
      ...base,
      ...(special ? {} : { text: name }),
      modifiers
    })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base, modifiers })
  }
  return { send, run, wait, key, errors, close: () => ws.close() }
}

// Lo que mide la pagina: va entero a cada documento antes de que cargue.
function inPage() {
  const vis = (e) => {
    if (!e || !e.getClientRects().length) return false
    const s = getComputedStyle(e)
    if (s.visibility === 'hidden' || Number(s.opacity) === 0) return false
    const r = e.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  const rect = (e) => {
    if (!e) return null
    const r = e.getBoundingClientRect()
    return [r.left, r.top, r.right, r.bottom].map((v) => Math.round(v * 10) / 10)
  }
  const one = (sel) => document.querySelector(sel)
  const all = (sel) => [...document.querySelectorAll(sel)]
  const cross = (a, b) =>
    !!a &&
    !!b &&
    Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 &&
    Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1
  const inside = (r, box) =>
    !!r && r[0] >= box[0] - 1 && r[1] >= box[1] - 1 && r[2] <= box[2] + 1 && r[3] <= box[3] + 1
  const screen = () => [0, 0, innerWidth, innerHeight]
  const rgba = (text) => {
    const parts = (String(text).match(/[\d.]+/g) || []).map(Number)
    return { rgb: parts.slice(0, 3), a: parts.length > 3 ? parts[3] : 1 }
  }
  const light = (rgb) => {
    const [r, g, b] = rgb.map((channel) => {
      const c = channel / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  // El contraste del texto sobre su fondo, con lo peor detras del fondo (blanco).
  const contrast = (ink, back) => {
    const mixed = back.rgb.map((channel) => channel * back.a + 255 * (1 - back.a))
    const [hi, lo] = [light(ink.rgb), light(mixed)].sort((p, q) => q - p)
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 10) / 10
  }
  const label = (e) =>
    (e.getAttribute('aria-label') || e.textContent || e.placeholder || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 30)
  const name = (e) =>
    (e.id ? '#' + e.id : '') +
      (typeof e.className === 'string' && e.className
        ? '.' + e.className.trim().split(/\s+/).join('.')
        : '') || e.tagName.toLowerCase()
  const where = (e) => {
    const parts = []
    for (let p = e; p && p !== document.body && parts.length < 3; p = p.parentElement) {
      parts.unshift(name(p))
    }
    return parts.join(' > ')
  }
  const HUD = ['#stats', '#minimap', '#log', '#hint', '#meadow-hint', '#toast', '#rotate']
  const TOUCH = ['#pad', '.hab-toggle', '.hab-bar', '#gait', '#bossbar', '#dialogo']
  window.AUD = {
    vis,
    rect: (sel) => rect(one(sel)),
    seen: (sel) => vis(one(sel)),
    button: (source) => {
      const re = new RegExp(source, 'i')
      return all('button').find((b) => b.offsetParent && re.test(b.textContent))
    },
    click: (source) => {
      const b = window.AUD.button(source)
      if (b) b.click()
      return !!b
    },
    // Lo que se toca y mide menos de 40 px de lado, y las piezas de la ficha que se
    // pisan entre si (los paneles grandes tapan a proposito: no cuentan).
    state: () => {
      const small = []
      const stops = 'button, a[href], input, textarea, summary, [role="tab"], [role="option"]'
      for (const e of all(stops).filter(vis)) {
        const r = e.getBoundingClientRect()
        let w = r.width
        let h = r.height
        // Un ::after que agranda el area que se toca cuenta.
        const after = getComputedStyle(e, '::after')
        if (
          after.content !== 'none' &&
          after.position === 'absolute' &&
          parseFloat(after.top) < 0
        ) {
          w -= 2 * parseFloat(after.left)
          h -= 2 * parseFloat(after.top)
        }
        if (w < 39.5 || h < 39.5) {
          small.push(`${where(e)} "${label(e)}" ${Math.round(w)}x${Math.round(h)}`)
        }
      }
      const boxes = [...HUD, ...TOUCH]
        .map((sel) => [sel, one(sel)])
        .filter(([, e]) => vis(e))
        .map(([sel, e]) => [sel, rect(e)])
      for (const b of all('#actions button').filter(vis)) boxes.push(['#actions', rect(b)])
      const overlaps = new Set()
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          if (boxes[i][0] !== boxes[j][0] && cross(boxes[i][1], boxes[j][1])) {
            overlaps.add(boxes[i][0] + ' x ' + boxes[j][0])
          }
        }
      }
      return { small: [...new Set(small)], overlaps: [...overlaps] }
    },
    title: () => {
      // El menu se desliza solo cuando el foco cae en un boton que no entra: se
      // mide siempre desde arriba.
      for (let p = one('#menu-main'); p; p = p.parentElement) p.scrollTop = 0
      return window.AUD.titleRects()
    },
    titleRects: () => ({
      main: rect(one('#menu-main')),
      buttons: all('#menu-main button')
        .filter(vis)
        .map((b) => [b.firstChild ? b.firstChild.textContent : '', rect(b)])
    }),
    // Un panel que tapa el juego: su caja, su fondo y lo que queda debajo.
    panel: (sel) => {
      const e = one(sel)
      if (!vis(e)) return null
      const s = getComputedStyle(e)
      const under = [...all('#actions button').filter(vis), one('#pad'), one('#minimap')]
        .filter(vis)
        .map((b) => {
          const r = b.getBoundingClientRect()
          const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
          return [name(b) + (b.dataset.act ? ':' + b.dataset.act : ''), !!top && e.contains(top)]
        })
      return {
        rect: rect(e),
        full: inside(screen(), rect(e)),
        alpha: rgba(s.backgroundColor).a,
        fits: e.scrollHeight === e.clientHeight,
        scroll: [e.scrollHeight, e.clientHeight],
        under,
        ink: contrast(rgba(s.color), rgba(s.backgroundColor))
      }
    },
    inScreen: (sel) => {
      const e = one(sel)
      return { rect: rect(e), ok: vis(e) && inside(rect(e), screen()) }
    },
    // El ultimo renglon del elegido en el grupo, contra los botones de abajo.
    partyRow: () => {
      const last = all('.grp-detail p').filter(vis).pop()
      const foot = one('.grp-foot')
      const row = one('.grp-row.on')
      return {
        row: !!row && inside(rect(row), rect(one('.grp-pack'))),
        last: rect(last),
        foot: rect(foot),
        text: last ? last.textContent.slice(0, 40) : '',
        ok: !!last && !cross(rect(last), rect(foot)) && inside(rect(last), rect(one('.grp-body')))
      }
    },
    who: (sel) => {
      const lv = one(sel + ' .who-lv')
      const box = one(sel)
      return {
        text: lv ? lv.textContent : null,
        name: one(sel + ' .who-name') ? one(sel + ' .who-name').textContent : null,
        rect: rect(lv),
        ok: vis(lv) && inside(rect(lv), rect(box)) && inside(rect(lv), screen())
      }
    },
    toast: (text) => {
      const t = one('#toast')
      t.textContent = text
      t.classList.add('show')
      const s = getComputedStyle(t)
      const log = one('#log')
      return {
        rect: rect(t),
        log: vis(log) ? rect(log) : null,
        front: Number(s.zIndex) > 6,
        overLog: vis(log) && cross(rect(t), rect(log)),
        alpha: rgba(s.backgroundColor).a,
        contrast: contrast(rgba(s.color), rgba(s.backgroundColor)),
        role: t.getAttribute('role'),
        inScreen: inside(rect(t), screen())
      }
    },
    toastOff: () => one('#toast').classList.remove('show'),
    rotate: () => {
      const r = one('#rotate')
      return {
        seen: vis(r),
        rect: vis(r) ? rect(r) : null,
        stats: rect(one('#stats')),
        overStats: vis(r) && cross(rect(r), rect(one('#stats'))),
        overMap: vis(r) && cross(rect(r), rect(one('#minimap'))),
        z: getComputedStyle(r).zIndex,
        text: r.textContent
      }
    },
    focus: () => {
      const a = document.activeElement
      return {
        inPause: !!(a && a.closest('#pause')),
        text: a ? label(a) : '',
        tag: a ? name(a) : ''
      }
    },
    pause: () => {
      const p = one('#pause')
      return {
        open: !p.hidden,
        role: p.getAttribute('role'),
        modal: p.getAttribute('aria-modal'),
        label: p.getAttribute('aria-label')
      }
    },
    // En Opciones: aprieta una opcion que no este elegida y dice donde quedo el foco.
    pick: () => {
      const rows = all('#pause .pick')
      const row = rows[1] || rows[0]
      const b =
        row &&
        [...row.querySelectorAll('button')].find((x) => x.getAttribute('aria-pressed') !== 'true')
      if (!b) return null
      const at = all('#pause .pick button').indexOf(b)
      const text = label(b)
      b.focus()
      b.click()
      const a = document.activeElement
      const now = all('#pause .pick button')[at]
      const out = {
        picked: text,
        focus: a === document.body ? 'body' : label(a),
        ok: !!now && a === now && now.getAttribute('aria-pressed') === 'true'
      }
      // Vuelve a dejar la opcion como estaba.
      const old = [...(now ? now.parentElement.querySelectorAll('button') : [])].find(
        (x) => x !== now
      )
      if (old) old.click()
      return out
    },
    controls: () => {
      const sheet = one('#pause .sheet')
      const heads = all('#pause .sheet .keys-head').filter(vis)
      const more = one('#pause .sheet details')
      return {
        first: heads[0] ? heads[0].textContent : null,
        height: sheet.scrollHeight,
        folded: more ? !more.open : null,
        summary: more ? rect(more.querySelector('summary')) : null
      }
    },
    inventory: () => {
      const list = one('.inv-list')
      const detail = one('.inv-detail')
      const edge = rect(detail)
      const out = all('.inv-detail *')
        .filter(vis)
        .filter((e) => e.getBoundingClientRect().right > edge[2] + 1)
        .map(
          (e) =>
            `${where(e)} "${label(e)}" ${Math.round(e.getBoundingClientRect().right)}>${Math.round(edge[2])}`
        )
      return {
        list: rect(list),
        listWidth: Math.round(list.getBoundingClientRect().width),
        detail: edge,
        detailIn: edge[2] <= innerWidth + 1,
        cutNames: all('.inv-row-name')
          .filter((e) => e.scrollWidth > e.clientWidth)
          .map((e) => `${e.textContent} ${e.scrollWidth}>${e.clientWidth}`),
        past: [...new Set(out)]
      }
    },
    // El oro, las pociones y los materiales: el renglon mas bajo y el alto de la pantalla.
    purse: () => {
      const low = all('.inv-purse span')
        .filter(vis)
        .map((e) => e.getBoundingClientRect().bottom)
      return { shown: low.length, bottom: Math.round(Math.max(...low)), height: innerHeight }
    },
    atlas: () => {
      const legend = one('#atlas .atlas-legend')
      const chip = one('#atlas .atlas-key')
      const size = (e) => {
        if (!vis(e)) return [0, 0]
        const r = e.getBoundingClientRect()
        return [Math.round(r.width), Math.round(r.height)]
      }
      return {
        legend: size(legend),
        chip: size(chip),
        chipRect: vis(chip) ? rect(chip) : null,
        close: one('#atlas .atlas-close').textContent,
        role: one('#atlas').getAttribute('role')
      }
    },
    chip: () => {
      const chip = one('#atlas .atlas-key')
      if (vis(chip)) chip.click()
      const legend = one('#atlas .atlas-legend')
      return {
        open: vis(legend),
        legend: vis(legend) ? rect(legend) : null,
        inScreen: vis(legend) && inside(rect(legend), screen())
      }
    },
    // Le habla a cada vecino y se queda con el que mas respuestas da (el posadero: cuatro).
    talk: () => {
      const r = window.runaGame.runa
      // Con la vida entera: al herido el posadero lo manda a dormir en vez de charlar.
      r.player.hp = r.player.maxHp
      let best = null
      let most = 0
      for (const npc of r.walker.map.npcs) {
        const kind = npc.action && npc.action.kind
        if (kind === 'shop' || kind === 'smithy' || kind === 'church') continue
        try {
          r.interactNpc(npc)
        } catch {
          continue
        }
        if (r.talk && r.talk.choices.length > most) {
          most = r.talk.choices.length
          best = npc
        }
        if (r.talk) r.closeTalk()
      }
      if (best) r.interactNpc(best)
      return best && r.talk ? best.id : null
    },
    dialogue: () => {
      const d = one('#dialogo')
      if (!d || d.hidden) return null
      const show = (sel) => (one(sel) ? getComputedStyle(one(sel)).visibility : null)
      const box = rect(d)
      const answers = all('#dialogo .respuestas button').map((b) => ({
        text: label(b),
        height: Math.round(b.getBoundingClientRect().height),
        ok:
          inside(rect(b), box) &&
          inside(rect(b), screen()) &&
          inside(rect(b), rect(one('#dialogo .respuestas')))
      }))
      return {
        box,
        log: show('#log'),
        hint: show('#hint'),
        stats: show('#stats'),
        note: one('#dialogo .nota').textContent,
        answers,
        overMap: cross(box, rect(one('#minimap'))),
        overPad: vis(one('#pad')) && cross(box, rect(one('#pad')))
      }
    },
    forge: () => {
      const r = window.runaGame.runa
      const npc = r.walker.map.npcs.find((n) => n.action && n.action.kind === 'smithy')
      if (npc) r.openSmithy(npc)
      return !!npc
    },
    tabs: () => ({
      heights: all('.s3-tabs button')
        .filter(vis)
        .map((b) => Math.round(b.getBoundingClientRect().height)),
      role: one('.shop3d') ? one('.shop3d').getAttribute('role') : null
    }),
    // Cada etiqueta posible de un boton tactil, en los tres tamanos de boton.
    labels: (pairs) => {
      const out = {
        btn: getComputedStyle(document.documentElement).getPropertyValue('--btn'),
        cut: []
      }
      for (const [kind, sel] of [
        ['normal', '#actions button[data-act="i"]'],
        ['primary', '#actions button.primary'],
        ['chip', '#actions button[data-act="menu"]']
      ]) {
        const b = one(sel)
        if (!b) continue
        const small = b.querySelector('small')
        const old = [small.textContent, small.classList.contains('long')]
        out[kind] = Math.round(b.getBoundingClientRect().width * 10) / 10
        for (const [text, fit] of pairs) {
          small.textContent = text
          small.classList.toggle('long', fit === 'long')
          if (small.scrollWidth > small.clientWidth) {
            out.cut.push(`${kind}: ${text} (${small.scrollWidth}>${small.clientWidth})`)
          }
        }
        small.textContent = old[0]
        small.classList.toggle('long', old[1])
      }
      return out
    },
    term: () => ({
      term: vis(one('#term')),
      toggle: one('.hab-toggle') ? vis(one('.hab-toggle')) : false,
      pad: vis(one('#pad'))
    })
  }
}

// Las etiquetas de los botones tactiles (ingles, castellano): las de tripo-heroe.html.
const LABELS = [
  ['Menu', 'Menu'],
  ['Hire', 'Contratar'],
  ['Run', 'Correr'],
  ['Walk', 'Caminar'],
  ['Text', 'Texto'],
  ['Town', 'Ciudad'],
  ['Accept', 'Aceptar'],
  ['Decline', 'Rechazar'],
  ['Say it', 'Decir'],
  ['Buy', 'Comprar'],
  ['OK', 'OK'],
  ['Back', 'Volver'],
  ['Leave', 'Irse'],
  ['Close', 'Cerrar'],
  ['Attack', 'Atacar'],
  ['Reload', 'Recarga'],
  ['Give up', 'Rendirse'],
  ['Strike', 'Golpear'],
  ['Wait (12)', 'Espera 12'],
  ['Use', 'Usar'],
  ['Bag', 'Mochila'],
  ['Cancel', 'Cancelar'],
  ['Guard', 'Guardia'],
  ['Potion 9', 'Pocion 9'],
  ['Back off', 'Retirada'],
  ['Talk', 'Hablar'],
  ['Duel', 'Desafiar'],
  ['Ranks', 'Ranking'],
  ['Shop', 'Tienda'],
  ['Forge', 'Forja'],
  ['Travel', 'Viajar'],
  ['Enter', 'Entrar'],
  ['Upgrade', 'Mejorar'],
  ['Temper', 'Templar'],
  ['Salvage', 'Desguazar'],
  ['Confirm', 'Confirmar']
]
const NAME = 'Ada Lovelace Byr'
const LONG = {
  en: 'You are online: players in your room can see your IP address.',
  es: 'Estas en linea: los de tu sala ven tu direccion IP ahora mismo.'
}

async function browse(origin, size, lang, steps) {
  const [width, height] = size.split('x').map(Number)
  const touch = Math.min(width, height) < 600
  const dir = fs.mkdtempSync(path.join(WORK, 'chrome-'))
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      '--mute-audio',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      `--user-data-dir=${dir}`,
      '--remote-debugging-port=0',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      'about:blank'
    ],
    { stdio: 'ignore' }
  )
  let page = null
  try {
    const portFile = path.join(dir, 'DevToolsActivePort')
    // En Windows el archivo puede estar tomado mientras Chrome lo escribe: se reintenta.
    let port = ''
    for (let i = 0; i < 150 && !port; i++) {
      await sleep(100)
      try {
        port = fs.readFileSync(portFile, 'utf8').split('\n')[0]
      } catch {
        // Todavia no esta.
      }
    }
    if (!port) throw new Error('Chrome no abrio')
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    page = await connect(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl)
    await page.send('Page.enable')
    await page.send('Runtime.enable')
    await page.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: touch ? 2 : 1,
      mobile: touch
    })
    if (touch) await page.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    const settings = {
      lang,
      net: 'off',
      netNoticed: true,
      homeNoticed: true,
      cameraV: 2,
      camera: 'third'
    }
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `localStorage.setItem('runa:web:settings', ${JSON.stringify(JSON.stringify(settings))})\n;(${inPage})()`
    })
    await page.send('Page.navigate', { url: origin + '/index.html' })
    const shot = async (name) => {
      if (!SHOTS) return
      fs.mkdirSync(SHOTS, { recursive: true })
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(path.join(SHOTS, `${size}-${lang}-${name}.png`), Buffer.from(data, 'base64'))
    }
    return await steps({ page, touch, width, height, shot })
  } finally {
    if (page) page.close()
    if (child.exitCode === null) {
      const gone = new Promise((resolve) => child.once('exit', resolve))
      if (process.platform === 'win32') {
        try {
          execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
        } catch {
          // Ya no estaba.
        }
      } else child.kill('SIGKILL')
      await Promise.race([gone, sleep(5000)])
    }
    // La carpeta de este Chrome se borra aca, con paciencia: Windows tarda un rato
    // en soltarla y al final de la corrida ya no habria a quien esperar.
    for (let i = 0; i < 40; i++) {
      try {
        fs.rmSync(dir, { recursive: true, force: true })
        break
      } catch {
        await sleep(250)
      }
    }
  }
}

const NEW_GAME = `() => window.AUD && AUD.button('New game|Partida nueva') && !AUD.button('New game|Partida nueva').disabled`

// El menu de titulo: donde quedo el menu y cada uno de sus botones.
const titleOf = (origin, size, lang) =>
  browse(origin, size, lang, async ({ page, shot }) => {
    await page.wait(NEW_GAME, 'el menu')
    await sleep(1500)
    await shot('titulo')
    return page.run(() => window.AUD.title())
  })

function audit(origin, size, lang) {
  return browse(origin, size, lang, async ({ page, touch, width, height, shot }) => {
    const out = { size, lang, touch, small: {}, overlaps: {} }
    const portrait = height > width
    // Lo chico y lo que se pisa, en la pantalla que se ve ahora.
    const state = async (name) => {
      const { small, overlaps } = await page.run(() => window.AUD.state())
      out.small[name] = small
      out.overlaps[name] = overlaps
      await shot(name)
    }
    const step = async (name, fn) => {
      try {
        await fn()
      } catch (error) {
        out[name + 'Error'] = String(error.message || error).slice(0, 300)
      }
    }
    const click = (source) => page.run((s) => window.AUD.click(s), source)

    await page.wait(NEW_GAME, 'el menu')
    await sleep(1500)
    out.title = await page.run(() => window.AUD.title())
    await shot('titulo')
    await click('^(New game|Partida nueva)')
    await page.wait(
      `() => [...document.querySelectorAll('form')].find((f) => f.offsetParent)`,
      'el nombre'
    )
    await page.run((name) => {
      const form = [...document.querySelectorAll('form')].find((f) => f.offsetParent)
      const input = form.querySelector('input[type="text"], input:not([type])')
      input.value = name
      input.dispatchEvent(new Event('input', { bubbles: true }))
      form.requestSubmit()
    }, NAME)
    // El aviso de girar se va solo a los seis segundos, y cuenta mientras el mundo
    // carga: para medirlo se abre la pausa apenas empieza la partida (con la pausa no
    // se ve y el reloj se frena), se espera la ciudad y recien ahi se vuelve al juego.
    const CITY = `() => window.runaGame && !runaGame.runa.title && runaPage().map === 'city'`
    await page.wait(`() => window.runaPage && runaPage().screen === 'play'`, 'la partida')
    await page.key('Escape')
    await page.wait(CITY, 'la ciudad')
    await sleep(400)
    await step('rotate', async () => {
      const early = (await page.run(() => window.AUD.pause())).open
      if (early) await click('^(Back to the game|Volver al juego)')
      // La pagina mira una vez por segundo si le toca mostrarlo.
      for (let i = 0; i < 12; i++) {
        await sleep(250)
        if (!touch || !portrait || (await page.run(() => window.AUD.rotate())).seen) break
      }
      out.rotate = { ...(await page.run(() => window.AUD.rotate())), early }
      await shot('girar')
      await page.key('Escape')
      await sleep(250)
      out.rotatePaused = await page.run(() => window.AUD.rotate())
      out.pause = await page.run(() => window.AUD.pause())
    })

    // La pausa con el teclado: Tab no sale de la hoja y las flechas mueven el foco.
    await step('pause', async () => {
      await state('pausa')
      const tabs = []
      for (let i = 0; i < 16; i++) {
        await page.key('Tab')
        tabs.push((await page.run(() => window.AUD.focus())).inPause)
      }
      const before = await page.run(() => window.AUD.focus())
      await page.key('ArrowDown')
      const after = await page.run(() => window.AUD.focus())
      await page.key('Tab', true)
      const back = await page.run(() => window.AUD.focus())
      out.keys = {
        tabs,
        arrow: before.text !== after.text && after.inPause,
        from: before.text,
        to: after.text,
        shiftTab: back.inPause
      }
      await click('^(Settings|Opciones)')
      await sleep(200)
      await state('pausa-opciones')
      out.pick = await page.run(() => window.AUD.pick())
      await click('^(Back|Volver)(Esc)?$')
      await click('^(Controls|Controles)')
      await sleep(200)
      out.controls = await page.run(() => window.AUD.controls())
      await state('pausa-controles')
      // Una pagina larga se lee con las flechas: baja de a poco, no salta al final.
      const scrolled = () => page.run(() => document.querySelector('#pause .sheet').scrollTop)
      const top = await scrolled()
      await page.key('ArrowDown')
      const down = await scrolled()
      await page.key('ArrowUp')
      out.read = { top, down, up: await scrolled() }
      await click('^(Back|Volver)(Esc)?$')
      await click('^(Back to the game|Volver al juego)')
      await sleep(300)
    })

    // Un heroe con todo: nivel 30, oro, equipo y 99 de cada material.
    await page.run(() => {
      const p = window.runaGame.runa.player
      p.gold = 123456
      for (const id of [
        'dagger',
        'sword',
        'spear',
        'crossbow',
        'warhammer',
        'longbow',
        'leather',
        'leather_cap',
        'shield',
        'boots',
        'chainmail',
        'iron_helmet',
        'plate'
      ]) {
        p.items.add(id)
      }
      p.potions = 9
      p.mats = { bone: 99, iron: 99, steel: 99, rune: 99, shard: 99 }
      p.xp = 200000
    })
    await sleep(2200)
    out.who = await page.run(() => window.AUD.who('#stats'))
    await state('juego')
    // Un nombre comun, de 8 letras: entero donde la ficha tiene lugar.
    out.shortName = await page.run(async () => {
      const { runa } = window.runaGame
      const long = runa.name
      runa.name = 'Leonardo'
      await new Promise((resolve) => setTimeout(resolve, 700))
      const name = document.querySelector('#stats .who-name')
      const seen = { text: name.textContent, need: name.scrollWidth, has: name.clientWidth }
      runa.name = long
      await new Promise((resolve) => setTimeout(resolve, 700))
      return seen
    })

    await step('toast', async () => {
      out.toast = await page.run((text) => window.AUD.toast(text), LONG[lang] || LONG.en)
      await sleep(600)
      await state('aviso')
      await page.run(() => window.AUD.toastOff())
    })

    if (touch) {
      await step('labels', async () => {
        const pairs = LABELS.map((pair) => pair[lang === 'es' ? 1 : 0]).map((text) => [
          text,
          labelFit(text)
        ])
        out.labels = await page.run((list) => window.AUD.labels(list), pairs)
      })
    }

    await step('skills', async () => {
      await page.key('c')
      await page.wait(`() => window.runaSkills && runaSkills().open`, 'las habilidades', 8000)
      await sleep(500)
      const first = await page.run(() => ({
        panel: window.AUD.panel('.hab'),
        learn: window.AUD.inScreen('.hab-foot [data-key="enter"]')
      }))
      await state('habilidades')
      const rows = await page.run(() => document.querySelectorAll('.hab-list li').length)
      for (let i = 1; i < rows; i++) await page.key('ArrowDown')
      await sleep(300)
      const last = await page.run(() => ({
        panel: window.AUD.panel('.hab'),
        learn: window.AUD.inScreen('.hab-foot [data-key="enter"]'),
        row: window.AUD.inScreen('.hab-list .on'),
        detail: window.AUD.inScreen('.hab-detail')
      }))
      await shot('habilidades-ultima')
      out.skills = { rows, first, last }
      await page.key('Escape')
      await sleep(400)
    })

    await step('party', async () => {
      await page.key('u')
      await sleep(700)
      await page.run(() => {
        const r = window.runaGame.runa
        if (!(window.runaGrupo && window.runaGrupo().open) && r.openParty) r.openParty()
      })
      await page.wait(`() => window.runaGrupo && runaGrupo().open`, 'el grupo', 8000)
      await sleep(500)
      const panel = await page.run(() => window.AUD.panel('.grp'))
      await state('grupo')
      const count = await page.run(() => document.querySelectorAll('.grp-list > *').length)
      const rows = []
      for (let i = 0; i < count; i++) {
        if (i) await page.key('ArrowDown')
        await sleep(250)
        rows.push(await page.run(() => window.AUD.partyRow()))
      }
      await shot('grupo-ultima')
      out.party = { panel, count, rows }
      await page.key('Escape')
      await sleep(400)
      await page.run(() => {
        const r = window.runaGame.runa
        if (r.partyOpen && r.closeParty) r.closeParty()
      })
    })

    await step('inventory', async () => {
      await page.key('i')
      await page.wait(`() => window.runaInventory && runaInventory().open`, 'el inventario', 8000)
      await sleep(900)
      const views = [await page.run(() => window.AUD.inventory())]
      out.invWho = await page.run(() => window.AUD.who('.inv-who'))
      await state('inventario')
      for (let i = 0; i < 5; i++) {
        await page.key('ArrowDown')
        await sleep(200)
        views.push(await page.run(() => window.AUD.inventory()))
      }
      out.inventory = {
        listWidth: Math.min(...views.map((v) => v.listWidth)),
        detailIn: views.every((v) => v.detailIn),
        detail: views[0].detail,
        cutNames: [...new Set(views.flatMap((v) => v.cutNames))],
        past: [...new Set(views.flatMap((v) => v.past))],
        purses: []
      }
      // Con tres y con cinco clases de materiales la bolsa ocupa mas renglones.
      for (const mats of [
        { bone: 12, iron: 8, steel: 3 },
        { bone: 12, iron: 8, steel: 3, rune: 2, shard: 1 }
      ]) {
        await page.run((mats) => {
          window.runaGame.runa.player.mats = mats
        }, mats)
        await sleep(400)
        out.inventory.purses.push(await page.run(() => window.AUD.purse()))
        await shot('inventario-bolsa-' + Object.keys(mats).length)
      }
      await page.key('Escape')
      await sleep(400)
    })

    await step('atlas', async () => {
      await page.key('m')
      await page.wait(
        `() => document.getElementById('atlas') && !document.getElementById('atlas').hidden`,
        'el mapa',
        8000
      )
      await sleep(600)
      out.atlas = await page.run(() => window.AUD.atlas())
      await state('mapa')
      out.atlasOpen = await page.run(() => window.AUD.chip())
      await sleep(200)
      await shot('mapa-referencias')
      await page.key('Escape')
      await sleep(400)
    })

    await step('term', async () => {
      await page.key('Tab')
      await sleep(700)
      out.term = await page.run(() => window.AUD.term())
      await shot('texto')
      await page.key('Tab')
      await sleep(400)
    })

    await step('talk', async () => {
      out.talkWith = await page.run(() => window.AUD.talk())
      await sleep(2500)
      out.dialogue = await page.run(() => window.AUD.dialogue())
      await state('charla')
      await page.key('Escape')
      await sleep(500)
      await page.run(() => {
        const r = window.runaGame.runa
        if (r.talk && r.closeTalk) r.closeTalk()
      })
      await sleep(300)
    })

    await step('forge', async () => {
      await page.run(() => window.AUD.forge())
      await sleep(3000)
      out.forge = await page.run(() => window.AUD.tabs())
      await state('herreria')
      await page.key('Escape')
      await sleep(500)
    })

    out.errors = [...page.errors]
    return out
  })
}

// --- Los chequeos ---------------------------------------------------------------

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function checks(m, other) {
  const list = []
  const add = (id, what, ok, detail) => list.push({ id, what, ok, detail })
  const [width, height] = m.size.split('x').map(Number)
  const portrait = height > width
  const phone = m.touch

  if (phone) {
    for (const [name, panel] of [
      ['habilidades', m.skills && m.skills.first.panel],
      ['grupo', m.party && m.party.panel]
    ]) {
      if (!panel) {
        add(1, `${name}: panel a pantalla completa`, false, 'no se abrio')
        continue
      }
      const hidden = panel.under.filter(([, covered]) => covered).length
      add(
        1,
        `${name}: pantalla completa, fondo solido y tapa los controles`,
        panel.full && panel.alpha >= 0.97 && hidden === panel.under.length,
        `caja ${panel.rect} de ${width}x${height}, alfa ${panel.alpha}, tapa ${hidden}/${panel.under.length}`
      )
    }
  }
  if (m.skills) {
    const { first, last } = m.skills
    add(
      2,
      'habilidades: el panel no se desliza y Aprender queda a la vista',
      first.panel.fits &&
        last.panel.fits &&
        first.learn.ok &&
        last.learn.ok &&
        last.row.ok &&
        (!phone || last.detail.ok),
      `alto ${first.panel.scroll.join('/')}; boton en la primera ${first.learn.rect} y en la ultima ${last.learn.rect} (${m.skills.rows} filas)`
    )
  } else add(2, 'habilidades', false, m.skillsError || 'no se abrio')
  if (phone && portrait) {
    const rows = (m.party && m.party.rows) || []
    add(
      3,
      'grupo: la fila elegida a la vista y su ultimo renglon no toca los botones',
      rows.length > 0 && rows.every((row) => row.ok && row.row),
      rows
        .map(
          (row, i) =>
            `${i + 1}: ${row.ok ? 'bien' : 'PISA'}${row.row ? '' : ' FILA TAPADA'} (${row.last && row.last[3]} / pie ${row.foot && row.foot[1]})`
        )
        .join(', ') || m.partyError
    )
  }
  if (m.dialogue) {
    const d = m.dialogue
    const landscapePhone = phone && !portrait
    const fourth = d.answers[3]
    add(
      4,
      'charla: sin registro ni ayuda detras, y la cuarta respuesta entera',
      d.log === 'hidden' &&
        d.hint === 'hidden' &&
        (!landscapePhone || d.stats === 'hidden') &&
        !!fourth &&
        d.answers.every((a) => a.ok),
      `registro ${d.log}, ayuda ${d.hint}, ficha ${d.stats}; respuestas ${d.answers.map((a) => a.height + (a.ok ? '' : ' CORTADA')).join(' ')}` +
        (phone ? '' : `; nota "${d.note}"`)
    )
  } else add(4, 'charla', false, m.talkError || 'nadie converso (' + m.talkWith + ')')
  if (m.toast) {
    const t = m.toast
    add(
      5,
      'aviso: con fondo, se lee y no pisa el registro',
      !t.overLog && t.alpha >= 0.9 && t.contrast >= 7 && t.inScreen,
      `caja ${t.rect}, registro ${t.log}, alfa ${t.alpha}, contraste ${t.contrast}:1, role ${t.role}`
    )
  }
  if (m.read && !phone) {
    const { top, down, up } = m.read
    add(
      13,
      'Controles se lee con las flechas, de a poco',
      down > top && down - top <= 120 && up < down,
      `${top}, ${down}, ${up}`
    )
  }
  const level = m.lang === 'es' ? '· Nv 30' : '· Lv 30'
  add(
    6,
    'el nivel a la vista con un nombre de 16 letras',
    !!m.who &&
      m.who.ok &&
      m.who.text === level &&
      !!m.invWho &&
      m.invWho.ok &&
      m.invWho.text === level,
    `ficha "${m.who && m.who.text}" ${m.who && m.who.rect}; inventario "${m.invWho && m.invWho.text}" ${m.invWho && m.invWho.rect}`
  )
  if (m.shortName && width >= 390) {
    const { text, need, has } = m.shortName
    add(
      6,
      'un nombre de 8 letras, entero',
      text === 'Leonardo' && need <= has,
      `${need} de ${has} px`
    )
  }
  if (phone && m.inventory) {
    const v = m.inventory
    if (portrait) {
      add(
        7,
        'inventario: nada se sale de la ficha del objeto',
        v.past.length === 0,
        v.past.join('; ') || 'nada'
      )
    } else {
      add(
        7,
        'inventario acostado: lista de 280 px o mas (200 en los chicos), nombres enteros y nada fuera de la ficha',
        v.listWidth >= (width < 760 ? 200 : 280) &&
          v.cutNames.length === 0 &&
          v.detailIn &&
          v.past.length === 0,
        `lista ${v.listWidth} px, ficha ${v.detail}, cortados: ${v.cutNames.join(', ') || 'ninguno'}, se salen: ${v.past.join('; ') || 'nada'}`
      )
    }
  }
  if (phone && m.inventory) {
    const purses = m.inventory.purses
    add(
      7,
      'inventario: el oro, las pociones y los materiales dentro de la pantalla',
      purses.length === 2 && purses.every((p) => p.shown === 3 && p.bottom <= p.height),
      purses.map((p) => `${p.shown} a la vista, hasta ${p.bottom} de ${p.height}`).join('; ')
    )
  }
  if (phone && portrait && m.rotate) {
    add(
      8,
      'el aviso de girar no pisa la ficha y se va con la pausa',
      m.rotate.seen && !m.rotate.overStats && !m.rotate.overMap && !m.rotatePaused.seen,
      `aviso ${m.rotate.rect} (z ${m.rotate.z}), ficha ${m.rotate.stats}; con la pausa ${m.rotatePaused.seen ? 'se ve' : 'no se ve'}`
    )
  }
  if (phone && m.atlas) {
    const a = m.atlas
    const folded =
      !portrait ||
      (a.legend[0] <= 48 &&
        a.legend[1] <= 48 &&
        a.chip[0] <= 48 &&
        a.chip[1] <= 48 &&
        a.chip[0] >= 40)
    add(
      9,
      'mapa: referencias plegadas (parado) y Cerrar sin la tecla',
      folded &&
        !/\(M\)/.test(a.close) &&
        (!portrait || (m.atlasOpen && m.atlasOpen.open && m.atlasOpen.inScreen)),
      `referencias ${a.legend.join('x')}, ficha ${a.chip.join('x')}, boton "${a.close}"` +
        (portrait ? `, abiertas ${m.atlasOpen && m.atlasOpen.legend}` : '')
    )
  }
  const tabs = (m.forge && m.forge.heights) || []
  if (phone) {
    // El enlace de los creditos es del menu de titulo, que esta auditoria no juzga.
    const small = Object.entries(m.small).flatMap(([state, items]) =>
      items.map((item) => state + ': ' + item)
    )
    add(
      10,
      'nada que se toque mide menos de 40 px',
      small.length === 0 && tabs.length > 0 && tabs.every((h) => h >= 40),
      `pestanas de la herreria ${tabs.join(' ')}; ${small.join(' | ') || 'nada chico'}`
    )
    if (m.labels) {
      add(
        11,
        'las etiquetas de los botones tactiles entran',
        m.labels.cut.length === 0,
        `boton ${m.labels.normal} px; ${m.labels.cut.join(', ') || 'todas entran'}`
      )
    }
    if (m.controls) {
      const c = m.controls
      add(
        12,
        'Controles: primero el telefono, el teclado plegado',
        /On a phone|En el celular/.test(c.first || '') && c.folded === true && c.height < 900,
        `primer grupo "${c.first}", alto ${c.height} px, plegado ${c.folded}`
      )
    }
  } else {
    add(
      10,
      'las pestanas de la herreria miden 40 px o mas',
      tabs.length > 0 && tabs.every((h) => h >= 40),
      `pestanas ${tabs.join(' ')}`
    )
  }
  if (m.keys) {
    const k = m.keys
    add(
      13,
      'pausa: Tab no sale, las flechas mueven el foco y Opciones lo conserva',
      k.tabs.every(Boolean) && k.arrow && k.shiftTab && !!m.pick && m.pick.ok,
      `Tab adentro ${k.tabs.filter(Boolean).length}/16, flecha "${k.from}" > "${k.to}", despues de elegir "${m.pick && m.pick.picked}" el foco en "${m.pick && m.pick.focus}"; role ${m.pause && m.pause.role}`
    )
  } else add(13, 'pausa', false, m.pauseError || 'no se midio')
  if (other) {
    add(
      14,
      'el menu de titulo, igual al del otro build',
      same(m.title, other),
      `menu ${m.title.main} contra ${other.main}, ${m.title.buttons.length} botones contra ${other.buttons.length}`
    )
  }
  add(
    'errores',
    'sin errores de la pagina',
    m.errors.length === 0 && !Object.keys(m).some((key) => key.endsWith('Error')),
    [
      ...m.errors,
      ...Object.keys(m)
        .filter((key) => key.endsWith('Error'))
        .map((key) => key + ': ' + m[key])
    ].join(' | ') || 'ninguno'
  )
  return list
}

async function main() {
  if (!CHROME) throw new Error('No encuentro Chrome: pasalo con --chrome')
  const other = AGAINST && path.resolve(AGAINST)
  for (const folder of [URL_BASE ? null : SITE, other]) {
    if (folder && !fs.existsSync(path.join(folder, 'index.html'))) {
      throw new Error(`${folder} no tiene un sitio armado: corre node scripts/build-web.js`)
    }
  }
  const mine = URL_BASE ? { origin: URL_BASE.replace(/\/$/, ''), close() {} } : await serve(SITE)
  const theirs = other ? await serve(other) : null
  const all = []
  let failed = 0
  try {
    for (const size of SIZES) {
      for (const lang of LANGS) {
        const measured = await audit(mine.origin, size, lang)
        const before = theirs ? await titleOf(theirs.origin, size, lang) : null
        const results = checks(measured, before)
        all.push({ ...measured, checks: results })
        console.log(`\n${size} ${lang} (${measured.touch ? 'telefono' : 'computadora'})`)
        for (const { id, what, ok, detail } of results) {
          if (!ok) failed++
          console.log(
            `  ${ok ? 'bien ' : 'FALLA'} ${String(id).padStart(2)} ${what}\n           ${detail}`
          )
        }
        const piled = Object.entries(measured.overlaps).filter(([, items]) => items.length)
        for (const [state, items] of piled) {
          console.log(`  se pisan en ${state}: ${items.join(', ')}`)
        }
        if (measured.term) {
          const { term, toggle, pad } = measured.term
          console.log(
            `  pantalla de texto ${term ? 'abierta' : 'cerrada'}: boton de habilidades ${toggle ? 'a la vista' : 'oculto'}, joystick ${pad ? 'a la vista' : 'oculto'}`
          )
        }
        if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(all, null, 1))
      }
    }
  } finally {
    mine.close()
    if (theirs) theirs.close()
  }
  console.log(
    `\n${failed ? failed + ' chequeos fallan' : 'todos los chequeos pasan'} (${all.length} corridas)`
  )
  if (failed) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(() => {
    // Chrome puede tardar en soltar su carpeta: si no se deja borrar, queda en la
    // de temporales del sistema.
    try {
      fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
    } catch {
      // Nada que hacer.
    }
  })
