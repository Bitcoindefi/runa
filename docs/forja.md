# La herreria

Mejorar de +1 a +5, templar y desguazar, con materiales fijos que dejan los
monstruos. Los datos y las cuentas viven en `lib/forge.js`, puros como
`lib/skills.js`. La ficha (`lib/shop.js` `Player`) guarda lo forjado en
`forge` y los materiales en `mats`; los stats de un item forjado nunca se
guardan: `Player.item(id)` los calcula desde `content.js` cada vez, junto con
mano rapida (L8). Es el unico lugar que resuelve un item: la pelea del campo,
la cripta, los campamentos, el Coloso, el duelo y las pantallas lo leen de ahi.

## Tres reglas de balance

1. **La mejora acelera y no agranda el golpe.** Cada + baja la recarga del
   arma un 5 %, sumado a mano rapida y con el mismo tope total de 30 %
   (`QUICK_CAP`). Una armadura, un escudo, un casco o unas botas mejorados dan
   vida maxima (`ARMOR_HP`: pecho y escudo +2 por cada +, casco y botas +1),
   nunca defensa.
2. **Nada cae de un golpe.** Ningun golpe forjado pasa de `maxHit()`, la vida
   mas chica de un monstruo menos uno (hoy el slime: 9, asi que 8). Sale de
   `content.js`, no de un numero escrito aparte. Por eso el martillo (8) no se
   templa pesado.
3. **Los temples cambian el estilo.** Uno por arma:

| Temple | Golpe | Recarga                         | Alcance                            | Dano por segundo             |
| ------ | ----- | ------------------------------- | ---------------------------------- | ---------------------------- |
| rapida | -1    | en proporcion (x golpe-1/golpe) | igual                              | igual, salvo redondeo (<2 %) |
| pesada | +1    | en proporcion (x golpe+1/golpe) | igual                              | igual, salvo redondeo (<2 %) |
| larga  | igual | +10 %                           | +1 cuerpo a cuerpo, +2 a distancia | cambia 10 % por alcance      |

El temple se aplica antes que el %: primero cambia el estilo, despues acelera.
Solo las armas se templan. `test/forja.test.js` recorre cada arma, cada +,
cada temple y cada rango de mano rapida y comprueba las tres reglas.

## Mejoras

| Mejora | Oro | Materiales         | Nivel | Herrero       |
| ------ | --- | ------------------ | ----- | ------------- |
| +1     | 20  | 3 hueso            | 1     | Sira o Theryn |
| +2     | 40  | 3 hueso, 2 hierro  | 3     | Sira o Theryn |
| +3     | 70  | 4 hierro, 2 acero  | 5     | Sira o Theryn |
| +4     | 110 | 3 acero, 2 runa    | 7     | Theryn (NOX)  |
| +5     | 160 | 3 runa, 1 esquirla | 9     | Theryn (NOX)  |

El exito es seguro. Sira, en la ciudad de RUNA, llega a +3 (`tier: 3` en
`lib/map.js`); Theryn, en NOX, a +5. La puerta de la forja umbria de NOX sigue
siendo la tienda de armas. Templar cuesta 30 de oro y 2 hierro; volver a "sin
temple" es gratis.

## Materiales

Cinco, con tope de 99 cada uno (`MATERIALS`, `MATERIAL_CAP`). Cada monstruo
deja una cantidad fija (`mats` en `content.js`), como el xp: juntar lo de una
mejora se puede contar.

| Material           | De donde sale                                                |
| ------------------ | ------------------------------------------------------------ |
| hueso              | esqueletos de la cripta (esqueleto, caballero, arquero)      |
| hierro             | golem (2), caballero y arquero esqueleto, esqueleto de elite |
| acero barbaro      | barbaros (1, el caudillo 3) y +2 al limpiar un campamento    |
| runa de cripta     | esqueleto de elite (1), rey esqueleto (3), espectro (1)      |
| esquirla de Coloso | +1 al derribar al Coloso                                     |

El mosquito y el slime no dejan nada. El Coloso cae una vez por partida, asi
que hay una sola esquirla y un solo +5 por partida. Los premios de evento
estan en `EVENT_MATS` y los reparte `lib/game.js` (`barbarian-exit` limpio y
`boss-win`). El registro dice lo que entro: "materiales: +1 hueso".

## Desguazar

Con el item fuera del cuerpo (en la mochila o el deposito) y si no es la
ultima arma. Paga lo mismo que la tienda (`sellRate` del precio) y devuelve la
mitad, para abajo, de los materiales gastados en el segun lo que tiene hoy
(`spentOn`). El item se va y lo forjado con el; venderlo en una tienda tambien
borra lo forjado, y comprarlo de nuevo lo trae a +0. La primera X (o Enter)
avisa lo que devuelve y la segunda desguaza.

## El duelo

Lo forjado cuenta en el duelo, como las pasivas de la fase 1
(`docs/habilidades.md`): viaja ya hecho numeros en el bloque de stats que
mandan el desafio y la aceptacion (`hp`, `maxHp`, `atk`, `reach`, `cooldown`).
`DuelCombat` pelea con esos numeros en los dos pares, asi que el resultado es
el mismo en los dos y un par viejo tambien pelea con ellos: no hace falta un
acuerdo como el de las activas, porque no hay ninguna regla nueva que
ejecutar.

Ademas, `Runa.duelStats()` anuncia `forge: { [id]: { plus, temper } }` de los
items anunciados, solo para mostrarlo: el que recibe el desafio lee "Ada llega
al duelo con espada +3 rapida" antes de aceptar, y la pagina lo tiene en
`invite.gear`. El saneador de `lib/net.js` lo recorta a los items anunciados,
a +0..+5 y a los temples conocidos; un par viejo no lo manda y no pasa nada.
Si algun dia los stats se recalculan desde los ids (F0b en
`docs/multijugador.md`), esta entrada es lo que falta para hacerlo.

## Guardado

El guardado 7 (todavia no publicado: la pagina publica esta en 5) lleva
`forge: { [id]: { plus, temper } }` y `mats: { bone, iron, steel, rune, shard }`.
La migracion de 6 a 7 los crea vacios, y un guardado 5 pasa por 6 y llega igual.
Al cargar, `cleanForge` borra lo forjado de un item que ya no se tiene, recorta
el + a 0..5 y descarta un temple que no vale para ese item; `cleanMats` deja
enteros de 0 a 99.

## Interfaz

| Donde    | Terminal                                                        | Pagina                                                                                 |
| -------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Abrir    | E al lado de Sira o Theryn                                      | El boton Forja (martillo) en el telefono; E en la PC                                   |
| Pestanas | izq/der: mejorar, templar, desguazar; arriba/abajo el item      | El pad hace lo mismo; la pantalla es la de texto del juego (overlay `smithy`)          |
| Hacer    | Enter mejora o templa; T cambia el temple; X dos veces desguaza | Boton grande Mejorar, Templar o Desguazar/Confirmar; Otro temple en la pestana templar |
| Ver      | Costo con lo que tenes, el antes y el despues de cada pestana   | Igual, y el inventario muestra +N, el temple, la vida extra y los materiales           |

La caja de dialogo de la pagina trata a la herreria como la tienda del NPC:
la primera tecla la cierra y sigue al juego, mantener E no cierra la herreria
recien abierta, y la caja no se cierra sola mientras la herreria del mismo NPC
esta abierta. `C` desde la herreria abre las habilidades (para reasignar con el
herrero al lado). En el campo o en un duelo la herreria no abre.

## Pruebas

`test/forja.test.js`: la tabla, las tres reglas para cada arma, costos y
razones, desguazar, la pelea y el duelo con lo forjado, el saneador de la red,
los materiales de monstruos y del Coloso, guardar y cargar, la migracion desde
5 y las teclas de la herreria con Sira y Theryn.
