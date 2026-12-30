'use strict'

// lib/sur/index.js para los paquetes armados con RUNA_SUR=0 (docs/sur.md): mismas
// funciones, ninguna hace nada, y ni el texto ni el mapa del capitulo del sur viajan
// en el paquete. Lo que un guardado traia del capitulo se conserva tal cual.

const no = () => false
const nothing = () => null

module.exports = {
  AVAILABLE: false,
  owns: no,
  enabled: no,
  emptyState: nothing,
  capture: nothing,
  prepare: no,
  start: no,
  invite: no,
  handle: no,
  strike: no,
  saveLocation: nothing,
  saveState: (game) => game.sur || null,
  restore: (game, saved) => {
    game.sur = (saved && saved.sur) || null
    return false
  },
  area: nothing,
  caption: nothing,
  footer: nothing,
  returnBlocked: nothing,
  scene: nothing,
  view: nothing,
  page: () => ({ title: '', lines: [] })
}
