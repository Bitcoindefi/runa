// Los seres del monte en 3D (monte-3d.js): el Carancho, el ave, el jaguar, Frente de
// hierro y Pata de lanza. La fuente los nombra y no los describe: como se ven lo
// invento el juego (docs/norte.md). Todos miran hacia +z y se mueven con `pose`.
import * as THREE from 'three'
import { Kit, plain, see, surface, limb, boulder, moved, join, ease } from './norte-comun.js'

const hang = (parent, x = 0, y = 0, z = 0) => {
  const joint = new THREE.Group()
  joint.position.set(x, y, z)
  parent.add(joint)
  return joint
}

const wear = (parent, geometry, material) => {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

/** Lleva cada numero de `now` hacia el de `goal`, y a cero lo que `goal` no nombra. */
function follow(now, goal, k) {
  for (const name of Object.keys(now)) now[name] += ((goal[name] || 0) - now[name]) * k
}

// --- Las aves -----------------------------------------------------------------------

/**
 * Un ave de rapina. `look` son sus colores; `size`, cuanto mide de punta a punta de
 * las alas, mas o menos la mitad en metros.
 */
export function raptor(look, size = 1) {
  const root = new THREE.Group()
  const body = hang(root)
  const matte = see(plain({ roughness: 0.8, side: THREE.DoubleSide }))
  const kit = new Kit()
  kit.ball(0.27, 0, 0, 0, look.body, { detail: 2, sy: 0.86, sz: 1.75 })
  kit.ball(0.22, 0, 0.02, 0.3, look.breast, { detail: 2, sy: 0.95, sz: 1.2 })
  kit.ball(0.155, 0, 0.17, 0.55, look.neck, { detail: 2, sz: 1.25 })
  kit.ball(0.135, 0, 0.28, 0.68, look.neck, { detail: 2, sz: 1.15 })
  // La capucha, con el penacho para atras.
  kit.ball(0.125, 0, 0.345, 0.655, look.cap, { detail: 2, sy: 0.7, sz: 1.25 })
  kit.cone(0.06, 0.24, 5, 0, 0.36, 0.46, look.cap, { rx: -1.9 })
  // La cara y el pico, que termina en gancho.
  kit.ball(0.075, 0, 0.27, 0.8, look.face, { detail: 1, sz: 1.2 })
  kit.cone(0.05, 0.17, 6, 0, 0.26, 0.92, look.beak, { rx: 1.6 })
  kit.cone(0.026, 0.09, 5, 0, 0.21, 0.985, look.beak, { rx: 2.8 })
  for (const x of [-0.105, 0.105]) kit.ball(0.024, x, 0.31, 0.735, look.eye, { glow: look.shine })
  // La cola, en abanico, con la banda oscura en la punta.
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.13
    kit.box(0.1, 0.02, 0.62, Math.sin(a) * -0.72, -0.01, -0.35 - Math.cos(a) * 0.4, look.tail, {
      ry: a
    })
    kit.box(0.105, 0.024, 0.14, Math.sin(a) * -1.02, -0.01, -0.35 - Math.cos(a) * 0.7, look.tip, {
      ry: a
    })
  }
  wear(body, kit.geometry(), matte)
  const wings = [-1, 1].map((side) => {
    const inner = hang(body, side * 0.17, 0.12, 0.14)
    const near = new Kit()
    near.box(0.86, 0.05, 0.2, side * 0.42, 0, 0.08, look.body, { ry: side * 0.08 })
    for (let i = 0; i < 7; i++) {
      const x = side * (0.08 + i * 0.12)
      near.box(0.13, 0.018, 0.56, x, -0.012, -0.24, i % 2 ? look.wing : look.body)
    }
    wear(inner, near.geometry(), matte)
    const outer = hang(inner, side * 0.85, 0, 0.05)
    const far = new Kit()
    far.box(0.42, 0.04, 0.15, side * 0.2, 0, 0.04, look.body, { ry: side * 0.2 })
    for (let i = 0; i < 7; i++) {
      const a = side * (0.1 + i * 0.2)
      const long = 0.66 + i * 0.045
      const from = [side * (0.05 + i * 0.055), -0.005 * i, -0.02]
      far.box(
        0.1,
        0.014,
        long,
        from[0] + Math.sin(a) * long * 0.5,
        from[1],
        from[2] - Math.cos(a) * long * 0.5,
        i > 2 ? look.tip : look.wing,
        { ry: -a }
      )
    }
    wear(outer, far.geometry(), matte)
    return { inner, outer, side }
  })
  // Posada, las alas van plegadas contra el cuerpo.
  const folded = new Kit()
  for (const side of [-1, 1]) {
    folded.ball(0.2, side * 0.17, 0.05, -0.12, look.wing, { detail: 2, sx: 0.55, sy: 0.8, sz: 2.3 })
    folded.box(0.07, 0.05, 0.62, side * 0.12, 0.02, -0.5, look.tip, { ry: side * 0.12 })
  }
  const rest = wear(body, folded.geometry(), matte)
  const legs = [-1, 1].map((side) => {
    const leg = hang(body, side * 0.12, -0.16, 0.02)
    const foot = new Kit()
    foot.cyl(0.07, 0.035, 0.18, 6, 0, -0.06, 0, look.body)
    foot.cyl(0.024, 0.02, 0.24, 5, 0, -0.24, 0, look.leg)
    for (const a of [-0.5, 0, 0.5, Math.PI]) {
      foot.stick([0, -0.35, 0], [Math.sin(a) * 0.12, -0.37, Math.cos(a) * 0.12], 0.018, look.leg, {
        tip: 0.006
      })
    }
    wear(leg, foot.geometry(), matte)
    return leg
  })
  root.scale.setScalar(size)
  let beat = 0
  /** `flap` (0 a 1) cuanto aletea, `perch` si esta en el suelo, `dive` alas atras. */
  function pose(dt, { flap = 1, perch = false, dive = 0, rate = 8 } = {}) {
    beat += dt * rate * (0.35 + flap * 0.65)
    rest.visible = perch
    for (const { inner, outer, side } of wings) {
      inner.visible = !perch
      const up = Math.sin(beat) * 0.62 * flap + 0.1
      inner.rotation.set(0, side * dive * 0.75, side * up)
      outer.rotation.set(0, side * dive * 0.9, side * (Math.sin(beat - 0.9) * 0.6 * flap - 0.04))
    }
    legs.forEach((leg) => (leg.rotation.x = perch ? 0 : 1.15 - dive * 1.6))
    body.rotation.x = perch ? -0.42 : dive * 0.75 - flap * 0.1
    body.position.y = perch ? 0.52 : Math.sin(beat + 2.6) * 0.09 * flap
  }
  return { root, pose }
}

// Los colores del pajaro de verdad: capucha negra, cuello claro y cara naranja.
export const CARANCHO = {
  body: 0x3a2b20,
  breast: 0x9c8868,
  neck: 0xe6d9bb,
  cap: 0x17120f,
  face: 0xe0632a,
  beak: 0xb9c6cc,
  eye: 0x2a1408,
  shine: 0,
  wing: 0x4b382a,
  tip: 0xd8ccb0,
  tail: 0xe2d6ba,
  leg: 0xe0a83a
}
export const DEVOURER = {
  body: 0x1c1a22,
  breast: 0x2c2430,
  neck: 0x5a1f22,
  cap: 0x131118,
  face: 0x8c2c24,
  beak: 0x2a2620,
  eye: 0xffb020,
  shine: 2.4,
  wing: 0x26222e,
  tip: 0x4a1c20,
  tail: 0x1a1820,
  leg: 0x6d6250
}

// --- El jaguar ------------------------------------------------------------------------

export function jaguar() {
  const root = new THREE.Group()
  const body = hang(root, 0, 0.92, 0)
  const fur = surface('pelt', { roughness: 0.8 })
  const bare = plain({ roughness: 0.6 })
  const gold = 0xc98a35
  const pale = 0xe2c48e
  const kit = new Kit()
  kit.ball(0.36, 0, 0, 0.02, gold, { detail: 3, sy: 0.92, sz: 1.9 })
  kit.ball(0.37, 0, 0.05, 0.52, gold, { detail: 3, sy: 1, sz: 0.95 })
  kit.ball(0.35, 0, 0.04, -0.54, gold, { detail: 3, sy: 1.02, sz: 0.95 })
  kit.ball(0.27, 0, -0.17, 0.05, pale, { detail: 2, sy: 0.8, sz: 2.2 })
  kit.cyl(0.2, 0.27, 0.42, 10, 0, 0.17, 0.83, gold, { rx: 1.05 })
  wear(body, kit.geometry(), fur)
  const head = hang(body, 0, 0.3, 1.02)
  const skull = new Kit()
  skull.ball(0.235, 0, 0, 0, gold, { detail: 3, sy: 0.92, sz: 1.05 })
  for (const x of [-0.16, 0.16]) skull.ball(0.075, x, 0.19, -0.06, gold, { detail: 1, sz: 0.5 })
  wear(head, skull.geometry(), fur)
  const face = new Kit()
  face.ball(0.13, 0, -0.06, 0.2, pale, { detail: 2, sx: 1.12, sy: 0.75 })
  face.ball(0.05, 0, 0.005, 0.32, 0x3a1c18, { detail: 1, sy: 0.7 })
  for (const x of [-0.095, 0.095]) {
    face.ball(0.034, x, 0.065, 0.195, 0xf2c542, { detail: 1, glow: 0.9 })
    face.ball(0.017, x, 0.065, 0.226, 0x0c0806, { detail: 0 })
    face.cone(0.02, 0.09, 4, x * 0.6, -0.15, 0.275, 0xf6efdc, { rx: Math.PI })
  }
  wear(head, face.geometry(), bare)
  const jaw = hang(head, 0, -0.1, 0.06)
  const chin = new Kit()
  chin.ball(0.105, 0, -0.03, 0.13, pale, { detail: 2, sy: 0.5, sz: 1.25 })
  wear(jaw, chin.geometry(), bare)
  const legs = []
  for (const z of [0.56, -0.58]) {
    for (const side of [-1, 1]) {
      const hip = hang(body, side * 0.23, -0.06, z)
      const thigh = new Kit()
      thigh.cyl(0.15, 0.095, 0.48, 8, 0, -0.2, 0, gold, { rx: z > 0 ? 0 : 0.15 })
      wear(hip, thigh.geometry(), fur)
      const knee = hang(hip, 0, -0.42, z > 0 ? 0 : -0.05)
      const shin = new Kit()
      shin.cyl(0.085, 0.07, 0.42, 8, 0, -0.19, 0, gold)
      shin.ball(0.11, 0, -0.4, 0.06, pale, { detail: 1, sy: 0.55, sz: 1.35 })
      wear(knee, shin.geometry(), fur)
      legs.push({ hip, knee, front: z > 0, side })
    }
  }
  const tail = []
  let from = hang(body, 0, 0.14, -0.86)
  for (let i = 0; i < 5; i++) {
    const kitTail = new Kit()
    kitTail.cyl(
      0.06 - i * 0.006,
      0.066 - i * 0.006,
      0.27,
      7,
      0,
      0,
      -0.12,
      i > 3 ? 0x1c130c : gold,
      {
        rx: Math.PI / 2
      }
    )
    wear(from, kitTail.geometry(), fur)
    tail.push(from)
    from = hang(from, 0, 0, -0.24)
  }
  const now = { low: 0, lean: 0, roll: 0, reach: 0, jaw: 0, head: 0, y: 0 }
  /** `go` de 0 a 1 y `stride` mueven las patas; el resto, la postura. */
  function pose(goal, dt, time, { stride = 0, go = 0, rate = 9 } = {}) {
    follow(now, goal, ease(dt, rate))
    body.position.y = 0.92 - now.low * 0.36 + now.y
    body.rotation.set(now.lean, 0, now.roll)
    legs.forEach(({ hip, knee, front, side }, i) => {
      const swing = Math.sin(stride + (i % 3 === 0 ? 0 : Math.PI)) * go
      const bend = now.low * (front ? 0.95 : 0.8)
      hip.rotation.x =
        swing * 0.62 + (front ? -now.reach : now.reach) - (front ? -bend : bend) * 0.9
      knee.rotation.x = Math.max(0, -swing) * 0.7 + (front ? -bend * 1.6 : bend * 1.7)
      hip.rotation.z = side * Math.abs(now.roll) * 0.25
    })
    head.rotation.set(now.head - now.lean * 0.7, Math.sin(time * 1.3) * 0.12, 0)
    jaw.rotation.x = 0.05 + now.jaw * 0.6
    tail.forEach((joint, i) => {
      joint.rotation.x = i === 0 ? -0.35 : 0.16 - i * 0.11
      joint.rotation.y = Math.sin(time * 2.4 - i * 0.7) * 0.24
    })
  }
  return { root, pose }
}

// --- Los dos gigantes --------------------------------------------------------------------

/** Una figura parada: caderas, torso, cabeza y brazos en grupos que giran. */
function stander(spec) {
  const root = new THREE.Group()
  const hips = hang(root, 0, spec.hip, 0)
  const chest = hang(hips, 0, 0.12, 0)
  const head = hang(chest, 0, spec.neck, 0.06)
  const arms = [-1, 1].map((side) => {
    const shoulder = hang(chest, side * spec.wide, spec.neck - 0.26, 0)
    return { shoulder, elbow: hang(shoulder, 0, -spec.arm, 0), side }
  })
  const legs = [-1, 1].map((side) => {
    const hip = hang(hips, side * spec.stance, 0, 0)
    return { hip, knee: hang(hip, 0, -spec.leg, 0), side }
  })
  const now = {
    lean: 0,
    y: 0,
    roll: 0,
    twist: 0,
    head: 0,
    armL: 0,
    armR: 0,
    outL: 0,
    outR: 0,
    elbowL: 0,
    elbowR: 0,
    hipL: 0,
    hipR: 0,
    kneeL: 0,
    kneeR: 0
  }
  function pose(goal, dt, rate = 9) {
    follow(now, goal, ease(dt, rate))
    hips.position.y = spec.hip + now.y
    hips.rotation.set(0, 0, now.roll)
    chest.rotation.set(now.lean, now.twist, 0)
    head.rotation.x = now.head
    arms.forEach(({ shoulder, elbow, side }, i) => {
      shoulder.rotation.set(i ? now.armR : now.armL, 0, side * (0.12 + (i ? now.outR : now.outL)))
      elbow.rotation.x = -(0.2 + (i ? now.elbowR : now.elbowL))
    })
    legs.forEach(({ hip, knee }, i) => {
      hip.rotation.x = i ? now.hipR : now.hipL
      knee.rotation.x = i ? now.kneeR : now.kneeL
    })
  }
  return { root, hips, chest, head, arms, legs, pose }
}

/** El andar de una figura parada, para sumarle a su postura. */
export function walk(stride, go) {
  const swing = Math.sin(stride)
  return {
    lean: 0.06 + go * 0.1,
    hipL: -swing * 0.5 * go,
    hipR: swing * 0.5 * go,
    kneeL: 0.08 + Math.max(0, -Math.cos(stride)) * 0.75 * go,
    kneeR: 0.08 + Math.max(0, Math.cos(stride)) * 0.75 * go,
    armL: swing * 0.42 * go,
    armR: -swing * 0.42 * go,
    y: -Math.abs(swing) * 0.08 * go,
    roll: Math.cos(stride) * 0.05 * go
  }
}

/** Frente de hierro: tierra y raices, con una placa de hierro por frente. */
export function ironBrow() {
  const heat = { value: 0 }
  const clay = surface('stone')
  const iron = surface('stone', { heat, metalness: 0.55, roughness: 0.48 })
  const lit = plain({ roughness: 0.5 })
  const one = stander({ hip: 1.32, neck: 1.42, wide: 0.86, arm: 0.74, stance: 0.4, leg: 0.62 })
  const [skin, dark] = [0x6b4630, 0x4c3222]
  wear(
    one.chest,
    join([
      moved(boulder(11, 0.92, 0.74, 0.62, skin), 0, 0.88, 0),
      moved(boulder(12, 0.66, 0.5, 0.5, dark), 0, 0.22, 0.02),
      moved(boulder(13, 0.42, 0.36, 0.4, skin), -0.78, 1.16, 0),
      moved(boulder(14, 0.42, 0.36, 0.4, skin), 0.78, 1.16, 0)
    ]),
    clay
  )
  wear(one.head, moved(boulder(15, 0.36, 0.36, 0.38, dark), 0, 0.12, 0.06), clay)
  // La placa: mas ancha que la cara, con remaches y el borde de abajo gastado.
  const plate = [
    tintBox(0.98, 0.62, 0.3, 0x59606a, 0, 0.44, 0.36, -0.12),
    tintBox(1.1, 0.13, 0.36, 0x454b54, 0, 0.13, 0.38, -0.12),
    tintBox(0.8, 0.1, 0.32, 0x6e7680, 0, 0.77, 0.33, -0.12)
  ]
  for (const x of [-0.38, -0.13, 0.13, 0.38]) {
    plate.push(moved(boulder(20, 0.05, 0.05, 0.04, 0x8a929c, { detail: 1 }), x, 0.6, 0.53))
  }
  wear(one.head, join(plate), iron)
  const eyes = new Kit()
  for (const x of [-0.15, 0.15]) eyes.ball(0.055, x, 0.02, 0.42, 0xff8a2a, { detail: 1, glow: 2 })
  const glare = new THREE.MeshBasicMaterial({ color: 0xffa040 })
  wear(one.head, eyes.geometry(), glare).castShadow = false
  one.arms.forEach(({ shoulder, elbow, side }, i) => {
    wear(
      shoulder,
      limb(
        [
          [0, 0.05, 0, 0.27],
          [side * 0.05, -0.78, 0, 0.21]
        ],
        skin
      ),
      clay
    )
    wear(
      elbow,
      join([
        limb(
          [
            [0, 0.05, 0, 0.22],
            [0, -0.62, 0, 0.26]
          ],
          dark
        ),
        moved(boulder(30 + i, 0.3, 0.27, 0.3, skin), 0, -0.76, 0.02)
      ]),
      clay
    )
  })
  one.legs.forEach(({ hip, knee }, i) => {
    wear(
      hip,
      limb(
        [
          [0, 0.08, 0, 0.32],
          [0, -0.64, 0, 0.27]
        ],
        dark
      ),
      clay
    )
    wear(
      knee,
      join([
        limb(
          [
            [0, 0.05, 0, 0.27],
            [0, -0.52, 0, 0.25]
          ],
          skin
        ),
        moved(boulder(40 + i, 0.31, 0.16, 0.42, dark), 0, -0.58, 0.1)
      ]),
      clay
    )
  })
  return { ...one, heat, lit }
}

function tintBox(w, h, d, hex, x, y, z, rx = 0) {
  const kit = new Kit()
  kit.box(w, h, d, x, y, z, hex, { rx })
  const g = kit.geometry()
  g.deleteAttribute('glow')
  return g
}

/** Pata de lanza: alto y flaco como un palo, con una pierna que es una lanza. */
export function spearLeg() {
  const bark = surface('bark')
  const bone = surface('stone', { roughness: 0.5 })
  const one = stander({ hip: 2.16, neck: 1.5, wide: 0.5, arm: 0.95, stance: 0.24, leg: 1.04 })
  const [skin, dark] = [0x7a6248, 0x4d3a28]
  wear(
    one.chest,
    join([
      limb(
        [
          [0, -0.1, 0, 0.27],
          [0.03, 0.5, 0.03, 0.2],
          [0, 1.02, 0, 0.36],
          [0, 1.4, 0.02, 0.3]
        ],
        skin,
        8
      ),
      limb(
        [
          [-0.55, 1.28, 0, 0.13],
          [0.55, 1.28, 0, 0.13]
        ],
        dark
      ),
      limb(
        [
          [0, 1.36, 0, 0.13],
          [0, 1.58, 0.05, 0.12]
        ],
        dark
      )
    ]),
    bark
  )
  // La cabeza, larga, con astillas en vez de pelo.
  const skull = [moved(boulder(51, 0.21, 0.32, 0.25, skin), 0, 0.26, 0.04)]
  for (let i = 0; i < 7; i++) {
    const a = -1.2 + i * 0.4
    skull.push(
      limb(
        [
          [Math.sin(a) * 0.14, 0.44, -0.02, 0.045],
          [Math.sin(a) * 0.3, 0.72 - Math.abs(a) * 0.12, -0.14, 0.006]
        ],
        dark,
        4
      )
    )
  }
  wear(one.head, join(skull), bark)
  const eyes = new Kit()
  for (const x of [-0.085, 0.085]) eyes.ball(0.04, x, 0.3, 0.27, 0xfff0b0, { detail: 1 })
  const glare = new THREE.MeshBasicMaterial({ color: 0xf4e08a })
  wear(one.head, eyes.geometry(), glare).castShadow = false
  one.arms.forEach(({ shoulder, elbow, side }) => {
    wear(
      shoulder,
      limb(
        [
          [0, 0.02, 0, 0.12],
          [side * 0.03, -0.96, 0, 0.085]
        ],
        skin
      ),
      bark
    )
    const hand = [
      limb(
        [
          [0, 0.03, 0, 0.09],
          [0, -0.86, 0, 0.065]
        ],
        dark
      )
    ]
    for (const x of [-0.07, 0, 0.07]) {
      hand.push(
        limb(
          [
            [x * 0.6, -0.84, 0, 0.035],
            [x * 1.6, -1.12, 0.06, 0.01]
          ],
          skin,
          4
        )
      )
    }
    wear(elbow, join(hand), bark)
  })
  const [left, right] = one.legs
  wear(
    left.hip,
    limb(
      [
        [0, 0.06, 0, 0.18],
        [0, -1.05, 0, 0.12]
      ],
      skin
    ),
    bark
  )
  wear(
    left.knee,
    join([
      limb(
        [
          [0, 0.03, 0, 0.125],
          [0, -1, 0, 0.09]
        ],
        dark
      ),
      moved(boulder(61, 0.14, 0.09, 0.27, skin), 0, -1.04, 0.1)
    ]),
    bark
  )
  wear(
    right.hip,
    limb(
      [
        [0, 0.06, 0, 0.18],
        [0, -1.05, 0, 0.11]
      ],
      skin
    ),
    bark
  )
  // La lanza: de la rodilla para abajo, astil y punta.
  const tip = new THREE.OctahedronGeometry(0.15, 0).scale(0.75, 2.9, 0.34)
  wear(
    right.knee,
    limb(
      [
        [0, 0.05, 0, 0.115],
        [0, -0.7, 0, 0.075]
      ],
      dark
    ),
    bark
  )
  const kit = new Kit()
  kit.add(tip, 0xd9d2c0, 0, -0.86, 0)
  kit.cyl(0.1, 0.1, 0.09, 8, 0, -0.55, 0, 0xb9a27a)
  const point = kit.geometry()
  point.deleteAttribute('glow')
  wear(right.knee, point, bone)
  return one
}
