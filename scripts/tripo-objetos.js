// Los objetos de los campamentos y de la cripta: carpas, escudos, calaveras, totems,
// cofres, barriles, pilares, antorchas y estandartes. Las formas pintadas salen de
// assets/naturaleza/objetos.glb, que hace scripts/naturaleza/objetos.py en el estilo de
// los personajes. El archivo se baja la primera vez que un lugar lo pide y queda.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { plantMaterial } from './plantas.js'

const OBJECTS_FILE = 'assets/naturaleza/objetos.glb'

// Lo chico va colgado de algo mas grande: su sombra no se nota y costaria dibujarlo dos veces.
const SMALL = new Set(['calavera', 'calavera-cuernos', 'escudo'])

let file = null

/** Las formas por nombre y su pintura: { shapes, map }. Si falla, se pide otra vez. */
function objectKit() {
  if (!file) {
    file = new GLTFLoader().loadAsync(OBJECTS_FILE).then(({ scene }) => {
      const kit = { shapes: new Map(), map: null }
      for (const mesh of scene.children) {
        const { geometry } = mesh
        geometry.setAttribute('tint', geometry.attributes._tint)
        geometry.deleteAttribute('_tint')
        geometry.userData.shared = true
        kit.shapes.set(mesh.name, geometry)
        kit.map = mesh.material.map
        kit.map.userData.shared = true
      }
      return kit
    })
    file.catch(() => (file = null))
  }
  return file
}

/** El material de los objetos: lo que se tine toma el color de su copia. */
export const objectMaterial = (map) => plantMaterial({ value: 0 }, { map, roughness: 0.88 })

/**
 * Cuelga de `group` los objetos de `props`, un Map de nombre a [{ x, y, z, ry, rx, s (un
 * numero o [x, y, z]) }], un InstancedMesh por nombre. `tone(color, item, i, name)` pone el
 * color de la copia: el de lo que se tine o, en la cripta, la luz. `dress(map)` da el
 * material. Si el mapa ya se fue (`alive`) no hace nada, y lo que no llega va a `spare`.
 * Devuelve una promesa.
 */
export function placeObjects(
  group,
  props,
  {
    tone = () => null,
    dress = objectMaterial,
    alive = () => true,
    spare = null,
    shadow = true,
    prefix = ''
  }
) {
  const place = ({ shapes, map }) => {
    if (!alive()) return
    const material = dress(map)
    const matrix = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const euler = new THREE.Euler(0, 0, 0, 'YXZ')
    const at = new THREE.Vector3()
    const size = new THREE.Vector3()
    const color = new THREE.Color()
    for (const [name, items] of props) {
      const geometry = shapes.get(name)
      if (!geometry) throw new Error('falta ' + name)
      const mesh = new THREE.InstancedMesh(geometry, material, items.length)
      items.forEach((item, i) => {
        const { s = 1 } = item
        turn.setFromEuler(euler.set(item.rx || 0, item.ry || 0, 0))
        if (Array.isArray(s)) size.set(...s)
        else size.setScalar(s)
        mesh.setMatrixAt(i, matrix.compose(at.set(item.x, item.y || 0, item.z), turn, size))
        mesh.setColorAt(i, tone(color.setRGB(1, 1, 1), item, i, name) || color)
      })
      mesh.computeBoundingSphere()
      mesh.castShadow = shadow && !SMALL.has(name)
      mesh.receiveShadow = shadow
      mesh.name = prefix + name
      group.add(mesh)
    }
  }
  return objectKit()
    .then(place)
    .catch((error) => {
      console.warn('sin los objetos pintados:', error.message)
      if (spare && alive()) spare()
    })
}
