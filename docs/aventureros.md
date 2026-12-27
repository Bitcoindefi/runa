# Los aventureros

En la pradera andan cinco aventureros: Dara (lanza), Bastian (espada y escudo), Yara
(arco), Odo (martillo) y Vaelis (báculo, de NOX). Cada uno patrulla su zona, busca
monstruos, pelea, se retira si va perdiendo, descansa en su campamento y charla con
los otros y con Eira.

## Qué hacen

`lib/aventureros.js` tiene los datos (nivel, equipo, zona, lugares y textos) y
`lib/patrullas.js`, lo que decide cada uno. Avanzan con el reloj del campo:

- **Pasean** de un lugar a otro de su ronda por un camino calculado, como los vecinos
  del pueblo. No entran a las empalizadas, a la cripta ni al portal.
- **Pelean** cada 8 a 22 segundos. Cada pelea es un `World` de verdad
  (`lib/world.js`), con el arma y el nivel de cada uno. Prefieren su zona; si no queda
  nada en ella, van más lejos.
- **Se retiran** con el 30 % de la vida y descansan hasta recuperarse.
- **Charlan** de a dos cuando se cruzan, por turnos y mirándose.

## Qué cambia para el héroe

- El monstruo que pelea un aventurero es suyo (`foe.taken`): tocarlo no empieza una
  pelea, y si lo voltea él no hay oro, experiencia ni cuenta para una misión.
- Le dejan lugar. No van por el que el héroe tiene cerca, siempre quedan tres
  libres en cada zona y el que voltean vuelve en la mitad del tiempo.
- E les habla: se frenan, miran al héroe y cuentan algo útil. En plena pelea piden
  que los dejes terminar. A uno que pasa le ganan Eira y la piedra de viaje.
- Mientras el héroe pelea, el campo se detiene y ellos también.
- Se los contrata con `U`, ahí mismo o en la taberna ([grupo.md](grupo.md)). El contratado
  deja su ronda y la retoma cuando termina el contrato.

Cada jugador ve los suyos, igual que los monstruos: no se guarda ni se manda nada por
la red. Su azar es aparte, así que el mapa y los monstruos salen iguales con ellos o
sin ellos (`new Field({ adventurers: false })`). La cripta, los campamentos, el Coloso
y Hiperbórea no tienen: ahí los monstruos están contados.

## Dónde se ven

- **Página 3D:** `live().folk` trae a cada uno, con su pelea (`fight`: el monstruo, si
  pega de lejos y cuántos golpes van). `scripts/tripo-gente.js` les pone los mismos
  clips que al héroe ([animaciones.md](animaciones.md)) y `scripts/tripo-pradera.js`
  hace la reacción del monstruo, la flecha y el rayo. Sus golpes se oyen más bajo
  cuanto más lejos están. El nombre va en verde. Vaelis y Yara tienen modelo propio, con
  sus clips y su arma ([vecinos.md](vecinos.md#los-que-tienen-modelo-propio)).
- **Terminal:** un dibujo con el arma de cada oficio, amarillo cuando pelea.

## Sumar uno

Una entrada en `ADVENTURERS`, su voz en la tabla `VOICES`
(`scripts/tripo-voces-npc.mjs`) y, si querés que tenga su cara, otra en `BY_ID`
(`scripts/tripo-vecinos.mjs`). Lo que dice al hablarle va en ASCII y se traduce en
`lib/locales/en.json`; los globos van en los dos idiomas. Después hay que grabarlo:
`node scripts/generar-voces-npc.mjs --yes` ([voces.md](voces.md)); sin sus mp3,
`test/voces-npc.test.js` falla. `test/aventureros.test.js` revisa los textos, que se
llegue a cada lugar, y juega 16 minutos de pradera.
