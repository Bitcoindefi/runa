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

// Recorre los pixeles de los triangulos que `usa` acepta, con dos de margen: a `cada` le
// llegan su lugar en la textura y su punto del cuerpo.
function recorrer({ p, uv, tri }, width, height, usa, cada) {
  for (let t = 0; t < tri.length; t += 3) {
    const at = [tri[t], tri[t + 1], tri[t + 2]]
    const body = at.map((i) => p[i].toArray())
    if (!usa(body)) continue
    const [a, b, c] = at.map((i) => [uv[i * 2] * width, uv[i * 2 + 1] * height])
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (!area) continue
    const reach = (k, size) => [
      Math.max(0, Math.floor(Math.min(a[k], b[k], c[k])) - 2),
      Math.min(size - 1, Math.ceil(Math.max(a[k], b[k], c[k])) + 2)
    ]
    const [[left, right], [top, bottom]] = [reach(0, width), reach(1, height)]
    // Cada punto contra cada lado: cuanto pesa el vertice de enfrente, de 0 a 1, y cuanto
    // sale de ese lado, en pixeles.
    const sides = [
      [b, c],
      [c, a],
      [a, b]
    ].map(([from, to]) => {
      const long = Math.hypot(to[0] - from[0], to[1] - from[1])
      return { from, to, px: Math.abs(area) / long }
    })
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const parts = sides.map(({ from, to }) => {
          const cross =
            (to[0] - from[0]) * (y + 0.5 - from[1]) - (to[1] - from[1]) * (x + 0.5 - from[0])
          return cross / area
        })
        if (!parts.every((part, k) => part * sides[k].px > -2)) continue
        cada(
          y * width + x,
          [0, 1, 2].map((n) => parts.reduce((sum, part, k) => sum + part * body[k][n], 0))
        )
      }
    }
  }
}

const adentro =
  ([min, max]) =>
  (at) =>
    at.every((v, k) => v >= min[k] && v <= max[k])

// Los pixeles de una parte del cuerpo, o null si es todo. `dentro`: los triangulos que
// entran enteros en la caja. `corte`: lo que cae en la caja, cortando por donde sea. `en` y
// `radio`: lo que cae en esa bola.
function zonaDe(malla, { dentro, corte, en, radio }, width, height) {
  if (!dentro && !corte && !en) return null
  const zone = new Uint8Array(width * height)
  const cabe = dentro && adentro(dentro)
  const test = corte
    ? adentro(corte)
    : en
      ? (at) => Math.hypot(...at.map((v, k) => v - en[k])) < radio
      : () => true
  recorrer(
    malla,
    width,
    height,
    (body) => !cabe || body.every(cabe),
    (i, at) => {
      if (test(at)) zone[i] = 1
    }
  )
  return zone
}

/**
 * Pinta la textura del documento. Cada tinte es { tono: [desde, hasta], satura, brillo, a,
 * dentro }: los pixeles de ese tono, con al menos esa saturacion y ese brillo (o entre dos,
 * si es una lista), pasan al color `a` ('#rrggbb'), que es el de su brillo medio. Con
 * `dentro`, `corte` o `en` (ver zonaDe), solo los de esa parte del cuerpo. `sombra` es cuanto queda de lo claro y lo oscuro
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
  for (const tinte of tintes) {
    const { tono, satura = 0.3, brillo = 0, a, sombra = 0.7 } = tinte
    const zone = zonaDe(malla, tinte, width, height)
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
  await grabar(texture, sharp, data, width, height)
}

/**
 * La textura de lo que da luz propia: negra, con los pixeles de cada `brilla` (como un tinte
 * de pintar) del color `a`, mas vivos donde la original era mas clara. Se mira la textura
 * como vino: va antes que pintar. Devuelve { imagen, apagar }: despues de pintar, apagar()
 * deja oscuro lo de abajo, o la luz saldria mezclada con ese color.
 */
export async function encender({ doc, malla, sharp }, luces) {
  const [texture] = doc.getRoot().listTextures()
  const { data, info } = await sharp(texture.getImage())
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const out = Buffer.alloc(width * height * 3)
  for (const luz of luces) {
    const { tono, satura = 0.3, brillo = 0, a } = luz
    const zone = zonaDe(malla, luz, width, height)
    const to = [1, 3, 5].map((k) => parseInt(a.slice(k, k + 2), 16))
    const [dark, clear = 1] = [brillo].flat()
    const [pale, vivid = 1] = [satura].flat()
    let all = 0
    for (let i = 0; i < width * height; i++) {
      if (zone && !zone[i]) continue
      const [h, s, v] = tonoDe(data[i * 3], data[i * 3 + 1], data[i * 3 + 2])
      if (h < tono[0] || h > tono[1] || s < pale || s > vivid || v < dark || v > clear) continue
      to.forEach((value, k) => (out[i * 3 + k] = value * (0.55 + 0.45 * v)))
      all++
    }
    if (all < 30) throw new Error('no hay nada que encender de ' + tono.join(' a '))
  }
  const imagen = await sharp(out, { raw: { width, height, channels: 3 } })
    .blur(0.8)
    .resize(LADO, LADO, { kernel: 'cubic' })
    .png({ compressionLevel: 9 })
    .toBuffer()
  const apagar = async () => {
    const base = await sharp(texture.getImage()).removeAlpha().raw().toBuffer()
    for (let i = 0; i < base.length; i += 3) {
      if (!out[i] && !out[i + 1] && !out[i + 2]) continue
      for (let c = 0; c < 3; c++) base[i + c] = out[i + c] * 0.3
    }
    await grabar(texture, sharp, base, width, height)
  }
  return { imagen, apagar }
}

async function grabar(texture, sharp, data, width, height) {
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
  const todo = [Array(3).fill(-Infinity), Array(3).fill(Infinity)]
  const usados = zonaDe(malla, { dentro: todo }, width, height)
  // Cuanto entra `x` entre `a` y `b`, con el borde de ese ancho.
  const entre = (x, a, b, borde) => Math.max(0, Math.min(1, Math.min(x - a, b - x) / borde + 0.5))
  const brillos = {}
  PARTES.forEach((parte, canal) => {
    let [light, all] = [0, 0]
    for (const { tono, satura = 0.3, brillo = 0, dentro } of partes[parte] || []) {
      const zone = zonaDe(malla, { dentro }, width, height) || usados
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
