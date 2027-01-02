# Runa en 2.5D

La pagina `/heroe` del visor es Runa en el navegador: el juego entero de la
terminal corre dentro de la pagina y se ve en 3D. Camina el heroe de Tripo, con
esqueleto y animaciones de Higgsfield (ver "El heroe animado"), por la version
3D de los mapas ASCII, y pelea en 3D en la pradera, los campamentos, la cripta e
Hiperborea. El inventario, las tiendas, las habilidades, el grupo y el mapa son
paneles de la pagina. La pagina abre con un menu de titulo: el Coloso de Tripo
gira detras del heroe, como en el menu de la terminal.

La misma pagina se publica como sitio estatico en GitHub Pages, en ingles. Ver
"Sitio web" abajo.

Las reglas del juego no cambian: es `lib/` sin tocar, empaquetado para el
navegador. Lo unico nuevo en `lib/` son traducciones en `lib/locales/en.json`.
`bin.mjs` suma una opcion, `--teclas`, para que la pagina siga al juego de la
terminal; sin ella el juego queda igual que antes.

[Video narrado en ingles del recorrido en el navegador (MP4, 78 segundos)](demo/runa-tripo-browser-en.mp4):
los cuatro modelos de Tripo, dos tramos de la terminal ASCII y juego real en la
vista 2.5D (el heroe en la ciudad, el yelmo equipado y el Coloso entre la lava).

## El menu

| Opcion                   | Que hace                                                                        |
| ------------------------ | ------------------------------------------------------------------------------- |
| Continue                 | sigue la ultima partida de este navegador                                       |
| New game                 | nombre y reino (RUNA o NOX); con las tres ranuras llenas, elige cual reemplazar |
| Load game                | las tres ranuras, y en el visor local tambien las partidas de la terminal       |
| Follow the terminal game | solo en el visor local, con el juego abierto con `--teclas`                     |
| Explore the 3D world     | el recorrido libre: el mundo 3D sin reglas, para mirar los modelos de Tripo     |
| Settings                 | idioma, correr o caminar, camara lejos o cerca, sombras                         |
| Controls                 | las teclas                                                                      |

Las opciones se guardan en este navegador. El idioma cambia la pagina, la
pantalla de texto del juego y los carteles, puertas y NPC del mapa 3D.

## Jugar

El juego empaquetado (`juego.js`) es `lib/game.js` con su `SaveStore`, en el
mismo `Program` de bare-tui que usa la terminal. `scripts/build-juego.js` lo arma
con esbuild y cambia solo la plataforma (`scripts/navegador/`):

| Paquete de Bare             | En el navegador                                                    |
| --------------------------- | ------------------------------------------------------------------ |
| `bare-fs`                   | `localStorage`, con prefijo `runa:fs:` (memoria si esta bloqueado) |
| `bare-path`                 | `join` posix                                                       |
| `bare-https`                | `fetch`: la semilla del dia sigue saliendo de Stellar testnet      |
| `bare-tty`                  | no hay terminal: las teclas llegan como `KeyMsg`                   |
| `hyperswarm`, `bare-crypto` | no cargan: en linea se juega por WebRTC (`red-webrtc.js`)          |
| `events`, `Buffer`          | `bare-events` y un `Buffer` minimo inyectado                       |

`scripts/tripo-juego.js` es el borde: arranca el `Program` con un renderer que le
pasa cada cuadro a la pagina, manda teclas como las decodifica la terminal (Q y
Ctrl+C no se mandan: salir es cosa del menu) y describe el juego en marcha para
la vista 3D con `scripts/tripo-estado.js`, el mismo modulo que usa el visor para
describir un guardado. Las partidas se guardan en cada paso, como en la
terminal, en las tres ranuras de este navegador.

Lo que no tiene mapa 3D ni panel se ve en la pantalla de texto del juego, con sus
colores: la wallet, el ranking y un desafio. Tab la muestra en cualquier
momento. La letra se ajusta para que entren al menos
64 columnas y 18 filas, y el juego se acomoda al tamano que queda.

Esc abre el menu de la partida: volver, la estrategia de combate (el mismo
`script.txt` de la terminal, que el juego relee solo al cambiar), opciones,
controles y guardar y salir al titulo. Dentro de una pagina del menu, Esc vuelve
una pagina atras y recien en el menu lo cierra; en el celular, el boton atras hace
lo mismo. `?` abre los controles de la pagina (y otra vez `?` los cierra) y `O` la
sala, sin pasar por el menu: de esas se vuelve directo al juego.

Al caer, un cartel arriba dice cuanto oro se perdio, cuantas pociones se gastaron
en esa pelea y donde desperto el heroe. Sale de `runa.lastFall` (`lib/game.js`,
`fell()`), que cubre la iglesia, la piedra de paso de Hiperborea y el pie del piso
en Babel. El texto lo arma `fallLines()` de `scripts/tripo-combate.mjs`.

En una computadora con pantalla grande los paneles crecen: la variable `--hud`
vale 1,2 desde 1600 x 850, 1,5 desde 2400 x 1250 y 2 desde 3600 x 1900, y los
paneles la usan como `zoom`. Un panel nuevo que mida algo contra la ventana divide
por `--hud`. Solo crecen en un navegador con `currentCSSZoom` (Chrome 128, Safari
26.4): en los anteriores las medidas de un panel con `zoom` no son las de la ventana. En el celular la ficha muestra el oro y las pociones.

En la arena el juego marca en el piso 3D las celdas donde va a pegar el Coloso
(rojo, late) y lo que ya quema (naranja), y arriba va su barra de vida.

En el visor local, Load game ofrece copiar una partida de la terminal
(`/saves.json` y `/saves/slot-N.json`, solo lectura) a la misma ranura de la
pagina. Es una copia: la terminal sigue con la suya.

## Correr y esprintar

Se corre por defecto. Shift sostenido esprinta; si en Settings se elige caminar,
Shift corre. En una pantalla tactil el boton Run cambia entre correr y caminar.

| Paso      | Velocidad | Clip | Velocidad del clip |
| --------- | --------- | ---- | ------------------ |
| caminar   | 1,6 m/s   | Walk | 2,2 x              |
| correr    | 7 m/s     | Run  | 1,9 x              |
| esprintar | 9 m/s     | Run  | 2,25 x             |

Cada paso es una tecla para el juego, al ritmo del paso: una columna mide 0,5 m y
una fila 1 m, asi que corriendo van unas 14 columnas o 7 filas por segundo.

Hay 8 direcciones: con dos teclas (W+D, S+A...) el heroe va en diagonal. El juego
mueve un eje por tecla, asi que en diagonal un paso manda las dos teclas juntas y
el siguiente solo la horizontal: dos columnas por fila, que en el mapa es a 45
grados, y cada paso dura lo que avanza sobre la recta, asi la diagonal va a la
misma velocidad que derecho. La figura no salta de celda en celda: va derecha
hacia donde apuntan las teclas y se acerca de a poco a la celda del juego por el
costado. Medido el 9 de octubre en Chrome: con W+D sostenidas la figura va a 45,3
grados, a 6,95 m/s, y no se aparta mas de 3 cm de la recta (en escalera se
apartaba unos 35 cm). Lo mismo en el recorrido libre.

Un eje que no se movio (una pared, un NPC) queda frenado un rato: el heroe se
desliza por el otro y la tecla no se repite, asi el registro no se llena. En
combate cada paso contra el monstruo es un ataque: va una tecla por turno, y el
turno dura hasta el proximo golpe (docs/combate.md).

La ficha muestra la celda donde esta el heroe, como la terminal (`X:163 Y:132`),
y cambia en cada paso; en el recorrido libre va en la linea del lugar.

La velocidad de cada clip sale de medirlo: en los huesos de `heroe-anim.glb`, el
pie apoyado de `Walk` retrocede a 0,6 m/s y el de `Run` a 3,4 m/s con el heroe de
2,1 m. Con eso el pie no patina al correr; mas alla de 1,9 x el clip parece
adelantado, asi que al esprintar desliza un poco.

## Seguir a la terminal

```powershell
npm.cmd start -- --teclas
npm.cmd run tripo:viewer
```

Con `--teclas`, el juego crea `<carpeta de partidas>/../keys`, escribe ahi
`alive` cada segundo (el latido que el visor reporta como `listening` en
`/state.json`) y revisa la carpeta cada 40 ms. Si la pagina se abre con la
terminal escuchando, la sigue: el heroe camina hacia la celda del ultimo
guardado y la pagina le manda WASD o flechas, E, I, Enter, Esc y cualquier
letra. Cada tecla llega como un archivo y entra al juego por el mismo camino que
la terminal (`program.input`). Las teclas de una sesion anterior se descartan al
arrancar. Dos Esc seguidos vuelven al menu; si la terminal se cierra, la pagina
vuelve sola.

Solo la pagina del visor puede mandar teclas: el pedido lleva un header propio,
que obliga a cualquier otra web a un preflight que el visor no contesta, y su
Origin tiene que ser el del visor. Ctrl+C no esta en la tabla de teclas.

## Correrlo

```powershell
node scripts/tripo-viewer.js --fetch-lib
npm.cmd run tripo:viewer
```

`--fetch-lib` se corre una vez, con wifi. Baja model-viewer 4.3.1 y three.js
0.186.1 a `vendor/`, fuera de git, y rechaza cualquiera cuyo sha256 no coincida.
El visor empaqueta el juego al arrancar (esbuild es dependencia de desarrollo) y
lo vuelve a empaquetar si cambia algo de `lib/`; `node scripts/build-juego.js`
lo hace a mano en `vendor/runa-juego.js`.

## Que se ve

| Hueco         | En 3D                                                         |
| ------------- | ------------------------------------------------------------- |
| `izq` (armas) | daga, espada, lanza, martillo, arco largo o ballesta          |
| `der`         | escudo con runa                                               |
| `pecho`       | cuero, cota de malla o placas con hombreras                   |
| `casco`       | capucha de cuero, o el yelmo de hierro de Tripo (`yelmo.glb`) |
| `botas`       | botas de cuero                                                |

| Escena                        | Fondo                       |
| ----------------------------- | --------------------------- |
| Menu de titulo                | El Coloso de Tripo y ceniza |
| Ruinas volcanicas (`boss`)    | Mapa 3D, Coloso de Tripo    |
| Ciudades e interiores (`map`) | Mapa 3D                     |
| Pradera, campamentos, cripta  | Mapa 3D                     |
| Hiperborea y torre de babel   | Mapa 3D                     |

Un GLB llamado como el id del item en `assets/tripo/` (por ejemplo `spear.glb`
o `shield.glb`) reemplaza a la forma simple sin tocar codigo. Las armas se paran
sobre su eje mas largo y se toman a un tercio de la base. Los modelos de Tripo
llegan mirando hacia +x y el heroe mira hacia +z: el yelmo se gira 90 grados.
Para otro ajuste, la tabla `SKINS` de `scripts/tripo-heroe.html` recibe tamano,
giro y altura por item.

Lo que va en la cabeza tambien lo lleva el heroe de Tripo que camina. La pagina
mide la tapa de su cabeza en la malla (lo que queda en el 8% mas alto del
cuerpo; con esqueleto, sobre los vertices ya deformados) y la pieza la envuelve;
en el heroe animado la pieza cuelga del hueso `Head`, asi sigue la animacion.
`AVATARS[].fits` dice, por heroe, cuanto la envuelve (`grow`), cuanto sube su
techo (`lift`) y cuanto se corre hacia la nuca (`back`). El yelmo usa 1,5, 0,24
y 0,1 en el heroe animado y 1,55, 0,22 y 0,12 en el original, calibrados en
Chrome desde la consola con `runaView.tune('iron_helmet', { grow, lift, back })`.

## Los cuerpos del heroe

El heroe se elige: siete cuerpos con el mismo trazo que la gente de la ciudad, todos hechos
con Tripo. Estan en `lib/cuerpos.js`, que es solo datos y va tambien en la terminal: viajero
(el de siempre), arquera, barbaro, forjadora, enano, elfo y mago. A cada uno se le puede
cambiar el color de la ropa, el pelo y la piel, menos el pelo del mago, que lleva capucha.
El cuerpo es solo como se ve: no cambia el combate, no cuesta nada y se puede cambiar cuando
se quiera.

- **En la pagina** se elige al empezar una partida y despues en el menu, en "Tu heroe"
  (`scripts/tripo-creador.js`, servido en `/creador.js`). Lo que se toca se ve al instante.
- **En la terminal**, al escribir el nombre, arriba y abajo pasan de un cuerpo a otro.
- **Se guarda** en la partida como un texto corto, `arquera.rojo.negro`, y en una sala viaja
  con la presencia: los demas ven el cuerpo de cada uno. `validarCuerpo` descarta todo lo que
  no este en las listas. Una version vieja del juego, que no lo manda, se ve con el viajero.
- **Los modelos** son `assets/tripo/heroe-<cuerpo>.glb`, que no estan en git: los escribe
  [el horno de personajes](../scripts/personajes/README.md#los-cuerpos-del-heroe). Miden 1 de
  alto, miran a +z, llevan los mismos huesos y clips que el heroe anterior y un nodo `Arma` en
  la mano izquierda.
- **`scripts/tripo-heroes.js`** (servido en `/heroes.js`) los viste: pinta ropa, pelo y piel
  segun las partes que el horno midio en la textura, y dice donde va el yelmo de cada uno
  (`YELMOS`; el enano y el mago no lo muestran), la capa y el arma.

Si falta el archivo de un cuerpo va el viajero, y si tampoco esta, el heroe anterior.

## El heroe anterior

Hoy es la reserva, y sus huesos y sus clips son los que usan todos los demas cuerpos.
`heroe-anim.glb` es el heroe de Tripo con esqueleto humanoide (24 huesos, de
`Hips` a los dedos de los pies) y tres clips: `Idle`, `Walk` y `Run`. Quieto
respira con `Idle`; al moverse pasa a `Run` o `Walk` segun el paso, con un
fundido de 0,18 s, y vuelve a `Idle` 170 ms despues del ultimo paso, asi no
parpadea entre celda y celda. Si el archivo no trae `Run`, corre con `Walk`
acelerado; si no esta, camina `heroe.glb` como antes, con el balanceo.

Los golpes, las guardias y el resto de la pelea son otros clips, hechos en Blender
sobre el mismo esqueleto: [animaciones.md](animaciones.md).

Como se hizo, el 9 de octubre, con la CLI de Higgsfield:

1. El auto-rig de Higgsfield (`3d_rigging`) rechazo cuatro veces el heroe
   original (`heroe.glb`), incluso girado hacia +z, con su altura real y sin
   animacion: tiene el escudo sobre el torso y la espada pegada al cuerpo, y el
   rig pide los brazos separados. Los intentos fallidos se reintegran.
2. Con una vista del heroe original como referencia, Nano Banana Pro dibujo el
   mismo personaje en pose A, con las manos vacias (2 creditos).
3. Tripo H3.1, desde Higgsfield, la paso a 3D con hasta 10.000 caras y sin PBR
   (9 creditos). La malla sigue siendo de Tripo.
4. `node scripts/glb-orient.js` la dejo mirando hacia +z y parada en y = 0, y
   `3d_rigging` le puso el esqueleto y `Casual_Walk` (8 creditos); otros dos
   `3d_rigging` sobre ese resultado agregaron `Idle` y `Run_02` (8 creditos cada
   uno). `Run_02` es una carrera erguida que va con espada y escudo; `RunFast`
   se inclina demasiado.
5. `glb_merge_anims.py` de las skills de Higgsfield junto los clips en un solo
   GLB de 1,6 MB, mas liviano que el original de 2,2 MB.

Total: 35 creditos de Higgsfield. El heroe original sigue en la vitrina, como "El
primer heroe", y como respaldo.

## El mundo en 3D

Todos los lugares del juego se ven en 3D. La pagina arma cada mapa con el mismo
arte ASCII y la tabla `TILES` del juego (`scripts/tripo-mundo.js`, servido en
`/mundo.js`). La ciudad, NOX, el castillo, el Coliseo y la arena del Coloso salen
de `/world/<id>.json`; la pradera, los campamentos, la cripta, Hiperborea y los
pisos de babel, de la partida abierta (`tripo-pradera.js`, `tripo-lugares.mjs` y
`chapter-zero/hiperborea-3d.js`):

- Cada edificio cerrado del arte es una casa con techo, ventanas encendidas,
  postigos y puertas, o una fortaleza si es enorme. Todos los edificios de un
  mapa van en una sola malla.
- Lo que queda suelto sube por tramos de una fila: las murallas `#` a 3,4,
  cercos, mamposteria y adornos mas bajos.
- Las letras que el arte pinta en los edificios y carteles quedan como bloques
  con su letra. En ingles salen traducidas con `mapLabels` de `lib/locale.js`,
  que conserva el largo del cartel, asi que "mercado del alba" se lee "dawn
  market" en el mismo lugar.
- El suelo lleva el color y la textura de su caracter: calle, pasto, adoquines,
  grava. Hay arboles, matas, piedras, flores, agua y, en la arena, rios de lava.
- Cada puerta tiene una columna de luz y su nombre. Los vecinos van con
  su nombre y su modelo; mientras el modelo baja, y en los equipos que no dan para
  mas, va su dibujo (`assets/npcs/<id>.webp`), sacado de ese mismo modelo.
- El monumento de los heroes, donde se consulta el ranking, ya no es un edificio:
  el viajero, gigante y con la espada en alto (`estatua` en `tripo-heroes.js`; sin su
  archivo, `heroe.glb`), mira a la plaza desde tres gradas de piedra con una banda de runas doradas y la placa "runa heroes". Las gradas
  llenan el rectangulo del arte, que en el juego es solido, asi que no hay
  paredes invisibles. El Coloso de Tripo (`coloso.glb`) espera en su arena.

La camara sigue al heroe desde el sur, mirando al norte como la terminal, en una
vista 2.5D: lente cerrada y desde lejos (o mas cerca, en Settings). Con el mouse
se gira y se acerca. Una columna mide 0,5 y una fila 1: la celda de terminal es
el doble de alta que de ancha.

Entre dos suelos sueltos (pasto, tierra, grava, nieve) el borde no sigue las
celdas: `soilRow` lee el suelo en un punto corrido hasta medio metro por un ruido.
Los adoquines y las lajas, que estan hechos a mano, conservan su borde recto. Una
parte de un lugar mas grande trae en `around` dos celdas de sus vecinas, para que
un camino no quede cortado en la union.

Al llegar a un lugar estrecho, `arrivalSpot` (`tripo-lugares.mjs`) dice desde
donde mira la camara: la cripta y los campamentos traen sus entradas en `arrive` y
el castillo la suya en `arrivalsFor`, mas cerca que la de siempre, porque atras
esta la reja del porton.

### Lo que un mapa trae en sus datos

Ciudad, NOX, castillo, Coliseo y arena tienen su paisaje, sus murallas y su pasto en
tablas por id. Un lugar que arma la pagina los trae en los datos, y lo que no diga
sale de la ciudad:

| Dato     | Que cambia                                      | Quien lo lee        |
| -------- | ----------------------------------------------- | ------------------- |
| `land`   | lomas, montanas, colores y bosque de afuera     | `tripo-terreno.js`  |
| `grass`  | que suelos tienen pasto, su alto y sus flores   | `tripo-terreno.js`  |
| `style`  | piedra, torres, techos y estandartes            | `tripo-murallas.js` |
| `liquid` | color, espuma y velocidad del agua (sin juncos) | `tripo-mundo.js`    |
| `air`    | luz, niebla y cielo                             | `tripo-efectos.js`  |

`grass` tiene que traer cuatro flores: el shader lee cuatro. Con `null` no crece
pasto.

Los pisos de babel (`BABEL_LOOK`) son de adobe, con torres cuadradas sin techo, una
llanura de arena alrededor y betun en las cisternas. El muro del sur se dibuja como
un cerco bajo (`parapet`) para que la camara mire por encima.

### Hiperborea

El continente se arma en partes de 64 x 64 m alrededor del heroe. Los datos del
mapa piden su clima (`air`, en `MOODS` de `tripo-efectos.js`) y hasta donde ve la
camara (`far`): 2000 m, para que la torre se vea desde cualquier lado.

El horizonte lo cierran dos cordilleras (`mountains()` en
`scripts/chapter-zero/hiperborea-3d.js`): una sola malla de 488 triangulos a 1850 m
que camina con el heroe. Lleva la bruma pintada, sin la niebla de la escena: hasta
50 m de alto es del color de la niebla, para que los arboles que la niebla ya tapo no
se recorten contra la roca. Es baja a proposito: lo que manda es la torre.

Los bosques y los macizos de roca ralean de lejos. Con `thin` en los datos,
`plantMeshes` los parte en zonas de 32 m y `plantDensity` (`tripo-lugares.mjs`)
dice cuanto se dibuja de cada zona:

- Hasta 35 m del heroe, todo: lo que frena el paso siempre se ve.
- De ahi baja hasta un cuarto a los 95 m, y un poco menos en pantallas tactiles.
  En un bosque tupido, donde los de adelante tapan al resto, baja a los 65 m.
- Desde los 120 m, nada: la niebla ya lo tapo.
- Las matas al pie de los arboles desaparecen a los 55 m.

La cuenta se hace cuando el heroe cambia de celda, no en cada cuadro.

### Presupuesto de cuadro

Lo mas pesado que se midio en cada lugar, parado, con la calidad de fabrica. Un
cambio que pase estos numeros tiene que decir por que.

| Lugar                     | PC 1920x1080: triangulos / llamadas | Celular: triangulos / llamadas |
| ------------------------- | ----------------------------------- | ------------------------------ |
| Ciudad                    | 435 mil / 165                       | 372 mil / 170                  |
| NOX                       | 461 mil / 189                       | 349 mil / 144                  |
| Pradera                   | 371 mil / 82                        | 264 mil / 83                   |
| Campamento                | 255 mil / 64                        | 202 mil / 53                   |
| Castillo                  | 192 mil / 42                        | 129 mil / 36                   |
| Coliseo                   | 248 mil / 31                        | 195 mil / 30                   |
| Cripta                    | 56 mil / 35                         | 59 mil / 23                    |
| Arena del Coloso          | 91 mil / 106                        | 91 mil / 93                    |
| Hiperborea, pinos blancos | 935 mil / 130                       | 949 mil / 133                  |
| Hiperborea, el resto      | 378 mil / 147                       | 379 mil / 137                  |
| Pisos de babel            | 249 mil / 44                        | 196 mil / 43                   |

## Sitio web

Para quien no instala nada: https://bitcoindefi.github.io/runa/ abre el mismo
menu, en ingles. New game juega Runa entero en el navegador, con partidas que
quedan en ese navegador; Explore the 3D world es el recorrido libre, donde el
heroe corre por los mapas sin reglas, 1 a 6 cambian de lugar, E habla con los
NPC, I abre una mochila de ejemplo y H pone o saca el yelmo de Tripo.

```powershell
node scripts/tripo-viewer.js --fetch-lib
npm.cmd run web:build
```

`scripts/build-web.js` arma `out/web/` con las piezas que sirve el visor: la
pagina con `data-demo="1"` (sin visor: no hay terminal que seguir) y la
descripcion para la vista previa de un link, el juego empaquetado (`juego.js`),
`mundo.js`, los mapas en `world/`, three.js y model-viewer de `vendor/`, los GLB
de `assets/tripo/`, los dibujos de `assets/npcs/` y `.nojekyll`. Todo va con
rutas relativas, asi anda bajo `/runa/`. Los GLB y three.js se publican solo en
la rama `gh-pages`: `main` los sigue ignorando.

En un Chrome recien abierto el primer pedido puede fallar con "Failed to fetch";
la lista de modelos, los mapas, los GLB y el juego se reintentan antes de
rendirse (salvo una respuesta 4xx, que no va a cambiar).

Los GLB de Tripo pesan 41,6 MB en total y cada uno trae texturas de 2048 px
(unos 67 MB de GPU por modelo). El sitio publica ademas copias livianas que arma
`scripts/glb-ligero.js` con gltf-transform: texturas de 1024 px para
computadoras y de 512 px para telefonos (WebP, y el mapa de normales en JPEG
4:4:4), animaciones sin cuadros redundantes y vertices cuantizados, sin meshopt
ni draco. Quedan en 4,9 MB y 2,8 MB. La pagina elige el juego segun el equipo
(`?modelos=512`, `1024` u `original` lo fija) y vuelve al original si una copia
no carga; la galeria las usa solo en telefonos. gltf-transform y sharp viven
fuera del repo, en `..\tools\gltf` (o `RUNA_GLTF_TOOLS`); el comentario de
`glb-ligero.js` dice como instalarlos.

En un celular el joystick de la izquierda mueve al heroe y los botones de accion,
con dibujo y palabra, van a la derecha. En una pantalla de texto del juego, como el
ranking, cada empujon del joystick mueve el cursor y sostenido se repite.

### Auditar la interfaz

`scripts/auditar-interfaz.mjs` abre el sitio ya armado en un Chrome sin ventana,
en una computadora (1920 x 1080) y en tres telefonos (390 x 844, 360 x 640 y
844 x 390 acostado), en ingles y en castellano, y recorre el titulo, la ficha,
la pausa, las habilidades, el grupo, el inventario, el mapa, una charla, la
herreria y la pantalla de texto con un heroe de nombre largo y nivel 30. Mide
que nada se pise y que todo se alcance: los paneles a pantalla completa y con
fondo solido en el telefono, el boton Aprender a la vista, las cuatro
respuestas de una charla enteras, la bolsa del inventario dentro de la pantalla,
el aviso sin tapar el registro, el nivel a la vista, nada que se toque de menos
de 40 px, las etiquetas de los botones tactiles sin cortar, el foco dentro de la
pausa y cero errores de la pagina. Otros controles encimados se imprimen como
"se pisan en ..." pero no cuentan como falla: hay que leerlos.

```powershell
node scripts/build-web.js
node scripts/auditar-interfaz.mjs
node scripts/auditar-interfaz.mjs --tamanos 360x640 --idiomas es --fotos out/fotos
node scripts/auditar-interfaz.mjs --contra ..\otra-copia\out\web
```

Imprime cada chequeo con sus numeros (bien o FALLA) y sale con error si alguno
falla. `--contra` compara el menu de titulo con el de otro build: el lugar, el
tamano y el texto de sus botones, no la imagen; `--fotos` deja una captura por pantalla y `--json` las medidas crudas.
Un tamano con el lado corto de menos de 600 px se abre como telefono. Es un
telefono imitado: las zonas seguras de la muesca valen cero y no reemplaza la
prueba en uno de verdad. Los cuadros por segundo se miden aparte, con
`scripts/medir-web.mjs`.

## Prueba

El 9 de octubre, con el juego en la pagina, en Chrome headless sobre la GPU y
con un visor y un almacenamiento de prueba (ninguna partida real se toco):

- Menu, partida nueva en RUNA y el heroe de Tripo en la ciudad.
- Correr 1,6 s con D: `Run` a 1,9 x y 14 columnas por segundo; con Shift,
  `Run` a 2,25 x y 18 por segundo.
- I abre el inventario en la pantalla de texto (147 x 37) y Esc lo cierra; Esc
  abre el menu de la partida.
- Al norte por el porton K se llega al castillo; por la salida al campo, a la
  pradera en la pantalla de texto, donde el heroe se mueve, y T vuelve.
- Guardar y salir al titulo, y Continue sigue donde quedo.
- En castellano cambian la ficha, el paso y los carteles; de vuelta en ingles.
- En las ruinas, la barra del Coloso, F para golpear: el Coloso bajo de 300 a
  286, su onda runica pego y el heroe desperto en la iglesia.
- El recorrido libre corre con `Run` y Esc vuelve al menu.

En un celular emulado (390 x 844, tactil): partida nueva en NOX, la cruceta corre
19 columnas en un segundo, el boton I abre el inventario (68 x 57, letra de
9 px), Esc lo cierra y el boton de menu abre el menu de la partida. La consola
no mostro errores en ninguna corrida.
