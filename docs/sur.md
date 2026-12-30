# El capitulo del sur

Un capitulo aparte con un solo encuentro: el viejo Sinulu, el hombre de piedra, un
relato del pueblo yagan de Tierra del Fuego. No toca los reinos, las misiones, los
personajes ni al Coloso.

## Donde va

En todas las versiones: la terminal, la pagina y los paquetes.

- En codigo se prende con `new Runa({ sur: true })`; `bin.mjs`, `index.js` y la pagina ya
  lo piden. En la terminal, `--no-chapters` juega sin este ni el del norte.
- Con `RUNA_SUR=0`, `scripts/build-juego.js` lo cambia por `scripts/navegador/sin-sur.js`
  y ni el texto ni el mapa viajan en el paquete.

## Que es de la fuente y que es del juego

Las dos listas estan en `lib/sur/relato.js` y se leen en el juego: la pantalla se abre
la primera vez que se llega y desde el cartel junto al bote. `TALE` es lo que cuenta la
fuente (Lehmann-Nitsche, Museo de La Plata, 1937, sobre lo que recogio Martin
Gusinde). `ADDED` es lo que puso el juego. Una frase nueva entra en una de las dos o no
entra.

Las mujeres son la figura neutra de las guias, a proposito: sin rasgos ni ropa de
ningun pueblo.

## Como se juega

`b` en la ciudad, o el menu de la pagina, toma el bote. En la costa: `wasd` mueve, `e` habla, toma o deja, `f`
golpea y el bote `B` vuelve.

| Etapa      | Que hace el heroe                                | Quien lo vence            |
| ---------- | ------------------------------------------------ | ------------------------- |
| `espina`   | Se pone del otro lado de las espinas y lo atrae  | La espina                 |
| `alesna`   | Alcanza la horqueta y la alesna, mientras duerme | Las mujeres               |
| `picaflor` | Avisa y se aleja                                 | El picaflor, en la planta |
| `ojos`     | Esquiva dos pisotones                            | El picaflor, en los ojos  |
| `fuego`    | Lleva fuego del fogon a la choza                 | Las mujeres y el heroe    |
| `pedazos`  | Junta los ocho pedazos antes de que se levanten  | Todos                     |
| `corazon`  | Aguanta cuatro latidos                           | El fuego                  |

- **No tiene barra de vida**: a golpes no se gana, y hay una prueba que lo cuida.
- Cada etapa es un punto de control. Quien cae despierta en el fogon con toda la vida.
- Los golpes sacan una parte de la vida total, igual en cualquier nivel.
- Terminarlo da 60 de experiencia una sola vez. Sin oro ni objetos: nada de esto se
  vende. Volver a tomar el bote empieza el relato de nuevo.

## Los archivos

- `lib/sur/relato.js`: la fuente, el relato y lo agregado.
- `lib/sur/costa.js`: el mapa, de 132x44, y sus lugares.
- `lib/sur/sinulu.js`: el encuentro, determinista, sin red ni pantalla.
- `lib/sur/figuras.js`: los dibujos de la terminal.
- `lib/sur/zona.js`: el `Field` que lo junta todo.
- `lib/sur/index.js`: lo que llama `lib/game.js`.
- `lib/sur/en.json`: el ingles, que entra al traductor solo si la partida trae el capitulo.
- `test/sur.test.js` y `test/sur-heroe.js`, que lo juega entero con las teclas.

- `lib/sur/vista.js`: lo que la pagina necesita para dibujar cada momento. Solo lee.

## En 3D

`node scripts/tripo-viewer.js` y despues `/heroe`. Con `RUNA_SUR=0` el visor no entrega
estos dos modulos y la pagina no los pide.

- `scripts/sur/costa-3d.js`: la costa, el bote, el fogon, las espinas, la choza, las
  mujeres, el picaflor y como se mueve cada uno. `play(vista, tiempo)` devuelve que
  sonidos tocan y a quien conviene mirar.
- `scripts/sur/piedra.js`: la piedra, las siluetas y las cosas que se llevan.

Todo esta hecho con codigo: no hay modelos bajados ni generados. Las mujeres son
siluetas lisas a proposito, sin cara ni ropa.

Los archivos publicos (`scripts/tripo-heroe.html` y los que comparte) no pueden nombrar
nada del relato: los textos llegan por `st.sur`, y una prueba lo cuida.
