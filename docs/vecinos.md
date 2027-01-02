# Los vecinos

Los vecinos de RUNA y NOX caminan por el pueblo, se encuentran y charlan. Los que
atienden (tiendas, iglesia, taberna, herrería, misiones y el rey) no se mueven de
su puesto: el jugador los encuentra siempre en el mismo lugar, y ahí reciben
visitas.

## Cómo funciona

Todo sale de una cuenta: mapa, vecino y hora (`lib/paseos.js`). No hay estado que
guardar ni mensajes en la red, y dos jugadores con el reloj en hora ven a los
mismos vecinos en el mismo lugar y diciendo lo mismo.

- El tiempo se parte en vueltas de 126 segundos: 54 de encuentro y dos paseos a
  solas de 36.
- Caminan a 1,15 m/s, por caminos calculados (A\*) que esquivan paredes, puertas,
  puestos y piedras de viaje. Entre dos lugares hay como mucho 34 m.
- En un encuentro llegan los dos, se paran a 2 m, se miran y hablan por turnos.

Lo único propio de cada partida es la cortesía: el vecino al que le hablás se
queda mientras no te alejes, y al que le cerrás el paso espera 5 segundos. Se
frena su reloj, así nunca se sale de su camino, y después apura hasta volver a su
horario. Uno que pasa no te bloquea. Si el juego estuvo en otra cosa (un duelo, la
pradera, el teléfono bloqueado), nadie quedó esperando: cada uno está donde le toca.

## Dónde se ve

- **Página 3D:** los modelos siguen esa rutina (`live().folk`) y el que habla lleva
  un globo (`scripts/tripo-globos.js`): uno a la vez en el teléfono, dos en la
  computadora, hasta 17 m. Es solo texto.
- **Terminal:** los vecinos cambian de celda y lo que dicen los que están cerca va
  en el título del mapa.
- El recorrido 3D sin partida mantiene el paseo corto de antes
  (`scripts/tripo-vecinos.mjs`).

## Cómo se ven

Algunos tienen un modelo propio (más abajo). Los demás comparten el cuerpo y el
esqueleto del héroe (`heroe-anim.glb`), y ninguno se le parece. La tabla está en
`lookOf()` (`scripts/tripo-vecinos.mjs`) y los moldes en `scripts/tripo-ropa.js`:

- **Pintado por zonas:** piel, túnica, mangas, hombreras, cinto, pantalón y botas,
  cada una de su color, sobre las sombras de la textura original.
- **Cosido encima:** pelo, barba, cejas, capucha, yelmo, sombrero, capa, túnica
  larga, delantal, placas, morral, carcaj. Va todo en una sola malla de 260 a 1600
  triángulos con el mismo esqueleto: un dibujo más por persona, lleve lo que lleve.
- Quien tiene retrato en el diálogo se viste como en él. Quien no tiene nada propio
  saca la cara de su nombre, siempre la misma.
- Los aventureros (`kind: 'adventurer'`) traen `craft`, uno de los cinco oficios de
  `CLASSES`: espada, lanza, arco, báculo o martillo.

Para sumar una prenda: un molde nuevo en `HAIR`, `BEARD`, `HAT` o `WEAR`, con las
medidas del héroe parado (2,1 m), y su nombre en la tabla. `test/vecinos.test.js`
revisa que todo lo que lleva cada uno exista y que no haya dos iguales.

## Los que tienen modelo propio

Personajes de cuerpo entero, con su ropa y su arma. Teo, Mara, Gael, Nora, Vera y Elian
salen de [OpenGame Game Character Database](https://opengame.io/gcd), cuya licencia deja
usarlos y cambiarlos en el juego pero no repartir los archivos; los demás se hicieron en
Tripo Studio. La tabla es `MODELS` (`scripts/tripo-vecinos.mjs`):

| Quién                     | Archivo          |
| ------------------------- | ---------------- |
| Ilyra, sacerdotisa de NOX | `pj-ilyra.glb`   |
| Theryn, herrero de NOX    | `pj-theryn.glb`  |
| Mirael, alquimista de NOX | `pj-mirael.glb`  |
| Nym, mercader de NOX      | `pj-nym.glb`     |
| Veyra, centinela de NOX   | `pj-veyra.glb`   |
| Sael, micólogo de NOX     | `pj-sael.glb`    |
| Zynrae, armera de NOX     | `pj-zynrae.glb`  |
| Aldren, el rey            | `pj-aldren.glb`  |
| Cedric, caballero         | `pj-cedric.glb`  |
| Roan, guardia             | `pj-roan.glb`    |
| Brom, armero              | `pj-brom.glb`    |
| Bruno, tabernero          | `pj-bruno.glb`   |
| Sira, aprendiz de herrera | `pj-sira.glb`    |
| Alma, sacerdotisa         | `pj-alma.glb`    |
| Olmo, escribano           | `pj-olmo.glb`    |
| Iris, alquimista          | `pj-iris.glb`    |
| Lina, vecina              | `pj-lina.glb`    |
| Inés, herbolaria          | `pj-ines.glb`    |
| Tadeo, farolero           | `pj-tadeo.glb`   |
| Teo, jardinero            | `pj-teo.glb`     |
| Mara, panadera            | `pj-mara.glb`    |
| Gael, cartógrafo          | `pj-gael.glb`    |
| Nora, viajera             | `pj-nora.glb`    |
| Vera, armera              | `pj-vera.glb`    |
| Elian, pregonero          | `pj-elian.glb`   |
| Vaelis, aventurera        | `pj-vaelis.glb`  |
| Yara, aventurera          | `pj-yara.glb`    |
| Odo, aventurero           | `pj-odo.glb`     |
| Bastian, aventurero       | `pj-bastian.glb` |
| Dara, aventurera          | `pj-dara.glb`    |

Van tal cual: ni pintura, ni ropa cosida, ni un arma puesta aparte. Los mismos en la
calle, atendiendo su tienda y de compañeros.

- **Si el archivo falta o no carga**, esa persona va con el cuerpo del héroe y la consola
  lo avisa. `assets/tripo/` no está en git, así que en otra copia del repo es lo normal;
  `scripts/build-web.js` dice cuáles faltan al armar el sitio.
- **Se bajan de a tres**, el más cercano al héroe primero. Mientras tanto queda su dibujo
  (`assets/npcs/<id>.webp`, sacado del mismo cuerpo) o la figura simple. El compañero no tiene dibujo: si su modelo tarda, va la figura.
- `runaNpcs()`, en la consola, dice `own` del que va con su modelo y `3d` del que va con el
  cuerpo del héroe.

Lo que tiene que traer cada `pj-<nombre>.glb`:

- Un GLB simple, sin meshopt ni draco, con el nombre en letras, números, `_` o `-`.
- El cuerpo parado en y = 0, centrado en la cadera, mirando a +z y de **un metro** justo de
  la suela a la coronilla o al casco, sin contar el arma. La página lo agranda a la altura de
  esa persona: la de `lookOf()` o la que diga `height` en su fila.
- Los huesos con los nombres del héroe (`Hips`, `Spine02`, `Spine01`, `Spine`, `neck`,
  `Head`, `LeftArm`...). El arma va en la malla, atada a la mano que la lleva.
- Sus clips: `Idle`, `Walk` y `Run`; un aventurero, también los de pelea de su oficio
  ([animaciones.md](animaciones.md)). Si le falta uno, no se usa el modelo: el daño saldría
  a destiempo del golpe.
- En los `extras` de la escena, `runa`: `{ version, paso, carrera, arma }`. `paso` y
  `carrera` son los m/s de `Walk` y `Run` con un metro de alto, para que el pie no patine, y
  `arma` es la mano que la lleva (`left`, `right` o `null`).

Para sumar a alguien: su GLB en `assets/tripo/` y su fila en `MODELS`. No se toca
`lookOf()`: es lo que se ve cuando el modelo no está.

## Los gestos al hablar

Al recibir al héroe y en cada renglón de una charla, el que habla hace un gesto: saluda,
se inclina, asiente, abre las manos, descarta, agradece, señala o se ríe. Cuál va con cada
frase está en `scripts/tripo-gestos.mjs`: la tabla nombra las que piden uno propio; de las
demás, una pregunta abre las manos y el resto asiente. Va encima de `Idle`, de la cintura
para arriba, y al que lleva un báculo, un arma o un escudo no se le mueve ese brazo.

- Los modelos propios traen sus gestos adentro. Los demás usan `pj-gestos.glb`, y si falta
  solo asienten, como antes.
- Los arma `scripts/personajes` con animaciones de
  [OpenGame Game Character Database](https://opengame.io/gcd). Su licencia deja usarlas en
  el juego, también en el navegador y sin dar crédito, pero no repartir los archivos:
  **no van a git**, ni el original ni los horneados.
- `runaNpcs()`, en la consola, dice en `gesture` cuál está haciendo cada uno.

## Sumar una charla

En `lib/charlas.js`. Cada renglón es `[quién habla, inglés, castellano]`: hasta 60
caracteres, de 2 a 4 renglones y por turnos. Si cuenta algo del juego, tiene que
ser cierto. Si pide un gesto propio, va en la tabla de `scripts/tripo-gestos.mjs`.
`test/paseos.test.js` revisa los textos, que los lugares sean
caminables, que los caminos entren en el tiempo y que nadie atraviese una pared.

Una charla puede dejar de ser cierta: la que espera al Coloso cuando ya cayó, o la
que pide que alguien cace mosquitos cuando ya cobraste esa misión. Eso va en `until`
(número de charla y lo que la deja vieja). En esa partida los dos se encuentran
igual, pero callados.

Lo que cada uno le dice al jugador es otra cosa: [dialogos.md](dialogos.md).
