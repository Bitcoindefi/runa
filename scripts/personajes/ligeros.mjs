#!/usr/bin/env node
// Figuras quietas y livianas, para cuando son muchas: cada juego en un archivo y con una sola
// textura, asi cada figura cuesta una llamada de dibujo por mas que se repita.
//
//   node scripts/personajes/ligeros.mjs                 despues de hornear
//   node scripts/personajes/ligeros.mjs foes-ligeros    solo ese juego
import fs from 'node:fs'
import path from 'node:path'
import * as THREE from '../../vendor/three/three.core.js'
import { BICHOS } from './bichos.mjs'
import { ENEMIGOS } from './enemigos.mjs'
import { enBlender, juntar, TRIPO } from './quietos.mjs'

// Gira un hueso para que apunte hacia `hacia`, en el espacio de la escena.
function apuntar(nodos, hueso, punta, hacia) {
  const node = nodos.get(hueso)
  const at = (one) => new THREE.Vector3().setFromMatrixPosition(mundo(one))
  const mundo = (one) => new THREE.Matrix4().fromArray(one.getWorldMatrix())
  const padre = new THREE.Quaternion()
  mundo(node.getParentNode()).decompose(new THREE.Vector3(), padre, new THREE.Vector3())
  const va = at(nodos.get(punta)).sub(at(node)).normalize()
  const giro = new THREE.Quaternion().setFromUnitVectors(
    va,
    new THREE.Vector3(...hacia).normalize()
  )
  const local = padre.clone().invert().multiply(giro).multiply(padre)
  node.setRotation(local.multiply(new THREE.Quaternion(...node.getRotation())).toArray())
}

// El que alienta: un brazo o los dos en alto. La izquierda del cuerpo es +x.
const alienta =
  (...lados) =>
  (nodos) => {
    for (const [lado, x, y = 1, z = 0.1] of lados) {
      apuntar(nodos, lado + 'Arm', lado + 'ForeArm', [x, y, z])
      apuntar(nodos, lado + 'ForeArm', lado + 'Hand', [x * 0.35, 1, z * 2])
    }
  }

const JUEGOS = {
  // Los dobles de los enemigos, que la pradera muestra cuando ya hay muchas figuras con
  // esqueleto, sobre todo en los telefonos.
  'foes-ligeros': {
    triangulos: 1400,
    celda: 256,
    figuras: Object.fromEntries(
      [...Object.keys(ENEMIGOS), ...Object.keys(BICHOS)].map((kind) => [
        kind,
        { archivo: `foe-${kind}.glb`, clip: 'Guard', at: 0.2 }
      ])
    )
  },
  // El publico del Coliseo, que se ve de lejos.
  'pj-publico': {
    triangulos: 460,
    celda: 128,
    figuras: Object.fromEntries(
      [
        ['lina', null],
        ['tadeo', null],
        ['ines', alienta(['Left', 0.5], ['Right', -0.5])],
        ['bruno', alienta(['Left', 0.7, 1], ['Right', -0.7, 1])],
        ['sira', alienta(['Left', 0.3], ['Right', -0.6])],
        ['iris', alienta(['Left', 0.4])],
        ['olmo', null],
        ['brom', alienta(['Left', 0.55], ['Right', -0.4])]
      ].map(([quien, acomodar]) => [
        quien,
        { archivo: `pj-${quien}.glb`, clip: 'Idle', at: 0.3, acomodar }
      ])
    )
  }
}

const pedidos = process.argv.slice(2)
for (const nombre of pedidos.length ? pedidos : Object.keys(JUEGOS)) {
  const { figuras, triangulos, celda } = JUEGOS[nombre]
  const salida = path.join(TRIPO, nombre + '.glb')
  const lines = await enBlender('./ligeros.py', await juntar(figuras), () => [
    salida,
    triangulos,
    celda
  ])
  console.log(lines.filter((line) => /: \d+ triangulos/.test(line)).join('\n'))
  console.log(`${salida}: ${Math.round(fs.statSync(salida).size / 1024)} KB`)
}
