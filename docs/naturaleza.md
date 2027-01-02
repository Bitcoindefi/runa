# Árboles, piedras y flores

Lo que crece en el mundo 3D está pintado con el mismo estilo que el héroe: capas de ramas,
copas en racimos, troncos con corteza y piedras con musgo. Los mapas de letras no cambian:
cada árbol, mata y piedra sigue en su celda.

Todo sale de un solo archivo, `assets/naturaleza/plantas.glb` (450 KB, una textura de 1024).
Lo hace este repo en Blender, sin modelos de nadie, así que está en git.

| Forma                | Triángulos | Dónde va                                         |
| -------------------- | ---------- | ------------------------------------------------ |
| `pino`               | 252        | en el mapa y a menos de 35 m de su borde         |
| `roble`              | 524        | igual                                            |
| `alamo`              | 360        | igual                                            |
| `mata`               | 144        | al pie de los árboles                            |
| `piedra`             | 83         | en el mapa                                       |
| `penasco`            | 60         | en las lomas de alrededor                        |
| `piedrita`           | 21         | en los caminos                                   |
| `flor`               | 132        | en los jardines y la pradera                     |
| `junco`              | 96         | en la orilla del agua                            |
| `hongo`              | 48         | en NOX, y en rondas grandes fuera de sus muros   |
| `pino-medio` y demás | 90 a 102   | a media distancia, en los bosques y en las lomas |
| `pino-lejos` y demás | 16 a 38    | lo más lejano                                    |

## Hacerlo de nuevo

```sh
node scripts/naturaleza/plantas.mjs             # pisa el del juego
node scripts/naturaleza/plantas.mjs prueba.glb  # para probar
```

Busca Blender en `../tools/blender` (o en `BLENDER`) y tarda medio minuto. `plantas.py` arma y
pinta las formas; `plantas.mjs` le guarda a cada vértice el color de su pintura y pasa la
textura a WebP.

## Cómo se usa

`scripts/tripo-plantas.js` lo baja una vez, antes del primer mapa. Si no está, el mundo usa las
formas simples de antes, que siguen en ese archivo.

- **El color es de cada copia.** Las copas están pintadas en grises y toman el verde, el cobre o
  el azul del mapa. El atributo `tint` dice cuánto: 0 el tronco, 1 la copa, 2 el musgo, que
  lleva el color de `moss` en los datos del mapa.
- **El mapa** (`natureMeshes` en `tripo-mundo.js`) dibuja copias de una misma forma. En los
  mapas grandes (`thin`: Hiperbórea, el norte y el sur) van por zonas de 16 m, y cada zona
  cambia sola a las versiones livianas cuando la cámara se aleja.
- **El paisaje de alrededor** (`tripo-terreno.js`) lleva enteros los árboles de junto al mapa.
  Los demás van en la misma malla que el suelo, sin textura, con el color de cada vértice.
- **Se comparten.** Las formas y la textura son las mismas en todos los mapas y no se borran al
  salir de uno (`userData.shared`).
- **En un teléfono** las formas enteras van solo pegadas a la cámara (`plantReach`).

## Cuánto cuesta

Triángulos por cuadro en la PC, a 1280 x 720, con las plantas de antes y con estas:

| Lugar           | Antes     | Ahora     | Ahora en un teléfono |
| --------------- | --------- | --------- | -------------------- |
| Monte del norte | 1.240.000 | 1.810.000 | 1.420.000            |
| Costa del sur   | 611.000   | 703.000   | 608.000              |
| Hiperbórea      | 304.000   | 417.000   | 310.000              |

La columna del teléfono es la página con `?modelos=512` en la misma PC, no un teléfono real.
