#!/usr/bin/env node
'use strict'

// Visor local de los GLB de Tripo, al lado de la terminal del juego.
// Sirve dos paginas: / con los GLB girando, y /heroe con Runa en 2.5D: el juego
// entero corre en la pagina (scripts/tripo-juego.js), y si la terminal esta
// abierta con --teclas la pagina la sigue. No toca la API ni ve la key.
//
//   node scripts/tripo-viewer.js --fetch-lib   baja model-viewer y three.js una vez, con wifi
//   node scripts/tripo-viewer.js               http://127.0.0.1:4173/ y /heroe

const crypto = require('crypto')
const fs = require('fs')
const http = require('http')
const os = require('os')
const path = require('path')
const { WORLD_MAPS, describe } = require('./tripo-estado.js')
const { buildGame, GAME_JS, CHAIN_FILE } = require('./build-juego.js')

const root = path.resolve(__dirname, '..')
const MODELS = path.join(root, 'assets/tripo')
const VENDOR = path.join(root, 'vendor')
const PAGES = {
  '/': path.join(__dirname, 'tripo-viewer.html'),
  '/models.html': path.join(__dirname, 'tripo-viewer.html'),
  '/heroe': path.join(__dirname, 'tripo-heroe.html'),
  '/mundo': path.join(__dirname, 'tripo-heroe.html')
}
const WORLD_JS = path.join(__dirname, 'tripo-mundo.js')
// Los modulos de la pagina 2.5D, con el nombre con que los pide el navegador:
// el mundo y sus partes (murallas, terreno), el titulo, el postproceso, la
// pradera con su combate, el inventario y la vitrina.
const MODULES = {
  'mundo.js': WORLD_JS,
  // El Capitulo Cero en 3D: Hiperborea por partes y los siete pisos de babel.
  'hiperborea.js': path.join(__dirname, 'chapter-zero', 'hiperborea-3d.js'),
  'murallas.js': path.join(__dirname, 'tripo-murallas.js'),
  'terreno.js': path.join(__dirname, 'tripo-terreno.js'),
  'plantas.js': path.join(__dirname, 'tripo-plantas.js'),
  'objetos.js': path.join(__dirname, 'tripo-objetos.js'),
  'pintura.js': path.join(__dirname, 'tripo-pintura.js'),
  'titulo.js': path.join(__dirname, 'tripo-titulo.js'),
  'efectos.js': path.join(__dirname, 'tripo-efectos.js'),
  'pradera.js': path.join(__dirname, 'tripo-pradera.js'),
  // Los pisos de la cripta y los campamentos como datos, sin three.js: .mjs para
  // que las pruebas lo carguen en Bare.
  'lugares.js': path.join(__dirname, 'tripo-lugares.mjs'),
  // La cripta en 3D: un lugar de adentro de la pradera.
  'cripta.js': path.join(__dirname, 'tripo-cripta.js'),
  // Los campamentos barbaros en 3D: otro lugar de adentro de la pradera.
  'campamento.js': path.join(__dirname, 'tripo-campamento.js'),
  'inventario.js': path.join(__dirname, 'tripo-inventario.js'),
  // Las tiendas del pueblo por dentro, en 3D: la sala y, sin three.js (.mjs
  // para que las pruebas lo carguen en Bare), como se ve y que botones tiene.
  'tiendas.js': path.join(__dirname, 'tripo-tiendas.js'),
  'tiendas-datos.js': path.join(__dirname, 'tripo-tiendas.mjs'),
  // Las habilidades (L8): el panel de la tecla C y las activas en la pelea.
  'habilidades.js': path.join(__dirname, 'tripo-habilidades.js'),
  // El grupo: el panel de la tecla U y la ficha del companero, y lo que se lee en ellos
  // (.mjs para que las pruebas lo carguen en Bare).
  'grupo.js': path.join(__dirname, 'tripo-grupo.js'),
  'grupo-datos.js': path.join(__dirname, 'tripo-grupo-datos.mjs'),
  // La red de seguridad para telefonos (atras, guardar al ocultar, WebGL
  // perdido, teclado): .mjs para que las pruebas lo carguen en Bare.
  'movil.js': path.join(__dirname, 'tripo-movil.mjs'),
  // El ritmo y la lectura del combate en 3D (pradera, cripta, campamentos):
  // .mjs para que las pruebas lo carguen en Bare.
  'combate.js': path.join(__dirname, 'tripo-combate.mjs'),
  // El minimapa y el mapa de la region: .mjs para que las pruebas lo carguen
  // en Bare.
  'atlas.js': path.join(__dirname, 'tripo-atlas.mjs'),
  // La camara de tercera persona que sigue sola desde atras: .mjs para que
  // las pruebas lo carguen en Bare.
  'camara.js': path.join(__dirname, 'tripo-camara.mjs'),
  // Las piedras de viaje en 3D: el circulo de runas y la piedra que flota.
  'piedras.js': path.join(__dirname, 'tripo-piedras.js'),
  // Los otros jugadores entre una pose y la siguiente: .mjs para que las
  // pruebas lo carguen en Bare.
  'jugadores.js': path.join(__dirname, 'tripo-jugadores.mjs'),
  // Los sonidos sintetizados y la vibracion: .mjs para que las pruebas lo
  // carguen en Bare.
  'sonido.js': path.join(__dirname, 'tripo-sonido.mjs'),
  // Lo que dicen los monstruos en la pelea (.mjs para que las pruebas lo
  // carguen en Bare) y el globo y la voz en la pagina.
  'voces.js': path.join(__dirname, 'tripo-voces.mjs'),
  'voces-player.js': path.join(__dirname, 'tripo-voces-player.js'),
  // Los globos de los vecinos que charlan entre ellos.
  'globos.js': path.join(__dirname, 'tripo-globos.js'),
  // La caja de dialogo de los NPC, con retrato y voz: .mjs para que las pruebas lo
  // carguen en Bare.
  'dialogo.js': path.join(__dirname, 'tripo-dialogo.mjs'),
  // La musica de fondo de cada mapa: que pista va en cada mapa (.mjs para que
  // las pruebas lo carguen en Bare) y el reproductor de la pagina.
  'musica-pistas.js': path.join(__dirname, 'tripo-musica-pistas.mjs'),
  'musica.js': path.join(__dirname, 'tripo-musica.js'),
  // Los NPC en 3D: como se ve cada uno y por donde pasea (.mjs para que las
  // pruebas lo carguen en Bare), los moldes de su ropa y su pelo, y los modelos
  // animados en la escena.
  'ropa.js': path.join(__dirname, 'tripo-ropa.js'),
  // Los clips de pelea: cual va con cada arma y como se mezclan (.mjs para que las
  // pruebas lo carguen en Bare), y lo que los arma con three.js.
  'golpes.js': path.join(__dirname, 'tripo-golpes.mjs'),
  'golpes-player.js': path.join(__dirname, 'tripo-golpes-player.js'),
  // Los cuerpos del heroe: su material, su medida y lo que cuelga de ellos.
  'heroes.js': path.join(__dirname, 'tripo-heroes.js'),
  'agarre.js': path.join(__dirname, 'tripo-agarre.js'),
  // El creador de personaje: elegir el cuerpo y sus colores.
  'creador.js': path.join(__dirname, 'tripo-creador.js'),
  'vecinos.js': path.join(__dirname, 'tripo-vecinos.mjs'),
  // Los gestos al hablar: cual va con cada frase, sin three.js.
  'gestos.js': path.join(__dirname, 'tripo-gestos.mjs'),
  'gente.js': path.join(__dirname, 'tripo-gente.js'),
  // El companero contratado: por donde camina (escolta.js, sin three.js) y su figura.
  'escolta.js': path.join(__dirname, 'tripo-escolta.mjs'),
  'companero.js': path.join(__dirname, 'tripo-companero.js'),
  // El armario y como se ven los cosmeticos (tinte, aura, piezas de Blender).
  'armario.js': path.join(__dirname, 'tripo-armario.js'),
  'vitrina.js': path.join(__dirname, 'tripo-vitrina.js')
}
// El capitulo del sur en 3D (docs/sur.md): con RUNA_SUR=0 no va, igual que su texto
// (build-juego.js).
if (process.env.RUNA_SUR !== '0') {
  MODULES['costa-sur.js'] = path.join(__dirname, 'sur', 'costa-3d.js')
  MODULES['costa-piedra.js'] = path.join(__dirname, 'sur', 'piedra.js')
}
// El del norte, igual con RUNA_NORTE=0 (docs/norte.md).
if (process.env.RUNA_NORTE !== '0') {
  MODULES['norte-comun.js'] = path.join(__dirname, 'norte', 'comun.js')
  MODULES['norte-seres.js'] = path.join(__dirname, 'norte', 'seres.js')
  MODULES['norte-monte.js'] = path.join(__dirname, 'norte', 'monte-3d.js')
  MODULES['norte-valle.js'] = path.join(__dirname, 'norte', 'valle-3d.js')
}
// Cada archivo de terceros con su origen y su sha256: si el CDN devuelve otra
// cosa, no se guarda. three.module.min.js importa ./three.core.js, por eso el
// core minificado se guarda con ese nombre.
const THREE = 'https://cdn.jsdelivr.net/npm/three@0.186.1/'
const LIBS = {
  'model-viewer.min.js': [
    'https://cdn.jsdelivr.net/npm/@google/model-viewer@4.3.1/dist/model-viewer.min.js',
    '283b0672384614b4847636c306fc93fe4b1fcadc76d668b4e47f0ca76bcf033b'
  ],
  'three/three.module.min.js': [
    THREE + 'build/three.module.min.js',
    '3bc833fceb6577bd1a380388f832ae61cd6e2f78ad02b0bf0d5adf5a4a9334fe'
  ],
  'three/three.core.js': [
    THREE + 'build/three.core.min.js',
    '3b346151f65ffdfca3e4c002bd58966b78c423087fb48a873f83200de1bffc48'
  ],
  'three/addons/loaders/GLTFLoader.js': [
    THREE + 'examples/jsm/loaders/GLTFLoader.js',
    '131c0f78c01d19368ae495caa65b3adaa10487810a36a05bb5901b769a35ac16'
  ],
  'three/addons/utils/BufferGeometryUtils.js': [
    THREE + 'examples/jsm/utils/BufferGeometryUtils.js',
    '9fb63427ce6641fa14fd0baff9cc4d1b5f9c3d85fd084bf2e90e803c44ec1797'
  ],
  'three/addons/utils/SkeletonUtils.js': [
    THREE + 'examples/jsm/utils/SkeletonUtils.js',
    'b1632a703206c3d830de9fcbe515696770d04b71a15ee6b50afa6d2c3298c86f'
  ],
  'three/addons/controls/OrbitControls.js': [
    THREE + 'examples/jsm/controls/OrbitControls.js',
    '3d79d07ecb686b4e5d93232eedab255331c1beef711e13164eaa1f68655a5f2b'
  ],
  'three/addons/environments/RoomEnvironment.js': [
    THREE + 'examples/jsm/environments/RoomEnvironment.js',
    '55f466192cc84298755a424c5e040345006b2ee1455589b3b54126c2ea4123f4'
  ],
  'three/addons/effects/AsciiEffect.js': [
    THREE + 'examples/jsm/effects/AsciiEffect.js',
    '192fd3d77b357999730cefa2e7c92b68cef167df0c1e9493d1ddf83b8e82a54a'
  ],
  'three/addons/geometries/RoundedBoxGeometry.js': [
    THREE + 'examples/jsm/geometries/RoundedBoxGeometry.js',
    'c5feab96123858ed8823c889b238dc8734adab7e760e3cfd21e7f3f2f3e348e3'
  ],
  'three/addons/math/ImprovedNoise.js': [
    THREE + 'examples/jsm/math/ImprovedNoise.js',
    'd3821241e25bf0c8bfc13cec941924573bbaaf8f599a4fa07d60664b97832b39'
  ],
  'three/addons/math/MeshSurfaceSampler.js': [
    THREE + 'examples/jsm/math/MeshSurfaceSampler.js',
    'a70ab7a8f28b96cd51f09b7c4d5987167bdc23b91b2a26134766a180751aee43'
  ],
  'three/addons/math/SimplexNoise.js': [
    THREE + 'examples/jsm/math/SimplexNoise.js',
    '4b1455617135e6b477de76244de07547d95570643379b72f4758e50161b06072'
  ],
  'three/addons/objects/Reflector.js': [
    THREE + 'examples/jsm/objects/Reflector.js',
    '57836df976f02a474b2dcfbb6609bca8bde0ccc6e77159ad8e418fa11c065d3b'
  ],
  'three/addons/objects/Sky.js': [
    THREE + 'examples/jsm/objects/Sky.js',
    '34121b60a3bd9adc004a5a637f6135e9d2b72757eeb9e476ae1988fe2db6a9fb'
  ],
  'three/addons/objects/Water.js': [
    THREE + 'examples/jsm/objects/Water.js',
    '3386670ba86003a32f5efe449041bd108d4cf1e0661849caa814741a2aaf395b'
  ],
  'three/addons/postprocessing/EffectComposer.js': [
    THREE + 'examples/jsm/postprocessing/EffectComposer.js',
    '4e079a5886152d7e529a59aef644e968ab4d32c6a33ce016b36bf29b2eac26f7'
  ],
  'three/addons/postprocessing/GTAOPass.js': [
    THREE + 'examples/jsm/postprocessing/GTAOPass.js',
    'a277f848d1035c751c54d9706e579aeb74689126ced25723e53d52ac3f26f445'
  ],
  'three/addons/postprocessing/MaskPass.js': [
    THREE + 'examples/jsm/postprocessing/MaskPass.js',
    '7cd08eee9d5d6f5578beaddbdcbe9c384f6873810af27f22ab7db3ceeb127aa3'
  ],
  'three/addons/postprocessing/OutputPass.js': [
    THREE + 'examples/jsm/postprocessing/OutputPass.js',
    '02e4a261af34de71338185e9e87f0cbe5cba9115608d984363e1269dec1d2272'
  ],
  'three/addons/postprocessing/Pass.js': [
    THREE + 'examples/jsm/postprocessing/Pass.js',
    '444b409c235ead986893c472e720da1b779a56985c7d10b279c7944b52bd61c5'
  ],
  'three/addons/postprocessing/RenderPass.js': [
    THREE + 'examples/jsm/postprocessing/RenderPass.js',
    '817f6c3cdcd0fd41515d112359ea0532568eefb5aabd3b33903957ebca1b8a6a'
  ],
  'three/addons/postprocessing/SMAAPass.js': [
    THREE + 'examples/jsm/postprocessing/SMAAPass.js',
    '1a96804b8cb33ba76a67f9a8e77f2d5e2bf47b1a5c9a8476901aa75e24acb85c'
  ],
  'three/addons/postprocessing/ShaderPass.js': [
    THREE + 'examples/jsm/postprocessing/ShaderPass.js',
    'e2500a5913b26bbf5148ceaae644c6edcff06a18b01494ee37bf856353d2ab9d'
  ],
  'three/addons/postprocessing/UnrealBloomPass.js': [
    THREE + 'examples/jsm/postprocessing/UnrealBloomPass.js',
    'ba8f2fcadfa6588384c9473498f974d81d120f02f0e63a0e59c265202a006b5a'
  ],
  'three/addons/shaders/CopyShader.js': [
    THREE + 'examples/jsm/shaders/CopyShader.js',
    'a33057d5ac91c43304c186ac0e8816e62bb2ed471d3a00ff3018dfd5c0389718'
  ],
  'three/addons/shaders/FXAAShader.js': [
    THREE + 'examples/jsm/shaders/FXAAShader.js',
    'b8303d179f9d5d40a052483e8cfb49c29afb6e60396080e472a6950b51700dac'
  ],
  'three/addons/shaders/GTAOShader.js': [
    THREE + 'examples/jsm/shaders/GTAOShader.js',
    'cdea7be60452f61105375d2c18e4da2e8ce7b39a89246b1bb8fbf79319d58cfd'
  ],
  'three/addons/shaders/HorizontalTiltShiftShader.js': [
    THREE + 'examples/jsm/shaders/HorizontalTiltShiftShader.js',
    '772f0865e95c4ecd7e6b016191b5d544d23ea4f048ff0efdc33898ee52fb3fa2'
  ],
  'three/addons/shaders/LuminosityHighPassShader.js': [
    THREE + 'examples/jsm/shaders/LuminosityHighPassShader.js',
    '5044f780b6e6cf863947f64c36fe1587132f7fbe395ada863cd1e5f0388dcf1e'
  ],
  'three/addons/shaders/OutputShader.js': [
    THREE + 'examples/jsm/shaders/OutputShader.js',
    '353479f77a8d7e2629d49ccac9fc2f5dbfdda5442e0adf867b00377a2fcb0cb2'
  ],
  'three/addons/shaders/PoissonDenoiseShader.js': [
    THREE + 'examples/jsm/shaders/PoissonDenoiseShader.js',
    '61da074a9ad8b2139dd164c96b8b62c299f056ce06c216e1f707c5151d997602'
  ],
  'three/addons/shaders/SMAAShader.js': [
    THREE + 'examples/jsm/shaders/SMAAShader.js',
    '48ce320a6bf5c33806c4fa13ade7e3ab199f7856838d36b05ae82204db8a1c15'
  ],
  'three/addons/shaders/VerticalTiltShiftShader.js': [
    THREE + 'examples/jsm/shaders/VerticalTiltShiftShader.js',
    '96bed3fafdea8370d1330dc9854f9d604a6def8554db554368c917ee66403742'
  ],
  'three/addons/shaders/VignetteShader.js': [
    THREE + 'examples/jsm/shaders/VignetteShader.js',
    '5b122990efab55aa39ac5c72a09bc840e572773f5037b9127acfc8e31ee08b83'
  ]
}
const PORT = process.env.PORT ? Number(process.env.PORT) : 4173
const PREFIX = '/assets/tripo/'
// El nombre tambien protege las rutas: solo se sirve lo que cumple esto.
const GLB = /^[\w-]+\.glb$/
// Los vecinos dibujados, un WebP por persona, con el mismo cuidado.
const NPC_PREFIX = '/assets/npcs/'
const NPC_ART = /^[a-z-]+\.webp$/
// El arte de la interfaz (el logo y el marco del menu, hechos con Higgsfield).
const UI_PREFIX = '/assets/ui/'
const UI_ART = /^[a-z0-9-]+\.(png|webp)$/
// Los modelos libres (CC0) de la escenografia: <pack>/<modelo>.glb o la paleta
// que esos GLB piden por ruta relativa, <pack>/Textures/<nombre>.png.
const CC0 = path.join(root, 'assets/cc0')
const CC0_PREFIX = '/assets/cc0/'
const CC0_FILE = /^[a-z0-9-]+\/(?:[\w-]+(?:\.gltf)?\.glb|Textures\/[\w-]+\.png)$/
// Los cosmeticos hechos en Blender (lib/cosmeticos.js): un GLB por pieza, que
// cuelga de un hueso del heroe.
const COSMETICOS = path.join(root, 'assets/cosmeticos')
const COSMETICOS_PREFIX = '/assets/cosmeticos/'
const COSMETICOS_FILE = /^[a-z0-9_]+\.glb$/
// Los movimientos hechos en Blender (scripts/blender/), sin malla: un GLB por juego
// de clips, que la pagina suma a los del heroe.
const ANIMACIONES = path.join(root, 'assets/animaciones')
const ANIMACIONES_PREFIX = '/assets/animaciones/'
const ANIMACIONES_FILE = /^[a-z0-9-]+\.glb$/
// Los arboles, las piedras y las flores (scripts/naturaleza/, tripo-plantas.js).
const NATURALEZA = path.join(root, 'assets/naturaleza')
const NATURALEZA_PREFIX = '/assets/naturaleza/'
const NATURALEZA_FILE = /^[a-z0-9-]+\.glb$/
// Static props made with Spellcast3D and brought in by
// scripts/spellcast3d/import.js: <pack>/<model>.glb (docs/tools/spellcast3d-guide.md).
const SPELLCAST3D = path.join(root, 'assets/spellcast3d')
const SPELLCAST3D_PREFIX = '/assets/spellcast3d/'
const SPELLCAST3D_FILE = /^[a-z0-9-]+\/[a-z0-9-]+\.glb$/
// Las voces de los monstruos (scripts/generar-voces.mjs): el manifiesto y un
// mp3 por frase, <monstruo>/<idioma>/<evento>-<n>.mp3.
const VOCES = path.join(root, 'assets/voces')
const VOCES_PREFIX = '/assets/voces/'
const VOCES_FILE = /^(?:manifest\.json|[a-z_]+\/(?:en|es)\/[a-z_]+-\d+\.mp3|sfx\/[a-z_-]+\.mp3)$/
// La musica de fondo (scripts/generar-musica.mjs): el manifiesto y un mp3 por
// pista, <pista>.mp3.
const MUSICA = path.join(root, 'assets/musica')
const MUSICA_PREFIX = '/assets/musica/'
const MUSICA_FILE = /^(?:manifest.json|[a-z]+.mp3)$/
// Los efectos de sonido (scripts/generar-sfx.mjs): el manifiesto y un mp3 por
// efecto, <id>.mp3.
const SFX = path.join(root, 'assets/sfx')
const SFX_PREFIX = '/assets/sfx/'
const SFX_FILE = /^(?:manifest\.json|[a-z0-9_]+\.mp3)$/
// Las voces y los retratos de los NPC (scripts/generar-voces-npc.mjs, Rosebud).
const VOCES_NPC = path.join(root, 'assets/voces-npc')
const VOCES_NPC_PREFIX = '/assets/voces-npc/'
const VOCES_NPC_FILE = /^(?:manifest\.json|[a-z-]+\/en\/\d+\.mp3)$/
const RETRATOS_NPC = path.join(root, 'assets/retratos-npc')
const RETRATOS_NPC_PREFIX = '/assets/retratos-npc/'
const RETRATOS_NPC_FILE = /^[a-z-]+\.webp$/
// Los retratos de los monstruos para el globo (hechos con Rosebud): <id>.webp.
const RETRATOS = path.join(root, 'assets/retratos')
const RETRATOS_PREFIX = '/assets/retratos/'
const RETRATOS_FILE = /^[a-z_]+\.webp$/
const skipped = new Set()

// El juego reescribe la ranura en cada tecla (game.js saveCurrent), unas 15 veces
// por segundo al caminar. Se lee cuando cambio y tras esta pausa, que junta las
// rafagas. Medido en Windows: un escritor bare-fs (.tmp + renameSync cada 66 ms)
// contra lecturas de Node cada 1 ms no fallo ningun rename en 127 guardados.
const QUIET_MS = 40

async function fetchLibs() {
  for (const [name, [url, sha256]] of Object.entries(LIBS)) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${name}: ${response.status}`)
    const bytes = Buffer.from(await response.arrayBuffer())
    const sha = crypto.createHash('sha256').update(bytes).digest('hex')
    if (sha !== sha256) throw new Error(`${name} no coincide: sha256 ${sha}`)
    const dest = path.join(VENDOR, name)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, bytes)
    console.log(dest)
  }
}

// Con mtime, para que el visor recargue un GLB regenerado con el mismo nombre.
function listModels() {
  let names
  try {
    names = fs.readdirSync(MODELS)
  } catch {
    return []
  }
  const models = []
  for (const name of names) {
    if (!GLB.test(name)) {
      if (/\.glb$/i.test(name) && !skipped.has(name)) {
        skipped.add(name)
        console.warn(`No muestro "${name}": renombralo con letras, numeros, _ o - y .glb`)
      }
      continue
    }
    try {
      models.push({ name, mtime: fs.statSync(path.join(MODELS, name)).mtimeMs })
    } catch {
      // Se borro entre readdir y stat.
    }
  }
  return models.sort((a, b) => a.mtime - b.mtime)
}

// Donde guarda el juego: persistent() de bare-storage, "runa" y "saves"
// (bin.mjs). RUNA_STORAGE equivale a --storage del juego. La ruta de macOS
// sale de la documentacion de Apple, no de una prueba.
function storageDir() {
  if (process.env.RUNA_STORAGE) return process.env.RUNA_STORAGE
  const home = os.homedir()
  const base =
    process.platform === 'win32'
      ? process.env.APPDATA || path.join(home, 'Documents')
      : process.platform === 'darwin'
        ? path.join(home, 'Library', 'Application Support')
        : process.env.XDG_DATA_HOME || path.join(home, '.local', 'share')
  return path.join(base, 'runa')
}

function savesDir() {
  return path.join(storageDir(), 'saves')
}

// Teclas para el juego, si se arranco con --teclas (bin.mjs crea la carpeta).
const KEY_BYTES = {
  up: '\x1b[A',
  down: '\x1b[B',
  right: '\x1b[C',
  left: '\x1b[D',
  enter: '\r',
  escape: '\x1b',
  backspace: '\x7f',
  tab: '\t',
  space: ' '
}
let keySerial = 0

function keyBytes(key) {
  if (typeof key !== 'string') return null
  if (Object.hasOwn(KEY_BYTES, key)) return KEY_BYTES[key]
  // Q cierra el juego, en el menu y en la partida (game.js onKey): desde el
  // navegador nunca se manda; para salir esta la terminal.
  if (key === 'q' || key === 'Q') return null
  return key.length === 1 && key >= ' ' && key <= '~' ? key : null
}

// Si las teclas se juntan sin que nadie las lea, el juego no esta corriendo con
// --teclas (o se cerro): mejor decirlo que tragarlas en silencio.
function keysStalled(inbox) {
  let names
  try {
    names = fs.readdirSync(inbox).filter((name) => name.endsWith('.key'))
  } catch {
    return false
  }
  if (names.length < 12) return false
  const oldest = Number(names.sort()[0].split('-')[0])
  return Date.now() - oldest > 1500
}

// El juego con --teclas reescribe keys/alive cada segundo: si el latido tiene
// menos de 3 s, la terminal esta abierta y escuchando.
function listening() {
  try {
    return Date.now() - fs.statSync(path.join(storageDir(), 'keys', 'alive')).mtimeMs < 3000
  } catch {
    return false
  }
}

// Solo la pagina del visor manda teclas: el header propio obliga a cualquier otra
// web a un preflight CORS que este server no contesta, y el Origin tiene que ser
// el del visor. Ctrl+C nunca llega: no es una tecla de la tabla.
function sendKey(req, res, origins) {
  if (req.headers['x-runa'] !== '1' || (req.headers.origin && !origins.has(req.headers.origin))) {
    res.writeHead(403).end()
    return
  }
  let body = ''
  req.on('data', (chunk) => {
    body += chunk
    if (body.length > 200) req.destroy()
  })
  req.on('end', () => {
    let bytes = null
    try {
      bytes = keyBytes(JSON.parse(body).key)
    } catch {
      // Cuerpo invalido: cae en el 400.
    }
    if (bytes === null) return res.writeHead(400).end()
    const inbox = path.join(storageDir(), 'keys')
    if (!fs.existsSync(inbox) || keysStalled(inbox)) {
      res.writeHead(409, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'el juego no esta leyendo teclas' }))
      return
    }
    const name = `${Date.now()}-${String(keySerial++ % 1e6).padStart(6, '0')}.key`
    const file = path.join(inbox, name)
    try {
      fs.writeFileSync(file + '.tmp', bytes)
      fs.renameSync(file + '.tmp', file)
    } catch {
      return res.writeHead(500).end()
    }
    res.writeHead(204).end()
  })
}

// Las partidas de la terminal, para copiarlas al juego de la pagina: el resumen
// de cada ranura y el JSON tal cual. Solo se leen.
function terminalSaves() {
  const list = []
  for (let slot = 1; slot <= 3; slot++) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(savesDir(), `slot-${slot}.json`), 'utf8'))
      const summary = data.summary || {}
      list.push({
        slot,
        name: String(data.name || 'viajero'),
        level: Math.max(1, Math.floor(Number(summary.level) || 1)),
        realm: String(summary.realm || data.realm || 'runa'),
        place: String(summary.place || ''),
        savedAt: data.savedAt || null
      })
    } catch {
      // Ranura vacia o a medio escribir.
    }
  }
  return list
}

// El juego empaquetado para la pagina. Se rearma si cambio algo de lo que entra
// (lib/, los scripts del navegador y Trystero): el visor sirve el juego actual.
const GAME_DIRS = [
  path.join(root, 'lib'),
  path.join(root, 'lib', 'locales'),
  path.join(root, 'lib', 'sur'),
  path.join(root, 'lib', 'norte'),
  path.join(root, 'assets', 'ascii'),
  path.join(__dirname, 'navegador'),
  path.join(root, 'vendor', 'trystero')
]
const GAME_FILES = ['tripo-juego.js', 'tripo-estado.js', 'build-juego.js'].map((name) =>
  path.join(__dirname, name)
)
let gameBuild = null
let gameStamp = ''
function gameSignature() {
  const stamps = []
  for (const dir of GAME_DIRS) {
    for (const name of fs.readdirSync(dir)) {
      const stat = fs.statSync(path.join(dir, name))
      if (stat.isFile()) stamps.push(name + ':' + stat.mtimeMs)
    }
  }
  for (const file of GAME_FILES) stamps.push(fs.statSync(file).mtimeMs)
  return stamps.join('|')
}
function gameBundle() {
  let stamp = ''
  try {
    stamp = gameSignature()
  } catch {
    // Si no se puede firmar, se arma de nuevo.
  }
  if (!gameBuild || !stamp || stamp !== gameStamp) {
    gameStamp = stamp
    gameBuild = buildGame(GAME_JS).catch((error) => {
      gameBuild = null
      throw error
    })
  }
  return gameBuild
}

// El mapa tal como lo dibuja la terminal, con la tabla TILES del juego. Se carga
// al pedirlo: si un cambio en lib/ lo rompe, el resto del visor sigue andando.
const worlds = new Map()
// Los portones (exits: { x, y, to }, to como en tripo-estado gateGraph) y las
// demas puertas (shops: { x, y, kind, shop }) de un mapa fijo.
function doorsOf(rows, tiles) {
  const exits = []
  const shops = []
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const tile = tiles[row[x]]
      const enter = tile && tile.enter
      if (!enter) continue
      if (enter.kind === 'travel') {
        let to = enter.to
        if (enter.returnTo === 'dungeon') to = 'castle'
        else if (enter.returnTo === 'castle') to = 'city'
        exits.push({ x, y, to })
      } else shops.push({ x, y, kind: enter.kind, shop: enter.shop || null })
    }
  })
  return { exits, shops }
}

function worldMap(id) {
  if (worlds.has(id)) return worlds.get(id)
  let data = null
  try {
    const { MAPS, TILES, NPC_SPRITES } = require('../lib/map.js')
    const tiles = {}
    for (const [ch, tile] of Object.entries(TILES)) {
      tiles[ch] = { id: tile.id, name: tile.name, solid: !!tile.solid }
      // Adonde lleva una puerta o un porton: el modo navegador cruza los portones.
      if (tile.enter) tiles[ch].enter = { ...tile.enter }
    }
    // El dibujo de cada NPC es uno de NPC_SPRITES: de ahi sale su tipo.
    const kindOf = (sprite) =>
      Object.keys(NPC_SPRITES).find((kind) => NPC_SPRITES[kind] === sprite) || 'villager'
    if (id === 'boss') {
      const { BOSS_ZONE, volcanicRows } = require('../lib/boss-zone.js')
      data = {
        id,
        kind: 'boss',
        name: 'ruinas volcanicas',
        width: BOSS_ZONE.width,
        height: BOSS_ZONE.height,
        rows: volcanicRows().rows,
        // El portal de vuelta a la pradera, para el minimapa.
        exits: [{ ...volcanicRows().portal, to: 'field' }],
        tiles,
        // Donde BossZone pone al Coloso al entrar.
        boss: { x: BOSS_ZONE.width - 24, y: Math.floor(BOSS_ZONE.height / 2) }
      }
    } else if (WORLD_MAPS.includes(id) && MAPS[id]) {
      const map = MAPS[id]
      data = {
        id,
        kind: 'map',
        name: map.name,
        width: map.width,
        height: map.height,
        rows: map.rows,
        tiles,
        npcs: (map.npcs || []).map((npc) => ({
          id: npc.id,
          name: npc.name,
          role: npc.role || '',
          line: npc.line || '',
          kind: kindOf(npc.sprite),
          action: npc.action ? npc.action.kind : null,
          x: npc.x,
          y: npc.y,
          color: npc.color
        })),
        landmarks: (map.landmarks || []).map((mark) => ({
          id: mark.id,
          name: mark.name,
          bounds: mark.bounds
        })),
        // Para el minimapa (tripo-atlas.mjs): los portones con su destino y las
        // puertas de las tiendas, la casa, la iglesia y la taberna.
        ...doorsOf(map.rows, TILES)
      }
    }
  } catch (error) {
    console.warn(`No pude armar el mapa ${id}: ${error.message}`)
  }
  if (data) worlds.set(id, data)
  return data
}

function heroWatcher() {
  const dir = savesDir()
  let key = ''
  let state = { empty: true, dir }
  let timer = null

  function newest() {
    let found = null
    for (let slot = 1; slot <= 3; slot++) {
      const file = path.join(dir, `slot-${slot}.json`)
      try {
        const mtime = fs.statSync(file).mtimeMs
        if (!found || mtime > found.mtime) found = { slot, file, mtime }
      } catch {
        // Ranura vacia.
      }
    }
    return found
  }

  function refresh() {
    timer = null
    const found = newest()
    if (!found) {
      key = ''
      state = { empty: true, dir }
      return
    }
    const next = `${found.file}:${found.mtime}`
    if (next === key) return
    const age = Date.now() - found.mtime
    if (age < QUIET_MS) {
      later(QUIET_MS - age)
      return
    }
    try {
      state = describe(found.slot, JSON.parse(fs.readFileSync(found.file, 'utf8')))
      key = next
    } catch {
      // Se estaba escribiendo o esta danada: se reintenta en el proximo aviso.
      later(QUIET_MS)
    }
  }

  function later(ms) {
    if (!timer) timer = setTimeout(refresh, ms)
  }

  try {
    fs.watch(dir, () => later(QUIET_MS)).on('error', () => {})
  } catch {
    // La carpeta todavia no existe: alcanza con la revision periodica.
  }
  setInterval(refresh, 1500).unref()
  refresh()
  return { dir, state: () => state }
}

function send(res, file, type) {
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': data.length,
      'Cache-Control': 'no-store'
    })
    res.end(data)
  })
}

function json(res, value) {
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(value))
}

function serve() {
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    console.error(`PORT invalido: "${process.env.PORT}". Usa un entero de 1 a 65535.`)
    process.exit(1)
  }
  for (const name of Object.keys(LIBS)) {
    if (!fs.existsSync(path.join(VENDOR, name))) {
      console.error(`Falta vendor/${name}: corre una vez con --fetch-lib`)
      break
    }
  }
  const hero = heroWatcher()
  // El juego de la pagina se empaqueta al arrancar, asi el primer pedido no espera.
  gameBundle().catch((error) => console.error(`No pude empaquetar el juego: ${error.message}`))
  // Solo estos Host: una pagina ajena con DNS rebinding no puede leer los GLB.
  const hosts = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`])
  const origins = new Set([...hosts].map((host) => `http://${host}`))
  http
    .createServer((req, res) => {
      if (!hosts.has(req.headers.host)) {
        res.writeHead(421).end()
        return
      }
      let urlPath
      try {
        urlPath = decodeURIComponent(req.url.split('?')[0])
      } catch {
        res.writeHead(400).end()
        return
      }
      if (Object.hasOwn(PAGES, urlPath)) {
        return send(res, PAGES[urlPath], 'text/html; charset=utf-8')
      }
      if (urlPath === '/models.json') return json(res, listModels())
      // listening: el juego de la terminal esta leyendo teclas. Si no, la pagina
      // pasa al modo navegador y se juega sola.
      if (urlPath === '/state.json') return json(res, { ...hero.state(), listening: listening() })
      if (urlPath === '/key' && req.method === 'POST') return sendKey(req, res, origins)
      const module = urlPath.slice(1)
      if (Object.hasOwn(MODULES, module)) {
        return send(res, MODULES[module], 'text/javascript; charset=utf-8')
      }
      if (urlPath === '/juego.js') {
        gameBundle().then(
          () => send(res, GAME_JS, 'text/javascript; charset=utf-8'),
          (error) => {
            console.error(`No pude empaquetar el juego: ${error.message}`)
            res.writeHead(503).end()
          }
        )
        return
      }
      // stellar-base entera, que juego.js pide recien para apostar.
      if (urlPath === '/' + CHAIN_FILE) {
        const file = path.join(path.dirname(GAME_JS), CHAIN_FILE)
        return send(res, file, 'text/javascript; charset=utf-8')
      }
      // Las partidas de la terminal, para seguirlas en la pagina (una copia).
      if (urlPath === '/saves.json') return json(res, terminalSaves())
      const saved = /^\/saves\/slot-([1-3])\.json$/.exec(urlPath)
      if (saved) {
        return send(res, path.join(savesDir(), `slot-${saved[1]}.json`), 'application/json')
      }
      const world = /^\/world\/([a-z]+)\.json$/.exec(urlPath)
      if (world) {
        const data = worldMap(world[1])
        if (data) return json(res, data)
      }
      // La pagina de modelos pide model-viewer en la raiz; el resto va bajo /vendor/.
      const lib = urlPath === '/model-viewer.min.js' ? 'model-viewer.min.js' : urlPath.slice(8)
      const vendored = urlPath === '/model-viewer.min.js' || urlPath.startsWith('/vendor/')
      if (vendored && Object.hasOwn(LIBS, lib)) {
        return send(res, path.join(VENDOR, lib), 'text/javascript; charset=utf-8')
      }
      const name = urlPath.startsWith(PREFIX) ? urlPath.slice(PREFIX.length) : ''
      if (GLB.test(name)) return send(res, path.join(MODELS, name), 'model/gltf-binary')
      const art = urlPath.startsWith(NPC_PREFIX) ? urlPath.slice(NPC_PREFIX.length) : ''
      if (NPC_ART.test(art)) return send(res, path.join(root, 'assets/npcs', art), 'image/webp')
      const ui = urlPath.startsWith(UI_PREFIX) ? urlPath.slice(UI_PREFIX.length) : ''
      const kind = UI_ART.exec(ui)
      if (kind) return send(res, path.join(root, 'assets/ui', ui), 'image/' + kind[1])
      const free = urlPath.startsWith(CC0_PREFIX) ? urlPath.slice(CC0_PREFIX.length) : ''
      if (CC0_FILE.test(free)) {
        const type = free.endsWith('.png') ? 'image/png' : 'model/gltf-binary'
        return send(res, path.join(CC0, free), type)
      }
      const pieza = urlPath.startsWith(COSMETICOS_PREFIX)
        ? urlPath.slice(COSMETICOS_PREFIX.length)
        : ''
      if (COSMETICOS_FILE.test(pieza)) {
        return send(res, path.join(COSMETICOS, pieza), 'model/gltf-binary')
      }
      const clips = urlPath.startsWith(ANIMACIONES_PREFIX)
        ? urlPath.slice(ANIMACIONES_PREFIX.length)
        : ''
      if (ANIMACIONES_FILE.test(clips)) {
        return send(res, path.join(ANIMACIONES, clips), 'model/gltf-binary')
      }
      const plants = urlPath.startsWith(NATURALEZA_PREFIX)
        ? urlPath.slice(NATURALEZA_PREFIX.length)
        : ''
      if (NATURALEZA_FILE.test(plants)) {
        return send(res, path.join(NATURALEZA, plants), 'model/gltf-binary')
      }
      const cast = urlPath.startsWith(SPELLCAST3D_PREFIX)
        ? urlPath.slice(SPELLCAST3D_PREFIX.length)
        : ''
      if (SPELLCAST3D_FILE.test(cast)) {
        return send(res, path.join(SPELLCAST3D, cast), 'model/gltf-binary')
      }
      const voz = urlPath.startsWith(VOCES_PREFIX) ? urlPath.slice(VOCES_PREFIX.length) : ''
      if (VOCES_FILE.test(voz)) {
        const type = voz.endsWith('.json') ? 'application/json' : 'audio/mpeg'
        return send(res, path.join(VOCES, voz), type)
      }
      const pista = urlPath.startsWith(MUSICA_PREFIX) ? urlPath.slice(MUSICA_PREFIX.length) : ''
      if (MUSICA_FILE.test(pista)) {
        const type = pista.endsWith('.json') ? 'application/json' : 'audio/mpeg'
        return send(res, path.join(MUSICA, pista), type)
      }
      const efecto = urlPath.startsWith(SFX_PREFIX) ? urlPath.slice(SFX_PREFIX.length) : ''
      if (SFX_FILE.test(efecto)) {
        const type = efecto.endsWith('.json') ? 'application/json' : 'audio/mpeg'
        return send(res, path.join(SFX, efecto), type)
      }
      const dicho = urlPath.startsWith(VOCES_NPC_PREFIX)
        ? urlPath.slice(VOCES_NPC_PREFIX.length)
        : ''
      if (VOCES_NPC_FILE.test(dicho)) {
        const type = dicho.endsWith('.json') ? 'application/json' : 'audio/mpeg'
        return send(res, path.join(VOCES_NPC, dicho), type)
      }
      const rostro = urlPath.startsWith(RETRATOS_NPC_PREFIX)
        ? urlPath.slice(RETRATOS_NPC_PREFIX.length)
        : ''
      if (RETRATOS_NPC_FILE.test(rostro)) {
        return send(res, path.join(RETRATOS_NPC, rostro), 'image/webp')
      }
      const cara = urlPath.startsWith(RETRATOS_PREFIX) ? urlPath.slice(RETRATOS_PREFIX.length) : ''
      if (RETRATOS_FILE.test(cara)) return send(res, path.join(RETRATOS, cara), 'image/webp')
      res.writeHead(404).end()
    })
    .on('error', (error) => {
      console.error(
        error.code === 'EADDRINUSE' || error.code === 'EACCES'
          ? `El puerto ${PORT} esta ocupado o reservado. Usa otro con la variable PORT.`
          : error.message
      )
      process.exit(1)
    })
    .listen(PORT, '127.0.0.1', () => {
      console.log(`modelos: http://127.0.0.1:${PORT}/`)
      console.log(`heroe:   http://127.0.0.1:${PORT}/heroe  (partidas en ${hero.dir})`)
    })
}

// scripts/build-web.js arma el sitio estatico con estas mismas piezas.
module.exports = {
  LIBS,
  VENDOR,
  MODELS,
  PAGES,
  WORLD_JS,
  MODULES,
  WORLD_MAPS,
  VOCES,
  VOCES_FILE,
  MUSICA,
  MUSICA_FILE,
  SFX,
  SFX_FILE,
  RETRATOS,
  RETRATOS_FILE,
  VOCES_NPC,
  VOCES_NPC_FILE,
  RETRATOS_NPC,
  RETRATOS_NPC_FILE,
  SPELLCAST3D,
  SPELLCAST3D_FILE,
  COSMETICOS,
  COSMETICOS_FILE,
  ANIMACIONES,
  ANIMACIONES_FILE,
  NATURALEZA,
  NATURALEZA_FILE,
  listModels,
  worldMap
}

if (require.main === module) {
  if (process.argv.includes('--fetch-lib')) {
    fetchLibs().catch((error) => {
      console.error(error.message)
      process.exitCode = 1
    })
  } else {
    serve()
  }
}
