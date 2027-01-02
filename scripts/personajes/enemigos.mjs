// Los enemigos del reino: de que modelo de Tripo Studio sale cada uno, a
// assets/tripo/foe-<tipo>.glb. El tipo es el de lib/content.js. Las columnas son las de
// elenco.mjs, y ademas:
//
//  - estilo: el de tripo-golpes.mjs STYLES, de donde salen su guardia y sus golpes.
//  - golpes: los que da, si no son los del estilo (uno o dos).
//  - dos: las dos manos ya vinieron cerradas, cada una con su arma.
//  - quietas: las manos quedan como vinieron: sin dedos, o ya cerradas.
//  - arma.reves: { mano: [cajas] }, las que vinieron con la punta hacia el menique.
//  - arma.jabalina: una lanza corta; con `espalda`, las que lleva de repuesto.
//  - brilla: como un tinte, lo que da luz propia (los ojos, las runas) y de que color. Se
//    busca en la textura como vino, antes de `tinte`.
//  - duro: hasta que tamano una pieza suelta no se dobla (las piedras del golem).
//  - brazos: { x, desde, hasta }, donde terminan los brazos y empieza el cuerpo, en los que
//    los tienen juntos.
//
// Los colores son los de su retrato (assets/retratos).
const TODO = [0, 360]
const CELESTE = [170, 228]
const SANGRE = '#9c2a1e'

export const ENEMIGOS = {
  skeleton: {
    original: 'runa-e-esqueleto',
    tripo: 'eac2496d-3655-40bc-969e-1a4bdb81c340',
    estilo: 'unarmed',
    brilla: [
      {
        tono: CELESTE,
        satura: 0.35,
        brillo: 0.3,
        dentro: [
          [-0.08, 0.765, 0.08],
          [0.08, 0.832, 0.22]
        ],
        a: '#ff7a2a'
      }
    ],
    // Los remaches y la hebilla, de hierro viejo.
    tinte: [{ tono: CELESTE, satura: 0.35, a: '#7a6a58' }]
  },
  skeleton_archer: {
    original: 'runa-e-arquero',
    tripo: '927104ed-7b11-49b8-a960-42ecaa3d362f',
    estilo: 'longbow',
    // El arco vino delante del brazo: la cuerda, la madera y sus puntas.
    arma: {
      mano: 'Left',
      arco: true,
      suelta: [
        [
          [-0.22, 0.34, 0.13],
          [-0.19, 0.97, 0.21]
        ],
        [
          [-0.28, 0.36, 0.16],
          [-0.2, 0.95, 0.52]
        ],
        {
          dentro: [
            [-0.23, 0.29, 0.12],
            [-0.18, 0.37, 0.19]
          ]
        },
        {
          dentro: [
            [-0.23, 0.95, 0.17],
            [-0.19, 1, 0.21]
          ]
        }
      ]
    },
    // La flecha puesta y los dedos que la sostenian.
    fuera: [
      {
        dentro: [
          [-0.32, 0.59, 0.13],
          [-0.17, 0.72, 0.56]
        ]
      }
    ],
    brilla: [
      {
        tono: TODO,
        satura: 0,
        corte: [
          [-0.039, 0.816, 0.02],
          [-0.021, 0.841, 0.3]
        ],
        a: '#ff8a34'
      },
      {
        tono: TODO,
        satura: 0,
        corte: [
          [0.01, 0.816, 0.02],
          [0.028, 0.841, 0.3]
        ],
        a: '#ff8a34'
      }
    ]
  },
  skeleton_knight: {
    original: 'runa-e-caballero',
    tripo: '8045d3db-cd12-4254-afc0-7025f6202bdd',
    estilo: 'sword',
    arma: { mano: 'Right', espada: { acero: '#8f9aa4', bronce: '#6b4a2a', cuero: '#2c1a10' } },
    capa: { z: -0.09 },
    brilla: [
      {
        tono: CELESTE,
        satura: 0.35,
        brillo: 0.45,
        dentro: [
          [-0.06, 0.78, 0.045],
          [0.06, 0.842, 0.09]
        ],
        a: '#ff4a24'
      }
    ],
    // El yelmo y la ropa, de acero oscuro; la piel del cuello, de lobo.
    tinte: [
      { tono: CELESTE, satura: 0.25, a: '#3b424d' },
      { tono: [14, 42], satura: 0.6, brillo: 0.5, a: '#6a5f55' }
    ]
  },
  skeleton_elite: {
    original: 'runa-e-elite',
    tripo: 'cf3805da-6665-45d5-8020-153afc0f10f1',
    estilo: 'sword',
    arma: {
      mano: 'Right',
      escala: 1.3,
      espada: { acero: '#8fc4dc', bronce: '#4a5a68', cuero: '#2c1a10' }
    },
    brilla: [
      {
        tono: CELESTE,
        satura: 0.4,
        brillo: 0.45,
        dentro: [
          [-0.08, 0.68, 0.09],
          [0.065, 0.74, 0.14]
        ],
        a: '#4ad0ff'
      }
    ]
  },
  skeleton_king: {
    original: 'runa-e-rey',
    tripo: '6faa797b-6828-4b8e-83e4-547474bc82fa',
    estilo: 'sword',
    arma: {
      mano: 'Right',
      escala: 1.35,
      espada: { acero: '#b9c0c8', bronce: '#c08a3a', cuero: '#2c1a10' }
    },
    capa: { z: -0.12 },
    brilla: [
      {
        tono: TODO,
        satura: 0,
        corte: [
          [-0.068, 0.725, 0.03],
          [-0.036, 0.752, 0.3]
        ],
        a: '#ffb02e'
      },
      {
        tono: TODO,
        satura: 0,
        corte: [
          [0.022, 0.725, 0.03],
          [0.054, 0.752, 0.3]
        ],
        a: '#ffb02e'
      }
    ],
    tinte: [
      // El yelmo, de oro; el craneo, de hueso; las piedras, rojas; la capa, violeta.
      {
        tono: TODO,
        satura: [0, 0.28],
        brillo: 0.12,
        dentro: [
          [-0.3, 0.765, -0.2],
          [0.3, 1.01, 0.25]
        ],
        a: '#d8a032'
      },
      {
        tono: TODO,
        satura: [0, 0.34],
        brillo: 0.12,
        corte: [
          [-0.2, 0.74, -0.3],
          [0.2, 0.83, 0.02]
        ],
        a: '#d8a032'
      },
      {
        tono: CELESTE,
        satura: 0.3,
        corte: [
          [-0.1, 0.56, 0],
          [0.1, 0.772, 0.3]
        ],
        a: '#c9b98f'
      },
      { tono: CELESTE, satura: 0.35, a: '#b3202c' },
      {
        tono: [10, 50],
        satura: 0.35,
        corte: [
          [-0.5, 0.08, -0.4],
          [0.5, 0.62, -0.1]
        ],
        a: '#5a2a86'
      }
    ]
  },
  golem: {
    original: 'runa-e-golem',
    tripo: 'e31a508c-4c94-4f3f-bf77-d4c1d67467d5',
    estilo: 'unarmed',
    golpes: ['Smash', 'Punch_Cross'],
    gordo: true,
    quietas: true,
    // Las lajas de los hombros.
    fijas: {
      LeftArm: [
        {
          dentro: [
            [0.08, 0.77, -0.31],
            [0.4, 0.93, 0.06]
          ]
        }
      ],
      RightArm: [
        {
          dentro: [
            [-0.43, 0.77, -0.31],
            [-0.12, 0.93, 0.05]
          ]
        }
      ]
    },
    brazos: { x: 0.3, desde: 0.45, enteras: true },
    duro: 0.34,
    brilla: [{ tono: CELESTE, satura: 0.35, brillo: 0.6, a: '#ffc53a' }],
    tinte: [
      // La piedra, mas clara, y el musgo que le crecio encima.
      { tono: TODO, satura: [0, 0.3], a: '#8b8d86' },
      { tono: CELESTE, satura: 0.3, a: '#7a4f14', sombra: 1 },
      {
        tono: TODO,
        satura: [0, 0.3],
        corte: [
          [-0.45, 0.865, -0.35],
          [-0.14, 1.1, 0.35]
        ],
        a: '#4c5b31'
      },
      {
        tono: TODO,
        satura: [0, 0.3],
        corte: [
          [0.13, 0.865, -0.35],
          [0.45, 1.1, 0.35]
        ],
        a: '#4c5b31'
      },
      {
        tono: TODO,
        satura: [0, 0.3],
        corte: [
          [-0.13, 0.975, -0.35],
          [0.13, 1.1, 0.35]
        ],
        a: '#4c5b31'
      }
    ]
  },
  espectro: {
    original: 'runa-e-espectro',
    tripo: 'a8e7658f-4686-417a-ac29-476585636971',
    estilo: 'staff',
    tunica: 'ancha',
    quietas: true,
    brazos: { x: 0.19, hasta: 0.6 },
    brilla: [
      {
        tono: CELESTE,
        satura: 0.3,
        brillo: 0.5,
        corte: [
          [-0.06, 0.82, 0.05],
          [0.06, 0.89, 0.115]
        ],
        a: '#5cffe6'
      }
    ],
    // El celeste, del verde agua de su retrato.
    tinte: [{ tono: [180, 228], satura: 0.15, a: '#4d7476' }]
  },
  barbarian_raider: {
    original: 'runa-e-saqueador',
    tripo: '023f12b9-8cfd-4e26-8c15-1e967337ecb7',
    estilo: 'sword',
    golpes: ['Slash', 'Smash'],
    arma: {
      mano: 'Right',
      agarre: 0.3,
      suelta: [
        [
          [-0.42, 0.33, -0.08],
          [-0.18, 1.04, 0.04]
        ]
      ]
    },
    capa: {
      cajas: [
        [
          [-0.25, 0, -0.4],
          [0.25, 0.8, -0.12]
        ]
      ]
    },
    tinte: [
      // El azul, de cuero.
      { tono: [200, 235], satura: 0.4, a: '#6b4527' },
      // La pintura de guerra.
      {
        tono: TODO,
        satura: 0,
        brillo: 0.35,
        sombra: 0.4,
        corte: [
          [-0.052, 0.845, 0.04],
          [-0.032, 0.905, 0.2]
        ],
        a: SANGRE
      }
    ]
  },
  barbarian_thrower: {
    original: 'runa-e-lanzador',
    tripo: '3f38748f-466a-4911-b201-6464dc9903b9',
    estilo: 'spear',
    quietas: true,
    arma: {
      mano: 'Right',
      jabalina: { acero: '#c4c8cc', bronce: '#6b3a20', cuero: '#7a4a28' },
      espalda: [
        { p: [0.2, 0.3, -0.15], giro: [0, 0, 24] },
        { p: [0.13, 0.28, -0.17], giro: [0, 0, 14] }
      ]
    },
    // El escudo de la espalda.
    fuera: [
      {
        dentro: [
          [-0.36, 0.32, -0.36],
          [0.36, 1.02, -0.1]
        ]
      }
    ],
    tinte: [
      // El pelo, negro.
      {
        tono: [0, 30],
        satura: 0.5,
        brillo: [0, 0.75],
        corte: [
          [-0.2, 0.86, -0.3],
          [0.2, 1.1, 0.3]
        ],
        a: '#3a2a20'
      },
      {
        tono: TODO,
        satura: 0,
        brillo: 0.35,
        sombra: 0.4,
        corte: [
          [0.035, 0.735, 0.03],
          [0.056, 0.825, 0.2]
        ],
        a: SANGRE
      }
    ]
  },
  barbarian_chief: {
    original: 'runa-e-caudillo',
    tripo: '2a7d3342-f956-4875-957c-b7fe010f81c3',
    estilo: 'sword',
    golpes: ['Slash', 'Smash'],
    dos: true,
    arma: {
      mano: 'Right',
      reves: {
        Right: [
          {
            dentro: [
              [-0.69, 0.18, 0.09],
              [-0.37, 0.81, 0.26]
            ]
          }
        ],
        Left: [
          {
            dentro: [
              [0.37, 0.18, 0.07],
              [0.65, 0.81, 0.3]
            ]
          }
        ]
      }
    },
    // La capucha de oso, parda.
    tinte: [{ tono: [200, 240], satura: 0.3, a: '#5a3d28' }]
  }
}
