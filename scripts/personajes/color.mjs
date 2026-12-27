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
 * `dentro`, solo los de esa caja del cuerpo. Van en orden: uno ve lo que pinto el anterior.
 * Avisa si un tinte no encuentra que pintar.
 */
export async function pintar({ doc, malla, sharp }, tintes) {
  const [texture] = doc.getRoot().listTextures()
  const { data, info } = await sharp(texture.getImage())
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  for (const { tono, satura = 0.3, brillo = 0, a, dentro } of tintes) {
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
      const shade = 1 + (v / mean - 1) * 0.7
      to.forEach((value, k) => (data[i * 3 + k] = Math.min(255, value * shade)))
    }
  }
  const image = await sharp(data, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 93, chromaSubsampling: '4:4:4' })
    .toBuffer()
  texture.setImage(image).setMimeType('image/jpeg')
}
