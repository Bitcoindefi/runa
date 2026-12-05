'use strict'

// La version sin wallet (la de Steam): reemplaza a firma-freighter.js y a
// firma-sep7.js cuando se arma con RUNA_SIN_WALLET=1 (scripts/build-juego.js).
// Sin Freighter ni Cosmos en el paquete; el juego no recibe firmante.
module.exports = { createFreighterSigner: () => null, createSep7Signer: () => null }
