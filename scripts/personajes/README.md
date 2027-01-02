# El horno de personajes

Toma un personaje exportado de Tripo Studio y escribe `assets/tripo/pj-<nombre>.glb`, listo
para el juego: los huesos con los nombres del héroe, el arma atada a la mano y los clips del
juego ya pasados a su cuerpo. Qué tiene que traer ese archivo y quién lo usa está en
[docs/vecinos.md](../../docs/vecinos.md#los-que-tienen-modelo-propio).

```sh
node scripts/personajes/hornear.mjs                 # todos los de elenco.mjs
node scripts/personajes/hornear.mjs yara nym        # solo esos
node scripts/personajes/hornear.mjs --piezas yara   # lista sus piezas y no escribe nada
```

Al hornear a todos sale también `pj-gestos.glb`, los gestos al hablar para la gente que va
con el cuerpo del héroe; solo, con `--heroe`.

- `--gestos <archivo>`: la colección de animaciones de donde salen los gestos. También vale
  `RUNA_GESTOS`; por defecto, `../modelos-tripo/animaciones/opengame-mixamo.glb`, que es el
  `all_in_one` de `https://characters.opengame.io/v1/animations`.
- `--originales <carpeta>`: donde están los exportados. También vale la variable
  `RUNA_PERSONAJES`; por defecto, `../modelos-tripo/originales`.
- `--salida <carpeta>`: por defecto, `assets/tripo`.

Ni los originales ni los archivos horneados están en git. Los clips salen de
`assets/tripo/heroe-anim.glb` y `assets/animaciones/heroe-pelea.glb`: si cambian, hay que
volver a hornear.

## Sumar a alguien

1. **Exportarlo de Tripo Studio** en GLB, textura de 1k y con "Exportar esqueleto" prendido.
   Esa opción aparece recién cuando el modelo se ve en pantalla: si se exporta antes, el
   archivo viene sin huesos y el horno lo rechaza.
2. **Guardarlo** en la carpeta de los originales y sumar su fila en `elenco.mjs`, que explica
   cada campo.
3. **Mirar las piezas** con `--piezas`. En muchos modelos el arma o la vaina vienen sueltas y
   atadas a un muslo: van en `arma.suelta` (a la mano) o en `fijas` (a un hueso).
4. **Hornear** y mirarlo quieto, caminando, corriendo y, si pelea, en cada golpe.
5. **Sumar su fila** en `MODELS` (`scripts/tripo-vecinos.mjs`) y en las tablas de
   `docs/vecinos.md` y `docs/chapter-zero/TRIPO_EVIDENCE.md`.

## Los cuerpos del héroe

Los siete que se eligen al empezar (`lib/cuerpos.js`) salen del mismo horno, a
`assets/tripo/heroe-<cuerpo>.glb`, junto con los demás o por su nombre. Su lista es `heroes.mjs`, con las columnas de `elenco.mjs`
y las partes que se pueden pintar. Van con las manos vacías y con todos los clips de pelea.

```sh
node scripts/personajes/hornear.mjs heroe-viajero heroe-enano
```

### De OpenGame

Los personajes de [OpenGame Game Character Database](https://opengame.io/gcd) traen el mismo
esqueleto, pero unos 180.000 triángulos. Antes del horno, `adelgazar.py` los rehace en Blender
con unos 14.000 y una sola textura:

```sh
blender -b --factory-startup -P scripts/personajes/adelgazar.py -- <bajado.glb> <originales>/og-<id>.glb 14000
```

Los que tienen muchas partes sueltas necesitan más: `rowan-ashford` y `tahnee-kahu` van con 26000. Su fila en `elenco.mjs` lleva `opengame` en vez de `tripo`, y el horno no les toca los
pesos, que ya vienen bien. **La licencia no deja repartir los archivos**: no van a git.

## Los enemigos

Los monstruos del reino ([docs/enemigos.md](../../docs/enemigos.md)) salen del mismo horno, a
`assets/tripo/foe-<tipo>.glb`, junto con los demás o por su nombre. Su lista es
`enemigos.mjs`, que explica sus columnas. Cada uno queda de 1 de alto, parado en el piso, con
sus clips y la hora en que da cada golpe.

```sh
node scripts/personajes/hornear.mjs foe-golem foe-skeleton_king
```

El mosquito y el slime no vienen de Tripo: los hace Blender, pintura incluida, y el horno les
pone los movimientos de `bichos.mjs`.

```sh
blender -b --factory-startup -P scripts/personajes/bichos.py -- <originales> mosquito slime
node scripts/personajes/hornear.mjs foe-mosquito foe-slime
```

Después de hornear cualquier enemigo hay que rehacer los dobles livianos, todos juntos en
`foes-ligeros.glb`. También usa Blender: el de `../tools/blender` o el de `RUNA_BLENDER`.

```sh
node scripts/personajes/ligeros.mjs foes-ligeros
```

## El público del Coliseo

`pj-publico.glb` son ocho vecinos muy livianos, quietos, con una sola textura; cinco alientan
con los brazos en alto. Salen de sus archivos ya horneados, con el mismo comando que los dobles
de los enemigos. Sin nombre, hace los dos archivos.

```sh
node scripts/personajes/ligeros.mjs pj-publico
```

## Los dibujos de los vecinos

`assets/npcs/<id>.webp` es cada vecino de cuerpo entero, sacado de su modelo ya horneado. Se ve
mientras el modelo baja y en los equipos que no dan para los modelos. Estos sí van a git. Cuando
cambia el cuerpo de alguien hay que rehacer el suyo; también usa Blender.

```sh
node scripts/personajes/dibujos.mjs            # todos
node scripts/personajes/dibujos.mjs teo yara   # solo esos
```

## Los archivos

| Archivo        | Qué hace                                                                 |
| -------------- | ------------------------------------------------------------------------ |
| `elenco.mjs`   | Quién sale de qué modelo y qué hay que arreglarle                        |
| `heroes.mjs`   | Lo mismo para los cuerpos del héroe, con las partes que se pintan        |
| `enemigos.mjs` | Lo mismo para los enemigos del reino                                     |
| `bichos.py`    | En Blender: hace y pinta el mosquito y el slime                          |
| `bichos.mjs`   | Los movimientos de esos dos                                              |
| `ligeros.mjs`  | Los dobles de los enemigos y el público (con `ligeros.py`, en Blender)   |
| `dibujos.mjs`  | El dibujo de cada vecino (con `dibujos.py`, en Blender)                  |
| `quietos.mjs`  | Lo común a esos dos: dejar un cuerpo en una pose y llamar a Blender      |
| `posar.mjs`    | Deja un cuerpo quieto en una pose, para dibujarlo en letras              |
| `hornear.mjs`  | El comando: lee, arregla, pasa los clips y escribe                       |
| `adelgazar.py` | En Blender: rehace liviano un personaje de OpenGame                      |
| `color.mjs`    | Cambia colores de la textura: la barba o la ropa, como en su retrato     |
| `malla.mjs`    | La malla: piezas sueltas, manos que se cierran, pesos mal puestos        |
| `pase.mjs`     | Los clips del héroe a otro cuerpo: el paso, la suela en el piso, el arma |
| `forja.mjs`    | Hace una espada o una jabalina para el que no trae ninguna               |
| `gestos.mjs`   | De qué animación sale cada gesto al hablar                               |
| `glb.mjs`      | Leer y escribir el GLB                                                   |
