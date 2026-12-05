'use strict'

// Las palabras que el chat escrito tapa con asteriscos (lib/chat.js mask).
//
// Van en minusculas y sin tildes: el texto se compara ya plegado (sin tildes,
// sin mayusculas y con los numeros que se usan como letras pasados a letra,
// como 4 por a o 0 por o). Cada letra acepta repetirse (puuuta) y un punto,
// guion o guion bajo en el medio (p.u.t.a). Una palabra suelta tapa solo esa
// palabra entera; con un * al final tapa todo lo que empiece asi (fuck* tapa
// fucking). Para sumar una, se agrega a su lista y listo.

/** Castellano, con lo del Rio de la Plata, Espana y Mexico. */
const ES = [
  'puta*',
  'puto*',
  'hdp',
  'hijueputa*',
  'mierd*',
  'pelotud*',
  'gilipoll*',
  'cabron*',
  'maricon*',
  'marica',
  'mogolic*',
  'culiad*',
  'culiao*',
  'verga*',
  'pendej*',
  'conchetumadre',
  'ctm',
  'malparid*',
  'chingad*',
  'sudaca*',
  'imbecil*'
]

/** Ingles. */
const EN = [
  'fuck*',
  'motherfuck*',
  'fck',
  'fuk',
  'shit*',
  'bullshit*',
  'bitch*',
  'cunt*',
  'asshole*',
  'dickhead*',
  'fag',
  'fags',
  'faggot*',
  'nigger*',
  'nigga*',
  'retard*',
  'whore*',
  'slut*',
  'bastard*',
  'kys',
  'stfu'
]

module.exports = { ES, EN, WORDS: Object.freeze([...ES, ...EN]) }
