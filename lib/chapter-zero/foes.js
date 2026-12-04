'use strict'

/**
 * Creatures of Hyperborea and the guardians of the seven floors of Babel.
 *
 * Content is data (see lib/content.js): these definitions have exactly the
 * shape of the existing foes and are added to the shared table at load time,
 * so the combat engine in lib/world.js fights them without knowing they are
 * new. Nothing already in the table is replaced.
 */

const CONTENT = require('../content.js')

const FOES = {
  lobo_boreal: {
    id: 'lobo_boreal',
    name: 'lobo boreal',
    flying: false,
    glyph: 'w',
    stats: { hp: 15, atk: 4, reach: 2, speed: 0.3, cooldown: 16 },
    drop: { gold: [4, 8], xp: 6 },
    mats: { bone: 1 },
    zone: 'hyperborea',
    aggro: 7,
    about: 'caza en manada por los bosques de pinos blancos'
  },
  espectro_de_escarcha: {
    id: 'espectro_de_escarcha',
    name: 'fantasma de escarcha',
    flying: true,
    glyph: 'y',
    stats: { hp: 18, atk: 4, reach: 9, speed: 0.18, cooldown: 24 },
    drop: { gold: [6, 11], xp: 8 },
    mats: { rune: 1 },
    zone: 'hyperborea',
    aggro: 8,
    about: 'el viento del norte con forma; golpea desde lejos'
  },
  centinela_runico: {
    id: 'centinela_runico',
    name: 'centinela runico',
    flying: false,
    glyph: 'R',
    stats: { hp: 28, atk: 5, reach: 11, speed: 0.1, cooldown: 30 },
    drop: { gold: [12, 18], xp: 14 },
    mats: { iron: 2 },
    zone: 'hyperborea',
    aggro: 6,
    about: 'guarda los caminos de la torre; lento pero de largo alcance'
  },
  albanil_maldito: {
    id: 'albanil_maldito',
    name: 'albanil maldito',
    flying: false,
    glyph: 'm',
    stats: { hp: 14, atk: 3, reach: 2, speed: 0.2, cooldown: 20 },
    drop: { gold: [4, 7], xp: 5 },
    mats: { bone: 1 },
    zone: 'babel',
    aggro: 6,
    about: 'sigue poniendo ladrillos para una torre que nadie termino'
  },
  eco: {
    id: 'eco',
    name: 'eco',
    flying: true,
    glyph: 'e',
    stats: { hp: 12, atk: 4, reach: 7, speed: 0.26, cooldown: 18 },
    drop: { gold: [5, 9], xp: 6 },
    mats: { bone: 1 },
    zone: 'babel',
    aggro: 7,
    about: 'repite la ultima palabra que oyo, en una lengua que ya nadie habla'
  }
}

/**
 * One guardian per floor, in climbing order. Each speaks a different tongue;
 * the last one speaks all of them.
 */
const GUARDIANS = [
  {
    id: 'capataz_de_ladrillo',
    name: 'capataz de ladrillo',
    glyph: '1',
    stats: { hp: 31, atk: 5, reach: 3, speed: 0.16, cooldown: 22 },
    drop: { gold: [15, 22], xp: 18 },
    mats: { bone: 1, iron: 1 },
    about: 'cuenta ladrillos en sumerio y no admite que falte uno'
  },
  {
    id: 'guardiana_del_betun',
    name: 'guardiana del betun',
    glyph: '2',
    stats: { hp: 34, atk: 5, reach: 8, speed: 0.14, cooldown: 24 },
    drop: { gold: [18, 26], xp: 22 },
    mats: { bone: 1, iron: 1 },
    about: 'sella las grietas con brea caliente y maldice en acadio'
  },
  {
    id: 'heraldo_de_las_lenguas',
    name: 'heraldo de las lenguas',
    glyph: '3',
    flying: true,
    stats: { hp: 36, atk: 6, reach: 10, speed: 0.2, cooldown: 22 },
    drop: { gold: [20, 30], xp: 26 },
    mats: { iron: 2 },
    about: 'anuncia la confusion: cada frase que dice cambia de idioma'
  },
  {
    id: 'jardinero_colgante',
    name: 'jardinero colgante',
    glyph: '4',
    stats: { hp: 42, atk: 6, reach: 4, speed: 0.18, cooldown: 20 },
    drop: { gold: [24, 34], xp: 30 },
    mats: { iron: 1, steel: 1 },
    about: 'poda las terrazas colgantes con una hoz de bronce'
  },
  {
    id: 'astrologo_caldeo',
    name: 'astrologo caldeo',
    glyph: '5',
    flying: true,
    stats: { hp: 40, atk: 7, reach: 14, speed: 0.15, cooldown: 26 },
    drop: { gold: [26, 38], xp: 34 },
    mats: { steel: 2 },
    about: 'lee tu derrota en las estrellas y apunta desde lejos'
  },
  {
    id: 'portero_de_bronce',
    name: 'portero de bronce',
    glyph: '6',
    stats: { hp: 56, atk: 8, reach: 5, speed: 0.12, cooldown: 26 },
    drop: { gold: [30, 44], xp: 40 },
    mats: { steel: 2, rune: 1 },
    about: 'una puerta con piernas; no habla, retumba'
  },
  {
    id: 'voz_de_todas_las_lenguas',
    name: 'la voz de todas las lenguas',
    glyph: '7',
    flying: true,
    // The same band as the skeleton king (lib/content.js): the two bows win.
    stats: { hp: 80, atk: 10, reach: 8, speed: 0.14, cooldown: 24 },
    drop: { gold: [90, 120], xp: 100 },
    mats: { rune: 3 },
    about: 'en la cima, todas las lenguas vuelven a ser una sola'
  }
]

for (const [index, guardian] of GUARDIANS.entries()) {
  FOES[guardian.id] = {
    flying: false,
    zone: `babel${index + 1}`,
    aggro: 5,
    guardian: true,
    ...guardian
  }
}

/**
 * Register the new creatures in the shared foe table. Idempotent, and it never
 * overwrites an id that already exists.
 */
function registerFoes(table = CONTENT.foes) {
  for (const [id, def] of Object.entries(FOES)) {
    if (!Object.hasOwn(table, id)) table[id] = def
  }
  return table
}

registerFoes()

module.exports = { FOES, GUARDIANS, registerFoes }
