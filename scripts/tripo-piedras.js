// Las piedras de viaje en 3D (lib/discovery.js): en cada una del mapa que se ve,
// un circulo de runas en el piso y una piedra que flota encima, a la altura de
// la cabeza para que el heroe pueda pararse en el circulo. Encendida (cian, con
// una columna de luz como la de las puertas) si ya se descubrio; apagada si no.
//
// La pagina (tripo-heroe.html) la arma una vez con createWaystones() y en cada
// cuadro llama sync(world, st, time): world es { map, built } del mapa en
// pantalla (o null) y st el estado del juego (tripo-estado.js live). Lo que pone
// va dentro de world.built.group, asi se va con el mapa al dejarlo.
//
// Aca no se decide nada: donde estan y cuales se conocen lo dice el juego.
import * as THREE from 'three'

// Los colores: encendida como las marcas del mapa (tripo-atlas.mjs MARK.way).
const LIT = 0x6fe3ff
const DIM = 0x6c7478
// A que altura flota la piedra y cuanto sube y baja.
const FLOAT = 2.35
const BOB = 0.08

export function createWaystones() {
  // Las geometrias y los materiales se comparten entre todas las piedras.
  const slab = new THREE.CylinderGeometry(0.62, 0.7, 0.08, 24)
  const ring = new THREE.RingGeometry(0.66, 0.82, 40).rotateX(-Math.PI / 2)
  const inner = new THREE.RingGeometry(0.3, 0.36, 6).rotateX(-Math.PI / 2)
  const crystal = new THREE.OctahedronGeometry(0.2, 0).scale(0.8, 1.5, 0.8)
  const beam = new THREE.CylinderGeometry(0.06, 0.06, FLOAT, 8, 1, true)
  const stone = new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: 0.9 })
  // forceSinglePass: sin eso three.js dibuja lo transparente de dos caras en dos
  // pasadas y revisa su shader de nuevo en cada una, en todos los cuadros. En algo
  // de un color plano se ve igual.
  const glow = (color, opacity) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true
    })
  const lit = { ring: glow(LIT, 0.9), beam: glow(LIT, 0.22) }
  const dim = { ring: glow(DIM, 0.55) }
  const gem = {
    lit: new THREE.MeshStandardMaterial({
      color: LIT,
      emissive: LIT,
      emissiveIntensity: 1.4,
      roughness: 0.25
    }),
    dim: new THREE.MeshStandardMaterial({ color: DIM, roughness: 0.6 })
  }

  // Lo que hay puesto ahora: el mapa, su grupo y una entrada por piedra.
  let shown = null

  function build(world, list) {
    const group = new THREE.Group()
    group.name = 'piedras-de-viaje'
    const items = list.map((entry) => {
      const at = world.built.toWorld(entry.x, entry.y)
      const root = new THREE.Group()
      root.position.set(at.x, 0, at.z)
      const base = new THREE.Mesh(slab, stone)
      base.position.y = 0.04
      base.receiveShadow = true
      const halo = new THREE.Mesh(ring, dim.ring)
      halo.position.y = 0.09
      const mark = new THREE.Mesh(inner, dim.ring)
      mark.position.y = 0.09
      const gemMesh = new THREE.Mesh(crystal, gem.dim)
      gemMesh.position.y = FLOAT
      gemMesh.castShadow = true
      const light = new THREE.Mesh(beam, lit.beam)
      light.position.y = FLOAT / 2
      root.add(base, halo, mark, gemMesh, light)
      group.add(root)
      return {
        id: entry.id,
        root,
        halo,
        mark,
        gem: gemMesh,
        light,
        known: null,
        phase: entry.x * 0.7
      }
    })
    world.built.group.add(group)
    return { world, group, items, key: list.map((entry) => entry.id).join(',') }
  }

  /**
   * @param {{map: string, built: {group: object, toWorld: Function}}|null} world
   * @param {object|null} st - tripo-estado.js live, o null
   * @param {number} [time] - segundos, para que la piedra flote
   */
  function sync(world, st, time = 0) {
    const list =
      world && st && st.atlas && Array.isArray(st.atlas.waystones)
        ? st.atlas.waystones.filter((entry) => entry.region === world.map)
        : []
    const key = list.map((entry) => entry.id).join(',')
    if (shown && (shown.world !== world || shown.key !== key)) {
      // Si el mapa sigue en pantalla, se saca; si no, se fue con su grupo.
      if (shown.group.parent) shown.group.parent.remove(shown.group)
      shown = null
    }
    if (!list.length) return
    if (!shown) shown = build(world, list)
    for (const item of shown.items) {
      const entry = list.find((candidate) => candidate.id === item.id)
      const known = !!(entry && entry.known)
      if (known !== item.known) {
        item.known = known
        item.halo.material = known ? lit.ring : dim.ring
        item.mark.material = known ? lit.ring : dim.ring
        item.gem.material = known ? gem.lit : gem.dim
        item.light.visible = known
      }
      item.gem.position.y = FLOAT + Math.sin(time * 1.6 + item.phase) * BOB
      item.gem.rotation.y = time * (known ? 0.9 : 0.25) + item.phase
      item.mark.rotation.y = -time * 0.3
    }
  }

  return { sync }
}
