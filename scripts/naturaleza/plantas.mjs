#!/usr/bin/env node
// Hace assets/naturaleza/plantas.glb: llama a Blender con plantas.py, le pone a cada vertice
// el color de la pintura que le toca (para las plantas del paisaje, que van todas juntas en
// una malla sin textura) y pasa la textura a WebP. Con `objetos` hace lo mismo con
// objetos.py, lo de los campamentos y la cripta.
//
//   node scripts/naturaleza/plantas.mjs                    pide Blender en ../tools/blender o BLENDER
//   node scripts/naturaleza/plantas.mjs objetos
//   node scripts/naturaleza/plantas.mjs [objetos] <otro.glb>  para probar sin pisar el del juego
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { abrirGltf, RAIZ } from '../personajes/glb.mjs'

const LADO = 1024
const AQUI = path.dirname(fileURLToPath(import.meta.url))
const pedido = process.argv.slice(2)
const CUAL = pedido[0] === 'objetos' ? pedido.shift() : 'plantas'
const SALIDA = pedido[0] || path.join(RAIZ, 'assets', 'naturaleza', CUAL + '.glb')

const blender = process.env.BLENDER || path.join(RAIZ, '..', 'tools', 'blender', 'blender.exe')
const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'plantas-'))
const crudo = path.join(carpeta, 'plantas.glb')
const args = ['-b', '--factory-startup', '-P', path.join(AQUI, CUAL + '.py'), '--', crudo, LADO]
const hecho = spawnSync(blender, args.map(String), { encoding: 'utf8' })
if (!fs.existsSync(crudo)) {
  throw new Error('Blender no hizo el modelo:\n' + hecho.stdout + hecho.stderr)
}

const { io, sharp, extensiones } = abrirGltf()
const { EXTTextureWebP } = extensiones
io.registerExtensions([EXTTextureWebP])
const doc = await io.read(crudo)
const root = doc.getRoot()
const [textura] = root.listTextures()
const { data, info } = await sharp(Buffer.from(textura.getImage()))
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true })

const lineal = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const LINEAL = Float32Array.from({ length: 256 }, (_, k) => lineal(k / 255))
const texel = (u, v) => {
  const x = Math.min(info.width - 1, Math.max(0, Math.floor(u * info.width)))
  const y = Math.min(info.height - 1, Math.max(0, Math.floor(v * info.height)))
  const o = (y * info.width + x) * 3
  return [0, 1, 2].map((k) => LINEAL[data[o + k]])
}

const buffer = root.listBuffers()[0]
let total = 0
for (const mesh of root.listMeshes()) {
  for (const one of mesh.listPrimitives()) {
    const uv = one.getAttribute('TEXCOORD_0')
    const index = one.getIndices()
    const suma = new Float32Array(uv.getCount() * 4)
    for (let t = 0; t < index.getCount(); t += 3) {
      const tri = [0, 1, 2].map((k) => index.getScalar(t + k))
      const at = tri.map((v) => uv.getElement(v, []))
      const medio = [0, 1].map((e) => (at[0][e] + at[1][e] + at[2][e]) / 3)
      // Un poco hacia adentro de la cara: justo en el borde se mezcla la isla de al lado.
      tri.forEach((v, k) => {
        for (const cerca of [0.12, 0.3, 0.5]) {
          const color = texel(...at[k].map((c, e) => c + (medio[e] - c) * cerca))
          color.forEach((c, e) => (suma[v * 4 + e] += c))
          suma[v * 4 + 3]++
        }
      })
    }
    total += index.getCount() / 3
    console.log(`${mesh.getName()}: ${index.getCount() / 3} triangulos`)
    // Los objetos siempre llevan su textura.
    if (CUAL === 'objetos') continue
    const color = new Uint8Array(uv.getCount() * 4)
    for (let v = 0; v < uv.getCount(); v++) {
      for (let e = 0; e < 3; e++) {
        color[v * 4 + e] = Math.round((suma[v * 4 + e] / suma[v * 4 + 3]) * 255)
      }
      color[v * 4 + 3] = 255
    }
    one.setAttribute(
      'COLOR_0',
      doc.createAccessor().setType('VEC4').setArray(color).setNormalized(true).setBuffer(buffer)
    )
  }
}
doc.createExtension(EXTTextureWebP).setRequired(true)
textura
  .setImage(
    await sharp(Buffer.from(textura.getImage())).removeAlpha().webp({ quality: 88 }).toBuffer()
  )
  .setMimeType('image/webp')
fs.mkdirSync(path.dirname(SALIDA), { recursive: true })
await io.write(SALIDA, doc)
fs.rmSync(carpeta, { recursive: true, force: true })
console.log(`${SALIDA}: ${Math.round(fs.statSync(SALIDA).size / 1024)} KB, ${total} triangulos`)
