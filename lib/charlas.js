'use strict'

/**
 * Por donde pasean los vecinos y que se dicen cuando se cruzan.
 *
 * Solo datos: lib/paseos.js decide cuando va cada uno y por que calles. Los que
 * atienden (tiendas, iglesia, taberna, herreria, misiones) no pasean: el jugador
 * tiene que encontrarlos siempre en su puesto. Ellos reciben visitas.
 *
 * - `spots`: los lugares de cada paseante, en celdas. Entre dos lugares suyos, o
 *   entre un lugar y una de sus charlas, no puede haber mas de REACH metros de
 *   camino (paseos.js); test/paseos.test.js lo mide.
 * - `scenes`: quienes se encuentran, donde, y sus charlas. `at` es el medio de los
 *   dos; sin `at`, el segundo es de los que atienden y lo van a visitar. Cada
 *   renglon es [quien habla (0 o 1), en ingles, en castellano]. Van fuera de
 *   lib/locales porque ahi cada frase corta tambien se busca adentro de las demas.
 *
 * - `until`: el numero de charla y lo que la deja vieja, `colossus` (cayo el Coloso) o
 *   `hunt` (Cedric ya tuvo su cazador). Desde ahi no se dice mas en esa partida.
 *
 * Las charlas son cortas (se leen al pasar) y casi todas cuentan algo que sirve
 * para jugar: tiene que ser cierto.
 */

const PASEOS = {
  city: {
    spots: {
      lina: [
        [86, 130],
        [96, 134],
        [80, 120],
        [100, 121]
      ],
      nora: [
        [83, 133],
        [96, 120],
        [120, 136],
        [108, 119]
      ],
      olmo: [
        [112, 121],
        [136, 122],
        [94, 126],
        [142, 131]
      ],
      mara: [
        [114, 137],
        [101, 137],
        [124, 129],
        [132, 135]
      ],
      elian: [
        [160, 132],
        [152, 121],
        [168, 126],
        [147, 136]
      ],
      gael: [
        [205, 138],
        [190, 128],
        [180, 121],
        [213, 122]
      ],
      teo: [
        [238, 139],
        [221, 137],
        [204, 134],
        [230, 125]
      ],
      roan: [
        [160, 67],
        [153, 77],
        [160, 76],
        [152, 62]
      ],
      ines: [
        [48, 62],
        [64, 60],
        [78, 66],
        [58, 65]
      ],
      tadeo: [
        [272, 62],
        [256, 60],
        [240, 66],
        [264, 65]
      ]
    },
    scenes: [
      {
        who: ['lina', 'nora'],
        at: [92, 128],
        talks: [
          [
            [0, 'Back already? How was the meadow?', '¿Ya volviste? ¿Cómo estaba la pradera?'],
            [
              1,
              'Full of mosquitoes. Big as chickens.',
              'Llena de mosquitos. Grandes como gallinas.'
            ],
            [0, 'Then I live well on this side.', 'Entonces yo vivo bien de este lado.']
          ],
          [
            [1, 'The travel stones saved my feet.', 'Las piedras de viaje me salvaron los pies.'],
            [0, 'You just touch them?', '¿Las tocás y listo?'],
            [1, 'Touch them once and they remember you.', 'Las tocás una vez y ya te recuerdan.']
          ]
        ]
      },
      {
        who: ['mara', 'lina'],
        at: [104, 136],
        until: { 1: 'colossus' },
        talks: [
          [
            [0, 'Fresh bread! Still warm.', '¡Pan recién hecho! Todavía tibio.'],
            [1, 'Give me two. One is for the road.', 'Dame dos. Uno es para el camino.'],
            [0, 'The road is four steps long, Lina.', 'El camino son cuatro pasos, Lina.'],
            [1, 'I walk slowly.', 'Camino despacio.']
          ],
          [
            [1, 'Did you hear the king last night?', '¿Escuchaste al rey anoche?'],
            [0, 'Pacing again. He fears the Colossus.', 'Otra vez dando vueltas. Teme al Coloso.'],
            [1, 'I fear his boots on the ceiling.', 'Yo le temo a sus botas.']
          ]
        ]
      },
      {
        who: ['olmo', 'mara'],
        at: [116, 130],
        talks: [
          [
            [0, 'The council approved your oven.', 'El consejo aprobó tu horno.'],
            [1, 'I built it three years ago.', 'Lo construí hace tres años.'],
            [0, 'We are thorough.', 'Somos minuciosos.']
          ],
          [
            [1, 'Who eats all my bread, Olmo?', '¿Quién se come todo mi pan, Olmo?'],
            [
              0,
              'Adventurers. They pay with mosquito gold.',
              'Aventureros. Pagan con oro de mosquito.'
            ],
            [1, 'It smells, but it spends.', 'Huele raro, pero vale igual.']
          ]
        ]
      },
      {
        who: ['nora', 'olmo'],
        at: [102, 122],
        talks: [
          [
            [0, 'How far does this road go?', '¿Hasta dónde llega este camino?'],
            [1, 'East, to the border of NOX.', 'Al este, hasta la frontera de NOX.'],
            [0, 'And their smith is better?', '¿Y su herrero es mejor?'],
            [1, 'Theryn forges up to plus five.', 'Theryn forja hasta más cinco.']
          ],
          [
            [
              1,
              'You owe the council a travel form.',
              'Le debés al consejo un formulario de viaje.'
            ],
            [0, 'I lost it in the crypt.', 'Lo perdí en la cripta.'],
            [1, 'Then the skeleton king has it.', 'Entonces lo tiene el rey esqueleto.']
          ]
        ]
      },
      {
        who: ['elian', 'olmo'],
        at: [146, 126],
        talks: [
          [
            [0, 'Hear ye! The market is open!', '¡Atención! ¡El mercado está abierto!'],
            [1, 'I am standing right here, Elian.', 'Estoy acá al lado, Elian.'],
            [0, 'Then you heard it first.', 'Entonces te enteraste primero.']
          ],
          [
            [1, 'Any news worth writing down?', '¿Alguna noticia para anotar?'],
            [0, 'Three barbarian camps in the meadow.', 'Tres campamentos bárbaros en la pradera.'],
            [1, 'I will need more ink.', 'Voy a necesitar más tinta.']
          ]
        ]
      },
      {
        who: ['elian', 'gael'],
        at: [178, 127],
        talks: [
          [
            [1, 'I finished the map of the meadow.', 'Terminé el mapa de la pradera.'],
            [0, 'Wonderful! Where is the crypt?', '¡Una maravilla! ¿Dónde está la cripta?'],
            [1, 'Under my thumb. Sorry.', 'Abajo de mi pulgar. Perdón.']
          ],
          [
            [0, 'Someone won a duel in the Coliseum!', '¡Alguien ganó un duelo en el Coliseo!'],
            [1, 'And the ranking?', '¿Y la tabla?'],
            [0, 'At the statue. I polish it myself.', 'En la estatua. La lustro yo mismo.']
          ]
        ]
      },
      {
        who: ['gael', 'teo'],
        at: [216, 131],
        talks: [
          [
            [0, 'Your roses are not on my map.', 'Tus rosas no están en mi mapa.'],
            [1, 'They move. I plant them twice a year.', 'Se mudan. Las planto dos veces al año.'],
            [0, 'Then I will draw them in pencil.', 'Entonces las dibujo en lápiz.']
          ],
          [
            [1, 'Is it true there is snow up north?', '¿Es verdad que hay nieve al norte?'],
            [0, 'Hyperborea. Snow, and a tower.', 'Hiperbórea. Nieve, y una torre.'],
            [1, 'I will keep my garden, thanks.', 'Me quedo con mi jardín, gracias.']
          ]
        ]
      },
      {
        who: ['teo', 'bruno'],
        talks: [
          [
            [0, 'Something cold, Bruno. The sun won.', 'Algo fresco, Bruno. Hoy ganó el sol.'],
            [1, 'Three coins and you feel new.', 'Tres monedas y quedás como nuevo.'],
            [0, 'Three? I only want water.', '¿Tres? Solo quiero agua.'],
            [1, 'It is very good water.', 'Es muy buena agua.']
          ]
        ]
      },
      {
        who: ['gael', 'bruno'],
        talks: [
          [
            [1, 'Lost again, mapmaker?', '¿Otra vez perdido, cartógrafo?'],
            [0, 'I was checking the distance.', 'Estaba midiendo la distancia.'],
            [1, 'To the barrel?', '¿Hasta el barril?'],
            [0, 'Nine steps. Eight, coming back.', 'Nueve pasos. Ocho a la vuelta.']
          ],
          [
            [0, 'Who are all those people with swords?', '¿Quiénes son todos esos con espada?'],
            [
              1,
              'Adventurers. They sleep, they pay, they go.',
              'Aventureros. Duermen, pagan y se van.'
            ],
            [0, 'And come back?', '¿Y vuelven?'],
            [1, 'The ones who learned to guard.', 'Los que aprendieron a cubrirse.']
          ]
        ]
      },
      {
        who: ['elian', 'mara'],
        at: [138, 129],
        until: { 0: 'hunt', 1: 'hunt' },
        talks: [
          [
            [0, 'Sir Cedric needs a hunter, Mara.', 'Sir Cedric busca un cazador, Mara.'],
            [1, 'Does it pay?', '¿Se paga?'],
            [0, 'One hundred coins.', 'Cien monedas.'],
            [1, 'Hold my apron.', 'Teneme el delantal.']
          ],
          [
            [1, 'Cedric skipped breakfast again.', 'Cedric se salteó otra vez el desayuno.'],
            [
              0,
              'A knight eats after the mosquitoes.',
              'Un caballero come después de los mosquitos.'
            ],
            [1, 'After, or with them?', '¿Después, o con ellos?']
          ]
        ]
      },
      {
        who: ['lina', 'alma'],
        talks: [
          [
            [0, 'Sister, my knee predicts the rain.', 'Hermana, mi rodilla anuncia lluvia.'],
            [1, 'Healing here is free, Lina.', 'Acá curarse es gratis, Lina.'],
            [0, 'But then how will I know?', '¿Pero después cómo me entero?']
          ]
        ]
      },
      {
        who: ['roan', 'ines'],
        at: [108, 61],
        until: { 0: 'colossus' },
        talks: [
          [
            [1, 'Quiet night on the wall?', '¿Noche tranquila en la muralla?'],
            [0, 'Too quiet. The Colossus snores.', 'Demasiado. El Coloso ronca.'],
            [1, 'I have a tea for that.', 'Tengo un té para eso.']
          ],
          [
            [0, 'What is in the basket?', '¿Qué lleva en la canasta?'],
            [1, 'Rosemary. It keeps wounds closed.', 'Romero. Mantiene cerradas las heridas.'],
            [0, 'And potions?', '¿Y las pociones?'],
            [1, 'Same thing, with a bottle.', 'Lo mismo, con botella.']
          ]
        ]
      },
      {
        who: ['roan', 'tadeo'],
        at: [212, 61],
        talks: [
          [
            [0, 'One lamp is out, Tadeo.', 'Hay un farol apagado, Tadeo.'],
            [1, 'It is noon, Roan.', 'Es mediodía, Roan.'],
            [0, 'Rules are rules.', 'Las reglas son las reglas.']
          ],
          [
            [1, 'Have you ever fought a golem?', '¿Alguna vez peleaste con un gólem?'],
            [0, 'Once. Hit, cover up, hit again.', 'Una. Pegar, cubrirse y pegar de nuevo.'],
            [1, 'I light lamps the same way.', 'Yo prendo los faroles igual.']
          ]
        ]
      }
    ]
  },
  nox: {
    spots: {
      'nox-sentinel': [
        [160, 104],
        [150, 119],
        [172, 121],
        [160, 113]
      ],
      'nox-mycologist': [
        [84, 133],
        [104, 125],
        [126, 121],
        [140, 129]
      ]
    },
    scenes: [
      {
        who: ['nox-sentinel', 'nox-mycologist'],
        at: [136, 122],
        talks: [
          [
            [1, 'Your boots crushed a lantern cap.', 'Tus botas pisaron un hongo farol.'],
            [0, 'It glowed at me. I felt watched.', 'Me alumbró. Me sentí observada.'],
            [1, 'It was being polite.', 'Estaba saludando.']
          ],
          [
            [0, 'Another visitor from RUNA.', 'Otra visita de RUNA.'],
            [1, 'Armed?', '¿Con armas?'],
            [0, 'With a dagger and good manners.', 'Con una daga y buenos modales.'],
            [1, 'Then sell them something.', 'Entonces vendele algo.']
          ],
          [
            [1, 'Do you ever sleep, Veyra?', '¿Alguna vez dormís, Veyra?'],
            [0, 'When the moon comes out.', 'Cuando sale la luna.'],
            [1, 'We live under a mountain.', 'Vivimos debajo de una montaña.'],
            [0, 'Exactly.', 'Exacto.']
          ]
        ]
      }
    ]
  }
}

module.exports = { PASEOS }
