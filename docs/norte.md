# El capitulo del norte

Un capitulo aparte con dos lugares, de dos pueblos distintos que no se mezclan:

- **El monte**: el Carancho, un relato del pueblo pilaga de Formosa.
- **El valle**: la vuelta a casa de las familias de los valles Calchaquies, que en el
  siglo XVII volvian a la tierra de donde las habian sacado. Es historia, no relato.

No toca los reinos, las misiones, los personajes, al Coloso ni al capitulo del sur.

## Donde va

En todas las versiones, igual que el del sur (`docs/sur.md`).

- En codigo se prende con `new Runa({ norte: true })`; `bin.mjs`, `index.js` y la pagina ya
  lo piden. En la terminal, `--no-chapters` juega sin este ni el del sur.
- Con `RUNA_NORTE=0`, `scripts/build-juego.js` lo cambia por
  `scripts/navegador/sin-norte.js` y ni el texto ni los mapas viajan en el paquete.

## Que es de la fuente y que es del juego

Las dos listas de cada lugar estan en `lib/norte/relato.js` (`tells` y `added`) y se leen
en el juego: la pantalla se abre la primera vez que se llega y desde el cartel de la
entrada. Una frase nueva entra en una de las dos o no entra.

- Monte: Anatilde Idoyaga Molina (Universidad de Costa Rica, 1989). Como se hace el fuego:
  Alfred Metraux (1946), relato del pueblo qom.
- Valle: Lorena Rodriguez (revista Chungara, 2017).

Decisiones que conviene no deshacer:

- El Carancho se ve siempre como pajaro y es el que vence. El heroe ayuda.
- Dos seres de la lista quedaron afuera: uno todavia se nombra con cuidado.
- La gente va con ropa lisa, sin dibujos ni simbolos de ningun pueblo.
- El pueblo de piedra es un dibujo del juego: no copia un sitio.
- En el valle no se pega a nadie. La guardia manda de vuelta, no lastima.
- Nada de esto se vende: terminar cada lugar da 60 de experiencia una sola vez.

## Como se juega

`n` en la ciudad, o el menu de la pagina, abre el camino y se elige el lugar. `wasd` mueve, `e` usa o habla, `f`
golpea. Cada etapa es un punto de control.

| Lugar | Etapa     | Que hace el heroe                                              |
| ----- | --------- | -------------------------------------------------------------- |
| monte | `jaguar`  | Lo hace saltar, sale del circulo y le pega mal parado          |
| monte | `hierro`  | Se queda cerca para que lo mire: el Carancho entra por atras   |
| monte | `lanza`   | Se para junto a un quebracho para que clave la pata            |
| monte | `ave`     | Lleva a tres chicos a la ramada, esquivando las caidas del ave |
| monte | `fuego`   | Junta los palitos y la yesca para el Carancho                  |
| valle | `aviso`   | Golpea tres puertas de noche sin que lo alumbren los faroles   |
| valle | `cuesta`  | Sube con la caravana y se cubre del viento atras de las pircas |
| valle | `agua`    | Destapa la acequia, de arriba para abajo                       |
| valle | `siembra` | Lleva el maiz a los cuatro andenes                             |

## Los archivos

- `lib/norte/relato.js`: las fuentes, lo que cuentan y lo agregado.
- `lib/norte/mapas.js`: los dos mapas y sus lugares.
- `lib/norte/encuentro.js`: lo comun a los dos (etapas, avisos, controles).
- `lib/norte/monte.js` y `lib/norte/valle.js`: las reglas, deterministas, sin red ni
  pantalla.
- `lib/norte/figuras.js`: los dibujos de la terminal.
- `lib/norte/zona.js`: el `Field` que lo junta todo.
- `lib/norte/index.js`: lo que llama `lib/game.js`.
- `lib/norte/vista.js`: lo que la pagina necesita para dibujar cada momento. Solo lee.
- `lib/norte/en.json`: el ingles, que entra al traductor solo si la partida trae el capitulo.
- `test/norte.test.js` y `test/norte-heroe.js`, que juega los dos lugares enteros con las
  teclas.

## En 3D

`node scripts/tripo-viewer.js` y despues `/heroe`. Con `RUNA_NORTE=0` el visor no entrega
estos modulos y la pagina no los pide.

- `scripts/norte/monte-3d.js` y `scripts/norte/valle-3d.js`: cada lugar y como se mueve lo
  suyo. `play(vista, tiempo)` devuelve que sonidos tocan, a quien conviene mirar y que hora
  es (`air`: de un clima de `tripo-efectos.js` a otro).
- `scripts/norte/seres.js`: las aves y los tres seres del monte.
- `scripts/norte/comun.js`: la gente, las piedras, el fuego y los avisos en el suelo.

Todo esta hecho con codigo: no hay modelos bajados ni generados.

Los archivos publicos (`scripts/tripo-heroe.html` y los que comparte) no pueden nombrar
nada del capitulo: los textos llegan por `st.sur`, y una prueba lo cuida.
