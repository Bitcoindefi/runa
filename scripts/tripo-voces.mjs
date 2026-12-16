// Lo que dicen los monstruos durante la pelea, en ingles y en castellano: una
// personalidad por monstruo, unas frases cortas por momento de la pelea y como
// suena cada voz (para disenarla en ElevenLabs).
//
//  - LINES: por monstruo y por evento, pares [ingles, castellano] alineados: la
//    frase n de un idioma dice lo mismo que la n del otro.
//  - createPicker: elige que frase dice cada uno, con una espera por monstruo,
//    sin repetir la ultima y con prioridad para el contacto y la muerte. Usa una
//    semilla: las pruebas salen siempre igual.
//  - El manifiesto (assets/voces/manifest.json) dice que mp3 hay para cada
//    frase. Lo arma scripts/generar-voces.mjs; validateManifest lo revisa.
//
// Sin three.js ni el juego: .mjs para que las pruebas lo carguen en Bare.

export const LANGS = ['en', 'es']

// Los momentos de la pelea en que habla un monstruo.
export const EVENTS = [
  'contact',
  'monster_hits',
  'monster_hurt',
  'monster_low',
  'player_low',
  'player_potion',
  'player_guard',
  'player_retreat',
  'monster_death'
]
// El Coloso ademas avisa sus golpes, ruge al cambiar de fase y se despide.
export const BOSS = 'colossus'
export const BOSS_EVENTS = [...EVENTS, 'windup_slam', 'windup_sweep', 'phase_change', 'defeated']

// Lo que pasa por encima de la espera: no se pierde nunca.
export const PRIORITY = ['contact', 'monster_death', 'phase_change', 'defeated']
// Segundos entre dos frases del mismo monstruo.
export const COOLDOWN = 3
// Los golpes pasan en cada turno: no todos llevan frase.
export const CHANCE = {
  monster_hits: 0.7,
  monster_hurt: 0.6,
  windup_slam: 0.85,
  windup_sweep: 0.85
}
// Lo mas largo de una frase: se lee en un globo y se dice en un respiro.
export const MAX_WORDS = 8
export const MAX_CHARS = 60
// Vida por debajo de la cual hablan de monster_low y player_low.
export const LOW = 0.3

// Como habla cada uno. voice: el pedido para ElevenLabs Voice Design (genero,
// edad, timbre, acento, ritmo) y los ajustes de la voz al generar (speed de 0,7
// a 1,2; stability de 0 a 1). color: el borde del globo. fx (opcional): el
// efecto de ffmpeg que se aplica despues de Text to Speech, uno de
// scripts/voces-efectos.mjs.
export const MONSTERS = {
  espectro: {
    name: ['Spectre', 'Espectro'],
    personality: 'A bored, sarcastic ghost that arrived by update and haunts out of spite.',
    color: '#7ff8ff',
    voice: {
      gender: 'female',
      age: 'ageless, sounds like a young adult',
      timbre: 'airy, breathy whisper with a faint ghostly echo',
      accent: 'soft British',
      pace: 'slow and drifting',
      speed: 0.9,
      stability: 0.45
    }
  },
  mosquito: {
    name: ['Mosquito', 'Mosquito'],
    personality: 'A tiny, whiny bloodsucker who thinks the hero is an all-you-can-eat buffet.',
    color: '#e05ad0',
    voice: {
      gender: 'male',
      age: 'adult',
      timbre: 'tiny, high-pitched, nasal and whiny with a buzzing edge',
      accent: 'neutral American',
      pace: 'fast and jittery',
      speed: 1.15,
      stability: 0.3
    },
    // Voice Design no hace el zumbido: la voz sube, se afina y aletea, con un
    // zumbido de ala debajo.
    fx: 'mosquito'
  },
  golem: {
    name: ['Golem', 'Golem'],
    personality: 'A slow stone guardian, very proud of how far its arm reaches.',
    color: '#b2a174',
    voice: {
      gender: 'male',
      age: 'ancient',
      timbre: 'very deep, gravelly, grinding like rocks, monotone',
      accent: 'neutral',
      pace: 'very slow, long pauses between words',
      speed: 0.75,
      stability: 0.8
    }
  },
  barbarian_raider: {
    name: ['Barbarian raider', 'Saqueador barbaro'],
    personality: 'A loud frontier raider who loves his axe more than people.',
    color: '#d0773a',
    voice: {
      gender: 'male',
      age: 'around 30',
      timbre: 'gruff, rough and shouty, a bit hoarse',
      accent: 'Nordic',
      pace: 'medium, punchy',
      speed: 1.05,
      stability: 0.4
    }
  },
  barbarian_thrower: {
    name: ['Barbarian thrower', 'Lanzador barbaro'],
    personality: 'A cocky javelin thrower who taunts from behind the palisade.',
    color: '#d8c090',
    voice: {
      gender: 'male',
      age: 'early 20s',
      timbre: 'gruff but nasal, mocking and cheeky',
      accent: 'Nordic',
      pace: 'quick',
      speed: 1.1,
      stability: 0.4
    }
  },
  barbarian_chief: {
    name: ['Barbarian chief', 'Caudillo barbaro'],
    personality: 'The camp chief, covered in stolen trophies, who wants yours too.',
    color: '#c0392b',
    voice: {
      gender: 'male',
      age: 'around 50',
      timbre: 'booming, deep and gravelly, commanding',
      accent: 'Nordic',
      pace: 'slow and heavy',
      speed: 0.9,
      stability: 0.6
    }
  },
  slime: {
    name: ['Slime', 'Slime'],
    personality: 'A weak, cheerful blob that just wants a hug (and to digest you).',
    color: '#6fdc6f',
    voice: {
      gender: 'neutral',
      age: 'childlike',
      timbre: 'bubbly, wet and gurgly, squishy and sweet',
      accent: 'neutral American',
      pace: 'bouncy, medium fast',
      speed: 1.1,
      stability: 0.35
    }
  },
  skeleton: {
    name: ['Skeleton', 'Esqueleto'],
    personality: 'A reanimated crypt guard on an eternal night shift, tired and deadpan.',
    color: '#e8e2c8',
    voice: {
      gender: 'male',
      age: 'middle-aged',
      timbre: 'hollow, dry and raspy, rattly, deadpan',
      accent: 'neutral American',
      pace: 'moderate, bored',
      speed: 0.95,
      stability: 0.55
    }
  },
  skeleton_knight: {
    name: ['Skeleton knight', 'Caballero esqueleto'],
    personality: 'A rusted knight whose oath outlived his flesh: formal and honorable.',
    color: '#9aa4b0',
    voice: {
      gender: 'male',
      age: 'old',
      timbre: 'hollow and raspy with a metallic echo, dignified',
      accent: 'old English, formal',
      pace: 'measured',
      speed: 0.9,
      stability: 0.7
    }
  },
  skeleton_archer: {
    name: ['Skeleton archer', 'Arquero esqueleto'],
    personality: 'A sniper of the burial halls who counts every arrow out loud.',
    color: '#d8c090',
    voice: {
      gender: 'male',
      age: 'adult',
      timbre: 'thin, hollow and raspy, a sly whisper',
      accent: 'neutral',
      pace: 'precise and calm',
      speed: 0.95,
      stability: 0.6
    }
  },
  skeleton_elite: {
    name: ['Elite skeleton', 'Esqueleto de elite'],
    personality: 'The black guard of the skeleton king: cold, zealous, military.',
    color: '#5a5f78',
    voice: {
      gender: 'male',
      age: 'adult',
      timbre: 'deep, hollow and raspy, a clipped military bark',
      accent: 'neutral',
      pace: 'clipped and fast',
      speed: 1.0,
      stability: 0.7
    }
  },
  skeleton_king: {
    name: ['Skeleton king', 'Rey esqueleto'],
    personality: 'The undead sovereign of the third level: theatrical, vain and grand.',
    color: '#e8b84a',
    voice: {
      gender: 'male',
      age: 'very old',
      timbre: 'hollow, raspy and regal, theatrical, echoing in a throne room',
      accent: 'posh British',
      pace: 'slow and grandiose',
      speed: 0.9,
      stability: 0.45
    }
  },
  colossus: {
    name: ['Colossus', 'Coloso'],
    personality: 'An ancient stone guardian woken by a cracked rune: speaks like a landslide.',
    color: '#ff9a40',
    voice: {
      gender: 'male',
      age: 'ancient, timeless',
      timbre: 'huge, extremely deep, rumbling like an earthquake, booming',
      accent: 'neutral',
      pace: 'very slow, heavy pauses',
      speed: 0.75,
      stability: 0.8
    }
  },
  // El Capitulo Cero (lib/chapter-zero/foes.js): las criaturas de Hiperborea,
  // las de Babel y los siete guardianes de la torre, uno por piso. Pelean en la
  // misma pelea 3D del campo, asi que hablan con los mismos eventos.
  lobo_boreal: {
    name: ['Boreal wolf', 'Lobo boreal'],
    personality: 'A pack hunter of the white pine forests: growls more than it talks.',
    color: '#c8d6e5',
    voice: {
      gender: 'male',
      age: 'young adult',
      timbre: 'low growling, husky and breathy, snarling like a wolf',
      accent: 'neutral',
      pace: 'quick, panting',
      speed: 1.05,
      stability: 0.35
    }
  },
  espectro_de_escarcha: {
    name: ['Frost phantom', 'Fantasma de escarcha'],
    personality: 'The north wind given a shape: it whispers, chills and strikes from afar.',
    color: '#a8e6ff',
    voice: {
      gender: 'female',
      age: 'ageless',
      timbre: 'icy, breathy whisper like wind whistling through ice',
      accent: 'neutral',
      pace: 'slow, drawn out hisses',
      speed: 0.85,
      stability: 0.4
    }
  },
  centinela_runico: {
    name: ['Runic sentinel', 'Centinela rúnico'],
    personality:
      'A rune-carved stone sentinel guarding the tower roads: slow, formal, far-reaching.',
    color: '#7fa0ff',
    voice: {
      gender: 'male',
      age: 'ancient construct',
      timbre: 'deep, resonant and stony with a faint magical hum, mechanical',
      accent: 'neutral',
      pace: 'slow, measured and clipped',
      speed: 0.8,
      stability: 0.75
    }
  },
  albanil_maldito: {
    name: ['Cursed bricklayer', 'Albañil maldito'],
    personality: 'A cursed bricklayer still laying bricks for a tower no one ever finished.',
    color: '#b07850',
    voice: {
      gender: 'male',
      age: 'middle-aged',
      timbre: 'dusty, hoarse, tired and grumbling',
      accent: 'neutral working-class',
      pace: 'moderate, with weary sighs',
      speed: 0.95,
      stability: 0.5
    }
  },
  eco: {
    name: ['Echo', 'Eco'],
    personality: 'A hollow echo that repeats the last word it heard, in a forgotten tongue.',
    color: '#c39bff',
    voice: {
      gender: 'neutral',
      age: 'ageless',
      timbre: 'hollow, distant, reverberating eerie whisper',
      accent: 'neutral',
      pace: 'slow, trailing off and repeating',
      speed: 0.85,
      stability: 0.35
    }
  },
  capataz_de_ladrillo: {
    name: ['Brick foreman', 'Capataz de ladrillo'],
    personality:
      'Guardian of the first floor: counts every brick in Sumerian, forgives none missing.',
    color: '#c4703c',
    voice: {
      gender: 'male',
      age: 'around 60',
      timbre: 'deep, gravelly, barking authority, heavy',
      accent: 'Middle Eastern',
      pace: 'slow and heavy, a counting cadence',
      speed: 0.85,
      stability: 0.65
    }
  },
  guardiana_del_betun: {
    name: ['Pitch warden', 'Guardiana del betún'],
    personality:
      'Guardian of the second floor: seals every crack with hot pitch, curses in Akkadian.',
    color: '#b08850',
    voice: {
      gender: 'female',
      age: 'around 45',
      timbre: 'smoky, low and sharp, sizzling with contempt, commanding',
      accent: 'Middle Eastern',
      pace: 'deliberate, hissing on the s',
      speed: 0.9,
      stability: 0.6
    }
  },
  heraldo_de_las_lenguas: {
    name: ['Herald of tongues', 'Heraldo de las lenguas'],
    personality:
      'Guardian of the third floor: announces the confusion, switching language mid-sentence.',
    color: '#ffcc33',
    voice: {
      gender: 'male',
      age: 'around 40',
      timbre: 'loud, ringing and brassy, a theatrical town crier',
      accent: 'shifting, hard to place',
      pace: 'brisk and proclamatory',
      speed: 1.0,
      stability: 0.45
    }
  },
  jardinero_colgante: {
    name: ['Hanging gardener', 'Jardinero colgante'],
    personality: 'Guardian of the fourth floor: prunes the hanging terraces with a bronze sickle.',
    color: '#6fbf73',
    voice: {
      gender: 'male',
      age: 'old',
      timbre: 'soft, warm and earthy, calm but quietly menacing',
      accent: 'gentle Middle Eastern',
      pace: 'slow and unhurried',
      speed: 0.85,
      stability: 0.7
    }
  },
  astrologo_caldeo: {
    name: ['Chaldean astrologer', 'Astrólogo caldeo'],
    personality:
      'Guardian of the fifth floor: already read your defeat in the stars, aims from afar.',
    color: '#6a7dff',
    voice: {
      gender: 'male',
      age: 'around 70',
      timbre: 'thin, dry and knowing, smug and mystical',
      accent: 'Middle Eastern',
      pace: 'measured, slightly sing-song',
      speed: 0.9,
      stability: 0.55
    }
  },
  portero_de_bronce: {
    name: ['Bronze doorkeeper', 'Portero de bronce'],
    personality:
      'Guardian of the sixth floor: a bronze door with legs. It does not talk, it booms.',
    color: '#cd7f32',
    voice: {
      gender: 'male',
      age: 'ancient',
      timbre: 'enormous, metallic and resonant like a struck gong, booming',
      accent: 'neutral',
      pace: 'extremely slow, one word at a time',
      speed: 0.75,
      stability: 0.85
    }
  },
  voz_de_todas_las_lenguas: {
    name: ['Voice of all tongues', 'La voz de todas las lenguas'],
    personality: 'The summit of Babel: every tongue speaking as one, vast, calm and final.',
    color: '#f4e4ff',
    voice: {
      gender: 'neutral',
      age: 'timeless',
      timbre: 'choral and layered, many voices in unison, deep, resonant, otherworldly',
      accent: 'neutral',
      pace: 'slow, solemn and grand',
      speed: 0.8,
      stability: 0.7
    }
  }
}

// Las frases: [ingles, castellano].
export const LINES = {
  espectro: {
    contact: [
      ['Boo. Did I startle you? Good.', 'Bu. ¿Te asusté? Perfecto.'],
      ['You never see me coming.', 'Nunca me ves venir.'],
      ['Another visitor. How tiresome.', 'Otra visita. Qué fastidio.'],
      ['I arrived by update. You leave by coffin.', 'Llegué por actualización. Te vas en ataúd.']
    ],
    monster_hits: [
      ["Cold, isn't it?", 'Frío, ¿verdad?'],
      ['Felt that in your soul?', '¿Lo sentiste en el alma?'],
      ['From nowhere, as always.', 'De la nada, como siempre.']
    ],
    monster_hurt: [
      ['You hit... nothing. Mostly.', 'Le pegaste... a nada. Casi.'],
      ['Rude. I was haunting.', 'Grosero. Estaba embrujando.'],
      ['That tickles the afterlife.', 'Eso le hace cosquillas al más allá.']
    ],
    monster_low: [
      ['I am fading... dramatically.', 'Me desvanezco... con drama.'],
      ['Not again. I just came back.', 'Otra vez no. Recién resucité.'],
      ['My ectoplasm is leaking.', 'Se me escapa el ectoplasma.']
    ],
    player_low: [
      ["Soon you'll haunt with me.", 'Pronto embrujarás conmigo.'],
      ['Your light flickers, mortal.', 'Tu luz titila, mortal.'],
      ['Join the ghost club.', 'Únete al club fantasma.']
    ],
    player_potion: [
      ['Potions? So very alive of you.', '¿Pociones? Qué cosa de vivos.'],
      ["Drink up. It won't help.", 'Bebe. No te servirá.'],
      ['Mortals and their little bottles.', 'Los mortales y sus frasquitos.']
    ],
    player_guard: [
      ['Shields stop swords, not ghosts.', 'Los escudos no paran fantasmas.'],
      ['Hide all you like.', 'Escóndete cuanto quieras.'],
      ['I pass through walls, dear.', 'Atravieso paredes, querido.']
    ],
    player_retreat: [
      ['Running? I float faster.', '¿Huyes? Yo floto más rápido.'],
      ["I'll haunt your dreams instead.", 'Embrujaré tus sueños, entonces.'],
      ['Leaving so soon? Boring.', '¿Ya te vas? Aburrido.']
    ],
    monster_death: [
      ["I'll be back next patch.", 'Vuelvo en el próximo parche.'],
      ['Finally, some peace.', 'Por fin, algo de paz.'],
      ['Ooooh... how original.', 'Uuuh... qué original.'],
      ['Tell the update I tried.', 'Dile a la actualización que lo intenté.']
    ]
  },
  mosquito: {
    contact: [
      ['Bzzz! Lunch has legs today!', '¡Bzzz! ¡Hoy el almuerzo camina!'],
      ['Ooh, fresh blood! My favorite!', '¡Uy, sangre fresca! ¡Mi favorita!'],
      ["Hold still, I'm thirsty!", '¡Quieto, que tengo sed!'],
      ["Bzz, don't swat, just share!", '¡Bzz, no me aplastes, comparte!']
    ],
    monster_hits: [
      ['Slurp! Tasty!', '¡Slurp! ¡Rico!'],
      ['Bzz! Gotcha, buffet!', '¡Bzz! ¡Te pillé, bufé!'],
      ['Itchy now? Good!', '¿Te pica? ¡Bien!']
    ],
    monster_hurt: [
      ['Ow! My wings!', '¡Ay! ¡Mis alitas!'],
      ['Hey! Rude! Bzz!', '¡Oye! ¡Grosero! ¡Bzz!'],
      ['Missed me! Wait, no. Ow.', '¡Fallaste! Ah, no. Ay.']
    ],
    monster_low: [
      ['Bzz... running on empty...', 'Bzz... me quedo sin pila...'],
      ['Just one more sip, please!', '¡Un sorbito más, porfa!'],
      ['My buzz is fading!', '¡Se me apaga el zumbido!']
    ],
    player_low: [
      ["You're almost a juice box!", '¡Ya casi eres un juguito!'],
      ['Bzz! Dessert time!', '¡Bzz! ¡Hora del postre!'],
      ['Slow and tasty, perfect!', '¡Lento y sabroso, perfecto!']
    ],
    player_potion: [
      ['Ooh, flavored blood!', '¡Uy, sangre saborizada!'],
      ["Drink more, I'll drink you!", '¡Bebe más, yo te bebo a ti!'],
      ['Refilling the buffet? Thanks!', '¿Rellenas el bufé? ¡Gracias!']
    ],
    player_guard: [
      ["I'll find a gap! Bzz!", '¡Encontraré un hueco! ¡Bzz!'],
      ["Shields don't stop the itch!", '¡El escudo no quita la picazón!'],
      ['Peekaboo! Bzz!', '¡Te veo! ¡Bzz!']
    ],
    player_retreat: [
      ['Come back, snack!', '¡Vuelve, bocadito!'],
      ['I fly faster! Bzz!', '¡Vuelo más rápido! ¡Bzz!'],
      ["You can't outrun a buzz!", '¡Nadie le gana a un zumbido!']
    ],
    monster_death: [
      ['Bzz... splat.', 'Bzz... plaf.'],
      ['Tell my thousand kids... bzz.', 'Díganle a mis mil hijos... bzz.'],
      ['Worth it. Tasty.', 'Valió la pena. Rico.'],
      ['Not the face!', '¡En la cara no!']
    ]
  },
  golem: {
    contact: [
      ['You... are... in... range.', 'Estás... a... mi... alcance.'],
      ['Stone... remembers... intruders.', 'La piedra... recuerda... intrusos.'],
      ['My arm... reaches... far.', 'Mi brazo... llega... lejos.'],
      ['Crossbow... will not... save you.', 'La ballesta... no... te salvará.']
    ],
    monster_hits: [
      ['Rock... beats... you.', 'Piedra... gana... a ti.'],
      ['Long... arm... strikes.', 'Brazo... largo... golpea.'],
      ['Feel... the... boulder.', 'Siente... la... roca.']
    ],
    monster_hurt: [
      ['Pebble... chipped.', 'Piedrita... rota.'],
      ['That... was... my... good... side.', 'Ese... era... mi... lado... bueno.'],
      ['Hm. Gravel.', 'Hm. Grava.']
    ],
    monster_low: [
      ['Crumbling... slowly... like... me.', 'Me... desmorono... despacio.'],
      ['Need... more... rocks.', 'Necesito... más... rocas.'],
      ['Cracks... everywhere.', 'Grietas... por... todos... lados.']
    ],
    player_low: [
      ['You... soft... like... sand.', 'Eres... blando... como... arena.'],
      ['Flesh... breaks... easy.', 'La carne... se rompe... fácil.'],
      ['Almost... flat.', 'Casi... aplastado.']
    ],
    player_potion: [
      ['Drink... fast... I... wait.', 'Bebe... rápido... espero.'],
      ['Potion... not... stone.', 'Poción... no... es... piedra.'],
      ['Healing... is... cheating.', 'Curarse... es... trampa.']
    ],
    player_guard: [
      ['Shield... meet... mountain.', 'Escudo... conoce... montaña.'],
      ['Block... all... day.', 'Bloquea... todo... el... día.'],
      ['Patience... is... stone.', 'La paciencia... es... piedra.']
    ],
    player_retreat: [
      ['Run. My... arm... still... reaches.', 'Corre. Mi... brazo... igual... llega.'],
      ['Go. Rocks... wait... forever.', 'Vete. Las rocas... esperan... siempre.'],
      ['Far... is... still... range.', 'Lejos... sigue... en... alcance.']
    ],
    monster_death: [
      ['Back... to... gravel.', 'Vuelvo... a... ser... grava.'],
      ['Finally... rest.', 'Por fin... descanso.'],
      ['Tell... the... mountain...', 'Díganle... a... la... montaña...'],
      ['Crumble... time.', 'Hora... de... desmoronarse.']
    ]
  },
  barbarian_raider: {
    contact: [
      ['Fresh meat for my axe!', '¡Carne fresca para mi hacha!'],
      ['Your gold, or your head!', '¡Tu oro o tu cabeza!'],
      ['Ha! A soft one from town!', '¡Ja! ¡Uno blandito de la ciudad!'],
      ['Axe says hello!', '¡El hacha te saluda!']
    ],
    monster_hits: [
      ['Chop chop!', '¡Tajo y tajo!'],
      ['Ha! Felt the axe?', '¡Ja! ¿Sentiste el hacha?'],
      ["That's how we greet!", '¡Así saludamos aquí!']
    ],
    monster_hurt: [
      ['Ha! Barely a scratch!', '¡Ja! ¡Apenas un rasguño!'],
      ['Good hit! Do it again!', '¡Buen golpe! ¡Otra vez!'],
      ["Grr! Now I'm angry!", '¡Grr! ¡Ahora sí me enojé!']
    ],
    monster_low: [
      ['Not... done... yet!', '¡Todavía... no... termino!'],
      ['Bleeding is for cowards! Ugh!', '¡Sangrar es de cobardes! ¡Uf!'],
      ['Need... a bigger axe.', 'Necesito... un hacha más grande.']
    ],
    player_low: [
      ["You're wobbling, townie!", '¡Te tambaleas, ciudadano!'],
      ["Kneel and I'll be quick!", '¡Arrodíllate y seré rápido!'],
      ['Your boots look my size!', '¡Tus botas son de mi talla!']
    ],
    player_potion: [
      ['Drinking already? Ha!', '¿Ya bebiendo? ¡Ja!'],
      ['Save some for me!', '¡Déjame un trago!'],
      ['Potions are for the weak!', '¡Las pociones son para débiles!']
    ],
    player_guard: [
      ['Hide behind that plank!', '¡Escóndete tras esa tabla!'],
      ['My axe loves shields!', '¡A mi hacha le encantan los escudos!'],
      ['Knock knock, townie!', '¡Toc toc, ciudadano!']
    ],
    player_retreat: [
      ['Run home to mommy!', '¡Corre a casa con mamá!'],
      ['Ha! Look at it run!', '¡Ja! ¡Miren cómo corre!'],
      ['Leave the gold behind!', '¡Deja el oro aquí!']
    ],
    monster_death: [
      ['Tell the chief... I tried...', 'Díganle al jefe... que lo intenté...'],
      ['Good fight... townie...', 'Buena pelea... ciudadano...'],
      ['My axe... take care of it.', 'Mi hacha... cuídala.'],
      ['Ugh... the frost takes me.', 'Uf... me lleva la escarcha.']
    ]
  },
  barbarian_thrower: {
    contact: [
      ['Target spotted! Stand still!', '¡Blanco a la vista! ¡No te muevas!'],
      ['From the palisade, with love!', '¡Desde la empalizada, con cariño!'],
      ['I never miss! Mostly!', '¡Nunca fallo! ¡Casi nunca!'],
      ['Javelin for the tourist!', '¡Jabalina para el turista!']
    ],
    monster_hits: [
      ['Bullseye!', '¡En el blanco!'],
      ['Ha! Pinned like a pelt!', '¡Ja! ¡Clavado como un cuero!'],
      ['Did you catch that?', '¿La atajaste?']
    ],
    monster_hurt: [
      ['Hey! Not fair, up close!', '¡Eh! ¡De cerca no vale!'],
      ['Ow! Back off!', '¡Ay! ¡Aléjate!'],
      ['My throwing arm!', '¡Mi brazo de lanzar!']
    ],
    monster_low: [
      ['Running out of javelins!', '¡Me quedo sin jabalinas!'],
      ['Chief! A little help?', '¡Jefe! ¿Una ayudita?'],
      ['Okay, maybe I miss sometimes.', 'Bueno, a veces fallo.']
    ],
    player_low: [
      ["One more and you're a pincushion!", '¡Una más y eres alfiletero!'],
      ['Easy target now!', '¡Ahora eres fácil!'],
      ['Hold still, almost done!', '¡Quieto, ya casi!']
    ],
    player_potion: [
      ["I'll aim for the bottle!", '¡Le apunto a la botella!'],
      ["Drink fast, I'm reloading!", '¡Bebe rápido, estoy recargando!'],
      ['A potion? Cute.', '¿Una poción? Qué tierno.']
    ],
    player_guard: [
      ["I'll throw around it!", '¡Tiro por el costado!'],
      ['Nice shield. Good target.', 'Lindo escudo. Buen blanco.'],
      ['Peek out, I dare you!', '¡Asómate, te reto!']
    ],
    player_retreat: [
      ['Running targets are my favorite!', '¡Me encantan los blancos que corren!'],
      ['I can throw far, you know!', '¡Tiro lejos, eh!'],
      ["Bye! Here's a souvenir!", '¡Chau! ¡Llévate un recuerdo!']
    ],
    monster_death: [
      ["Should've... thrown... harder...", 'Debí... tirar... más fuerte...'],
      ['Out of... javelins...', 'Sin... jabalinas...'],
      ['Tell the chief... I missed.', 'Díganle al jefe... que fallé.'],
      ['Not... my best throw.', 'No fue... mi mejor tiro.']
    ]
  },
  barbarian_chief: {
    contact: [
      ['Another trophy walks into my camp.', 'Otro trofeo entra a mi campamento.'],
      ["Kneel, and I'll keep your skull clean.", 'Arrodíllate y cuidaré tu cráneo.'],
      ['Your armor will look good on me.', 'Tu armadura me quedará bien.'],
      ['I am the law past the palisade!', '¡Tras la empalizada, la ley soy yo!']
    ],
    monster_hits: [
      ['Feel the weight of command!', '¡Siente el peso del mando!'],
      ["That's a chief's blow!", '¡Ese es un golpe de jefe!'],
      ['Bow, little one!', '¡Inclínate, pequeño!']
    ],
    monster_hurt: [
      ['Bold. I like bold trophies.', 'Audaz. Me gustan los trofeos audaces.'],
      ["Hmph. You'll pay for that.", 'Hmph. Eso lo pagarás.'],
      ['You dent my stolen plate!', '¡Abollas mi placa robada!']
    ],
    monster_low: [
      ['A chief does not fall!', '¡Un jefe no cae!'],
      ['To me, warriors! To me!', '¡A mí, guerreros! ¡A mí!'],
      ['You... are worth a song.', 'Tú... mereces una canción.']
    ],
    player_low: [
      ['Your skull goes on my belt.', 'Tu cráneo irá en mi cinturón.'],
      ["Yield. I'll make it quick.", 'Ríndete. Seré rápido.'],
      ['The camp will feast tonight!', '¡Esta noche el campamento festeja!']
    ],
    player_potion: [
      ['Drink. Make the trophy shinier.', 'Bebe. Que el trofeo brille más.'],
      ["Potions won't save your skull.", 'Las pociones no salvan tu cráneo.'],
      ['Ha! Liquid courage!', '¡Ja! ¡Valor embotellado!']
    ],
    player_guard: [
      ["I've broken better shields!", '¡He roto escudos mejores!'],
      ['Hide. I will knock.', 'Escóndete. Yo tocaré la puerta.'],
      ['That shield joins my collection!', '¡Ese escudo va a mi colección!']
    ],
    player_retreat: [
      ['Run, and tell them who I am!', '¡Corre y diles quién soy!'],
      ['Cowards leave their gold!', '¡Los cobardes dejan su oro!'],
      ['The camp remembers runners.', 'El campamento recuerda a los que huyen.']
    ],
    monster_death: [
      ['Take... my trophies... you earned them.', 'Toma... mis trofeos... te los ganaste.'],
      ['The camp... is yours...', 'El campamento... es tuyo...'],
      ['Sing of me... trophy hunter.', 'Canta sobre mí... cazador de trofeos.'],
      ['A worthy... end.', 'Un final... digno.']
    ]
  },
  slime: {
    contact: [
      ['Hiii! Wanna be friends? Blorp!', '¡Holaaa! ¿Amigos? ¡Blorp!'],
      ['A hug! Gimme a hug!', '¡Un abrazo! ¡Dame un abrazo!'],
      ['Squish squish, here I come!', '¡Plish plash, allá voy!'],
      ['You smell like snacks!', '¡Hueles a merienda!']
    ],
    monster_hits: [
      ['Sticky hug!', '¡Abrazo pegajoso!'],
      ['Blorp! Gotcha!', '¡Blorp! ¡Te atrapé!'],
      ["Now you're gooey too!", '¡Ahora tú también eres viscoso!']
    ],
    monster_hurt: [
      ["Ow! I'm jelly, not a drum!", '¡Ay! ¡Soy gelatina, no tambor!'],
      ['Splat! Rude!', '¡Plaf! ¡Malo!'],
      ['You split my goo!', '¡Me partiste la baba!']
    ],
    monster_low: [
      ["I'm melting... help...", 'Me derrito... ayuda...'],
      ['Just a puddle now...', 'Ya soy un charquito...'],
      ['Blorp... not feeling bouncy.', 'Blorp... ya no reboto.']
    ],
    player_low: [
      ['You look tired! Nap in me!', '¡Te ves cansado! ¡Duerme en mí!'],
      ['Almost digested! Yay!', '¡Casi digerido! ¡Yupi!'],
      ['Wobbly, like me!', '¡Tembloroso, como yo!']
    ],
    player_potion: [
      ['Ooh, can I have some?', '¡Uy! ¿Me convidas?'],
      ['Juice! I love juice!', '¡Jugo! ¡Amo el jugo!'],
      ['Share, share, share!', '¡Comparte, comparte!']
    ],
    player_guard: [
      ["I'll just ooze around it!", '¡Me escurro por el costado!'],
      ['Shields are sticky now!', '¡Ahora el escudo está pegajoso!'],
      ['Hide and seek! Blorp!', '¡A las escondidas! ¡Blorp!']
    ],
    player_retreat: [
      ["Wait! Don't leave me!", '¡Espera! ¡No me dejes!'],
      ["I'm slow but I'm clingy!", '¡Soy lento, pero pegajoso!'],
      ['Come back for hugs!', '¡Vuelve por abrazos!']
    ],
    monster_death: [
      ['Blorp... bye-bye...', 'Blorp... chau chau...'],
      ['Mop me up later...', 'Después me limpian...'],
      ['I just wanted... a hug...', 'Solo quería... un abrazo...'],
      ['Splorch.', 'Splorch.']
    ]
  },
  skeleton: {
    contact: [
      ["Halt. Crypt's closed. Forever.", 'Alto. La cripta cerró. Para siempre.'],
      ['Night shift again. Great.', 'Otra vez turno noche. Genial.'],
      ['Who goes there? Never mind.', '¿Quién anda ahí? No importa.'],
      ['No visitors past this tomb.', 'Prohibido pasar de esta tumba.']
    ],
    monster_hits: [
      ['Rattle rattle, gotcha.', 'Traca traca, te di.'],
      ['Bone to pick with you.', 'Te tenía un hueso guardado.'],
      ['Clocked in. Clocked you.', 'Fiché entrada. Y a ti.']
    ],
    monster_hurt: [
      ['Hey, I need that rib.', 'Eh, esa costilla la uso.'],
      ['Ow. Phantom pain.', 'Ay. Dolor fantasma.'],
      ["Rude. I'm on duty.", 'Grosero. Estoy de guardia.']
    ],
    monster_low: [
      ['Falling apart here...', 'Me estoy desarmando...'],
      ["Where'd my femur go?", '¿Dónde quedó mi fémur?'],
      ['Not paid enough for this.', 'No me pagan para esto.']
    ],
    player_low: [
      ["You'll make a fine skeleton.", 'Serás un buen esqueleto.'],
      ['Room for one more down here.', 'Aquí abajo hay lugar.'],
      ['Almost my coworker.', 'Ya casi eres mi colega.']
    ],
    player_potion: [
      ['Must be nice, having a throat.', 'Qué suerte tener garganta.'],
      ['Potions. Living people stuff.', 'Pociones. Cosas de vivos.'],
      ["Drink. I'll wait. Forever.", 'Bebe. Espero. Para siempre.']
    ],
    player_guard: [
      ['Shields. Classic.', 'Escudos. Un clásico.'],
      ["I've got all eternity.", 'Tengo toda la eternidad.'],
      ['Knock knock on your shield.', 'Toc toc en tu escudo.']
    ],
    player_retreat: [
      ['Fine. Less paperwork.', 'Bien. Menos papeleo.'],
      ["Run. I'll be here. Always.", 'Corre. Aquí estaré. Siempre.'],
      ["Don't come back. Please.", 'No vuelvas. Por favor.']
    ],
    monster_death: [
      ['Finally... clocking out.', 'Por fin... termina mi turno.'],
      ['Rest in pieces.', 'Descanso en pedazos.'],
      ['Tell the king... I quit.', 'Díganle al rey... que renuncio.'],
      ['Clatter.', 'Clac, clac.']
    ]
  },
  skeleton_knight: {
    contact: [
      ['Draw thy blade, intruder.', 'Desenvaina, intruso.'],
      ['My oath outlived my flesh.', 'Mi juramento sobrevivió a mi carne.'],
      ['Halt. Thou shalt not pass.', 'Alto. No pasarás.'],
      ['Face me with honor.', 'Enfréntame con honor.']
    ],
    monster_hits: [
      ['A clean strike. Learn from it.', 'Un golpe limpio. Aprende.'],
      ['Discipline cuts deeper.', 'La disciplina corta más hondo.'],
      ['Steel never forgets.', 'El acero nunca olvida.']
    ],
    monster_hurt: [
      ['A fair hit. Again.', 'Golpe justo. Otra vez.'],
      ['My armor rusts, not my will.', 'Se oxida mi armadura, no mi voluntad.'],
      ['Well struck, knight.', 'Bien golpeado, caballero.']
    ],
    monster_low: [
      ['I shall not yield.', 'No me rendiré.'],
      ['My shield... holds... still.', 'Mi escudo... aún... resiste.'],
      ['A knight stands till the end.', 'Un caballero resiste hasta el final.']
    ],
    player_low: [
      ['Yield, and keep thy honor.', 'Ríndete y conserva tu honor.'],
      ['Thy guard falters.', 'Tu guardia flaquea.'],
      ['Kneel. There is no shame.', 'Arrodíllate. No hay vergüenza.']
    ],
    player_potion: [
      ['Mend thyself. I shall wait.', 'Cúrate. Esperaré.'],
      ['A fair pause. Drink.', 'Una pausa justa. Bebe.'],
      ['Restore thyself, then fight.', 'Recupérate y luego pelea.']
    ],
    player_guard: [
      ['A proper guard. Good form.', 'Buena guardia. Buena forma.'],
      ['Shield to shield, then.', 'Escudo contra escudo, entonces.'],
      ['Defense is a virtue.', 'La defensa es una virtud.']
    ],
    player_retreat: [
      ['Retreat is no dishonor.', 'Retirarse no es deshonra.'],
      ['Go. Return stronger.', 'Ve. Vuelve más fuerte.'],
      ['The crypt shall await thee.', 'La cripta te esperará.']
    ],
    monster_death: [
      ['My watch... is ended.', 'Mi guardia... ha terminado.'],
      ['Well fought... knight.', 'Bien peleado... caballero.'],
      ['At last... release.', 'Al fin... libertad.'],
      ['Tell my king... I held.', 'Dile a mi rey... que resistí.']
    ]
  },
  skeleton_archer: {
    contact: [
      ['Seen you. Since the stairs.', 'Te vi. Desde la escalera.'],
      ['One arrow. One count.', 'Una flecha. Una cuenta.'],
      ['Stay in the light, please.', 'Quédate en la luz, por favor.'],
      ['From the back row, hello.', 'Desde el fondo, hola.']
    ],
    monster_hits: [
      ['Thirty-two.', 'Treinta y dos.'],
      ['Arrow found its home.', 'La flecha encontró su casa.'],
      ['Right where I counted.', 'Justo donde conté.']
    ],
    monster_hurt: [
      ['Up close? How vulgar.', '¿De cerca? Qué vulgar.'],
      ['My bowstring! Careful!', '¡Mi cuerda! ¡Cuidado!'],
      ["That's not in my count.", 'Eso no estaba en mi cuenta.']
    ],
    monster_low: [
      ["Quiver's... almost empty.", 'La aljaba... casi vacía.'],
      ['Lost count. Bad sign.', 'Perdí la cuenta. Mala señal.'],
      ['Need distance. Lots.', 'Necesito distancia. Mucha.']
    ],
    player_low: [
      ["One more. Then I'm done counting.", 'Una más. Y dejo de contar.'],
      ["You're slowing. Easier shot.", 'Vas más lento. Tiro fácil.'],
      ['Hold that pose.', 'Quédate así.']
    ],
    player_potion: [
      ["Bottle's a nice target.", 'La botella es buen blanco.'],
      ['Drinking? Aiming.', '¿Bebiendo? Apuntando.'],
      ['Heal up. More to count.', 'Cúrate. Más para contar.']
    ],
    player_guard: [
      ['Shields have edges.', 'Los escudos tienen bordes.'],
      ['I can wait for a gap.', 'Puedo esperar un hueco.'],
      ['Arrows bend. Kind of.', 'Las flechas doblan. Más o menos.']
    ],
    player_retreat: [
      ['Moving target. Fun.', 'Blanco móvil. Divertido.'],
      ['Running is still in range.', 'Corriendo sigues en rango.'],
      ['Leaving? Pity.', '¿Te vas? Lástima.']
    ],
    monster_death: [
      ['Final... count...', 'Cuenta... final...'],
      ["Should've stayed... in the back.", 'Debí quedarme... al fondo.'],
      ['Out of... arrows...', 'Sin... flechas...'],
      ['Miss... noted.', 'Fallo... anotado.']
    ]
  },
  skeleton_elite: {
    contact: [
      ['Black Guard. Halt and die.', 'Guardia Negra. Alto y muere.'],
      ['The king sees all intruders.', 'El rey ve a todo intruso.'],
      ['Formation! Engage!', '¡Formación! ¡Al ataque!'],
      ['You will not reach the throne.', 'No llegarás al trono.']
    ],
    monster_hits: [
      ['For the king!', '¡Por el rey!'],
      ['Strike. Advance. Repeat.', 'Golpe. Avance. Repetir.'],
      ['Obey the blade.', 'Obedece a la hoja.']
    ],
    monster_hurt: [
      ['Pain is for the living.', 'El dolor es para los vivos.'],
      ['Noted. Retaliating.', 'Anotado. Respondo.'],
      ['The Guard does not flinch.', 'La Guardia no se inmuta.']
    ],
    monster_low: [
      ['Hold the line!', '¡Mantengan la línea!'],
      ['The king... must be warned.', 'Hay que... avisar al rey.'],
      ['Guard... never... breaks.', 'La Guardia... nunca... cae.']
    ],
    player_low: [
      ['Surrender to the crown.', 'Ríndete ante la corona.'],
      ['Your march ends here.', 'Tu marcha termina aquí.'],
      ['The throne room awaits your bones.', 'El trono espera tus huesos.']
    ],
    player_potion: [
      ['Potions are contraband.', 'Las pociones son contrabando.'],
      ['Drink. It changes nothing.', 'Bebe. No cambia nada.'],
      ['Confiscated. Eventually.', 'Confiscada. Tarde o temprano.']
    ],
    player_guard: [
      ['Break their guard!', '¡Rompan su guardia!'],
      ['Defense noted. Adjusting.', 'Defensa anotada. Ajustando.'],
      ['Shields fall like kingdoms.', 'Los escudos caen como reinos.']
    ],
    player_retreat: [
      ['Retreat logged. Pursue!', 'Retirada registrada. ¡A perseguir!'],
      ['Desertion is punishable.', 'La deserción se castiga.'],
      ['Run to your kingdom, peasant.', 'Corre a tu reino, plebeyo.']
    ],
    monster_death: [
      ['Long live... the king...', 'Larga vida... al rey...'],
      ['Guard... falls...', 'La Guardia... cae...'],
      ['My king... forgive me.', 'Mi rey... perdóname.'],
      ['Line... broken...', 'Línea... rota...']
    ]
  },
  skeleton_king: {
    contact: [
      ['Kneel before your eternal king!', '¡Arrodíllate ante tu rey eterno!'],
      ['A visitor! How delightfully doomed.', '¡Una visita! Qué deliciosamente condenada.'],
      ['Welcome to my court, worm.', 'Bienvenido a mi corte, gusano.'],
      ['I have waited centuries for applause.', 'Esperé siglos por un aplauso.']
    ],
    monster_hits: [
      ['Royal decree: pain!', '¡Decreto real: dolor!'],
      ['Bow, when struck by royalty!', '¡Inclínate ante el golpe real!'],
      ["Magnificent, wasn't it?", 'Magnífico, ¿verdad?']
    ],
    monster_hurt: [
      ['Treason! Against my crown!', '¡Traición! ¡Contra mi corona!'],
      ['You scratched the royal bones!', '¡Rayaste los huesos reales!'],
      ['How dare you, peasant!', '¡Cómo te atreves, plebeyo!']
    ],
    monster_low: [
      ['My kingdom... for a femur!', '¡Mi reino... por un fémur!'],
      ['Guards! Guards? Anyone?', '¡Guardias! ¿Guardias? ¿Alguien?'],
      ['A king cannot fall... can he?', 'Un rey no cae... ¿o sí?']
    ],
    player_low: [
      ['Your crown of bones awaits!', '¡Tu corona de huesos te espera!'],
      ['Join my court, forever!', '¡Únete a mi corte, para siempre!'],
      ['The audience is almost over.', 'La audiencia casi termina.']
    ],
    player_potion: [
      ['Drink, jester. Entertain me longer.', 'Bebe, bufón. Entretenme más.'],
      ['Potions in my throne room? Tacky.', '¿Pociones en mi trono? Qué vulgar.'],
      ['Yes, prolong the show!', '¡Sí, alarga la función!']
    ],
    player_guard: [
      ['Cowering before royalty? Fitting.', '¿Te encoges ante la realeza? Apropiado.'],
      ['Hide behind that shield, subject.', 'Escóndete tras el escudo, súbdito.'],
      ['Shields bore me. Attack!', 'Los escudos me aburren. ¡Ataca!']
    ],
    player_retreat: [
      ['Did I dismiss you?', '¿Te di permiso para irte?'],
      ['Leaving the court? Rude!', '¿Dejas la corte? ¡Qué grosero!'],
      ['Run! Tell them of my glory!', '¡Corre! ¡Cuenta mi gloria!']
    ],
    monster_death: [
      ['The king... is dead...', 'El rey... ha muerto...'],
      ['Long live... me...', 'Larga vida... a mí...'],
      ['My crown... polish it.', 'Mi corona... lústrala.'],
      ['Curtain... falls...', 'Cae... el telón...']
    ]
  },
  colossus: {
    contact: [
      ['Who... wakes... the stone?', '¿Quién... despierta... a la piedra?'],
      ['The rune... calls... for you.', 'La runa... te... llama.'],
      ['Small... thing. Step... closer.', 'Cosa... pequeña. Acércate.'],
      ['I have... guarded... a thousand years.', 'He... custodiado... mil años.']
    ],
    monster_hits: [
      ['Feel... the mountain.', 'Siente... la montaña.'],
      ['Dust... to dust.', 'Polvo... al polvo.'],
      ['The earth... answers.', 'La tierra... responde.']
    ],
    monster_hurt: [
      ['A pebble... stings.', 'Una piedrita... pica.'],
      ['You... chip... at eternity.', 'Raspas... la eternidad.'],
      ['Hmm... bold.', 'Mmm... audaz.']
    ],
    monster_low: [
      ['My core... is... exposed.', 'Mi núcleo... queda... expuesto.'],
      ['The rune... flickers...', 'La runa... titila...'],
      ['Stone... can... break.', 'La piedra... puede... romperse.']
    ],
    player_low: [
      ['Your flame... grows... small.', 'Tu llama... se achica.'],
      ['Lie down... in... the ash.', 'Acuéstate... en... la ceniza.'],
      ['Little... one... falls.', 'El pequeño... cae.']
    ],
    player_potion: [
      ['Drink... it changes... nothing.', 'Bebe... no cambia... nada.'],
      ['Mortal... remedies...', 'Remedios... de mortales...'],
      ['Heal... I... am patient.', 'Cúrate... soy... paciente.']
    ],
    player_guard: [
      ['Shields... are... sand.', 'Los escudos... son... arena.'],
      ['Hide... the mountain... finds you.', 'Escóndete... la montaña... te encuentra.'],
      ['Brace... yourself.', 'Prepárate.']
    ],
    player_retreat: [
      ['Flee... the stone... remembers.', 'Huye... la piedra... recuerda.'],
      ['Run... the ash... is wide.', 'Corre... la ceniza... es extensa.'],
      ['Go... return... stronger.', 'Vete... vuelve... más fuerte.']
    ],
    monster_death: [
      ['The rune... goes... dark.', 'La runa... se... apaga.'],
      ['At last... I... sleep.', 'Por fin... duermo.'],
      ['Crumbling... to... the sea.', 'Me desmorono... hacia... el mar.'],
      ['Well... struck... small one.', 'Bien... golpeado... pequeño.']
    ],
    windup_slam: [
      ['Fall... upon... you!', '¡Caigo... sobre... ti!'],
      ['Stone... fist... descends!', '¡El puño... de piedra... baja!'],
      ['Feel... the... weight!', '¡Siente... el... peso!']
    ],
    windup_sweep: [
      ['The wave... comes!', '¡Viene... la onda!'],
      ['Sweep... the... ash!', '¡Barro... la... ceniza!'],
      ['Nowhere... to... stand!', '¡No hay... dónde... pararse!']
    ],
    phase_change: [
      [
        'The shell... cracks... the rune... wakes!',
        '¡La coraza... se parte... la runa... despierta!'
      ],
      ['Now... you... see... my core!', '¡Ahora... ves... mi núcleo!'],
      ['Enough... the ground... will shake!', '¡Basta... la tierra... temblará!']
    ],
    defeated: [
      ['Another... thousand... years... of rest.', 'Otros... mil... años... de descanso.'],
      ['Guard... the rune... in my place.', 'Cuida... la runa... en mi lugar.'],
      ['The ash... is... yours now.', 'La ceniza... ahora... es tuya.']
    ]
  },
  // El Capitulo Cero: Hiperborea.
  lobo_boreal: {
    contact: [
      ['Grrr... fresh tracks in the snow.', 'Grrr... huellas frescas en la nieve.'],
      ['Awoooo! The pack is hungry!', '¡Auuuu! ¡La manada tiene hambre!'],
      ['Sniff sniff... you smell warm.', 'Snif, snif... hueles a calor.'],
      ['Circle it, brothers. Grrr.', 'Rodéenlo, hermanos. Grrr.']
    ],
    monster_hits: [
      ['Snap! Got your leg!', '¡Zas! ¡Te mordí la pierna!'],
      ['Grrraw!', '¡Grrrau!'],
      ['Teeth find meat. Always.', 'Los dientes encuentran carne. Siempre.']
    ],
    monster_hurt: [
      ['Arf! Grrr...', '¡Auf! Grrr...'],
      ['That stings, two-legs!', '¡Eso arde, dos patas!'],
      ['Grrr... now I bite harder.', 'Grrr... ahora muerdo más fuerte.']
    ],
    monster_low: [
      ['Hnnn... where is the pack?', 'Hnnn... ¿dónde está la manada?'],
      ['Cold... colder than snow...', 'Frío... más frío que la nieve...'],
      ['One last howl... awoo...', 'Un último aullido... auuu...']
    ],
    player_low: [
      ['You limp. Wolves love a limp.', 'Cojeas. A los lobos nos encanta.'],
      ['Grrr... the weak one falls behind.', 'Grrr... el débil se queda atrás.'],
      ['Smell that? Your fear.', '¿Lo hueles? Es tu miedo.']
    ],
    player_potion: [
      ['Sniff... sour water. Bah.', 'Snif... agua agria. Bah.'],
      ['Drink. Meat tastes better warm.', 'Bebe. La carne caliente sabe mejor.'],
      ['Grrr... licking your wounds?', 'Grrr... ¿te lames las heridas?']
    ],
    player_guard: [
      ['Hiding behind wood? Grrr.', '¿Detrás de una madera? Grrr.'],
      ['I wait. Wolves are patient.', 'Espero. Los lobos somos pacientes.'],
      ['Circle... circle... find the gap.', 'Rodear... rodear... buscar el hueco.']
    ],
    player_retreat: [
      ['Run! We love the chase!', '¡Corre! ¡Nos encanta perseguir!'],
      ['Awoooo! It runs!', '¡Auuuu! ¡Se escapa!'],
      ['Four legs beat two. Always.', 'Cuatro patas le ganan a dos. Siempre.']
    ],
    monster_death: [
      ['Awoo... ooo...', 'Auuu... uuu...'],
      ['Tell the pack... run.', 'Díganle a la manada... que corra.'],
      ['The snow... is warm now.', 'La nieve... ahora está tibia.'],
      ['Grrr... good hunt... two-legs.', 'Grrr... buena caza... dos patas.']
    ]
  },
  espectro_de_escarcha: {
    contact: [
      ['Hhhaaa... feel the north wind.', 'Hhhaaa... siente el viento del norte.'],
      ['Ssss... another warm one.', 'Ssss... otro con calor.'],
      ['The cold has found you.', 'El frío te encontró.'],
      ['Winter whispers your name.', 'El invierno susurra tu nombre.']
    ],
    monster_hits: [
      ['Frost bites deep.', 'La escarcha muerde hondo.'],
      ['Hhhaaa... shiver.', 'Hhhaaa... tiembla.'],
      ['From far away... I reach.', 'Desde lejos... te alcanzo.']
    ],
    monster_hurt: [
      ['You cut... the wind?', '¿Cortaste... el viento?'],
      ['Ssss... cracked ice.', 'Ssss... hielo partido.'],
      ['Warm hands burn me.', 'Tus manos tibias me queman.']
    ],
    monster_low: [
      ['I am... melting...', 'Me... derrito...'],
      ['The wind... dies down...', 'El viento... se calma...'],
      ['Not spring... not yet...', 'Primavera no... todavía no...']
    ],
    player_low: [
      ['Your breath turns to frost.', 'Tu aliento se vuelve escarcha.'],
      ['Sleep... in the snow.', 'Duerme... en la nieve.'],
      ['So cold... so quiet...', 'Tan frío... tan callado...']
    ],
    player_potion: [
      ['Warm drinks will not save you.', 'Lo tibio no te salvará.'],
      ['Ssss... it freezes in your throat.', 'Ssss... se te congela en la garganta.'],
      ['Drink. Winter waits.', 'Bebe. El invierno espera.']
    ],
    player_guard: [
      ['Wind goes around shields.', 'El viento rodea los escudos.'],
      ['Hhhaaa... I seep through.', 'Hhhaaa... me filtro.'],
      ['Hide. The cold finds cracks.', 'Escóndete. El frío encuentra grietas.']
    ],
    player_retreat: [
      ['The wind follows. Always.', 'El viento te sigue. Siempre.'],
      ['Run... your tracks freeze.', 'Corre... tus huellas se congelan.'],
      ['Ssss... go, warm one.', 'Ssss... vete, tibio.']
    ],
    monster_death: [
      ['Hhhaaa... aaah...', 'Hhhaaa... aaah...'],
      ['The wind... moves on...', 'El viento... sigue de largo...'],
      ['I will blow again... next winter.', 'Volveré a soplar... el próximo invierno.'],
      ['Thaw...', 'Deshielo...']
    ]
  },
  centinela_runico: {
    contact: [
      ['Halt. The road is sealed.', 'Alto. El camino está sellado.'],
      ['Intruder. Runes awake.', 'Intruso. Las runas despiertan.'],
      ['None pass to the tower.', 'Nadie pasa a la torre.'],
      ['Identify. Or be removed.', 'Identifícate. O serás removido.']
    ],
    monster_hits: [
      ['Rune strike. Confirmed.', 'Golpe rúnico. Confirmado.'],
      ['Range: sufficient.', 'Alcance: suficiente.'],
      ['Correction applied.', 'Corrección aplicada.']
    ],
    monster_hurt: [
      ['Damage noted.', 'Daño registrado.'],
      ['A rune... cracks.', 'Una runa... se agrieta.'],
      ['Unexpected. Recalculating.', 'Inesperado. Recalculando.']
    ],
    monster_low: [
      ['Runes failing. Hold the road.', 'Runas fallando. Sostener el camino.'],
      ['Stone... grows quiet.', 'La piedra... se calla.'],
      ['Last rune. Burning bright.', 'Última runa. Ardiendo fuerte.']
    ],
    player_low: [
      ['Intruder weakening. Continue.', 'Intruso debilitado. Continuar.'],
      ['Your path ends here.', 'Tu camino termina aquí.'],
      ['Removal nearly complete.', 'Remoción casi completa.']
    ],
    player_potion: [
      ['Healing detected. Irrelevant.', 'Curación detectada. Irrelevante.'],
      ['Drink. The road stays sealed.', 'Bebe. El camino sigue sellado.'],
      ['Potion. Noted. Ignored.', 'Poción. Registrada. Ignorada.']
    ],
    player_guard: [
      ['Shield raised. Adjusting.', 'Escudo arriba. Ajustando.'],
      ['Runes see past wood.', 'Las runas ven tras la madera.'],
      ['Waiting is my purpose.', 'Esperar es mi propósito.']
    ],
    player_retreat: [
      ['Retreat accepted.', 'Retirada aceptada.'],
      ['Leave the road. Good.', 'Deja el camino. Bien.'],
      ['Do not return.', 'No regreses.']
    ],
    monster_death: [
      ['Runes... going... dark.', 'Runas... apagándose...'],
      ['The road... is yours.', 'El camino... es tuyo.'],
      ['Duty... ended.', 'Deber... cumplido.'],
      ['Tower... forgive me.', 'Torre... perdóname.']
    ]
  },
  // El Capitulo Cero: Babel.
  albanil_maldito: {
    contact: [
      ['Mind the wet mortar!', '¡Cuidado con la mezcla fresca!'],
      ['Another inspector? Ugh.', '¿Otro inspector? Uf.'],
      ['This wall is not finished!', '¡Esta pared no está terminada!'],
      ['Grab a brick or get out.', 'Agarra un ladrillo o vete.']
    ],
    monster_hits: [
      ['Brick to the head!', '¡Ladrillazo!'],
      ['Level and plumb.', 'A nivel y a plomo.'],
      ['One more brick in you.', 'Un ladrillo más en ti.']
    ],
    monster_hurt: [
      ['Ow! My back!', '¡Ay! ¡Mi espalda!'],
      ['Careful! I just laid that.', '¡Cuidado! Recién lo puse.'],
      ['Hey! Workplace accident!', '¡Eh! ¡Accidente laboral!']
    ],
    monster_low: [
      ['I need a break...', 'Necesito un descanso...'],
      ['Crumbling like cheap mortar.', 'Me desmorono como mezcla barata.'],
      ['Who pays for this?', '¿Quién me paga esto?']
    ],
    player_low: [
      ["You're cracking, friend.", 'Te estás agrietando, amigo.'],
      ['I can wall you in.', 'Te puedo tapiar.'],
      ['Bad foundations, you.', 'Malos cimientos, los tuyos.']
    ],
    player_potion: [
      ['Water break? Lucky you.', '¿Pausa para el agua? Qué suerte.'],
      ['No drinks on the job!', '¡Nada de beber en la obra!'],
      ['Patch yourself. I patch walls.', 'Tú te parchas. Yo parcho paredes.']
    ],
    player_guard: [
      ['Nice wall. Crooked, though.', 'Linda pared. Torcida, eso sí.'],
      ['I know walls. That one breaks.', 'Sé de paredes. Esa se rompe.'],
      ['Hiding behind a plank? Amateur.', '¿Detrás de una tabla? Aficionado.']
    ],
    player_retreat: [
      ['Go. More bricks for me.', 'Vete. Más ladrillos para mí.'],
      ['Tell the boss it was you.', 'Dile al jefe que fuiste tú.'],
      ['Leaving the site? Coward.', '¿Dejas la obra? Cobarde.']
    ],
    monster_death: [
      ['The tower... never finished...', 'La torre... nunca se terminó...'],
      ['Finally... the shift ends.', 'Por fin... termina el turno.'],
      ['Lay me... with the bricks.', 'Ponme... con los ladrillos.'],
      ['Crumble...', 'Me desmorono...']
    ]
  },
  eco: {
    contact: [
      ['Who goes? Goes... goes...', '¿Quién va? Va... va...'],
      ['Hello... hello... hello...', 'Hola... hola... hola...'],
      ['A voice! Voice... voice...', '¡Una voz! Voz... voz...'],
      ['Speak. Speak... speak...', 'Habla. Habla... habla...']
    ],
    monster_hits: [
      ['Hit... hit... hit...', 'Golpe... golpe... golpe...'],
      ['Ouch, you said? Said... said...', '¿Ay, dijiste? Dijiste... dijiste...'],
      ['Again... again... again...', 'Otra vez... otra vez...']
    ],
    monster_hurt: [
      ['Ow... ow... ow...', 'Ay... ay... ay...'],
      ['Rude... rude... rude...', 'Grosero... grosero...'],
      ['That word hurt. Hurt... hurt...', 'Esa palabra dolió. Dolió... dolió...']
    ],
    monster_low: [
      ['Fading... fading... fad...', 'Me apago... me apago... me...'],
      ['Quieter... quieter...', 'Más bajo... más bajo...'],
      ['Last word... word...', 'Última palabra... palabra...']
    ],
    player_low: [
      ['Falling... falling... falling...', 'Cayendo... cayendo... cayendo...'],
      ['Help, you think? Help... help...', '¿Ayuda, piensas? Ayuda... ayuda...'],
      ['Weak... weak... weak...', 'Débil... débil... débil...']
    ],
    player_potion: [
      ['Gulp... gulp... gulp...', 'Glup... glup... glup...'],
      ['Drink... drink... drink...', 'Bebe... bebe... bebe...'],
      ['Bottle... bottle... ottle...', 'Botella... botella... tella...']
    ],
    player_guard: [
      ['Shield... shield... shield...', 'Escudo... escudo... escudo...'],
      ['Hide... hide... hide...', 'Escóndete... escóndete...'],
      ['Knock knock... knock...', 'Toc toc... toc...']
    ],
    player_retreat: [
      ['Run... run... run...', 'Corre... corre... corre...'],
      ['Goodbye... bye... bye...', 'Adiós... diós... diós...'],
      ['Come back... back... back...', 'Vuelve... vuelve... vuelve...']
    ],
    monster_death: [
      ['Silence... silence... sil...', 'Silencio... silencio... sil...'],
      ['End... end... end...', 'Fin... fin... fin...'],
      ['Who will repeat me? Me... me...', '¿Quién me repetirá? Mí... mí...'],
      ['Gone... one... one...', 'Me fui... fui... fui...']
    ]
  },
  // Los siete guardianes de Babel, del primer piso a la cima.
  capataz_de_ladrillo: {
    contact: [
      ['Dish, min, esh... and you. Intruder!', 'Dish, min, esh... y tú. ¡Intruso!'],
      ['Floor one. My floor. My bricks.', 'Piso uno. Mi piso. Mis ladrillos.'],
      ['Who stole a brick? Was it you?', '¿Quién robó un ladrillo? ¿Fuiste tú?'],
      ['Halt! The count must be exact.', '¡Alto! La cuenta tiene que ser exacta.']
    ],
    monster_hits: [
      ['One brick, laid on you!', '¡Un ladrillo, puesto en ti!'],
      ['Dish! Min! Esh!', '¡Dish! ¡Min! ¡Esh!'],
      ['Back to work, slacker!', '¡A trabajar, holgazán!']
    ],
    monster_hurt: [
      ['You chipped my ledger!', '¡Me rayaste la tablilla!'],
      ['Ha! That counts for nothing.', '¡Ja! Eso no cuenta para nada.'],
      ['Insubordination! Noted.', '¡Insubordinación! Anotada.']
    ],
    monster_low: [
      ['The count... is wrong...', 'La cuenta... no da...'],
      ['A foreman never falls! Never!', '¡Un capataz nunca cae! ¡Nunca!'],
      ['Workers! To me! Anyone!', '¡Obreros! ¡A mí! ¡Alguien!']
    ],
    player_low: [
      ['Your bricks are crumbling.', 'Tus ladrillos se desmoronan.'],
      ['One less worker. I count it.', 'Un obrero menos. Lo anoto.'],
      ['Kneel. Mortar needs a base.', 'Arrodíllate. La mezcla necesita base.']
    ],
    player_potion: [
      ['Drinking on my shift?', '¿Bebiendo en mi turno?'],
      ['That bottle comes out of your pay.', 'Esa botella va descontada del jornal.'],
      ['Refill and back to work!', '¡Recarga y a trabajar!']
    ],
    player_guard: [
      ['A wall? I build better walls.', '¿Una pared? Yo hago mejores.'],
      ['Hiding counts as idling!', '¡Esconderse cuenta como vagancia!'],
      ['I will knock that down. Brick by brick.', 'Te la tiro abajo. Ladrillo a ladrillo.']
    ],
    player_retreat: [
      ['Deserter! The count goes down!', '¡Desertor! ¡La cuenta baja!'],
      ['Leave the floor, lose the pay!', '¡Si dejas el piso, no cobras!'],
      ['Run. Six floors still above.', 'Corre. Quedan seis pisos arriba.']
    ],
    monster_death: [
      ['Dish... min... esh... done.', 'Dish... min... esh... listo.'],
      ['The count... is yours now.', 'La cuenta... ahora es tuya.'],
      ['Climb... the tower is not finished.', 'Sube... la torre no está terminada.'],
      ['One brick... missing... me.', 'Falta... un ladrillo... yo.']
    ]
  },
  guardiana_del_betun: {
    contact: [
      ['Arratu! A crack in my tower!', '¡Arratu! ¡Una grieta en mi torre!'],
      ['The pitch is boiling. Come closer.', 'La brea hierve. Acércate.'],
      ['Floor two. Nothing leaks here.', 'Piso dos. Aquí nada se filtra.'],
      ['I seal cracks. You are one.', 'Sello grietas. Tú eres una.']
    ],
    monster_hits: [
      ['Hot pitch! Hold still!', '¡Brea caliente! ¡Quieto!'],
      ['Sealed. Sizzle.', 'Sellado. Chisss.'],
      ['Stick to the floor!', '¡Quédate pegado al piso!']
    ],
    monster_hurt: [
      ['Arratu! You cracked me!', '¡Arratu! ¡Me agrietaste!'],
      ['Insolent mortal!', '¡Mortal insolente!'],
      ['I will seal that too.', 'Eso también lo voy a sellar.']
    ],
    monster_low: [
      ['The pitch... grows cold...', 'La brea... se enfría...'],
      ['My seals... are breaking...', 'Mis sellos... se rompen...'],
      ['Cursed be your hands!', '¡Malditas sean tus manos!']
    ],
    player_low: [
      ['You are leaking, little crack.', 'Te estás filtrando, grietita.'],
      ['One more coat and you are done.', 'Una mano más y terminas.'],
      ['Arratu upon your bones.', 'Arratu sobre tus huesos.']
    ],
    player_potion: [
      ['Patching yourself? Amateur work.', '¿Te parchas? Trabajo de aficionado.'],
      ['Drink. Pitch tastes worse.', 'Bebe. La brea sabe peor.'],
      ['That bottle will not seal you.', 'Esa botella no te va a sellar.']
    ],
    player_guard: [
      ['Pitch flows around shields.', 'La brea rodea los escudos.'],
      ['Hide. I will tar you in.', 'Escóndete. Te dejo embreado.'],
      ['A shield? I seal those shut.', '¿Un escudo? Esos los sello.']
    ],
    player_retreat: [
      ['Arratu! Leave my floor!', '¡Arratu! ¡Fuera de mi piso!'],
      ['Run, and drip all the way.', 'Corre, y gotea todo el camino.'],
      ['The stairs are sticky. Enjoy.', 'La escalera está pegajosa. Disfruta.']
    ],
    monster_death: [
      ['The seals... break...', 'Los sellos... ceden...'],
      ['Arratu... on all of you...', 'Arratu... sobre todos ustedes...'],
      ['Let the tower... leak...', 'Que la torre... se filtre...'],
      ['Cold pitch... at last.', 'Brea fría... por fin.']
    ]
  },
  heraldo_de_las_lenguas: {
    contact: [
      ['Hear ye! Oyez! Achtung!', '¡Oíd! ¡Oyez! ¡Achtung!'],
      ['Announcing: confusion! Confusione!', '¡Anuncio: confusión! ¡Confusione!'],
      ['Welcome, bienvenue, willkommen. Die.', 'Bienvenido, bienvenue, willkommen. Muere.'],
      ['By order of Babel, attention!', '¡Por orden de Babel, atención!']
    ],
    monster_hits: [
      ['Touché! Treffer! Hit!', '¡Touché! ¡Treffer! ¡Tocado!'],
      ['Proclaimed and delivered!', '¡Proclamado y entregado!'],
      ['Ecce! Pain, in every tongue!', '¡Ecce! ¡Dolor, en todas las lenguas!']
    ],
    monster_hurt: [
      ['Ouch! Aïe! Autsch!', '¡Ay! ¡Aïe! ¡Autsch!'],
      ['Unheard of! Inaudito!', '¡Inaudito! ¡Unheard of!'],
      ['How rude, wie unhöflich!', '¡Qué grosero, wie unhöflich!']
    ],
    monster_low: [
      ['Announcing... my retreat? Nein!', 'Anuncio... ¿mi retirada? ¡Nein!'],
      ['My voice... ma voix...', 'Mi voz... ma voix...'],
      ['Words fail me. Literally.', 'Me faltan las palabras. Literal.']
    ],
    player_low: [
      ['Hear ye: the hero falls!', '¡Oíd: el héroe cae!'],
      ['Finito! Almost finito!', '¡Finito! ¡Casi finito!'],
      ['Breaking news: you lose.', 'Última noticia: pierdes.']
    ],
    player_potion: [
      ['Salud! Prost! Cheers! Useless.', '¡Salud! ¡Prost! ¡Cheers! Inútil.'],
      ['A toast to your defeat!', '¡Un brindis por tu derrota!'],
      ['Drink, trink, bois. Same ending.', 'Bebe, trink, bois. Mismo final.']
    ],
    player_guard: [
      ['Hiding? Cachette! Versteck!', '¿Escondido? ¡Cachette! ¡Versteck!'],
      ['Proclaimed: the shield is cowardly!', '¡Proclamo: el escudo es cobarde!'],
      ['Behind the shield, hinter dem Schild!', '¡Tras el escudo, hinter dem Schild!']
    ],
    player_retreat: [
      ['Adieu! Ciao! Auf Wiedersehen!', '¡Adieu! ¡Ciao! ¡Auf Wiedersehen!'],
      ['Announcing: the hero flees!', '¡Anuncio: el héroe huye!'],
      ['Run, corre, lauf!', '¡Corre, run, lauf!']
    ],
    monster_death: [
      ['Final... announcement...', 'Último... anuncio...'],
      ['Fin... finis... the end.', 'Fin... finis... the end.'],
      ['Babel... falls silent...', 'Babel... se calla...'],
      ['No one... will translate me...', 'Nadie... me traducirá...']
    ]
  },
  jardinero_colgante: {
    contact: [
      ['Ah, a weed on my terraces.', 'Ah, maleza en mis terrazas.'],
      ['Mind the roses. They bite.', 'Cuidado con las rosas. Muerden.'],
      ['Floor four. Everything here grows.', 'Piso cuatro. Aquí todo crece.'],
      ['Time to prune.', 'Hora de podar.']
    ],
    monster_hits: [
      ['Snip. Clean cut.', 'Zas. Corte limpio.'],
      ['Pruned.', 'Podado.'],
      ['The sickle is kind. Mostly.', 'La hoz es amable. Casi siempre.']
    ],
    monster_hurt: [
      ['You trampled my lilies.', 'Pisaste mis lirios.'],
      ['Careful. Roots run deep.', 'Cuidado. Las raíces son hondas.'],
      ['Hm. A thorn of your own.', 'Mm. Tienes tu propia espina.']
    ],
    monster_low: [
      ['Autumn comes early...', 'El otoño llega temprano...'],
      ['My leaves... are falling...', 'Mis hojas... se caen...'],
      ['Water... I need water...', 'Agua... necesito agua...']
    ],
    player_low: [
      ['You wilt so quickly.', 'Te marchitas tan rápido.'],
      ['You will make good compost.', 'Serás buen abono.'],
      ['Lie down among the flowers.', 'Acuéstate entre las flores.']
    ],
    player_potion: [
      ['Watering yourself? Sensible.', '¿Te riegas? Sensato.'],
      ['A little rain before the harvest.', 'Un poco de lluvia antes de la cosecha.'],
      ['Drink. Plants need it too.', 'Bebe. Las plantas también.']
    ],
    player_guard: [
      ['Vines grow around shields.', 'Las enredaderas rodean los escudos.'],
      ['I am patient. Gardens teach that.', 'Soy paciente. El jardín enseña eso.'],
      ['A shield is just a big leaf.', 'Un escudo es solo una hoja grande.']
    ],
    player_retreat: [
      ['Go. Weeds always come back.', 'Vete. La maleza siempre vuelve.'],
      ['Mind the steps. Mossy.', 'Cuidado con los escalones. Hay musgo.'],
      ['Run. I will tend your grave.', 'Corre. Yo cuidaré tu tumba.']
    ],
    monster_death: [
      ['Plant me... somewhere sunny...', 'Plántame... donde dé el sol...'],
      ['The garden... keeps growing...', 'El jardín... sigue creciendo...'],
      ['Water... the roses...', 'Riega... las rosas...'],
      ['From soil... to soil.', 'De la tierra... a la tierra.']
    ]
  },
  astrologo_caldeo: {
    contact: [
      ['Ah. The stars said you would come.', 'Ah. Las estrellas dijeron que vendrías.'],
      ['Mars is rising. Bad for you.', 'Marte asciende. Mal para ti.'],
      ['Floor five. Your fate is written.', 'Piso cinco. Tu destino está escrito.'],
      ['I have your chart. It is short.', 'Tengo tu carta astral. Es corta.']
    ],
    monster_hits: [
      ['As foretold.', 'Tal como predije.'],
      ['A falling star. On you.', 'Una estrella fugaz. Sobre ti.'],
      ['Written in the sky!', '¡Escrito en el cielo!']
    ],
    monster_hurt: [
      ['That was not in the stars.', 'Eso no estaba en las estrellas.'],
      ['Mercury retrograde, clearly.', 'Mercurio retrógrado, seguro.'],
      ['A minor eclipse. Nothing more.', 'Un eclipse menor. Nada más.']
    ],
    monster_low: [
      ['The stars... misled me...', 'Las estrellas... me engañaron...'],
      ['My constellation... dims...', 'Mi constelación... se apaga...'],
      ['Recalculate the heavens!', '¡Recalcular el cielo!']
    ],
    player_low: [
      ['Your star is setting.', 'Tu estrella se está poniendo.'],
      ['I saw this hour. Exactly this.', 'Vi esta hora. Exactamente esta.'],
      ['The heavens close their eyes.', 'El cielo cierra los ojos.']
    ],
    player_potion: [
      ['Drink. The stars do not care.', 'Bebe. A las estrellas no les importa.'],
      ['A potion? Not in your chart.', '¿Una poción? No está en tu carta.'],
      ['Delaying fate. How quaint.', 'Demorar el destino. Qué pintoresco.']
    ],
    player_guard: [
      ['Shields cannot block the sky.', 'Ningún escudo tapa el cielo.'],
      ['I aim from the zodiac.', 'Apunto desde el zodíaco.'],
      ['Hide. The stars still see you.', 'Escóndete. Las estrellas igual te ven.']
    ],
    player_retreat: [
      ['Run. I know where you go.', 'Corre. Sé adónde vas.'],
      ['Your path is charted anyway.', 'Tu camino ya está trazado.'],
      ['Flee under a bad moon.', 'Huye bajo una mala luna.']
    ],
    monster_death: [
      ['I did not... foresee this...', 'Esto... no lo vi venir...'],
      ['The stars... lied...', 'Las estrellas... mintieron...'],
      ['Dark... sky...', 'Cielo... oscuro...'],
      ['Read my chart... next time...', 'Lee mi carta... la próxima vez...']
    ]
  },
  portero_de_bronce: {
    contact: [
      ['Boom. Boom. Closed.', 'Bum. Bum. Cerrado.'],
      ['No... entry.', 'Prohibido... pasar.'],
      ['Knock. If you dare.', 'Golpea. Si te atreves.'],
      ['Closed.', 'Cerrado.']
    ],
    monster_hits: [
      ['Boom!', '¡Bum!'],
      ['Slam.', 'Portazo.'],
      ['Shut.', 'Cerrada.']
    ],
    monster_hurt: [
      ['Bonnng...', 'Bonnng...'],
      ['Dent.', 'Abollado.'],
      ['Hmmmm.', 'Mmmmm.']
    ],
    monster_low: [
      ['Hinges... failing...', 'Bisagras... fallan...'],
      ['Creeeak...', 'Crrriiic...'],
      ['Ajar...', 'Entreabierto...']
    ],
    player_low: [
      ['Shut... you out.', 'Te... dejo afuera.'],
      ['Locked.', 'Con llave.'],
      ['Boom... soon.', 'Bum... pronto.']
    ],
    player_potion: [
      ['Hmmm. Drink.', 'Mmm. Bebe.'],
      ['No... matter.', 'No... importa.'],
      ['Still... closed.', 'Sigue... cerrado.']
    ],
    player_guard: [
      ['Bronze... beats wood.', 'Bronce... gana a madera.'],
      ['Knock... knock.', 'Toc... toc.'],
      ['Wait. Doors wait.', 'Espera. Las puertas esperan.']
    ],
    player_retreat: [
      ['Good. Closed.', 'Bien. Cerrado.'],
      ['Boom. Gone.', 'Bum. Se fue.'],
      ['Door... stays.', 'La puerta... se queda.']
    ],
    monster_death: [
      ['Open...', 'Abierto...'],
      ['Boooom...', 'Buuuum...'],
      ['Pass... through.', 'Pasa... adelante.'],
      ['Unlocked... at last.', 'Sin llave... por fin.']
    ]
  },
  voz_de_todas_las_lenguas: {
    contact: [
      ['We are every tongue. Kneel.', 'Somos todas las lenguas. Arrodíllate.'],
      ['You climbed seven floors. For this.', 'Subiste siete pisos. Para esto.'],
      ['At the summit, all speak as one.', 'En la cima, todos hablan como uno.'],
      ['We knew your word before you.', 'Sabíamos tu palabra antes que tú.']
    ],
    monster_hits: [
      ['Hear us. All of us.', 'Escúchanos. A todos.'],
      ['One word. Every meaning.', 'Una palabra. Todos los sentidos.'],
      ['The tower answers.', 'La torre responde.']
    ],
    monster_hurt: [
      ['You wound a thousand voices.', 'Hieres a mil voces.'],
      ['Hm. A dialect of defiance.', 'Mm. Un dialecto de rebeldía.'],
      ['We felt that. Every one of us.', 'Lo sentimos. Cada uno de nosotros.']
    ],
    monster_low: [
      ['Our voices... scatter...', 'Nuestras voces... se dispersan...'],
      ['The tongues... divide again...', 'Las lenguas... se dividen otra vez...'],
      ['Babel... trembles.', 'Babel... tiembla.']
    ],
    player_low: [
      ['Your last word approaches.', 'Se acerca tu última palabra.'],
      ['Join the chorus. Be silent.', 'Únete al coro. Calla.'],
      ['Every language says: fall.', 'Todas las lenguas dicen: cae.']
    ],
    player_potion: [
      ['Drink. We have eternity.', 'Bebe. Tenemos la eternidad.'],
      ['A small mercy. Ours is larger.', 'Una pequeña piedad. La nuestra es mayor.'],
      ['Delay changes no tongue.', 'Demorar no cambia ninguna lengua.']
    ],
    player_guard: [
      ['Words pass through shields.', 'Las palabras atraviesan escudos.'],
      ['Hide. We speak inside you.', 'Escóndete. Hablamos dentro de ti.'],
      ['Your silence is also a word.', 'Tu silencio también es una palabra.']
    ],
    player_retreat: [
      ['Descend. The tower remembers.', 'Baja. La torre recuerda.'],
      ['Flee in any language.', 'Huye en cualquier lengua.'],
      ['We will call you back.', 'Te volveremos a llamar.']
    ],
    monster_death: [
      ['We... become... many again...', 'Volvemos... a ser... muchos...'],
      ['The one tongue... breaks.', 'La lengua única... se quiebra.'],
      ['Babel... falls silent.', 'Babel... queda en silencio.'],
      ['Speak for us... now.', 'Habla por nosotros... ahora.']
    ]
  }
}

// Los golpes del Coloso (lib/world-boss.js) y el aviso que les toca.
export const BOSS_WINDUP = {
  punio_izquierdo: 'windup_slam',
  punio_derecho: 'windup_slam',
  colapso: 'windup_slam',
  onda: 'windup_sweep',
  barrido: 'windup_sweep'
}

export const MONSTER_IDS = Object.keys(MONSTERS)

export function eventsOf(monster) {
  return monster === BOSS ? BOSS_EVENTS : EVENTS
}

const langIndex = (lang) => (lang === 'es' ? 1 : 0)

/** Las frases de un monstruo para un evento, en un idioma (o una lista vacia). */
export function linesOf(monster, event, lang = 'en') {
  const pairs = LINES[monster] && LINES[monster][event]
  return pairs ? pairs.map((pair) => pair[langIndex(lang)]) : []
}

/** Las palabras de una frase, contadas por los espacios. */
export function wordCount(text) {
  return String(text).trim().split(/\s+/).filter(Boolean).length
}

/** El archivo de una frase, relativo a assets/voces/. */
export function fileOf(monster, lang, event, index) {
  return `${monster}/${lang}/${event}-${index + 1}.mp3`
}

/**
 * El pedido de voz para ElevenLabs Voice Design: la personalidad y como suena.
 * Sin nombres de personas ni de marcas.
 */
export function voiceDescription(monster) {
  const entry = MONSTERS[monster]
  if (!entry) return ''
  const v = entry.voice
  return (
    `A fantasy video game monster: ${entry.personality} ` +
    `Voice: ${v.gender}, ${v.age}; ${v.timbre}; ${v.accent} accent; ${v.pace}. ` +
    'Clear diction, studio quality, no background noise.'
  )
}

/** Un texto de muestra de 100 a 1000 caracteres con sus propias frases, para disenar la voz. */
export function sampleText(monster) {
  let text = ''
  for (const event of eventsOf(monster)) {
    for (const line of linesOf(monster, event, 'en')) {
      if (text.length >= 160) break
      text += (text ? ' ' : '') + line
    }
  }
  while (text.length < 100) text += ' ' + text
  return text.slice(0, 1000)
}

/** Todas las frases, una por archivo: monstruo, idioma, evento, numero, texto y archivo. */
export function allLines() {
  const out = []
  for (const monster of MONSTER_IDS) {
    for (const lang of LANGS) {
      for (const event of eventsOf(monster)) {
        linesOf(monster, event, lang).forEach((text, index) => {
          out.push({ monster, lang, event, index, text, file: fileOf(monster, lang, event, index) })
        })
      }
    }
  }
  return out
}

// Un generador chico con semilla (mulberry32): mismos numeros en cada corrida.
export function seeded(seed = 1) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Elige que dice cada monstruo. pick(monster, event, time, lang) devuelve
 * { monster, event, lang, index, text } o null si le toca callarse: espera
 * `cooldown` segundos entre dos frases del mismo monstruo (salvo PRIORITY),
 * algunos eventos hablan solo a veces (CHANCE) y nunca repite la ultima frase
 * del mismo evento.
 */
export function createPicker({ seed = 1, cooldown = COOLDOWN, chance = CHANCE } = {}) {
  const random = seeded(seed)
  const spoke = new Map()
  const lastIndex = new Map()
  const priority = new Set(PRIORITY)

  function pick(monster, event, time, lang = 'en') {
    if (!eventsOf(monster).includes(event)) return null
    const lines = linesOf(monster, event, lang)
    if (!lines.length) return null
    const urgent = priority.has(event)
    const last = spoke.has(monster) ? spoke.get(monster) : -Infinity
    if (!urgent && time - last < cooldown) return null
    const odds = chance[event]
    if (!urgent && odds !== undefined && random() >= odds) return null
    const key = monster + '|' + event
    const before = lastIndex.has(key) ? lastIndex.get(key) : -1
    const choices = lines.map((_, i) => i).filter((i) => i !== before || lines.length === 1)
    const index = choices[Math.floor(random() * choices.length)]
    spoke.set(monster, time)
    lastIndex.set(key, index)
    return { monster, event, lang, index, text: lines[index] }
  }

  function reset() {
    spoke.clear()
    lastIndex.clear()
  }

  return { pick, reset }
}

const FILE = /^[a-z_]+\/(en|es)\/[a-z_]+-\d+\.mp3$/

/**
 * Revisa el manifiesto de los audios. Forma:
 *   { version: 1, model, format,
 *     monsters: { <id>: { voice?, lines: { <lang>: { <evento>: [ { file, text } | null ] } } } } }
 * Devuelve la lista de problemas (vacia si esta bien).
 */
export function validateManifest(manifest) {
  const errors = []
  if (!manifest || typeof manifest !== 'object') return ['el manifiesto no es un objeto']
  if (manifest.version !== 1) errors.push('version distinta de 1')
  if (!manifest.monsters || typeof manifest.monsters !== 'object') {
    errors.push('falta monsters')
    return errors
  }
  for (const [monster, entry] of Object.entries(manifest.monsters)) {
    if (!MONSTERS[monster]) {
      errors.push(`monstruo desconocido: ${monster}`)
      continue
    }
    if (!entry || typeof entry.lines !== 'object' || !entry.lines) {
      errors.push(`${monster}: falta lines`)
      continue
    }
    for (const [lang, events] of Object.entries(entry.lines)) {
      if (!LANGS.includes(lang)) {
        errors.push(`${monster}: idioma desconocido ${lang}`)
        continue
      }
      for (const [event, list] of Object.entries(events || {})) {
        if (!eventsOf(monster).includes(event)) {
          errors.push(`${monster}/${lang}: evento desconocido ${event}`)
          continue
        }
        if (!Array.isArray(list)) {
          errors.push(`${monster}/${lang}/${event}: no es una lista`)
          continue
        }
        list.forEach((item, index) => {
          if (item === null) return
          const where = `${monster}/${lang}/${event}/${index}`
          if (!item || typeof item.file !== 'string' || typeof item.text !== 'string') {
            errors.push(`${where}: falta file o text`)
          } else if (!FILE.test(item.file) || item.file !== fileOf(monster, lang, event, index)) {
            errors.push(`${where}: archivo inesperado ${item.file}`)
          }
        })
      }
    }
  }
  return errors
}

// La entrada del manifiesto de una frase, o null.
function clipOf(entry, lang, event, index) {
  const list = entry && entry.lines && entry.lines[lang] && entry.lines[lang][event]
  return (Array.isArray(list) && list[index]) || null
}

/**
 * El mp3 de una frase segun el manifiesto, o null: si no esta, o si el texto
 * cambio desde que se genero (entonces solo va el globo). Si el idioma elegido
 * no tiene ese mp3 (el castellano todavia no se grabo), va el de ingles del
 * mismo evento y numero, que dice lo mismo: el globo queda en castellano.
 */
export function audioFor(manifest, line) {
  if (!manifest || !manifest.monsters || !line) return null
  const entry = manifest.monsters[line.monster]
  const item = clipOf(entry, line.lang, line.event, line.index)
  if (item && item.text === line.text) return item.file
  // Solo si la frase es la de ahora en su idioma: asi el par es el mismo.
  if (
    line.lang === 'en' ||
    linesOf(line.monster, line.event, line.lang)[line.index] !== line.text
  ) {
    return null
  }
  const english = linesOf(line.monster, line.event, 'en')[line.index]
  const other = clipOf(entry, 'en', line.event, line.index)
  return other && english !== undefined && other.text === english ? other.file : null
}

/** Cuanto se lee en el globo, en segundos: mas palabras, mas tiempo. */
export function readTime(text) {
  return Math.min(5, Math.max(2, 1.2 + wordCount(text) * 0.35))
}
