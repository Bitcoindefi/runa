#!/usr/bin/env node
'use strict'

// Arma el sitio estatico de Runa en 2.5D, para GitHub Pages: la pagina con el
// juego entero (scripts/build-juego.js lo empaqueta) y el recorrido 3D, la
// galeria, los mapas del juego en JSON, three.js y los GLB de Tripo. Todo sale
// de las mismas piezas que sirve el visor, asi el sitio no se separa de lo que
// se prueba local.
//
// Cada GLB de Tripo va tres veces: el original y las copias livianas de
// scripts/glb-ligero.js, con texturas de 1024 px (computadoras) y de 512 px
// (telefonos), en assets/tripo/1024/ y assets/tripo/512/. models.json dice la
// version de cada copia; la pagina elige segun el equipo y, si una copia no
// carga, vuelve al original. Hace falta gltf-transform en ../tools/gltf (ver
// glb-ligero.js).
//
//   node scripts/tripo-viewer.js --fetch-lib   una vez, con wifi
//   node scripts/build-web.js [carpeta]        por defecto out/web

const fs = require('fs')
const path = require('path')
const viewer = require('./tripo-viewer.js')
const { buildGame } = require('./build-juego.js')
const { lighten } = require('./glb-ligero.js')

const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'out', 'web'))

function write(name, data) {
  const file = path.join(out, name)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, data)
}

// En el sitio las dos paginas van en ingles y marcadas como publicadas (sin
// visor: no hay terminal que seguir). La del juego ya esta en ingles; la galeria
// se traduce aca, asi el primer cuadro y la vista previa de un link salen en
// ingles antes de que cargue three.js.
const ABOUT =
  'Play Runa in your browser: the ASCII RPG with a 3D world. The hero, the helmet, ' +
  'the Colossus and the kingdom are 3D models generated with Tripo.'
const META = [
  `<meta name="description" content="${ABOUT}" />`,
  '<meta property="og:type" content="website" />',
  '<meta property="og:title" content="Runa x Tripo" />',
  `<meta property="og:description" content="${ABOUT}" />`
].join('\n    ')
const ENGLISH = {
  'tripo-heroe.html': [
    ['<html lang="en">', '<html lang="en" data-demo="1">'],
    ['<title>Runa</title>', `<title>Runa x Tripo</title>\n    ${META}`]
  ],
  'tripo-viewer.html': [
    ['<html lang="es">', '<html lang="en" data-demo="1">'],
    ['<title>Runa / Tripo</title>', `<title>Runa x Tripo / models</title>\n    ${META}`],
    ['Runa sigue en la terminal. Aca solo los GLB.</span>', "Runa's 3D models.</span>"]
  ]
}
function page(file) {
  let html = fs.readFileSync(file, 'utf8')
  for (const [from, to] of ENGLISH[path.basename(file)]) {
    if (!html.includes(from)) throw new Error(`${path.basename(file)} ya no tiene: ${from}`)
    html = html.replace(from, to)
  }
  return html
}

const missing = Object.keys(viewer.LIBS).filter(
  (name) => !fs.existsSync(path.join(viewer.VENDOR, name))
)
if (missing.length) {
  console.error(`Faltan ${missing.join(', ')}: corre node scripts/tripo-viewer.js --fetch-lib`)
  process.exit(1)
}
const models = viewer.listModels()
if (!models.length) {
  console.error('No hay GLB en assets/tripo: el sitio quedaria sin los modelos de Tripo.')
  process.exit(1)
}

async function main() {
  write('index.html', page(viewer.PAGES['/heroe']))
  write('models.html', page(viewer.PAGES['/']))
  // Los modulos de la pagina (viewer.MODULES): el mundo y sus partes, el titulo,
  // los efectos, la pradera, el inventario y la vitrina.
  for (const [name, file] of Object.entries(viewer.MODULES)) write(name, fs.readFileSync(file))
  // El juego: lib/ empaquetado para el navegador, igual que lo sirve el visor.
  const game = await buildGame(path.join(out, 'juego.js'))
  // Las copias livianas se hacen (o se toman de out/tripo-ligero si ya estan)
  // antes de la lista, que lleva la version de cada una.
  const light = await lighten()
  const listed = models.map((model) => {
    const made = light.models[model.name]
    if (!made) return model
    const sets = {}
    for (const size of light.sets) sets[size] = made.sets[size].hash
    return { ...model, light: sets }
  })
  write('models.json', JSON.stringify(listed))
  const ids = [...viewer.WORLD_MAPS, 'boss']
  for (const id of ids) {
    const data = viewer.worldMap(id)
    if (!data) throw new Error(`no pude armar el mapa ${id}`)
    write(`world/${id}.json`, JSON.stringify(data))
  }
  // La galeria pide model-viewer en la raiz; three.js va bajo vendor/.
  for (const name of Object.keys(viewer.LIBS)) {
    const dest = name === 'model-viewer.min.js' ? name : `vendor/${name}`
    write(dest, fs.readFileSync(path.join(viewer.VENDOR, name)))
  }
  let lightBytes = 0
  for (const model of models) {
    write(`assets/tripo/${model.name}`, fs.readFileSync(path.join(viewer.MODELS, model.name)))
    if (!light.models[model.name]) continue
    for (const size of light.sets) {
      const bytes = fs.readFileSync(path.join(light.out, String(size), model.name))
      write(`assets/tripo/${size}/${model.name}`, bytes)
      lightBytes += bytes.length
    }
  }
  // Los vecinos dibujados, un WebP por persona.
  const npcArt = path.join(__dirname, '..', 'assets', 'npcs')
  for (const name of fs.readdirSync(npcArt).filter((file) => /^[a-z-]+\.webp$/.test(file))) {
    write(`assets/npcs/${name}`, fs.readFileSync(path.join(npcArt, name)))
  }
  // El arte de la interfaz: el logo y el marco del menu, hechos con Higgsfield, y
  // los iconos de la app (esos en PNG, que es lo que lee iOS).
  const ui = path.join(__dirname, '..', 'assets', 'ui')
  for (const name of fs.readdirSync(ui).filter((file) => /^[a-z0-9-]+\.(?:png|webp)$/.test(file))) {
    write(`assets/ui/${name}`, fs.readFileSync(path.join(ui, name)))
  }
  // Los modelos libres (CC0) de la escenografia: cada pack con sus GLB, la
  // paleta que piden y su licencia.
  const free = path.join(__dirname, '..', 'assets', 'cc0')
  let freeCount = 0
  for (const pack of fs.readdirSync(free, { withFileTypes: true }).filter((e) => e.isDirectory())) {
    const dir = path.join(free, pack.name)
    for (const name of fs.readdirSync(dir)) {
      if (/\.glb$|^License\.txt$|^LICENSE\.txt$/.test(name)) {
        write(`assets/cc0/${pack.name}/${name}`, fs.readFileSync(path.join(dir, name)))
        if (name.endsWith('.glb')) freeCount++
      }
    }
    const textures = path.join(dir, 'Textures')
    if (fs.existsSync(textures)) {
      for (const name of fs.readdirSync(textures).filter((file) => file.endsWith('.png'))) {
        write(
          `assets/cc0/${pack.name}/Textures/${name}`,
          fs.readFileSync(path.join(textures, name))
        )
      }
    }
  }
  write('assets/cc0/README.md', fs.readFileSync(path.join(free, 'README.md')))
  // Los cosmeticos de Blender (lib/cosmeticos.js): la pagina baja cada uno recien
  // cuando alguien lo lleva puesto.
  let lookCount = 0
  for (const name of fs.readdirSync(viewer.COSMETICOS)) {
    if (!viewer.COSMETICOS_FILE.test(name)) continue
    write(`assets/cosmeticos/${name}`, fs.readFileSync(path.join(viewer.COSMETICOS, name)))
    lookCount++
  }
  // Los clips de pelea hechos en Blender: la pagina los baja al salir del pueblo.
  for (const name of fs.readdirSync(viewer.ANIMACIONES)) {
    if (!viewer.ANIMACIONES_FILE.test(name)) continue
    write(`assets/animaciones/${name}`, fs.readFileSync(path.join(viewer.ANIMACIONES, name)))
  }
  // Las plantas pintadas del mapa y del paisaje.
  for (const name of fs.readdirSync(viewer.NATURALEZA)) {
    if (!viewer.NATURALEZA_FILE.test(name)) continue
    write(`assets/naturaleza/${name}`, fs.readFileSync(path.join(viewer.NATURALEZA, name)))
  }
  // Static props made with Spellcast3D (scripts/spellcast3d/import.js), if any.
  let castCount = 0
  if (fs.existsSync(viewer.SPELLCAST3D)) {
    for (const pack of fs.readdirSync(viewer.SPELLCAST3D, { withFileTypes: true })) {
      if (!pack.isDirectory()) continue
      for (const name of fs.readdirSync(path.join(viewer.SPELLCAST3D, pack.name))) {
        if (!viewer.SPELLCAST3D_FILE.test(`${pack.name}/${name}`)) continue
        const file = path.join(viewer.SPELLCAST3D, pack.name, name)
        write(`assets/spellcast3d/${pack.name}/${name}`, fs.readFileSync(file))
        castCount++
      }
    }
  }
  // Las voces de los monstruos (scripts/generar-voces.mjs), si ya se generaron:
  // el manifiesto y sus mp3, con los mismos nombres que sirve el visor. Sin
  // ellas la pagina muestra solo los globos.
  let voiceCount = 0
  const copyVoices = (dir, rel) => {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) copyVoices(path.join(dir, entry.name), name)
      else if (viewer.VOCES_FILE.test(name)) {
        write(`assets/voces/${name}`, fs.readFileSync(path.join(dir, entry.name)))
        if (name.endsWith('.mp3')) voiceCount++
      }
    }
  }
  copyVoices(viewer.VOCES, '')
  // La musica de fondo (scripts/generar-musica.mjs), si ya se genero: el
  // manifiesto y un mp3 por pista. Sin ella la pagina va sin musica.
  if (fs.existsSync(viewer.MUSICA)) {
    for (const name of fs.readdirSync(viewer.MUSICA)) {
      if (viewer.MUSICA_FILE.test(name)) {
        write(`assets/musica/${name}`, fs.readFileSync(path.join(viewer.MUSICA, name)))
      }
    }
  }
  // Los efectos de sonido (scripts/generar-sfx.mjs), si ya se generaron: el
  // manifiesto y un mp3 por efecto. Sin ellos suenan las recetas de sonido.js.
  let sfxCount = 0
  if (fs.existsSync(viewer.SFX)) {
    for (const name of fs.readdirSync(viewer.SFX)) {
      if (!viewer.SFX_FILE.test(name)) continue
      write(`assets/sfx/${name}`, fs.readFileSync(path.join(viewer.SFX, name)))
      if (name.endsWith('.mp3')) sfxCount++
    }
  }
  // Las voces y los retratos de los NPC para la caja de dialogo, si existen.
  const copyNpc = (dir, rel, test, dest) => {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) copyNpc(path.join(dir, entry.name), name, test, dest)
      else if (test.test(name)) {
        write(`${dest}/${name}`, fs.readFileSync(path.join(dir, entry.name)))
      }
    }
  }
  copyNpc(viewer.VOCES_NPC, '', viewer.VOCES_NPC_FILE, 'assets/voces-npc')
  copyNpc(viewer.RETRATOS_NPC, '', viewer.RETRATOS_NPC_FILE, 'assets/retratos-npc')
  // Los retratos del globo (Rosebud), con los nombres que sirve el visor. Sin
  // ellos el globo va sin retrato.
  let faceCount = 0
  if (fs.existsSync(viewer.RETRATOS)) {
    for (const name of fs.readdirSync(viewer.RETRATOS)) {
      if (!viewer.RETRATOS_FILE.test(name)) continue
      write(`assets/retratos/${name}`, fs.readFileSync(path.join(viewer.RETRATOS, name)))
      faceCount++
    }
  }
  // La gente con modelo propio: sin su GLB sale con el cuerpo del heroe. No es un error,
  // assets/tripo no esta en git y otra copia del repo puede no tenerlos.
  const { MODELS } = await import('./tripo-vecinos.mjs')
  const { FILE: gestures } = await import('./tripo-gestos.mjs')
  const absent = [...Object.values(MODELS).map(({ file }) => file), gestures].filter(
    (file) => !models.some((model) => model.name === file)
  )
  if (absent.length) {
    console.warn(
      `AVISO: faltan ${absent.join(', ')} en assets/tripo. El sitio sale igual, con esa gente en el cuerpo del heroe (o sin gestos al hablar).`
    )
  }
  // Lo mismo los enemigos: sin su GLB salen con formas simples.
  const { FOE_BODIES } = await import('./tripo-combate.mjs')
  const foes = [...Object.keys(FOE_BODIES).map((kind) => `foe-${kind}.glb`), 'foes-ligeros.glb']
  const plain = foes.filter((file) => !models.some((model) => model.name === file))
  if (plain.length) {
    console.warn(
      `AVISO: faltan ${plain.join(', ')} en assets/tripo. El sitio sale igual, con esos enemigos de formas simples.`
    )
  }
  if (!models.some((model) => model.name === 'pj-publico.glb')) {
    console.warn(
      'AVISO: falta pj-publico.glb en assets/tripo. El sitio sale igual, con el publico del Coliseo de formas simples.'
    )
  }
  // Sin Jekyll, GitHub Pages sirve cada archivo tal cual.
  write('.nojekyll', '')
  const kb = Math.round(game.bytes / 1024)
  console.log(
    `${out}: el juego (${kb} KB), ${models.length} modelos de Tripo (mas ${Math.round(lightBytes / 1024)} KB de copias livianas), ${freeCount} libres (CC0), ${lookCount} cosmeticos, ${castCount} de Spellcast3D, ${voiceCount} voces, ${sfxCount} efectos, ${faceCount} retratos y ${ids.length} mapas`
  )
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
