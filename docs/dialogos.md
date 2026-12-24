# Lo que dice la gente

Cada persona de RUNA, NOX, el camino real y el norte habla según cómo va tu
partida: si te conoce, si estás herido, en qué capítulo de la historia andás, qué
llevás puesto, si vas con alguien o si el Coloso ya cayó. Con trece de ellos además
se conversa: elegís qué contestar, y una misión empieza solo cuando decís que sí.

## Dónde está cada cosa

- `lib/dialogos.js`: los textos, en inglés y castellano. Son solo datos.
- `lib/hablar.js`: las reglas. Funciones sin estado que eligen la línea (`greeting`)
  y lo que se le puede contestar (`choices`).
- `lib/game.js`: lo que se recuerda, el momento de hablar (`lineOf`) y la charla
  abierta (`this.talk`, `openTalk`).
- `test/dialogos.test.js`: revisa los textos y las reglas. `test/charla.test.js`: la
  charla jugada, de la E a la despedida.

## Cómo se elige una línea

`DIALOGOS[id].greet` es una lista, y el orden importa:

1. Gana la primera línea fija (sin `turn`) cuyo `when` se cumple.
2. Si no hay ninguna, se turnan las que tienen `turn`: primero las que piden algo
   (`when`) y después las que valen siempre. No hay azar.
3. Si no queda ninguna, dice su línea de siempre (`line`, en `lib/map.js` o
   `lib/field.js`).

`own: true` es justamente esa línea de siempre: es su presentación.

Las condiciones están todas en `CONDITIONS`, con un comentario cada una. Para sumar
una hace falta el dato en `talkState()` y la regla en `CONDITIONS`.

A los aventureros de la pradera no se les reemplaza nada: sus líneas se suman a la
rueda de consejos que ya tenían (`asides`).

## La charla

Conversan quienes tienen despedida (`bye`): el rey, sir Cedric, Eira, los que
atienden en RUNA y en NOX, Bruno, Alma y la sacerdotisa. Los demás dicen una línea
por vez.

| Tecla                               | Qué hace                                       |
| ----------------------------------- | ---------------------------------------------- |
| flechas (también `WASD`, `J` y `K`) | elegir                                         |
| `Enter` / `Espacio`                 | decir la marcada                               |
| `1` a `4`                           | decir esa                                      |
| `E` / `Esc`                         | irse                                           |
| `P` en una tienda o en la forja     | hablar con quien atiende, y volver a la tienda |

`E` abre y `E` cierra: dejarla apretada nunca acepta una misión. `Enter` tampoco:
apretado se repite solo, y en una charla el que llega a menos de 0,7 s del anterior no
cuenta (`HELD_MS`). Después de una pregunta queda marcada la que sigue, no el sí.

Son hasta cuatro respuestas (`CHOICES`), en este orden: aceptar la misión o volver a
la tienda, las preguntas, y la despedida o el no.

- **`topics`**: las preguntas de siempre. `when` dice cuándo se ofrece y `answers` es
  una lista: gana la primera que se cumple. Una pregunta hecha sale de la lista y
  entra la siguiente.
- **`quests[id]`**: lo de cada misión. `accept` y `decline` son lo que decís y lo que
  te contesta; `offer` son las preguntas mientras te la ofrece y `active` mientras la
  hacés; `paid`, lo que dice al pagarla; `already`, si el mundo ya la había cumplido;
  `epilogue`, el cierre de la última.
- **`shop`**: volver al mostrador. **`bye`**: la despedida.

Reglas que conviene no romper:

- El premio se paga al abrir la charla. El capítulo siguiente se ofrece, no arranca
  solo. Decir que no lo deja disponible.
- Lo que el mundo ya cumplió (campamentos vacíos, Coloso caído) se paga en el momento
  y nunca se ofrece (`paysNow`).
- La cama y la cura van primero: con una herida, `E` atiende; sin nada que curar, o
  sin monedas para la cama, esa misma `E` abre la charla.
- Una pelea, un duelo, un desafío que llega o cargar otra partida la cierran. Con un
  desafío pendiente, `U` no abre el grupo, tampoco desde una charla.
- En el mostrador, `P` dice una línea nueva: lo que era cierto al entrar puede haber
  cambiado con una compra. También corta la venta o el desguace a medio confirmar.
- Desde el capítulo 2, la ficha avisa que el rey espera (`rey: te espera`), y al cargar
  una partida lo dice el registro.

## Qué se recuerda

- **A quién conociste** (`met` en el guardado): alguien pasa a ser conocido cuando
  ya dijo su presentación. Si llegaste herido y te atendieron primero, la
  presentación queda para la próxima. Un guardado viejo no trae la lista y todos se
  presentan una vez más; la versión del guardado no cambia.
- **Qué línea toca** no se guarda: vuelve a empezar en cada sesión. Las preguntas
  hechas se olvidan al cerrar la charla.

La línea se elige antes del servicio, así la hermana Alma ve la herida y después la
cura.

## Dónde se ve

- **Terminal:** en el registro, como siempre: `nombre, oficio: línea`. La charla ocupa
  la parte de abajo del mapa (`withTalk` en `lib/render.js`); con menos de 80
  columnas se esconde la ficha.
- **Página 3D:** en la caja de diálogo. El juego atiende la tecla un instante
  después de que se aprieta, por eso la caja espera a `runa.spoken` antes de
  abrirse (`hearAnswer` en `scripts/tripo-heroe.html`).
- **La charla en la página:** `live().talk` es `Runa.talkModel()` y `syncTalk` lo pone
  en la caja, con las respuestas como botones. La página no decide nada: cada botón
  manda su número al juego. Si el texto todavía se escribe, `Enter` antes lo completa.
- **Voz:** en inglés, todo lo que dicen tiene su audio (`docs/voces.md`). Al agregar o
  cambiar una frase hay que grabarla: `node scripts/generar-voces-npc.mjs --yes`. En
  castellano el texto se lee en castellano y suena la misma voz, la grabada en inglés: la
  página le pasa a la caja la frase en inglés aparte (`voiced` en
  `scripts/tripo-heroe.html`). No hay voces en castellano.
- El recorrido 3D sin partida sigue con la línea de siempre: ahí no hay partida que
  mirar.

## Escribir una línea

- Hasta 90 caracteres por idioma (24 lo que contesta el héroe), sin signos fuera de ASCII: la terminal los
  necesita así. El castellano es rioplatense.
- Si dice un precio, un lugar o un dato del juego, tiene que ser cierto en el
  momento en que se dice.
- La misma frase en castellano no puede tener dos traducciones: el registro se
  guarda en castellano y la traducción se busca por la frase entera
  (`lib/locale.js`).
