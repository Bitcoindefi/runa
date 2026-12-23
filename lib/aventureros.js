'use strict'

/**
 * Los aventureros que andan por la pradera: quienes son, por donde patrullan y
 * que dicen. Solo datos: lib/patrullas.js decide que hace cada uno.
 *
 * Tienen su propia tabla, aparte de los monstruos (content.js foes), porque no
 * son rivales: pelean al lado del heroe, no contra el.
 *
 * - `craft`: el oficio, una de CLASSES en scripts/tripo-vecinos.mjs (como se ve).
 * - `gear`: con que pelea. Son los mismos objetos que usa el heroe; el baculo es
 *   propio porque en las tiendas no hay.
 * - `region`: [x0, y0, x1, y1], donde prefiere cazar. `spots`: por donde pasea.
 *   `camp`: donde descansa. En celdas; test/aventureros.test.js revisa que se
 *   pueda caminar hasta cada una.
 * - `tips`: lo que cuenta cuando le hablan (E). Va al registro, asi que es ASCII
 *   y se traduce en lib/locales/en.json. `yes` y `bye`, igual: lo que dice cuando
 *   lo contratan y cuando se va (lib/party.js).
 *
 * Los globos (SAYS, CHATS) van en los dos idiomas, [en ingles, en castellano],
 * igual que lib/charlas.js. Lo que cuentan del juego tiene que ser cierto.
 */

/** El baculo de los magos: pega de lejos, sin prisa. */
const STAFF = Object.freeze({
  id: 'staff',
  name: 'baculo',
  slot: 'left_hand',
  kind: 'weapon',
  atk: 4,
  reach: 12,
  cooldown: 48,
  speed: 0
})

const ADVENTURERS = [
  {
    id: 'dara',
    name: 'Dara',
    role: 'lancera de la pradera',
    craft: 'spear',
    level: 2,
    gear: ['spear', 'leather'],
    region: [6, 12, 62, 60],
    camp: [44, 40],
    spots: [
      [26, 40],
      [34, 46],
      [22, 50],
      [40, 24],
      [30, 27]
    ],
    tips: [
      'los mosquitos vuelven enseguida: limpiar la pradera es una forma de decir',
      'si un mosquito te gana, cubrite con G antes de su golpe y volve a pegar'
    ],
    yes: 'hecho. vos elegi el camino y yo pongo la lanza adelante',
    bye: 'cumplido. si me necesitas, segui el zumbido de los mosquitos'
  },
  {
    id: 'bastian',
    name: 'Bastian',
    role: 'espada de alquiler',
    craft: 'sword',
    level: 3,
    gear: ['sword', 'shield', 'leather'],
    region: [28, 8, 110, 64],
    camp: [56, 41],
    spots: [
      [60, 41],
      [74, 30],
      [82, 44],
      [66, 48],
      [78, 20]
    ],
    tips: [
      'el golem pega fuerte pero lento: cubrite cuando su barra se llena',
      'un escudo te frena un poco y te salva mucho. Vera vende uno en RUNA'
    ],
    yes: 'oro en una mano y espada en la otra. asi me gusta trabajar',
    bye: 'trato cumplido. no todos mis clientes terminan tan enteros'
  },
  {
    id: 'yara',
    name: 'Yara',
    role: 'arquera del yermo',
    craft: 'bow',
    level: 4,
    gear: ['longbow', 'leather'],
    region: [66, 6, 165, 62],
    camp: [74, 41],
    spots: [
      [94, 42],
      [112, 46],
      [130, 30],
      [138, 40],
      [88, 48]
    ],
    tips: [
      'si vas perdiendo, retirate con b justo despues de que te peguen: salis sin otro golpe',
      'en las empalizadas hay oro para quien las limpia enteras. yo sola no entro'
    ],
    yes: 'voy detras tuyo. si silba una flecha, no te des vuelta',
    bye: 'me vuelvo al yermo. hay menos gente y mas viento'
  },
  {
    id: 'odo',
    name: 'Odo',
    role: 'martillo de la cripta',
    craft: 'hammer',
    level: 5,
    gear: ['warhammer', 'chainmail'],
    region: [108, 20, 218, 68],
    camp: [120, 58],
    spots: [
      [118, 52],
      [150, 33],
      [174, 40],
      [192, 52],
      [134, 41]
    ],
    tips: [
      'abajo de todo en la cripta hay un rey esqueleto. no bajes sin pociones',
      'para bajar en la cripta hay que limpiar cada nivel. los muertos no dejan pasar'
    ],
    yes: 'bueno. vos pegale primero y yo rompo lo que quede',
    bye: 'se termino el contrato. mi martillo necesita una siesta'
  },
  {
    id: 'vaelis',
    name: 'Vaelis',
    role: 'maga de la frontera de NOX',
    craft: 'staff',
    elf: true,
    level: 5,
    gear: [STAFF],
    region: [170, 6, 254, 66],
    camp: [238, 43],
    spots: [
      [226, 30],
      [214, 44],
      [236, 46],
      [240, 56],
      [204, 24]
    ],
    tips: [
      'toca la piedra de viaje de cada porton: despues cruzas la pradera sin caminar',
      'el portal del norte lleva al Coloso. entra con la vida llena o no entres'
    ],
    yes: 'acepto. en NOX no tienen por que enterarse',
    bye: 'nuestro trato termina aca. que la luna cuide tu camino'
  }
].map(Object.freeze)

/** Lo que contestan con E cuando no es momento. */
const BUSY = 'ahora no: dejame terminar con este'
const TIRED = 'estoy recuperando el aliento. en un rato vuelvo a la pelea'

/** Lo que dicen solos, en un globo. */
const SAYS = {
  hunt: [
    ['There is one.', 'Ahí hay uno.'],
    ['I see you.', 'Te veo.'],
    ['This one is quick work.', 'Con este termino rápido.']
  ],
  win: [
    ['One less.', 'Uno menos.'],
    ['Did you see that?', '¿Viste eso?'],
    ['And stay down.', 'Y quedate ahí.'],
    ['That will hurt tomorrow.', 'Esto mañana me va a doler.']
  ],
  hurt: [
    ['Too much for me. Bandages first.', 'Es demasiado. Primero las vendas.'],
    ['I will be back for you!', '¡Ya voy a volver por vos!']
  ],
  yours: [
    ['All yours.', 'Todo tuyo.'],
    ['Go on, you saw it first.', 'Dale, lo viste primero.']
  ],
  mine: [
    ['This one is mine!', '¡Este es mío!'],
    ['I have it. Find another.', 'Lo tengo. Buscate otro.']
  ],
  hello: [
    ['Good hunting.', 'Buena caza.'],
    ['Safe roads.', 'Buen camino.'],
    ['Watch the tall grass.', 'Ojo con el pasto alto.']
  ],
  bleeding: [
    ['You are bleeding. The church heals.', 'Estás sangrando. La iglesia cura.'],
    ['Drink a potion before the next one.', 'Tomate una poción antes del próximo.']
  ],
  cheer: [
    ['Nice hit!', '¡Buen golpe!'],
    ['Clean work.', 'Trabajo limpio.'],
    ['Remind me not to upset you.', 'Recordame que no te haga enojar.']
  ]
}

/**
 * Las charlas entre dos aventureros. Cada renglon es [quien habla (0 o 1), en
 * ingles, en castellano]; con `host`, el 1 es ese guia. Valen para cualquier par:
 * nada que dependa de quien habla.
 */
const CHATS = [
  {
    lines: [
      [0, 'How many today?', '¿Cuántos van hoy?'],
      [1, 'Three. You?', 'Tres. ¿Y vos?'],
      [0, 'I stopped counting at two.', 'Dejé de contar en dos.']
    ]
  },
  {
    lines: [
      [0, 'Golems are slow. Why the bandage?', 'Los golems son lentos. ¿Y esa venda?'],
      [1, 'Slow is not the same as soft.', 'Lento no es lo mismo que blando.']
    ]
  },
  {
    lines: [
      [0, 'Ever gone down to the crypt?', '¿Alguna vez bajaste a la cripta?'],
      [1, 'One floor. Skeletons everywhere.', 'Un piso. Esqueletos por todos lados.'],
      [0, 'And you came back?', '¿Y volviste?'],
      [1, 'Running.', 'Corriendo.']
    ]
  },
  {
    lines: [
      [0, 'The portal hums at night.', 'El portal zumba de noche.'],
      [1, 'That is the Colossus snoring.', 'Es el Coloso, que ronca.']
    ]
  },
  {
    lines: [
      [0, 'What is behind the palisades?', '¿Qué hay detrás de las empalizadas?'],
      [1, 'Gold.', 'Oro.'],
      [0, 'Then why are we out here?', '¿Y qué hacemos acá afuera?'],
      [1, 'Also barbarians.', 'También hay bárbaros.']
    ]
  },
  {
    lines: [
      [0, 'I always guard too late.', 'Siempre me cubro tarde.'],
      [1, 'Watch its bar, not its eyes.', 'Mirá su barra, no sus ojos.']
    ]
  },
  {
    lines: [
      [0, 'Those boots are finished.', 'Esas botas no dan más.'],
      [1, 'They have walked this far.', 'Hasta acá llegaron.'],
      [0, 'Vera sells new ones.', 'Vera vende nuevas.'],
      [1, 'Vera sells expensive ones.', 'Vera vende caras.']
    ]
  },
  {
    lines: [
      [0, 'Do mosquitoes ever sleep?', '¿Los mosquitos duermen?'],
      [1, 'Not near you.', 'Cerca tuyo, no.']
    ]
  },
  {
    lines: [
      [0, 'Are you afraid of the Colossus?', '¿Te da miedo el Coloso?'],
      [1, 'Only when it looks at me.', 'Solo cuando me mira.']
    ]
  },
  {
    lines: [
      [0, 'A hero ran past me today.', 'Hoy me pasó un héroe corriendo.'],
      [1, 'They all run at first.', 'Al principio todos corren.'],
      [0, 'And later?', '¿Y después?'],
      [1, 'Later they buy boots.', 'Después se compran botas.']
    ]
  },
  {
    lines: [
      [0, 'Bruno asked about you.', 'Bruno preguntó por vos.'],
      [1, 'I paid that bed. Three coins.', 'Esa cama la pagué. Tres monedas.'],
      [0, 'He said two nights.', 'Dijo que fueron dos noches.']
    ]
  },
  {
    host: 'eira',
    lines: [
      [1, 'Anything new on the road?', '¿Algo nuevo en el camino?'],
      [0, 'Golems, east of here.', 'Golems, al este de acá.'],
      [1, 'I will mark it on the map.', 'Lo marco en el mapa.']
    ]
  },
  {
    host: 'eira',
    lines: [
      [0, 'Eira, which way is the crypt?', 'Eira, ¿para dónde está la cripta?'],
      [1, 'South. Follow the marks.', 'Al sur. Seguí las marcas.'],
      [0, 'And the way out?', '¿Y la salida?'],
      [1, 'Same marks. Faster.', 'Las mismas marcas. Más rápido.']
    ]
  },
  {
    host: 'eira',
    lines: [
      [1, 'You owe me a map.', 'Me debés un mapa.'],
      [0, 'A golem sat on it.', 'Se le sentó un golem encima.']
    ]
  }
]

module.exports = { ADVENTURERS, BUSY, CHATS, SAYS, STAFF, TIRED }
