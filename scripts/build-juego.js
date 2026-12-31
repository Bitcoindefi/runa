#!/usr/bin/env node
'use strict'

// Empaqueta el juego (scripts/tripo-juego.js, que arma lib/ sin tocarlo) para la
// pagina 2.5D. Lo usan el visor local y scripts/build-web.js.
//
//   node scripts/build-juego.js [salida.js]   por defecto vendor/runa-juego.js
//
// Solo se cambia la plataforma, en el momento de empaquetar: bare-fs pasa a
// localStorage, bare-path a un join posix, bare-https a fetch, la terminal no
// existe, la presencia P2P viaja por WebRTC en vez de Hyperswarm (red-webrtc.js,
// con Trystero de vendor/trystero) y Buffer se inyecta para lib/stellar.js. El
// resto de lib/ entra tal cual.

const path = require('path')

const root = path.resolve(__dirname, '..')
const SHIMS = path.join(__dirname, 'navegador')
const ENTRY = path.join(__dirname, 'tripo-juego.js')
const GAME_JS = path.join(root, 'vendor', 'runa-juego.js')

const PACKAGES = {
  'bare-fs': path.join(SHIMS, 'bare-fs.js'),
  'bare-path': path.join(SHIMS, 'bare-path.js'),
  'bare-tty': path.join(SHIMS, 'bare-tty.js'),
  'bare-https': path.join(SHIMS, 'bare-https.js'),
  'bare-crypto': path.join(SHIMS, 'sin-red.js'),
  hyperswarm: path.join(SHIMS, 'sin-red.js'),
  'text-encoding-polyfill': path.join(SHIMS, 'text-encoding.js'),
  // El EventEmitter que piden streamx y compania: los paquetes de Holepunch ya
  // lo cambian por bare-events bajo la condicion "bare".
  events: require.resolve('bare-events')
}
// La presencia de lib/ (la que importa game.js) es la de lib/net.js sobre
// WebRTC. red-webrtc.js pide el net.js de verdad por su ruta, y ese ve
// Hyperswarm y bare-crypto ausentes (sin-red.js), como cuando no estan. Con
// RUNA_SIN_WALLET=1 (la version de Steam, que no admite cripto) stellar.js
// tambien se reemplaza: sin wallet ni stellar-base en el paquete.
const LIB = { './net.js': path.join(SHIMS, 'red-webrtc.js') }
if (process.env.RUNA_SIN_WALLET) LIB['./stellar.js'] = path.join(SHIMS, 'sin-wallet.js')
// Ni las apuestas de los duelos (lib/stake.js): sin wallet, lib/stake-off.js.
if (process.env.RUNA_SIN_WALLET) LIB['./stake.js'] = path.join(root, 'lib', 'stake-off.js')
// La firma con Freighter (navegador/firma-freighter.js) y el enlace SEP-7 de
// Cosmos (navegador/firma-sep7.js) tampoco entran sin wallet.
const FIRMA = process.env.RUNA_SIN_WALLET ? path.join(SHIMS, 'sin-firma.js') : null
// Ni la tienda de cosmeticos (navegador/tienda.js): Steam y patch.gg no venden
// nada. El armario con lo gratis y los looks ajenos siguen.
const TIENDA = process.env.RUNA_SIN_WALLET ? path.join(SHIMS, 'sin-tienda.js') : null

// Los capitulos del sur y del norte (docs/sur.md, docs/norte.md) van en todo paquete.
// Con RUNA_SUR=0 o RUNA_NORTE=0 ese capitulo no viaja: ni su texto ni sus mapas.
const SUR = path.join(SHIMS, 'sin-sur.js')
const NORTE = path.join(SHIMS, 'sin-norte.js')

// La pagina solo valida direcciones: en vez de stellar-base entera (un tercio del
// paquete) va el validador solo.
const STRKEY = path.join(SHIMS, 'strkey.js')
// La libreria entera va aparte, en cadena.js al lado de juego.js, y la pagina la
// baja recien cuando alguien apuesta (lib/stellar.js loadBase).
const WHOLE = path.join(root, 'vendor', 'stellar-base.bundle.js')
const CHAIN_FILE = 'cadena.js'

// Las redes de Stellar que conoce este build: testnet hasta el PR de mainnet.
const REDES = ['testnet']

// Lo que el paquete sabe de la tienda, como constantes: si la trae, en que red
// de Stellar cobra y con que clave publica se firman los recibos (una G de
// Stellar; sin ella ningun recibo vale).
function shopDefines(env = process.env) {
  const red = env.RUNA_RED || 'testnet'
  if (!REDES.includes(red)) throw new Error(`RUNA_RED desconocida: ${red}`)
  const pub = env.RUNA_RECIBO_PUB || ''
  if (pub && !/^G[A-Z2-7]{55}$/.test(pub)) throw new Error('RUNA_RECIBO_PUB no es una G de Stellar')
  return {
    'globalThis.__RUNA_TIENDA__': String(!env.RUNA_SIN_WALLET),
    'globalThis.__RUNA_RED__': JSON.stringify(red),
    'globalThis.__RUNA_RECIBO_PUB__': JSON.stringify(env.RUNA_SIN_WALLET ? '' : pub)
  }
}

const platform = {
  name: 'runa-navegador',
  setup(build) {
    const names = Object.keys(PACKAGES).map((name) => name.replace(/[-/]/g, '\\$&'))
    build.onResolve({ filter: new RegExp('^(' + names.join('|') + ')$') }, (args) => ({
      path: PACKAGES[args.path]
    }))
    build.onResolve({ filter: /^\.\/navegador\/firma-(freighter|sep7)\.js$/ }, () =>
      FIRMA ? { path: FIRMA } : undefined
    )
    build.onResolve({ filter: /(^\.|^\.\.\/lib)\/sur\/index\.js$/ }, () =>
      process.env.RUNA_SUR === '0' ? { path: SUR } : undefined
    )
    build.onResolve({ filter: /(^\.|^\.\.\/lib)\/norte\/index\.js$/ }, () =>
      process.env.RUNA_NORTE === '0' ? { path: NORTE } : undefined
    )
    build.onResolve({ filter: /\/stellar-base\.bundle\.js$/ }, () => ({ path: STRKEY }))
    build.onResolve({ filter: /^\.\/cadena\.js$/ }, (args) => ({
      path: args.path,
      external: true
    }))
    build.onResolve({ filter: /^\.\/navegador\/tienda\.js$/ }, () =>
      TIENDA ? { path: TIENDA } : undefined
    )
    build.onResolve({ filter: /^\.\/(net|stellar|stake)\.js$/ }, (args) =>
      LIB[args.path] && path.relative(path.join(root, 'lib'), args.resolveDir) === ''
        ? { path: LIB[args.path] }
        : undefined
    )
  }
}

async function buildGame(outfile = GAME_JS) {
  // esbuild es dependencia de desarrollo (npm run vendor:stellar): se pide aca y
  // no arriba, para que el visor arranque aunque no este.
  const esbuild = require('esbuild')
  const result = await esbuild.build({
    entryPoints: [ENTRY],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    minify: true,
    outfile,
    inject: [path.join(SHIMS, 'buffer.mjs')],
    plugins: [platform],
    // El chat de Mundo: con la wallet, o sin ella si RUNA_CON_MUNDO=1.
    define: {
      'globalThis.__RUNA_MUNDO__': String(
        !process.env.RUNA_SIN_WALLET || !!process.env.RUNA_CON_MUNDO
      ),
      // Los capitulos aparte, prendidos salvo que se saquen.
      'globalThis.__RUNA_SUR__': String(process.env.RUNA_SUR !== '0'),
      'globalThis.__RUNA_NORTE__': String(process.env.RUNA_NORTE !== '0'),
      // La tienda de cosmeticos: sin wallet no hay (Steam, patch.gg).
      ...shopDefines()
    },
    metafile: true,
    logLevel: 'silent'
  })
  if (!process.env.RUNA_SIN_WALLET) await buildChain(path.join(path.dirname(outfile), CHAIN_FILE))
  return { outfile, bytes: Object.values(result.metafile.outputs)[0].bytes }
}

/** stellar-base entera para la pagina, con el mismo Buffer que el juego. */
function buildChain(outfile) {
  return require('esbuild').build({
    entryPoints: [WHOLE],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    minify: true,
    outfile,
    inject: [path.join(SHIMS, 'buffer.mjs')],
    logLevel: 'silent'
  })
}

module.exports = { buildGame, shopDefines, GAME_JS, CHAIN_FILE }

if (require.main === module) {
  buildGame(process.argv[2] ? path.resolve(process.argv[2]) : GAME_JS).then(
    ({ outfile, bytes }) => console.log(`${outfile} (${Math.round(bytes / 1024)} KB)`),
    (error) => {
      for (const problem of error.errors || [error]) {
        const where = problem.location ? ` (${problem.location.file}:${problem.location.line})` : ''
        console.error((problem.text || problem.message) + where)
      }
      process.exitCode = 1
    }
  )
}
