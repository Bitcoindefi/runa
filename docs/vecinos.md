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

Todos comparten el cuerpo y el esqueleto del héroe (`heroe-anim.glb`), y ninguno se
le parece. La tabla está en `lookOf()` (`scripts/tripo-vecinos.mjs`) y los moldes en
`scripts/tripo-ropa.js`:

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

## Sumar una charla

En `lib/charlas.js`. Cada renglón es `[quién habla, inglés, castellano]`: hasta 60
caracteres, de 2 a 4 renglones y por turnos. Si cuenta algo del juego, tiene que
ser cierto. `test/paseos.test.js` revisa los textos, que los lugares sean
caminables, que los caminos entren en el tiempo y que nadie atraviese una pared.

Una charla puede dejar de ser cierta: la que espera al Coloso cuando ya cayó, o la
que pide que alguien cace mosquitos cuando ya cobraste esa misión. Eso va en `until`
(número de charla y lo que la deja vieja). En esa partida los dos se encuentran
igual, pero callados.

Lo que cada uno le dice al jugador es otra cosa: [dialogos.md](dialogos.md).
