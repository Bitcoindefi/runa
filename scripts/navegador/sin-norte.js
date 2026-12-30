'use strict'

// lib/norte/index.js para los paquetes armados con RUNA_NORTE=0 (docs/norte.md): mismas funciones, ninguna hace nada, y ni su texto ni sus mapas
// viajan en el paquete. Lo que un guardado traia del capitulo se conserva tal cual.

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
  saveState: (game) => game.norte || null,
  restore: (game, saved) => {
    game.norte = (saved && saved.norte) || null
    return false
  },
  area: nothing,
  caption: nothing,
  footer: nothing,
  returnBlocked: nothing,
  scene: nothing,
  view: nothing,
  page: () => ({ title: '', footer: '', lines: [] }),
  pageKey: no
}
