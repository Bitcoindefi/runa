'use strict'

/**
 * Lo que dice cada persona segun como va la partida.
 *
 * Solo datos: lib/hablar.js decide cual toca. Cada persona tiene:
 *
 * - `greet`: sus saludos, en orden. Gana el primero cuyo `when` se cumple. Los que
 *   llevan `turn` solo entran si no gano ninguno, y se turnan. `own` es la linea que
 *   la persona ya tiene en su mapa (lib/map.js, lib/field.js): no se copia aca.
 * - `paid`: lo que dice al pagar cada mision, en vez del saludo.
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
    paid: {
      king_trial: [
        {
          en: 'three fewer. and you came back on your feet, which is the hard part',
          es: 'tres menos. y has vuelto de pie, que es lo mas dificil'
        }
      ],
      barbarian_raid: [
        {
          en: 'you are back, and the road is quieter. the crown pays its debts',
          es: 'has vuelto, y el camino esta mas tranquilo. la corona paga sus deudas'
        }
      ],
      colossus_awakening: [
        {
          when: { colossus: true },
          en: 'so it is over. I felt the ground let go',
          es: 'entonces se acabo. senti al suelo soltarse'
        },
        {
          en: 'you struck it three times and you are still breathing. remarkable',
          es: 'lo golpeaste tres veces y sigues respirando. admirable'
        }
      ]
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
    paid: {
      mosquito_hunt: [
        {
          en: 'twenty! I counted the silences. here, you have earned it',
          es: 'veinte! conte los silencios. toma, te lo has ganado'
        }
      ]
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
    ]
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
    ]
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
    ]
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
    ]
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
    ]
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
    ]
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
    ]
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
    ]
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
    ]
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
    ]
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
    ]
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
