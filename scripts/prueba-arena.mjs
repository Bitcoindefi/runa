#!/usr/bin/env node
// Prueba de punta a punta del Coliseo en linea: la pagina 2.5D (tripo-heroe.html)
// con el juego entero adentro y la presencia sobre WebRTC.
//
// Levanta el visor local y dos Chrome sin ventana, cada uno con su perfil, y
// los hace jugar como dos personas que comparten un codigo de sala:
//
//   1. Entran a la misma sala con un codigo al azar, A desafia a B con E, B
//      acepta con Enter, pelean en el Coliseo hasta un resultado y los dos
//      vuelven a la ciudad de acuerdo en quien gano.
//   2. En pleno duelo el host cierra su pagina: el otro se queda con la
//      victoria y sale del Coliseo, y el que se fue tiene la derrota guardada.
//   3. En pleno duelo se mata el navegador del host, sin despedida: el otro sale
//      solo del Coliseo, sin ganador (la salida Q sigue bloqueada en el duelo).
//   4. En pleno duelo cada pagina se congela 5 s, como al armar el Coliseo con
//      la red lenta o en un telefono: el duelo sigue y termina bien.
//   5. Los dos aprendieron la tecnica del arma (L8): las activas del duelo
//      quedan acordadas, con el rival herido la tecla 1 la arma y el golpe
//      siguiente sale con ella igual en las dos paginas.
//   6. Una pagina que no anuncia habilidades (como una de antes de L8): las
//      activas quedan apagadas para los dos y la tecla 1 no arma nada.
//   7. El chat escrito de la sala: Enter lo abre, escribir no mueve al heroe,
//      el otro lo lee tapado y como texto, una inundacion llega cortada, un
//      jugador silenciado no se ve y cerrar el chat queda guardado.
//   8. El chat de Mundo: A (en la PC) y B (un telefono de 412x915 tactil)
//      estan en salas distintas y despues B en ninguna. Lo que A escribe en
//      Mundo le llega a B; lo de la Sala no sale a Mundo. El chat no pisa el
//      minimapa ni el HUD en ninguna de las dos pantallas. Usan un mundo
//      aparte (?mundo=CODIGO), no el de los jugadores de verdad.
//   9. Un duelo con apuesta en Stellar TESTNET (lib/stake.js): las dos paginas
//      conectan su wallet, A desafia por 5 XLM de prueba, los dos depositan en el
//      contrato, pelean y el que pierde firma el pago. Despues se comprueba en la
//      cadena. Crea dos cuentas nuevas y las fondea con Friendbot, asi que no
//      corre si no se la pide: --only 9. La extension de Freighter es de mentira
//      (firma sola, con esas cuentas); la pagina, la red y el contrato, no.
//
// Los Chrome van sin sonido (--mute-audio) y el juego con el sonido apagado;
// con --sound el juego suena (igual mudo) y la corrida 1 cuenta el remate.
//
//   node scripts/prueba-arena.mjs [--chrome ruta] [--only 1,2,3,4,5,6,7,8] [--keep] [--verbose] [--sound]
//   node scripts/prueba-arena.mjs --only 9 [--shots carpeta]
//   node scripts/prueba-arena.mjs --url https://playruna.vercel.app/jugar
//
// Con --url no levanta el visor: los dos Chrome abren esa pagina publicada.
//
// Necesita internet: Trystero se encuentra con el otro por trackers publicos
// de BitTorrent (despues el duelo va directo, navegador a navegador). Sale con
// codigo distinto de cero si algo falla.

import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const option = (name, fallback) => {
  const at = argv.indexOf('--' + name)
  return at === -1 ? fallback : argv[at + 1]
}
const KEEP = argv.includes('--keep')
const VERBOSE = argv.includes('--verbose')
const ONLY = new Set(String(option('only', '1,2,3,4,5,6,7,8')).split(','))
const SOUND = argv.includes('--sound')
const URL_BASE = option('url', null)
// Con --shots carpeta, las corridas 5 y 6 guardan una foto del duelo ahi.
const SHOTS = option('shots', null)
const CHROME = option('chrome', process.env.CHROME || findChrome())
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'runa-arena-'))
// Las paginas de la prueba entran a un Mundo aparte (?mundo=), nunca al de los
// jugadores de verdad: lo que escriben no le llega a nadie mas.
const TEST_WORLD = 'P' + Math.random().toString(36).slice(2, 9).toUpperCase()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const started = Date.now()
const seconds = (from) => ((Date.now() - from) / 1000).toFixed(1) + ' s'
const log = (text) => console.log(`[${seconds(started).padStart(7)}] ${text}`)

function findChrome() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  return candidates.find((file) => fs.existsSync(file)) || candidates[0]
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

function roomCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = 'T'
  for (let i = 0; i < 6; i++) code += letters[Math.floor(Math.random() * letters.length)]
  return code
}

function kill(child) {
  if (!child || child.exitCode !== null) return
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } else child.kill('SIGKILL')
  } catch {
    // Ya no estaba.
  }
}

// --- El visor ----------------------------------------------------------------

async function startViewer() {
  const port = await freePort()
  const storage = path.join(WORK, 'storage')
  fs.mkdirSync(storage, { recursive: true })
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'tripo-viewer.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), RUNA_STORAGE: storage },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk))
  child.stderr.on('data', (chunk) => (output += chunk))
  const origin = `http://127.0.0.1:${port}`
  const until = Date.now() + 120000
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error('el visor se cerro:\n' + output)
    try {
      const response = await fetch(origin + '/juego.js', { signal: AbortSignal.timeout(20000) })
      if (response.ok) {
        await response.arrayBuffer()
        return { child, origin, output: () => output }
      }
    } catch {
      // Todavia arrancando o empaquetando el juego.
    }
    await sleep(250)
  }
  throw new Error('el visor no sirvio juego.js a tiempo:\n' + output)
}

// --- Chrome por CDP ------------------------------------------------------------

class Page {
  constructor(tag, socketUrl) {
    this.tag = tag
    this.ws = new WebSocket(socketUrl)
    this.seq = 0
    this.pending = new Map()
    this.errors = []
    this.onBinding = null
    this.ws.onmessage = (event) => {
      const message = JSON.parse(event.data)
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) reject(new Error(message.error.message))
        else resolve(message.result)
      } else if (message.method === 'Runtime.bindingCalled') {
        if (this.onBinding) this.onBinding(message.params.payload)
      } else if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails
        const text = (details.exception && details.exception.description) || details.text
        this.errors.push(text)
        if (VERBOSE) log(`${this.tag} exception: ${text}`)
      } else if (VERBOSE && message.method === 'Runtime.consoleAPICalled') {
        const args = message.params.args.map((arg) => arg.value ?? arg.description ?? '')
        log(`${this.tag} console.${message.params.type}: ${args.join(' ').slice(0, 240)}`)
      }
    }
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve
      this.ws.onerror = () => reject(new Error('sin CDP para ' + tag))
    })
    this.closed = new Promise((resolve) => this.ws.addEventListener('close', resolve))
  }

  send(method, params = {}, ms = 20000) {
    const id = ++this.seq
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      setTimeout(() => {
        if (!this.pending.has(id)) return
        this.pending.delete(id)
        reject(new Error(`${this.tag}: CDP ${method} sin respuesta`))
      }, ms)
    })
  }

  async eval(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    })
    if (result.exceptionDetails) {
      const details = result.exceptionDetails
      throw new Error(
        `${this.tag}: ${(details.exception && details.exception.description) || details.text}`
      )
    }
    return result.result.value
  }

  async waitFor(expression, ms, what) {
    const until = Date.now() + ms
    let last = null
    while (Date.now() < until) {
      try {
        last = await this.eval(`(() => { try { return ${expression} } catch { return null } })()`)
        if (last) return last
      } catch (error) {
        last = error.message
      }
      await sleep(150)
    }
    const errors = this.errors.length ? '\n  errores de la pagina: ' + this.errors.join(' | ') : ''
    throw new Error(`${this.tag}: no llego "${what}" en ${ms / 1000} s${errors}`)
  }

  // Lo que la pagina sabe del juego, en una sola lectura.
  state() {
    return this.eval(`(() => {
      const page = window.runaPage()
      const s = page.live
      return {
        map: page.map,
        room: page.room,
        figures: page.figures,
        duelFeel: page.duelFeel,
        sound: page.sound,
        live: s && {
          title: s.title,
          location: s.location,
          world: s.world,
          near: s.near,
          invite: s.invite,
          arena: s.arena,
          pvp: s.pvp,
          lastDuel: s.lastDuel,
          hp: s.hp
        }
      }
    })()`)
  }

  key(name, type) {
    const spec = KEYS[name]
    const base = {
      key: name,
      code: spec.code,
      windowsVirtualKeyCode: spec.keyCode,
      nativeVirtualKeyCode: spec.keyCode
    }
    if (type === 'keyUp') return this.send('Input.dispatchKeyEvent', { type, ...base })
    return this.send('Input.dispatchKeyEvent', {
      type: spec.text ? 'keyDown' : 'rawKeyDown',
      ...base,
      ...(spec.text ? { text: spec.text, unmodifiedText: spec.text } : {})
    })
  }

  async press(name) {
    await this.key(name, 'keyDown')
    await this.key(name, 'keyUp')
  }

  close() {
    try {
      this.ws.close()
    } catch {
      // Ya cerrado.
    }
  }
}

const KEYS = {
  Escape: { code: 'Escape', keyCode: 27 },
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  e: { code: 'KeyE', keyCode: 69, text: 'e' },
  w: { code: 'KeyW', keyCode: 87, text: 'w' },
  f: { code: 'KeyF', keyCode: 70, text: 'f' },
  r: { code: 'KeyR', keyCode: 82, text: 'r' },
  v: { code: 'KeyV', keyCode: 86, text: 'v' },
  c: { code: 'KeyC', keyCode: 67, text: 'c' },
  b: { code: 'KeyB', keyCode: 66, text: 'b' },
  1: { code: 'Digit1', keyCode: 49, text: '1' }
}

// Los juegos nuevos arrancan livianos (sin sombras, efectos bajos) y en ingles.
// Sin la sala publica al empezar: la prueba elige la sala con su codigo.
// El sonido del juego apagado salvo con --sound.
const SETTINGS = JSON.stringify({
  lang: 'en',
  effects: 'low',
  shadows: false,
  net: 'off',
  sound: SOUND
})

/**
 * @param {string} tag
 * @param {string} origin
 * @param {object} [opts]
 * @param {string} [opts.query] lo que va despues de ? en la direccion
 * @param {[number, number]} [opts.phone] ancho y alto de un telefono tactil
 * @param {object} [opts.account] la cuenta de prueba que firma como Freighter
 */
async function launch(tag, origin, opts = {}) {
  const port = await freePort()
  const dir = path.join(WORK, 'chrome-' + tag)
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      '--mute-audio',
      `--user-data-dir=${dir}`,
      `--remote-debugging-port=${port}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--window-size=1100,700',
      'about:blank'
    ],
    { stdio: 'ignore' }
  )
  let target = null
  for (let i = 0; i < 300 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      target = list.find((entry) => entry.type === 'page')
    } catch {
      // Chrome todavia arrancando.
    }
    if (!target) await sleep(100)
  }
  if (!target) throw new Error('Chrome no abrio el puerto de depuracion para ' + tag)
  const page = new Page(tag, target.webSocketDebuggerUrl)
  await page.ready
  await page.send('Runtime.enable')
  await page.send('Page.enable')
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `try { if (!localStorage.getItem('runa:web:settings')) localStorage.setItem('runa:web:settings', ${JSON.stringify(SETTINGS)}) } catch {}`
  })
  if (opts.account) await installWallet(page, opts.account)
  if (opts.phone) {
    const [width, height] = opts.phone
    await page.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 2,
      mobile: true
    })
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  }
  const query = '?' + (opts.query || 'mundo=' + TEST_WORLD)
  await page.send('Page.navigate', { url: origin + (URL_BASE ? '/' : '/heroe') + query })
  return { tag, child, port, page, origin }
}

// --- La wallet y la cadena (corrida 9) --------------------------------------------

const TESTNET = {
  rpc: 'https://soroban-testnet.stellar.org',
  horizon: 'https://horizon-testnet.stellar.org',
  friendbot: 'https://friendbot.stellar.org',
  passphrase: 'Test SDF Network ; September 2015'
}

let stellar = null
function stellarBase() {
  // El bundle es el de navegador (vendor/README.md): pide `self` al evaluarse.
  globalThis.self = globalThis
  if (!stellar) stellar = createRequire(import.meta.url)('../vendor/stellar-base.bundle.js')
  return stellar
}

/** Una cuenta nueva de testnet con saldo de Friendbot. La clave no sale de aca. */
async function testAccount(name) {
  const keypair = stellarBase().Keypair.random()
  const address = keypair.publicKey()
  let funded = false
  for (let i = 0; i < 4 && !funded; i++) {
    if (i) await sleep(2000)
    funded = await fetch(TESTNET.friendbot + '/?addr=' + address).then(
      (response) => response.ok,
      () => false
    )
  }
  if (!funded) throw new Error(`Friendbot no fondeo la cuenta de ${name}`)
  return { name, address, keypair, signed: [] }
}

/**
 * La extension de Freighter, de mentira: contesta los mismos mensajes que manda
 * su API (vendor/freighter) y firma con la cuenta de prueba, sin preguntar.
 */
async function installWallet(page, account) {
  const base = stellarBase()
  await page.send('Runtime.addBinding', { name: 'runaFirma' })
  page.onBinding = (payload) => {
    const { id, xdr } = JSON.parse(payload)
    const tx = base.TransactionBuilder.fromXDR(xdr, TESTNET.passphrase)
    const call = tx.operations[0].func.invokeContract()
    tx.sign(account.keypair)
    const method = call.functionName().toString()
    account.signed.push({
      method,
      contract: base.Address.fromScAddress(call.contractAddress()).toString(),
      hash: tx.hash().toString('hex')
    })
    log(`  ${account.name} firma ${method}`)
    page.eval(`window.runaFirmado(${JSON.stringify(id)}, ${JSON.stringify(tx.toXDR())})`)
  }
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const address = ${JSON.stringify(account.address)}
      const answer = (id, data) => window.postMessage(
        { source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE', messagedId: id, ...data }, location.origin)
      window.freighter = true
      window.runaFirmado = (id, xdr) => answer(id, { signedTransaction: xdr, signerAddress: address })
      window.addEventListener('message', ({ source, data }) => {
        if (source !== window || !data || data.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST') return
        const id = data.messageId
        if (data.type === 'REQUEST_ACCESS' || data.type === 'REQUEST_PUBLIC_KEY') answer(id, { publicKey: address })
        if (data.type === 'REQUEST_CONNECTION_STATUS') answer(id, { isConnected: true })
        if (data.type === 'REQUEST_NETWORK_DETAILS') answer(id, { networkDetails: {
          network: 'TESTNET', networkUrl: '${TESTNET.horizon}', networkPassphrase: '${TESTNET.passphrase}' } })
        if (data.type === 'SUBMIT_TRANSACTION') window.runaFirma(JSON.stringify({ id, xdr: data.transactionXdr }))
      })
    })()`
  })
}

async function balanceOf(address) {
  const body = await (await fetch(TESTNET.horizon + '/accounts/' + address)).json()
  return Number(body.balances.find((one) => one.asset_type === 'native').balance)
}

/** El duelo como quedo en el contrato, leido desde afuera del juego. */
async function duelOnChain(contract, source, nonce) {
  const base = stellarBase()
  const tx = new base.TransactionBuilder(new base.Account(source, '0'), {
    fee: '100',
    networkPassphrase: TESTNET.passphrase
  })
    .addOperation(
      new base.Contract(contract).call('duel', base.nativeToScVal(BigInt(nonce), { type: 'u64' }))
    )
    .setTimeout(60)
    .build()
  const response = await fetch(TESTNET.rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'simulateTransaction',
      params: { transaction: tx.toXDR() }
    })
  })
  const { result } = await response.json()
  if (!result || !result.results) throw new Error('el duelo no esta en el contrato')
  return base.scValToNative(base.xdr.ScVal.fromXDR(result.results[0].xdr, 'base64'))
}

// --- Lo que hace una persona -----------------------------------------------------

async function newGame(player, name) {
  const { page } = player
  await page.waitFor(
    `window.runaJuego && window.runaPage().screen === 'menu' && [...document.querySelectorAll('#menu-main button')].some((b) => !b.disabled && b.textContent.startsWith('New game'))`,
    90000,
    'el menu de titulo'
  )
  await page.eval(
    `[...document.querySelectorAll('#menu-main button')].find((b) => b.textContent.startsWith('New game')).click()`
  )
  await page.waitFor(`document.querySelector('#menu-page input[type=text]')`, 5000, 'el nombre')
  await page.eval(`(() => {
    document.querySelector('#menu-page input[type=text]').value = ${JSON.stringify(name)}
    document.querySelector('#menu-page form button[type=submit]').click()
  })()`)
  await page.waitFor(
    `window.runaGame && !window.runaGame.state().title && window.runaPage().map === 'city'`,
    90000,
    'la ciudad en 3D'
  )
  await page.eval(`document.activeElement && document.activeElement.blur()`)
}

// Del menu al juego: en una pagina del menu el primer Esc vuelve al menu.
async function backToGame(page) {
  await page.press('Escape')
  if (!(await page.eval(`document.getElementById('pause').hidden`))) await page.press('Escape')
  await page.waitFor(`document.getElementById('pause').hidden`, 5000, 'volver al juego')
}

// Esc, En linea, el codigo y Entrar: como lo hace alguien con el teclado.
async function joinRoom(player, code) {
  const { page } = player
  await page.press('Escape')
  await page.waitFor(`!document.getElementById('pause').hidden`, 5000, 'el menu de pausa')
  await page.eval(
    `[...document.querySelectorAll('#pause .sheet button')].find((b) => b.textContent.startsWith('Online')).click()`
  )
  await page.waitFor(
    `document.querySelector('#pause .sheet form input')`,
    5000,
    'la hoja de la sala'
  )
  await page.eval(`(() => {
    const input = document.querySelector('#pause .sheet form input')
    input.value = ${JSON.stringify(code)}
    input.form.querySelector('button[type=submit]').click()
  })()`)
  await page.waitFor(
    `(() => { const r = window.runaGame.room(); return !!(r && r.id && r.code === ${JSON.stringify(code)}) })()`,
    30000,
    'la sala ' + code
  )
  await backToGame(page)
  await page.eval(`document.activeElement && document.activeElement.blur()`)
}

async function pair(code, names, accounts = []) {
  const at = Date.now()
  const players = []
  for (const [i, name] of names.entries()) {
    players.push(await launch(name, viewer.origin, { account: accounts[i] }))
  }
  await Promise.all(players.map((player, i) => newGame(player, names[i])))
  log(`  ${names.join(' y ')} en la ciudad (${seconds(at)})`)
  await Promise.all(players.map((player) => joinRoom(player, code)))
  const met = Date.now()
  await Promise.all(
    players.map((player) =>
      player.page.waitFor(
        `window.runaGame.room().players.length === 1 && window.runaPage().live.players.length === 1`,
        90000,
        'ver al otro jugador en la sala'
      )
    )
  )
  log(`  sala ${code}: se ven en ${seconds(met)}`)
  return players
}

// A desafia a B con E y B acepta con Enter; los dos terminan en el Coliseo con
// el rival dibujado.
async function enterDuel(a, b, wounded = 0) {
  await a.page.waitFor(
    `(() => { const n = window.runaPage().live.near; return n && n.kind === 'player' })()`,
    20000,
    'el otro jugador al lado (E desafia)'
  )
  if (wounded) await b.page.eval(`window.runaGame.runa.player.hp = ${wounded}`)
  const homes = await Promise.all([a, b].map((player) => player.page.state()))
  await a.page.press('e')
  await b.page.waitFor(
    `(() => { const i = window.runaPage().live.invite; return i && i.direction === 'in' })()`,
    20000,
    'el desafio'
  )
  await b.page.press('Enter')
  await Promise.all(
    [a, b].map((player) =>
      player.page.waitFor(
        `(() => { const p = window.runaPage(); return !!(p.live.arena && p.map === 'coliseum' && p.figures.some((f) => f.duel)) })()`,
        30000,
        'el Coliseo con el rival'
      )
    )
  )
  return homes.map((state) => state.live.location)
}

function check(ok, what, failures) {
  if (ok) return true
  failures.push(what)
  log(`  FALLA: ${what}`)
  return false
}

const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
const home = (location) => location && { mapId: location.mapId, x: location.x, y: location.y }

// --- Las tres corridas ------------------------------------------------------------

async function runFight() {
  const failures = []
  const code = roomCode()
  const [a, b] = await pair(code, ['Ana', 'Beto'])
  try {
    // Beto llega herido (3 de vida): tres golpes de Ana deciden el duelo.
    // Ana pelea a mano limpia (1 de dano): asi la vida de Beto baja de a uno y se
    // ve cada paso ordenado. Con la daga de inicio un golpe solo lo terminaria.
    await a.page.eval(`window.runaGame.runa.player.equipped.left_hand = null`)
    const homes = await enterDuel(a, b, 3)
    const ids = await Promise.all([a, b].map((p) => p.page.eval(`window.runaGame.room().id`)))
    const first = await a.page.state()
    const rivalFigure = first.figures.find((figure) => figure.duel)
    log(
      `  en el Coliseo; rival dibujado como ${rivalFigure && rivalFigure.rig ? 'el heroe de Tripo' : 'la figura simple'}; host ${ids[0] < ids[1] ? 'Ana' : 'Beto'}`
    )
    check(rivalFigure && rivalFigure.name === 'Beto', 'Ana ve a Beto en el Coliseo', failures)

    const arena = first.live.arena
    // El invitado ve su tajo al apretar, sin esperar al host (solo se ve: el
    // host ordena y decide el dano). Lejos todavia: el tajo no llega a nadie.
    const guest = ids[0] < ids[1] ? b : a
    const host = guest === a ? b : a
    const ahead = (await guest.page.state()).live.arena
    await guest.page.press('f')
    await sleep(120)
    const [gs, hs] = await Promise.all([guest.page.state(), host.page.state()])
    check(gs.duelFeel.predicted > 0, 'el invitado ve su tajo al apretar', failures)
    check(!(hs.duelFeel.predicted > 0), 'el host no predice: ordena', failures)
    check(
      gs.live.arena.rival.hp === ahead.rival.hp && gs.live.arena.self.hp === ahead.self.hp,
      'el tajo predicho no hace dano',
      failures
    )
    await sleep(500)

    // En tercera persona la camara va detras del heroe mirando al rival: arriba
    // camina hacia el y los costados lo rodean. En 2.5D la pantalla no gira.
    const third = await a.page.eval(
      `(() => { try { return (JSON.parse(localStorage.getItem('runa:web:settings')) || {}).camera || 'third' } catch { return 'third' } })() === 'third'`
    )
    const toward = third ? 'ArrowUp' : arena.rival.x > arena.self.x ? 'ArrowRight' : 'ArrowLeft'
    const walk = Date.now()
    await a.page.key(toward, 'keyDown')
    await a.page.waitFor(
      `(() => { const r = window.runaPage().live.arena; return r && r.distance <= r.self.reach })()`,
      30000,
      'Ana llega al alcance de Beto'
    )
    await a.page.key(toward, 'keyUp')
    log(`  Ana camina hasta Beto en ${seconds(walk)}`)

    // El alcance en el piso, en las dos paginas; Ana ya llega a Beto.
    const feel = await Promise.all([a, b].map((player) => player.page.state()))
    check(
      feel.every((state) => state.duelFeel && state.duelFeel.reach),
      'el alcance se dibuja en las dos paginas',
      failures
    )
    check(
      feel[0].duelFeel && feel[0].duelFeel.inside,
      'Ana ve a Beto dentro de su alcance',
      failures
    )

    // La vida de Beto como la ve cada pagina, sin repetidos: tienen que contar lo
    // mismo, porque las dos aplican los mismos pasos ordenados por el host.
    const byAna = []
    const byBeto = []
    const note = (list, value) => {
      if (list[list.length - 1] !== value) list.push(value)
    }
    const fight = Date.now()
    while (Date.now() - fight < 30000) {
      const [sa, sb] = await Promise.all([a.page.state(), b.page.state()])
      if (sa.live.arena) note(byAna, sa.live.arena.rival.hp)
      if (sb.live.arena) note(byBeto, sb.live.arena.self.hp)
      if (!sa.live.arena || !sb.live.arena) break
      await a.page.press('f')
      await sleep(350)
    }
    log(`  F de Ana: vida de Beto en la pagina de Ana ${byAna}, en la de Beto ${byBeto}`)
    const heard = await Promise.all([a, b].map((player) => player.page.state()))
    log(`  sonido: Ana ${JSON.stringify(heard[0].sound)}, Beto ${JSON.stringify(heard[1].sound)}`)

    await Promise.all(
      [a, b].map((player) =>
        player.page.waitFor(
          `!window.runaPage().live.arena && window.runaPage().map === 'city'`,
          20000,
          'volver a la ciudad'
        )
      )
    )
    const [sa, sb] = await Promise.all([a.page.state(), b.page.state()])
    check(
      sa.live.lastDuel && sb.live.lastDuel && sa.live.lastDuel.winner === sb.live.lastDuel.winner,
      'las dos paginas coinciden en el ganador',
      failures
    )
    check(sa.live.lastDuel && sa.live.lastDuel.winner === ids[0], 'gana Ana', failures)
    check(
      sa.live.lastDuel && sa.live.lastDuel.reason === 'vida',
      'por vida, no por rendicion',
      failures
    )
    check(same(sa.live.pvp, { wins: 1, losses: 0 }), 'Ana suma una victoria', failures)
    // El remate suena solo en la pagina del que gano; el que perdio oye el golpe.
    const kills = (state) => (state.sound && state.sound.counts && state.sound.counts.kill) || 0
    if (SOUND) {
      check(kills(sa) === 1, 'Ana oye el remate una vez', failures)
      check(kills(sb) === 0, 'Beto no oye el remate', failures)
    }
    check(same(sb.live.pvp, { wins: 0, losses: 1 }), 'Beto suma una derrota', failures)
    check(same(home(sa.live.location), home(homes[0])), 'Ana vuelve a donde estaba', failures)
    check(same(home(sb.live.location), home(homes[1])), 'Beto vuelve a donde estaba', failures)
    check(
      !sa.figures.some((f) => f.duel) && !sb.figures.some((f) => f.duel),
      'el rival desaparece al terminar',
      failures
    )
    check(
      byAna.length >= 3 && same(byAna, byBeto),
      'la vida de Beto baja igual en las dos paginas',
      failures
    )
    return {
      name: 'duelo hasta un resultado',
      failures,
      detail: `gana Ana; vida de Beto ${byAna.join(' > ')} > 0 en las dos paginas`
    }
  } finally {
    for (const player of [a, b]) {
      player.page.close()
      kill(player.child)
    }
  }
}

// Un duelo por plata de prueba, de punta a punta en testnet.
async function runStake() {
  const failures = []
  const STAKE = 5
  const accounts = await Promise.all(['Ana', 'Beto'].map(testAccount))
  log('  dos cuentas nuevas de testnet, fondeadas con Friendbot')
  const [a, b] = await pair(roomCode(), ['Ana', 'Beto'], accounts)
  const shot = async (player, name) => {
    if (!SHOTS) return
    fs.mkdirSync(SHOTS, { recursive: true })
    try {
      const { data } = await player.page.send('Page.captureScreenshot', { format: 'png' }, 60000)
      fs.writeFileSync(path.join(SHOTS, `apuesta-${name}.png`), Buffer.from(data, 'base64'))
    } catch (error) {
      // Sin placa de video una foto puede no salir: la prueba sigue.
      log(`  sin foto ${name}: ${error.message}`)
    }
  }
  // Todo en chico: sin placa de video el mundo entero va a un cuadro por segundo
  // y cruzar el Coliseo tarda minutos. Con fotos, solo la pelea.
  const small = { width: 360, height: 220, deviceScaleFactor: 1, mobile: false }
  const shrink = () =>
    Promise.all([a, b].map(({ page }) => page.send('Emulation.setDeviceMetricsOverride', small)))
  try {
    if (!SHOTS) await shrink()
    // V abre la wallet y C la conecta, como lo hace una persona con Freighter.
    for (const player of [a, b]) {
      await player.page.press('v')
      await player.page.waitFor(`window.runaGame.runa.walletOpen`, 5000, 'la pantalla de la wallet')
      await player.page.press('c')
      await player.page.waitFor(`window.runaGame.runa.wallet.canSign`, 15000, 'conectar Freighter')
    }
    for (let i = 0; i < 4; i++) {
      if ((await a.page.eval(`window.runaGame.runa.bets.amount`)) === STAKE) break
      await a.page.press('b')
      await sleep(200)
    }
    await shot(a, '1-wallet')
    for (const player of [a, b]) {
      await player.page.press('v')
      await player.page.waitFor(`!window.runaGame.runa.walletOpen`, 5000, 'cerrar la wallet')
    }
    await a.page.waitFor(
      `(() => { const n = window.runaPage().live.near; return n && n.kind === 'player' })()`,
      20000,
      'el otro jugador al lado'
    )
    // Beto llega herido, para que un golpe decida el duelo.
    await b.page.eval(`window.runaGame.runa.player.hp = 1`)
    await a.page.press('e')
    const invite = await b.page.waitFor(
      `(() => { const i = window.runaPage().live.invite; return i && i.direction === 'in' && i.bet })()`,
      20000,
      'el desafio con apuesta'
    )
    check(invite.stake === STAKE && invite.ready, 'el cartel dice el monto', failures)
    await sleep(600)
    await shot(b, '2-desafio')
    const deposits = Date.now()
    await b.page.press('Enter')
    await sleep(2500)
    await shot(b, '3-depositos')
    await Promise.all(
      [a, b].map((player) =>
        player.page.waitFor(
          `(() => { const p = window.runaPage(); return !!(p.live.arena && p.map === 'coliseum') })()`,
          120000,
          'el Coliseo con los dos depositos hechos'
        )
      )
    )
    log(`  los dos depositaron y entraron en ${seconds(deposits)}`)
    const nonce = await a.page.eval(`window.runaGame.runa.duelNetwork.bet.nonce`)
    await sleep(800)
    await shot(a, '4-coliseo')

    if (SHOTS) await shrink()
    const walk = Date.now()
    await a.page.key('ArrowUp', 'keyDown')
    // Cuanto tarda depende de la maquina: solo falla si deja de acercarse.
    let left = Infinity
    while (left > 0) {
      const step = await a.page.waitFor(
        `(() => {
          const r = window.runaPage().live.arena
          const left = r ? Math.max(0, r.distance - r.self.reach) : Infinity
          return left < ${left} && { left }
        })()`,
        60000,
        'Ana se sigue acercando a Beto'
      )
      left = step.left
    }
    await a.page.key('ArrowUp', 'keyUp')
    log(`  Ana camina hasta Beto en ${seconds(walk)}`)
    const fight = Date.now()
    while (Date.now() - fight < 120000 && (await a.page.state()).live.arena) {
      await a.page.press('f')
      await sleep(350)
    }
    const over = Date.now()
    await Promise.all(
      [a, b].map((player) =>
        player.page.waitFor(
          `window.runaGame.runa.bets.receipt && !window.runaGame.runa.bets.open.length`,
          120000,
          'el pago'
        )
      )
    )
    log(`  pagado ${seconds(over)} despues del ultimo golpe`)
    // Quien gana puede ver el pago en la cadena antes que el aviso con el enlace.
    await a.page.waitFor(`window.runaGame.runa.bets.receipt.hash`, 30000, 'el enlace del pago')
    await a.page.send('Emulation.clearDeviceMetricsOverride')
    await a.page.press('v')
    await sleep(800)
    await shot(a, '5-cobro')

    const receipt = await a.page.eval(`window.runaGame.runa.bets.receipt`)
    const methods = accounts.map((account) => account.signed.map((one) => one.method))
    check(same(methods[0], ['create_duel']), 'Ana firma una sola vez: su deposito', failures)
    check(
      same(methods[1], ['accept_duel', 'concede']),
      'Beto firma su deposito y el pago',
      failures
    )
    const paid = accounts[1].signed[1]
    check(receipt.hash === paid.hash, 'las dos paginas muestran el mismo comprobante', failures)
    const duel = await duelOnChain(paid.contract, accounts[0].address, nonce)
    check(duel.settled && duel.winner === accounts[0].address, 'en la cadena gano Ana', failures)
    check(duel.stake === BigInt(STAKE * 1e7), 'en la cadena esta el monto', failures)
    const [won, lost] = await Promise.all(accounts.map((one) => balanceOf(one.address)))
    check(won > 10004 && won < 10005, `Ana tiene ${won}`, failures)
    check(lost > 9994 && lost < 9995, `Beto tiene ${lost}`, failures)
    log(`  contrato ${paid.contract}, duelo ${nonce}`)
    for (const account of accounts) {
      for (const one of account.signed) log(`  ${account.name} ${one.method}: ${one.hash}`)
    }
    return {
      name: 'un duelo con apuesta en testnet',
      failures,
      detail: `Ana ${won} XLM, Beto ${lost} XLM; pago ${paid.hash}`
    }
  } catch (error) {
    // Lo que el juego le dijo a cada uno explica casi cualquier corte.
    for (const { tag, page } of [a, b]) {
      const said = await page
        .eval(
          `(() => { const g = window.runaGame.runa; return JSON.stringify({
            log: g.log.slice(-6), error: g.bets.error, busy: g.bets.busy,
            open: g.bets.open.map((bet) => bet.result || 'en juego') }) })()`
        )
        .catch((lost) => lost.message)
      log(`  ${tag}: ${said}`)
    }
    throw error
  } finally {
    for (const player of [a, b]) {
      player.page.close()
      kill(player.child)
    }
  }
}

// El host se va en pleno duelo: cierra la pagina (corre beforeunload) o se le
// mata el navegador (sin despedida).
async function runDeparture(how) {
  const failures = []
  const code = roomCode()
  const names = how === 'close' ? ['Cora', 'Dax'] : ['Eva', 'Fito']
  const players = await pair(code, names)
  try {
    const homes = await enterDuel(players[0], players[1])
    const ids = await Promise.all(players.map((p) => p.page.eval(`window.runaGame.room().id`)))
    const hostAt = ids[0] < ids[1] ? 0 : 1
    const host = players[hostAt]
    const guest = players[1 - hostAt]
    const guestHome = homes[1 - hostAt]
    await sleep(1500)
    const gone = Date.now()
    if (how === 'close') {
      log(`  ${host.tag} (host) cierra su pagina en pleno duelo`)
      await host.page.send('Page.close').catch(() => {})
    } else {
      log(`  se mata el navegador de ${host.tag} (host) en pleno duelo`)
      kill(host.child)
    }
    await guest.page.waitFor(
      `!window.runaPage().live.arena && window.runaPage().map === 'city'`,
      20000,
      'salir del Coliseo'
    )
    log(`  ${guest.tag} sale del Coliseo en ${seconds(gone)}`)
    const state = await guest.page.state()
    check(
      same(home(state.live.location), home(guestHome)),
      `${guest.tag} vuelve a donde estaba`,
      failures
    )
    check(!state.figures.some((f) => f.duel), 'el rival desaparece', failures)
    let detail = ''
    if (how === 'close') {
      // Cerrar la pestana no espera a WebRTC: si la rendicion llega, el que se
      // queda gana; si no llega, es un corte y nadie gana. Nunca dos victorias
      // ni una derrota para el que se quedo.
      const won = !!(state.live.lastDuel && state.live.lastDuel.winner === ids[1 - hostAt])
      const delivered = won && same(state.live.pvp, { wins: 1, losses: 0 })
      const dropped = !state.live.lastDuel && same(state.live.pvp, { wins: 0, losses: 0 })
      check(delivered || dropped, `${guest.tag} gana o queda sin resultado, nunca pierde`, failures)
      // La partida del que se fue, en su navegador: la derrota quedo guardada.
      const saved = await savedGame(host)
      check(
        saved && same(saved.summary.pvp, { wins: 0, losses: 1 }),
        `${host.tag} guardo la derrota`,
        failures
      )
      check(
        saved && saved.location && saved.location.mapId === 'city',
        `${host.tag} guardo la ciudad`,
        failures
      )
      detail = `${guest.tag} ${delivered ? 'gana (llego la rendicion)' : 'sin resultado (la rendicion no llego)'}, ${host.tag} guarda ${saved ? JSON.stringify(saved.summary.pvp) : 'nada'}`
    } else {
      check(!state.live.lastDuel, 'sin ganador', failures)
      check(same(state.live.pvp, { wins: 0, losses: 0 }), 'nadie suma por el silencio', failures)
      detail = `${guest.tag} libre, sin ganador`
    }
    return {
      name: how === 'close' ? 'el host cierra la pagina' : 'el navegador del host muere',
      failures,
      detail: `${detail}, en ${seconds(gone)}`
    }
  } finally {
    for (const player of players) {
      player.page.close()
      kill(player.child)
    }
  }
}

// Cada pagina se congela 5 s en pleno duelo (el hilo principal ocupado, sin
// latidos ni pasos): primero el invitado, despues el host. Con la ventana de
// silencio de la terminal (3 s) cualquiera de las dos cortaba el duelo.
async function runFreeze() {
  const failures = []
  const code = roomCode()
  const [a, b] = await pair(code, ['Gala', 'Hugo'])
  try {
    await enterDuel(a, b)
    const ids = await Promise.all([a, b].map((p) => p.page.eval(`window.runaGame.room().id`)))
    const [host, guest] = ids[0] < ids[1] ? [a, b] : [b, a]
    const names = new Map([
      [a, 'Gala'],
      [b, 'Hugo']
    ])
    const freeze = (player) =>
      player.page.eval(
        `(() => { const end = performance.now() + 5000; while (performance.now() < end) {} return true })()`
      )
    const both = async () => {
      await sleep(2000)
      const [sa, sb] = await Promise.all([a.page.state(), b.page.state()])
      return !!(sa.live.arena && sb.live.arena)
    }
    await freeze(guest)
    log(`  ${names.get(guest)} (invitado) se congela 5 s`)
    check(await both(), 'el duelo sigue despues de congelarse el invitado', failures)
    await freeze(host)
    log(`  ${names.get(host)} (host) se congela 5 s`)
    check(await both(), 'el duelo sigue despues de congelarse el host', failures)

    // Y sigue andando: el invitado se rinde con R y los dos coinciden.
    await guest.page.press('r')
    await Promise.all(
      [a, b].map((player) =>
        player.page.waitFor(
          `!window.runaPage().live.arena && window.runaPage().map === 'city'`,
          20000,
          'volver a la ciudad'
        )
      )
    )
    const [sa, sb] = await Promise.all([a.page.state(), b.page.state()])
    const hostId = ids[0] < ids[1] ? ids[0] : ids[1]
    check(
      sa.live.lastDuel && sb.live.lastDuel && sa.live.lastDuel.winner === sb.live.lastDuel.winner,
      'las dos paginas coinciden en el ganador',
      failures
    )
    check(
      sa.live.lastDuel && sa.live.lastDuel.winner === hostId,
      'gana el host por la rendicion',
      failures
    )
    return {
      name: 'cada pagina se congela 5 s',
      failures,
      detail: `el duelo sigue y ${names.get(host)} gana cuando ${names.get(guest)} se rinde`
    }
  } finally {
    for (const player of [a, b]) {
      player.page.close()
      kill(player.child)
    }
  }
}

// Una foto de la pagina, solo con --shots carpeta.
async function shot(player, name) {
  if (!SHOTS) return
  const { data } = await player.page.send('Page.captureScreenshot', { format: 'jpeg', quality: 78 })
  fs.mkdirSync(SHOTS, { recursive: true })
  fs.writeFileSync(path.join(SHOTS, name + '.jpg'), Buffer.from(data, 'base64'))
}

// L8 en el duelo (fase 2). Los dos llegan al nivel 5 con la tecnica aprendida;
// con `old`, la pagina del segundo no anuncia habilidades, como una de antes.
async function runSkills(old) {
  const failures = []
  const code = roomCode()
  const names = old ? ['Kai', 'Lua'] : ['Ivo', 'Juli']
  const [a, b] = await pair(code, names)
  try {
    for (const player of [a, b]) {
      await player.page.eval(`(() => {
        const p = window.runaGame.runa.player
        while (p.level < 5) p.xp += 10
        p.hp = p.maxHp
        return p.learnSkill('tech').ok
      })()`)
    }
    if (old) {
      await b.page.eval(`(() => {
        const r = window.runaGame.runa
        const plain = r.duelStats.bind(r)
        r.duelStats = (...args) => { const out = plain(...args); delete out.skills; return out }
      })()`)
    }
    await enterDuel(a, b)
    const agreed = await Promise.all(
      [a, b].map((p) => p.page.eval(`window.runaPage().live.skills.duel`))
    )
    log(`  habilidades acordadas: ${names[0]} ${agreed[0]}, ${names[1]} ${agreed[1]}`)
    check(
      agreed.every((value) => value === !old),
      old ? 'apagadas en las dos paginas' : 'acordadas en las dos paginas',
      failures
    )
    const notes = await Promise.all(
      [a, b].map((p) => p.page.eval(`window.runaSkills && window.runaSkills().note`))
    )
    check(
      notes.every((text) => text && text.includes(old ? 'off' : 'agreed')),
      'el cartel del duelo lo dice',
      failures
    )

    // A camina hasta B (como en la corrida 1) y le pega una vez.
    const third = await a.page.eval(
      `(() => { try { return (JSON.parse(localStorage.getItem('runa:web:settings')) || {}).camera || 'third' } catch { return 'third' } })() === 'third'`
    )
    const arena = (await a.page.state()).live.arena
    const toward = third ? 'ArrowUp' : arena.rival.x > arena.self.x ? 'ArrowRight' : 'ArrowLeft'
    await a.page.key(toward, 'keyDown')
    await a.page.waitFor(
      `(() => { const r = window.runaPage().live.arena; return r && r.distance <= r.self.reach })()`,
      30000,
      `${names[0]} llega al alcance`
    )
    await a.page.key(toward, 'keyUp')
    const rivalHp = `(() => { const r = window.runaPage().live.arena; return r && r.rival.hp })()`
    const full = await a.page.eval(rivalHp)
    for (let i = 0; i < 20 && (await a.page.eval(rivalHp)) >= full; i++) {
      await a.page.press('f')
      await sleep(400)
    }
    check((await a.page.eval(rivalHp)) < full, `${names[0]} hiere a ${names[1]}`, failures)
    await sleep(1500)

    // La tecla 1: con acuerdo arma la tecnica en las dos paginas; sin acuerdo, nada.
    await a.page.press('1')
    const armedIn = (player, who) =>
      player.page.eval(`(() => {
        const r = window.runaGame.runa
        const c = r.duelCombat
        return !!(c && c.fighter(${JSON.stringify(who)}).armed)
      })()`)
    const selfId = await a.page.eval(`window.runaGame.runa.duel.self`)
    await sleep(800)
    const armed = [await armedIn(a, selfId), await armedIn(b, selfId)]
    await shot(a, old ? '31-duelo-habilidades-apagadas' : '30-duelo-tecnica-armada')
    if (old) {
      check(!armed[0] && !armed[1], 'la tecla 1 no arma nada', failures)
    } else {
      check(armed[0] && armed[1], 'la tecnica queda armada en las dos paginas', failures)
      const skilled = `(() => { const c = window.runaGame.runa.duelCombat; return c ? c.log.filter((e) => e.type === 'duel-hit' && e.skill === 'tech').map((e) => [e.tick, e.damage, e.hp]) : null })()`
      let seen = []
      for (let i = 0; i < 20 && !seen.length; i++) {
        await a.page.press('f')
        await sleep(500)
        seen = (await a.page.eval(skilled)) || []
      }
      await sleep(800)
      const other = (await b.page.eval(skilled)) || []
      log(`  golpe con tecnica: ${JSON.stringify(seen)} / ${JSON.stringify(other)}`)
      check(seen.length === 1, 'el golpe siguiente sale con la tecnica', failures)
      check(same(seen, other), 'el mismo golpe en las dos paginas', failures)
    }

    // Termina con una rendicion y los dos vuelven.
    await b.page.press('r')
    await Promise.all(
      [a, b].map((player) =>
        player.page.waitFor(
          `!window.runaPage().live.arena && window.runaPage().map === 'city'`,
          20000,
          'volver a la ciudad'
        )
      )
    )
    const [sa, sb] = await Promise.all([a.page.state(), b.page.state()])
    check(
      sa.live.lastDuel && sb.live.lastDuel && sa.live.lastDuel.winner === sb.live.lastDuel.winner,
      'las dos paginas coinciden en el ganador',
      failures
    )
    return {
      name: old ? 'una pagina sin habilidades las apaga' : 'activas acordadas en el duelo',
      failures,
      detail: old ? 'apagadas en los dos, la tecla 1 no arma' : 'la tecnica sale igual en los dos'
    }
  } finally {
    for (const player of [a, b]) {
      player.page.close()
      kill(player.child)
    }
  }
}

// El chat escrito de la sala (lib/chat.js por la accion 'chat' de Trystero).
async function runChat() {
  const failures = []
  const code = roomCode()
  const [a, b] = await pair(code, ['Nico', 'Olga'])
  const lines = `[...document.querySelectorAll('#chat .chat-lines li')].map((li) => li.textContent)`
  const shows = (player, text) =>
    player.page.waitFor(`${lines}.includes(${JSON.stringify(text)})`, 20000, 'la linea ' + text)
  const say = (player, text) =>
    player.page.eval(`window.runaGame.chat.say(${JSON.stringify(text)})`)
  try {
    await Promise.all(
      [a, b].map((player) =>
        player.page.waitFor(`!document.getElementById('chat').hidden`, 10000, 'el chat de la sala')
      )
    )
    // Esta corrida es de la Sala: se elige su pestana (Mundo es el de entrada).
    await Promise.all(
      [a, b].map((player) =>
        player.page.eval(
          `document.querySelector('#chat .chat-tabs button[data-channel="room"]').click()`
        )
      )
    )
    // Enter abre el campo; lo que se escribe ahi no camina ni desafia.
    const before = (await a.page.state()).live.location
    await a.page.press('Enter')
    await a.page.waitFor(
      `document.activeElement === document.querySelector('#chat input')`,
      5000,
      'el campo del chat con Enter'
    )
    for (const key of ['ArrowUp', 'ArrowUp', 'w', 'w', 'e']) await a.page.press(key)
    await a.page.send('Input.insertText', { text: ' hola, sos un pelotudo' })
    await sleep(800)
    const [typed, sa, sb] = await Promise.all([
      a.page.eval(`document.querySelector('#chat input').value`),
      a.page.state(),
      b.page.state()
    ])
    check(
      typed === 'wwe hola, sos un pelotudo',
      `las teclas van al campo (quedo ${JSON.stringify(typed)})`,
      failures
    )
    check(same(home(sa.live.location), home(before)), 'escribir no mueve al heroe', failures)
    check(!sb.live.invite, 'la E escrita no desafia', failures)
    await a.page.press('Enter')
    await a.page.waitFor(
      `document.activeElement !== document.querySelector('#chat input') && document.querySelector('#chat input').value === ''`,
      5000,
      'Enter manda y vuelve al juego'
    )
    await shows(b, 'Nico: wwe hola, sos un ********')
    await shows(a, 'Nico: wwe hola, sos un ********')
    log('  Olga lee a Nico, con la palabra tapada')

    // Lo de un peer es texto: un HTML llega escrito, no como elemento.
    const html = '<img src=x onerror="window.pwned=1">'
    check((await say(a, html)).ok, 'el HTML sale como texto', failures)
    await shows(b, 'Nico: ' + html)
    check(
      await b.page.eval(`!document.querySelector('#chat img') && !window.pwned`),
      'el HTML ajeno no se interpreta',
      failures
    )

    // Al mandar, el limite propio: la rafaga y despues espera.
    await sleep(6500)
    const burst = []
    for (let i = 0; i < 6; i++) burst.push((await say(a, 'rapido ' + i)).reason)
    log(`  seis seguidos de Nico: ${burst.map((reason) => reason || 'ok').join(', ')}`)
    check(
      burst.filter((reason) => reason === 'rate').length >= 3,
      'mandar muy seguido se frena',
      failures
    )

    // Una pagina tocada que se salta su limite: Olga corta la inundacion.
    await sleep(6000)
    await a.page.eval(`(() => {
      const p = window.runaGame.runa.presence
      for (const id of p.links.keys()) {
        for (let i = 0; i < 40; i++) p.talk.send({ text: 'flood ' + i }, { target: id })
      }
      return true
    })()`)
    await sleep(2000)
    const flood = await b.page.eval(`(() => ({
      shown: window.runaGame.chat.log().filter((e) => e.text.startsWith('flood')).length,
      dropped: window.runaGame.runa.presence.chat.dropped
    }))()`)
    log(`  inundacion de 40: Olga muestra ${flood.shown}, tira ${flood.dropped}`)
    check(flood.shown >= 1 && flood.shown <= 7, 'la inundacion llega cortada', failures)
    check(flood.dropped >= 30, 'el resto se tira', failures)

    // Cerrar el chat se recuerda y cuenta lo que llega sin leer.
    await b.page.eval(`document.querySelector('#chat .chat-toggle').click()`)
    const stored = await b.page.eval(
      `JSON.parse(localStorage.getItem('runa:web:settings')).chatHidden === true && document.getElementById('chat').classList.contains('closed')`
    )
    check(stored, 'cerrado y guardado en este navegador', failures)
    await sleep(6000)
    check((await say(a, 'estas?')).ok, 'Nico sigue escribiendo', failures)
    await b.page.waitFor(
      `document.querySelector('#chat .chat-toggle').textContent.includes('(1)')`,
      20000,
      'el boton cuenta uno sin leer'
    )
    await b.page.eval(`document.querySelector('#chat .chat-toggle').click()`)
    await shows(b, 'Nico: estas?')

    // Olga silencia a Nico desde la hoja En linea: lo de antes y lo nuevo no se ven.
    await b.page.press('Escape')
    await b.page.waitFor(`!document.getElementById('pause').hidden`, 5000, 'el menu de pausa')
    await b.page.eval(
      `[...document.querySelectorAll('#pause .sheet button')].find((b) => b.textContent.startsWith('Online')).click()`
    )
    await b.page.waitFor(`document.querySelector('#pause .sheet button.mute')`, 10000, 'silenciar')
    await b.page.eval(`document.querySelector('#pause .sheet button.mute').click()`)
    await b.page.waitFor(
      `document.querySelector('#pause .sheet button.mute').textContent.startsWith('Unmute')`,
      5000,
      'Nico silenciado'
    )
    await backToGame(b.page)
    await sleep(2000)
    check((await say(a, 'secreto')).ok, 'Nico manda algo mas', failures)
    await shows(a, 'Nico: secreto')
    await sleep(3000)
    const quiet = await b.page.eval(`(() => ({
      lines: ${lines},
      log: window.runaGame.chat.log().length
    }))()`)
    check(
      !quiet.lines.some((text) => text.startsWith('Nico:')),
      'nada de Nico en pantalla',
      failures
    )
    check(quiet.log === 0, 'ni en el registro del chat', failures)
    return {
      name: 'chat escrito en la sala',
      failures,
      detail: `tapado y como texto; inundacion cortada en ${flood.shown} de 40; silenciado sin lineas`
    }
  } finally {
    for (const player of [a, b]) {
      player.page.close()
      kill(player.child)
    }
  }
}

// Lo que el chat pisa de la pantalla: el minimapa, la ficha, el registro, la
// ayuda, las barras, los controles tactiles y los botones de accion.
const COVERS = `(() => {
  const box = (el) => {
    if (!el) return null
    const s = getComputedStyle(el)
    if (el.hidden || el.closest('[hidden]') || s.display === 'none' || s.visibility === 'hidden') return null
    const b = el.getBoundingClientRect()
    return b.width && b.height ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null
  }
  const chat = box(document.getElementById('chat'))
  const others = {}
  for (const sel of ['#minimap', '#stats', '#gait', '#log', '#hint', '#pad', '#bossbar', '#rivalbar']) {
    const b = box(document.querySelector(sel))
    if (b) others[sel] = b
  }
  for (const [i, el] of [...document.querySelectorAll('#actions button')].entries()) {
    const b = box(el)
    if (b) others['#actions ' + i] = b
  }
  const hit = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5
  return {
    chat: !!chat,
    coarse: matchMedia('(pointer: coarse)').matches,
    size: innerWidth + 'x' + innerHeight,
    inside: !!chat && chat.l >= 0 && chat.r <= innerWidth && chat.t >= 0 && chat.b <= innerHeight,
    scroll: document.documentElement.scrollWidth > innerWidth,
    over: chat ? Object.keys(others).filter((key) => hit(chat, others[key])) : []
  }
})()`

// El chat de Mundo (red-webrtc.js WorldChat): de todos, en cualquier sala o en ninguna.
async function runWorld() {
  const failures = []
  const query = 'mundo=' + roomCode()
  const at = Date.now()
  const a = await launch('Rana', viewer.origin, { query })
  const b = await launch('Sapo', viewer.origin, { query, phone: [412, 915] })
  const lines = `[...document.querySelectorAll('#chat .chat-lines li')].map((li) => li.textContent)`
  const shows = (player, text) =>
    player.page.waitFor(`${lines}.includes(${JSON.stringify(text)})`, 30000, 'la linea ' + text)
  const tabs = (player) =>
    player.page.eval(
      `[...document.querySelectorAll('#chat .chat-tabs button')].filter((t) => !t.hidden).map((t) => t.dataset.channel + (t.getAttribute('aria-selected') === 'true' ? '*' : ''))`
    )
  try {
    await Promise.all([newGame(a, 'Rana'), newGame(b, 'Sapo')])
    log(`  Rana (PC) y Sapo (telefono) en la ciudad (${seconds(at)})`)
    // Salas distintas: la red del juego esta apagada en Opciones, y entrar a
    // una sala tambien abre Mundo.
    await Promise.all([joinRoom(a, roomCode()), joinRoom(b, roomCode())])
    await Promise.all(
      [a, b].map((player) =>
        player.page.waitFor(
          `window.runaGame.world.online() && window.runaGame.world.peers() >= 1`,
          90000,
          'el otro en Mundo'
        )
      )
    )
    log(`  los dos en Mundo desde salas distintas (${seconds(at)})`)
    const both = await tabs(b)
    check(same(both, ['world*', 'room']), `pestanas Mundo y Sala (${both.join(', ')})`, failures)

    // Rana escribe con el teclado: Enter abre, Enter manda. Mundo es el de entrada.
    await a.page.press('Enter')
    await a.page.waitFor(
      `document.activeElement === document.querySelector('#chat input')`,
      5000,
      'el campo del chat con Enter'
    )
    await a.page.send('Input.insertText', { text: 'hola mundo, pelotudo' })
    await a.page.press('Enter')
    await shows(b, 'Rana: hola mundo, ********')
    log('  Sapo, en otra sala, lee a Rana en Mundo (tapado)')
    check(
      (await b.page.eval(`window.runaGame.chat.log().length`)) === 0,
      'la linea de Mundo no entra a la Sala',
      failures
    )

    // Lo de la Sala no sale a Mundo.
    await a.page.eval(
      `document.querySelector('#chat .chat-tabs button[data-channel="room"]').click()`
    )
    await sleep(2500)
    check(
      (await a.page.eval(`window.runaGame.chat.say('solo mi sala')`)).ok,
      'Rana en su sala',
      failures
    )
    await sleep(2500)
    check(
      !(await b.page.eval(`window.runaGame.world.log().some((e) => e.text === 'solo mi sala')`)),
      'lo de la Sala no sale a Mundo',
      failures
    )

    // Sapo sale de su sala: sigue en Mundo y lee lo nuevo.
    await b.page.eval(`window.runaGame.offline()`)
    await b.page.waitFor(`!window.runaGame.room()`, 10000, 'Sapo sin sala')
    await sleep(2500)
    check(await b.page.eval(`window.runaGame.world.online()`), 'sin sala sigue en Mundo', failures)
    const alone = await tabs(b)
    check(same(alone, ['world*']), `sin sala solo Mundo (${alone.join(', ')})`, failures)
    check(
      (await a.page.eval(`window.runaGame.world.say('estas sin sala?')`)).ok,
      'Rana otra vez',
      failures
    )
    await shows(b, 'Rana: estas sin sala?')
    log('  Sapo sin sala sigue leyendo Mundo')

    // Sapo contesta desde el telefono, con el campo y el boton.
    await b.page.eval(`(() => {
      const input = document.querySelector('#chat input')
      input.value = 'aca estoy'
      document.querySelector('#chat .chat-form button[type=submit]').click()
    })()`)
    await a.page.eval(
      `document.querySelector('#chat .chat-tabs button[data-channel="world"]').click()`
    )
    await shows(a, 'Sapo: aca estoy')

    // Lo ajeno es texto.
    const html = '<img src=x onerror="window.pwned=1">'
    await sleep(2500)
    check(
      (await a.page.eval(`window.runaGame.world.say(${JSON.stringify(html)})`)).ok,
      'HTML como texto',
      failures
    )
    await shows(b, 'Rana: ' + html)
    check(
      await b.page.eval(`!document.querySelector('#chat img') && !window.pwned`),
      'el HTML ajeno no se interpreta',
      failures
    )

    // Silenciar en Mundo: dos toques en el nombre.
    await b.page.eval(`document.querySelector('#chat li button.who').click()`)
    await b.page.waitFor(`document.querySelector('#chat li button.who.armed')`, 3000, 'armado')
    await b.page.eval(`document.querySelector('#chat li button.who.armed').click()`)
    await b.page.waitFor(
      `!${lines}.some((t) => t.startsWith('Rana')) && !document.querySelector('#chat .chat-unmute').hidden`,
      5000,
      'Rana silenciada'
    )
    await sleep(2500)
    await a.page.eval(`window.runaGame.world.say('no me lee')`)
    await sleep(3000)
    check(
      !(await b.page.eval(`window.runaGame.world.log().some((e) => e.text === 'no me lee')`)),
      'silenciada no llega',
      failures
    )
    // Volver a leer a todos: lo de antes vuelve (lo de mientras no llego).
    await b.page.eval(`document.querySelector('#chat .chat-unmute').click()`)
    await shows(b, 'Rana: ' + html)

    // Las dos pantallas: el chat a la vista, adentro y sin pisar nada.
    for (const player of [a, b]) {
      const r = await player.page.eval(COVERS)
      log(`  ${player.tag} ${r.size}${r.coarse ? ' tactil' : ''}: pisa [${r.over.join(', ')}]`)
      check(r.chat && r.inside, `${player.tag}: el chat a la vista y adentro`, failures)
      check(!r.over.length, `${player.tag}: el chat no pisa ${r.over.join(', ')}`, failures)
      check(!r.scroll, `${player.tag}: sin scroll de costado`, failures)
      if (player === b) check(r.coarse, 'el telefono es tactil', failures)
      if (SHOTS) {
        const shot = await player.page.send('Page.captureScreenshot', {})
        fs.writeFileSync(
          path.join(SHOTS, `mundo-${player.tag}.png`),
          Buffer.from(shot.data, 'base64')
        )
      }
    }

    // Volver al titulo sale de Mundo: el otro lo ve irse.
    await b.page.eval(`window.runaGame.quit()`)
    await a.page.waitFor(`window.runaGame.world.peers() === 0`, 20000, 'Sapo se fue de Mundo')
    return {
      name: 'chat de Mundo entre salas',
      failures,
      detail: 'de una sala a otra y a ninguna; la Sala no sale a Mundo; sin pisar el HUD'
    }
  } finally {
    for (const player of [a, b]) {
      player.page.close()
      kill(player.child)
    }
  }
}

// Un archivo cualquiera del mismo origen. Publicado no sirve una ruta que no
// existe: la pagina 404 de Vercel no deja leer localStorage.
const SAME_ORIGIN = URL_BASE ? '/models.json' : '/state.json'

// Abre otra pestana en el navegador del que se fue y lee su ranura 1.
async function savedGame(player) {
  const target = await fetch(
    `http://127.0.0.1:${player.port}/json/new?${encodeURIComponent(player.origin + SAME_ORIGIN)}`,
    { method: 'PUT' }
  ).then((response) => response.json())
  const page = new Page(player.tag + ' (guardado)', target.webSocketDebuggerUrl)
  await page.ready
  try {
    await page.waitFor(`document.readyState === 'complete'`, 10000, 'otra pestana')
    const text = await page.eval(`localStorage.getItem('runa:fs:/runa/saves/slot-1.json')`)
    return text ? JSON.parse(text) : null
  } finally {
    page.close()
  }
}

// --- Correr ----------------------------------------------------------------------

if (!fs.existsSync(CHROME)) {
  console.error(`No encuentro Chrome en ${CHROME}. Pasalo con --chrome <ruta>.`)
  process.exit(2)
}

if (URL_BASE) log(`juego publicado en ${URL_BASE}`)
else log(`visor y juego desde ${ROOT}`)
const viewer = URL_BASE
  ? { origin: URL_BASE.replace(/\/+$/, ''), child: null }
  : await startViewer()
if (!URL_BASE) log(`visor en ${viewer.origin}`)
const results = []
const runs = [
  ['1', runFight],
  ['2', () => runDeparture('close')],
  ['3', () => runDeparture('kill')],
  ['4', runFreeze],
  ['5', () => runSkills(false)],
  ['6', () => runSkills(true)],
  ['7', runChat],
  ['8', runWorld],
  ['9', runStake]
]
try {
  for (const [id, run] of runs) {
    if (!ONLY.has(id)) continue
    const at = Date.now()
    log(`corrida ${id}`)
    try {
      const result = await run()
      results.push({ id, ...result, time: seconds(at) })
    } catch (error) {
      log(`  ERROR: ${error.message}`)
      results.push({ id, name: 'corrida ' + id, failures: [error.message], time: seconds(at) })
    }
  }
} finally {
  kill(viewer.child)
  // Chrome puede tardar en soltar su perfil: se reintenta y, si no, queda en temp.
  if (!KEEP) {
    try {
      fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
    } catch {}
  }
}

console.log('\nColiseo en linea, punta a punta:')
for (const result of results) {
  const ok = result.failures.length === 0
  console.log(
    `  ${ok ? 'ok  ' : 'FALLA'} ${result.id}. ${result.name} (${result.time})${result.detail ? ': ' + result.detail : ''}`
  )
  for (const failure of result.failures) console.log(`        - ${failure}`)
}
const failed = results.filter((result) => result.failures.length).length
console.log(
  failed
    ? `\n${failed} de ${results.length} corridas fallaron`
    : `\n${results.length} de ${results.length} corridas bien`
)
if (KEEP) console.log(`perfiles y partidas en ${WORK}`)
process.exit(failed || !results.length ? 1 : 0)
