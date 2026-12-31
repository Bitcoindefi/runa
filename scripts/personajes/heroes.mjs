// Los cuerpos del heroe: los que se eligen al empezar (lib/cuerpos.js). Son como los de
// elenco.mjs, con las mismas columnas, pero salen a heroe-<nombre>.glb con todos los clips
// de pelea y las manos vacias: lo que lleva se lo pone la pagina, segun el equipo. Por eso
// las armas y los escudos que traian de adorno van en `fuera`.
//
//  - puno: true si la mano izquierda, la del arma, ya vino cerrada.
//  - punos: true si la derecha tambien va cerrada.
//  - falda: true si lleva una falda corta que sigue a los muslos, sin achicarle el paso.
//  - puntas: [caja], puntas sueltas de la malla que se aplastan.
export const HEROES = {
  viajero: {
    original: 'heroe-viajero',
    tripo: '41f4cddb-0e76-446b-8668-a600086507b6',
    partes: {
      ropa: [{ tono: [21, 31], satura: 0.5, brillo: [0.37, 0.64] }],
      pelo: [
        {
          tono: [8, 44],
          satura: 0.35,
          brillo: [0.1, 0.62],
          dentro: [
            [-0.1, 0.845, -0.1],
            [0.1, 1.03, 0.1]
          ]
        }
      ],
      piel: [{ tono: [10, 24], satura: [0.35, 0.75], brillo: 0.66 }]
    },
    fijas: {
      LeftShoulder: [
        [
          [0.06, 0.79, -0.15],
          [0.21, 0.89, 0.06]
        ]
      ],
      RightShoulder: [
        {
          dentro: [
            [-0.23, 0.75, -0.18],
            [-0.045, 0.9, 0.1]
          ]
        }
      ]
    },
    falda: true,
    // De ahi colgaba lo que se saca.
    puntas: [
      [
        [0.15, 0.62, -0.23],
        [0.2, 0.7, -0.17]
      ]
    ],
    // El trapo y el hacha que colgaban atras.
    fuera: [
      [
        [-0.26, 0.23, -0.31],
        [0.16, 0.69, -0.08]
      ]
    ]
  },
  arquera: {
    original: 'runa-p012',
    tripo: 'ae75223b-ee45-449f-b6e4-43fb9de71401',
    partes: {
      ropa: [{ tono: [72, 135], satura: 0.28, brillo: 0.06 }],
      piel: [
        { tono: [10, 34], satura: [0.12, 0.64], brillo: 0.6 },
        {
          tono: [10, 30],
          satura: [0.3, 0.8],
          brillo: 0.32,
          dentro: [
            [-0.17, 0.22, -0.1],
            [0.17, 0.45, 0.09]
          ]
        }
      ],
      pelo: [
        {
          tono: [36, 60],
          satura: 0.16,
          brillo: 0.3,
          dentro: [
            [-0.14, 0.62, -0.17],
            [0.14, 1.03, 0.12]
          ]
        },
        {
          tono: [26, 44],
          satura: 0.6,
          brillo: 0.35,
          dentro: [
            [-0.14, 0.62, -0.17],
            [0.14, 1.03, 0.12]
          ]
        }
      ]
    },
    // El carcaj con sus flechas.
    fijas: {
      Spine: [
        [
          [-0.23, 0.85, -0.17],
          [-0.13, 0.98, -0.11]
        ],
        [
          [-0.19, 0.27, -0.19],
          [0.26, 0.88, -0.07]
        ],
        [
          [-0.23, 0.85, -0.13],
          [-0.13, 0.97, -0.06]
        ],
        [
          [-0.24, 0.53, -0.15],
          [0.08, 1.01, -0.12]
        ],
        [
          [-0.01, 0.53, -0.17],
          [0.08, 0.73, -0.07]
        ]
      ]
    }
  },
  elfo: {
    original: 'runa-p024',
    tripo: '06b2a005-bfcb-4824-818f-6b89a6bfc317',
    partes: {
      ropa: [{ tono: [74, 165], satura: 0.2, brillo: 0.04 }],
      pelo: [
        {
          tono: [0, 360],
          satura: [0, 0.14],
          brillo: 0.35,
          dentro: [
            [-0.095, 0.72, -0.1],
            [0.095, 1.01, 0.1]
          ]
        }
      ],
      piel: [{ tono: [8, 33], satura: [0.13, 0.68], brillo: 0.38 }]
    },
    tunica: 'angosta',
    capa: {
      cajas: [
        [
          [-0.6, 0, -0.4],
          [0.6, 0.9, -0.075]
        ],
        [
          [-0.6, 0, -0.4],
          [-0.17, 0.68, 0.1]
        ],
        [
          [0.17, 0, -0.4],
          [0.6, 0.68, 0.1]
        ]
      ]
    },
    // La espada que traia parada adelante.
    fuera: [
      [
        [-0.07, 0.49, 0.1],
        [0.06, 0.62, 0.16]
      ],
      [
        [-0.03, 0, 0.12],
        [0.01, 0.49, 0.14]
      ]
    ]
  },
  barbaro: {
    original: 'heroe-barbaro',
    tripo: 'cc2206ef-1d51-4697-ba1e-b82449ba980a',
    partes: {
      ropa: [{ tono: [200, 262], satura: [0.04, 0.4], brillo: [0.08, 0.72] }],
      pelo: [
        {
          tono: [0, 360],
          satura: [0, 0.22],
          brillo: 0.2,
          dentro: [
            [-0.1, 0.86, -0.2],
            [0.1, 1.12, 0.1]
          ]
        }
      ],
      piel: [
        {
          tono: [6, 26],
          satura: [0.22, 0.74],
          brillo: 0.24,
          dentro: [
            [-0.6, 0.57, -0.2],
            [0.6, 1, 0.12]
          ]
        }
      ]
    },
    cresta: 0.06,
    // El escudo y la espada del cinto.
    fuera: [
      [
        [0.02, 0.42, 0.03],
        [0.17, 0.59, 0.15]
      ],
      [
        [-0.04, 0.37, -0.58],
        [0.03, 0.51, -0.13]
      ]
    ]
  },
  enano: {
    original: 'runa-p078',
    tripo: '794cec8d-5001-4350-913a-a473d4fc549d',
    partes: {
      ropa: [{ tono: [204, 232], satura: [0.1, 0.5], brillo: [0.13, 0.75] }],
      pelo: [
        {
          tono: [342, 13],
          satura: 0.68,
          brillo: 0.24,
          dentro: [
            [-0.12, 0.54, -0.2],
            [0.12, 1.03, 0.2]
          ]
        }
      ],
      piel: [{ tono: [9, 24], satura: [0.3, 0.68], brillo: 0.55 }]
    },
    puno: true,
    pies: true,
    // Un martillo en cada mano.
    fuera: [
      {
        dentro: [
          [0.355, 0.67, 0.02],
          [0.66, 0.93, 0.26]
        ]
      },
      {
        dentro: [
          [-0.69, 0.67, 0.02],
          [-0.385, 0.91, 0.26]
        ]
      },
      [
        [0.33, 0.41, 0.1],
        [0.52, 0.76, 0.17]
      ],
      [
        [-0.54, 0.4, 0.11],
        [-0.36, 0.75, 0.19]
      ]
    ]
  },
  mago: {
    original: 'runa-p083',
    tripo: '680dd219-1420-4ed2-ae60-c18f695d1b86',
    partes: {
      ropa: [{ tono: [245, 295], satura: 0.3, brillo: 0.05 }],
      piel: [{ tono: [18, 48], satura: [0.1, 0.43], brillo: 0.6 }]
    },
    tunica: 'ancha',
    puno: true,
    // El baculo que traia en la mano.
    fuera: [
      [
        [0.35, 0, 0.02],
        [0.47, 0.98, 0.15]
      ],
      [
        [0.37, 0.92, 0.04],
        [0.46, 1.07, 0.13]
      ]
    ]
  },
  forjadora: {
    original: 'runa-p015',
    tripo: 'e6df2f30-5337-4a14-b172-ea7f585c88bf',
    partes: {
      ropa: [
        {
          tono: [0, 360],
          satura: [0, 0.16],
          brillo: [0.02, 0.5],
          dentro: [
            [-0.4, 0.2, -0.2],
            [0.4, 0.82, 0.2]
          ]
        }
      ],
      pelo: [{ tono: [338, 11], satura: 0.7, brillo: 0.14 }],
      piel: [
        {
          tono: [8, 30],
          satura: [0.2, 0.62],
          brillo: 0.58,
          dentro: [
            [-0.13, 0.8, -0.1],
            [0.13, 1, 0.13]
          ]
        }
      ]
    },
    falda: true,
    // El martillo y las tenazas.
    fuera: [
      {
        dentro: [
          [-0.49, 0.65, -0.05],
          [-0.33, 0.89, 0.03]
        ]
      }
    ]
  }
}
