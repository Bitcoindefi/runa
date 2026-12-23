'use strict'

/**
 * Lo que dice cada persona segun como va la partida.
 *
 * Solo datos: lib/hablar.js decide cual toca. Cada persona tiene:
 *
 * - `greet`: sus saludos, en orden. Gana el primero cuyo `when` se cumple. Los que
 *   llevan `turn` solo entran si no gano ninguno, y se turnan. `own` es la linea que
 *   la persona ya tiene en su mapa (lib/map.js, lib/field.js): no se copia aca.
 * - `topics`: lo que se le puede preguntar, con sus respuestas: gana la primera cuyo
 *   `when` se cumple.
 * - `shop` y `bye`: lo que dice el heroe para volver al mostrador y para irse. Con
 *   quien tiene `bye` se puede conversar; los demas dicen una linea por vez.
 * - `quests`: cada mision que da. Como se acepta y se rechaza, lo que se pregunta
 *   mientras la ofrece (`offer`) y mientras corre (`active`), lo que dice al pagarla
 *   (`paid`), al pagar lo que ya estaba hecho (`already`) y al cerrar (`epilogue`).
 *
 * Las condiciones de `when` son las de CONDITIONS en lib/hablar.js. En ingles y en
 * castellano; el castellano va en ASCII, como toda la terminal. lib/locale.js busca la
 * frase entera, nunca un pedazo: una frase nueva no cambia la traduccion de otra.
 *
 * Los textos cuentan cosas del juego (precios, lugares, reglas): tienen que ser ciertas.
 */

const DIALOGOS = {
  aldren: {
    greet: [
      {
        id: 'hurt',
        when: { hurt: true, story: { not: 'ready' } },
        en: 'you are bleeding on my floor. sister Alma first, the crown later',
        es: 'sangras sobre mi suelo. primero la hermana Alma, luego la corona'
      },
      {
        id: 'first-nox',
        when: { story: { chapter: 1, status: 'available' }, first: true, realm: 'nox' },
        en: 'a hero of NOX in my hall. come closer. courage has no border here',
        es: 'un heroe de NOX en mi salon. acercate. el valor aqui no tiene frontera'
      },
      { id: 'first', when: { story: { chapter: 1, status: 'available' }, first: true }, own: true },
      {
        id: 'again-1',
        when: { story: { chapter: 1, status: 'available' } },
        en: 'you came back. the meadow still waits, and so do I',
        es: 'has vuelto. la pradera sigue esperando, y yo tambien'
      },
      {
        id: 'again-2',
        when: { story: { chapter: 2, status: 'available' } },
        en: 'the smoke in the east has not gone out',
        es: 'el humo del este no se ha apagado'
      },
      {
        id: 'again-3',
        when: { story: { chapter: 3, status: 'available' } },
        en: 'I walked this hall all night again',
        es: 'otra noche entera caminando este salon'
      },
      {
        id: 'active-1',
        when: { story: { chapter: 1, status: 'active' } },
        en: 'the meadow is still humming. I can hear it from here',
        es: 'la pradera sigue zumbando. la oigo desde aqui'
      },
      {
        id: 'active-2',
        when: { story: { chapter: 2, status: 'active' } },
        en: 'the road east is not safe yet. merchants ask me every morning',
        es: 'el camino del este aun no es seguro. los mercaderes me preguntan cada dia'
      },
      {
        id: 'active-3',
        when: { story: { chapter: 3, status: 'active' } },
        en: 'the ground still shakes at night. my cup walks across the table',
        es: 'el suelo aun tiembla de noche. mi copa camina sobre la mesa'
      },
      {
        id: 'done-standing',
        when: { story: { status: 'done' }, colossus: false },
        en: 'you struck it and it still stands. so do you. I like that count',
        es: 'lo golpeaste y sigue en pie. tu tambien. me gusta esa cuenta'
      },
      {
        id: 'done-fallen',
        when: { story: { status: 'done' }, colossus: true },
        turn: true,
        en: 'last night I slept. my boots never touched the floor',
        es: 'anoche dormi. mis botas no tocaron el suelo'
      },
      {
        id: 'done-ally',
        when: { story: { status: 'done' }, colossus: true, ally: true },
        turn: true,
        en: 'you do not walk alone now. good. a crown always does',
        es: 'ya tienes compania en el camino. bien. una corona nunca la tiene'
      }
    ],
    topics: [
      {
        id: 'next',
        en: 'what now, sire?',
        es: 'y ahora, majestad?',
        answers: [
          {
            when: { colossus: true },
            en: 'a gate opened in its ruins. beyond it there is snow, and a tower',
            es: 'en sus ruinas se abrio una puerta. detras hay nieve, y una torre'
          },
          {
            en: 'you owe me nothing. end it if you wish, or simply live in my city',
            es: 'nada me debes. derribalo si quieres, o vive en mi ciudad'
          }
        ]
      },
      {
        id: 'mark',
        en: 'what is my mark?',
        es: 'cual es mi marca?',
        answers: [
          {
            en: 'look at the statue in the square. strangers read your name there',
            es: 'mira la estatua de la plaza. alli los extranos leen tu nombre'
          }
        ]
      },
      {
        id: 'crown',
        en: 'is the crown heavy?',
        es: 'pesa la corona?',
        answers: [
          {
            en: 'only when someone does not come back from an errand of mine',
            es: 'solo cuando alguien no vuelve de un encargo mio'
          }
        ]
      }
    ],
    bye: { en: 'by your leave, sire', es: 'con su permiso, majestad' },
    quests: {
      king_trial: {
        accept: {
          en: 'I accept',
          es: 'acepto',
          answer: {
            en: 'leave by the south gate, past the square. the meadow begins there',
            es: 'sal por el porton sur, pasando la plaza. ahi empieza la pradera'
          }
        },
        decline: {
          en: 'not now',
          es: 'ahora no',
          answer: {
            en: 'then rest. the offer stands for as long as I do',
            es: 'descansa entonces. la oferta sigue en pie mientras yo siga en pie'
          }
        },
        offer: [
          {
            id: 'why',
            en: 'why mosquitos?',
            es: 'por que mosquitos?',
            answers: [
              {
                en: 'whoever scorns a small enemy never lives to meet the large ones',
                es: 'quien desprecia al enemigo pequeno no llega vivo a los grandes'
              }
            ]
          },
          {
            id: 'how',
            en: 'how do I win?',
            es: 'como se gana?',
            answers: [
              {
                en: 'strike when your bar is full. cover yourself before theirs fills',
                es: 'golpea con tu barra llena. cubrete antes de que se llene la suya'
              }
            ]
          }
        ],
        active: [
          {
            id: 'where',
            en: 'where do I go?',
            es: 'a donde voy?',
            answers: [
              {
                en: 'south gate, then the tall grass. they will find you first',
                es: 'porton sur, y luego el pasto alto. ellos te encontraran primero'
              }
            ]
          },
          {
            id: 'how',
            en: 'how do I win?',
            es: 'como se gana?',
            answers: [
              {
                en: 'strike when your bar is full. cover yourself before theirs fills',
                es: 'golpea con tu barra llena. cubrete antes de que se llene la suya'
              }
            ]
          }
        ],
        paid: [
          {
            en: 'three fewer. and you came back on your feet, which is the hard part',
            es: 'tres menos. y has vuelto de pie, que es lo mas dificil'
          }
        ]
      },
      barbarian_raid: {
        accept: {
          en: 'I will go',
          es: 'ire yo',
          answer: {
            en: 'two raiders are enough for the crown. any gold you find is yours',
            es: 'a la corona le bastan dos saqueadores. el oro que halles es tuyo'
          }
        },
        decline: {
          en: 'not now',
          es: 'ahora no',
          answer: {
            en: 'take your time. they are taking everything else',
            es: 'tomate tu tiempo. ellos ya se llevan todo lo demas'
          }
        },
        offer: [
          {
            id: 'who',
            en: 'who are they?',
            es: 'quienes son?',
            answers: [
              {
                en: 'people of the palisades. they sleep on what they stole from us',
                es: 'gente de las empalizadas. duermen sobre lo que nos robaron'
              }
            ]
          },
          {
            id: 'alone',
            when: { ally: false },
            en: 'do I go alone?',
            es: 'voy sin ayuda?',
            answers: [
              {
                en: 'Bruno knows swords for hire. wise heroes are seldom lonely ones',
                es: 'Bruno conoce espadas de alquiler. el heroe sabio rara vez va solo'
              }
            ]
          },
          {
            id: 'company',
            when: { ally: true },
            en: 'I have company',
            es: 'voy con compania',
            answers: [
              {
                en: 'good. the crown taught me that nobody wins alone',
                es: 'bien. la corona me enseno que nadie vence solo'
              }
            ]
          }
        ],
        active: [
          {
            id: 'where',
            en: 'where are they?',
            es: 'donde estan?',
            answers: [
              {
                en: "past Eira's post, along the road east. look for towers of wood",
                es: 'pasando el puesto de Eira, camino al este. busca torres de madera'
              }
            ]
          },
          {
            id: 'how',
            en: 'any advice?',
            es: 'algun consejo?',
            answers: [
              {
                en: 'one at a time. a palisade keeps them in as well as it keeps us out',
                es: 'de uno en uno. la empalizada tambien los encierra a ellos'
              }
            ]
          }
        ],
        paid: [
          {
            en: 'you are back, and the road is quieter. the crown pays its debts',
            es: 'has vuelto, y el camino esta mas tranquilo. la corona paga sus deudas'
          }
        ],
        already: {
          en: 'you did this before I could ask. the crown pays all the same',
          es: 'lo hiciste antes de que yo lo pidiera. la corona paga igual'
        }
      },
      colossus_awakening: {
        accept: {
          en: 'I will face it',
          es: 'ire a enfrentarlo',
          answer: {
            en: 'three blows, no more. I need to know that stone can be hurt',
            es: 'tres golpes, no mas. necesito saber que la piedra se puede herir'
          }
        },
        decline: {
          en: 'not now',
          es: 'ahora no',
          answer: {
            en: 'then sleep for both of us. I have forgotten how',
            es: 'duerme entonces por los dos. yo ya olvide como se hace'
          }
        },
        offer: [
          {
            id: 'what',
            en: 'what is it?',
            es: 'que es?',
            answers: [
              {
                en: 'a buried guardian of the first rune. older than any crown',
                es: 'un guardian sepultado con la primera runa. mas viejo que toda corona'
              }
            ]
          },
          {
            id: 'fear',
            en: 'are you afraid, sire?',
            es: 'le teme, majestad?',
            answers: [
              {
                en: 'every night. a king who fears nothing is not paying attention',
                es: 'cada noche. un rey que no teme a nada no esta prestando atencion'
              }
            ]
          }
        ],
        active: [
          {
            id: 'where',
            en: 'how do I reach it?',
            es: 'como llego?',
            answers: [
              {
                en: 'the portal is in the north of the wasteland. enter at full health',
                es: 'el portal esta al norte del yermo. entra con la vida entera'
              }
            ]
          },
          {
            id: 'how',
            en: 'how do I survive it?',
            es: 'como sobrevivo?',
            answers: [
              {
                en: 'watch the ground. it warns you before every blow. then step aside',
                es: 'mira el suelo. avisa antes de cada golpe. entonces hazte a un lado'
              }
            ]
          }
        ],
        paid: [
          {
            when: { colossus: true },
            en: 'so it is over. I felt the ground let go',
            es: 'entonces se acabo. senti al suelo soltarse'
          },
          {
            en: 'you struck it three times and you are still breathing. remarkable',
            es: 'lo golpeaste tres veces y sigues respirando. admirable'
          }
        ],
        already: {
          en: 'you did this before I could ask. the crown pays all the same',
          es: 'lo hiciste antes de que yo lo pidiera. la corona paga igual'
        }
      }
    }
  },
  cedric: {
    greet: [
      {
        id: 'hurt',
        when: { hurt: true, hunt: { not: 'ready' } },
        en: 'you are bleeding. sister Alma is west of here, and that is an order',
        es: 'estas sangrando. la hermana Alma esta al oeste, y es una orden'
      },
      {
        id: 'unarmed',
        when: { unarmed: true, hunt: { not: 'ready' } },
        en: 'a hunter with no weapon is called lunch. go and see Brom',
        es: 'un cazador sin arma se llama almuerzo. ve a ver a Brom'
      },
      {
        id: 'first-nox',
        when: { hunt: 'available', first: true, realm: 'nox' },
        en: 'from NOX? mosquitos bite both kingdoms the same. I need a hunter',
        es: 'de NOX? los mosquitos pican igual a los dos reinos. necesito un cazador'
      },
      { id: 'first', when: { hunt: 'available', first: true }, own: true },
      {
        id: 'again',
        when: { hunt: 'available' },
        en: 'still no hunter. still no breakfast',
        es: 'sigo sin cazador. sigo sin desayuno'
      },
      {
        id: 'active-zero',
        when: { hunt: 'active', huntUnder: 1 },
        en: 'not one yet? they are laughing at us, hunter',
        es: 'ni uno todavia? se rien de nosotros, cazador'
      },
      {
        id: 'active-low',
        when: { hunt: 'active', huntUnder: 15 },
        en: 'keep going. the buzzing is lower, I would swear it',
        es: 'sigue asi. el zumbido ha bajado, podria jurarlo'
      },
      {
        id: 'active-high',
        when: { hunt: 'active' },
        en: 'a handful more and I will eat. do not stop now',
        es: 'un punado mas y desayuno. no pares ahora'
      },
      {
        id: 'done',
        when: { hunt: 'done' },
        turn: true,
        en: 'the hunter! today I had two breakfasts in your honor',
        es: 'el cazador! hoy desayune dos veces en tu honor'
      },
      {
        id: 'done-fallen',
        when: { hunt: 'done', colossus: true },
        turn: true,
        en: 'you felled the Colossus? and I was losing sleep over insects',
        es: 'derribaste al Coloso? y yo perdiendo el sueno por insectos'
      },
      {
        id: 'done-ally',
        when: { hunt: 'done', ally: true },
        turn: true,
        en: 'two hunters for the price of one. do not tell the king',
        es: 'dos cazadores al precio de uno. no se lo digas al rey'
      }
    ],
    topics: [
      {
        id: 'gone',
        en: 'are they gone?',
        es: 'se fueron todos?',
        answers: [
          {
            en: 'no. they always come back. but now they know your name',
            es: 'no. siempre vuelven. pero ahora conocen tu nombre'
          }
        ]
      },
      {
        id: 'duel',
        en: 'would you duel me?',
        es: 'te batirias conmigo?',
        answers: [
          {
            en: 'my duty is here. stand beside another hero and challenge them',
            es: 'mi deber esta aqui. ponte junto a otro heroe y desafialo'
          }
        ]
      },
      {
        id: 'statue',
        en: 'who is on the statue?',
        es: 'de quien es la estatua?',
        answers: [
          {
            en: 'all of us. that is why nobody agrees on the nose',
            es: 'de todos. por eso nadie se pone de acuerdo con la nariz'
          }
        ]
      }
    ],
    bye: { en: 'good day, sir', es: 'buen dia, sir' },
    quests: {
      mosquito_hunt: {
        accept: {
          en: 'I am your hunter',
          es: 'soy tu cazador',
          answer: {
            en: 'twenty of them. count out loud, it keeps your courage up',
            es: 'veinte. cuentalos en voz alta, que ayuda al coraje'
          }
        },
        decline: {
          en: 'not now',
          es: 'ahora no',
          answer: {
            en: 'go, then. I shall skip breakfast one more day',
            es: 've, entonces. yo me quedo un dia mas sin desayuno'
          }
        },
        offer: [
          {
            id: 'why',
            en: 'why not you?',
            es: 'por que no vas tu?',
            answers: [
              {
                en: 'I hold the square. if I leave, who looks brave beside the statue?',
                es: 'guardo la plaza. si me voy, quien luce valiente junto a la estatua?'
              }
            ]
          },
          {
            id: 'king',
            when: { story: { chapter: 1, status: 'active' } },
            en: 'I hunt for the king too',
            es: 'ya cazo para el rey',
            answers: [
              {
                en: 'then each mosquito counts twice: once for him, once for me',
                es: 'entonces cada mosquito vale doble: uno para el, otro para mi'
              }
            ]
          }
        ],
        active: [
          {
            id: 'how',
            en: 'any advice?',
            es: 'algun consejo?',
            answers: [
              {
                when: { weapon: 'crossbow' },
                en: 'leave the crossbow at home. they are too fast for it',
                es: 'deja la ballesta en casa. son demasiado rapidos para ella'
              },
              {
                en: 'do not chase them. stand still, cover yourself, let them come',
                es: 'no los persigas. quedate quieto, cubrete y deja que vengan'
              }
            ]
          },
          {
            id: 'where',
            en: 'where are they?',
            es: 'donde estan?',
            answers: [
              {
                en: 'right outside the south gate. you will hear them before you see them',
                es: 'apenas sales por el porton sur. los oiras antes de verlos'
              }
            ]
          }
        ],
        paid: [
          {
            en: 'twenty! I counted the silences. here, you have earned it',
            es: 'veinte! conte los silencios. toma, te lo has ganado'
          }
        ],
        epilogue: {
          en: 'and now, if you will excuse me, breakfast',
          es: 'y ahora, con tu permiso, el desayuno'
        }
      }
    }
  },
  bruno: {
    greet: [
      {
        id: 'broke',
        when: { wounded: true, goldUnder: 3 },
        en: 'no coins? sister Alma heals for free, on the west side. no hard feelings',
        es: 'sin monedas? la hermana Alma cura gratis, al oeste. sin rencores'
      },
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'look at you! sit down before you stain my floor',
        es: 'mira como venis! sentate antes de mancharme el piso'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'wounded',
        when: { wounded: true },
        en: 'three coins, one bed, a whole new hero',
        es: 'tres monedas, una cama y salis como nuevo'
      },
      {
        id: 'ally-hurt',
        when: { allyHurt: true },
        en: 'your companion needs the bed more than you do. same three coins',
        es: 'quien te acompana necesita la cama mas que vos. son tres monedas igual'
      },
      {
        id: 'back',
        turn: true,
        en: 'back already? the water is fresh and the beds are fresher',
        es: 'ya de vuelta? el agua esta fresca y las camas tambien'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'here comes whoever put the Colossus to bed! the water is on me',
        es: 'llego quien mando a dormir al Coloso! el agua va por mi cuenta'
      },
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'you took one of mine! they eat double, I should have warned you',
        es: 'te llevaste a uno de los mios! comen doble, tendria que haberte avisado'
      },
      {
        id: 'nox',
        when: { realm: 'nox' },
        turn: true,
        en: 'NOX! your people like to pay with rumors. here we use coins',
        es: 'NOX! a tu gente le gusta pagar con rumores. aca usamos monedas'
      }
    ],
    topics: [
      {
        id: 'hire',
        when: { ally: false },
        en: 'who can I hire?',
        es: 'a quien contrato?',
        answers: [
          {
            en: 'five of them, one at a time. they charge up front and stay ten fights',
            es: 'son cinco, de a uno por vez. cobran antes y se quedan diez peleas'
          }
        ]
      },
      {
        id: 'news',
        en: 'any news?',
        es: 'que se cuenta?',
        answers: [
          {
            when: { story: { chapter: 1, status: 'available' }, realm: 'runa' },
            en: 'the king is looking for a hero. he looked at me twice. no, thank you',
            es: 'el rey busca un heroe. a mi ya me miro dos veces. no, gracias'
          },
          {
            when: { colossus: true },
            en: 'a gate opened in the ruins. snow behind it. think of the cold drinks',
            es: 'en las ruinas se abrio una puerta. detras hay nieve. pensa en lo fresco'
          },
          {
            en: 'the Colossus snores beyond the portal. at night my glasses dance',
            es: 'el Coloso ronca detras del portal. de noche me bailan los vasos'
          }
        ]
      },
      {
        id: 'menu',
        en: 'what do you serve?',
        es: 'que se toma aca?',
        answers: [
          { en: 'water, soup, and the water from the soup', es: 'agua, sopa, y el agua de la sopa' }
        ]
      },
      {
        id: 'mug',
        en: 'is the mug real gold?',
        es: 'la jarra es de oro?',
        answers: [
          {
            en: 'it is brass. tell anyone and you sleep in the barrel',
            es: 'es de laton. si lo contas, dormis en el barril'
          }
        ]
      }
    ],
    bye: { en: 'see you, Bruno', es: 'nos vemos, Bruno' }
  },
  alma: {
    greet: [
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'sit. breathe. let the light do the rest',
        es: 'sentate. respira. deja que la luz haga el resto'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'wounded',
        when: { wounded: true },
        en: 'small wounds talk too. there. now they are quiet',
        es: 'las heridas chicas tambien hablan. listo. ya se callaron'
      },
      {
        id: 'ally-hurt',
        when: { allyHurt: true },
        en: 'not you, this time. let your companion come closer',
        es: 'esta vez no sos vos. que se acerque quien te acompana'
      },
      {
        id: 'back',
        turn: true,
        en: 'you need nothing from me today. what a good day',
        es: 'hoy no necesitas nada de mi. que buen dia'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'the tower shines steadier since the Colossus fell',
        es: 'la torre alumbra mas firme desde que cayo el Coloso'
      },
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'two shadows at my door. the light enjoys company',
        es: 'dos sombras en mi puerta. a la luz le gusta la compania'
      },
      {
        id: 'nox',
        when: { realm: 'nox' },
        turn: true,
        en: 'the light never asks which gate you came through',
        es: 'la luz no pregunta por que puerta entraste'
      }
    ],
    topics: [
      {
        id: 'fall',
        en: 'what if I fall?',
        es: 'y si caigo?',
        answers: [
          {
            when: { realm: 'nox' },
            en: 'you wake up in NOX, at the moon sanctuary. Ilyra looks after you there',
            es: 'despertas en NOX, en el santuario de la luna. ahi te cuida Ilyra'
          },
          {
            en: 'you wake up here, alive, with fewer coins. nothing else is lost',
            es: 'despertas aca, con vida y menos monedas. no se pierde nada mas'
          }
        ]
      },
      {
        id: 'tower',
        en: 'why the tower?',
        es: 'para que es la torre?',
        answers: [
          {
            en: 'so that whoever is lost can look up and know where home is',
            es: 'para que quien se pierde mire arriba y sepa donde queda su casa'
          }
        ]
      },
      {
        id: 'heart',
        en: 'can we talk?',
        es: 'podemos hablar?',
        answers: [
          {
            en: 'always. which weighs more today, the fear or the sword?',
            es: 'siempre. que pesa mas hoy, el miedo o la espada?'
          }
        ]
      }
    ],
    bye: { en: 'thank you, sister', es: 'gracias, hermana' }
  },
  brom: {
    greet: [
      {
        id: 'unarmed',
        when: { unarmed: true },
        en: 'no weapon? the meadow is not a bakery. pick something',
        es: 'sin arma? la pradera no es una panaderia. elegi algo'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'broke',
        when: { goldUnder: 15 },
        en: 'looking is free. so is touching. taking it home is not',
        es: 'mirar es gratis. tocar tambien. llevartelo, no'
      },
      {
        id: 'hammer',
        when: { weapon: 'warhammer' },
        turn: true,
        en: 'that hammer slows your step. good. let them hear you coming',
        es: 'ese martillo te frena el paso. bien. que te oigan llegar'
      },
      {
        id: 'dagger',
        when: { weapon: 'dagger' },
        turn: true,
        en: 'still with the dagger? it bites fast, but it bites small',
        es: 'todavia con la daga? muerde rapido, pero muerde poco'
      },
      {
        id: 'forged',
        when: { forged: true },
        turn: true,
        en: 'good work on that steel. if it was Sira, do not tell her I said so',
        es: 'buen trabajo el de ese acero. si fue Sira, no le digas que lo dije'
      },
      {
        id: 'back',
        turn: true,
        en: 'clean hands and a full purse? then we understand each other',
        es: 'manos limpias y bolsa llena? entonces nos entendemos'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'you beat that rock and your weapon held? then I did my job',
        es: 'le ganaste a esa piedra y el arma aguanto? entonces hice mi trabajo'
      },
      {
        id: 'nox',
        when: { realm: 'nox' },
        turn: true,
        en: 'NOX steel is pretty. mine is louder',
        es: 'el acero de NOX es lindo. el mio hace mas ruido'
      }
    ],
    topics: [
      {
        id: 'which',
        en: 'which one suits me?',
        es: 'cual me conviene?',
        answers: [
          {
            when: { levelUnder: 2 },
            en: 'the sword. twenty five coins, hits well, does not slow you down',
            es: 'la espada. veinticinco monedas, pega bien y no te frena'
          },
          {
            when: { levelUnder: 4 },
            en: 'the spear. it reaches most of them before they reach you',
            es: 'la lanza. a casi todos les llega antes de que te lleguen'
          },
          {
            en: 'the hammer. slow as winter, but nobody asks for a second one',
            es: 'el martillo. lento como el invierno, pero nadie pide otro golpe'
          }
        ]
      },
      {
        id: 'better',
        en: 'can you improve mine?',
        es: 'mejoras la mia?',
        answers: [
          {
            en: 'not me, my apprentice. Sira, down the street to the east. up to plus three',
            es: 'yo no, mi aprendiz. Sira, por esta calle al este. hasta mas tres'
          }
        ]
      },
      {
        id: 'bows',
        en: 'and the bows?',
        es: 'y los arcos?',
        answers: [
          {
            en: 'for cowards and for wise people. I sell to both',
            es: 'para cobardes y para sabios. les vendo a los dos'
          }
        ]
      }
    ],
    shop: { en: 'show me the weapons', es: 'mostrame las armas' },
    bye: { en: 'back to it, Brom', es: 'me voy, Brom' }
  },
  vera: {
    greet: [
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'that hole is new. let me sell you something to put over it',
        es: 'ese agujero es nuevo. te vendo algo para ponerle encima'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'broke',
        when: { goldUnder: 15 },
        en: 'I do not lend. I do not haggle. I do wait',
        es: 'no fio. no regateo. pero espero'
      },
      {
        id: 'no-armor',
        when: { noArmor: true },
        en: 'you go out there in a shirt? the leather is fifteen coins',
        es: 'salis ahi afuera en camisa? el cuero cuesta quince monedas'
      },
      {
        id: 'no-shield',
        when: { noShield: true },
        en: 'good coat. now put something in the other hand',
        es: 'buen abrigo. ahora ocupa la otra mano'
      },
      {
        id: 'full',
        when: { fullSet: true },
        turn: true,
        en: 'everything in its slot. now you look like my work',
        es: 'cada cosa en su ranura. ahora si pareces obra mia'
      },
      {
        id: 'back',
        turn: true,
        en: 'you have five slots. I can fill four of them',
        es: 'tenes cinco ranuras. yo te lleno cuatro'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'they say you stood under the Colossus. show me the dents',
        es: 'dicen que estuviste abajo del Coloso. mostrame los abollones'
      },
      {
        id: 'nox',
        when: { realm: 'nox' },
        turn: true,
        en: 'Zynrae makes them pretty. I make them so you come back',
        es: 'Zynrae las hace lindas. yo las hago para que vuelvas'
      }
    ],
    topics: [
      {
        id: 'first',
        en: 'shield or armor?',
        es: 'escudo o armadura?',
        answers: [
          {
            en: 'both. but the shield first: two off every blow, for thirty coins',
            es: 'las dos cosas. primero el escudo: dos menos por golpe, treinta monedas'
          }
        ]
      },
      {
        id: 'plate',
        en: 'is plate worth it?',
        es: 'valen las placas?',
        answers: [
          {
            when: { levelUnder: 5 },
            en: 'nothing stops more and nothing weighs more. come back at level five',
            es: 'nada frena mas y nada pesa mas. volve con nivel cinco'
          },
          {
            en: 'one hundred and ten coins. your legs will feel it, your ribs will not',
            es: 'ciento diez monedas. las vas a sentir en las piernas, no en las costillas'
          }
        ]
      },
      {
        id: 'price',
        en: 'why so expensive?',
        es: 'por que tan caro?',
        answers: [
          {
            en: 'because people who bought cheap never come back to complain',
            es: 'porque los que compraron barato no vuelven a quejarse'
          }
        ]
      }
    ],
    shop: { en: 'show me the armor', es: 'mostrame las armaduras' },
    bye: { en: 'thanks, Vera', es: 'gracias, Vera' }
  },
  iris: {
    greet: [
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'my bottles are for the fight. for that wound, sister Alma first',
        es: 'mis frascos son para la pelea. para esa herida, primero la hermana Alma'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'broke',
        when: { goldUnder: 10 },
        en: 'no coins? smelling is free. that one is rosemary',
        es: 'sin monedas? oler es gratis. eso es romero'
      },
      {
        id: 'no-potions',
        when: { potionsUnder: 1 },
        en: 'no potions at all? that is not courage, that is forgetting',
        es: 'ni una pocion? eso no es coraje, es olvido'
      },
      {
        id: 'full',
        when: { potionsFrom: 9 },
        en: 'nine bottles. you clink when you walk. not one more fits',
        es: 'nueve frascos. tintineas al caminar. no entra ni uno mas'
      },
      {
        id: 'back',
        turn: true,
        en: 'careful with that shelf. it is thinking',
        es: 'cuidado con ese estante. esta pensando'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'the Colossus, up close. did it smell of iron or of rain?',
        es: 'el Coloso, de cerca. olia a hierro o a lluvia?'
      },
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'your companion has a strange color. I hope it is the lamp',
        es: 'que color raro tiene quien te acompana. ojala sea el farol'
      },
      {
        id: 'nox',
        when: { realm: 'nox' },
        turn: true,
        en: 'from NOX! did you bring spores? no? next time, then',
        es: 'de NOX! trajiste esporas? no? la proxima, entonces'
      }
    ],
    topics: [
      {
        id: 'smell',
        when: { colossus: true },
        en: 'does magic have a smell?',
        es: 'a que huele la magia?',
        answers: [
          {
            en: 'hot stone. old magic always burns a little at the edges',
            es: 'a piedra caliente. la magia vieja siempre se quema un poco en los bordes'
          }
        ]
      },
      {
        id: 'what',
        en: 'what do potions do?',
        es: 'que hace la pocion?',
        answers: [
          {
            en: 'eight points of wound, closed at once. it tastes like grass',
            es: 'ocho puntos de herida, cerrados en el acto. tiene gusto a pasto'
          }
        ]
      },
      {
        id: 'when',
        en: 'when do I drink it?',
        es: 'cuando la tomo?',
        answers: [
          {
            en: 'in the fight, and early. a bottle in the bag never saved anybody',
            es: 'en plena pelea, y temprano. un frasco guardado nunca salvo a nadie'
          }
        ]
      },
      {
        id: 'nox',
        en: 'mushrooms from NOX?',
        es: 'hongos de NOX?',
        answers: [
          {
            en: 'Mirael sends them. we write long letters about mold. it is lovely',
            es: 'me los manda Mirael. nos escribimos cartas sobre el moho. es hermoso'
          }
        ]
      }
    ],
    shop: { en: 'show me the bottles', es: 'mostrame los frascos' },
    bye: { en: 'thank you, Iris', es: 'gracias, Iris' }
  },
  'nox-priestess': {
    greet: [
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'close your eyes. the dark knows where it hurts',
        es: 'cerra los ojos. la oscuridad sabe donde duele'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'wounded',
        when: { wounded: true },
        en: 'hush. there. the night has taken it',
        es: 'silencio. listo. la noche se lo llevo'
      },
      {
        id: 'ally-hurt',
        when: { allyHurt: true },
        en: 'your companion hides the pain badly. let me have it',
        es: 'quien te acompana esconde mal el dolor. damelo a mi'
      },
      {
        id: 'back',
        turn: true,
        en: 'nothing hurts today. I can hear it from here',
        es: 'hoy no te duele nada. se oye desde aca'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'the mountain stopped shaking. down here we heard the silence first',
        es: 'la montana dejo de temblar. aca abajo oimos primero el silencio'
      },
      {
        id: 'runa',
        when: { realm: 'runa' },
        turn: true,
        en: 'you bring the smell of sunlight. the night forgives it',
        es: 'traes olor a sol. la noche lo perdona'
      }
    ],
    topics: [
      {
        id: 'how',
        en: 'how do you heal?',
        es: 'como curas?',
        answers: [
          {
            en: 'with patience and without candles. wounds are shy',
            es: 'con paciencia y sin velas. las heridas son timidas'
          }
        ]
      },
      {
        id: 'fall',
        en: 'what if I fall?',
        es: 'y si caigo?',
        answers: [
          {
            when: { realm: 'nox' },
            en: 'you wake up here, with fewer coins and all of your things',
            es: 'despertas aca, con menos monedas y todas tus cosas'
          },
          {
            en: 'then sister Alma opens her door for you, in RUNA. it is the same work',
            es: 'entonces te abre la puerta la hermana Alma, en RUNA. es el mismo oficio'
          }
        ]
      },
      {
        id: 'hear',
        en: 'what do you hear?',
        es: 'que escuchas?',
        answers: [
          {
            en: 'roots, water, and someone who has not slept. is it you?',
            es: 'raices, agua, y alguien que no durmio. sos vos?'
          }
        ]
      }
    ],
    bye: { en: 'good night, Ilyra', es: 'buenas noches, Ilyra' }
  },
  'nox-merchant': {
    greet: [
      {
        id: 'broke',
        when: { wounded: true, goldUnder: 3 },
        en: 'no coins? Ilyra heals for nothing. suspicious, if you ask me',
        es: 'sin monedas? Ilyra cura por nada. sospechoso, si me preguntas'
      },
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'you are leaking. three coins, and nobody saw you like this',
        es: 'estas goteando. tres monedas, y nadie te vio asi'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'wounded',
        when: { wounded: true },
        en: 'a bed, three coins, no questions. questions cost extra',
        es: 'una cama, tres monedas, ninguna pregunta. las preguntas van aparte'
      },
      {
        id: 'ally-hurt',
        when: { allyHurt: true },
        en: 'the one beside you is limping. the bed costs the same',
        es: 'quien va con vos renguea. la cama sale lo mismo'
      },
      {
        id: 'back',
        turn: true,
        en: 'you were never here, and neither was I. what will it be?',
        es: 'vos nunca estuviste aca, y yo tampoco. que va a ser?'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'I sold the fall of the Colossus before it touched the ground',
        es: 'vendi la caida del Coloso antes de que tocara el suelo'
      },
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'you hired someone. I know for how much. I always know',
        es: 'contrataste a alguien. se por cuanto. siempre lo se'
      },
      {
        id: 'runa',
        when: { realm: 'runa' },
        turn: true,
        en: 'from RUNA, by the boots. keep your voice low and your purse lower',
        es: 'de RUNA, por las botas. habla bajo y guarda mejor la bolsa'
      }
    ],
    topics: [
      {
        id: 'hire',
        when: { ally: false },
        en: 'who can I hire?',
        es: 'a quien contrato?',
        answers: [
          {
            en: 'the same five as in RUNA. here, at least, nobody will ask why',
            es: 'los mismos cinco que en RUNA. aca, por lo menos, nadie pregunta para que'
          }
        ]
      },
      {
        id: 'rumor',
        en: 'any rumors?',
        es: 'algun rumor?',
        answers: [
          {
            when: { colossus: true },
            en: 'past the ruins, a tower where every floor speaks another tongue',
            es: 'pasando las ruinas, una torre donde cada piso habla otra lengua'
          },
          {
            en: 'the Colossus carries one shard. only one. think about who wants it',
            es: 'el Coloso lleva una esquirla. una sola. pensa en quien la quiere'
          }
        ]
      },
      {
        id: 'free',
        en: 'and one for free?',
        es: 'y uno gratis?',
        answers: [
          {
            en: 'free: the crypt has three floors. what waits below, I charge for',
            es: 'gratis: la cripta tiene tres pisos. lo que espera abajo, lo cobro'
          }
        ]
      }
    ],
    bye: { en: 'I was never here', es: 'nunca estuve aca' }
  },
  'nox-smith': {
    greet: [
      {
        id: 'unarmed',
        when: { unarmed: true },
        en: 'empty hands. I can wait. your enemies cannot',
        es: 'manos vacias. yo puedo esperar. tus enemigos no'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'shard',
        when: { shard: true },
        en: 'you carry a shard of the Colossus. do not breathe on it',
        es: 'llevas una esquirla del Coloso. no le respires encima'
      },
      {
        id: 'plus5',
        when: { plusFrom: 5 },
        turn: true,
        en: 'plus five. I have nothing left to teach it',
        es: 'mas cinco. ya no tengo nada que ensenarle'
      },
      {
        id: 'plus3',
        when: { plusFrom: 3, plusUnder: 5 },
        turn: true,
        en: 'plus three. there Sira stops. there I begin',
        es: 'mas tres. ahi termina Sira. ahi empiezo yo'
      },
      {
        id: 'back',
        turn: true,
        en: 'speak softly. the blade is cooling',
        es: 'habla bajo. la hoja se esta enfriando'
      },
      {
        id: 'fallen',
        when: { colossus: true, shard: false },
        turn: true,
        en: 'the Colossus had one shard to give. I hope it was well spent',
        es: 'el Coloso tenia una sola esquirla. espero que este bien gastada'
      },
      {
        id: 'runa',
        when: { realm: 'runa' },
        turn: true,
        en: 'your smiths shout at the metal. I listen to it',
        es: 'tus herreros le gritan al metal. yo lo escucho'
      }
    ],
    topics: [
      {
        id: 'need',
        en: 'what do you need?',
        es: 'que hace falta?',
        answers: [
          {
            en: 'bone, iron, steel, crypt runes. for the last step, the Colossus',
            es: 'hueso, hierro, acero, runas de cripta. para el ultimo paso, el Coloso'
          }
        ]
      },
      {
        id: 'fail',
        en: 'can it fail?',
        es: 'puede salir mal?',
        answers: [
          {
            en: 'no. I do not play dice with metal',
            es: 'no. con el metal no se juega a los dados'
          }
        ]
      },
      {
        id: 'temper',
        en: 'what is tempering?',
        es: 'que es templar?',
        answers: [
          {
            en: 'a choice: quick, heavy or long. you change the style, not the strength',
            es: 'una eleccion: rapida, pesada o larga. cambia el estilo, no la fuerza'
          }
        ]
      }
    ],
    shop: { en: 'to the forge', es: 'a la forja' },
    bye: { en: 'silence, then', es: 'silencio, entonces' }
  },
  'nox-armorer': {
    greet: [
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'you let a blow in. do not make a habit of it',
        es: 'dejaste entrar un golpe. que no se te haga costumbre'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'broke',
        when: { goldUnder: 15 },
        en: 'the price is exact. so am I',
        es: 'el precio es exacto. yo tambien'
      },
      {
        id: 'no-armor',
        when: { noArmor: true },
        en: 'no shell? even snails plan better',
        es: 'sin caparazon? hasta un caracol planea mejor'
      },
      {
        id: 'no-shield',
        when: { noShield: true },
        en: 'half a shell is a broken shell. your other hand is empty',
        es: 'medio caparazon es un caparazon roto. te falta la otra mano'
      },
      {
        id: 'full',
        when: { fullSet: true },
        turn: true,
        en: 'closed, silent, correct. try not to scratch it',
        es: 'cerrada, silenciosa, correcta. trata de no rayarla'
      },
      {
        id: 'back',
        turn: true,
        en: 'stand up straight. the mountain manages',
        es: 'parate derecho. la montana puede'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'you stood under the Colossus and you are not dust. good armor',
        es: 'estuviste abajo del Coloso y no sos polvo. buena armadura'
      },
      {
        id: 'runa',
        when: { realm: 'runa' },
        turn: true,
        en: 'dawn people wear armor as if they were apologizing',
        es: 'la gente del alba lleva la armadura como pidiendo perdon'
      }
    ],
    topics: [
      {
        id: 'which',
        en: 'what do I need?',
        es: 'que me hace falta?',
        answers: [
          {
            when: { levelUnder: 3 },
            en: 'leather and a cap. thirty five coins, and you lose no speed',
            es: 'cuero y capucha. treinta y cinco monedas, y no perdes velocidad'
          },
          {
            when: { levelUnder: 5 },
            en: 'chainmail. three off every blow. you will walk slower and longer',
            es: 'cota de malla. tres menos por golpe. vas a andar mas lento y mas lejos'
          },
          {
            en: 'plate. five off every blow. nothing on my wall stops more',
            es: 'placas. cinco menos por golpe. nada en mi pared frena mas'
          }
        ]
      },
      {
        id: 'bone',
        en: 'is it really bone?',
        es: 'es hueso de verdad?',
        answers: [
          {
            en: 'it is what the mountain would wear if it went to war',
            es: 'es lo que se pondria la montana si fuera a la guerra'
          }
        ]
      },
      {
        id: 'vera',
        en: 'do you know Vera?',
        es: 'conoces a Vera?',
        answers: [
          {
            en: 'I know her rivets. too many. they hold, I admit it',
            es: 'conozco sus remaches. demasiados. aguantan, lo admito'
          }
        ]
      }
    ],
    shop: { en: 'show me the shells', es: 'mostrame los caparazones' },
    bye: { en: 'I will stand straight', es: 'me paro derecho' }
  },
  'nox-alchemist': {
    greet: [
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'you are dripping on the spores. that wound is for Ilyra, not for a bottle',
        es: 'goteas sobre las esporas. esa herida es para Ilyra, no para un frasco'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'broke',
        when: { goldUnder: 10 },
        en: 'ten coins. the mushrooms do not accept promises',
        es: 'diez monedas. los hongos no aceptan promesas'
      },
      {
        id: 'no-potions',
        when: { potionsUnder: 1 },
        en: 'your bag is silent. mine whispers. let us fix yours',
        es: 'tu bolsa esta callada. la mia susurra. arreglemos la tuya'
      },
      {
        id: 'full',
        when: { potionsFrom: 9 },
        en: 'nine. a tenth would be greed, and it would not fit',
        es: 'nueve. la decima seria codicia, y ademas no entra'
      },
      {
        id: 'back',
        turn: true,
        en: 'you came back. the mushrooms said you would',
        es: 'volviste. los hongos ya lo habian dicho'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'the night it fell, the spores drifted upward. I wrote it down',
        es: 'la noche en que cayo, las esporas subieron. lo deje anotado'
      },
      {
        id: 'runa',
        when: { realm: 'runa' },
        turn: true,
        en: 'walk slowly, dawn one. some of our lanterns are alive',
        es: 'camina despacio, gente del alba. algunos faroles estan vivos'
      }
    ],
    topics: [
      {
        id: 'what',
        en: 'what do potions do?',
        es: 'que hace la pocion?',
        answers: [
          {
            en: 'eight points of wound, closed without fire. no sting, no mark',
            es: 'ocho puntos de herida, cerrados sin fuego. ni ardor ni marca'
          }
        ]
      },
      {
        id: 'talk',
        en: 'do mushrooms talk?',
        es: 'los hongos hablan?',
        answers: [
          {
            en: 'slowly. one word each winter. this time it was no',
            es: 'despacio. una palabra por invierno. esta vez fue no'
          }
        ]
      },
      {
        id: 'iris',
        en: 'do you know Iris?',
        es: 'conoces a Iris?',
        answers: [
          {
            en: 'she sends rosemary, I send spores. neither of us sleeps much',
            es: 'ella manda romero, yo mando esporas. ninguna de las dos duerme mucho'
          }
        ]
      }
    ],
    shop: { en: 'show me the elixirs', es: 'mostrame los elixires' },
    bye: { en: 'goodbye, mushrooms', es: 'adios, hongos' }
  },
  eira: {
    greet: [
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'you are bleeding. RUNA is west of here, and its church is free',
        es: 'estas sangrando. RUNA queda al oeste, y la iglesia es gratis'
      },
      {
        id: 'unarmed',
        when: { unarmed: true },
        en: 'no weapon, out here? walk back to the gate. I saw nothing',
        es: 'sin arma, por aca? volve al porton. yo no vi nada'
      },
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'ch1',
        when: { story: { chapter: 1, status: 'active' } },
        en: 'mosquitos? stay near the gate of RUNA. they come on their own',
        es: 'mosquitos? quedate cerca del porton de RUNA. vienen solos'
      },
      {
        id: 'ch2',
        when: { story: { chapter: 2, status: 'active' } },
        en: 'raiders? follow the road east and look for wooden towers',
        es: 'saqueadores? segui el camino al este y busca torres de madera'
      },
      {
        id: 'ch3',
        when: { story: { chapter: 3, status: 'active' } },
        en: 'the portal is far, to the northeast. rest before you cross it',
        es: 'el portal queda lejos, al noreste. descansa antes de cruzarlo'
      },
      {
        id: 'back',
        turn: true,
        en: 'still in one piece. the road likes you',
        es: 'seguis en una pieza. le caes bien al camino'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'the ground is quiet now. even the mosquitos look confused',
        es: 'el suelo quedo quieto. hasta los mosquitos parecen confundidos'
      },
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'two sets of tracks. that is how I like to read the road',
        es: 'dos pares de huellas. asi me gusta leer el camino'
      },
      {
        id: 'nox',
        when: { realm: 'nox' },
        turn: true,
        en: 'NOX boots. the road belongs to both kingdoms, and so does my post',
        es: 'botas de NOX. el camino es de los dos reinos, y mi puesto tambien'
      }
    ],
    topics: [
      {
        id: 'crypt',
        en: 'where is the crypt?',
        es: 'donde esta la cripta?',
        answers: [
          {
            en: 'at the crossing, turn south. clear each floor or the stairs stay shut',
            es: 'en el cruce, al sur. limpia cada piso o la escalera no se abre'
          }
        ]
      },
      {
        id: 'stones',
        en: 'can I travel faster?',
        es: 'hay como ir mas rapido?',
        answers: [
          {
            en: 'pass by a waystone and it remembers you. then jump from one to another',
            es: 'pasa junto a una piedra de viaje y te recuerda. despues saltas entre ellas'
          }
        ]
      },
      {
        id: 'beasts',
        en: 'what lives out here?',
        es: 'que vive por aca?',
        answers: [
          {
            en: 'mosquitos by the gate, golems farther out. neither likes visitors',
            es: 'mosquitos junto al porton, golems mas lejos. a nadie le gustan las visitas'
          }
        ]
      },
      {
        id: 'alone',
        en: "aren't you bored here?",
        es: 'no te aburris aca?',
        answers: [
          {
            en: 'the road talks. and you, why do you walk it?',
            es: 'el camino habla. y vos, por que lo caminas?'
          }
        ]
      }
    ],
    bye: { en: 'safe roads, Eira', es: 'buen camino, Eira' }
  },
  lina: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'you walk like someone with a plan. I walk like someone with a knee',
        es: 'caminas como quien tiene un plan. yo camino como quien tiene una rodilla'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'no tremors today. my cups do not know what to do',
        es: 'hoy no tiembla nada. mis tazas no saben que hacer'
      }
    ]
  },
  roan: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'nox',
        when: { realm: 'nox' },
        turn: true,
        en: 'someone from NOX. you may pass. I will be counting your steps',
        es: 'gente de NOX. podes pasar. voy a contarte los pasos'
      },
      {
        id: 'back',
        turn: true,
        en: 'eyes open, blade low. the king is in, if you have business',
        es: 'ojos abiertos, arma baja. el rey esta, si tenes algun asunto'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'quiet nights since the Colossus fell. I do not trust them',
        es: 'noches tranquilas desde que cayo el Coloso. no me fio'
      }
    ]
  },
  nora: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'touch every waystone you find. your feet will write to thank you',
        es: 'toca cada piedra de viaje que veas. tus pies te lo van a agradecer'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'they say there is snow past the ruins. my bag is already packed',
        es: 'dicen que hay nieve pasando las ruinas. ya tengo la bolsa lista'
      }
    ]
  },
  teo: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'do not step on that one, please. it took me two springs',
        es: 'esa no la pises, por favor. me llevo dos primaveras'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'the roses opened. nothing shakes them at night anymore',
        es: 'se abrieron las rosas. ya nada las sacude de noche'
      }
    ]
  },
  elian: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'king',
        when: { story: { chapter: 1, status: 'available' }, realm: 'runa' },
        en: 'hear ye! the king seeks a hero! yes, you. do not look behind you',
        es: 'atencion! el rey busca un heroe! si, vos. no mires para atras'
      },
      {
        id: 'back',
        turn: true,
        en: 'news of the day: you are here! I shall announce it at once',
        es: 'noticia del dia: estas aca! la anuncio ya mismo'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'hear ye! the Colossus has fallen! I have no voice left to say it',
        es: 'atencion! cayo el Coloso! ya no me queda voz para decirlo'
      }
    ]
  },
  mara: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'eat something. heroes faint on an empty stomach, and knights do too',
        es: 'come algo. los heroes se desmayan sin comer, y los caballeros tambien'
      },
      {
        id: 'hunt',
        when: { hunt: 'done' },
        turn: true,
        en: 'Cedric finally came for breakfast. he ate like three knights',
        es: 'Cedric por fin vino a desayunar. comio como tres caballeros'
      }
    ]
  },
  gael: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'north is up. you would be surprised how often I have to say it',
        es: 'el norte es arriba. te sorprenderia cuantas veces lo tengo que decir'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'I need a bigger page. there is a whole continent past the ruins',
        es: 'necesito una hoja mas grande. hay un continente entero pasando las ruinas'
      }
    ]
  },
  ines: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'no-potions',
        when: { potionsUnder: 1 },
        en: 'no potions? Iris is across town, to the east. say I sent you',
        es: 'sin pociones? Iris esta en la otra punta, al este. decile que vas de mi parte'
      },
      {
        id: 'back',
        turn: true,
        en: 'lavender. it will not save your life, but it will let you sleep',
        es: 'lavanda. no te salva la vida, pero te deja dormir'
      }
    ]
  },
  tadeo: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'every lamp has a name. that one is Bruno. it drips',
        es: 'cada farol tiene nombre. ese es Bruno. gotea'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'not one lamp has gone out since the ground went quiet',
        es: 'desde que el suelo se calmo no se apago ni un farol'
      }
    ]
  },
  olmo: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'for complaints, form three. for praise, form nine. nobody asks for nine',
        es: 'para quejas, formulario tres. para elogios, el nueve. nadie pide el nueve'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'the council approves your victory. it will be official in three winters',
        es: 'el consejo aprueba tu victoria. sera oficial en tres inviernos'
      }
    ]
  },
  sira: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'plus3',
        when: { plusFrom: 3 },
        turn: true,
        en: 'that is as far as I go. for more, see Theryn, in NOX',
        es: 'hasta aca llego yo. para mas, anda con Theryn, en NOX'
      },
      {
        id: 'bones',
        when: { bonesUnder: 3, plusUnder: 1 },
        turn: true,
        en: 'three bones and twenty coins, and it is plus one. skeletons have spares',
        es: 'tres huesos y veinte monedas, y queda mas uno. a los esqueletos les sobran'
      },
      {
        id: 'back',
        turn: true,
        en: 'Brom says my edges are almost good. almost!',
        es: 'Brom dice que mis filos son casi buenos. casi!'
      }
    ]
  },
  'nox-sentinel': {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'I have not blinked since you left',
        es: 'no parpadee desde que te fuiste'
      },
      {
        id: 'runa',
        when: { realm: 'runa' },
        turn: true,
        en: 'RUNA again. keep the good manners and the blade where they are',
        es: 'otra vez RUNA. deja los buenos modales y el arma donde estan'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'the mountain is still. I do not like it, but I respect it',
        es: 'la montana esta quieta. no me gusta, pero lo respeto'
      }
    ]
  },
  'nox-mycologist': {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'mind the small ones. they are listening',
        es: 'cuidado con los chiquitos. estan escuchando'
      },
      {
        id: 'runa',
        when: { realm: 'runa' },
        turn: true,
        en: 'the sun makes people hurry. stay with the mushrooms a while',
        es: 'el sol apura a la gente. quedate un rato con los hongos'
      }
    ]
  },
  dara: {
    greet: [
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'you already have company. if it snores, come and find me',
        es: 'ya tenes compania. si ronca, veni a buscarme'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'you brought down the Colossus? and I am still on mosquitoes',
        es: 'volteaste al Coloso? y yo sigo con los mosquitos'
      }
    ]
  },
  bastian: {
    greet: [
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'you hired someone else? no hard feelings. those cost extra',
        es: 'contrataste a otra persona? sin rencor. el rencor va aparte'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'if you brought down the Colossus, you can afford me',
        es: 'si volteaste al Coloso, podes pagarme'
      }
    ]
  },
  yara: {
    greet: [
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'two people make noise. with me it would be half',
        es: 'dos hacen ruido. conmigo seria la mitad'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'since it fell, the wind has the wastes to itself',
        es: 'desde que cayo, el yermo es todo del viento'
      }
    ]
  },
  odo: {
    greet: [
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'you have someone. good. I was about to take a nap',
        es: 'ya tenes a alguien. bien. estaba por dormir la siesta'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'you broke the big one without me. I am almost offended',
        es: 'rompiste al grande sin mi. casi me ofendo'
      }
    ]
  },
  vaelis: {
    greet: [
      {
        id: 'ally',
        when: { ally: true },
        turn: true,
        en: 'you walk with another. the moon saw it before I did',
        es: 'vas con otra persona. la luna lo vio antes que yo'
      },
      {
        id: 'fallen',
        when: { colossus: true },
        turn: true,
        en: 'the portal hums lower now. something in there is mourning',
        es: 'el portal zumba mas bajo. algo ahi adentro esta de luto'
      }
    ]
  },
  hermitana: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'you are bleeding. the waystone takes you home, and home has a church',
        es: 'estas sangrando. la piedra de viaje te lleva a casa, y ahi hay quien cure'
      },
      {
        id: 'back',
        turn: true,
        en: 'the snow remembers nobody. the waystones do',
        es: 'la nieve no recuerda a nadie. las piedras de viaje si'
      }
    ]
  },
  peregrino: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'summit',
        when: { summit: true },
        en: 'you went to the top and came back. say something. I understood you!',
        es: 'llegaste arriba y volviste. deci algo. te entendi!'
      },
      {
        id: 'back',
        turn: true,
        en: 'I have walked around the tower nine times. I have not gone in yet',
        es: 'le di nueve vueltas a la torre. todavia no entre'
      }
    ]
  },
  pescadora: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'hurt',
        when: { hurt: true },
        en: 'you are shaking. keep walking. sitting down is how the ice wins',
        es: 'estas temblando. segui caminando. sentarse es dejar ganar al hielo'
      },
      {
        id: 'back',
        turn: true,
        en: 'quiet. there is a fish making up its mind',
        es: 'silencio. hay un pez que lo esta pensando'
      }
    ]
  },
  nabu: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'I carved your name on a brick. if it is misspelled, do not tell me',
        es: 'grabe tu nombre en un ladrillo. si esta mal escrito, no me digas'
      }
    ]
  },
  enhedu: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'back',
        turn: true,
        en: 'that echo called you by three names. all of them wrong',
        es: 'ese eco te llamo de tres maneras. las tres mal'
      }
    ]
  },
  tabni: {
    greet: [
      { id: 'first', when: { first: true }, own: true },
      {
        id: 'down',
        when: { doorkeeper: 'down' },
        en: 'you silenced my door. I do not know whether to thank you',
        es: 'callaste a mi puerta. no se si darte las gracias'
      },
      {
        id: 'back',
        turn: true,
        en: 'good bronze, bad manners. I only made the bronze',
        es: 'buen bronce, malos modales. yo solo hice el bronce'
      }
    ]
  }
}

module.exports = { DIALOGOS }
