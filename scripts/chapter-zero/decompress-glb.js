#!/usr/bin/env node
'use strict'

// Chapter Zero: turn a Tripo Studio GLB into a plain GLB before it goes into
// assets/tripo.
//
//   node scripts/chapter-zero/decompress-glb.js <in.glb> <out.glb>
//
// Tripo Studio delivers models with EXT_meshopt_compression. The 2.5D page has
// no meshopt (or draco) decoder on purpose, and scripts/glb-ligero.js and
// scripts/glb-to-ascii.py read plain buffers too, so every Studio download is
// decompressed here once, on import. That is why the page does not load
// three.js's MeshoptDecoder: nothing it serves is compressed.
//
// gltf-transform and meshoptimizer live outside the repo, in ../tools/gltf (or
// RUNA_GLTF_TOOLS), the same install scripts/glb-ligero.js uses.

const path = require('path')
const { createRequire } = require('module')

const root = path.join(__dirname, '..', '..')
const TOOLS = path.resolve(process.env.RUNA_GLTF_TOOLS || path.join(root, '..', 'tools', 'gltf'))

async function main() {
  const [input, output] = process.argv.slice(2)
  if (!input || !output) {
    console.error('usage: decompress-glb.js <in.glb> <out.glb>')
    process.exitCode = 1
    return
  }
  const load = createRequire(path.join(TOOLS, 'package.json'))
  const { NodeIO } = load('@gltf-transform/core')
  const { ALL_EXTENSIONS, EXTMeshoptCompression } = load('@gltf-transform/extensions')
  const { MeshoptDecoder } = load('meshoptimizer')
  await MeshoptDecoder.ready
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  const document = await io.read(input)
  for (const extension of document.getRoot().listExtensionsUsed()) {
    if (extension instanceof EXTMeshoptCompression) extension.dispose()
  }
  await io.write(output, document)
  console.error(`${output}: uncompressed`)
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
