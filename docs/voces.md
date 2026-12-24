# Los monstruos hablan (ElevenLabs)

En la pagina 2.5D cada monstruo dice algo durante la pelea: un globo debajo de
su barra de vida (el del Coloso, sobre el), en el idioma elegido, y su voz generada con ElevenLabs si los audios
estan. Sin audios la pagina funciona igual, solo con los globos.

## Las piezas

| Archivo                         | Que hace                                                                                                                                                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/tripo-voces.mjs`       | Personalidad, pedido de voz y frases (ingles y castellano) de cada monstruo; el que elige que se dice; la validacion del manifiesto. Sin three.js: lo cargan las pruebas en Bare.                    |
| `scripts/tripo-voces-player.js` | En la pagina: el globo HTML del monstruo que habla, la carga perezosa de los mp3 y la reproduccion.                                                                                                  |
| `scripts/generar-voces.mjs`     | En la compu, nunca en la pagina: disena una voz por monstruo y genera un mp3 por frase.                                                                                                              |
| `scripts/voces-efectos.mjs`     | Los efectos de ffmpeg que siguen a Text to Speech (hoy, el zumbido del mosquito): los argumentos de cada pasada, como se mide cada salida y que frases pasan por el efecto. Datos y funciones puras. |
| `assets/voces/`                 | `voces.json` (ids de voz), `manifest.json` y `<monstruo>/<idioma>/<evento>-<n>.mp3`.                                                                                                                 |
| `test/voces.test.js`            | Frases completas y cortas, la espera, sin repetir, el manifiesto y las frases que pasan por el efecto (nunca dos veces).                                                                             |

## Cuando habla

Monstruos: `espectro`, `mosquito`, `golem`, `barbarian_raider`,
`barbarian_thrower`, `barbarian_chief`, `slime`, `skeleton`, `skeleton_knight`,
`skeleton_archer`, `skeleton_elite`, `skeleton_king` y el Coloso (`colossus`).

Capitulo Cero (`lib/chapter-zero/foes.js`): en Hiperborea `lobo_boreal`,
`espectro_de_escarcha` y `centinela_runico`; en Babel `albanil_maldito`, `eco` y
los siete guardianes, uno por piso: `capataz_de_ladrillo`,
`guardiana_del_betun`, `heraldo_de_las_lenguas`, `jardinero_colgante`,
`astrologo_caldeo`, `portero_de_bronce` y `voz_de_todas_las_lenguas`. Sus peleas
son las de la pradera (`chapterZeroPlaces` en
`scripts/chapter-zero/hiperborea-3d.js`), asi que hablan con los mismos eventos
de la columna del campo: `Effects` le pasa a la pagina el `kind` del monstruo,
que es su id. El lobo casi no habla, aulla y grune; el eco repite la ultima
palabra, el portero de bronce retumba de a una palabra y los guardianes van mas
lentos y estables, con el peso de un jefe.

| Evento           | En la pelea del campo (pradera, cripta, campamentos) | Con el Coloso                  |
| ---------------- | ---------------------------------------------------- | ------------------------------ |
| `contact`        | empieza la pelea (`Effects.sync`)                    | `boss.active` se prende        |
| `monster_hits`   | el golpe al heroe (`hero-hit`)                       | baja la vida del heroe         |
| `monster_hurt`   | el golpe al monstruo (`foe-hit`)                     | baja la vida del Coloso        |
| `monster_low`    | el monstruo baja de 30 %, una vez                    | igual                          |
| `player_low`     | el heroe baja de 30 %, una vez                       | igual                          |
| `player_potion`  | la pocion (L2)                                       | sube la vida y baja una pocion |
| `player_guard`   | la guardia (L4)                                      | no hay                         |
| `player_retreat` | la retirada (L5)                                     | no hay                         |
| `monster_death`  | el golpe que lo mata                                 | el golpe que lo tira           |
| `windup_slam`    |                                                      | marca un puno o el colapso     |
| `windup_sweep`   |                                                      | marca la onda o el barrido     |
| `phase_change`   |                                                      | cambia `boss.phase`            |
| `defeated`       |                                                      | unos segundos despues de caer  |

El que elige (`createPicker`) deja hablar a cada monstruo como mucho una vez
cada 3 s, salvo `contact`, `monster_death`, `phase_change` y `defeated`, que
pasan siempre y reemplazan el globo. Los golpes llevan frase solo a veces
(`CHANCE`) y nunca se repite la ultima frase del mismo evento. La pagina acepta
`?voces=N` para fijar la semilla.

## Generar los audios

1. Guardar la clave en `C:\Users\usuario\.config\elevenlabs\.env` (fuera del
   repositorio):

   ```text
   ELEVENLABS_API_KEY=...
   ```

2. Ver cuanto cuesta, sin gastar:

   ```powershell
   node scripts/generar-voces.mjs
   ```

   Cuenta las frases que faltan, las voces por disenar y, con la clave, los
   creditos que quedan. Hoy son 778 frases (unos 19 000 caracteres) y 13 voces
   (unos 2 200 caracteres de muestra): cerca de 21 000 creditos con
   `eleven_multilingual_v2`, que entran en el mes del plan Creator.

3. Generar:

   ```powershell
   node scripts/generar-voces.mjs --yes
   node scripts/generar-voces.mjs --yes --only mosquito,skeleton,colossus
   node scripts/generar-voces.mjs --yes --lang es
   node scripts/generar-voces.mjs --yes --sfx
   ```

   Solo el Capitulo Cero (12 voces nuevas y 348 frases por idioma: unos 8 300
   caracteres en ingles, 9 000 en castellano y 2 000 de muestras), con el formato
   de los mp3 de hoy:

   ```powershell
   $cz = 'lobo_boreal,espectro_de_escarcha,centinela_runico,albanil_maldito,eco,capataz_de_ladrillo,guardiana_del_betun,heraldo_de_las_lenguas,jardinero_colgante,astrologo_caldeo,portero_de_bronce,voz_de_todas_las_lenguas'
   node scripts/generar-voces.mjs --only $cz --format mp3_22050_32
   node scripts/generar-voces.mjs --yes --only $cz --format mp3_22050_32 --lang en
   npx prettier --write assets/voces/manifest.json assets/voces/voces.json
   ```

   - Sin voz en `assets/voces/voces.json`, la disena con
     `POST /v1/text-to-voice/design` (el pedido sale de `voiceDescription`:
     genero, edad, timbre, acento y ritmo) y la guarda en la cuenta con
     `POST /v1/text-to-voice`. Para usar otra voz, poner su `voice_id` a mano en
     `voces.json` antes de generar.
   - Cada frase va por `POST /v1/text-to-speech/{voice_id}` con
     `output_format=mp3_44100_64` y los ajustes de la voz del monstruo
     (`speed`, `stability`).
   - Un mp3 que ya existe no se vuelve a pedir; si el texto de una frase cambio,
     se regenera. Hasta entonces, el manifiesto guarda su entrada con el texto
     viejo, que la pagina no usa. El manifiesto se escribe despues de cada
     monstruo.
   - `--sfx` agrega unos efectos de combate con `POST /v1/sound-generation` en
     `assets/voces/sfx/` (no suenan en la pagina: los que suenan son los de
     `scripts/generar-sfx.mjs`, mas abajo).
   - Otras opciones: `--model`, `--design-model`, `--format` (los mp3 de hoy son
     `mp3_22050_32`), `--env <archivo>` y, si hay frases con efecto,
     `--crudas <carpeta>` (ver mas abajo).

4. `npm run web:build` copia `assets/voces/` al sitio. El visor local
   (`npm run tripo:viewer`) los sirve en `/assets/voces/`.

La clave nunca sale del script: no se imprime, no va al manifiesto ni a la
pagina.

## El zumbido del mosquito (fx)

Voice Design no hizo el zumbido que se le pidio, asi que el mosquito pasa por
ffmpeg despues de Text to Speech. `MONSTERS.mosquito.fx = 'mosquito'` en
`scripts/tripo-voces.mjs` elige el efecto de `scripts/voces-efectos.mjs`:

- La voz sube 6 semitonos (`asetrate` y `atempo`, misma duracion), pierde
  graves, gana nasalidad cerca de 1,3 y 3 kHz y tiene un vibrato leve.
- Un aleteo de 45 Hz en la amplitud (`tremolo`) y, debajo, un zumbido de ala de
  600 Hz hecho con `aevalsrc` (armonicos y un vaiven lento) que baja cuando habla
  (`sidechaincompress`). El efecto de sonido de ElevenLabs que se probo para el
  zumbido quedo descartado: su energia estaba en 5 kHz y subia y bajaba 16 dB.
- Ganancia y `alimiter` sobremuestreado: apunta a 1 LU por debajo del original
  (los originales recortan) con el pico verdadero bajo -1 dBTP. Sale en mp3 mono
  con la tasa y los kbit/s de su original (hoy, 22050 Hz y 32 kbit/s).
- Una frase puede tener su propio efecto en `LINE_FX`. Hoy hay una: "Ow! My
  wings!" (`monster_hurt-1`) va con `mosquito_claro`, el mismo efecto pero con el
  tono subido por `rubberband` sin mover los formantes. Con `asetrate`, aunque
  sea un semitono y medio, Speech to Text oye "Ciao, my wings" o "Chow my
  wings"; asi oye "Ow, my wings!".

Va en dos pasadas (la voz a un wav y despues la mezcla): en una sola, ffmpeg 8
sacaba a veces una mezcla rota. Cada salida se mide (decodifica, sin NaN,
loudness a menos de 2 LU del original, pico de -1 dBTP como mucho, duracion a
menos de 15 %); se corrige el nivel y se repite hasta 8 veces. Con la ganancia ya
en 12 dB y el nivel corto, el techo del limitador sube lo que sobra de pico,
hasta -2,5 dBFS. Si ninguna salida sirve, el script para con un error y el mp3
queda como estaba. Los temporales van a la carpeta temporal del sistema, nunca al
repositorio. Hay `mosquito_suave` y `mosquito_fuerte` para comparar.

Hace falta `ffmpeg` en el PATH. Las frases nuevas de un monstruo con `fx`
necesitan `--crudas <carpeta>`, fuera del repositorio: ahi queda el original de
Text to Speech con las mismas rutas que `assets/voces/` y su texto al lado
(`<archivo>.mp3.txt`), y el manifiesto anota el efecto en la frase
(`"fx": "mosquito"`). Antes de gastar, el script prueba cada efecto con un poco
de silencio; si el efecto falla con una frase ya pagada, su original queda en
`--crudas`. Para los mp3 que ya estaban:

```powershell
node scripts/generar-voces.mjs --fx --crudas C:\Users\usuario\Grantfox\verificacion\voces-mosquito\crudas
node scripts/generar-voces.mjs --yes --fx --crudas C:\Users\usuario\Grantfox\verificacion\voces-mosquito\crudas
npx prettier --write assets/voces/manifest.json
```

`--fx` saca el efecto siempre del original en `--crudas` y solo si su texto
anotado es el de ahora; una frase ya marcada con su efecto se saltea. Una frase
sin original, o con un original sin texto o de otro texto, queda como esta: el
efecto nunca se aplica dos veces. Para cambiar el efecto, cambiar el nombre en
`MONSTERS` (o en `LINE_FX`, para una frase) y correr `--fx` con la misma
carpeta; para rehacer una frase con el mismo efecto, borrar su marca `fx`.
`--tomar-originales` copia a `--crudas`, como originales del texto de ahora, los
mp3 sin marca que no tienen original: solo la primera vez y solo si de verdad no
tienen ningun efecto. Los 29 originales del mosquito, con su texto, estan en esa
carpeta (son los mp3 de Text to Speech de antes del efecto, los mismos que git
tiene en `90f243e`) y tambien en
`C:\Users\usuario\Grantfox\verificacion\voces-mosquito\original\`.

### Se entiende lo que dice

Medido con Speech to Text (Scribe, `scribe_v1`, idioma automatico) el 6 de
noviembre de 2026 sobre los 29 originales y los 29 procesados. Dos medidas por
frase: 1 - WER (palabras cambiadas, faltantes y de mas, sobre las de la frase; un
"bzz" de la frase acepta lo que se oiga) y la parte de las palabras de la frase
que se oye.

| Frases     | 1 - WER | Palabras oidas |
| ---------- | ------- | -------------- |
| Originales | 0,901   | 0,947          |
| Procesadas | 0,900   | 0,923          |

Una frase no pasa si sus palabras oidas bajan mas de 0,30 contra su original.
Las palabras de mas no cuentan: Scribe a veces oye una en el zumbido. Ninguna se
pasa. Las que pierden algo:

- `monster_death-2`, "Tell my thousand kids... bzz.": "Kill my thousand kids.
  Bless" (de 1 a 0,75).
- `player_guard-1`, "I'll find a gap! Bzz!": "I'll find the gap. Please" (de 1 a
  0,75).
- `player_guard-2`, "Shields don't stop the itch!": "Chills don't stop the itch"
  (de 1 a 0,80).
- `player_retreat-2`, "I fly faster! Bzz!": se oyen todas sus palabras, pero en 2
  de 3 corridas Scribe oye una de mas en el zumbido del principio ("Me and I fly
  faster", "Hit me and I fly faster!"). Contandola, 1 - WER baja de 0,67 a 0,33 o
  a 0.

Con `mosquito_claro`, "Ow! My wings!" se oye "Ow, my wings!" en 3 de 3 corridas
(dos con idioma automatico y una con `en`). Scribe no siempre oye lo mismo: en
una corrida anterior, `player_guard-3` ("Peekaboo! Bzz!") volvio vacia; en esta
se oyo "Peekaboo!".

`monster_hits-1` y `monster_death-2` se rehicieron con el techo que sube: quedaron
a 1,3 y 1,6 LU de su original (antes, 1,7 y 1,9) y se oyen igual.
`player_potion-2` tambien llegaba a 1,3 LU, pero entonces Scribe oia "Treat
more" en 3 de 3 corridas; quedo la version anterior, a 2 LU, que se oye "Drink
more".

## En la pagina

- El manifiesto se pide la primera vez que alguien habla; los mp3 de un monstruo
  se bajan al empezar su pelea, de a tres.
- Suena por el mismo contexto de audio de los golpes (`sonido.js`), que se
  destraba con el primer toque; con Opciones > Sonido apagado solo va el globo.
- Mientras habla, los golpes bajan a 45 % (`sound.duck`).
- Un mp3 que tarda mas de 0,9 s (1,6 s para contacto y muerte) ya no suena: el
  globo no espera.
- Si el idioma elegido no tiene el mp3 de una frase (hoy no hay ninguno en
  castellano), suena el de ingles del mismo evento y numero, que dice lo mismo;
  el globo queda en castellano (`audioFor`).
- `runaVoices()` en la consola dice el estado: manifiesto, frases dichas, audios
  oidos y el globo.

## Las voces de la gente

Las 37 personas con las que se puede hablar (RUNA, NOX, el camino real, Hiperborea y Babel)
dicen en ingles todo lo suyo en la caja de dialogo (`scripts/tripo-dialogo.mjs`): 306 frases.
Los datos estan en `scripts/tripo-voces-npc.mjs` y los audios en
`assets/voces-npc/<id>/en/<n>.mp3`. En castellano el texto se lee en castellano y la voz
es la misma, la grabada en ingles: no hay voces en castellano.

- **Lo que dicen** sale del juego: su linea del mapa, las de los aventureros y las respuestas
  de `lib/dialogos.js`. No hay una lista aparte: una frase nueva aparece sola como
  pendiente. Lo que dice el heroe no se graba.
- **Con que voz**: `brief` es un pedido de voz (el generador la disena y guarda su id en
  `voces.json`) y `voice`, el id de una voz ya hecha de ElevenLabs, la de los aventureros y
  Eira. Con `settings` se cambian los ajustes de una.

```sh
node scripts/generar-voces-npc.mjs                    # cuenta letras, no gasta
node scripts/generar-voces-npc.mjs --yes              # graba lo que falta
node scripts/generar-voces-npc.mjs --yes --redo dara  # graba otra vez todo lo de Dara
node scripts/generar-voces-npc.mjs --yes --redo dara/en/3.mp3  # o una sola
```

Que hace con cada frase:

1. La pide con mayusculas y punto final (`aloud`) a `eleven_v4`.
2. Escucha la toma con Speech to Text (`scripts/voces-oido.mjs`). Si antes de la frase hay
   un quejido o una palabra de mas, y despues un silencio, corta ahi (`startOf`): el motor de
   antes lo hace seguido. Si falta o cambia una palabra, el ritmo es raro o hay un ruido,
   pide otra, hasta tres (`--takes`), y se queda con la mejor. Al final lista las que no
   salieron perfectas, para escucharlas.
3. Con ffmpeg le saca el silencio de las puntas y la deja en -17,4 LUFS, mono, 32 kHz y
   48 kbit/s.

Una frase sin cambios no se vuelve a pedir. Una que cambio lleva un mp3 nuevo, con otro
numero, y el viejo se borra: agregar una frase en el medio no mueve las demas. Si una falla,
las otras siguen, y otra corrida pide solo las que faltan. `test/voces-npc.test.js` no deja
que nadie quede mudo.

La pagina pide `manifest.json` cada vez que se carga y pone la version de cada persona (`v`)
en la direccion de sus mp3: los que se graban de nuevo no salen del cache del navegador.

Busca el mp3 por el texto exacto en ingles: primero en `own` (`{ id: { texto: mp3 } }`), lo
que dicen varios, como `BUSY` y `TIRED`; despues en `lines` (`{ texto: mp3 }`), lo que dice
uno solo (`voiceFile`). Sin mp3, el texto va sin voz. `dialogue.say(id, texto)` hace sonar la
voz sin abrir la caja, tambien con la pantalla de texto a la vista, y `dialogue.hush()` la
calla. Con `Enter` el texto se completa y la voz sigue.

La caja recibe por separado lo que muestra y la frase que nombra la voz:
`dialogue.show({ text, voice })`. El juego lleva todo en castellano; la pagina muestra
`tr(frase)`, en el idioma elegido, y pasa como `voice` la frase en ingles,
`voiced(frase)`, que es `juego.translate('en', frase)`: la misma cuenta con la que se grabo
(`english` en `scripts/tripo-voces-npc.mjs`). En ingles las dos son iguales. Sin `voice`, la
caja busca la voz por el texto que muestra. Una frase que no llega a ningun mp3 queda sin
voz, nunca con la de otra.

El texto se escribe al ritmo de la voz: al saber cuanto dura el mp3 de la primera linea, la
caja reparte en ese tiempo las letras que se leen (las del castellano, si ese es el idioma),
un 5 % mas rapido. Una traduccion mas larga que la frase grabada se escribe mas rapido y
termina con la voz igual.

Todo lo que abre una voz pasa por ahi: la charla (`syncTalk`, tambien con la pantalla de
texto a la vista), la linea de quien no conversa o del que atiende un mostrador
(`showNpc`), el recorrido sin partida (`talk`) y lo que dice el companero al contratarse o
irse (`voice` de `createCompanion`). `test/dialogo-voz.test.js` recorre todas las frases
grabadas y revisa que en castellano lleguen al mismo mp3 que en ingles. Tambien lee la
pagina: cada `dialogue.show` y cada `dialogue.say` tiene que llevar la frase en ingles, asi
una caja nueva no deja muda a nadie en castellano. Al cambiar de idioma con una charla
abierta, el texto se escribe de nuevo y la voz empieza otra vez.

### Dos cuentas

Desde el 2026-12-23 el proyecto usa la cuenta grande de ElevenLabs. Su clave esta en el
`.env` de la raiz, que Git ignora; lo escribe `npx -y @elevenlabs/cli@latest onboard init`.
`scripts/elevenlabs-clave.mjs` dice el orden en que se busca, tambien desde otro worktree.

- Las voces disenadas en la cuenta de antes se pasaron con una copia (Instant Voice Clone)
  de sus propias muestras. A tres de esas copias, Aldren, Theryn y Nym, ElevenLabs les pide
  una verificacion que solo puede hacer una persona hablando. Por eso llevan `old`: usan su
  voz original, en la cuenta de antes (`~/.config/elevenlabs/.env`, 10 000 creditos por
  mes) y con el motor de antes.
- Las voces de los monstruos (`assets/voces/voces.json`) tambien son de la cuenta de antes:
  `generar-voces.mjs` sigue leyendo esa clave.
- La clave del `.env` graba, pero no puede guardar voces nuevas: le falta el permiso
  `voices_write`. Para disenar otra hay que darselo en elevenlabs.io > Developers > API
  keys, o crearla con `elevenlabs text-to-voice create` y anotar su id en `voces.json`.

## Efectos de sonido (Sound Effects)

Los golpes, la guardia, los pasos, el viento y dos sonidos de la interfaz son
mp3 de ElevenLabs (`POST /v1/sound-generation`, modelo
`eleven_text_to_sound_v3`, `prompt_influence` 0,5, `mp3_44100_128`). Los
pedidos estan en `SFX` de `scripts/tripo-sonido.mjs`; los genera
`scripts/generar-sfx.mjs` y quedan en `assets/sfx/` con su `manifest.json`.

```sh
node scripts/generar-sfx.mjs                      # cuenta y estima, no gasta
node scripts/generar-sfx.mjs --yes --budget 900   # genera lo que falta, con tope
```

El script dice los creditos antes y despues, no reintenta un pedido que falla
(cada intento se cobra) y no vuelve a pedir un mp3 que ya existe. Los cuatro
pasos se normalizaron despues con ffmpeg a un pico de -4 dB (llegaron entre
-8 y -18 dB), y el 2026-12-22 los demas se recortaron y nivelaron con `--tune`
(mas abajo). Hace falta ffmpeg en el PATH: sin el no se pide nada.

Generados el 2026-12-08: 14 efectos, 19,2 s en total. La cuenta paso de 7051 a
6946 creditos: 105 en total (unos 5,5 por segundo; la documentacion dice hasta
40 por segundo, que es lo que estima el script). Lo de cada uno es la parte
proporcional a sus segundos.

| id             | Reemplaza    | Pedido                                                                                                 | Segundos | Creditos (aprox.) |
| -------------- | ------------ | ------------------------------------------------------------------------------------------------------ | -------- | ----------------- |
| `swing`        | `whiff`      | Fast sword swoosh cutting through the air, short clean whoosh, fantasy game                            | 0,6      | 3                 |
| `hit_blade`    | `hit`        | Sword striking a monster, short punchy thud with a light slash, stylized fantasy game impact, not gory | 0,6      | 3                 |
| `hit_blunt`    | `hit`        | Heavy weapon smacking a creature, short dull punch impact, stylized fantasy game                       | 0,6      | 3                 |
| `block`        | `block`      | Sword hitting a wooden shield with an iron rim, short solid clank                                      | 0,6      | 3                 |
| `growl`        | `growl`      | Short angry growl of a fantasy monster before it attacks, stylized creature snarl                      | 1        | 5                 |
| `hurt`         | `hurt`       | Young male warrior short pained grunt when struck, no words                                            | 0,6      | 3                 |
| `kill`         | `kill`       | Monster defeated, short dying groan fading into a soft magical poof                                    | 1,2      | 7                 |
| `step_stone_1` | `step_stone` | One single footstep of a leather boot on stone pavement, dry and close                                 | 0,5      | 3                 |
| `step_stone_2` | `step_stone` | One single soft footstep of a leather boot on cobblestone, slight scuff                                | 0,5      | 3                 |
| `step_earth_1` | `step_earth` | One single footstep of a leather boot on a dry dirt path, soft crunch                                  | 0,5      | 3                 |
| `step_earth_2` | `step_earth` | One single footstep of a boot on grassy earth, muffled soft thud                                       | 0,5      | 3                 |
| `wind`         | (fondo)      | Gentle wind blowing over an open plain, soft steady breeze with occasional light gusts, calm ambience  | 10, loop | 55                |
| `levelup`      | `levelup`    | Fantasy level up chime, bright magical shimmer rising, short and rewarding                             | 1,5      | 8                 |
| `coin`         | `coin`       | A few gold coins picked up, short bright jingle                                                        | 0,5      | 3                 |

### Un sonido para cada arma

Generados el 2026-12-22: 21 efectos mas. `for` en `SFX` dice para que arma es cada uno,
o contra que material (`MATERIALS`: el golem, el Coloso y el centinela son de piedra;
los esqueletos, de hueso). El material le gana al arma.

| id               | Suena      | Para           | Pedido                                                                                               | Segundos |
| ---------------- | ---------- | -------------- | ---------------------------------------------------------------------------------------------------- | -------- |
| `swing_sword_2`  | al tirar   | espada         | Steel sword slash through the air, sharp airy swish with a faint metallic ring, short                | 0,6      |
| `swing_dagger`   | al tirar   | daga           | Loud fast knife swipe through the air, sharp short swish, close microphone, game sound effect        | 0,5      |
| `swing_spear`    | al tirar   | lanza          | Loud fast spear thrust, deep tight whoosh of a long wooden pole, close microphone, game sound effect | 0,5      |
| `swing_hammer`   | al tirar   | martillo       | Huge war hammer swinging down, slow heavy low whoosh of displaced air, no impact                     | 0,8      |
| `swing_fist`     | al tirar   | manos          | Fast punch through the air, short soft swish of a sleeve, no impact                                  | 0,5      |
| `shoot_longbow`  | al tirar   | arco           | Bow shot, loud twang of the string and a fast arrow whoosh right away, game sound effect             | 0,6      |
| `shoot_crossbow` | al tirar   | ballesta       | Crossbow shot, loud wooden snap of the string and a fast bolt whoosh right away, game sound effect   | 0,6      |
| `cast_staff`     | al tirar   | baculo         | Magic staff casting a small arcane bolt, short bright whoosh with a sparkle, fantasy game            | 0,8      |
| `hit_blade_2`    | al pegar   | espada, daga   | Sword cutting into a leather hide, short crisp slash with a dull thump, stylized, not gory           | 0,6      |
| `hit_spear`      | al pegar   | lanza          | Spear tip stabbing a creature, short sharp puncture with a dull thump, stylized, not gory            | 0,6      |
| `hit_hammer`     | al pegar   | martillo       | War hammer crushing impact on a creature, deep heavy thud with a short crunch, big weight            | 0,8      |
| `hit_fist`       | al pegar   | manos          | Bare fist punch landing on a body, short tight smack, stylized fighting game                         | 0,5      |
| `hit_arrow`      | al pegar   | arco, ballesta | Arrow hitting a body, loud punchy thunk with a short wooden vibration, game sound effect             | 0,6      |
| `hit_magic`      | al pegar   | baculo         | Magic bolt exploding on impact, loud punchy arcane burst with sparks, game sound effect              | 0,7      |
| `hit_stone_1`    | al pegar   | piedra         | Sword hitting a rock golem, loud hard stone clank with rubble falling, game sound effect             | 0,7      |
| `hit_stone_2`    | al pegar   | piedra         | Heavy hit breaking rock, loud punchy stone crack with debris, game sound effect                      | 0,7      |
| `hit_bone_1`     | al pegar   | hueso          | Weapon smashing a skeleton, loud dry bone crunch and rattle, game sound effect                       | 0,6      |
| `hit_bone_2`     | al pegar   | hueso          | Hard hit on bones, loud hollow wooden crack with bones clattering, game sound effect                 | 0,6      |
| `block_2`        | al parar   | cualquiera     | Weapon parried by a metal shield, short bright ringing clang                                         | 0,6      |
| `hurt_2`         | al recibir | cualquiera     | Young man grunting in pain when hit, one loud short "ugh", game character voice                      | 0,6      |
| `hurt_3`         | al recibir | cualquiera     | Young man taking a punch, one loud short "oof", game character voice                                 | 0,6      |

La primera tanda (21 pedidos) no desconto nada de la cuenta. Doce llegaron casi mudos o
muy cortos: se pidieron tres tomas de cada uno con otro pedido y quedo la mejor. Esas 36
costaron 71 creditos (de 6946 a 6875).

El script recorta y nivela cada mp3 con ffmpeg (`tune`): saca el silencio de adelante,
que haria sonar el golpe tarde, y empareja el volumen. `--tune swing,hurt` lo repite con
los que ya estan; se paso tambien por los de la primera tanda, que traian hasta 0,2 s de
silencio.

En la pagina (`sonido.js`):

- El manifiesto y los mp3 comunes se bajan despues del primer toque o tecla (unos
  10 KB cada uno); los de un arma, cuando el heroe la lleva (`equip`), y los de piedra
  y hueso, con el primer golpe contra uno. El viento, recien en el primer mapa al aire libre
  (`ambienceFor`: todo menos el titulo, las criptas y el castillo).
- Cada sonido toca su mp3 si ya cargo; si no esta, no cargo o no decodifica,
  suena la receta sintetizada de siempre. Con Opciones > Sonido apagado no suena
  nada, tampoco el viento.
- Cada vez el tono se corre al azar hasta un 6 % (`PITCH_JITTER`) y, con dos mp3
  para el mismo sonido, no repite el anterior. Los golpes fuertes suenan un poco
  mas graves.
- Los pasos siguen lo caminado (`createStepper`): uno por zancada, y la zancada
  crece con la velocidad (unos 2 pasos por segundo al caminar, 3,5 al correr).
  Tierra en la pradera y los campamentos, piedra en el resto.
- `cue(kind, fuerza, { weapon, on, gain })`: con que se pega, a quien y cuanto se
  oye. Con `gain` menor que 1 (la pelea de un aventurero, el tajo del rival) no vibra.
- La guardia que para un golpe suena a escudo (`block`); el monstruo que ataca
  grune (`growl`, uno cada 0,9 s como mucho); subir de nivel y juntar oro tienen
  su sonido.
- `runaSound()` en la consola dice el estado: si cargaron los mp3, cuantos
  sonaron y el fondo que suena.
