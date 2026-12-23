#!/usr/bin/env node
'use strict'

// Achica el GLB de los clips de pelea que escribe scripts/blender/animar_heroe.py
// y lo deja en assets/animaciones/heroe-pelea.glb: solo huesos y movimientos, sin
// la malla de Tripo. La pagina suma esos clips a los del heroe por el nombre de los
// huesos (scripts/tripo-golpes.mjs).
//
//   blender -b --python scripts/blender/animar_heroe.py -- assets/tripo/heroe-anim.glb out/pelea.glb
//   node scripts/blender/pelea-ligera.js out/pelea.glb
//
// Usa gltf-transform, que vive fuera del repo como en scripts/glb-ligero.js
// (../tools/gltf o RUNA_GLTF_TOOLS). Que hace:
//
//   saca los canales quietos   si un hueso no se mueve de su reposo en ningun clip
//   resample                   saca los cuadros que la interpolacion ya da
//   giros en enteros           16 bits normalizados: glTF los trae de fabrica y
//                              three.js los lee solo
//   sin piel ni extras         la malla y sus pesos ya estan en heroe-anim.glb

const fs = require('fs')
const path = require('path')
const { createRequire } = require('module')

const root = path.resolve(__dirname, '..', '..')
const TOOLS = path.resolve(process.env.RUNA_GLTF_TOOLS || path.join(root, '..', 'tools', 'gltf'))
const load = createRequire(path.join(TOOLS, 'package.json'))
const { NodeIO } = load('@gltf-transform/core')
const { resample, prune, dedup } = load('@gltf-transform/functions')

// Medio decimo de grado: no se ve y saca mas de la mitad de los cuadros.
const TOLERANCE = 1e-3

const [source, target = path.join(root, 'assets', 'animaciones', 'heroe-pelea.glb')] =
  process.argv.slice(2)
if (!source) {
  console.error('uso: node scripts/blender/pelea-ligera.js <crudo.glb> [salida.glb]')
  process.exit(1)
}

async function main() {
  const io = new NodeIO()
  const doc = await io.read(source)
  const gltf = doc.getRoot()
  // La traslacion que mueve el cuerpo es la de la cadera; el resto son giros.
  for (const clip of gltf.listAnimations()) {
    for (const channel of clip.listChannels()) {
      const kind = channel.getTargetPath()
      const bone = channel.getTargetNode().getName()
      if (kind === 'rotation' || (kind === 'translation' && bone === 'Hips')) continue
      channel.dispose()
    }
  }
  for (const node of gltf.listNodes()) node.setSkin(null)
  for (const skin of gltf.listSkins()) skin.dispose()
  // Blender cuenta desde el cuadro 1: cada clip arranca en 0, y asi el impacto cae en
  // el segundo que dice golpes_heroe.py.
  const inputs = new Set()
  for (const clip of gltf.listAnimations()) {
    for (const sampler of clip.listSamplers()) inputs.add(sampler.getInput())
  }
  for (const input of inputs) {
    const times = input.getArray()
    const start = times[0]
    input.setArray(Float32Array.from(times, (t) => Math.max(0, t - start)))
  }
  await doc.transform(resample({ tolerance: TOLERANCE }))
  for (const clip of gltf.listAnimations()) {
    for (const channel of clip.listChannels()) {
      if (channel.getTargetPath() !== 'rotation') continue
      const output = channel.getSampler().getOutput()
      const values = output.getArray()
      if (values instanceof Int16Array) continue
      output.setArray(Int16Array.from(values, (v) => Math.round(v * 32767))).setNormalized(true)
    }
  }
  await doc.transform(dedup(), prune({ keepLeaves: true, keepExtras: false }))
  fs.mkdirSync(path.dirname(target), { recursive: true })
  await io.write(target, doc)
  const clips = gltf.listAnimations().map((clip) => {
    const ends = clip.listSamplers().map((s) => s.getInput().getMax([])[0])
    return `${clip.getName()} ${Math.max(...ends).toFixed(3)} (${clip.listChannels().length})`
  })
  console.log(clips.join('\n'))
  console.log(
    `${path.relative(root, target)}: ${fs.statSync(source).size} -> ${fs.statSync(target).size} bytes, ` +
      `${gltf.listNodes().length} nodos, ${gltf.listMeshes().length} mallas`
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
