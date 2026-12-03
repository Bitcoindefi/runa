#!/usr/bin/env node
'use strict'

// Chapter Zero: turn a Tripo Studio GLB into a plain GLB for the ASCII baker.
//
//   node scripts/chapter-zero/decompress-glb.js <in.glb> <out.glb>
//
// Tripo Studio delivers models with EXT_meshopt_compression. The browser
// decodes that itself (three.js MeshoptDecoder), but scripts/glb-to-ascii.py
// reads buffer views directly and needs them uncompressed. This rewrites the
// file with every extension it can read and no compression; the input is left
// untouched.

const { NodeIO } = require('@gltf-transform/core')
const { ALL_EXTENSIONS, EXTMeshoptCompression } = require('@gltf-transform/extensions')
const { MeshoptDecoder } = require('meshoptimizer')

async function main() {
  const [input, output] = process.argv.slice(2)
  if (!input || !output) {
    console.error('usage: decompress-glb.js <in.glb> <out.glb>')
    process.exitCode = 1
    return
  }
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
