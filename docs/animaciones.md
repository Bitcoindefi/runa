# Los clips de pelea del héroe

El héroe, el rival del duelo y los aventureros pelean con 22 clips hechos en Blender
sobre el esqueleto de `heroe-anim.glb`: una guardia y uno o dos golpes para cada arma,
y además cubrirse, recibir un golpe, caer y festejar. El golpe da justo cuando sale el
número del daño.

| Arma     | Guardia          | Golpes                 |
| -------- | ---------------- | ---------------------- |
| Manos    | `Guard_Fists`    | `Punch`, `Punch_Cross` |
| Daga     | `Guard_Dagger`   | `Stab`                 |
| Espada   | `Guard`          | `Slash`, `Slash_Back`  |
| Lanza    | `Guard_Spear`    | `Thrust`               |
| Martillo | `Guard_Hammer`   | `Smash`                |
| Ballesta | `Guard_Crossbow` | `Fire`                 |
| Arco     | `Guard_Bow`      | `Shoot`                |
| Báculo   | `Guard_Staff`    | `Cast`                 |

`Block`, `Hit` y `Cheer` valen para todas. `Fall` es la caída del compañero contratado
([grupo.md](grupo.md)); el héroe todavía no lo usa.

## Las piezas

| Archivo                              | Qué hace                                                    |
| ------------------------------------ | ----------------------------------------------------------- |
| `assets/animaciones/heroe-pelea.glb` | Los clips (218 KB): solo huesos y movimientos, sin la malla |
| `scripts/tripo-golpes.mjs`           | Qué clip va con cada arma, cuándo da y cómo se mezclan      |
| `scripts/tripo-golpes-player.js`     | En la página: baja el GLB y arma las acciones de three.js   |
| `scripts/tripo-agarre.js`            | En la página: cómo lleva el héroe el arma y el escudo       |
| `scripts/blender/animar_heroe.py`    | En Blender: el que mueve los huesos                         |
| `scripts/blender/golpes_heroe.py`    | Las poses clave de cada clip                                |
| `scripts/blender/pelea-ligera.js`    | Achica lo que sale de Blender y lo deja en `assets/`        |
| `test/golpes.test.js`                | Compara los tiempos con los del GLB y prueba la mezcla      |

## Cómo se ven en la página

- **El golpe se pide con lo que falta para el daño** (`strike(style, { in })`). Si falta
  más de lo que tarda el clip, espera en guardia; si falta menos, arranca adelantado.
- **Caminando, solo se mueve del pecho para arriba.** Las piernas siguen con `Walk` o
  `Run`, y la cintura gira lo que la cadera deja de girar.
- **La guardia queda alta hasta que cae el último golpe**, aunque el juego ya haya
  terminado la pelea.
- **La pausa del golpe** (hit stop) frena los clips igual que al resto de la pelea. En el
  duelo el daño no la espera: un golpe que todavía no dio sigue a su ritmo.
- **Se bajan recién fuera de la ciudad.** Si el archivo no carga, la pelea sigue con las
  poses por código de antes.

## Cambiar un movimiento

Hace falta Blender (hechos con 4.2) y `gltf-transform` como en `scripts/glb-ligero.js`.
`heroe-anim.glb` no está en el repositorio (ver `docs/heroe-3d.md`).

1. Editar las poses en `scripts/blender/golpes_heroe.py`. Los ejes y las medidas están
   explicados arriba de todo en ese archivo.
2. Mirar el resultado en hojas de imágenes, sin abrir Blender:

   ```sh
   blender -b --python-exit-code 1 --python scripts/blender/animar_heroe.py -- \
     assets/tripo/heroe-anim.glb out/pelea.glb --hojas out/hojas --clips Slash
   ```

3. Hacer el GLB entero (sin `--clips`) y achicarlo:

   ```sh
   blender -b --python-exit-code 1 --python scripts/blender/animar_heroe.py -- \
     assets/tripo/heroe-anim.glb out/pelea.glb
   node scripts/blender/pelea-ligera.js out/pelea.glb
   ```

4. Copiar en `scripts/tripo-golpes.mjs` la duración y el momento en que da (`MOVES`), si
   cambiaron, y la versión del GLB (`VERSION`, los primeros 8 dígitos de su SHA-256).
   `test/golpes.test.js` avisa si algo no coincide con el GLB o con `golpes_heroe.py`.

## El arma y el escudo del héroe

Los clips mueven los brazos como si no llevaran nada. Con un agarre fijo el escudo quedaba
detrás del codo y la espada, acostada a la altura del cinto. `scripts/tripo-agarre.js` lo
corrige en cada cuadro, después de mezclar los clips:

- el brazo del escudo se dobla por delante y el escudo va siempre derecho, con la cara
  hacia afuera; en guardia sube y cubre el pecho;
- fuera de la pelea el arma baja: la punta al piso y adelante, o parada si es larga
  (`PUNTA`). En la pelea manda el clip;
- al caer, el brazo del escudo se suelta con el cuerpo.

Las poses son direcciones en los ejes del cuerpo, así que sirven para los siete cuerpos del
héroe y para el rival del duelo. Los vecinos no lo usan: llevan lo suyo cosido al modelo.

## Sumar un arma

Una entrada en `STYLES` con el id del objeto de `lib/content.js`: su guardia, sus
golpes, cómo se agarra y, si tira de lejos, cuánto tarda en llegar. Para que suene
distinto, sus dos sonidos van en `SFX` (`docs/voces.md`). Las pruebas fallan si falta
alguno.
