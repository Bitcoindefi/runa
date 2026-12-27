// El companero contratado en 3D (lib/party.js): camina al lado del heroe en todos los
// mapas y pelea a su lado. Es el mismo aventurero de la pradera (gente.js townsfolk):
// su ropa, su arma y sus clips de pelea.
//
//  - Por donde camina y donde se para lo decide escolta.js, sin three.js.
//  - Los golpes los reparte pradera.js (Effects), que sabe cuando da cada uno: se los
//    pide a `mate()`. Aca va su guardia, su caida y su lugar en la pelea.
//  - No entra al Coliseo ni a las ruinas del Coloso (st.party.beside).
//
// La pagina lo arma una vez con createCompanion(ctx) y llama a update en cada cuadro,
// despues del mapa y de la pradera. ctx: scene, hero (su figura), camera, label(texto,
// color), text(texto en castellano) que traduce, extras() (lo de gente.js, o null si el
// equipo no da para gente en 3D), figure(color) (la figura simple), free(x, z),
// ground(x, z), meadow, seen(id) (donde se lo veia en el mapa, o null), home(id) (donde
// lo tiene ahora la partida, si anda por este mapa, o null) y voice(id, texto en castellano):
// la pagina sabe con que frase esta grabada.
import * as THREE from 'three'
import { townsfolk } from './gente.js'
import { blobTexture, labels } from './mundo.js'
import { CRAFTS, STYLES } from './golpes.js'
import { Escort } from './escolta.js'

// Lo que se ve al que se va, y lo que dura su globo, en segundos.
const GOODBYE = 3.4
const SAYS = 4.5
// Si su modelo tarda mas que esto en bajar, en segundos, mientras va la figura simple.
const PATIENCE = 0.4
// Con la camara mas cerca que esto no se dibuja: taparia todo.
const TOO_CLOSE = 1.1
// Donde se lo contrato en la pradera, si esta a menos de esto del heroe.
const BESIDE = 6

export function createCompanion(ctx) {
  let body = null
  // El que termino su contrato y se esta yendo.
  let leaving = 0
  let heard = null
  let line = null
  let clock = 0
  // El mapa armado en el que esta parado.
  let ground = null
  const spot = new THREE.Vector3()
  const look = new THREE.Vector3()
  // Desde donde se mira, sobre el piso (escolta.js inView).
  const eye = { x: 0, z: 0, yaw: 0, half: 0 }

  function watch() {
    const { camera } = ctx
    camera.getWorldDirection(look)
    eye.x = camera.position.x
    eye.z = camera.position.z
    eye.yaw = Math.atan2(look.x, look.z)
    eye.half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect)
    return eye
  }

  function build(who) {
    const group = new THREE.Group()
    group.name = 'companero:' + who.id
    const tag = ctx.label(ctx.text(who.name), '#a9e8a0')
    tag.position.set(0, 2.6, 0)
    const npc = { ...who, kind: 'adventurer', elf: !!who.elf, x: 0, y: 0, color: 'green' }
    const entry = { npc, home: new THREE.Vector3(), tag, sprite: null, body: null, rig: null }
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.8).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false })
    )
    shadow.renderOrder = -1
    // Su aro en la pelea, verde: el del heroe es dorado y el del monstruo, rojo.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.6, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x8fd18a,
        transparent: true,
        opacity: 0.6,
        depthWrite: false
      })
    )
    ring.renderOrder = 4
    ring.visible = false
    group.add(tag, shadow, ring)
    const extras = ctx.extras()
    const folk = extras
      ? townsfolk({
          mapId: '',
          entries: [entry],
          group,
          walkable: () => false,
          cx: 0.5,
          cz: 1,
          extras
        })
      : null
    ctx.scene.add(group)
    const style = CRAFTS[who.craft] || 'sword'
    return {
      id: who.id,
      group,
      entry,
      folk,
      tag,
      shadow,
      ring,
      craft: who.craft,
      style,
      ranged: !!who.ranged,
      since: clock,
      escort: new Escort(),
      // La pelea: contra quien, si entro a pelear, si cayo y cuantos golpes van.
      duel: null,
      at: new THREE.Vector3()
    }
  }

  function drop() {
    if (!body) return
    if (body.folk) body.folk.dispose()
    ctx.scene.remove(body.group)
    labels.delete(body.tag)
    body.tag.material.map.dispose()
    body.tag.material.dispose()
    for (const mesh of [body.shadow, body.ring]) mesh.geometry.dispose()
    body.shadow.material.map.dispose()
    body.shadow.material.dispose()
    body.ring.material.dispose()
    body = null
    line = null
    leaving = 0
  }

  // Lo que dice al contratarse o al irse: su globo y su voz, una vez.
  function listen(said) {
    const n = said ? said.n : 0
    const fresh = heard !== null && n > heard
    heard = n
    if (!fresh) return
    const text = ctx.text(said.text)
    line = { id: said.id, text: [text, text], until: clock + SAYS }
    ctx.voice(said.id, said.text)
  }

  function stand() {
    const fighter = body.duel && body.duel.down && mate.fighter()
    if (fighter) fighter.rise()
  }

  // En que pelea esta: desde el contacto hasta que cae el ultimo golpe que se ve.
  function follow(st) {
    const { meadow } = ctx
    const rival = meadow && meadow.rival()
    if (rival && st.fight) {
      if (!body.duel || body.duel.foe !== rival.id || body.duel.over) {
        const joins = !!(st.fight.ally && st.fight.ally.id === body.id && st.fight.ally.hp > 0)
        // De una pelea a la otra sin respiro: el que cayo en la anterior se levanta.
        stand()
        body.duel = {
          foe: rival.id,
          joins,
          down: false,
          swings: 0,
          hurts: 0,
          at: null,
          over: false
        }
      }
      body.duel.at = { id: rival.id, x: rival.x, z: rival.z }
    } else if (body.duel) {
      body.duel.over = true
      if (settling()) return
      stand()
      body.duel = null
    }
  }

  // Si de la pelea todavia queda por verse algun golpe.
  const settling = () => !!ctx.meadow && ctx.meadow.armed() !== undefined

  const visible = () => !!body && body.group.visible && !leaving

  // Lo que la pelea le pide (pradera.js Effects).
  const mate = {
    get id() {
      return body.id
    },
    get craft() {
      return body.craft
    },
    get style() {
      return body.style
    },
    // Lo que tarda lo que tira, en segundos; 0 si pega de cerca.
    get flight() {
      return body.ranged ? STYLES[body.style].flight || 0.14 : 0
    },
    get blows() {
      return body.duel ? body.duel.swings : 0
    },
    where: () => (body ? { x: body.group.position.x, z: body.group.position.z } : null),
    fighter: () => (body && body.folk ? body.folk.fighter(body.id) : null),
    // Un golpe que da (o suelta la flecha) dentro de `wait` segundos.
    strike(wait) {
      if (!body || !body.duel) return
      body.duel.swings++
      const fighter = mate.fighter()
      if (fighter) fighter.strike(body.style, { in: Math.max(0, wait), n: body.duel.swings })
    },
    hurt() {
      if (!body || !body.duel) return
      body.duel.hurts++
      const fighter = mate.fighter()
      if (fighter) fighter.hurt()
    },
    fall() {
      if (!body || !body.duel) return
      body.duel.down = true
      const fighter = mate.fighter()
      if (fighter) fighter.fall()
    },
    cheer() {
      const fighter = body && body.duel && !body.duel.down && mate.fighter()
      if (fighter) fighter.cheer(0.7)
    }
  }

  /**
   * `st` es live() de tripo-estado.js, o null fuera de la partida; `place`, el mapa
   * armado si es el de la partida, o null mientras cambia: en uno nuevo aparece al lado
   * del heroe. dt va con la pausa de los golpes (meadow.timeScale).
   */
  function update(dt, st, place) {
    clock += dt
    const ready = !!place
    if (ready && place !== ground) {
      ground = place
      if (body) body.escort.placed = false
    }
    const party = st && st.party
    if (!party) {
      heard = st ? 0 : null
      return drop()
    }
    // Lo que dice al terminar una pelea espera al ultimo golpe que se ve.
    if (!body || !body.duel || !settling()) listen(party.said)
    const { ally } = party
    // Si el contrato termino con esa pelea, espera a que se vea el ultimo golpe.
    const finishing = !!body && !!body.duel && ready && !ally && settling()
    if (body && (!ally || ally.id !== body.id) && !leaving && !finishing) {
      // Se va caminando, si se lo estaba viendo.
      if (ally || !body.group.visible || !ready) drop()
      else leaving = GOODBYE
    }
    if (leaving) {
      leaving = Math.max(0, leaving - dt)
      if (!leaving || body.escort.gone || ally || !ready) drop()
    }
    const fresh = ally && !body
    if (fresh) body = build(ally)
    if (!body) return
    // En el Coliseo, en las ruinas del Coloso o con el mapa a medio cambiar no esta.
    if (!ready || (!leaving && !finishing && !party.beside)) {
      body.group.visible = false
      body.escort.placed = false
      return
    }
    const hero = ctx.hero.position
    const here = { x: hero.x, z: hero.z, yaw: ctx.hero.rotation.y }
    const { escort } = body
    if (fresh) {
      const seen = ctx.seen(body.id)
      const near = seen && Math.hypot(seen.x - here.x, seen.z - here.z) < BESIDE
      escort.place(here, ctx.free, near ? seen : null)
    }
    follow(st)
    const { duel } = body
    const joined = !!duel && duel.joins
    const down = joined && duel.down
    escort.step(dt, here, {
      foe: joined ? duel.at : null,
      ranged: body.ranged,
      down,
      leaving: leaving > 0,
      free: ctx.free,
      eye: watch(),
      home: leaving > 0 ? ctx.home(body.id) : null
    })
    body.group.position.set(escort.x, ctx.ground(escort.x, escort.z), escort.z)
    spot.copy(body.group.position).setY(body.group.position.y + 1.2)
    body.group.visible = ctx.camera.position.distanceTo(spot) > TOO_CLOSE
    const fighting = joined && !down
    body.ring.visible = fighting
    // En la pelea su vida va en la ficha; el nombre taparia los numeros.
    body.tag.visible = !joined
    const talks = line && line.id === body.id && line.until > clock
    // Al que habla se le ve la cara.
    const calm = !fighting && escort.speed < 0.15
    const yaw = talks && calm ? Math.atan2(here.x - escort.x, here.z - escort.z) : escort.yaw
    const now = {
      id: body.id,
      strolls: true,
      squad: true,
      at: body.at,
      yaw,
      act: fighting && escort.fighting ? 'fight' : escort.speed > 0.15 ? 'walk' : 'idle',
      speed: escort.speed,
      with: 'heroe',
      held: false,
      weary: !joined && !!ally && ally.hp <= 0,
      say: talks ? line : null,
      fight: fighting ? { foe: duel.foe, swings: duel.swings, hurts: duel.hurts } : null
    }
    const { entry, folk } = body
    if (folk) folk.update(clock, null, new Map([[body.id, now]]))
    if (!entry.rig && !entry.body && (!folk || clock - body.since > PATIENCE)) {
      entry.body = ctx.figure(entry.npc.color)
      body.group.add(entry.body)
    }
    if (!entry.rig && entry.body) entry.body.rotation.y = yaw
  }

  return {
    update,
    drop,
    /**
     * La gente del mapa sin el: el que termina su contrato en la pradera ya volvio a su
     * ronda, y no se lo ve dos veces mientras se despide.
     */
    apart: (folk) => (body && folk ? folk.filter((one) => one.id !== body.id) : folk),
    mate: () => (visible() && body.duel && body.duel.joins ? mate : null),
    /** Lo que dice ahora, para su globo (globos.js), o null. */
    talker() {
      if (!body || !line || line.id !== body.id || line.until <= clock) return null
      const { x, y, z } = body.group.position
      return { id: line.id, text: line.text, at: { x, y: y + body.tag.position.y + 0.25, z } }
    },
    /** Para las pruebas. */
    info() {
      if (!body) return null
      const { escort, duel } = body
      const fighter = mate.fighter()
      return {
        id: body.id,
        visible: body.group.visible,
        leaving: leaving > 0,
        at: [escort.x, escort.z].map((n) => Number(n.toFixed(2))),
        hero: [ctx.hero.position.x, ctx.hero.position.z].map((n) => Number(n.toFixed(2))),
        speed: Number(escort.speed.toFixed(2)),
        yaw: Number(escort.yaw.toFixed(2)),
        duel: duel && { ...duel },
        folk: body.folk ? body.folk.info().list[0] : null,
        fighter: fighter ? fighter.info() : null,
        says: line && line.until > clock ? line.text[0] : ''
      }
    }
  }
}
