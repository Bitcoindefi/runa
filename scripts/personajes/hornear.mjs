#!/usr/bin/env node
// Hornea los personajes propios: toma los modelos con esqueleto que exporta Tripo Studio
// y escribe assets/tripo/pj-<nombre>.glb, listos para la pagina, con los clips del heroe
// ya pasados a su cuerpo. Que hace y como sumar uno: README.md, al lado.
//
//   node scripts/personajes/hornear.mjs                 todos los de elenco.mjs
//   node scripts/personajes/hornear.mjs yara nym        solo esos
//   node scripts/personajes/hornear.mjs --piezas yara   lista sus piezas y no escribe
//     --originales <carpeta>   o RUNA_PERSONAJES; por defecto ../modelos-tripo/originales
//     --salida <carpeta>       por defecto assets/tripo
//     --gestos <archivo>       o RUNA_GESTOS; por defecto
//                              ../modelos-tripo/animaciones/opengame-mixamo.glb
//   node scripts/personajes/hornear.mjs --heroe         los gestos del cuerpo del heroe
import fs from 'node:fs'
import path from 'node:path'
import * as THREE from '../../vendor/three/three.core.js'
import { CRAFTS, STYLES } from '../tripo-golpes.mjs'
import { ELENCO } from './elenco.mjs'
import { pintar } from './color.mjs'
import { abrirGltf, CUERPO, escribir, leer, RAIZ } from './glb.mjs'
import * as mallas from './malla.mjs'
import { AGARRE, forjar } from './forja.mjs'
import { DEL_HEROE, GESTOS } from './gestos.mjs'
import { gesto, leerFuente, leerHeroe, pasar, preparar } from './pase.mjs'

const argv = process.argv.slice(2)
const flag = (name) => {
  const at = argv.indexOf('--' + name)
  return at >= 0 && argv.splice(at, 1).length > 0
}
const option = (name, fallback) => {
  const at = argv.indexOf('--' + name)
  return path.resolve(at < 0 ? fallback : argv.splice(at, 2)[1])
}
const listar = flag('piezas')
const delHeroe = flag('heroe')
const ORIGINALES = option(
  'originales',
  process.env.RUNA_PERSONAJES || path.join(RAIZ, '..', 'modelos-tripo', 'originales')
)
const COLECCION = option(
  'gestos',
  process.env.RUNA_GESTOS ||
    path.join(RAIZ, '..', 'modelos-tripo', 'animaciones', 'opengame-mixamo.glb')
)
const SALIDA = option('salida', path.join(RAIZ, 'assets', 'tripo'))

/** Un metro de alto sin la cresta, parado en y = 0 y centrado en la cadera. */
function normalizar({ malla, huesos }, cresta = 0) {
  const de = (test) =>
    malla.p.filter((_, i) => [...malla.pesos[i]].some(([name, w]) => w > 0.5 && test(name)))
  const piso = Math.min(...de((name) => /Foot|Toe/.test(name)).map((p) => p.y))
  const alto = (Math.max(...de((name) => name === 'Head').map((p) => p.y)) - piso) * (1 - cresta)
  const { x, z } = huesos.get('Hips').p
  const origen = new THREE.Vector3(x, piso, z)
  for (const p of [...malla.p, ...Array.from(huesos.values(), (one) => one.p)]) {
    p.sub(origen).divideScalar(alto)
  }
}

// Los clips que le pide la pagina: los pasos y, si pelea, todo lo que el Fighter de
// tripo-golpes.mjs puede pedir con el arma de su oficio.
function clipsDe(oficio) {
  const pasos = ['Idle', 'Walk', 'Run']
  if (!oficio) return pasos
  const { guard, blows } = STYLES[CRAFTS[oficio]]
  return [...pasos, guard, ...blows, 'Block', 'Hit', 'Fall', 'Cheer']
}

async function hornear({ io, sharp }, { heroe, fuente }, nombre, fila) {
  const file = path.join(ORIGINALES, fila.original + '.glb')
  const doc = await io.read(file)
  const mesh = doc.getRoot().listMeshes()[0].getName()
  const id = fila.tripo || 'opengame_' + fila.opengame
  if (!mesh.includes(id)) throw new Error(`${file} es ${mesh}, no el modelo ${id}`)
  const modelo = leer(doc)
  const { malla, huesos } = modelo
  if (!malla) throw new Error(file + ' no trae esqueleto: hay que exportarlo con rig')
  normalizar(modelo, fila.cresta)
  let piezas = mallas.separar(malla)
  if (listar) return mostrar(piezas)
  if (fila.tinte) await pintar({ doc, malla, sharp }, fila.tinte)

  if (fila.vara) {
    mallas.sacarVara(malla, fila.vara)
    piezas = mallas.separar(malla)
  }
  let arma = fila.arma
  if (arma && arma.espada) {
    const caja = await forjar({ doc, malla, sharp }, arma.espada)
    arma = { ...arma, agarre: AGARRE, suelta: [{ dentro: caja }] }
    piezas = mallas.separar(malla)
  }
  for (const side of ['Left', 'Right']) {
    const agarra = arma && arma.mano === side
    mallas.cerrarMano(
      malla,
      huesos,
      side,
      !agarra ? 'suelta' : arma.suelta && !arma.puno && 'cerrada'
    )
  }
  // Los dedos ya se movieron, pero ninguna de estas piezas es una mano.
  if (fila.fuera) mallas.sacar(malla, mallas.elegir(piezas, fila.fuera))
  piezas = mallas.separar(malla)
  for (const [hueso, cajas] of Object.entries(fila.fijas || {})) {
    mallas.atar(malla, mallas.elegir(piezas, cajas), hueso)
  }
  for (const [side, cajas] of Object.entries(fila.escudo || {})) {
    mallas.colgarEscudo(malla, mallas.elegir(piezas, cajas), huesos, side)
  }
  piezas = mallas.separar(malla)
  let medida = null
  if (arma) {
    if (arma.suelta) mallas.ponerEnMano(malla, mallas.elegir(piezas, arma.suelta), huesos, arma)
    piezas = mallas.separar(malla)
    // La que vino en el puno: lo que va atado entero a esa mano.
    const held = piezas.filter(
      ({ list, pesos }) => (pesos.get(arma.mano + 'Hand') || 0) > list.length * 0.99
    )
    medida = mallas.medirArma(malla, held, huesos, arma.mano)
  }
  piezas = mallas.separar(malla)
  // Los de OpenGame ya vienen con los pesos bien puestos.
  if (!fila.opengame) {
    mallas.fijarCabeza(malla, huesos)
    mallas.soltarBrazos(malla, piezas, huesos, fila.gordo)
    const listos = new Set([
      ...(fila.pies ? mallas.asentarPies(malla, huesos) : []),
      ...(fila.capa ? mallas.colgarCapa(malla, piezas, huesos, fila.capa) : [])
    ])
    mallas.igualarCapas(malla, piezas, huesos, fila.tunica, listos)
    mallas.endurecer(malla, piezas, 0.12)
  }

  const cuerpo = preparar(heroe, modelo, { arma: medida, tunica: fila.tunica })
  const clips = clipsDe(fila.oficio).map((name) => pasar(heroe, cuerpo, name))
  // La mano libre es la derecha en la original: con el arma ahi, va dado vuelta.
  const libre = preparar(fuente, modelo, { arma: medida, tunica: fila.tunica })
  const ocupados = [arma && arma.mano, ...Object.keys(fila.escudo || {})].filter(Boolean)
  for (const [name, one] of Object.entries(GESTOS)) {
    clips.push(gesto(fuente, libre, name, one, { ocupados }))
  }
  const veloz = (name) => Number(clips.find((clip) => clip.nombre === name).velocidad.toFixed(3))
  const extras = {
    runa: {
      version: 1,
      paso: veloz('Walk'),
      carrera: veloz('Run'),
      arma: arma ? arma.mano.toLowerCase() : null
    }
  }
  escribir({ doc, huesos, malla, clips, extras })
  const bytes = await io.writeBinary(doc)
  const out = path.join(SALIDA, `pj-${nombre}.glb`)
  fs.mkdirSync(SALIDA, { recursive: true })
  fs.writeFileSync(out, bytes)
  console.log(
    `${out}: ${Math.round(bytes.byteLength / 1024)} KB, ${malla.tri.length / 3} triangulos`,
    JSON.stringify(extras.runa)
  )
}

// Los del cuerpo del heroe van aparte y sin malla: sus clips se atan por el nombre de los
// huesos. La pagina no mueve el brazo que lleva algo.
async function hornearHeroe({ io, Document }, anim, fuente) {
  const cuerpo = preparar(fuente, anim)
  const reposo = (name) => anim.huesos.get(name).q
  const doc = new Document()
  const buffer = doc.createBuffer()
  const scene = doc.createScene('gestos')
  const nodes = new Map()
  for (const [name, one] of Object.entries(GESTOS)) {
    const { tiempos, giros } = gesto(fuente, cuerpo, name, one, { reposo })
    const clip = doc.createAnimation(name)
    const input = doc.createAccessor().setType('SCALAR').setArray(tiempos).setBuffer(buffer)
    for (const [hueso, turns] of giros) {
      if (!nodes.has(hueso)) {
        nodes.set(hueso, doc.createNode(hueso))
        scene.addChild(nodes.get(hueso))
      }
      const short = Int16Array.from(turns, (v) => Math.round(v * 32767))
      const output = doc.createAccessor().setType('VEC4').setArray(short).setNormalized(true)
      const sampler = doc
        .createAnimationSampler()
        .setInput(input)
        .setOutput(output.setBuffer(buffer))
      const channel = doc.createAnimationChannel().setTargetNode(nodes.get(hueso))
      clip.addSampler(sampler).addChannel(channel.setTargetPath('rotation').setSampler(sampler))
    }
  }
  const out = path.join(SALIDA, DEL_HEROE)
  fs.mkdirSync(SALIDA, { recursive: true })
  const bytes = await io.writeBinary(doc)
  fs.writeFileSync(out, bytes)
  console.log(`${out}: ${Math.round(bytes.byteLength / 1024)} KB, ${Object.keys(GESTOS).join(' ')}`)
}

function mostrar(piezas) {
  const f = (v) =>
    '[' +
    v
      .toArray()
      .map((n) => n.toFixed(2))
      .join(', ') +
    ']'
  for (const { list, caja, pesos } of piezas) {
    const who = [...pesos].sort((a, b) => b[1] - a[1]).slice(0, 3)
    const bones = who.map(([name, w]) => `${name} ${Math.round((100 * w) / list.length)}%`)
    console.log(
      `${String(list.length).padStart(5)}  [${f(caja.min)}, ${f(caja.max)}]  ${bones.join(', ')}`
    )
  }
}

try {
  const tools = abrirGltf()
  const { io } = tools
  const abrir = async (file) => leer(await io.read(path.join(RAIZ, 'assets', file)))
  let de = {}
  if (!listar) {
    const anim = await abrir('tripo/heroe-anim.glb')
    const names = Object.values(GESTOS).map((one) => one.de)
    const fuente = leerFuente(leer(await io.read(COLECCION)), names)
    de = { heroe: leerHeroe(anim, await abrir('animaciones/heroe-pelea.glb')), fuente }
    if (delHeroe || !argv.length) await hornearHeroe(tools, anim, fuente)
  }
  for (const nombre of argv.length || delHeroe ? argv : Object.keys(ELENCO)) {
    if (!ELENCO[nombre]) throw new Error(`${nombre} no esta en elenco.mjs`)
    await hornear(tools, de, nombre, ELENCO[nombre])
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
