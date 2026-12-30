'use strict'

/**
 * De donde sale cada lugar del capitulo del norte, y que le puso el juego.
 *
 * Son dos lugares de dos pueblos distintos y no se mezclan: el monte (relato
 * pilaga) y el valle (historia de los pueblos calchaquies). Lo que dice la fuente
 * esta en `tells`; lo que inventa el juego, en `added`. La pantalla de fuentes
 * (index.js `page`) sale de estas listas: una frase que no entra en ninguna de las
 * dos no va.
 */

const STORIES = Object.freeze({
  monte: Object.freeze({
    title: 'el monte: el Carancho',
    head: 'pueblo pilaga, Formosa: Qaqadelachigi, el Carancho, que libra a la gente',
    sources: Object.freeze([
      'fuente: Anatilde Idoyaga Molina, Universidad de Costa Rica, 1989',
      'el fuego: Alfred Metraux, 1946, relato del pueblo qom'
    ]),
    links: Object.freeze([
      'https://archivo.revistas.ucr.ac.cr//index.php/filyling/article/download/19335/19366',
      'https://www.tota.world/article/3569'
    ]),
    today: 'los pilagas viven hoy en Formosa y casi todos hablan su lengua',
    tellsTitle: 'lo que cuenta la fuente (te adelanta el final)',
    tells: Object.freeze([
      'el Carancho salva a la gente de seres terribles, uno por uno',
      'entre ellos, un jaguar asesino, Frente de hierro y Pata de lanza',
      'y un ave que devoraba chicos',
      'trajo el fuego, las plantas que se cultivan y como sembrarlas',
      'para el fuego hizo girar un palito sobre otro, con yesca de caraguata',
      'cuando termino su obra se fue al cielo, para no volver'
    ]),
    added: Object.freeze([
      'el heroe, que ayuda: en el relato el Carancho no necesita a ningun forastero',
      'como se ven y como cae cada uno: la fuente los nombra pero no cuenta las peleas',
      'que el Carancho se vea siempre como pajaro',
      'los tres chicos, la ramada y todo lo que se dice',
      'dejamos afuera a otros dos seres de la lista: uno todavia se nombra con cuidado'
    ])
  }),
  valle: Object.freeze({
    title: 'el valle: la vuelta a casa',
    head: 'valles Calchaquies: los pueblos que volvieron a su tierra',
    sources: Object.freeze(['fuente: Lorena Rodriguez, revista Chungara, 2017']),
    links: Object.freeze(['https://www.chungara.cl/Vols/2017/49-4/07-RODRIGUEZ.pdf']),
    today: 'los pueblos diaguitas y calchaquies viven hoy en esos valles',
    tellsTitle: 'lo que cuenta la fuente',
    tells: Object.freeze([
      'tras las guerras calchaquies, a la gente la sacaron del valle por la fuerza',
      'a Colalao, Tolombon y Amaicha los llevaron al llano de Tucuman',
      'se escapaban de vuelta: decian que pasaban hambre y que los maltrataban',
      'en 1684 un informe se queja de que sembraban otra vez en sus tierras',
      'en 1685 el cacique Cristobal Cavanam pidio que se las devolvieran',
      'terminaron viviendo en los dos lados: en el llano y en el valle'
    ]),
    added: Object.freeze([
      'las personas de esta caravana: ninguna existio',
      'la noche, la guardia con faroles y el viento del cerro',
      'la acequia tapada, los andenes, el maiz y la llama',
      'el pueblo de piedra es un dibujo del juego, no un lugar real'
    ])
  })
})

module.exports = { STORIES }
