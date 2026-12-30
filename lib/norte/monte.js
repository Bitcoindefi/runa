'use strict'

/**
 * El monte: el Carancho libra a la gente de unos seres terribles (relato.js).
 *
 * A golpes no se gana: el que los vence es el Carancho, y el heroe le abre el
 * hueco. Como cae cada uno lo invento el juego; la fuente solo los nombra.
 *
 *   jaguar  esquivarle el salto y golpearlo mientras esta mal parado, tres veces
 *   hierro  que te mire a vos, asi el Carancho le entra por atras, tres veces
 *   lanza   que clave la pata en cada uno de los tres quebrachos
 *   ave     llevar a los tres chicos a la ramada
 *   fuego   juntar los palos y la yesca para que el Carancho haga fuego
 *   fin     termina su obra y se va al cielo
 */

const { MAPS, vdist } = require('./mapas.js')
const { Encuentro, near } = require('./encuentro.js')

const STAGES = Object.freeze(['jaguar', 'hierro', 'lanza', 'ave', 'fuego', 'fin'])
const { places } = MAPS.monte

/** Tiempos en ticks (15 por segundo) y distancias en columnas. */
const RULES = Object.freeze({
  sight: 22,
  strike: 6,
  jaguar: { windup: 17, radius: 6, part: 0.3, gap: 30, daze: 34, hits: 3, orbit: 13 },
  hierro: { windup: 17, radius: 7, part: 0.35, gap: 34, every: 5, watch: 14, focus: 78, hits: 3 },
  lanza: { windup: 19, radius: 6, part: 0.35, gap: 26, every: 4, range: 13, stuck: 34 },
  ave: { windup: 20, radius: 6, part: 0.3, gap: 40, roof: 6, fight: 80 },
  reach: 5,
  spin: 50
})

const CHILDREN = Object.freeze(['chico-1', 'chico-2', 'chico-3'])

class Monte extends Encuentro {
  constructor(state) {
    super('monte', STAGES, state)
  }

  get fallen() {
    return 'caes. el Carancho te cuida hasta que te levantas'
  }

  enter(stage, time = 0, fresh = false) {
    super.enter(stage, time)
    this.noticed = false
    this.score = 0
    this.foe = null
    this.dazedUntil = 0
    this.nextAt = time + 30
    if (!this.bird || fresh) this.bird = { x: 0, y: 0, mode: 'sigue', until: 0 }
    const at = places[stage]
    if (stage === 'jaguar') this.foe = { x: at.x + 10, y: at.y - 2, pose: 'acecha' }
    if (stage === 'hierro') {
      this.foe = { x: at.x + 9, y: at.y, pose: 'pie' }
      this.focus = 0
    }
    if (stage === 'lanza') {
      this.foe = { x: at.x + 9, y: at.y, pose: 'pie' }
      this.trunks = places.trunks.map((one, id) => ({ id, ...one, used: false }))
    }
    if (stage === 'ave') {
      this.foe = { x: at.x, y: at.y - 6, pose: 'vuela' }
      this.children = places.children.map((one, i) => ({ id: CHILDREN[i], ...one, state: 'solo' }))
      this.fightUntil = null
    }
    if (stage === 'fuego') {
      this.placed = []
      this.lit = null
    }
  }

  /** Donde despierta el heroe si cae: a la entrada del claro. */
  get camp() {
    const at = places[this.stage] || places.ave
    return { x: at.x - at.r + 2, y: this.stage === 'ave' ? places.shelter.y : 20 }
  }

  tick(player, time) {
    const events = []
    if (this.stage === 'jaguar') this.tickJaguar(player, time, events)
    else if (this.stage === 'hierro') this.tickHierro(player, time, events)
    else if (this.stage === 'lanza') this.tickLanza(player, time, events)
    else if (this.stage === 'ave') this.tickAve(player, time, events)
    else if (this.stage === 'fuego' && this.lit !== null && time >= this.lit) {
      this.next(time, events, 'prende! el Carancho deja el fuego y las semillas')
    }
    this.moveBird(player, time)
    return events
  }

  notice(player, events, text) {
    if (this.noticed || !near(player, this.foe, RULES.sight)) return
    this.noticed = true
    events.push({ type: 'norte-news', text })
  }

  /** El Carancho se le tira encima. */
  peck(time) {
    this.bird.mode = 'pica'
    this.bird.until = time + 16
  }

  // --- El jaguar ------------------------------------------------------------------

  tickJaguar(player, time, events) {
    const rule = RULES.jaguar
    const { foe } = this
    this.notice(player, events, 'algo se mueve en el pasto alto: es el jaguar asesino')
    if (time < this.dazedUntil) return
    if (this.action) {
      foe.pose = 'agazapado'
      const blow = this.land(player, time, rule.part, events, 'el jaguar te cae encima')
      if (!blow) return
      Object.assign(foe, { x: blow.x, y: blow.y })
      this.nextAt = time + rule.gap
      if (blow.hit) return
      foe.pose = 'aturdido'
      this.dazedUntil = time + rule.daze
      this.nextAt += rule.daze
      events.push({ type: 'norte-hint', text: 'cayo mal parado: golpealo ahora (f)' })
      return
    }
    foe.pose = 'acecha'
    if (!near(player, places.jaguar, places.jaguar.r + 2)) return
    // Ronda al heroe por el pasto.
    const turn = time / 26
    const goal = {
      x: player.x + Math.round(Math.cos(turn) * rule.orbit),
      y: player.y + Math.round((Math.sin(turn) * rule.orbit) / 2)
    }
    this.stepTo(foe, goal, time, 2, places.jaguar)
    if (time >= this.nextAt && near(player, foe, RULES.sight)) {
      this.aim(player, time, rule, events, 'el jaguar va a saltar: salite del circulo')
    }
  }

  // --- Frente de hierro -------------------------------------------------------------

  tickHierro(player, time, events) {
    const rule = RULES.hierro
    const { foe } = this
    this.notice(player, events, 'Frente de hierro: de frente no le entra nada')
    if (this.action) {
      foe.pose = 'carga'
      const blow = this.land(player, time, rule.part, events, 'el cabezazo de hierro te alcanza')
      if (!blow) return
      Object.assign(foe, { x: blow.x, y: blow.y })
      this.nextAt = time + rule.gap
      if (blow.hit) this.focus = 0
      return
    }
    foe.pose = 'pie'
    const far = vdist(player.x, player.y, foe.x, foe.y)
    if (far > rule.watch) {
      this.focus = Math.max(0, this.focus - 1)
      if (far <= RULES.sight + 6) this.stepTo(foe, player, time, rule.every, places.hierro)
      return
    }
    this.focus++
    if (far > 5) this.stepTo(foe, player, time, rule.every, places.hierro)
    if (this.focus >= rule.focus) {
      this.focus = 0
      this.score++
      this.peck(time)
      this.nextAt = time + rule.gap
      if (this.score < rule.hits) {
        const text = 'te miraba a vos y el Carancho le entro por atras'
        events.push({ type: 'norte-news', text })
        return
      }
      this.next(time, events, 'cae Frente de hierro. mas al este se escucha golpear la tierra')
      return
    }
    if (time >= this.nextAt) {
      this.aim(player, time, rule, events, 'baja la cabeza: salite del circulo, pero no te alejes')
    }
  }

  // --- Pata de lanza ------------------------------------------------------------------

  tickLanza(player, time, events) {
    const rule = RULES.lanza
    const { foe } = this
    this.notice(player, events, 'Pata de lanza: donde pisa, clava')
    if (time < this.dazedUntil) return
    if (foe.pose === 'clavado') {
      this.score++
      this.peck(time)
      if (this.score === this.trunks.length) {
        this.next(time, events, 'cae Pata de lanza. arriba da vueltas una sombra enorme')
        return
      }
      const text = 'el Carancho lo alcanza mientras tira de la pata. se suelta'
      events.push({ type: 'norte-news', text })
    }
    if (this.action) {
      foe.pose = 'alza'
      const blow = this.land(player, time, rule.part, events, 'la pata de lanza te alcanza')
      if (!blow) return
      Object.assign(foe, { x: blow.x, y: blow.y })
      this.nextAt = time + rule.gap
      const trunk = this.trunks.find((one) => !one.used && near(one, blow, rule.radius))
      if (blow.hit || !trunk) {
        if (!blow.hit && !this.told) {
          this.told = true
          const text = 'clavo la pata en la tierra floja y salio enseguida. hace falta un quebracho'
          events.push({ type: 'norte-news', text })
        }
        return
      }
      trunk.used = true
      foe.pose = 'clavado'
      this.dazedUntil = time + rule.stuck
      events.push({
        type: 'norte-news',
        text: 'clavo la pata en el quebracho y no la puede sacar!'
      })
      return
    }
    foe.pose = 'pie'
    const far = vdist(player.x, player.y, foe.x, foe.y)
    if (!near(player, places.lanza, places.lanza.r + 2)) return
    if (far > 7) this.stepTo(foe, player, time, rule.every, places.lanza)
    if (far <= rule.range && time >= this.nextAt) {
      this.aim(player, time, rule, events, 'levanta la pata: que la clave en un quebracho')
    }
  }

  // --- El ave ----------------------------------------------------------------------------

  tickAve(player, time, events) {
    const rule = RULES.ave
    const { foe } = this
    this.notice(player, events, 'el ave que se lleva a los chicos! ponelos bajo la ramada')
    if (this.fightUntil !== null) {
      foe.pose = 'pelea'
      foe.x = places.ave.x + Math.round(Math.cos(time / 9) * 5)
      foe.y = places.ave.y - 3 + Math.round(Math.sin(time / 9) * 2)
      if (time >= this.fightUntil) {
        this.next(time, events, 'el ave no vuelve mas. el Carancho baja: falta una cosa')
      }
      return
    }
    if (this.action) {
      foe.pose = 'baja'
      foe.x += Math.sign(this.action.x - foe.x)
      foe.y += time % 2 ? 0 : Math.sign(this.action.y - foe.y)
      const blow = this.land(player, time, rule.part, events, 'el ave te golpea al pasar')
      if (blow) {
        this.nextAt = time + rule.gap
        const held = this.children.find((one) => one.state === 'mano')
        if (blow.hit && held) {
          Object.assign(held, { state: 'solo', x: player.x, y: player.y })
          this.carrying = null
          this.dropAt = time
          events.push({ type: 'norte-news', text: 'se te solto la mano: volve a buscarlo' })
        }
      }
      return
    }
    foe.pose = 'vuela'
    const turn = time / 22
    foe.x = places.ave.x + Math.round(Math.cos(turn) * 14)
    foe.y = places.ave.y - 2 + Math.round(Math.sin(turn) * 6)
    const covered = near(player, places.shelter, rule.roof)
    this.tendChildren(player, time, events, covered)
    if (this.fightUntil !== null || covered) return
    if (time >= this.nextAt && near(player, places.ave, places.ave.r + 2)) {
      this.aim(player, time, rule, events, 'el ave se tira: salite de su sombra')
    }
  }

  tendChildren(player, time, events, covered) {
    const held = this.children.find((one) => one.state === 'mano')
    if (held) {
      Object.assign(held, { x: player.x, y: player.y })
      if (!covered) return
      const i = this.children.indexOf(held)
      Object.assign(held, { state: 'salvo', x: places.shelter.x - 2 + i * 2, y: places.shelter.y })
      this.carrying = null
      this.score++
      if (this.score < this.children.length) {
        events.push({ type: 'norte-news', text: 'a salvo bajo la ramada' })
        return
      }
      this.fightUntil = time + RULES.ave.fight
      this.bird.mode = 'pelea'
      const text = 'los tres a salvo. el Carancho sube a pelear en el aire'
      events.push({ type: 'norte-news', text })
      return
    }
    if (time - (this.dropAt || -Infinity) < 12) return
    const found = this.children.find((one) => one.state === 'solo' && near(player, one, 3))
    if (!found) return
    found.state = 'mano'
    this.carrying = 'chico'
    events.push({ type: 'norte-news', text: 'lo llevas de la mano: a la ramada' })
  }

  // --- El Carancho ------------------------------------------------------------------------

  moveBird(player, time) {
    const { bird } = this
    if (this.done) bird.mode = 'cielo'
    else if (this.stage === 'fuego') bird.mode = 'posa'
    else if (this.fightUntil !== null && this.stage === 'ave') bird.mode = 'pelea'
    else if (bird.mode !== 'pica' || time >= bird.until) bird.mode = 'sigue'
    if (bird.mode === 'sigue') Object.assign(bird, { x: player.x - 4, y: player.y - 2 })
    else if (bird.mode === 'pica' && this.foe) Object.assign(bird, { x: this.foe.x, y: this.foe.y })
    else if (bird.mode === 'pelea') {
      bird.x = places.ave.x - Math.round(Math.cos(time / 9) * 5)
      bird.y = places.ave.y - 3 - Math.round(Math.sin(time / 9) * 2)
    } else Object.assign(bird, { x: places.hearth.x + 3, y: places.hearth.y })
  }

  // --- Las teclas ---------------------------------------------------------------------------

  /** Que haria la E aca: la misma cuenta para jugar y para el cartel de la pagina. */
  use(player) {
    if (this.stage === 'fuego' && this.lit === null) {
      const lacks = (name) => !this.placed.includes(name) && this.carrying !== name
      if (near(player, places.sticks, RULES.reach) && lacks('palos')) return 'palos'
      if (near(player, places.tinder, RULES.reach) && lacks('yesca')) return 'yesca'
      if (near(player, places.hearth, RULES.reach)) return this.carrying ? 'dar' : 'hablar'
    }
    if (this.done && near(player, places.hearth, RULES.reach)) return 'mirar'
    if (this.stage === 'ave' && near(player, places.shelter, RULES.ave.roof) && this.score) {
      return 'chicos'
    }
    return null
  }

  act(player, time) {
    const what = this.use(player)
    const news = (text) => [{ type: 'norte-news', text }]
    if (what === 'palos' || what === 'yesca') {
      this.carrying = what
      return news(what === 'palos' ? 'juntas dos palitos secos' : 'arrancas yesca de caraguata')
    }
    if (what === 'dar') {
      this.placed.push(this.carrying)
      this.carrying = null
      if (this.placed.length < 2) return news('el Carancho lo acomoda. falta la otra parte')
      this.lit = time + RULES.spin
      return news('el Carancho hace girar un palito sobre el otro. sale humo')
    }
    if (what === 'hablar') {
      return news('el Carancho: traeme dos palitos secos y yesca de caraguata')
    }
    if (what === 'chicos') return news('los chicos se rien bajito. ya no miran para arriba')
    if (what === 'mirar') {
      return news('el fuego quedo prendido, y al lado una huerta recien sembrada')
    }
    return null
  }

  strike(player, reach, time) {
    const { foe } = this
    const hint = (text) => [{ type: 'norte-hint', text }]
    if (!foe || !near(player, foe, Math.max(RULES.strike, reach * 2))) {
      return hint('no hay nada al alcance')
    }
    if (this.stage === 'jaguar') {
      if (foe.pose !== 'aturdido') return hint('es muy rapido: esperalo a que salte y falle')
      this.score++
      this.dazedUntil = 0
      this.nextAt = time + RULES.jaguar.gap
      foe.pose = 'acecha'
      this.peck(time)
      const events = []
      if (this.score === RULES.jaguar.hits) {
        this.next(time, events, 'cae el jaguar asesino. el camino sigue al este')
      } else {
        const text = 'le diste, y el Carancho se le tira encima. vuelve al pasto'
        events.push({ type: 'norte-news', text })
      }
      return events
    }
    if (this.stage === 'hierro') {
      return hint('suena a hierro. que te mire: el Carancho hace el resto')
    }
    if (this.stage === 'lanza') return hint('ni lo siente. hay que hacerle clavar la pata')
    return hint('vuela demasiado alto')
  }

  get foeReady() {
    return this.stage === 'jaguar' && this.foe.pose === 'aturdido'
  }

  // --- Para dibujar ----------------------------------------------------------------------------

  get count() {
    const of = this.stage === 'fuego' ? 2 : 3
    if (this.done) return null
    return { done: this.stage === 'fuego' ? this.placed.length : this.score, of }
  }

  /** Adonde ir ahora, para la marca en el suelo. null si toca esquivar. */
  target(player) {
    const { stage } = this
    if (this.done) return { ...places.exits[1] }
    if (stage === 'fuego') {
      if (this.lit !== null) return null
      if (this.carrying) return { ...places.hearth }
      return { ...(this.placed.includes('palos') ? places.tinder : places.sticks) }
    }
    const zone = places[stage]
    if (!near(player, zone, zone.r + 1)) return { x: zone.x - 6, y: zone.y }
    if (stage === 'lanza') {
      const free = this.trunks.filter((one) => !one.used)
      free.sort((a, b) => vdist(a.x, a.y, player.x, player.y) - vdist(b.x, b.y, player.x, player.y))
      return free.length ? { x: free[0].x - 2, y: free[0].y } : null
    }
    if (stage === 'ave') {
      if (this.fightUntil !== null) return null
      if (this.carrying) return { ...places.shelter }
      const alone = this.children.find((one) => one.state === 'solo')
      return alone ? { x: alone.x, y: alone.y } : null
    }
    return null
  }

  snapshot(time) {
    return {
      foe: this.foe && { ...this.foe },
      bird: { x: this.bird.x, y: this.bird.y, mode: this.bird.mode },
      focus: this.stage === 'hierro' ? this.focus / RULES.hierro.focus : 0,
      trunks: this.stage === 'lanza' ? this.trunks.map((one) => ({ ...one })) : [],
      children: this.children ? this.children.map((one) => ({ ...one })) : [],
      placed: this.placed ? this.placed.slice() : [],
      spinning: this.stage === 'fuego' && this.lit !== null,
      since: time - this.since
    }
  }
}

module.exports = { Monte, STAGES, RULES }
