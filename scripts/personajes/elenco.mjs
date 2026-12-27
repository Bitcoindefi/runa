// Los personajes propios: de que modelo de Tripo Studio sale cada uno y que hay que
// arreglarle. Sumar uno es sumar una fila (README.md). `node hornear.mjs --piezas <nombre>`
// muestra las piezas sueltas del modelo con su caja, para `fijas`, `fuera` y `arma`.
//
//  - original: el archivo exportado de Studio, sin .glb.
//  - tripo: el id del modelo en Studio. El archivo lo trae adentro y se compara.
//  - oficio: el de lib/aventureros.js; suma los clips de pelea de esa arma.
//  - tunica: lleva falda larga y mangas anchas; 'ancha', o 'angosta' si va pegada a las
//    piernas.
//  - cresta: lo que un rodete o un penacho sale por encima de la cabeza (el alto es 1 sin
//    contarlo).
//  - arma: { mano, suelta }. La que ya viene en el puno necesita solo la mano. Las piezas
//    de `suelta` se llevan a esa mano: `agarre` es a que altura se toma (0 a 1), `escala`
//    su tamano y `arco` las pone como un arco.
//  - fijas: { hueso: [caja] }, piezas duras que van enteras con un hueso.
//  - escudo: { lado: [caja] }, un escudo que va colgado de ese antebrazo.
//  - fuera: [caja], piezas que no van.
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
  }
}
