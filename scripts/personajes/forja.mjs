// Una espada simple, o una jabalina, para el que pelea con eso y no trae ninguna. Va en la misma malla:
// cada cara toma el color de un punto de la textura del personaje, el mas parecido al que
// pide la tabla, asi que no hace falta otra textura.
import * as THREE from '../../vendor/three/three.core.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

// Con el cuerpo de 1 de alto. `y` va desde la punta del pomo, con la hoja hacia arriba.
const PUNO = [0.03, 0.13]
const CRUZ = [0.13, 0.15]
const HOJA = [0.15, 0.5]
const LARGO = 0.56

// Una caja de medio ancho x y medio fondo z, entre dos alturas.
const caja = ([low, high], x, z, color) => {
  const at = (y) => [V(-x, y, -z), V(x, y, -z), V(x, y, z), V(-x, y, z)]
  const [a, b] = [at(low), at(high)]
  const sides = [0, 1, 2, 3].map((k) => [a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]])
  return [...sides, [a[0], a[1], a[2], a[3]], [b[3], b[2], b[1], b[0]]].map((face) => [color, face])
}

// La hoja: un rombo que se afina en la punta.
function hoja(color, [low, high, top] = [...HOJA, LARGO], ancho = [0.026, 0.021]) {
  const at = (y, x, z) => [V(-x, y, 0), V(0, y, -z), V(x, y, 0), V(0, y, z)]
  const [a, b] = [at(low, ancho[0], 0.008), at(high, ancho[1], 0.006)]
  const tip = V(0, top, 0)
  return [0, 1, 2, 3].flatMap((k) => [
    [color, [a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]]],
    [color, [b[k], tip, b[(k + 1) % 4]]]
  ])
}

// Cada forma: sus caras con los tres colores de la tabla, y a que altura se toma.
const FORMAS = {
  espada: {
    agarre: (PUNO[0] + PUNO[1]) / 2 / LARGO,
    caras: ({ acero, bronce, cuero }) => [
      ...hoja(acero),
      ...caja(CRUZ, 0.058, 0.012, bronce),
      ...caja(PUNO, 0.011, 0.011, cuero),
      ...caja([0, PUNO[0]], 0.018, 0.016, bronce)
    ]
  },
  jabalina: {
    agarre: 0.52,
    caras: ({ acero, bronce, cuero }) => [
      ...hoja(acero, [0.74, 0.79, 0.9], [0.012, 0.024]),
      ...caja([0.7, 0.75], 0.012, 0.012, bronce),
      ...caja([0.42, 0.52], 0.0105, 0.0105, bronce),
      ...caja([0, 0.74], 0.0085, 0.0085, cuero)
    ]
  }
}

// El punto de la textura mas parecido a un color, en coordenadas de textura.
async function buscar(sharp, image, colors) {
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return colors.map((color) => {
    const want = [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16))
    let [best, at] = [Infinity, 0]
    for (let i = 0; i < info.width * info.height; i += 7) {
      const d = want.reduce((sum, value, k) => sum + (data[i * 3 + k] - value) ** 2, 0)
      if (d < best) [best, at] = [d, i]
    }
    return [
      ((at % info.width) + 0.5) / info.width,
      (Math.floor(at / info.width) + 0.5) / info.height
    ]
  })
}

/**
 * Suma un arma a la malla, parada al costado del cuerpo, y devuelve la caja que la encierra
 * y a que altura se toma, de 0 a 1. `acero`, `bronce` y `cuero` son los colores de la hoja,
 * los herrajes y el mango. Con `en` ({ p, giro }) queda ahi, en grados, atada a la espalda.
 */
export async function forjar({ doc, malla, sharp }, forma, colores, en = null) {
  const [texture] = doc.getRoot().listTextures()
  const names = ['acero', 'bronce', 'cuero']
  const spots = await buscar(
    sharp,
    texture.getImage(),
    names.map((name) => colores[name])
  )
  const { agarre, caras } = FORMAS[forma]
  const faces = caras(Object.fromEntries(names.map((name, k) => [name, spots[k]])))
  const giro = new THREE.Matrix4()
  if (en) {
    giro.makeRotationFromEuler(new THREE.Euler(...en.giro.map(THREE.MathUtils.degToRad)))
    giro.setPosition(...en.p)
  }
  // Lejos de la mano: ponerEnMano la lleva.
  const away = en ? V() : V(0.75, 0.2, 0)
  const box = new THREE.Box3()
  for (const [uv, face] of faces) {
    const first = malla.p.length
    const normal = V()
      .crossVectors(V().subVectors(face[1], face[0]), V().subVectors(face[2], face[0]))
      .normalize()
    // Hacia afuera, venga como venga la cara.
    const medio = face.reduce((sum, p) => sum.add(p), V()).divideScalar(face.length)
    const flip =
      normal.dot(V(medio.x, face.length === 4 && !normal.x && !normal.z ? normal.y : 0, medio.z)) <
      0
    if (flip) normal.negate()
    for (const p of face) {
      const at = p.clone().applyMatrix4(giro).add(away)
      box.expandByPoint(at)
      malla.p.push(at)
      malla.n.push(normal.clone().transformDirection(giro))
      malla.uv = [...malla.uv, ...uv]
      malla.pesos.push(new Map([[en ? 'Spine' : 'Hips', 1]]))
    }
    for (let k = 2; k < face.length; k++) {
      malla.tri.push(first, ...(flip ? [first + k, first + k - 1] : [first + k - 1, first + k]))
    }
  }
  const room = 0.001
  const dentro = [box.min.subScalar(room).toArray(), box.max.addScalar(room).toArray()]
  return { dentro, agarre }
}
