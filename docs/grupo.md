# El grupo: contratar a un aventurero

Los cinco aventureros de la pradera ([aventureros.md](aventureros.md)) se pueden
contratar. El que contratás camina con vos por todos los mapas y pelea a tu lado.

## Cómo se juega

- **Dónde:** al lado del posadero de la taberna están los cinco. En la pradera, cara a
  cara, el que tenés adelante, si no está peleando.
- **Con qué:** `U` abre el grupo. Enter contrata y X despide; los dos piden apretar otra
  vez. En la página también hay un botón en la caja de diálogo, uno en el celular
  (Contratar) y una entrada en el menú de pausa.
- **Cuánto:** 20 de oro más 12 por nivel, por adelantado. Va con tu nivel si es más alto
  que el suyo, y se queda en ese aunque vos subas.
- **Hasta cuándo:** diez peleas terminadas, ganadas o perdidas. Una retirada no cuenta.
  Después se despide y vuelve a su ronda. Si lo despedís antes, el oro no vuelve.
- **Va uno por vez.** El oro, la experiencia y los materiales son todos tuyos.
- **Si cae**, queda fuera de combate: te sigue, encorvado, pero no pelea hasta curarse con
  vos en la iglesia o en la taberna. Las peleas que pasa así también cuentan.
- No entra al Coliseo ni a las ruinas del Coloso: te espera afuera.

## Las reglas

`lib/party.js` tiene los números y `World.join()` (`lib/world.js`) lo suma a la pelea. Es
la regla L9 de [combate.md](combate.md).

- Pega con su arma y su recarga, a la mitad de su daño (`ALLY.share`). Tiene el 70 % de la
  vida de un héroe de su nivel (`ALLY.life`).
- Sus golpes no terminan tu turno: la pelea sigue siendo tuya.
- Uno de cada tres golpes del monstruo va para él, si está a su alcance (`allyDraw`). Si te
  cubrís con `G`, el golpe viene para vos.
- El guardado (versión 9) lleva solo su id, su nivel, su vida y las peleas que le quedan.
  Los precios y el daño se pueden cambiar sin migrar nada.

## Cómo se ve en la página

`live().party` dice quién va con el héroe, con quién se puede contratar y lo último que
dijo. `live().fight.ally` es él en la pelea y `live().fight.target`, para quién va el
próximo golpe.

| Archivo                         | Qué hace                                                   |
| ------------------------------- | ---------------------------------------------------------- |
| `scripts/tripo-escolta.mjs`     | Por dónde camina y dónde se para en la pelea. Sin three.js |
| `scripts/tripo-companero.js`    | Su figura, su guardia, su caída y su globo                 |
| `scripts/tripo-pradera.js`      | Cuándo cae cada golpe suyo y a quién mira el monstruo      |
| `scripts/tripo-grupo.js`        | El panel de `U` y su vida en la ficha                      |
| `scripts/tripo-grupo-datos.mjs` | Lo que se lee en ellos. Sin DOM                            |

- Va a la par del héroe por el lado libre y en un pasillo se pone atrás. Si queda entre
  la cámara y el héroe, se pasa al otro lado.
- En la pelea busca un lugar libre donde se lo vea entero. Si la cámara se acomoda y queda
  tapado, se corre, hasta dos veces. Si una columna no lo deja llegar, pelea desde donde
  está.
- Es solo dibujo: el juego sabe que va con el héroe, no en qué punto está.
- `runaCompanero()` y `runaGrupo()` en la consola dicen cómo está cada uno.

## Lo que falta

Los otros jugadores no ven a tu compañero: la presencia manda al héroe solo. Para que se
vea alcanza con un campo opcional con su id.
