'use strict'

/**
 * runa: los cuerpos del heroe, los que se eligen al empezar.
 *
 * Datos puros, como lib/cosmeticos.js: van en todos los builds. El cuerpo es solo como se
 * ve el heroe. No cambia el combate, no cuesta nada y se puede cambiar cuando se quiera.
 *
 * Un cuerpo viaja y se guarda como un texto corto: `<cuerpo>.<ropa>.<pelo>.<piel>`, con
 * vacio donde va el color propio y sin los puntos que sobran. 'viajero' es el de siempre y
 * 'arquera..negro' la arquera de pelo negro. Lo que no este en estas listas se descarta
 * (validarCuerpo): un peer no puede mandar colores ni archivos, solo nombrar algo de aca.
 *
 * Los modelos salen de scripts/personajes/heroes.mjs y los dibuja scripts/tripo-heroes.js.
 */

/** Las partes que se pueden pintar, en el orden en que van en el texto. */
const PARTES = Object.freeze(['ropa', 'pelo', 'piel'])

const NOMBRES = Object.freeze({
  ropa: Object.freeze({ es: 'Ropa', en: 'Clothes' }),
  pelo: Object.freeze({ es: 'Pelo', en: 'Hair' }),
  piel: Object.freeze({ es: 'Piel', en: 'Skin' })
})

// `alto` en metros, sin contar un rodete; `partes`, las que ese modelo tiene a la vista;
// `base`, los colores con los que viene cuando no son los del modelo.
const CUERPOS = Object.freeze(
  [
    {
      id: 'viajero',
      alto: 2.02,
      nombre: { es: 'Viajero', en: 'Traveller' },
      nota: { es: 'Cuero, hombreras y mucho camino', en: 'Leather, pauldrons and a long road' },
      partes: PARTES
    },
    {
      id: 'arquera',
      alto: 1.94,
      nombre: { es: 'Arquera', en: 'Archer' },
      nota: { es: 'Del bosque, con el carcaj lleno', en: 'From the woods, with a full quiver' },
      partes: PARTES
    },
    {
      id: 'barbaro',
      alto: 2.08,
      nombre: { es: 'Barbaro', en: 'Barbarian' },
      nota: { es: 'Hombreras con puas y pocas palabras', en: 'Spiked pauldrons and few words' },
      partes: PARTES
    },
    {
      id: 'forjadora',
      alto: 1.9,
      nombre: { es: 'Forjadora', en: 'Smith' },
      nota: { es: 'Trenzas, guantes y brazo firme', en: 'Braids, gloves and a steady arm' },
      partes: PARTES,
      base: { ropa: 'azul', pelo: 'castano' }
    },
    {
      id: 'enano',
      alto: 1.62,
      nombre: { es: 'Enano', en: 'Dwarf' },
      nota: { es: 'Mucha barba y mas armadura', en: 'A lot of beard and even more armour' },
      partes: PARTES
    },
    {
      id: 'elfo',
      alto: 2.06,
      nombre: { es: 'Elfo', en: 'Elf' },
      nota: { es: 'Corona, capa y paciencia', en: 'A crown, a cloak and patience' },
      partes: PARTES
    },
    {
      id: 'mago',
      alto: 2.04,
      nombre: { es: 'Mago', en: 'Mage' },
      nota: { es: 'Tunica con capucha', en: 'A hooded robe' },
      partes: ['ropa', 'piel']
    }
  ].map((one) =>
    Object.freeze({
      base: Object.freeze({}),
      ...one,
      partes: Object.freeze([...one.partes]),
      file: 'heroe-' + one.id + '.glb'
    })
  )
)

const tono = (id, es, en, color) => Object.freeze({ id, nombre: Object.freeze({ es, en }), color })

/** Los colores de cada parte. El propio del modelo es '' y no figura. */
const COLORES = Object.freeze({
  ropa: Object.freeze([
    tono('rojo', 'Rojo', 'Red', '#a8322d'),
    tono('azul', 'Azul', 'Blue', '#34619c'),
    tono('verde', 'Verde', 'Green', '#4a7d3a'),
    tono('violeta', 'Violeta', 'Purple', '#6b43a0'),
    tono('ocre', 'Ocre', 'Ochre', '#c08a2c'),
    tono('blanco', 'Blanco', 'White', '#cfcabd'),
    tono('negro', 'Negro', 'Black', '#35353e')
  ]),
  pelo: Object.freeze([
    tono('negro', 'Negro', 'Black', '#2d2725'),
    tono('castano', 'Castano', 'Brown', '#6b4326'),
    tono('rubio', 'Rubio', 'Blond', '#dcb552'),
    tono('rojo', 'Rojo', 'Red', '#b0381c'),
    tono('blanco', 'Blanco', 'White', '#d5d8dd'),
    tono('azul', 'Azul', 'Blue', '#3d6fb8')
  ]),
  piel: Object.freeze([
    tono('clara', 'Clara', 'Fair', '#f2c6a4'),
    tono('trigo', 'Trigo', 'Wheat', '#d9a074'),
    tono('cobre', 'Cobre', 'Copper', '#b0714a'),
    tono('oscura', 'Oscura', 'Dark', '#744a31'),
    tono('ceniza', 'Ceniza', 'Ash', '#8f93ad'),
    tono('musgo', 'Musgo', 'Moss', '#7f9f5c')
  ])
})

/** El cuerpo del que nunca eligio. */
const DE_SIEMPRE = CUERPOS[0].id
/** Lo mas largo que puede ser el texto de un cuerpo. */
const MAX_CUERPO = 48

const cuerpoDe = (id) => CUERPOS.find((one) => one.id === id) || null
const colorDe = (parte, id) => COLORES[parte].find((one) => one.id === id) || null

/**
 * El texto hecho piezas: { id, ropa, pelo, piel }, con '' en lo que va con su color. Lo que
 * no se conoce, o ese cuerpo no tiene, queda en el de siempre.
 */
function leerCuerpo(text) {
  const parts = typeof text === 'string' && text.length <= MAX_CUERPO ? text.split('.') : []
  const body = cuerpoDe(parts[0]) || CUERPOS[0]
  const out = { id: body.id }
  PARTES.forEach((parte, i) => {
    const color = parts[i + 1] || ''
    const vale = body.id === parts[0] && body.partes.includes(parte) && colorDe(parte, color)
    out[parte] = vale ? color : ''
  })
  return out
}

/** Las piezas hechas texto, ya saneadas. */
function escribirCuerpo({ id, ropa = '', pelo = '', piel = '' } = {}) {
  const clean = leerCuerpo([id, ropa, pelo, piel].join('.'))
  return [clean.id, ...PARTES.map((parte) => clean[parte])].join('.').replace(/\.+$/, '')
}

/** El texto de un cuerpo, saneado: lo que llega de un guardado o de la red. */
const validarCuerpo = (text) => escribirCuerpo(leerCuerpo(text))

/** Con que color va cada parte: { ropa, pelo, piel }, en '#rrggbb' o null si va como es. */
function coloresDe(text) {
  const clean = leerCuerpo(text)
  const { base } = cuerpoDe(clean.id)
  return Object.fromEntries(
    PARTES.map((parte) => {
      const color = colorDe(parte, clean[parte] || base[parte])
      return [parte, color ? color.color : null]
    })
  )
}

module.exports = {
  COLORES,
  CUERPOS,
  DE_SIEMPRE,
  MAX_CUERPO,
  NOMBRES,
  PARTES,
  coloresDe,
  cuerpoDe,
  escribirCuerpo,
  leerCuerpo,
  validarCuerpo
}
