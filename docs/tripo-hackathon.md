# Los primeros modelos de Tripo, dentro de la terminal

Escrito en octubre de 2026 para el hackathon de Tripo, con la versión 0.2.0. Cuenta cómo
entraron los primeros modelos 3D a la versión de texto. El juego de hoy está en el
[README](../README.md).

[Ver la parte 1 con motion design y audio en inglés (MP4, 74 segundos)](demo/runa-tripo-motion-part1-en.mp4).
Compara los GLB originales con su uso en ASCII, identifica cada modelo de
Tripo y muestra 30 segundos continuos de combate con el Coloso. La pelea
usa una partida de demostración de nivel 20, indicada en pantalla, con vida
y daño calculados por el juego. Incluye narración sintética y sonido de edición.

[Ver la captura base en inglés (MP4, 46 segundos)](demo/runa-tripo-focused-en.mp4).
Muestra las integraciones de los modelos generados: el Coloso girando,
el héroe al crear personaje, la compra y el equipamiento del yelmo y una
pelea con el Coloso. Cada escena contiene un modelo de Tripo; el recorrido
general por ciudad y pradera queda fuera de esta demo.

La captura utiliza el render real de Runa y entradas del juego, reproducidos
en un navegador desde una partida de muestra en memoria. El combate está
encuadrado en una terminal de `80×24`, ampliada para ver completo el modelo
`43×13`, los ataques y los cambios de vida. La compra consume oro y los
golpes reducen la vida del jefe. [Cómo se grabó](demo-walkthrough.md).

Tiempos de la captura base:

| Tiempo      | Qué se demuestra                            | Modelo generado |
| ----------- | ------------------------------------------- | --------------- |
| 00:00–00:12 | Una vuelta completa en el menú              | Coloso          |
| 00:12–00:20 | Vista previa y creación de personaje        | Héroe           |
| 00:20–00:28 | Selección y compra por 75 de oro            | Yelmo           |
| 00:28–00:36 | Vista animada y defensa +2 al equiparlo     | Yelmo           |
| 00:36–00:46 | Modelo completo, golpes y avisos de ataques | Coloso          |

RUNA incorpora modelos 3D generados con Tripo **dentro de la terminal**.
Generamos un héroe medieval, un Coloso de piedra, un yelmo de hierro y un paisaje del reino con
texto a 3D, descargamos los GLB y convertimos sus geometrías a cuadros ASCII.
El juego reproduce esos cuadros: no necesita navegador, GPU, API key ni una
conexión a Tripo para mostrarlos. Los cuadros ya están incluidos en el repo.

### Modelos generados e integración

| Modelo generado con Tripo | Integración en RUNA                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Paisaje del reino         | Modelo experimental disponible en el visor; su geometría resultó poco legible en ASCII y se retiró del menú.    |
| Coloso de piedra          | Gira solo en el menú y aparece en su arena, reutilizando el modelo generado y conservando la lógica de combate. |
| Héroe con espada y escudo | Gira al crear un personaje.                                                                                     |
| Yelmo de hierro           | Gira al seleccionarlo en la armería o en la mochila, cuando hay espacio en la terminal.                         |

Se generaron **cuatro GLB con Tripo** y se integraron **tres modelos** en las
escenas de esta demo. El paisaje permanece como experimento en el visor;
su conversión a ASCII no permitió distinguir bien la forma del reino.

Cada modelo tiene **24 vistas separadas por 15 grados**. Una vuelta tarda
10,8 segundos en el menú; el héroe y el yelmo conservan sus vueltas de tres
segundos. El Coloso va en cian y empieza de frente. Los cuadros del menú existen en `88×22`, `60×10` y `32×5` caracteres y se
elige el mayor que cabe sin ocultar los controles. Maximizar la terminal
permite ver más detalle.

**El Coloso en el menú.** La portada muestra únicamente el Coloso generado
con Tripo. Su silueta empieza de frente y gira lentamente, sin paisaje ni
otras figuras superpuestas.

La captura de portada muestra esta integración en el render del juego.

**Español e inglés.** En el menú principal, `L` alterna el idioma. También
podés iniciar con `npm start -- --lang en` o `--lang es`. La elección se
mantiene durante la sesión; `--lang` permite elegirla en cada lanzamiento.
El catálogo [en.json](../lib/locales/en.json) traduce menús, controles,
estadísticas, equipo, diálogos de residentes y mensajes principales.
Los nombres de jugadores, identificadores de objetos, guardados y reglas
de combate conservan sus valores. La demo nueva usa inglés tanto en el
juego como en sus subtítulos de recorrido.

**Creación de personaje.** El héroe generado es una vista previa; el personaje
que camina conserva el sprite compacto, su inicial y el equipo que posee.

![Héroe de Tripo durante la creación de personaje](screens/tripo-personaje.png)

**Yelmo en la armería y en el inventario.** Es la representación del objeto
`iron_helmet` que ya existía: requiere nivel 3, cuesta 75 de oro y aporta
defensa `+2` y velocidad `-0.04`. Se compra con `Enter` en la armería; desde
la mochila (`I`), `Enter` lo equipa y `X` lo quita. La vista previa no cambia
el equilibrio del equipo.

![Yelmo de Tripo seleccionado en la armería](screens/tripo-yelmo-tienda.png)

![Yelmo de Tripo equipado y seleccionado en la mochila](screens/tripo-yelmo-inventario.png)

**Coloso en combate, en primer plano.** El mismo GLB del menú se convierte a
un lienzo `43×13` para su arena. Esta captura usa el encuadre real `80×24` de
la demo: se ve el cuerpo completo, el personaje a su lado y la vida del
Coloso en `350/360` después de recibir golpes. El sprite cambia de vista
durante los puñetazos; los avisos, poderes y colisiones pertenecen al juego.

![Modelo Tripo del Coloso completo durante una pelea, con golpes y cambios de vida](screens/tripo-coloso-mapa.png)

**Los modelos antes de convertirlos a texto.** El visor local es una herramienta
opcional para inspeccionar los GLB originales; el juego funciona sin él.

![GLB reales del yelmo, héroe, Coloso y paisaje generados con Tripo](screens/tripo-modelos.png)

### Cómo lo hicimos

```text
Prompt de texto
  -> Tripo: modelo P1-20260311, 3000 caras, textura y PBR
  -> tarea completada y descarga del GLB
  -> conversión offline: geometría, luz y 24 ángulos
  -> JSON con cuadros ASCII
  -> reloj del juego + bare-tui -> animación en la terminal
```

1. [tripo-generate.js](../scripts/tripo-generate.js) crea una tarea en la API v3,
   consulta su progreso y descarga el GLB cuando termina. Usamos
   `P1-20260311`, `face_limit: 3000`, `texture: true` y `pbr: true`. Cada uno
   de estos cuatro pedidos reales consumió 40 créditos según la respuesta de
   la API. Un pedido interrumpido puede retomarse con `--task`, sin crear otro.
2. [glb-to-ascii.py](../scripts/glb-to-ascii.py) lee la escena GLB y aplica las
   transformaciones de los nodos. Rota la geometría, proyecta los triángulos
   con un buffer de profundidad y convierte la iluminación de sus superficies
   en caracteres de la escala `.:-=+*#%@`. Compensa la proporción de las
   celdas de terminal, que son más altas que anchas. No muestrea las texturas:
   el ASCII conserva la forma y la luz, con el color aplicado por el juego.
3. [assets/ascii](../assets/ascii) contiene las 24 vistas de cada modelo en tres
   tamaños. [render.js](../lib/render.js) las muestra y el reloj de
   [game.js](../lib/game.js) avanza las vistas: cada 450 ms en el menú y cada
   125 ms aproximadamente en las vistas de personaje y yelmo.
   **Durante el juego solo se carga texto; el procesamiento 3D ocurre antes.**

Los modelos Tripo se usan en el menú, la creación, las vistas del yelmo y el mapa del Coloso.
No hicimos rig ni animación esquelética: el movimiento nuevo es una rotación
de vistas precalculadas.

### Probar la actualización

```bash
npm install
npm start -- --solo
```

Esperá en el menú para ver al Coloso y elegí **Nueva partida** para ver
al héroe. Para inspeccionar el yelmo en detalle, seleccioná la pieza en la
armería o, después de comprarla, en la mochila. No hace falta generar nada
para probar las animaciones incluidas.

Para generar un modelo propio, usá Node 18 o posterior y guardá tu key en
`~/.config/tripo/key.txt` (en Windows, `%USERPROFILE%\.config\tripo\key.txt`)
o en la variable `TRIPO_API_KEY`. La credencial permanece fuera del repo:

```bash
npm run tripo -- --balance
npm run tripo -- --name yelmo "a low-poly iron helmet with a single rune on the brow, game prop"
python3 scripts/glb-to-ascii.py assets/tripo/yelmo.glb --output assets/ascii/yelmo.json
```

La conversión requiere Python 3 y `numpy`. En Ubuntu, podés preparar un entorno
fuera del repositorio:

```bash
python3 -m venv ~/.venvs/runa-ascii
source ~/.venvs/runa-ascii/bin/activate
python3 -m pip install numpy
```

Activá ese entorno antes de ejecutar el conversor. Los GLB se guardan en
`assets/tripo/`, fuera de git. Los JSON se versionan para que cualquier persona
pueda jugar sin credenciales. Para ver los GLB originales:

```bash
node scripts/tripo-viewer.js --fetch-lib
npm run tripo:viewer
```

Abrí `http://127.0.0.1:4173/`. El visor detecta modelos nuevos automáticamente.
En esta máquina usamos `node --use-system-ca scripts/tripo-generate.js ...`
con Node 24 para que HTTPS reconozca los certificados del sistema.

Los prompts utilizados, el flujo de regeneración y las
limitaciones están documentados en [ascii-turntable.md](ascii-turntable.md)
y [tripo-integration.md](tripo-integration.md).

### Portada ilustrada

También creamos una portada gráfica con una herramienta de generación de
imágenes independiente de Tripo. Se conserva como material visual del proyecto;
la pantalla del juego utiliza ASCII.

![Portada ilustrada de RUNA: héroe, Coloso y torre central](../assets/runa-cover.png)
