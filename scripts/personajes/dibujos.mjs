#!/usr/bin/env node
// El dibujo de cada vecino, assets/npcs/<id>.webp: su propio cuerpo ya horneado, quieto y de
// frente. Se ve mientras carga el modelo y en los equipos que no dan para los modelos. Estos
// si van a git.
//
//   node scripts/personajes/dibujos.mjs            todos, despues de hornear
//   node scripts/personajes/dibujos.mjs alma odo   solo esos
import path from 'node:path'
import { MODELS, PICTURE_PX } from '../tripo-vecinos.mjs'
import { abrirGltf, RAIZ } from './glb.mjs'
import { enBlender, juntar } from './quietos.mjs'

const SALIDA = path.join(RAIZ, 'assets', 'npcs')
const LADO = 480

// Lo que no es transparente, con el cuerpo siempre en el medio: la pagina lo para por ahi.
async function recortar(sharp, file) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  let [ancho, arriba, abajo] = [0, info.height, 0]
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] < 8) continue
      ancho = Math.max(ancho, Math.abs(x - LADO / 2) + 1)
      arriba = Math.min(arriba, y)
      abajo = Math.max(abajo, y)
    }
  }
  const left = Math.max(0, LADO / 2 - ancho)
  return { left, top: arriba, width: LADO - 2 * left, height: abajo - arriba + 1 }
}

const { sharp } = abrirGltf()
const pedidos = process.argv.slice(2)
const figuras = Object.fromEntries(
  (pedidos.length ? pedidos : Object.keys(MODELS)).map((id) => [
    id,
    { archivo: MODELS[id].file, clip: 'Idle', at: 0 }
  ])
)
let bytes = 0
const hacer = async (temp) => {
  for (const id of Object.keys(figuras)) {
    // Blender lo hace al doble: achicado, el borde y los brillos quedan limpios.
    const file = await sharp(path.join(temp, id + '.png'))
      .resize(LADO, LADO)
      .png()
      .toBuffer()
    const salida = path.join(SALIDA, id + '.webp')
    const { size } = await sharp(file)
      .extract(await recortar(sharp, file))
      .webp({ quality: 86, alphaQuality: 90 })
      .toFile(salida)
    bytes += size
  }
}
await enBlender(
  './dibujos.py',
  await juntar(figuras),
  (temp) => [temp, PICTURE_PX * 2, LADO * 2],
  hacer
)
console.log(`${Object.keys(figuras).length} dibujos en ${SALIDA}: ${Math.round(bytes / 1024)} KB`)
