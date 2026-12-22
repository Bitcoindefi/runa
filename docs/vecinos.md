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

## Sumar una charla

En `lib/charlas.js`. Cada renglón es `[quién habla, inglés, castellano]`: hasta 60
caracteres, de 2 a 4 renglones y por turnos. Si cuenta algo del juego, tiene que
ser cierto. `test/paseos.test.js` revisa los textos, que los lugares sean
caminables, que los caminos entren en el tiempo y que nadie atraviese una pared.
