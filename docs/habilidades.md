# Habilidades (L8)

Seis habilidades de tres rangos: tres activas en las teclas fijas `1`, `2` y `3`
y tres pasivas. No hay ranuras ni nada que asignar. Los datos y las cuentas
viven en `lib/skills.js`; lo que hace una activa al pegar, en
`lib/combat-rules.js` (`skillBlow`, `agreedSkills`). `COMBAT_RULES.skills: false`
apaga las activas y la pelea vuelve a ser la de antes (las pasivas siguen en la
ficha, como la armadura).

## Puntos

- Cada nivel despues del primero da un punto: `points(level) = level - 1`. Los
  puntos libres son esos menos lo gastado. El total nunca se guarda.
- El rango 1 se abre en el nivel 1, el 2 en el 5 y el 3 en el 10
  (`RANK_GATE`). Las seis a rango 3 son 18 puntos: el arbol se llena en el
  nivel 19 (el tope es 30).
- Reasignar devuelve todos los puntos por `10 * nivel` de oro, con Sira (RUNA)
  o Theryn (NOX) al lado: la primera `X` dice el costo y la segunda paga.
- Un guardado que trae mas rangos que puntos, o un rango por encima de lo que
  abre su nivel, vuelve a cero sin cobrar (`cleanSkills`, al cargar).
- El guardado 7 (`lib/shop.js`) lleva `skills: { tech, bash, wind, tough,
quick, drink }`, rangos enteros de 0 a 3. La migracion de 6 a 7 lo crea vacio
  (junto con `forge` y `mats`, de la herreria: `docs/forja.md`).

## Activas

La espera se cuenta en golpes propios. La tecnica y el escudo quedan armados y
salen con el proximo golpe del heroe; el aliento cura en el acto.

### Tecla 1: la tecnica del arma

Cambia con el arma en la mano. El rango cuenta para las tres familias.

| Familia                           | Tecnica       | Rango 1 / 2 / 3 | Espera   | Condicion                                                           |
| --------------------------------- | ------------- | --------------- | -------- | ------------------------------------------------------------------- |
| Hoja (`dagger`, `sword`)          | Doble corte   | +1 / +2 / +3    | 3 golpes | El rival herido (`hp < maxHp`).                                     |
| Peso (`spear`, `warhammer`)       | Remate        | +3 / +5 / +7    | 4 golpes | El rival bajo la mitad (`hp * 2 < maxHp`). Ese golpe recarga x1,25. |
| Distancia (`crossbow`, `longbow`) | Tiro apuntado | +2 / +3 / +4    | 4 golpes | El rival herido y a 4 o mas de distancia.                           |

- Nada cae de un golpe: ninguna tecnica suma contra un rival con la vida llena.
- El plan pedia x1,5 de recarga para el remate. Con x1,5 el remate de rango 1
  del martillo pegaba menos por segundo que un golpe comun y las activas no
  acortaban la pelea del nivel 8; x1,25 lo deja apenas por encima
  (`test/progression.test.js`).
- Si la condicion deja de cumplirse antes del golpe, la tecnica sigue armada.

### Tecla 2: golpe de escudo

Pide el escudo puesto. El proximo golpe pega lo de siempre y le suma al rival
+9 / +12 / +15 ticks de recarga (ticks de la pelea del campo). Espera 5 golpes.
El Coloso no se aturde: la tecla lo avisa.

### Tecla 3: segundo aliento

Cura 4 / 7 / 10. Una vez por pelea, y una vez por vida contra el Coloso. Usa el
turno como la pocion (L2) y no gasta pocion. Nunca en el duelo.

## Pasivas

| Pasiva      | Rango 1 / 2 / 3                    | Donde cae                                                                |
| ----------- | ---------------------------------- | ------------------------------------------------------------------------ |
| Piel dura   | +3 / +6 / +9 de vida maxima        | `Player.maxHp`. Llega al duelo en `hp` y `maxHp`.                        |
| Mano rapida | -3 / -6 / -9 % de recarga del arma | `Player.item(id)`, con tope total de 30 %. Llega al duelo en `cooldown`. |
| Buen trago  | la pocion cura +2 / +4 / +6        | `World.drink`. No toca el duelo.                                         |

## Donde se aplica

- **La pelea del campo** (`lib/world.js`): `World.useSkill(id)` arma la tecnica
  o el escudo, o cura con el aliento; `skillHit()` los resuelve en el golpe del
  heroe. El registro anota `{ type: 'skill', by: 'hero', id, amount }` y el
  golpe lleva `skill`.
- **El Coloso** (`lib/game.js` `useBossSkill`): el golpe pega
  `round((1 + atk + bonus) * bossStrikeScale)` menos la defensa. El remate mira
  la vida del jefe. El estado de las habilidades vive en la sesion del jefe y el
  formato `{ spawnId, hp, phase, revision }` no cambia.
- **El duelo, fase 1**: las pasivas viajan en `hp`, `maxHp` y `cooldown`, sin
  cambiar el protocolo. Lo forjado en la herreria viaja igual
  (`docs/forja.md`, el duelo).
- **El duelo, fase 2**: la tecnica y el escudo, con acuerdo.
  - `Runa.duelStats()` anuncia `skills: { tech, bash }` (enteros de 0 a 3) y el
    saneador de `lib/net.js` los recorta. El aliento no viaja.
  - `agreedSkills` las enciende solo si los dos lados las anuncian. Un par viejo
    no las manda y quedan apagadas para los dos; cada uno pelea con sus rangos.
  - El input `{ skill: 'tech' | 'bash' }` va por `Runa.duelInput` y lo ordena
    la autoridad de id menor, como el ataque. Sin acuerdo no hace nada.
  - `DuelCombat` usa la misma tabla (`skillBlow`). El freno del escudo pasa al
    reloj del juego con `gameTicks`: +5 / +6 / +8 ticks.
  - El que desafia pelea con las stats que anuncio en el desafio, asi los dos
    lados ven los mismos rangos.

## Interfaz

| Donde                    | Terminal                                          | Pagina                                                                    |
| ------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------- |
| Aprender y reasignar     | `C` abre la pantalla; Enter aprende, `X` reasigna | El panel de `scripts/tripo-habilidades.js` (la misma `C`, o el boton Hab) |
| Pelea del campo y Coloso | `1`, `2`, `3`; una linea con las tres activas     | Barra con `1`, `2`, `3` en la PC; boton Hab y anillo en el telefono       |
| Duelo                    | `1`, `2`; el pie dice acordadas o apagadas        | La misma barra o anillo y un cartel: acordadas o apagadas                 |

En la pelea en 3D la tecla sale en el proximo turno, como la pocion
(`tripo-combate.mjs` `ACTION_KEYS`, de donde sale `FIGHT_ORDERS`). Los botones
apagados dicen cuanto falta.

## Pruebas

- `test/skills.test.js`: puntos, rangos, reglas, la pelea, el Coloso, la
  pantalla y guardar y cargar.
- `test/progression.test.js`: las metas de balance con habilidades.
  `test/balance.test.js` no cambia.
- `test/duel.test.js` y `test/net.test.js`: la fase 2 desde las dos puntas, un
  par viejo que las apaga, el saneador y un input sin acuerdo que se ignora.
- `node scripts/prueba-arena.mjs --only 5,6`: dos navegadores con las activas
  acordadas y con una pagina que no las anuncia.
