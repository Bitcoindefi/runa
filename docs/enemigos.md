# Los enemigos del reino en 3D

Los doce monstruos de `lib/content.js` tienen cuerpo propio en el navegador, pintado y con el
mismo estilo que el héroe. Las reglas, el daño, el alcance y los mapas de letras no cambian:
es solo cómo se ven.

| Enemigo             | Archivo                     | Alto   | De dónde sale                 |
| ------------------- | --------------------------- | ------ | ----------------------------- |
| Mosquito            | `foe-mosquito.glb`          | 1,35 m | hecho en Blender, `bichos.py` |
| Slime               | `foe-slime.glb`             | 1,05 m | hecho en Blender, `bichos.py` |
| Golem               | `foe-golem.glb`             | 2,5 m  | Tripo Studio                  |
| Espectro            | `foe-espectro.glb`          | 2,1 m  | Tripo Studio                  |
| Esqueleto           | `foe-skeleton.glb`          | 2,05 m | Tripo Studio                  |
| Caballero esqueleto | `foe-skeleton_knight.glb`   | 2,2 m  | Tripo Studio                  |
| Arquero esqueleto   | `foe-skeleton_archer.glb`   | 2,1 m  | Tripo Studio                  |
| Esqueleto de élite  | `foe-skeleton_elite.glb`    | 2,45 m | Tripo Studio                  |
| Rey esqueleto       | `foe-skeleton_king.glb`     | 2,95 m | Tripo Studio                  |
| Saqueador bárbaro   | `foe-barbarian_raider.glb`  | 2,15 m | Tripo Studio                  |
| Lanzador bárbaro    | `foe-barbarian_thrower.glb` | 2 m    | Tripo Studio                  |
| Caudillo bárbaro    | `foe-barbarian_chief.glb`   | 2,6 m  | Tripo Studio                  |

El alto es con cuernos y todo (`FOE_BODIES` en `scripts/tripo-combate.mjs`). Los archivos no
están en git: se hacen con [el horno](../scripts/personajes/README.md#los-enemigos).

## Cómo se mueven

Cada uno trae sus clips: espera, camina, se pone en guardia cuando pelea, pega de una o dos
maneras, acusa el golpe que recibe y cae. Cada golpe trae además a qué hora da (`lands`): la
pradera lo arranca antes, para que el arma llegue justo cuando sale el número
(`foeClips` y `blowStart` en `scripts/tripo-combate.mjs`, `Crowd` en `scripts/tripo-pradera.js`).

## Cuando hay muchos

Hasta 12 a la vez van con esqueleto (6 en un teléfono, 4 si tiene poca memoria), los más
cerca del héroe. El resto sale con su doble: la misma figura, quieta y de 1400 triángulos,
todas en `foes-ligeros.glb` con una sola textura, así cada tipo cuesta una llamada de dibujo.

Si al sitio le falta un archivo, ese enemigo sale con el modelo de formas simples de siempre.
