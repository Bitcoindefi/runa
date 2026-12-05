# Wallet en Runa

La interfaz se abre con `V` desde la ciudad. Muestra cuatro estados distintos:

- **sin wallet**: no hay identidad Stellar asociada a la partida;
- **direccion vinculada**: existe una cuenta publica `G...`, pero no se afirma
  que el juego pueda firmar por ella;
- **firma externa conectada**: un adaptador de wallet puede firmar el XDR fuera
  del proceso del juego;
- **Cosmos Wallet vinculada**: la cuenta es de una wallet SEP-7 que firma y
  envia por su cuenta (ver mas abajo).

Enter o `A` abre el ingreso de la direccion publica. `X` la desvincula y Escape
vuelve al mapa. La direccion se valida con `StrKey` y se guarda en la ranura de
la partida. Una seed secreta `S...` se rechaza y nunca entra al guardado.

`WalletSession` recibe un adaptador por inyeccion con `signTransaction(xdr)`.
`DuelChain` construye la llamada al contrato, la simula contra Stellar RPC,
aplica el footprint y la tarifa de recursos, entrega ese XDR al adaptador y
envia solamente el XDR firmado que recibe de vuelta. La seed secreta nunca pasa
por el juego ni por el guardado.

El adaptador puede devolver el XDR como texto o como
`{ signedTxXdr: "..." }`, formato habitual de wallets. En la terminal no hay
adaptador: sin uno, la pantalla sigue diciendo honestamente **solo identidad**.

## Freighter en la pagina (solo TESTNET)

La pagina del navegador (`scripts/tripo-heroe.html`, el juego empaquetado por
`scripts/build-juego.js`) trae un adaptador concreto:
`scripts/navegador/firma-freighter.js`. Usa la API oficial de Freighter,
`@stellar/freighter-api` 6.0.1, copiada tal cual en
`vendor/freighter/freighter-api.min.js` (ver `vendor/README.md`) y empaquetada
dentro de `juego.js`, igual que Trystero.

En la pantalla de la `V`:

- `C` conecta la wallet: pide acceso a Freighter, lee su red y, si todo esta
  bien, vincula la direccion publica que Freighter entrega. El estado pasa a
  **firma externa conectada (TESTNET)**.
- Sin la extension, el error lo dice (`no se encontro Freighter`) y no queda
  nada vinculado. La API tarda unos dos segundos en darse cuenta.
- Si Freighter esta en otra red, no conecta: hay que pasarla a TESTNET. La red
  se vuelve a mirar antes de cada firma, y una firma pedida con otra passphrase
  se rechaza sin llegar a Freighter.
- Si el jugador rechaza la conexion o la firma, se informa como rechazo.
- Una firma de otra cuenta que la conectada no se acepta.
- `X` desvincula y desconecta el adaptador.

La version sin wallet (la de Steam, `RUNA_SIN_WALLET=1`) cambia el adaptador
por `scripts/navegador/sin-firma.js` al empaquetar: Freighter no entra.

## Cosmos Wallet por SEP-7 (solo TESTNET)

La segunda opcion de la pantalla de la `V` es Cosmos Wallet, la wallet Stellar
no custodial de CosmosPay. Cosmos es una app de telefono (Capacitor) y una
extension MV3 sin content scripts: la pagina no puede hablarle como a
Freighter. El camino es un enlace SEP-7 (`web+stellar:tx?...`), que el
navegador entrega a la wallet que se registro para ese esquema. Sirve tambien
para cualquier otra wallet SEP-7.

- `K` abre el mismo campo de la direccion, con el titulo
  **COSMOS WALLET (TESTNET)**. El jugador copia la direccion `G...` que muestra
  Cosmos y la pega. Se valida igual que a mano y una seed `S...` se rechaza.
- El estado pasa a **Cosmos Wallet vinculada (TESTNET)**, no a "firma externa
  conectada": Runa no puede firmar por esa cuenta. Si Freighter estaba
  conectada, se desconecta. El guardado lleva `{ address, wallet: "cosmos" }`.
- `N` (la guia) suma la opcion de Cosmos.

El adaptador es `scripts/navegador/firma-sep7.js`. No tiene
`signTransaction`: tiene `signExternally(xdr)`, que arma el enlace y lo abre en
una pestana nueva.

    web+stellar:tx?xdr=<XDR>&network_passphrase=Test%20SDF%20Network%20%3B%20September%202015&pubkey=<G...>&msg=<texto>

Cada valor va con `encodeURIComponent` (el XDR lleva `+`, `/` y `=`; la
passphrase, espacios y `;`), y `msg` se corta en 300 caracteres. Una
passphrase que no sea la de testnet se rechaza antes de armar el enlace. Runa
no puede leer la red de Cosmos: el enlace se la pide a la wallet.

El modo es distinto del de Freighter y no se disimula. Una wallet SEP-7 firma
y **envia ella misma** la transaccion, y no devuelve el XDR firmado a la pagina
(eso pediria un `callback`, que Runa no usa). Por eso en `WalletSession`:

- `mode` es `'external'` (Freighter es `'sign'`, sin firmante `'identity'`);
- `canSign` sigue en `false` y `sign()` se rechaza con Cosmos vinculada;
- `signExternally()` resuelve `{ mode: 'external-submit', uri }`, nunca un XDR;
- `DuelChain` devuelve `{ status: 'EXTERNAL', ... }` sin enviar nada: el
  resultado hay que leerlo despues en la cadena.

La clave secreta queda en Cosmos, como con Freighter.

**Limite actual**: hoy Cosmos solo atiende enlaces SEP-7 `pay`
(`src/lib/sep7.ts` en CosmosPay-Wallet). La operacion `tx`, que es la que
necesita Runa, esta en camino en un PR aparte de Cosmos. Hasta que entre, se
puede vincular la direccion pero Cosmos no va a firmar el enlace `tx`. La
pantalla lo dice.

La version sin wallet tampoco trae este adaptador: `scripts/build-juego.js`
cambia `firma-sep7.js` por `sin-firma.js`, igual que a Freighter.

### Crear una wallet de testnet

`N` muestra como crear una: instalar Freighter (https://www.freighter.app),
elegir TESTNET, crear la cuenta y fondearla con Friendbot (el boton de
Freighter o https://lab.stellar.org/account/create). Despues, `C`.

Se descarto generar un par de claves de usar y tirar dentro de la pagina,
aunque viviera solo en memoria: la clave secreta pasaria por el proceso del
juego, que es justo lo que este diseno evita, y cualquier script de la pagina
(o una extension) podria leerla. Con la guia, Runa nunca ve una clave secreta.

## El contrato desplegado en TESTNET

`contracts/duel-arena` esta desplegado en Stellar TESTNET. El juego lee los
datos de `lib/stellar-testnet.json`:

| dato                | valor                                                                      |
| ------------------- | -------------------------------------------------------------------------- |
| contrato            | `CDSAWDYH3BGTGN3ERMJWVTOYECBCNP7KR3TASIP5VNSWKU5GCX4G5GMP`                 |
| desplegado por      | `GC4BCJAQN4XOWD3K6VERCXKWZ22T635QNAGJ5Y5635NY7BRGNMVDVZGJ`                 |
| token (constructor) | XLM nativo, SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| wasm                | `bb0f94534ef396bd8e8dc9a2f73482951bc11fcb9816b672a60a1868d250e091`         |
| transaccion         | `a07ac38dd710f1552d10127e7c43ab432707927f17a7f1ed9f3a143da079c62d`         |

La identidad que desplego es `runa-testnet-deployer`, en el keystore del
`stellar` CLI de WSL. Su clave secreta queda ahi y no esta en el repositorio.
El contrato no tiene administrador: el constructor fija el token y nada mas.

Para comprobarlo sin firmar nada:

    node scripts/duel-arena-testnet.js

Lee la instancia (wasm y token tienen que coincidir con la configuracion) y
simula `duel(0)`, que tiene que volver con `Error(Contract, #1)` (NoSuchDuel).

Como se desplego, por si hay que repetirlo (en WSL):

    stellar contract build
    stellar contract deploy --wasm target/wasm32v1-none/release/duel_arena.wasm       --source-account runa-testnet-deployer --network testnet       -- --token $(stellar contract id asset --asset native --network testnet)

### Antes de usarlo con dinero real

Solo TESTNET. Problemas abiertos del contrato que impiden ir a la red publica:

- Un perdedor puede disputar siempre (`publish_result` con el otro ganador) y
  el pozo queda trabado: `resolve_consensus` pide las dos firmas y no hay un
  plazo que devuelva las apuestas despues de una disputa.
- El resultado no se verifica en la cadena: gana quien lo reclama si el otro
  no disputa dentro de los diez minutos.
- Todos los duelos van en un solo `Map` persistente: cada llamada lee y
  reescribe el mapa entero, el costo crece sin tope y puede pasar el limite de
  tamano de una entrada.
- No se extiende el TTL de la instancia ni de los datos: en testnet se
  archivan si nadie los toca.
- La semilla es el numero de ledger del `accept_duel`, que el rival elige
  cuando mandar.
- `create_duel` no exige una apuesta positiva y `accept_duel` no mira plazos.

## Enlaces

- Wallets recomendadas: https://developers.stellar.org/docs/tools/developer-tools/wallets
- Freighter API: https://docs.freighter.app/docs/guide/usingfreighterwebapp
- SEP-7: https://developers.stellar.org/docs/build/apps/wallet/sep7
- Firma Soroban: https://developers.stellar.org/docs/build/guides/transactions/signing-soroban-invocations
