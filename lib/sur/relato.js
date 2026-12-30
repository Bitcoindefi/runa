'use strict'

/**
 * De donde sale el capitulo del sur, y que le puso el juego.
 *
 * Todo lo que se cuenta como relato yagan esta en `TALE`, con su fuente. Lo que
 * inventa el juego esta en `ADDED`. La pantalla de fuentes (index.js `page`) sale
 * de estas dos listas: si una frase del capitulo no se puede poner en una de las
 * dos, no va.
 */

const SOURCE = Object.freeze({
  people: 'yagan',
  place: 'Tierra del Fuego',
  tale: 'el viejo Sinulu, el hombre de piedra',
  record: 'Robert Lehmann-Nitsche, Museo de La Plata, 1937, sobre lo que recogio Martin Gusinde',
  url: 'https://publicaciones.fcnym.unlp.edu.ar/rmlp/article/view/1512/690'
})

/** Lo que dice la fuente, en el orden en que lo cuenta. */
const TALE = Object.freeze([
  'se formo de una figura de piedra con la que jugaban los chicos',
  'mata a los maridos y junta a las mujeres en su choza',
  'arranca arboles enteros para comerse los hongos de las ramas',
  'todo de piedra: solo las plantas de los pies son como las de la gente',
  'pisa una espina y las mujeres le agrandan la herida con alesnas',
  'dormido, le calzan el pie en una horqueta y le clavan una alesna larga',
  'el picaflor le flecha la otra planta y despues los dos ojos',
  'le queman la choza y revienta; cada pedazo podia ser otro hombre de piedra',
  'el picaflor manda a las mujeres a tirar los pedazos al fuego',
  'muere del todo cuando revienta el corazon',
  'las piedras de boleadora son los pedazos que volaron lejos'
])

/** Lo que agrega el juego para que se pueda jugar. */
const ADDED = Object.freeze([
  'el heroe, que llega en bote y ayuda: en el relato no hay ningun forastero',
  'los golpes, los tiempos y las chispas de la pelea',
  'el fogon aparte: en el relato las mujeres viven en la choza de Sinulu',
  'las palabras de las mujeres, que no estan en la fuente'
])

module.exports = { SOURCE, TALE, ADDED }
