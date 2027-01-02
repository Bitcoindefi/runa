# RUNA

**Un RPG en línea que empezó como texto y se volvió un mundo 3D. Se juega gratis en el navegador.**

[**▶ Jugar**](https://playruna.vercel.app/jugar) · [Tráiler](https://playruna.vercel.app/#demo) · [patch.gg](https://patch.gg/play/leocagli/runa) · [Read it in English](README.md)

![El Coloso Rúnico descarga los dos puños al lado del héroe](docs/screens/coloso-3d.jpg)

RUNA es el mismo juego en dos cuerpos. En la terminal es un RPG en ASCII. En el navegador las
mismas reglas dibujan un mundo 3D, y con `Tab` pasás de uno a otro en plena pelea.

![La misma arena en texto](docs/screens/coloso-texto.jpg)

No hay que instalar nada ni crear una cuenta. Teclado en la computadora, controles táctiles en
el teléfono, en español y en inglés.

## Premios

- 🏆 **Mejor juego** en la Tripothon de São Paulo, el hackathon de Tripo (octubre de 2026).
- 🏆 **Ganador del track general** en la Aleph Hackathon 2026, donde RUNA nació como juego de
  terminal ([anuncio](https://lnkd.in/p/dcNJqtAk)).

## Qué podés hacer

**Elegí tu héroe.** Siete cuerpos y un creador para la ropa, el pelo y la piel. El arma, el
escudo y el yelmo se ven en el que elijas.

![Siete héroes: viajero, arquera, bárbaro, forjadora, enano, elfo y mago](docs/screens/siete-heroes.jpg)

<img src="docs/screens/creador.jpg" width="460" alt="El creador de personaje" />

- **Contestá a tu manera.** El rey Aldren tiene una historia para vos, y la gente de los dos
  reinos habla según tu partida: si te conoce, si estás herido, qué llevás puesto.
- **Peleá con tu estilo.** Espada, daga, lanza, martillo, arco y ballesta pegan con su propio
  alcance y su propio ritmo. Aprendé seis habilidades, y mejorá o templá tu equipo en la
  herrería.
- **Andá lejos.** Dos reinos rivales, una pradera con campamentos bárbaros, una cripta de tres
  niveles, el continente helado de Hiperbórea y los siete pisos de la torre de Babel.
- **Contratá compañía.** Cinco aventureros caminan por la pradera. Cualquiera pelea a tu lado.
- **Despertá al Coloso Rúnico.** El jefe del mundo marca sus golpes en el suelo. Salí de la
  marca y devolvé el golpe.
- **Encontrate con otros jugadores.** Compartí una sala, escribiles y batite a duelo en el
  Coliseo, de navegador a navegador, sin servidor de juego.

|                                                                   |                                            |
| ----------------------------------------------------------------- | ------------------------------------------ |
| ![El rey Aldren espera tu respuesta](docs/screens/rey-aldren.jpg) | ![La armería](docs/screens/armeria-3d.jpg) |

## Dos capítulos del sur de América

Dos capítulos aparte salen desde tu ciudad: `B` para el bote al sur, `N` para el camino al norte.
Cada uno se abre con una pantalla que dice qué cuenta la fuente y qué agregó el juego.

**Sinulu**, el hombre de piedra, de un relato del pueblo yagán de Tierra del Fuego. Esquivá el
pisotón mientras el picaflor le apunta a los ojos.

![Sinulu marca su pisotón al lado de la heroína](docs/screens/sinulu.jpg)

**El Carancho**, de un relato del pueblo pilagá de Formosa. El que vence es el pájaro; vos lo
ayudás.

![El Carancho vuela detrás de una bestia con la frente de hierro](docs/screens/carancho.jpg)

**La vuelta a casa**, de la historia de los valles Calchaquíes: en el siglo XVII, familias
sacadas de su tierra volvieron caminando. Acá no se le pega a nadie. Guiás la caravana, abrís el
agua y sembrás el maíz.

![El maíz dorado en los andenes, al final de la vuelta a casa](docs/screens/vuelta-a-casa.jpg)

Las fuentes y las decisiones están en [docs/sur.md](docs/sur.md) y [docs/norte.md](docs/norte.md).

## Controles

| Tecla           | En el navegador                                                         |
| --------------- | ----------------------------------------------------------------------- |
| `WASD`, flechas | Moverse. `Shift` para esprintar, arrastrar el mouse para girar la vista |
| `E`             | Hablar, usar, entrar, abrir una tienda, desafiar a quien tengas al lado |
| `F`             | Atacar                                                                  |
| `1` `2` `3`     | Habilidades, cuando las aprendés                                        |
| `I` `C` `U` `M` | Inventario, habilidades, grupo, mapa                                    |
| `O` `Enter`     | Sala en línea, escribir en el chat                                      |
| `V`             | Wallet y PvP                                                            |
| `Tab`           | Pasar del 3D al texto                                                   |
| `Esc`           | Menú, o volver                                                          |

La lista completa está en el juego, en el menú, en Controles.

## RUNA en Stellar (testnet)

Un duelo puede llevar una apuesta: los dos jugadores dejan el mismo monto en un contrato de
Soroban antes de pelear, y el contrato le paga a quien gana.

1. Apretá `V`, conectá [Freighter](https://www.freighter.app) en TESTNET con `C` y elegí la
   apuesta con `B`: 1, 5 o 10 XLM de prueba.
2. Acercate a otro jugador y apretá `E`. Ve el monto antes de contestar. Sin wallet, igual puede
   aceptar un duelo sin apuesta.
3. Cada uno firma un depósito. Antes de firmar, el juego lee el duelo en el contrato y revisa las
   wallets, el monto y los resúmenes (hash) del equipo del rival y de las reglas de combate.
4. Pelean. Quien pierde firma la derrota y el contrato paga el pozo en esa misma transacción.

Si alguien se va o no quiere firmar, la plata no queda trabada: quien ganó puede reclamar el pozo
y, pasado cada plazo, cualquiera puede devolver las dos apuestas a sus dueños.

**Lo que el contrato no hace:** no mira la pelea. Quien pierde y miente a tiempo puede convertir
el duelo en empate, pero nunca quedarse con el pozo. El contrato no está auditado y solo corre en
testnet, con XLM de prueba que no valen nada. En la terminal los duelos no llevan apuesta.

| En Stellar testnet   |                                                                                                                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contrato             | [`CCMBF3Y7JJDE4O4XDVXOC4BG2PAABQLBLMXZTSAAND6C3YYZXVSPWE6B`](https://stellar.expert/explorer/testnet/contract/CCMBF3Y7JJDE4O4XDVXOC4BG2PAABQLBLMXZTSAAND6C3YYZXVSPWE6B) |
| Depósito del retador | [`9fdb70f6...`](https://stellar.expert/explorer/testnet/tx/9fdb70f6dadc6d72f1e15fbc572fbb7a1027cb767b734aca0dd23e3fa384620d) `create_duel`                              |
| Depósito del rival   | [`00221a51...`](https://stellar.expert/explorer/testnet/tx/00221a517877cddd67455fe68900b82df884d994d19a8dc9588a8338d0d34164) `accept_duel`                              |
| Quien pierde paga    | [`6af515d0...`](https://stellar.expert/explorer/testnet/tx/6af515d021530f723e0d3c44c4586ed5db0c550c8ab3f2fbb5e3e22ed0c5294a) `concede`                                  |

Esas tres transacciones son de un duelo jugado por un script, no por dos personas. Más detalle en
el [README en inglés](README.md#runa-on-stellar-testnet) y en [docs/wallet.md](docs/wallet.md).

## Cómo correrlo

Hace falta [Node.js](https://nodejs.org) 22 o más nuevo, y Chrome o Edge. No hay servidor que
levantar, ni claves, ni variables de entorno.

```bash
git clone https://github.com/Bitcoindefi/runa.git
cd runa
npm install
npm run tripo:viewer -- --fetch-lib
npm run tripo:viewer
```

Después abrí <http://127.0.0.1:4173/heroe>. `npm install` ocupa unos 2 GB, casi todo para la
versión de terminal. `--fetch-lib` baja three.js y hace falta una sola vez. Los modelos 3D del
juego publicado no están en este repositorio: un clon dibuja a la gente y los edificios con formas
simples. Las reglas, los duelos y las apuestas son los mismos.

Para jugar en la terminal:

```bash
npm start -- --solo
```

Sin `--solo` ves a otros jugadores. La terminal necesita al menos 64x16 caracteres; con 120x34 o
más se ve bien el mapa. La guía de la versión de terminal está en
[docs/terminal.md](docs/terminal.md).

## Pruebas

```bash
npm test
npm run lint
```

`npm test` corre 769 pruebas con 16.879 comprobaciones, y la integración continua las corre en
Linux, macOS y Windows. El contrato se prueba con `cargo test` dentro de `contracts/duel-arena`.

## Cómo está hecho

Las reglas están en [`lib/`](lib), sin nada de 3D adentro. La terminal las dibuja con
[Bare](https://bare.pears.com) y bare-tui; el navegador corre los mismos archivos y los dibuja con
three.js. Por eso una pelea es la misma pelea en los dos. El mapa de archivos y documentos está en
el [README en inglés](README.md#how-it-is-built), y lo que viene, en
[docs/roadmap.md](docs/roadmap.md).

¿Querés ayudar? Empezá por [CONTRIBUTING.md](CONTRIBUTING.md).

## Créditos

- Personajes, héroes, monstruos, armas y monumentos: la mayoría hechos con
  [Tripo](https://www.tripo3d.ai). Seis vecinos vienen de la
  [OpenGame Game Character Database](https://opengame.io/gcd).
- Escenografía: paquetes CC0 de [Kenney](https://kenney.nl) y [KayKit](https://kaylousberg.com),
  listados en [assets/cc0](assets/cc0/README.md).
- Animación: Higgsfield, Tripo y las animaciones de OpenGame.
- Voces, música y efectos de sonido: [ElevenLabs](https://elevenlabs.io).
- Caballeros ASCII: adaptados de referencias clásicas; el caballero maestro conserva la firma
  `hjw` en el código.

Cómo entraron a la terminal los primeros modelos de Tripo:
[docs/tripo-hackathon.md](docs/tripo-hackathon.md).

## Licencia

Apache-2.0 para el código. Los modelos de Tripo y OpenGame no están en este repositorio.
