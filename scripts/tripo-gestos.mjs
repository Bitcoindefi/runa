// Los gestos de la gente al hablar, sin three.js (.mjs para que las pruebas lo carguen en
// Bare): cual va con cada frase y con cada saludo, y cuanto pesa en cada momento. Los
// clips estan en los modelos propios (scripts/personajes) y, para el cuerpo del heroe, en
// FILE. gente.js los pone encima de Idle, de la cintura para arriba.

/** El GLB con los gestos del cuerpo del heroe. Sin el, esa gente solo asiente. */
export const FILE = 'pj-gestos.glb'

/** Los clips que hay. */
export const GESTURES = ['Wave', 'Bow', 'Agree', 'Shrug', 'Dismiss', 'Thanks', 'Point', 'Laugh']

// Con que recibe cada uno al heroe; los demas, con la mano.
const GREETINGS = {
  Bow: ['cedric', 'alma', 'nox-priestess', 'olmo', 'elian'],
  Agree: ['aldren', 'roan', 'brom', 'nox-sentinel', 'nox-smith', 'nox-armorer', 'odo'],
  Thanks: ['nox-alchemist', 'nox-mycologist', 'tadeo']
}

// Las frases que piden un gesto propio, en ingles, como estan en lib/charlas.js y
// lib/aventureros.js. Las demas: una pregunta abre las manos y el resto asiente.
const LINES = {
  Wave: [
    'Fresh bread! Still warm.',
    'Hear ye! The market is open!',
    'Someone won a duel in the Coliseum!',
    'Good hunting.',
    'Safe roads.'
  ],
  Point: [
    'East, to the border of NOX.',
    'You owe the council a travel form.',
    'Three barbarian camps in the meadow.',
    'At the statue. I polish it myself.',
    'Who eats all my bread, Olmo?',
    'One lamp is out, Tadeo.',
    'Then sell them something.',
    'Watch its bar, not its eyes.',
    'Vera sells new ones.',
    'Golems, east of here.',
    'South. Follow the marks.',
    'You owe me a map.',
    'There is one.',
    'I see you.',
    'All yours.',
    'Go on, you saw it first.',
    'Watch the tall grass.',
    'You are bleeding. The church heals.',
    'Drink a potion before the next one.'
  ],
  Dismiss: [
    'Then I live well on this side.',
    'The road is four steps long, Lina.',
    'Pacing again. He fears the Colossus.',
    'Adventurers. They pay with mosquito gold.',
    'Adventurers. They sleep, they pay, they go.',
    'Cedric skipped breakfast again.',
    'Too quiet. The Colossus snores.',
    'It is noon, Roan.',
    'Rules are rules.',
    'That is the Colossus snoring.',
    'Vera sells expensive ones.',
    'Not near you.',
    'They all run at first.',
    'Later they buy boots.',
    'One less.',
    'And stay down.',
    'This one is mine!',
    'I have it. Find another.'
  ],
  Thanks: [
    'The travel stones saved my feet.',
    'Give me two. One is for the road.',
    'Under my thumb. Sorry.',
    'They move. I plant them twice a year.',
    'I will keep my garden, thanks.',
    'Something cold, Bruno. The sun won.',
    'Sister, my knee predicts the rain.',
    'Healing here is free, Lina.',
    'I have a tea for that.',
    'It glowed at me. I felt watched.',
    'Only when it looks at me.',
    'Too much for me. Bandages first.'
  ],
  Shrug: [
    'I walk slowly.',
    'I built it three years ago.',
    'I lost it in the crypt.',
    'I will need more ink.',
    'Then I will draw them in pencil.',
    'I was checking the distance.',
    'Same thing, with a bottle.',
    'I stopped counting at two.',
    'Running.',
    'Gold.',
    'I always guard too late.',
    'They have walked this far.',
    'He said two nights.'
  ],
  Laugh: [
    'I fear his boots on the ceiling.',
    'It smells, but it spends.',
    'Then the skeleton king has it.',
    'Then you heard it first.',
    'It is very good water.',
    'A knight eats after the mosquitoes.',
    'I light lamps the same way.',
    'It was being polite.',
    'Also barbarians.',
    'A golem sat on it.',
    'Did you see that?',
    'Remind me not to upset you.'
  ]
}

// De { gesto: [clave] } a clave -> gesto.
const byKey = (table) =>
  new Map(Object.entries(table).flatMap(([name, keys]) => keys.map((key) => [key, name])))
const greetings = byKey(GREETINGS)
/** Frase -> gesto. */
export const lines = byKey(LINES)

/** El gesto con que ese NPC recibe al heroe. */
export function greetingOf(id) {
  return greetings.get(id) || 'Wave'
}

/** El gesto de una frase, por su texto en ingles. */
export function gestureOf(line) {
  return lines.get(line) || (line.endsWith('?') ? 'Shrug' : 'Agree')
}

// Lo que tarda en entrar y en salir, en segundos.
const IN = 0.28
const OUT = 0.4
const ease = (x) => x * x * (3 - 2 * x)

/**
 * El gesto que hace uno. start(name, lasts) lo empieza; step(dt) dice por donde va,
 * { name, t, weight }, o null si no hace ninguno; stop() lo corta con suavidad.
 */
export class Talker {
  constructor() {
    this.name = null
    this.line = null
    this.level = 0
  }

  /** Empieza un gesto de `lasts` segundos. Si hay uno a medias, lo deja terminar. */
  start(name, lasts) {
    if (this.name && !this.leaving) return false
    // Uno que esta saliendo se reemplaza cuando ya casi no se ve.
    if (this.level > 0.2) return false
    Object.assign(this, { name, lasts, t: 0, level: 0, leaving: false })
    return true
  }

  /** La frase que dice ahora (o null): true si acaba de cambiar por otra. */
  says(line) {
    const fresh = !!line && line !== this.line
    this.line = line || null
    return fresh
  }

  stop() {
    if (this.name) this.leaving = true
  }

  step(dt) {
    if (!this.name) return null
    this.t = Math.min(this.lasts, this.t + dt)
    if (this.t >= this.lasts - OUT) this.leaving = true
    this.level = Math.min(1, Math.max(0, this.level + (this.leaving ? -dt / OUT : dt / IN)))
    if (this.leaving && !this.level) {
      this.name = null
      return null
    }
    return { name: this.name, t: this.t, weight: ease(this.level) }
  }
}
