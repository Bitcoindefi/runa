// Cambia colores de la textura de un personaje: la barba o la ropa que en Studio salieron
// de otro color que en su retrato. Los modelos vienen con la luz ya pintada, asi que se
// cambia el tono y se deja lo claro y lo oscuro de cada pixel.

// Tono en grados, saturacion y brillo de 0 a 1.
function tonoDe(r, g, b) {
  const top = Math.max(r, g, b)
  const range = top - Math.min(r, g, b)
  if (!range) return [0, 0, top / 255]
  const turn = top === r ? (g - b) / range : top === g ? (b - r) / range + 2 : (r - g) / range + 4
  return [(turn * 60 + 360) % 360, range / top, top / 255]
}

// Los pixeles que usan los triangulos que entran en la caja, con dos de margen.
function zonaDe({ p, uv, tri }, caja, width, height) {
  const zone = new Uint8Array(width * height)
  const [min, max] = caja
  const mine = (i) => p[i].toArray().every((v, k) => v >= min[k] && v <= max[k])
  for (let t = 0; t < tri.length; t += 3) {
    const at = [tri[t], tri[t + 1], tri[t + 2]]
    if (!at.every(mine)) continue
    const [a, b, c] = at.map((i) => [uv[i * 2] * width, uv[i * 2 + 1] * height])
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (!area) continue
    const reach = (k, size) => [
      Math.max(0, Math.floor(Math.min(a[k], b[k], c[k])) - 2),
      Math.min(size - 1, Math.ceil(Math.max(a[k], b[k], c[k])) + 2)
    ]
    const [[left, right], [top, bottom]] = [reach(0, width), reach(1, height)]
    // Cuanto sale el punto de cada lado, en pixeles.
    const side = (from, to, x, y) => {
      const cross = (to[0] - from[0]) * (y - from[1]) - (to[1] - from[1]) * (x - from[0])
      return (cross * Math.sign(area)) / Math.hypot(to[0] - from[0], to[1] - from[1])
    }
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const [px, py] = [x + 0.5, y + 0.5]
        if (side(a, b, px, py) > -2 && side(b, c, px, py) > -2 && side(c, a, px, py) > -2) {
          zone[y * width + x] = 1
        }
      }
    }
  }
  return zone
}

/**
 * Pinta la textura del documento. Cada tinte es { tono: [desde, hasta], satura, brillo, a,
 * dentro }: los pixeles de ese tono, con al menos esa saturacion y ese brillo (o entre dos,
 * si es una lista), pasan al color `a` ('#rrggbb'), que es el de su brillo medio. Con
 * `dentro`, solo los de esa caja del cuerpo. `sombra` es cuanto queda de lo claro y lo oscuro
 * de antes (0: un color parejo, para borrar algo dibujado). Van en orden: uno ve lo que pinto el anterior.
 * Avisa si un tinte no encuentra que pintar.
 */
export async function pintar({ doc, malla, sharp }, tintes) {
  const [texture] = doc.getRoot().listTextures()
  const { data, info } = await sharp(texture.getImage())
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  for (const { tono, satura = 0.3, brillo = 0, a, dentro, sombra = 0.7 } of tintes) {
    const zone = dentro && zonaDe(malla, dentro, width, height)
    const [dark, clear = 1] = [brillo].flat()
    const [pale, vivid = 1] = [satura].flat()
    const found = []
    let light = 0
    for (let i = 0; i < width * height; i++) {
      if (zone && !zone[i]) continue
      const [h, s, v] = tonoDe(data[i * 3], data[i * 3 + 1], data[i * 3 + 2])
      const inside =
        tono[0] <= tono[1] ? h >= tono[0] && h <= tono[1] : h >= tono[0] || h <= tono[1]
      if (!inside || s < pale || s > vivid || v < dark || v > clear) continue
      found.push([i, v])
      light += v
    }
    if (found.length < 50) throw new Error('un tinte no encuentra que pintar: ' + tono.join(' a '))
    const mean = light / found.length
    const to = [1, 3, 5].map((k) => parseInt(a.slice(k, k + 2), 16))
    for (const [i, v] of found) {
      // Las sombras quedan, pero mas suaves que en el color de antes.
      const shade = 1 + (v / mean - 1) * sombra
      to.forEach((value, k) => (data[i * 3 + k] = Math.min(255, value * shade)))
    }
  }
  const image = await sharp(data, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 93, chromaSubsampling: '4:4:4' })
    .toBuffer()
  texture.setImage(image).setMimeType('image/jpeg')
}

// Lleva lo marcado unos pixeles mas alla de cada isla de la textura: al achicarla, el borde
// se mezclaria con lo vacio y las costuras saldrian sin pintar.
function estirar(out, usados, width, height, veces = 6) {
  const listo = Uint8Array.from(usados)
  const lados = [-1, 1, -width, width]
  for (let n = 0; n < veces; n++) {
    const nuevos = []
    for (let i = width; i < width * (height - 1); i++) {
      if (listo[i]) continue
      const from = lados.map((d) => i + d).filter((j) => listo[j])
      if (from.length) nuevos.push([i, from])
    }
    for (const [i, from] of nuevos) {
      for (let c = 0; c < 3; c++) {
        out[i * 3 + c] = from.reduce((sum, j) => sum + out[j * 3 + c], 0) / from.length
      }
    }
    for (const [i] of nuevos) listo[i] = 1
  }
}

/** Las partes que se pueden repintar en el juego, en el orden de los canales. */
export const PARTES = ['ropa', 'pelo', 'piel']
const LADO = 512

/**
 * Marca donde estan la ropa, el pelo y la piel, para que la pagina les cambie el color
 * (tripo-cuerpos.js): una textura de 512 con cada parte en un canal. `partes` es { ropa,
 * pelo, piel }, cada una con sus tintes, como en pintar pero sin `a`; lo que es de dos
 * partes queda de la ultima. Los bordes van suaves. Devuelve { imagen, brillos }: el brillo
 * medio de cada parte, que es el que toma el color nuevo tal cual.
 */
export async function marcar({ doc, malla, sharp }, partes) {
  const [texture] = doc.getRoot().listTextures()
  const { data, info } = await sharp(texture.getImage())
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const out = Buffer.alloc(width * height * 3)
  const usados = zonaDe(malla, [Array(3).fill(-Infinity), Array(3).fill(Infinity)], width, height)
  // Cuanto entra `x` entre `a` y `b`, con el borde de ese ancho.
  const entre = (x, a, b, borde) => Math.max(0, Math.min(1, Math.min(x - a, b - x) / borde + 0.5))
  const brillos = {}
  PARTES.forEach((parte, canal) => {
    let [light, all] = [0, 0]
    for (const { tono, satura = 0.3, brillo = 0, dentro } of partes[parte] || []) {
      const zone = dentro ? zonaDe(malla, dentro, width, height) : usados
      const [dark, clear = 2] = [brillo].flat()
      const [pale, vivid = 2] = [satura].flat()
      const [from, to] = tono[0] <= tono[1] ? tono : [tono[0] - 360, tono[1]]
      const entero = to - from >= 360
      for (let i = 0; i < width * height; i++) {
        if (!zone[i]) continue
        const [h, s, v] = tonoDe(data[i * 3], data[i * 3 + 1], data[i * 3 + 2])
        const hue = h > to && h - 360 >= from - 10 ? h - 360 : h
        const k = Math.min(
          entero ? 1 : entre(hue, from, to, 4),
          pale > 0 || vivid < 2 ? entre(s, pale || -1, vivid, 0.06) : 1,
          entre(v, dark || -1, clear, 0.05)
        )
        if (!k) continue
        for (let c = 0; c < canal; c++) out[i * 3 + c] = Math.min(out[i * 3 + c], 255 * (1 - k))
        out[i * 3 + canal] = Math.max(out[i * 3 + canal], 255 * k)
        light += v * k
        all += k
      }
    }
    if (partes[parte] && all < 50) throw new Error('no hay nada que marcar como ' + parte)
    if (all) brillos[parte] = Number((light / all).toFixed(3))
  })
  estirar(out, usados, width, height)
  const imagen = await sharp(out, { raw: { width, height, channels: 3 } })
    .blur(0.8)
    .resize(LADO, LADO, { kernel: 'cubic' })
    .png({ compressionLevel: 9 })
    .toBuffer()
  return { imagen, brillos }
}
