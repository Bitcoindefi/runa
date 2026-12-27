// Los gestos al hablar: de que animacion sale cada uno. Son de OpenGame Game Character
// Database (animaciones de Mixamo en un solo GLB, all_in_one de su API). Su licencia deja
// usarlas en el juego pero no repartirlas: ni ese archivo ni los horneados van a git.
//
// De cada una queda de la cintura para arriba y solo con las manos libres: el que lleva un
// baculo o un escudo no lo suelta. La pagina los pone encima de Idle (gente.js).

/**
 * Nombre del clip en el juego (scripts/tripo-gestos.mjs): { de, desde, hasta, tronco }. El
 * recorte va en segundos de la original y `tronco` es cuanto queda de lo que inclina el
 * torso, de 0 a 1.
 */
export const GESTOS = {
  Wave: { de: 'waving', tronco: 0.4 },
  Bow: { de: 'formal_bow' },
  Agree: { de: 'acknowledging' },
  Shrug: { de: 'shrugging' },
  Dismiss: { de: 'dismissing_gesture' },
  Thanks: { de: 'thankful' },
  Point: { de: 'pointing_forward', hasta: 3.4 },
  Laugh: { de: 'laughing', desde: 0.8, hasta: 4 }
}

/** El archivo con los del cuerpo del heroe, para la gente que no tiene modelo propio. */
export const DEL_HEROE = 'pj-gestos.glb'
