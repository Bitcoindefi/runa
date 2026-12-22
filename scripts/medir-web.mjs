#!/usr/bin/env node
// Mide cuanto le cuesta la pagina 2.5D a un telefono: levanta un sitio ya armado
// (scripts/build-web.js), lo abre en un Chrome sin ventana que imita un celular
// con el procesador frenado, empieza una partida y mide parado en la ciudad y en
// la pradera.
//
//   node scripts/build-web.js
//   node scripts/medir-web.mjs                       mide out/web
//   node scripts/medir-web.mjs --contra otra/carpeta compara contra otro build
//   node scripts/medir-web.mjs --cpu 1 --pc          como computadora
//
// Con --contra los dos builds se turnan (A, B, B, A): asi, si la maquina se pone
// lenta un rato, les toca a los dos. El numero para comparar es "ms por cuadro"
// (trabajo del hilo principal); los fps tambien dependen de la pantalla y del
// resto de la maquina. Imita un telefono con la GPU de esta computadora: sirve
// para comparar versiones, no reemplaza probar en un telefono de verdad.
//
// No tiene que haber otra cosa pesada corriendo al mismo tiempo.

import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const option = (name, fallback) => {
  const at = argv.indexOf('--' + name)
  return at === -1 ? fallback : argv[at + 1]
}
const SITE = path.resolve(option('sitio', path.join(ROOT, 'out', 'web')))
const AGAINST = option('contra', null)
const CPU = Number(option('cpu', 4))
const SAMPLE = Number(option('ms', 4000))
const PC = argv.includes('--pc')
const CHROME =
  option('chrome', process.env.CHROME) ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].find((file) => fs.existsSync(file))
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'runa-medir-'))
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

// El sitio armado, con la cuenta de los bytes que se pidieron.
function serve(folder) {
  const site = { bytes: 0, files: [] }
  const server = http.createServer((req, res) => {
    let name = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (name.endsWith('/')) name += 'index.html'
    const file = path.join(folder, name)
    if (!file.startsWith(folder + path.sep)) return res.writeHead(403).end()
    fs.readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end()
      site.bytes += data.length
      site.files.push([name, data.length])
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] || 'application/octet-stream'
      })
      res.end(data)
    })
  })
  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      site.origin = `http://127.0.0.1:${server.address().port}`
      site.close = () => server.close()
      resolve(site)
    })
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
  const run = async (expression) => {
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
  const wait = async (expression, what, ms = 40000) => {
    const until = Date.now() + ms
    while (Date.now() < until) {
      if (await run(`(() => { try { return !!(${expression}) } catch { return false } })()`)) return
      await sleep(100)
    }
    throw new Error(`no llego: ${what}`)
  }
  return { send, run, wait, errors, close: () => ws.close() }
}

const BUTTON = `[...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.includes('New game'))`
const FIELD = `(() => {
  const runa = window.runaGame.runa
  const action = runa.walker.action
  runa.walker.action = () => ({ kind: 'travel', to: 'field' })
  runa.enter()
  runa.walker.action = action
})()`
const FPS = `new Promise((done) => {
  const start = performance.now()
  const gaps = []
  let last = start
  const step = (now) => {
    gaps.push(now - last)
    last = now
    if (now - start < ${SAMPLE}) return requestAnimationFrame(step)
    gaps.sort((a, b) => a - b)
    done({ frames: gaps.length, p95: gaps[Math.floor(gaps.length * 0.95)] })
  }
  requestAnimationFrame(step)
})`

async function measure(folder) {
  const site = await serve(folder)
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
    for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100)
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0]
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    page = await connect(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl)
    await page.send('Page.enable')
    await page.send('Runtime.enable')
    await page.send('Performance.enable')
    await page.send(
      'Emulation.setDeviceMetricsOverride',
      PC
        ? { width: 1440, height: 810, deviceScaleFactor: 1, mobile: false }
        : { width: 844, height: 390, deviceScaleFactor: 2, mobile: true }
    )
    if (!PC) await page.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `localStorage.setItem('runa:web:settings', '{"lang":"en","net":"off","netNoticed":true}')
        window.__tirones = []
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) window.__tirones.push([e.startTime, e.duration])
        }).observe({ type: 'longtask', buffered: true })`
    })
    await page.send('Emulation.setCPUThrottlingRate', { rate: CPU })
    const start = Date.now()
    await page.send('Page.navigate', { url: site.origin + '/index.html' })
    await page.wait(BUTTON, 'el menu')
    const menu = (Date.now() - start) / 1000
    const menuMb = site.bytes / 1e6
    // La carga del menu se mide con el procesador frenado; el armado del mapa va a
    // velocidad normal, para que una corrida entre en medio minuto.
    await page.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await page.run(`${BUTTON}.click()`)
    const form = `[...document.querySelectorAll('form')].find((f) => f.offsetParent)`
    await page.wait(form, 'el nombre')
    const played = await page.run(`(() => {
      const form = ${form}
      const input = form.querySelector('input[type="text"], input:not([type])')
      input.value = 'Ada'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      const now = performance.now()
      form.requestSubmit()
      return now
    })()`)
    await page.wait(
      'window.runaGame && !runaGame.runa.title && runaPage().map === "city"',
      'la ciudad'
    )
    const metrics = async () =>
      Object.fromEntries(
        (await page.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])
      )
    const spot = async () => {
      const before = await metrics()
      const { frames, p95 } = await page.run(FPS)
      const after = await metrics()
      const per = (key) => ((after[key] - before[key]) * 1000) / frames
      const { calls, triangles } = await page.run('runaInfo()')
      return {
        fps: frames / (SAMPLE / 1000),
        p95,
        work: per('TaskDuration'),
        script: per('ScriptDuration'),
        calls,
        triangles
      }
    }
    await sleep(5000)
    const freeze = await page.run(
      `Math.max(0, ...__tirones.filter(([at]) => at >= ${played} - 50).map(([, ms]) => ms))`
    )
    await page.send('Emulation.setCPUThrottlingRate', { rate: CPU })
    await sleep(500)
    const cityMb = site.bytes / 1e6
    const city = await spot()
    await page.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await page.run(FIELD)
    await page.wait('runaGame.runa.field && runaPage().map !== "city"', 'la pradera')
    await sleep(3000)
    await page.send('Emulation.setCPUThrottlingRate', { rate: CPU })
    await sleep(500)
    const field = await spot()
    return {
      menu,
      menuMb,
      cityMb,
      freeze,
      totalMb: site.bytes / 1e6,
      city,
      field,
      errors: page.errors
    }
  } finally {
    if (page) page.close()
    if (child.exitCode === null) {
      if (process.platform === 'win32') {
        try {
          execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
        } catch {
          // Ya no estaba.
        }
      } else child.kill('SIGKILL')
    }
    site.close()
  }
}

const mean = (list, read) => list.reduce((sum, item) => sum + read(item), 0) / list.length
function report(name, runs) {
  console.log(`\n${name} (${runs.length} ${runs.length === 1 ? 'corrida' : 'corridas'})`)
  console.log(
    `  menu en ${mean(runs, (r) => r.menu).toFixed(1)} s con ${mean(runs, (r) => r.menuMb).toFixed(1)} MB; ` +
      `${mean(runs, (r) => r.cityMb).toFixed(1)} MB en la ciudad, ${mean(runs, (r) => r.totalMb).toFixed(1)} MB con la pradera`
  )
  console.log(
    `  tiron mas largo al entrar a la ciudad (procesador normal): ${runs.map((r) => (r.freeze / 1000).toFixed(1)).join(', ')} s`
  )
  for (const [place, key] of [
    ['ciudad', 'city'],
    ['pradera', 'field']
  ]) {
    const each = runs.map((r) => r[key].work.toFixed(1)).join(', ')
    console.log(
      `  ${place.padEnd(8)} ${mean(runs, (r) => r[key].work).toFixed(1)} ms por cuadro [${each}], ` +
        `script ${mean(runs, (r) => r[key].script).toFixed(1)}, ` +
        `${mean(runs, (r) => r[key].fps).toFixed(0)} fps, p95 ${mean(runs, (r) => r[key].p95).toFixed(0)} ms, ` +
        `${runs[0][key].calls} dibujos, ${Math.round(runs[0][key].triangles / 1000)}k triangulos`
    )
  }
  const errors = [...new Set(runs.flatMap((r) => r.errors))]
  for (const error of errors) console.log(`  error de la pagina: ${error}`)
  return errors.length
}

async function main() {
  if (!CHROME) throw new Error('No encuentro Chrome: pasalo con --chrome')
  const other = AGAINST && path.resolve(AGAINST)
  for (const folder of [SITE, other]) {
    if (folder && !fs.existsSync(path.join(folder, 'index.html'))) {
      throw new Error(`${folder} no tiene un sitio armado: corre node scripts/build-web.js`)
    }
  }
  const mine = []
  const theirs = []
  for (const turn of other ? [theirs, mine, mine, theirs] : [mine]) {
    turn.push(await measure(turn === mine ? SITE : other))
  }
  let failed = 0
  if (other) failed += report(`contra ${other}`, theirs)
  failed += report(SITE, mine)
  if (failed) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(() => fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))
