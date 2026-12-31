'use strict'

/**
 * runa: un juego sin apuestas.
 *
 * Reemplaza a stake.js en la version sin wallet (la de Steam y patch.gg, ver
 * scripts/build-juego.js) y en un build donde la cadena no cargo: misma forma,
 * sin nombrar la red ni firmar nada. Los duelos son los de siempre.
 */
class Stakes {
  constructor() {
    this.amount = 0
    this.open = []
    this.busy = ''
    this.error = ''
    this.receipt = null
    this.canBet = false
  }

  raise() {
    return false
  }

  offer() {
    return null
  }

  receive() {
    return false
  }

  left() {}

  resolve() {
    return Promise.resolve(false)
  }

  restore() {}

  toJSON() {
    return []
  }

  lines() {
    return []
  }
}

module.exports = { Stakes }
