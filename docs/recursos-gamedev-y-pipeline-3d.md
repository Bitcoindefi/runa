# Recursos de gamedev y pipeline 3D para RUNA

Guía de recursos gratuitos y repositorios open source útiles para crear
contenido nuevo en RUNA: features del juego ASCII, assets 3D generados con
Tripo, audio, interfaz y accesibilidad. Cada entrada explica **qué es** y
**cómo se aplica concretamente en RUNA** (RPG ASCII en terminal sobre Bare, con
build web y una tubería Tripo → GLB → ASCII / Blender → glTF).

Las dos listas provienen de estos hilos de X; se acreditan como fuente:

- **Fuente 1 — [@theozguratillay](https://x.com/theozguratillay/status/2134227253055684950)**:
  20 sitios gratuitos para desarrollo de juegos.
- **Fuente 2 — [@0xKense1](https://x.com/0xKense1/status/2134300535754805653)**:
  13 repositorios open source para la tubería 3D (Claude + Blender + glTF).

> Antes de usar cualquier recurso, revisá su licencia. RUNA es Apache-2.0 y
> versiona arte y audio propios o compatibles; no incorpores assets sin crédito
> ni con licencias incompatibles. Mirá la **Checklist** al final.

---

## Fuente 1 — 20 sitios gratuitos para desarrollo de juegos

### 1. Game-icons.net — https://game-icons.net

Más de 4.000 iconos de juego gratuitos con licencia CC-BY (requiere crédito).

**En RUNA:** referencia de silueta al diseñar objetos, habilidades y estados.
Antes de pedir un modelo a Tripo o dibujar un sprite ASCII (`lib/sprites.js`),
mirá acá la forma reconocible de un yelmo, una daga o una poción y adaptala a la
grilla. Los iconos sirven de guía de legibilidad, no se incrustan tal cual:
nuestro arte vive en ASCII. Si usás un icono como base de un prompt, dejá el
crédito CC-BY en el documento del asset.

### 2. Red Blob Games — https://redblobgames.com

Guías interactivas de pathfinding, grillas hexagonales y mapas procedurales.

**En RUNA:** base teórica para el movimiento por los mapas de `lib/map.js`,
`lib/field.js` y `lib/dungeon.js`. Si agregás patrullas más inteligentes,
rutas de NPC o un enemigo que persiga al jugador, acá están A\*, BFS y
line-of-sight explicados sobre grillas cuadradas (las nuestras). El helper de
interpolación `lib/easing.js` complementa estos cálculos para suavizar la cámara
desplazable.

### 3. Game UI Database — https://gameuidatabase.com

Miles de pantallas de UI/HUD/menús/inventarios de juegos reales, filtrables.

**En RUNA:** referencia de layout para la ficha lateral, el inventario (`I`),
las tiendas y los rankings. Antes de rediseñar una pantalla en `lib/render.js`,
buscá cómo juegos reales ordenan equipo, stats y acciones, y traducí esa
jerarquía a columnas ASCII. Útil sobre todo para el inventario de cinco ranuras
y la pantalla de wallet (`docs/wallet.md`).

### 4. Shadertoy — https://shadertoy.com

Miles de shaders con código fuente.

**En RUNA:** aplica al **build web** (`scripts/build-web.js`) y a los visores
3D (`scripts/tripo-viewer.js`, `scripts/tripo-heroe.html`), donde sí hay WebGL.
Sirve para fondos, transiciones o efectos de portada en la versión navegador.
El juego en terminal no usa GPU, así que no aplica al render ASCII.

### 5. Game Accessibility Guidelines — https://gameaccessibilityguidelines.com

Guía punto por punto de accesibilidad para juegos.

**En RUNA:** fuente directa del módulo `lib/preferences.js`, que respeta
`NO_COLOR` (color) y `RUNA_REDUCED_MOTION` / `REDUCED_MOTION` (movimiento
reducido). Al agregar animaciones nuevas, pasá la preferencia `reduced` a
`tween()` de `lib/easing.js` para que puedan desactivarse. Otras pautas
aplicables: controles remapeables, no depender solo del color para transmitir
información y texto legible en la terminal mínima de 64×16.

### 6. Easings.net — https://easings.net

Curvas de animación (easing) que mejoran el game feel (juice).

**En RUNA:** fuente directa de `lib/easing.js`. Las fórmulas de easings.net están
implementadas ahí (`EASINGS`) y se usan con `ease(nombre, t)` o
`tween({ from, to, elapsed, duration, easing })` para suavizar la cámara, las
barras de carga del combate (`docs/combate.md`) o los avisos del Coloso sin
duplicar matemática de tiempo en cada módulo.

### 7. Tiled (mapeditor.org) — https://mapeditor.org

Editor de niveles 2D open source.

**En RUNA:** herramienta opcional para prototipar la distribución de un mapa
antes de escribirlo como filas de texto en `lib/map.js` / `lib/nox.js`. Diseñás
la planta en Tiled, la usás como boceto y la transcribís a la grilla ASCII. No
es dependencia de runtime; es papel cuadriculado digital.

### 8. Lospec — https://lospec.com

Paletas y herramientas de pixel art.

**En RUNA:** fuente de paletas para el **color ANSI** del render y para las
capturas reproducibles (`scripts/readme-screens.js`). Elegí paletas limitadas y
coherentes por reino (RUNA vs NOX, ver `docs/nox-design.md`) y mapeálas a los
colores de terminal. Recordá que `lib/preferences.js` puede apagar el color con
`NO_COLOR`: la información no debe depender solo de la paleta.

### 9. Game Developer — https://gamedeveloper.com

Postmortems de desarrolladores sobre éxitos y fracasos.

**En RUNA:** lectura de diseño para decisiones de alcance y de features. Útil al
planear el roadmap (`docs/roadmap.md`) y el modo historia (`docs/story.md`).

### 10. sfxr.me — https://sfxr.me

Generador de efectos de sonido retro en un clic (salto, moneda, explosión).

**En RUNA:** camino rápido para prototipar SFX antes o en vez de generarlos con
el pipeline de audio existente (`scripts/generar-sfx.mjs`, `docs/voces.md`).
Golpes, compra de oro, subir de nivel, abrir puerta: generás el WAV retro y lo
integrás por los mismos canales que ya usa el build web. Verificá que el volumen
quede por debajo de las voces (ver `test/musica.test.js`).

### 11. BeepBox — https://beepbox.co

Música chiptune en el navegador, sin instalación.

**En RUNA:** alternativa ligera para bocetar las pistas por mapa que describe
`scripts/tripo-musica-pistas.mjs` (ciudad, NOX, cripta, Coloso, coliseo, título).
Exportás el loop y lo enganchás al sistema de música del build web.

### 12. Freesound — https://freesound.org

Biblioteca de efectos de sonido (revisar licencia archivo por archivo).

**En RUNA:** banco de ambientes y golpes concretos (fuego de la arena volcánica,
fuente de la plaza, taberna). **Cada archivo tiene su propia licencia**: anotá
autor y licencia de cada sonido que incorpores y respetá la atribución.

### 13. Google Fonts — https://fonts.google.com

Tipografías de licencia abierta utilizables en juegos.

**En RUNA:** para el **build web** y los visores HTML. Elegí una tipografía
monoespaciada abierta para que el arte ASCII conserve su grilla en el navegador;
una fuente proporcional rompería la alineación del mapa.

### 14. GDC Vault (free) — https://gdcvault.com/free

Archivo gratuito de charlas de GDC.

**En RUNA:** formación en diseño, combate y narrativa. Buen material al ajustar
las reglas verificables de combate (`lib/combat-rules.js`, `docs/combate.md`) o
el diseño de mazmorra (`docs/dungeon-design.md`).

### 15. itch.io jams — https://itch.io/jams

Game jams semanales para practicar y terminar juegos.

**En RUNA:** contexto para publicar builds con Pear o la versión web y recibir
feedback. Las jams imponen alcance acotado, útil para probar una feature aislada.

### 16. SteamDB — https://steamdb.info

Historial de jugadores y precios en Steam.

**En RUNA:** investigación de mercado si en algún momento se distribuye fuera de
Pear/itch. No afecta el código.

### 17. Gamalytic — https://gamalytic.com

Estimaciones de ventas en Steam.

**En RUNA:** igual que SteamDB, material de contexto comercial, no técnico.

### 18. How To Market A Game — https://howtomarketagame.com

Referencia de marketing indie.

**En RUNA:** guía para la comunicación del proyecto (README, demo del hackathon,
capturas). Ayuda a decidir qué mostrar en los videos de `docs/demo/`.

### 19. Game Programming Patterns — https://gameprogrammingpatterns.com

Libro gratuito online de arquitectura y patrones de código para juegos.

**En RUNA:** referencia directa de arquitectura. RUNA ya trata enemigos, objetos
y mapas como **datos** (patrón Type Object / data-driven, ver la tabla de
Arquitectura del README y `lib/content.js`). Otros patrones aplicables: Game
Loop (reloj de `lib/game.js`), Update Method (patrullas de `lib/field.js`),
State (menús y transiciones) y Component. El nuevo `lib/easing.js` sigue el
espíritu del capítulo de interpolación: lógica de tiempo reutilizable y pura.

### 20. The Book of Shaders — https://thebookofshaders.com

Libro gratuito para aprender shaders desde cero.

**En RUNA:** formación para los efectos del build web y los visores, en el mismo
dominio que Shadertoy. No aplica al render de terminal.

---

## Fuente 2 — 13 repositorios open source para el pipeline 3D

Estos repos cubren la tubería **texto/prompt → modelo 3D → GLB/glTF → ASCII**
que RUNA ya ejecuta offline (`scripts/tripo-generate.js`,
`scripts/glb-to-ascii.py`, `scripts/glb-ligero.js`; ver
`docs/tripo-integration.md` y `docs/ascii-turntable.md`). Son herramientas de
**autoría previa**: corren fuera del repo y producen los JSON de cuadros ASCII
que sí se versionan. No agregan dependencias al runtime del juego.

### 1. Blender MCP — https://github.com/ahujasid/mcp-for-blender

Claude opera dentro de Blender para modelar, posar y renderizar.

**En RUNA:** deja que un agente limpie o reencuadre un GLB de Tripo antes de
`scripts/glb-to-ascii.py`: centrar el modelo, orientarlo (complementa
`scripts/glb-orient.js`) y fijar la cámara de los 24 ángulos para que el
turntable ASCII salga parejo.

### 2. PyMeshLab — https://github.com/cnr-isti-vclab/PyMeshLab

Une cientos de piezas sueltas en una malla limpia, con Python.

**En RUNA:** preprocesado de GLB de Tripo que vienen fragmentados. Una malla
unificada proyecta triángulos más limpios en el conversor ASCII (menos huecos de
profundidad), mejorando la legibilidad del héroe, el yelmo o el Coloso.

### 3. MeshLib — https://github.com/MeshInspector/MeshLib

Reparación rápida, booleanas y remeshing de modelos con agujeros o solapamientos.

**En RUNA:** arregla geometría generada que tiene agujeros antes de convertirla.
El README documenta que el **paisaje del reino** quedó poco legible en ASCII;
un remeshing/reparación previa es justo la clase de paso que podría recuperar un
modelo así.

### 4. UniRig — https://github.com/VAST-AI-Research/UniRig

Modelo de IA para rigging automático de esqueleto en personajes 3D.

**En RUNA:** habilitador de un futuro paso de **animación** del héroe y los
enemigos. Hoy el movimiento es rotación de vistas precalculadas (el README
aclara que no hay rig). Un rig automático permitiría poses/ciclos que luego se
hornean a cuadros ASCII, sin cambiar el render del juego.

### 5. MakeHuman — https://github.com/makehumancommunity/makehuman

Cuerpos humanos base gratuitos para personajes y equipamiento.

**En RUNA:** base anatómica para nuevos personajes humanos (NPC, variantes del
héroe) antes de vestirlos y hornearlos a ASCII. Da proporciones consistentes
entre personajes.

### 6. Spring Bones — https://github.com/artellblender/springbones

Huesos con inercia y rebote para capas, telas, cabello y accesorios.

**En RUNA:** da vida secundaria (capas, penachos, cadenas) a un personaje
riggeado antes de capturar los ángulos. Combina bien con UniRig para el
turntable.

### 7. Ucupaint — https://github.com/ucupumar/ucupaint

Pintura y apilado de capas de texturas dentro de Blender.

**En RUNA:** aunque `glb-to-ascii.py` no muestrea texturas (usa forma e
iluminación), un buen contraste de materiales mejora el sombreado que se traduce
a la escala `.:-=+*#%@`. Útil para que el relieve del modelo se lea en ASCII.

### 8. Mantaflow — https://github.com/tum-pbs/mantaflow

Simulador de humo y fuego integrado en Blender.

**En RUNA:** material de referencia para efectos como la lava y el humo de la
arena volcánica del Coloso (`lib/boss-zone.js`). Una simulación horneada a
cuadros puede volverse una animación ASCII de fondo.

### 9. OpenVDB — https://github.com/AcademySoftwareFoundation/openvdb

Formato volumétrico para humo/fuego compatible con Blender, Houdini y Unreal.

**En RUNA:** formato de intercambio para los volúmenes de Mantaflow antes de
renderizarlos y convertirlos. Mismo caso de uso: efectos de la arena volcánica.

### 10. geonodes — https://github.com/al1brn/geonodes

Geometry Nodes de Blender escritos en Python (p. ej. rayos procedurales).

**En RUNA:** genera por código geometría procedural (rayos, grietas, runas del
Coloso) reproducible y versionable como script, en línea con el espíritu
data-driven del proyecto. La salida se hornea a cuadros ASCII.

### 11. Cycles — https://github.com/blender/cycles

Motor path tracer en GPU de Blender.

**En RUNA:** render de iluminación de alta calidad de los 24 ángulos. Como
`glb-to-ascii.py` convierte **luz** en caracteres, una iluminación limpia de
Cycles mejora directamente el contraste del ASCII resultante.

### 12. FFmpeg — https://github.com/FFmpeg/FFmpeg

Convierte carpetas de frames renderizados en video 4K, trailers o previews.

**En RUNA:** arma los videos de demo (`docs/demo/*.mp4`) a partir de los cuadros
capturados por `scripts/readme-screens.js` / `scripts/demo-walkthrough.js`, y
produce trailers y previews. Ya es la herramienta natural para empaquetar la
demo del hackathon de Tripo.

### 13. glTF Blender IO — https://github.com/KhronosGroup/glTF-Blender-IO

Exporta modelos/personajes con rig y animaciones a glTF/GLB para Three.js,
Godot y Unreal.

**En RUNA:** exportador estándar que cierra el círculo del pipeline. Un GLB
limpio y bien exportado es lo que consumen tanto `scripts/glb-to-ascii.py` (para
los cuadros ASCII del juego) como los visores web (Three.js en
`scripts/tripo-viewer.js`).

---

## Cómo encaja con la tubería actual de RUNA

```text
Prompt de texto
  -> Tripo (scripts/tripo-generate.js): modelo + textura + PBR -> GLB
  -> limpieza 3D (opcional): Blender MCP / PyMeshLab / MeshLib / glTF Blender IO
  -> iluminacion y 24 angulos: Cycles
  -> conversion offline: scripts/glb-to-ascii.py (forma + luz -> ASCII)
  -> JSON de cuadros versionado (assets/ascii)
  -> reloj del juego (lib/game.js) + lib/easing.js -> animacion en terminal
  -> demo: FFmpeg empaqueta los cuadros capturados en video
```

Los recursos de audio (sfxr.me, BeepBox, Freesound) alimentan los scripts de
sonido existentes (`scripts/generar-sfx.mjs`, `scripts/generar-musica.mjs`,
`docs/voces.md`) y el build web. Los de UI y accesibilidad (Game UI Database,
easings.net, Game Accessibility Guidelines) alimentan `lib/render.js`,
`lib/easing.js` y `lib/preferences.js`.

---

## Checklist al crear contenido nuevo para RUNA

Antes de abrir un PR con una feature, un asset 3D, audio o una pantalla nueva:

**Licencias y crédito**

- [ ] Toda imagen, icono, fuente, sonido o música tiene licencia compatible con
      Apache-2.0 y su crédito anotado (CC-BY de game-icons.net, licencia por
      archivo de Freesound, etc.).
- [ ] No se versionan GLB ni binarios pesados: solo los JSON/ASCII derivados
      (ver `.gitignore` y `docs/tripo-integration.md`). Nada de
      `contracts/target`, cachés ni dependencias compiladas.

**Assets 3D (pipeline Tripo → ASCII)**

- [ ] El modelo se generó/limpió **fuera del repo** y se convirtió con
      `scripts/glb-to-ascii.py`; los cuadros quedan en `assets/ascii`.
- [ ] El modelo está centrado y orientado (los 24 ángulos giran parejo).
- [ ] La silueta se lee en ASCII incluso en el tamaño chico; si no, se reencuadra
      o se descarta (como el paisaje del reino).

**Interfaz y animación**

- [ ] Las transiciones usan `lib/easing.js` (`ease`/`tween`) en vez de matemática
      de tiempo suelta.
- [ ] Toda animación acepta movimiento reducido: se pasa `reduced` desde
      `readPreferences()` de `lib/preferences.js`.
- [ ] La información no depende solo del color (se respeta `NO_COLOR`).
- [ ] La pantalla sigue siendo legible en la terminal mínima de **64×16**.

**Audio**

- [ ] Los SFX quedan por debajo del volumen de las voces y la música aún más
      abajo cuando alguien habla (ver `test/musica.test.js`).

**Verificación obligatoria** (idéntica a `CLAUDE.md`)

- [ ] `npm test`, `npm run lint` y `git diff --check` pasan en limpio.
- [ ] Si el número de pruebas/aserciones cambia, el PR explica por qué.
- [ ] Si tocaste el recorrido de duelos/Coliseo o el jefe mundial, probaste el
      flujo completo (aceptar desafío, entrar, combatir, finalizar y regresar).

---

### Créditos de las fuentes

- Lista de 20 sitios: [@theozguratillay](https://x.com/theozguratillay/status/2134227253055684950).
- Lista de 13 repos: [@0xKense1](https://x.com/0xKense1/status/2134300535754805653).
