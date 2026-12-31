// Los cuerpos del heroe en la pagina (lib/cuerpos.js dice cuales hay). Salen del horno de
// personajes (scripts/personajes/heroes.mjs): 1 de alto, parados en y = 0, mirando a +z,
// con sus pasos y todos los golpes, y un nodo `Arma` en la mano izquierda por donde pasa
// lo que lleva. Aca se los pone a su tamano, se les cambian los colores y se les acomoda lo
// que se cuelga: el arma, el escudo, el yelmo y los cosmeticos.
import * as THREE from 'three'
import { SOCKET } from './golpes.js'

const PARTES = ['ropa', 'pelo', 'piel']

// El color nuevo toma lo claro y lo oscuro de lo que habia, que ya trae la luz pintada. Las
// partes vienen en la textura de sombras del modelo, apagada: cada canal es una (color.mjs).
const REPINTAR = `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  #ifdef USE_AOMAP
  {
    vec3 zone = texture2D( aoMap, vAoMapUv ).rgb;
    vec3 before = pow( sampledDiffuseColor.rgb, vec3( 1.0 / 2.2 ) );
    float light = max( before.r, max( before.g, before.b ) );
    for ( int i = 0; i < 3; i ++ ) {
      if ( heroInk[ i ].a <= 0.0 ) continue;
      float shade = min( 1.35, 0.25 + 0.75 * light / heroInk[ i ].a );
      vec3 after = pow( min( heroInk[ i ].rgb * shade, vec3( 1.0 ) ), vec3( 2.2 ) );
      sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, after, zone[ i ] );
    }
  }
  #endif
  diffuseColor *= sampledDiffuseColor;
#endif
`

/**
 * Un material propio de ese cuerpo, que se puede repintar. `runa` es lo que trae el modelo
 * (userData.runa). Devuelve el material, con `repintar({ ropa, pelo, piel })` en userData.
 */
export function pielDe(base, runa) {
  const material = base.clone()
  material.metalness = 0
  // Cada parte: el color, y en `a` el brillo medio que tenia (0 si va como es).
  const ink = { value: PARTES.map(() => new THREE.Vector4()) }
  const color = new THREE.Color()
  const brillos = (runa && runa.partes) || {}
  material.onBeforeCompile = (shader) => {
    shader.uniforms.heroInk = ink
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 heroInk[ 3 ];')
      .replace('#include <map_fragment>', REPINTAR)
  }
  material.customProgramCacheKey = () => 'runa-heroe'
  material.userData.repintar = (colores = {}) => {
    PARTES.forEach((parte, i) => {
      const to = colores[parte]
      const mean = to ? brillos[parte] || 0 : 0
      if (mean) color.setStyle(to, THREE.LinearSRGBColorSpace)
      ink.value[i].set(color.r, color.g, color.b, mean)
    })
  }
  return material
}
