// Los personajes propios: de que modelo de Tripo Studio sale cada uno y que hay que
// arreglarle. Sumar uno es sumar una fila (README.md). `node hornear.mjs --piezas <nombre>`
// muestra las piezas sueltas del modelo con su caja, para `fijas`, `fuera` y `arma`.
//
//  - original: el archivo exportado de Studio, sin .glb.
//  - tripo: el id del modelo en Studio. El archivo lo trae adentro y se compara.
//  - opengame: en vez de `tripo`, el id en OpenGame Game Character Database; el original sale
//    de adelgazar.py.
//  - oficio: el de lib/aventureros.js; suma los clips de pelea de esa arma.
//  - tunica: lleva falda larga y mangas anchas; 'ancha', o 'angosta' si va pegada a las
//    piernas.
//  - cresta: lo que un rodete o un penacho sale por encima de la cabeza (el alto es 1 sin
//    contarlo).
//  - arma: { mano, suelta }. La que ya viene en el puno necesita solo la mano. Las piezas
//    de `suelta` se llevan a esa mano: `agarre` es a que altura se toma (0 a 1), `escala`
//    su tamano y `arco` las pone como un arco.
//    `puno: true` si la mano ya vino cerrada.
//    Con `espada: { acero, bronce, cuero }` se le hace una (forja.mjs), de esos colores.
//  - fijas: { hueso: [caja] }, piezas duras que van enteras con un hueso.
//  - escudo: { lado: [caja] }, un escudo que va colgado de ese antebrazo.
//  - capa: { piezas: [caja] } o { z }, una capa larga que cuelga de la espalda y no de los
//    brazos; con `z`, todo lo que queda atras de esa profundidad.
//  - fuera: [caja], piezas que no van.
//  - vara: { dentro: caja, largo }, un palo soldado al cuerpo que no va: los triangulos de esa
//    caja con un lado de mas de `largo`.
//  - pies: true si la suela vino atada a medias con la pantorrilla (el paso sale en 0).
//  - gordo: true si los brazos son cortos y anchos: la manga entera va con el brazo.
//  - tinte: colores de la textura que se cambian (color.mjs), para que coincida con su
//    retrato: [{ tono, satura, brillo, dentro, a }].
// Una pieza se nombra por su caja, [[x, y, z], [x, y, z]], tal como la muestra --piezas: con
// el cuerpo de 1 de alto, parado en y = 0 y centrado en la cadera. { dentro: caja } son todas
// las que entran en esa caja.
export const ELENCO = {
  ilyra: {
    original: 'runa-p025',
    tripo: 'f50f42df-460f-489e-83d1-ce416bf75f40',
    tunica: 'angosta',
    arma: { mano: 'Right' }
  },
  theryn: {
    original: 'runa-p021',
    tripo: '5a937970-ba85-482c-a3d9-0de24f5c2ad3',
    cresta: 0.075,
    // La cola de la capa, el disco y la bolsa de la cintura.
    fijas: {
      Hips: [
        [
          [-0.04, 0.38, -0.59],
          [0.03, 0.52, -0.13]
        ],
        [
          [0.03, 0.43, 0.03],
          [0.18, 0.6, 0.15]
        ],
        [
          [-0.19, 0.46, -0.13],
          [-0.06, 0.62, -0.04]
        ]
      ]
    }
  },
  mirael: {
    original: 'runa-p011',
    tripo: '523bcee5-ece7-4540-9c4f-18b9c28d62f5',
    tunica: 'angosta',
    // El baculo vino al costado, atado a un muslo.
    arma: {
      mano: 'Right',
      agarre: 0.55,
      escala: 0.9,
      suelta: [
        [
          [-0.31, 0.3, -0.2],
          [0.21, 0.95, 0.49]
        ],
        [
          [0.15, 0.91, 0.45],
          [0.26, 1.05, 0.59]
        ]
      ]
    }
  },
  nym: {
    original: 'runa-p023',
    tripo: '2c533f3a-4f18-4d03-9ea0-2e808224e9b0',
    // Las dos espadas vinieron atadas a los muslos.
    fijas: {
      Hips: [
        [
          [-0.15, 0.37, -0.38],
          [0.03, 0.63, 0.08]
        ],
        [
          [0.05, 0.37, -0.51],
          [0.13, 0.63, 0.02]
        ]
      ]
    }
  },
  vaelis: {
    original: 'runa-p022',
    tripo: 'ecad5b5f-fe52-4005-8e99-7cc86a7254cf',
    oficio: 'staff',
    tunica: 'ancha',
    arma: { mano: 'Right' },
    // Las piernas de adentro: salen por la tela y sin ellas no se nota.
    fuera: [
      [
        [-0.11, 0.08, -0.06],
        [0.1, 0.61, 0.05]
      ]
    ]
  },
  yara: {
    original: 'runa-p026',
    tripo: '60fa4f7a-bb16-4b09-8ed3-3086bc2abc39',
    oficio: 'bow',
    // El arco vino colgado de un muslo: la cuerda, la madera y sus adornos.
    arma: {
      mano: 'Left',
      arco: true,
      suelta: [
        [
          [0.03, 0.37, 0.02],
          [0.17, 1.0, 0.1]
        ],
        [
          [0.13, 0.33, 0.01],
          [0.23, 1.04, 0.13]
        ],
        [
          [0.21, 0.75, 0.09],
          [0.23, 0.78, 0.12]
        ],
        [
          [0.16, 0.97, 0.02],
          [0.17, 0.97, 0.03]
        ],
        [
          [0.17, 0.55, 0.08],
          [0.2, 0.57, 0.11]
        ]
      ]
    },
    // El carcaj y las flechas.
    fijas: {
      Spine: [
        [
          [-0.19, 0.59, -0.17],
          [0.03, 0.98, -0.12]
        ],
        [
          [-0.12, 0.54, -0.18],
          [0.08, 0.82, -0.07]
        ],
        [
          [-0.19, 0.59, -0.12],
          [0.02, 0.97, -0.08]
        ],
        [
          [-0.17, 0.59, -0.13],
          [0.03, 0.98, -0.1]
        ],
        [
          [-0.21, 0.59, -0.15],
          [0.02, 0.96, -0.12]
        ],
        [
          [-0.21, 0.59, -0.12],
          [0.02, 0.96, -0.1]
        ]
      ]
    }
  },
  veyra: {
    original: 'runa-p060',
    tripo: '459a171d-ce55-4258-b5c3-d59fec1c9f8e',
    arma: { mano: 'Right' },
    // Las alas vinieron atadas a los brazos.
    fijas: {
      Spine: [
        {
          dentro: [
            [-0.51, 0.25, -0.27],
            [0.51, 1.03, -0.045]
          ]
        }
      ]
    }
  },
  sael: {
    original: 'runa-p084',
    tripo: '35017996-c0a6-4946-8e9b-c6ec6b4f796f',
    tunica: 'ancha',
    pies: true,
    // El baculo vino delante de la mano abierta.
    arma: {
      mano: 'Right',
      agarre: 0.62,
      suelta: [
        [
          [-0.48, 0, 0.07],
          [-0.32, 0.94, 0.3]
        ],
        [
          [-0.45, 0.86, 0.16],
          [-0.35, 1.02, 0.25]
        ]
      ]
    }
  },
  aldren: {
    original: 'runa-p020',
    tripo: '8cbedfe7-ebf9-4892-ac92-4e5bac489216',
    // La espada envainada.
    fijas: {
      Hips: [
        {
          dentro: [
            [-0.21, 0.03, 0.14],
            [0.01, 0.63, 0.22]
          ]
        }
      ]
    },
    // El pelo y la barba, grises como en su retrato.
    tinte: [
      {
        tono: [6, 36],
        satura: 0.62,
        brillo: 0.3,
        dentro: [
          [-0.16, 0.5, -0.3],
          [0.14, 1.01, 0.3]
        ],
        a: '#9a9a9c'
      }
    ]
  },
  cedric: {
    original: 'runa-p018',
    tripo: '4b47a041-ab87-4540-a60d-f058efb9a912',
    escudo: {
      Left: [
        {
          dentro: [
            [0.36, 0.45, -0.26],
            [0.51, 0.88, 0.38]
          ]
        }
      ]
    }
  },
  roan: {
    original: 'runa-p017',
    tripo: '7b3cbe6d-035d-4a60-80f3-6f44aecde3dd',
    arma: { mano: 'Right' },
    escudo: {
      Left: [
        {
          dentro: [
            [0.17, 0.26, 0.005],
            [0.41, 0.74, 0.46]
          ]
        }
      ]
    }
  },
  brom: {
    original: 'runa-p043',
    tripo: '830ce808-1624-4700-87c7-ec1049e63c78',
    arma: { mano: 'Right' },
    // La barba y las cejas, negras como en su retrato.
    tinte: [{ tono: [5, 22], satura: 0.78, brillo: 0.75, a: '#26211f' }]
  },
  bruno: {
    original: 'runa-p013',
    tripo: 'dbdcfb49-5e0f-4662-bfbd-65ec21c175a5',
    gordo: true
  },
  sira: {
    original: 'runa-p015',
    tripo: 'e6df2f30-5337-4a14-b172-ea7f585c88bf',
    arma: { mano: 'Right' },
    // Las tenazas.
    fijas: {
      RightHand: [
        {
          dentro: [
            [-0.49, 0.65, -0.05],
            [-0.33, 0.89, 0.03]
          ]
        }
      ]
    }
  },
  alma: {
    original: 'runa-p046',
    tripo: '786b354e-f1b7-48ad-982c-902c94ec7537',
    tunica: 'angosta',
    arma: { mano: 'Left' },
    // El habito, blanco como en su retrato.
    tinte: [{ tono: [215, 245], satura: 0.35, a: '#d9d3c6' }]
  },
  olmo: {
    original: 'runa-p014',
    tripo: '716b5f4c-8909-4b93-bf5c-e60584cdca77',
    tunica: 'ancha',
    arma: { mano: 'Right' }
  },
  odo: {
    original: 'runa-p076',
    tripo: '2a046dc8-d713-44a1-a225-c1fba9a21360',
    oficio: 'hammer',
    pies: true,
    arma: { mano: 'Right' }
  },
  iris: {
    original: 'runa-p048',
    tripo: 'a78d912d-e691-4a0e-8bf7-fbbe80e5157a',
    tunica: 'ancha',
    capa: {
      piezas: [
        [
          [-0.26, 0.06, -0.48],
          [0.25, 0.8, 0.1]
        ]
      ]
    },
    // El baculo: vende pociones y no lleva nada.
    fuera: [
      {
        dentro: [
          [-0.48, -0.03, 0.145],
          [-0.24, 1.07, 0.2]
        ]
      }
    ],
    // La capa y la tunica, verdes como en su retrato.
    tinte: [
      { tono: [200, 219], satura: 0.45, a: '#3f7a4a' },
      { tono: [219, 245], satura: 0.4, a: '#1f4a2f' }
    ]
  },
  lina: {
    original: 'runa-p047',
    tripo: '28dd82ca-32e0-417d-940b-badfa3ad2ce8',
    tunica: 'ancha',
    capa: { z: -0.02 },
    arma: { mano: 'Right' },
    // Los adornos del baculo: sin ellos es el baston de su rodilla.
    fuera: [
      {
        dentro: [
          [-0.51, 0.77, 0.15],
          [-0.32, 1.03, 0.25]
        ]
      }
    ],
    tinte: [{ tono: [215, 250], satura: 0.35, a: '#4d7a48' }]
  },
  ines: {
    original: 'runa-p045',
    tripo: 'be760933-11b0-4025-8a95-323c7cf9c0ed',
    tunica: 'angosta',
    capa: {
      piezas: [
        [
          [-0.33, 0.11, -0.13],
          [0.28, 1, 0.09]
        ]
      ]
    },
    fuera: [
      {
        dentro: [
          [0.33, -0.01, 0.045],
          [0.52, 1.07, 0.17]
        ]
      }
    ],
    tinte: [
      { tono: [215, 250], satura: 0.4, a: '#8a76b4' },
      // La piel: la cara y las manos.
      { tono: [8, 32], satura: 0.28, brillo: [0.55, 1], a: '#7d4f35' }
    ]
  },
  tadeo: {
    original: 'runa-p005',
    tripo: '3a79469c-03b6-4960-a39f-88a331724126',
    // La lanza dorada, que es la vara con la que enciende los faroles.
    arma: {
      mano: 'Right',
      agarre: 0.62,
      suelta: [
        [
          [-0.22, 0.23, 0.17],
          [-0.1, 0.87, 0.2]
        ],
        [
          [-0.25, 0.86, 0.16],
          [-0.19, 1.07, 0.2]
        ],
        [
          [-0.13, 0.18, 0.17],
          [-0.09, 0.24, 0.2]
        ]
      ]
    },
    capa: {
      piezas: [
        [
          [-0.25, 0.14, -0.36],
          [0.36, 0.84, 0.06]
        ]
      ]
    },
    // Los dos cuervos y una tercera mano, la que sostenia la lanza.
    fuera: [
      [
        [-0.28, 0.82, -0.13],
        [-0.1, 0.98, 0.07]
      ],
      [
        [0.09, 0.82, -0.14],
        [0.25, 1, 0.06]
      ],
      [
        [0.15, 0.85, -0.13],
        [0.27, 0.96, 0.1]
      ],
      [
        [-0.28, 0.87, -0.12],
        [-0.15, 0.95, 0.1]
      ],
      [
        [-0.25, 0.64, -0.01],
        [-0.14, 0.71, 0.23]
      ]
    ],
    tinte: [{ tono: [222, 252], satura: 0.4, a: '#4d475c' }]
  },
  bastian: {
    original: 'runa-p008',
    tripo: 'ed51c66f-e08d-4451-8559-e102a85f3f06',
    oficio: 'sword',
    arma: { mano: 'Right', espada: { acero: '#b4bec8', bronce: '#8a6a3c', cuero: '#4a2c1c' } },
    escudo: {
      Left: [
        {
          dentro: [
            [-0.04, 0.24, 0.085],
            [0.37, 0.69, 0.35]
          ]
        }
      ]
    },
    // La lanza de la espalda.
    vara: {
      dentro: [
        [-0.35, 0.25, -0.2],
        [0.25, 1.1, -0.06]
      ]
    },
    fuera: [
      {
        dentro: [
          [-0.32, 0.87, -0.14],
          [-0.18, 1.08, -0.08]
        ]
      }
    ],
    // La barba, castana.
    tinte: [
      {
        tono: [6, 30],
        satura: 0.68,
        brillo: 0.4,
        dentro: [
          [-0.14, 0.66, -0.02],
          [0.13, 0.9, 0.15]
        ],
        a: '#6e4629'
      }
    ]
  },
  zynrae: {
    original: 'runa-p006',
    tripo: '2eb799eb-2483-4209-bd08-71a2c7d05042',
    cresta: 0.045,
    pies: true,
    arma: { mano: 'Right' },
    escudo: {
      Left: [
        {
          dentro: [
            [0.12, 0.46, -0.07],
            [0.31, 0.78, 0.2]
          ]
        }
      ]
    },
    capa: { z: -0.085 },
    // Las alas y la aureola.
    fuera: [
      {
        dentro: [
          [-0.57, 0.3, -0.6],
          [0.55, 1.08, -0.06]
        ]
      },
      {
        dentro: [
          [-0.09, 0.97, -0.08],
          [0.09, 1.06, 0.04]
        ]
      }
    ],
    // Como en su retrato: la piel de elfa oscura, el pelo y los bordes de plata y la
    // armadura violeta.
    tinte: [
      { tono: [0, 360], satura: [0, 0.16], brillo: [0.62, 1], a: '#7347ab' },
      {
        tono: [4, 32],
        satura: 0.25,
        brillo: 0.3,
        dentro: [
          [-0.09, 0.8, -0.03],
          [0.09, 0.96, 0.14]
        ],
        a: '#7c84a2'
      },
      { tono: [215, 245], satura: 0.5, a: '#c8c8d6' },
      { tono: [33, 58], satura: 0.35, brillo: 0.3, a: '#c4c8d4' }
    ]
  },
  dara: {
    original: 'runa-p059',
    tripo: '2c0e5847-6911-40ea-84e7-4e315a09ad57',
    oficio: 'spear',
    // La lanza vino corta y tomada de la cola.
    arma: {
      mano: 'Right',
      puno: true,
      agarre: 0.5,
      escala: 1.45,
      suelta: [
        [
          [-0.29, 0.55, 0.23],
          [-0.23, 0.93, 0.5]
        ],
        [
          [-0.3, 0.93, 0.48],
          [-0.24, 1.1, 0.59]
        ]
      ]
    },
    escudo: {
      Left: [
        {
          dentro: [
            [0.105, 0.37, -0.105],
            [0.26, 0.66, 0.17]
          ]
        }
      ]
    },
    // Las alas.
    fuera: [
      [
        [-0.65, 0, -0.25],
        [-0.06, 1.03, -0.06]
      ],
      [
        [0.04, 0.63, -0.25],
        [0.63, 1.04, -0.06]
      ],
      {
        dentro: [
          [-0.66, 0.6, -0.26],
          [0.64, 0.88, -0.07]
        ]
      }
    ],
    // El peto y la falda, verdes como su ropa de siempre.
    tinte: [
      {
        tono: [0, 360],
        satura: [0, 0.3],
        brillo: [0.4, 1],
        dentro: [
          [-0.15, 0.28, -0.1],
          [0.15, 0.76, 0.12]
        ],
        a: '#5d8a4c'
      }
    ]
  },
  teo: {
    original: 'og-kofi-mensah',
    opengame: 'kofi-mensah',
    // La camisa, verde como su ropa de siempre.
    tinte: [
      {
        tono: [22, 60],
        satura: 0.38,
        brillo: 0.2,
        dentro: [
          [-0.45, 0.4, -0.2],
          [0.45, 0.84, 0.2]
        ],
        a: '#66774a'
      }
    ]
  },
  mara: {
    original: 'og-rowan-ashford',
    opengame: 'rowan-ashford',
    // El delantal, claro, de panadera.
    tinte: [
      {
        tono: [335, 8],
        satura: 0.45,
        brillo: 0.15,
        dentro: [
          [-0.2, 0.4, -0.2],
          [0.2, 0.83, 0.25]
        ],
        a: '#c9bda6'
      }
    ]
  },
  gael: {
    original: 'og-thibaut-mercier',
    opengame: 'thibaut-mercier'
  },
  nora: {
    original: 'og-tahnee-kahu',
    opengame: 'tahnee-kahu'
  },
  vera: {
    original: 'og-hedwig-falkenrath',
    opengame: 'hedwig-falkenrath',
    // El pelo, rojo como en su retrato: arriba, y a los costados sin tocar el cuello.
    tinte: [
      {
        tono: [0, 360],
        satura: [0, 0.13],
        brillo: [0.12, 1],
        dentro: [
          [-0.12, 0.932, -0.2],
          [0.12, 1.01, 0.12]
        ],
        a: '#74331f'
      },
      {
        tono: [0, 360],
        satura: [0, 0.2],
        brillo: [0.12, 1],
        dentro: [
          [-0.058, 0.9, -0.2],
          [0.058, 0.94, 0.045]
        ],
        a: '#74331f'
      }
    ]
  },
  elian: {
    original: 'og-toby-engstrom',
    opengame: 'toby-engstrom'
  }
}
