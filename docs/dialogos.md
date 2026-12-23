# Lo que dice la gente

Cada persona de RUNA, NOX, el camino real y el norte habla según cómo va tu
partida: si te conoce, si estás herido, en qué capítulo de la historia andás, qué
llevás puesto, si vas con alguien o si el Coloso ya cayó.

## Dónde está cada cosa

- `lib/dialogos.js`: los textos, en inglés y castellano. Son solo datos.
- `lib/hablar.js`: las reglas. Funciones sin estado que eligen la línea.
- `lib/game.js`: lo que se recuerda y el momento de hablar (`lineOf`).
- `test/dialogos.test.js`: revisa los textos y las reglas.

## Cómo se elige una línea

`DIALOGOS[id].greet` es una lista, y el orden importa:

1. Gana la primera línea fija (sin `turn`) cuyo `when` se cumple.
2. Si no hay ninguna, se turnan las que tienen `turn`: primero las que piden algo
   (`when`) y después las que valen siempre. No hay azar.
3. Si no queda ninguna, dice su línea de siempre (`line`, en `lib/map.js` o
   `lib/field.js`).

`own: true` es justamente esa línea de siempre: es su presentación y ya tiene voz
grabada. `paid` es lo que dice quien paga una misión, en el momento de cobrarla.

Las condiciones están todas en `CONDITIONS`, con un comentario cada una. Para sumar
una hace falta el dato en `talkState()` y la regla en `CONDITIONS`.

A los aventureros de la pradera no se les reemplaza nada: sus líneas se suman a la
rueda de consejos que ya tenían (`asides`).

## Qué se recuerda

- **A quién conociste** (`met` en el guardado): alguien pasa a ser conocido cuando
  ya dijo su presentación. Si llegaste herido y te atendieron primero, la
  presentación queda para la próxima. Un guardado viejo no trae la lista y todos se
  presentan una vez más; la versión del guardado no cambia.
- **Qué línea toca** no se guarda: vuelve a empezar en cada sesión.

La línea se elige antes del servicio, así la hermana Alma ve la herida y después la
cura.

## Dónde se ve

- **Terminal:** en el registro, como siempre: `nombre, oficio: línea`.
- **Página 3D:** en la caja de diálogo. El juego atiende la tecla un instante
  después de que se aprieta, por eso la caja espera a `runa.spoken` antes de
  abrirse (`hearAnswer` en `scripts/tripo-heroe.html`).
- **Voz:** solo las líneas que ya estaban grabadas. Las nuevas van en silencio
  hasta que se graben.
- El recorrido 3D sin partida sigue con la línea de siempre: ahí no hay partida que
  mirar.

## Escribir una línea

- Hasta 90 caracteres por idioma, sin signos fuera de ASCII: la terminal los
  necesita así. El castellano es rioplatense.
- Si dice un precio, un lugar o un dato del juego, tiene que ser cierto en el
  momento en que se dice.
- La misma frase en castellano no puede tener dos traducciones: el registro se
  guarda en castellano y la traducción se busca por la frase entera
  (`lib/locale.js`).
