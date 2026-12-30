'use strict'

/**
 * Lo que la pagina necesita para dibujar el norte en 3D, sin tocar el juego. Ningun
 * texto del capitulo vive en la pagina: llega por aca.
 */

const { MAPS, CHANNEL, noise } = require('./mapas.js')

/** El nombre del capitulo en el cartel y que toca hacer en cada etapa. */
const TASKS = Object.freeze({
  monte: Object.freeze({
    title: 'el Carancho',
    jaguar: 'hacelo saltar, salite del circulo y golpealo mientras esta mal parado',
    hierro: 'quedate cerca para que te mire a vos: el Carancho le entra por atras',
    lanza: 'parate al lado de un quebracho y salite antes de que clave la pata',
    ave: 'busca a los tres chicos y llevalos a la ramada',
    fuego: 'junta los palitos y la yesca para el Carancho',
    fin: 'el Carancho termino su obra. el camino de vuelta sigue al este'
  }),
  valle: Object.freeze({
    title: 'la vuelta a casa',
    aviso: 'golpea las tres puertas sin que te alumbren los faroles',
    cuesta: 'subi con la caravana y cubrite del viento atras de las pircas',
    agua: 'destapa la acequia, de arriba para abajo',
    siembra: 'lleva el maiz de la carga a los cuatro andenes',
    fin: 'llegaron. el camino de vuelta sigue al oeste, junto al rio'
  })
})

const USES = Object.freeze({
  palos: 'juntar los palitos',
  yesca: 'juntar la yesca',
  dar: 'darselo al Carancho',
  hablar: 'hablar con el Carancho',
  mirar: 'mirar el fuego',
  chicos: 'mirar a los chicos',
  puerta: 'golpear la puerta',
  tapon: 'sacar las piedras',
  maiz: 'tomar el maiz',
  anden: 'sembrar'
})

/** Lo que se puede mirar o escuchar sin que haga falta para seguir. */
const TALK = new Set(['hablar', 'chicos', 'mirar'])

/** Los dos lugares, que no cambian. */
function scene() {
  return { maps: MAPS, channel: CHANNEL, noise }
}

function nearOf(field) {
  if (field.atNotice) return { kind: 'read', text: 'leer de donde viene esto' }
  const what = field.scene.use(field.player)
  if (!what) return null
  const name = typeof what === 'string' ? what : what.kind
  return { kind: TALK.has(name) ? 'talk' : 'use', text: USES[name] }
}

function view(field) {
  const { scene: now, place, time, player } = field
  return {
    ...now.snapshot(time),
    map: 'norte-' + place,
    place,
    time,
    stage: now.stage,
    step: now.step,
    steps: now.steps,
    title: TASKS[place].title,
    task: TASKS[place][now.stage],
    count: now.count,
    carrying: now.carrying,
    rings: now.rings(time),
    near: nearOf(field),
    foe: now.foeReady,
    creature: now.foe ? { ...now.foe } : null,
    wet: place === 'valle' ? now.wet : 0,
    target: now.target(player)
  }
}

module.exports = { TASKS, USES, scene, view }
