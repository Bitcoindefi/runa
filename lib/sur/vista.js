'use strict'

/**
 * Lo que la pagina necesita para dibujar la costa en 3D, sin tocar el juego.
 *
 * `scene()` es el lugar, que no cambia; `view(field)` es el momento: donde esta
 * cada uno, que tan cargado viene un golpe, que haria la E y adonde conviene ir.
 * Ningun texto de aca vive en la pagina: asi lo que se publica no lo lleva
 * (docs/sur.md).
 */

const { WIDTH, HEIGHT, PLACES, ROWS, ASHES, shoreAt, noise } = require('./costa.js')
const { RULES, pieceSpots, vdist } = require('./sinulu.js')

/** Lo que hay que hacer en cada etapa, sin las letras del mapa de la terminal. */
const TASKS = Object.freeze({
  espina: 'atraelo hasta las espinas',
  alesna: 'lleva la horqueta y la alesna larga del fogon a sus pies, mientras duerme',
  picaflor: 'llama al picaflor',
  ojos: 'esquiva el pisoton para que el picaflor le tire a los ojos',
  fuego: 'lleva fuego del fogon a la choza',
  pedazos: 'echa los pedazos al fuego de la choza',
  corazon: 'aguanta los latidos y esquiva las chispas',
  fin: 'fin del relato: volve al bote cuando quieras'
})

/** Desde donde conviene llamarlo: con las espinas en el medio. */
const LURE = Object.freeze({ x: 59, y: 25 })

function scene() {
  return {
    width: WIDTH,
    height: HEIGHT,
    places: PLACES,
    rows: ROWS,
    ashes: ASHES,
    // La orilla y el azar del mapa, para que la costa siga mas alla del borde.
    shoreAt,
    noise
  }
}

function share(n) {
  return Math.min(1, Math.max(0, n))
}

/** Los circulos de golpe, con la carga de 0 a 1. */
function rings(sinulu, time) {
  const list = []
  const { action } = sinulu
  if (action) {
    const charge = share(1 - (action.at - time) / RULES.stompWindup)
    list.push({ x: sinulu.x, y: sinulu.y, radius: RULES.stompRadius, charge })
  }
  const phase = sinulu.sleepPhase(time)
  if (phase === 'remueve' || phase === 'patea') {
    const at = (time - sinulu.sleepFrom) % (RULES.sleep + RULES.stir)
    const charge = share((at - RULES.sleep + 1) / RULES.stir)
    list.push({ x: sinulu.x, y: sinulu.y, radius: RULES.kickRadius, charge })
  }
  if (sinulu.stage === 'corazon') {
    const left = sinulu.nextBeat - time
    if (left <= RULES.beatWarn) {
      const { x, y } = PLACES.hut
      list.push({ x, y, radius: 9, charge: share(1 - left / RULES.beatWarn) })
    }
  }
  return list
}

/** Que haria la E aca, con las mismas cuentas que CostaSur.interact y Sinulu.act. */
function near(field) {
  const { sinulu, player, time } = field
  const { x, y } = player
  const { stage } = sinulu
  if (vdist(x, y, PLACES.notice.x, PLACES.notice.y) <= 5) {
    return { kind: 'read', text: 'leer de donde viene este relato' }
  }
  const feet = vdist(x, y, sinulu.x, sinulu.y) <= RULES.reach
  const fire = vdist(x, y, PLACES.fire.x, PLACES.fire.y) <= 5
  const woman = !!sinulu.womanNear(x, y)
  const use = (text) => ({ kind: 'use', text })
  if (stage === 'alesna' && !sinulu.walkTo) {
    const fork = sinulu.placed.length === 0
    const next = fork ? 'horqueta' : 'alesna'
    if (fire && sinulu.carrying !== next) {
      return use(fork ? 'tomar la horqueta' : 'tomar la alesna larga')
    }
    if (feet && sinulu.carrying === next) {
      if (sinulu.sleepPhase(time) !== 'duerme') return use('esperar a que duerma')
      return use(fork ? 'dar la horqueta' : 'dar la alesna larga')
    }
    if (feet && !woman) return use('mirar la herida')
  }
  if (stage === 'picaflor' && sinulu.shotAt === null && (feet || woman)) {
    return use('llamar al picaflor')
  }
  if (stage === 'fuego' && !sinulu.walkTo && sinulu.burning === null) {
    if (fire && sinulu.carrying !== 'fuego') return use('tomar un palo encendido')
    const hut = vdist(x, y, PLACES.hut.x, PLACES.hut.y) <= 13
    if (hut || feet) {
      return use(sinulu.carrying === 'fuego' ? 'prender la choza' : 'mirar la choza')
    }
  }
  if (woman) return { kind: 'talk', text: 'hablar' }
  if (sinulu.done && pieceSpots().some((spot) => vdist(spot.x, spot.y, x, y) <= 4)) {
    return use('mirar la piedra')
  }
  return null
}

/** Adonde ir ahora, para la marca en el suelo. null si toca esperar o esquivar. */
function target(sinulu) {
  const feet = { x: sinulu.x, y: sinulu.y }
  switch (sinulu.stage) {
    case 'espina':
      return { ...LURE }
    case 'alesna': {
      if (sinulu.walkTo) return null
      const next = sinulu.placed.length === 0 ? 'horqueta' : 'alesna'
      return sinulu.carrying === next ? feet : { ...PLACES.fire }
    }
    case 'picaflor':
      return sinulu.shotAt === null ? feet : null
    case 'fuego':
      if (sinulu.walkTo || sinulu.burning !== null) return null
      // Hasta la puerta: adentro de la choza no se entra.
      return sinulu.carrying === 'fuego' ? { ...PLACES.feet } : { ...PLACES.fire }
    case 'pedazos':
      return sinulu.carrying === 'pedazo' ? { ...PLACES.feet } : null
    case 'fin':
      return { ...PLACES.boat }
    default:
      return null
  }
}

function hut(sinulu) {
  if (sinulu.stage === 'fin') return 'ceniza'
  if (sinulu.stage === 'corazon') return 'brasas'
  if (sinulu.stage === 'pedazos') return 'fuego'
  return sinulu.stage === 'fuego' && sinulu.burning !== null ? 'arde' : 'entera'
}

/** Lo que tiene clavado en el pie: cada etapa suma sobre la anterior. */
function wound(sinulu) {
  if (sinulu.stage === 'espina') return null
  if (sinulu.stage !== 'alesna') return 'alesna'
  return sinulu.placed.length ? 'horqueta' : 'espina'
}

function view(field) {
  const { sinulu, time } = field
  const { marks, ...snap } = sinulu.snapshot(time)
  return {
    ...snap,
    time,
    title: 'Sinulu',
    task: TASKS[snap.stage],
    // El renglon chico: cuantos ojos o pedazos faltan.
    count:
      snap.stage === 'pedazos'
        ? { done: RULES.pieces - snap.left, of: RULES.pieces }
        : snap.stage === 'ojos'
          ? { done: snap.eyes, of: 2 }
          : snap.stage === 'corazon'
            ? { done: sinulu.beat, of: RULES.beats }
            : null,
    // Flechados: uno o los dos en 'ojos', y ciego desde entonces.
    blind: snap.stage === 'ojos' ? snap.eyes : snap.stage === 'fuego' ? 2 : 0,
    wound: wound(sinulu),
    hut: hut(sinulu),
    beat: snap.stage === 'corazon' ? sinulu.beat : 0,
    rings: rings(sinulu, time),
    sparks: sinulu.sparks.map(({ x, y }) => ({ x, y })),
    // Cual lleva cada una: el dibujo lo pone sobre su cabeza.
    women: sinulu.women.map(({ id, x, y, load }) => ({ id, x, y, load })),
    pieces: snap.pieces.map(({ id, x, y, state, wakeAt }) => ({
      id,
      x,
      y,
      state,
      // De 0 a 1 en los ultimos cien ticks antes de levantarse.
      waking: state === 'suelo' ? share(1 - (wakeAt - time) / 100) : 0
    })),
    stones: snap.stage === 'fin' ? pieceSpots() : [],
    near: near(field),
    // Un hombre de piedra chico al alcance de un golpe.
    foe: sinulu.pieces
      ? snap.stage === 'pedazos' &&
        sinulu.pieces.some(
          (one) =>
            one.state === 'de pie' && vdist(one.x, one.y, field.player.x, field.player.y) <= 4
        )
      : false,
    target: target(sinulu)
  }
}

module.exports = { TASKS, scene, view }
