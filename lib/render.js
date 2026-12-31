'use strict'

/**
 * The visual layer: pure functions from state to a block of text.
 *
 * Nothing here holds state and nothing here touches the outside world. Every
 * function takes the width and height it is allowed to use and returns a block
 * of exactly that size. That is not tidiness, it is what keeps the diff
 * renderer honest: a frame one line taller than the terminal makes the terminal
 * itself scroll, and from that moment on every absolute cursor move addresses
 * the wrong row and the screen looks like it jumped.
 *
 * Three constraints shape everything below.
 *
 *  1. ASCII 128 only. A box drawing character that a font does not have is not
 *     merely ugly, it renders as a replacement box of a different cell width,
 *     and the whole line drifts. `+`, `-` and `|` are one cell in every
 *     terminal on every machine, forever.
 *
 *  2. A terminal cell is about twice as tall as it is wide. A map drawn one
 *     character per tile comes out stretched vertically, so `mapPane` draws
 *     every tile two columns wide and the world reads as square. This is the
 *     only reason `CELL_W` exists.
 *
 *  3. All layout math goes through `style.width` / `style.truncate`, never
 *     `.length` / `.slice`. The strings here carry ANSI colour, whose byte
 *     count has nothing to do with the number of cells the user sees.
 *
 * The model lives outside. This file only draws it.
 */

const { style } = require('bare-tui')
const { t, mapLabels, decimal } = require('./locale.js')
const { makeMovingHeroSprite } = require('./sprites.js')
const { isSolid } = require('./map.js')
const { WORLD_BOSS } = require('./world-boss.js')
const { bossCamera } = require('./world-boss-event.js')
const TITLE_TURNTABLE = require('../assets/ascii/coloso-menu.json')
/** Los cuerpos del heroe (lib/cuerpos.js) girando, por id. */
const HERO_TURNTABLES = {
  viajero: require('../assets/ascii/heroe-viajero.json'),
  arquera: require('../assets/ascii/heroe-arquera.json'),
  barbaro: require('../assets/ascii/heroe-barbaro.json'),
  forjadora: require('../assets/ascii/heroe-forjadora.json'),
  enano: require('../assets/ascii/heroe-enano.json'),
  elfo: require('../assets/ascii/heroe-elfo.json'),
  mago: require('../assets/ascii/heroe-mago.json')
}
const HELMET_TURNTABLE = require('../assets/ascii/yelmo.json')
const FIELD_COLOSSUS = require('../assets/ascii/coloso-field.json')

function turntableFrame(model, w, h, frame = 0) {
  const variant = model.variants.find((size) => size.width <= w && size.height <= h)
  if (!variant) return null
  const rows = variant.frames[Math.floor(Math.max(0, Number(frame) || 0)) % variant.frames.length]
  // Los que se guardan sin los espacios del final (glb-to-ascii.py --compact).
  return rows.map((row) => row.padEnd(variant.width))
}

/** Los colores del suelo en la costa del sur (lib/sur/costa.js). */
const SOUTH = { '~': 'blue', ':': 'yellow', x: 'magenta', T: 'green', '^': 'gray', '=': 'yellow' }
/** Y en el monte y el valle del norte (lib/norte/mapas.js). */
const NORTH = {
  '~': 'blue',
  ':': 'yellow',
  T: 'green',
  Q: 'yellow',
  K: 'green',
  '^': 'red',
  H: 'yellow',
  p: 'gray',
  c: 'green',
  n: 'yellow',
  a: 'gray',
  r: 'yellow',
  '=': 'yellow',
  '<': 'cyan'
}

/** Smallest terminal the split layout is designed for. */
const MIN_WIDTH = 64

/** Smallest terminal the split layout is designed for. */
const MIN_HEIGHT = 16

/** Inner width of the right hand column (stats above, log below). */
const SIDE_W = 26

/**
 * Columnas desde las que la herreria lleva la ficha al costado. Con menos (un
 * telefono abre con 64) el costo y los materiales no entrarian.
 */
const SMITHY_SIDE_MIN = 90

/** Con una charla abierta, la ficha se queda desde este ancho. */
const TALK_SIDE_MIN = 80

/** Terminal columns per map tile. Two, because cells are about 1:2. */
const CELL_W = 2

/** Torso column inside the approved asymmetric hero drawing. */
const HERO_ANCHOR_X = 2

/**
 * Tiles that fill their cell rather than sit in it.
 *
 * A tile is two columns wide (see CELL_W), so every tile has to decide what
 * goes in the second column. Terrain and walls repeat, because a wall with a
 * gap in it is a doorway the player will walk into and bounce off. Everything
 * else gets a trailing space, which is what makes a floor of dots read as open
 * ground instead of static. `|` and `+` are in here so that a map drawn as
 * line art survives the doubling: `+--+` comes out `++----++`, still a box.
 */
const SOLID = '#%^=~":,-|+'

/** ASCII border charset, for `style().border()` or for `box()` below. */
const BORDER = {
  topLeft: '+',
  top: '-',
  topRight: '+',
  left: '|',
  right: '|',
  bottomLeft: '+',
  bottom: '-',
  bottomRight: '+'
}

const COLOR = {
  border: 'gray',
  hpHigh: 'green',
  hpMid: 'yellow',
  hpLow: 'red',
  xp: 'magenta',
  gold: 'yellow',
  foe: 'red',
  hero: 'cyan',
  cooldown: 'blue',
  yes: 'green',
  no: 'red'
}

/** Colour belongs to terrain, not map data: collision stays plain ASCII. */
function mapColor(ch) {
  if (ch === ',' || ch === '"' || ch === 't') return 'green'
  if (ch === '~') return 'blue'
  if (ch === '*' || ch === '^' || ch === '/' || ch === '\\') return 'magenta'
  if (ch === 'O' || ch === '[' || ch === ']' || '(){}'.includes(ch)) return 'cyan'
  if (ch === 'o' || ch === '%' || '#+=-|;_'.includes(ch)) return 'gray'
  if (ch === ':' || /[A-Z<>a-z]/.test(ch)) return 'yellow'
  return null
}

// ---------------------------------------------------------------------------
// small text helpers
// ---------------------------------------------------------------------------

/**
 * @param {number} n
 * @param {number} lo
 * @param {number} hi
 * @returns {number}
 */
function clamp(n, lo, hi) {
  if (!Number.isFinite(n)) return lo
  return n < lo ? lo : n > hi ? hi : n
}

/**
 * Force a string into ASCII 128. Anything outside the printable range becomes
 * `?`, which is visibly wrong at exactly one cell wide instead of invisibly
 * wrong at two. Do not run this over styled text: it would eat the escapes.
 * @param {string} s
 * @returns {string}
 */
function ascii(s) {
  let out = ''
  for (const ch of String(s)) {
    const cp = ch.codePointAt(0)
    out += cp >= 32 && cp <= 126 ? ch : '?'
  }
  return out
}

/**
 * Pad or truncate to exactly `w` visible cells, content to the left.
 * @param {string} s
 * @param {number} w
 * @returns {string}
 */
function padTo(s, w) {
  if (w <= 0) return ''
  const t = style.truncate(String(s), w)
  return t + ' '.repeat(Math.max(0, w - style.width(t)))
}

/**
 * Pad or truncate to exactly `w` visible cells, content to the right.
 * @param {string} s
 * @param {number} w
 * @returns {string}
 */
function padLeftTo(s, w) {
  if (w <= 0) return ''
  const t = style.truncate(String(s), w)
  return ' '.repeat(Math.max(0, w - style.width(t))) + t
}

/**
 * One line of exactly `w` cells with `left` flush left and `right` flush
 * right. When they cannot both fit, the left side is the one that gets cut,
 * because the right side is almost always a number and half a number is a lie.
 * @param {number} w
 * @param {string} left
 * @param {string} [right]
 * @returns {string}
 */
function row(w, left, right = '') {
  if (w <= 0) return ''
  const r = String(right)
  const rw = style.width(r)
  if (rw >= w) return padLeftTo(r, w)
  const l = style.truncate(String(left), w - rw)
  return l + ' '.repeat(w - style.width(l) - rw) + r
}

/**
 * Plain text word wrap. Words longer than the column are hard split rather
 * than allowed to overflow, since one long token would otherwise push a border
 * off the screen edge.
 * @param {string} text
 * @param {number} w
 * @returns {string[]}
 */
function wrap(text, w) {
  if (w < 1) return ['']
  const out = []
  for (const para of String(text).split('\n')) {
    let line = ''
    for (const word of para.split(' ')) {
      if (word === '') continue
      if (line === '') line = word
      else if (style.width(line) + 1 + style.width(word) <= w) line = line + ' ' + word
      else {
        out.push(line)
        line = word
      }
      while (style.width(line) > w) {
        const head = style.truncate(line, w)
        out.push(head)
        line = line.slice(head.length)
      }
    }
    out.push(line)
  }
  return out
}

/**
 * @param {string} s
 * @param {string} color
 * @returns {string}
 */
function paint(s, color) {
  return color ? style().foreground(color).render(s) : s
}

/**
 * Paint a row in colour runs instead of wrapping every individual character in
 * its own ANSI open/reset pair. The visible result is identical, but a moving
 * field actor no longer turns one 120-cell row into thousands of output bytes.
 *
 * @param {string[]|string} cells
 * @param {Array<string|null>} colors
 * @returns {string}
 */
function paintRuns(cells, colors) {
  const chars = Array.isArray(cells) ? cells : String(cells).split('')
  if (chars.length === 0) return ''

  const foreground = {
    black: 30,
    red: 31,
    green: 32,
    yellow: 33,
    blue: 34,
    magenta: 35,
    cyan: 36,
    white: 37,
    gray: 90
  }

  // One SGR change replaces the preceding foreground directly. Reset only
  // when returning to uncoloured text or at the end of the row; closing and
  // reopening every short terrain run doubles the bytes around transparent
  // actor cells and can revive the terminal redraw problem.
  if (colors.every((color) => !color || foreground[color])) {
    let out = ''
    let active = null
    for (let i = 0; i < chars.length; i++) {
      const color = colors[i] || null
      if (color !== active) {
        out += color ? `\u001b[${foreground[color]}m` : '\u001b[39m'
        active = color
      }
      out += chars[i]
    }
    if (active) out += '\u001b[39m'
    return out
  }

  let out = ''
  let from = 0
  while (from < chars.length) {
    const color = colors[from] || null
    let to = from + 1
    while (to < chars.length && (colors[to] || null) === color) to++
    out += paint(chars.slice(from, to).join(''), color)
    from = to
  }
  return out
}

// ---------------------------------------------------------------------------
// bars
// ---------------------------------------------------------------------------

/**
 * An ASCII meter, `[####------]`, exactly `w` cells wide including brackets.
 *
 * Two rounding rules matter more than they look. A fighter with one hit point
 * left keeps one visible block, and a fighter one hit from death never shows a
 * full bar. Without those, the bar lies at precisely the two moments the
 * player is actually reading it.
 *
 * @param {number} value
 * @param {number} max
 * @param {number} w total width including the brackets
 * @param {{fill?: string, empty?: string, open?: string, close?: string}} [opts]
 * @returns {string}
 */
function bar(value, max, w, opts = {}) {
  const open = opts.open === undefined ? '[' : opts.open
  const close = opts.close === undefined ? ']' : opts.close
  const fill = opts.fill || '#'
  const empty = opts.empty || '-'
  const inner = Math.max(1, w - open.length - close.length)
  const frac = clamp(max > 0 ? value / max : 0, 0, 1)

  let n = Math.round(inner * frac)
  if (frac > 0 && n === 0) n = 1
  if (frac < 1 && n === inner) n = inner - 1

  return open + fill.repeat(n) + empty.repeat(inner - n) + close
}

/**
 * Colour for a health fraction: green, then yellow, then red.
 * @param {number} frac
 * @returns {string}
 */
function hpColor(frac) {
  return frac > 0.5 ? COLOR.hpHigh : frac > 0.25 ? COLOR.hpMid : COLOR.hpLow
}

/**
 * `label [####------] 16/20` in exactly `w` cells.
 * @param {string} label
 * @param {number} value
 * @param {number} max
 * @param {number} w
 * @param {string} [color]
 * @returns {string}
 */
function statLine(label, value, max, w, color) {
  const nums = `${Math.max(0, Math.round(value))}/${Math.max(0, Math.round(max))}`
  const lw = style.width(label)
  const barW = w - lw - style.width(nums) - 2
  if (barW < 3) return row(w, label, nums)
  const meter = paint(bar(value, max, barW), color)
  return label + ' ' + meter + ' ' + nums
}

// ---------------------------------------------------------------------------
// boxes
// ---------------------------------------------------------------------------

/**
 * An ASCII box around content, `w` inner columns by `h` inner rows, with an
 * optional caption bitten out of the top border:
 *
 *     +- log --------------+
 *     | pegas 4            |
 *     +--------------------+
 *
 * Content shorter than `h` is padded, content longer is cut. Both are on
 * purpose: the box owns its size so the caller can add up a layout without
 * having to trust what is inside.
 *
 * @param {string} content
 * @param {number} w inner width
 * @param {number} [h] inner height, omitted to fit the content
 * @param {string} [caption]
 * @returns {string}
 */
function box(content, w, h, caption) {
  const iw = Math.max(1, w)
  let s = style().width(iw)
  if (h) s = s.height(Math.max(1, h))
  const lines = s.render(String(content)).split('\n')

  const bar_ = (n) => '-'.repeat(Math.max(0, n))
  let top = '+' + bar_(iw) + '+'
  if (caption) {
    // Una pareja: lo que se traduce y lo que ya viene en el idioma de la pantalla.
    const words = Array.isArray(caption) ? t(caption[0]) + caption[1] : t(caption)
    const cap = ' ' + style.truncate(ascii(words), Math.max(1, iw - 4)) + ' '
    top = '+-' + cap + bar_(iw - 1 - style.width(cap)) + '+'
  }

  const edge = paint('|', COLOR.border)
  const out = [paint(top, COLOR.border)]
  for (const line of lines) out.push(edge + line + edge)
  out.push(paint('+' + bar_(iw) + '+', COLOR.border))
  return out.join('\n')
}

// ---------------------------------------------------------------------------
// the too small screen
// ---------------------------------------------------------------------------

/**
 * The frame to show when the terminal is smaller than the layout needs, or
 * null when it fits. It is deliberately a full frame of exactly the size we
 * were given: refusing to draw is still drawing, and it has to obey the same
 * rule as everything else.
 *
 * @param {number} width
 * @param {number} height
 * @returns {string|null}
 */
function tooSmall(width, height) {
  const w = Math.max(0, Math.floor(width))
  const h = Math.max(0, Math.floor(height))
  if (w >= MIN_WIDTH && h >= MIN_HEIGHT) return null
  if (w < 1 || h < 1) return ''

  const msg = [
    t('la terminal es muy chica'),
    '',
    t`tenes   ${w}x${h}`,
    t`necesito ${MIN_WIDTH}x${MIN_HEIGHT}`,
    '',
    t('agranda la ventana')
  ]
  const body = msg.slice(0, h)
  const pad = Math.max(0, Math.floor((h - body.length) / 2))
  const out = []
  for (let i = 0; i < pad; i++) out.push(' '.repeat(w))
  for (const line of body) {
    const left = Math.max(0, Math.floor((w - style.width(line)) / 2))
    out.push(padTo(' '.repeat(left) + line, w))
  }
  while (out.length < h) out.push(' '.repeat(w))
  return out.slice(0, h).join('\n')
}

// ---------------------------------------------------------------------------
// right hand column
// ---------------------------------------------------------------------------

/**
 * Render an item slot. Accepts a content.js item object, a bare id string, or
 * nothing at all, because the caller reads its equipment from three different
 * places (the world's `held`, the script's snapshot, the shop) and none of
 * them should have to normalise first.
 *
 * @param {object|string|null|undefined} item
 * @returns {string}
 */
function itemLabel(item) {
  if (!item) return '-'
  if (typeof item === 'string') return ascii(item)
  const glyph = item.glyph ? ascii(item.glyph) + ' ' : ''
  return glyph + ascii(t(item.name || item.id || '?')) + forgeSuffix(item)
}

/** Lo forjado de un item (lib/forge.js), detras del nombre: " +2 rapida". */
function forgeSuffix(item) {
  const plus = Math.floor(Number(item && item.plus) || 0)
  const temper = item && item.temper ? ' ' + ascii(t(item.temper)) : ''
  return (plus > 0 ? ' +' + plus : '') + temper
}

/**
 * The character sheet: health, experience, money, equipment.
 *
 * @param {object} p
 * @param {string} [p.name]
 * @param {number} [p.level]
 * @param {number} p.hp
 * @param {number} p.maxhp
 * @param {number} [p.xp]
 * @param {number} [p.xpNext]
 * @param {number} [p.gold]
 * @param {number} [p.potions]
 * @param {{x:number,y:number,area:string}} [p.coordinates]
 * @param {object|string|null} [p.left]
 * @param {object|string|null} [p.right]
 * @param {object|string|null} [p.chest]
 * @param {object|string|null} [p.head]
 * @param {object|string|null} [p.boots]
 * @param {number} w inner width
 * @returns {string}
 */
function statsPanel(p, w) {
  if (!p) return ''
  const hp = Number(p.hp) || 0
  const maxhp = Number(p.maxhp) || 1
  const xp = Number(p.xp) || 0
  const xpNext = Number(p.xpNext) || 1

  const lines = [
    row(
      w,
      style()
        .bold(true)
        .render(ascii(p.name || 'vos')),
      t('nv ') + (p.level === undefined ? 1 : p.level)
    )
  ]
  lines.push(
    statLine('hp', hp, maxhp, w, hpColor(hp / maxhp)),
    statLine('xp', xp, xpNext, w, COLOR.xp),
    row(
      w,
      paint(t('oro ') + (p.gold === undefined ? 0 : p.gold), COLOR.gold),
      t('pociones ') + (p.potions === undefined ? 0 : p.potions)
    ),
    row(w, t('izq ') + itemLabel(p.left)),
    row(w, t('der ') + itemLabel(p.right)),
    row(w, t('pecho ') + itemLabel(p.chest)),
    row(w, t('casco ') + itemLabel(p.head)),
    row(w, t('botas ') + itemLabel(p.boots))
  )
  // El companero (lib/party.js): su vida y las peleas que le quedan de contrato.
  if (p.ally) {
    const life = `${p.ally.hp}/${p.ally.maxhp}`
    const who = paint(`${ascii(p.ally.name)} ${life}`, hpColor(p.ally.hp / p.ally.maxhp))
    lines.push(row(w, who, t`peleas ${p.ally.left}`))
  }
  // The king's chapter first. Its count sits on the right, so a long label is
  // the part that gets cut and never the number. Each label row is one whole
  // key in en.json: a bare "rey:" would also translate unrelated lines.
  if (p.story) {
    const progress = `${Number(p.story.progress) || 0}/${Number(p.story.count) || 0}`
    const giver = ascii((p.story.giver && p.story.giver.name) || '')
    lines.push(
      p.story.status === 'available'
        ? row(w, t('rey: te espera'))
        : p.story.status === 'ready'
          ? row(w, t`rey: vuelve con ${giver}`)
          : row(w, ascii(t(`rey: ${p.story.label}`)), progress)
    )
  }
  if (p.quest) {
    const progress = `${Number(p.quest.progress) || 0}/${Number(p.quest.count) || 0}`
    lines.push(
      row(w, p.quest.ready ? t('mision lista: volver') : t`mision ${t(p.quest.label)} ${progress}`)
    )
  }
  return lines.join('\n')
}

/**
 * The last lines of the log, newest at the bottom.
 *
 * Padding goes on top rather than the bottom so a fresh message always appears
 * on the same row instead of the whole log sliding down the panel as it fills.
 *
 * @param {Array<string|{text: string}>} entries
 * @param {number} w inner width
 * @param {number} h inner height
 * @returns {string}
 */
function logPanel(entries, w, h) {
  const rows = Math.max(1, h)
  const lines = []
  for (const e of entries || []) {
    if (e === null || e === undefined) continue
    const text = typeof e === 'string' ? e : String(e.text === undefined ? e : e.text)
    for (const l of wrap(ascii(t(text)), w)) lines.push(l)
  }
  const tail = lines.slice(Math.max(0, lines.length - rows))
  while (tail.length < rows) tail.unshift('')
  return tail.map((l) => padTo(l, w)).join('\n')
}

// ---------------------------------------------------------------------------
// the map
// ---------------------------------------------------------------------------

/**
 * Expand one tile into `cellW` terminal columns.
 * @param {string} ch
 * @param {number} cellW
 * @param {boolean} isActor
 * @returns {string}
 */
function expandCell(ch, cellW, isActor) {
  if (cellW <= 1) return ch
  if (!isActor && SOLID.indexOf(ch) !== -1) return ch.repeat(cellW)
  return ch + ' '.repeat(cellW - 1)
}

const WORDMARK_LINES = 6
const LOGO = [
  '  ____  _   _ _   _    _',
  ' |  _ \\| | | | \\ | |  / \\',
  ' | |_) | | | |  \\| | / _ \\',
  ' |  _ <| |_| | |\\  |/ ___ \\',
  ' |_| \\_\\\\___/|_| \\_/_/   \\_\\',
  t('      RUNA  //  UN RPG HECHO EN BARE'),
  '',
  '       |>>>                              |>>>',
  '   _  _|_  _                        _  _|_  _',
  '  |;|_|;|_|;|        .-^-.         |;|_|;|_|;|',
  '  \\\\.    .  /         |+ +|         \\\\.    .  /',
  '   ||:  .  |          |_-_|          ||:  .  |',
  '   ||:     |        __/| |\\__        ||:     |',
  ' __||______|_______/__/| |\\__\\_______||______|__',
  '      /  \\            /_| |_\\            /  \\',
  '                     /_/   \\_\\'
]

/**
 * The title card. Centred on whatever the terminal gives us, and it
 * degrades to just the word when the terminal is too narrow for the art.
 * @param {number} w
 * @param {number} h
 * @param {string} [status]
 * @param {object} [menu]
 * @returns {string}
 */
function titleScreen(w, h, status, menu = null) {
  w = Math.max(0, Math.floor(w))
  h = Math.max(0, Math.floor(h))
  const wordmark = LOGO.slice(0, WORDMARK_LINES).map((line) => t(line))
  const fits = (lines, extraRows) =>
    h >= lines.length + extraRows && Math.max(...lines.map((line) => line.length)) + 2 <= w
  const slots = menu && Array.isArray(menu.slots) ? menu.slots : null
  const frameIndex = Math.floor(
    (Math.max(0, Number(menu && menu.frame) || 0) * 125) / TITLE_TURNTABLE.frameMs
  )
  const turntable =
    menu && menu.page === 'main'
      ? TITLE_TURNTABLE.variants.find(
          (variant) => variant.width + 2 <= w && variant.height + WORDMARK_LINES + 13 <= h
        )
      : null
  const full = !turntable && fits(LOGO, slots ? 12 : 4)
  const art = turntable
    ? [
        ...wordmark,
        style().foreground('cyan').render(t('COLOSO')) + '  |  TRIPO 3D',
        ...turntable.frames[frameIndex % turntable.frames.length]
      ]
    : full
      ? LOGO
      : fits(wordmark, 4)
        ? wordmark
        : ['RUNA']
  const centre = (t) => ' '.repeat(Math.max(0, Math.floor((w - style.width(t)) / 2))) + t
  const frameWidth = () => Math.min(w - 2, Math.max(42, Math.min(72, w - 8)))
  const frameTop = (label, width) => {
    const title = '[ ' + label + ' ]'
    return '+' + title + '-'.repeat(Math.max(0, width - style.width(title) - 2)) + '+'
  }
  const frameLine = (value, width) => '| ' + padTo(value, width - 4) + ' |'
  const frameBottom = (width) => '+' + '-'.repeat(Math.max(0, width - 2)) + '+'
  const tag = t('no controlas a tu personaje. escribis las reglas que sigue.')
  const sceneWidth = Math.max(...LOGO.slice(WORDMARK_LINES + 1).map((line) => line.length))
  // Las filas de las letras se centran todas con el mismo ancho: cada una por el suyo
  // corria los palos una columna (#12). La ultima fila es el subtitulo y va aparte.
  const letters = WORDMARK_LINES - 1
  const lettersWidth = Math.max(...art.slice(0, letters).map((line) => line.length))
  const painted = art.map((line, i) => {
    if (turntable && i > WORDMARK_LINES) {
      const tags =
        turntable.colorFrames &&
        turntable.colorFrames[frameIndex % turntable.frames.length][i - WORDMARK_LINES - 1]
      if (tags) {
        return centre(
          paintRuns(
            [...line],
            [...tags].map((tag) => TITLE_TURNTABLE.palette[Number(tag)] || 'gray')
          )
        )
      }
    }
    if (turntable && i === WORDMARK_LINES) return centre(line)
    const color = i < WORDMARK_LINES ? 'yellow' : turntable ? 'cyan' : 'gray'
    const canvas =
      i < letters
        ? line.padEnd(lettersWidth)
        : full && i > WORDMARK_LINES
          ? line.padEnd(sceneWidth)
          : line
    return centre(
      style()
        .bold(i < WORDMARK_LINES)
        .foreground(color)
        .render(canvas)
    )
  })
  const body = [...painted, '']
  if (!slots) {
    body.push(
      centre(
        style()
          .faint(true)
          .render(tag.length <= w - 2 ? tag : t('escribis las reglas'))
      ),
      '',
      centre(style().reverse(true).render(t(' ENTER / ESPACIO  nueva partida '))),
      centre(style().faint(true).render(t(' Q  salir ')))
    )
  } else {
    const page = menu.page || 'slots'
    if (page === 'main') {
      const playable = slots.filter((slot) => slot && !slot.empty && !slot.corrupt && !slot.newer)
      const latest = playable
        .slice()
        .sort((a, b) => String(b.savedAt || '').localeCompare(a.savedAt || ''))[0]
      const choices = [
        {
          label: latest
            ? t`CONTINUAR  R${latest.slot} - ${ascii(latest.name)}`
            : t('CONTINUAR  (sin partidas)'),
          disabled: !latest
        },
        { label: t('NUEVA PARTIDA'), disabled: false },
        {
          label: playable.length ? t('CARGAR PARTIDA') : t('CARGAR PARTIDA  (sin partidas)'),
          disabled: !playable.length
        },
        { label: t('CONTROLES'), disabled: false },
        { label: t('SALIR'), disabled: false }
      ]
      const cursor = Math.max(0, Math.min(choices.length - 1, Number(menu.cursor) || 0))
      const width = frameWidth()
      body.push(
        centre(style().bold(true).foreground('yellow').render(frameTop('RUNA LAUNCHER', width)))
      )
      body.push(
        centre(
          frameLine(
            style().bold(true).render(t('MENU PRINCIPAL')) +
              '   ' +
              style().foreground('cyan').render('VERSION 0.2.0') +
              '   ' +
              style().faint(true).render(t('reinos | coloso | inventario')),
            width
          )
        )
      )
      body.push(centre(frameLine('', width)))
      for (let index = 0; index < choices.length; index++) {
        const choice = choices[index]
        const selected = index === cursor
        const line = (selected ? '> ' : '  ') + choice.label
        const paint = style().faint(choice.disabled).reverse(selected).bold(selected)
        body.push(centre(frameLine(paint.render(padTo(line, width - 4)), width)))
      }
      body.push(
        centre(
          frameLine(
            style()
              .faint(true)
              .render(t('ARRIBA/ABAJO   ENTER / ESPACIO aceptar   ? controles   Q salir')),
            width
          )
        ),
        centre(style().bold(true).foreground('yellow').render(frameBottom(width)))
      )
    } else {
      body.push(centre(style().bold(true).foreground('yellow').render(t('PARTIDAS GUARDADAS'))))
      const cursor = Math.max(0, Math.min(slots.length - 1, Number(menu.cursor) || 0))
      for (let index = 0; index < slots.length; index++) {
        const slot = slots[index] || { slot: index + 1, empty: true }
        const selected = index === cursor
        let label = `[${slot.slot || index + 1}] `
        if (slot.empty) label += t('VACIA')
        else if (slot.corrupt) label += t('GUARDADO DANADO - N para reemplazar')
        else if (slot.newer) label += t('VERSION MAS NUEVA - actualiza el juego para abrirla')
        else {
          label += t`${ascii(slot.name || 'viajero')} | ${ascii(slot.realm || 'runa')} | nv ${slot.level || 1} | ${ascii(t(slot.place || 'ciudad'))}`
        }
        const line = (selected ? '> ' : '  ') + label
        body.push(
          centre(
            selected
              ? style()
                  .reverse(true)
                  .render(' ' + line + ' ')
              : line
          )
        )
      }
      body.push(
        '',
        centre(
          style().faint(true).render(t('ENTER cargar | N nueva/reemplazar | ESC volver | Q salir'))
        )
      )
    }
    const message = ascii(String(menu.message || '')).trim()
    if (message) body.push(centre(style().foreground('red').render(message)))
  }

  // Who else is out there, if the caller knows. It goes last and it is the
  // first thing dropped when the terminal is short: the logo and the prompt are
  // what this screen is for, and a status line that pushes them off the bottom
  // has made things worse than saying nothing.
  const languageHint =
    menu && menu.page === 'main'
      ? menu.language === 'en'
        ? 'L language: English / Espanol'
        : 'L idioma: Espanol / English'
      : ''
  const note = [ascii(t(String(status || ''))).trim(), languageHint].filter(Boolean).join(' | ')
  if (note && note.length <= w - 2) {
    body.push('')
    body.push(centre(style().faint(true).render(note)))
    if (body.length > h) body.length -= 2
  }

  const pad = Math.max(0, Math.floor((h - body.length) / 2))
  const out = Array(pad).fill('').concat(body)
  while (out.length < h) out.push('')
  return out
    .slice(0, h)
    .map((line) => padTo(line, w))
    .join('\n')
}

/** Name entry shown between the main menu and a fresh game. */
function newGameScreen(w, h, input, initial, error, options = {}) {
  w = Math.max(0, Math.floor(w))
  h = Math.max(0, Math.floor(h))
  const centre = (line) =>
    ' '.repeat(Math.max(0, Math.floor((w - style.width(line)) / 2))) + style.truncate(line, w)
  const realms = Array.isArray(options.realms) ? options.realms : []
  const extraRows = 15 + realms.length + (options.replacing ? 2 : 0) + (error ? 2 : 0)
  const figura = options.cuerpo || null
  const turntable = HERO_TURNTABLES[figura && figura.id] || HERO_TURNTABLES.viajero
  const preview = turntableFrame(turntable, w - 2, h - extraRows, options.frame)
  const sprite = preview || heroSprite({ initial, items: [] })
  const realmCursor = Math.max(
    0,
    Math.min(realms.length - 1, Math.floor(Number(options.realmCursor) || 0))
  )
  const realmChoices = realms.map((realm, index) => {
    const label = `${ascii(realm.name)} - ${ascii(t(realm.about))}`
    return index === realmCursor ? style().reverse(true).render(` < ${label} > `) : `   ${label}   `
  })
  const body = [
    centre(style().bold(true).foreground('yellow').render(t('NUEVA PARTIDA'))),
    centre(
      style()
        .faint(true)
        .render(t`RANURA ${options.slot || 1}`)
    ),
    '',
    ...sprite.map((line) => centre(style().foreground(COLOR.hero).render(line))),
    '',
    centre(
      figura
        ? style()
            .reverse(true)
            .render(` < ${ascii(figura.nombre)} > `) + `  ${ascii(figura.nota)}`
        : t('tu inicial va en el pecho del personaje')
    ),
    '',
    centre(t('NOMBRE  ') + String(input || '')),
    '',
    centre(style().bold(true).render(t('REINO DE ORIGEN'))),
    ...realmChoices.map((choice) => centre(choice)),
    centre(
      style()
        .faint(true)
        .render(t('ARRIBA / ABAJO elegir cuerpo   IZQUIERDA / DERECHA elegir reino'))
    ),
    '',
    centre(style().reverse(true).render(t(' ENTER  comenzar '))),
    centre(style().faint(true).render(t(' ESC  volver ')))
  ]
  if (options.replacing) {
    body.push(
      '',
      centre(
        style()
          .foreground('yellow')
          .render(t`reemplazara la partida de ${ascii(options.replacing)}`)
      )
    )
  }
  if (error) body.push('', centre(style().foreground('red').render(ascii(error))))
  const pad = Math.max(0, Math.floor((h - body.length) / 2))
  const out = Array(pad).fill('').concat(body).slice(0, h)
  while (out.length < h) out.push('')
  return out.map((line) => padTo(line, w)).join('\n')
}

/**
 * The walking view: a window onto the tile map, centred on the hero and
 * clamped to the map edges so the camera never shows a void it does not have
 * to.
 *
 * Every tile is drawn `cellW` columns wide, which is the whole reason a square
 * room looks square. Draw it one column per tile and the same room is a
 * letterbox.
 *
 * @param {object} map
 * @param {string[]} map.tiles rows of ASCII, one character per tile
 * @param {{x: number, y: number, glyph?: string, sprite?: string[]}} map.hero
 * @param {Array<{x: number, y: number, glyph?: string, sprite?: string[], color?: string}>} [map.actors]
 * @param {Array<{cadence?:number,frames:Array<Array<{x:number,y:number,glyph:string,color?:string}>>}>} [map.animations]
 * @param {number} [map.frame]
 * @param {number} w
 * @param {number} h
 * @param {{cellW?: number}} [opts]
 * @returns {string}
 */
function mapPane(map, w, h, opts = {}) {
  const cellW = Math.max(1, opts.cellW || CELL_W)
  const tiles = ((map && map.tiles) || []).map(mapLabels)
  const mapH = tiles.length
  let mapW = 0
  for (const r of tiles) mapW = Math.max(mapW, String(r).length)

  const cols = Math.max(1, Math.floor(w / cellW))
  const hero = (map && map.hero) || { x: 0, y: 0 }
  const hx = Math.round(Number(hero.x) || 0)
  const hy = Math.round(Number(hero.y) || 0)

  // Centre on the hero, then stop at the map edge so the camera never shows a
  // void it does not have to. A map smaller than the pane is centred in it
  // instead, since a small room pinned to the top left corner reads as a bug.
  const camX =
    mapW <= cols ? -Math.floor((cols - mapW) / 2) : clamp(hx - Math.floor(cols / 2), 0, mapW - cols)
  const camY = mapH <= h ? -Math.floor((h - mapH) / 2) : clamp(hy - Math.floor(h / 2), 0, mapH - h)

  // Overlay everything that moves, hero last so nothing can hide the player.
  const heroSpriteData = Array.isArray(hero.sprite) && hero.sprite.length ? hero.sprite : null
  const heroW = heroSpriteData
    ? heroSpriteData.reduce((widest, line) => Math.max(widest, ascii(line).length), 1)
    : 1

  const occupied = new Set()
  const over = new Map()
  const actorColors = new Map()
  const animationFrame = Math.max(0, Math.floor(Number(map && map.frame) || 0))
  for (const animation of (map && map.animations) || []) {
    const frames = animation && Array.isArray(animation.frames) ? animation.frames : []
    if (!frames.length) continue
    const cadence = Math.max(1, Math.floor(Number(animation.cadence) || 1))
    const cells = frames[Math.floor(animationFrame / cadence) % frames.length] || []
    for (const cell of cells) {
      const x = Math.round(Number(cell && cell.x))
      const y = Math.round(Number(cell && cell.y))
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      const key = y + ',' + x
      over.set(key, ascii(cell.glyph || ' ')[0] || ' ')
      actorColors.set(key, cell.color || 'blue')
    }
  }
  for (const a of (map && map.actors) || []) {
    if (!a) continue
    const ax = Math.round(Number(a.x) || 0)
    const ay = Math.round(Number(a.y) || 0)
    const actorSprite = Array.isArray(a.sprite) && a.sprite.length ? a.sprite : null

    if (!actorSprite) {
      const cell = ay + ',' + ax
      over.set(cell, ascii(a.glyph || '?')[0] || '?')
      actorColors.set(cell, a.color || COLOR.foe)
      continue
    }

    const actorW = actorSprite.reduce((widest, line) => Math.max(widest, ascii(line).length), 1)

    let drawX = ax
    const drawY = ay

    const playerAnchor = clamp(HERO_ANCHOR_X, 0, heroW - 1)
    const foeAnchor = Math.floor(actorW / 2)
    const heroLeft = hx - playerAnchor
    const heroRight = heroLeft + heroW - 1
    const defaultActorLeft = ax - foeAnchor
    const defaultActorRight = defaultActorLeft + actorW - 1

    // The horizontal test uses the real sprite boxes, so the vertical one has to
    // as well. It used to be `Math.abs(ay - hy) <= 2`, a literal that predates the
    // taller mover sprites: MOVER_HEIGHT is 4 and the hero is 3 rows, so a hero
    // standing three tiles above an NPC overlapped its head while the guard said
    // they were clear, and the hero painted over it.
    const heroH = heroSpriteData ? heroSpriteData.length : 1
    const heroAnchorRow = Number.isFinite(Number(hero.anchorY))
      ? Math.round(Number(hero.anchorY))
      : Math.floor(heroH / 2)
    const heroTop = hy - clamp(heroAnchorRow, 0, heroH - 1)
    const heroBottom = heroTop + heroH - 1

    const actorH = actorSprite.length
    const actorAnchorRow = Number.isFinite(Number(a.anchorY))
      ? Math.round(Number(a.anchorY))
      : Math.floor(actorH / 2)
    const actorTop = ay - clamp(actorAnchorRow, 0, actorH - 1)
    const actorBottom = actorTop + actorH - 1

    const rowsOverlap = heroTop <= actorBottom && heroBottom >= actorTop

    const isOverlapping =
      heroLeft <= defaultActorRight && heroRight >= defaultActorLeft && rowsOverlap

    if (isOverlapping || Math.max(Math.abs(ax - hx), Math.abs(ay - hy)) <= 2) {
      const wantedSide = Math.sign(ax - hx) || 1
      const rightGap = heroW - 1 - playerAnchor + foeAnchor + 1
      const leftGap = playerAnchor + (actorW - 1 - foeAnchor) + 1
      const right = hx + rightGap
      const left = hx - leftGap
      const minX = camX + foeAnchor
      const maxX = camX + cols - 1 - Math.floor(actorW / 2)
      const preferred = wantedSide > 0 ? right : left
      const alternate = wantedSide > 0 ? left : right
      drawX = preferred >= minX && preferred <= maxX ? preferred : clamp(alternate, minX, maxX)
    }

    const left = drawX - Math.floor(actorW / 2)
    const anchorY = Number.isFinite(Number(a.anchorY))
      ? Math.round(Number(a.anchorY))
      : Math.floor(actorSprite.length / 2)
    const top = drawY - clamp(anchorY, 0, actorSprite.length - 1)

    const footprint = []
    for (let sy = 0; sy < actorSprite.length; sy++) {
      const line = ascii(actorSprite[sy]).padEnd(actorW)
      const first = line.search(/\S/)
      if (first === -1) continue
      let last = line.length - 1
      while (last > first && line[last] === ' ') last--
      for (let sx = first; sx <= last; sx++) {
        if (line[sx] !== ' ') footprint.push(top + sy + ',' + (left + sx))
      }
    }

    if (footprint.some((cell) => occupied.has(cell))) {
      const centre = drawY + ',' + drawX
      if (!occupied.has(centre)) {
        over.set(centre, ascii(a.glyph || '?')[0] || '?')
        actorColors.set(centre, a.color || COLOR.foe)
        occupied.add(centre)
      }
      continue
    }

    for (let sy = 0; sy < actorSprite.length; sy++) {
      const line = ascii(actorSprite[sy]).padEnd(actorW)
      const first = line.search(/\S/)
      if (first === -1) continue
      let last = line.length - 1
      while (last > first && line[last] === ' ') last--
      for (let sx = first; sx <= last; sx++) {
        if (line[sx] === ' ') continue
        const cell = top + sy + ',' + (left + sx)
        over.set(cell, line[sx])
        actorColors.set(cell, a.color || COLOR.foe)
        occupied.add(cell)
      }
    }
  }

  const heroCells = new Set()
  const sprite = Array.isArray(hero.sprite) && hero.sprite.length ? hero.sprite : null
  if (sprite) {
    const spriteW = sprite.reduce((widest, line) => Math.max(widest, ascii(line).length), 1)
    const left = hx - clamp(HERO_ANCHOR_X, 0, spriteW - 1)
    // World coordinates are feet cells. Keeping the whole body above that
    // cell prevents a mover beside a wall from painting through its next row.
    const heroAnchorY = Number.isFinite(Number(hero.anchorY))
      ? Math.round(Number(hero.anchorY))
      : sprite.length - 1
    const top = hy - clamp(heroAnchorY, 0, sprite.length - 1)

    for (let sy = 0; sy < sprite.length; sy++) {
      const line = ascii(sprite[sy]).padEnd(spriteW)
      const first = line.search(/\S/)
      if (first === -1) continue
      let last = line.length - 1
      while (last > first && line[last] === ' ') last--
      for (let sx = first; sx <= last; sx++) {
        if (line[sx] === ' ') continue
        const wx = left + sx
        const wy = top + sy
        if (isSolid({ rows: tiles, width: mapW, height: mapH }, wx, wy)) continue
        const cell = wy + ',' + wx
        over.set(cell, line[sx])
        heroCells.add(cell)
      }
    }
  } else {
    const cell = hy + ',' + hx
    over.set(cell, ascii(hero.glyph || '@')[0] || '@')
    heroCells.add(cell)
  }

  const out = []
  for (let r = 0; r < h; r++) {
    const y = camY + r
    let line = ''
    for (let c = 0; c < cols; c++) {
      const x = camX + c
      const rowStr = y >= 0 && y < mapH ? String(tiles[y]) : ''
      let ch = x >= 0 && x < rowStr.length ? rowStr[x] : ' '
      const key = y + ',' + x
      const g = over.get(key)
      const isActor = g !== undefined
      if (isActor) ch = g
      const visualGlyph = ch === '`' ? ' ' : ch
      const cell = expandCell(ascii(visualGlyph), cellW, isActor)
      const isHero = heroCells.has(key)
      line += paint(cell, isHero ? COLOR.hero : isActor ? actorColors.get(key) : mapColor(ch))
    }
    out.push(padTo(line, w))
  }
  return out.join('\n')
}

/**
 * Approved scrolling hero drawn at eight by three characters. Its two walking
 * poses move the limbs while preserving the exact footprint and visual weight.
 *
 * @param {number|{frame?:number,items?:string[]}} [options]
 * @returns {string[]}
 */
function heroSprite(options = {}) {
  const normalized = typeof options === 'number' ? { frame: options } : options || {}
  return makeMovingHeroSprite({
    frame: normalized.frame,
    items: normalized.items,
    initial: normalized.initial
  })
}

const FIELD_SPRITES = {
  mosquito: {
    lines: ['\\ /', '(o)>', '/ \\'],
    marker: 'm',
    color: 'magenta'
  },
  espectro: {
    lines: ['.-.', '(S)', '~~~'],
    marker: 'S',
    color: 'cyan'
  },
  golem: {
    lines: ['[##]', '[G]', '/ \\'],
    marker: 'G',
    color: 'yellow'
  },
  barbarian_raider: {
    lines: ['{b}', '/|>', '/ \\'],
    marker: 'b',
    color: 'yellow'
  },
  barbarian_thrower: {
    lines: ['{r}', '-|--', '/ \\'],
    marker: 'r',
    color: 'cyan'
  },
  barbarian_chief: {
    lines: ['^B^', '/#\\', '/ \\'],
    marker: 'B',
    color: 'red'
  },
  slime: {
    lines: ['___', '(o)', '~~~'],
    marker: 'o',
    color: 'green'
  },
  skeleton: {
    lines: ['.-.', '|S|', '/ \\'],
    marker: 'S',
    color: 'gray'
  },
  skeleton_knight: {
    lines: ['[_]', '/K]', '/ \\'],
    marker: 'K',
    color: 'cyan'
  },
  skeleton_archer: {
    lines: ['.-)', '-A}', '/ \\'],
    marker: 'A',
    color: 'yellow'
  },
  skeleton_elite: {
    lines: ['[E]', '/|\\', '/ \\'],
    marker: 'E',
    color: 'magenta'
  },
  skeleton_king: {
    lines: ['^K^', '/|\\', '/ \\'],
    marker: 'K',
    color: 'red'
  }
}

// Un aventurero en la terminal: el arma dice el oficio, y en una pelea la estira
// en un golpe si y otro no.
const CRAFT_ART = {
  sword: ['  o /', ' /|/', ' / \\'],
  spear: ['  o |', ' /|\\|', ' / \\|'],
  bow: ['  o )', ' /|-)', ' / \\'],
  staff: ['  o *', ' /|\\|', ' / \\|'],
  hammer: ['  o T', ' /|\\|', ' / \\']
}
const CRAFT_BLOW = {
  sword: '--',
  spear: '-->',
  bow: '->',
  staff: '~*',
  hammer: '=T'
}

function adventurerArt(one) {
  const art = CRAFT_ART[one.craft] || CRAFT_ART.sword
  if (!one.fight || one.fight.swings % 2 === 0) return art
  return ['  o', ' /|' + (CRAFT_BLOW[one.craft] || CRAFT_BLOW.sword), ' / \\']
}

/**
 * Paint roaming field foes as small moving sprites instead of ambiguous map
 * punctuation. World coordinates remain one cell per actor; the sprite is a
 * visual footprint centred on that position and clipped by the camera.
 *
 * @param {object} field
 * @param {string[]} field.rows already-rendered terrain viewport
 * @param {number} field.width world width
 * @param {number} field.height world height
 * @param {{x:number,y:number}} field.player
 * @param {Array<{x:number,y:number,kind:string,glyph?:string}>} field.foes
 * @param {number} w
 * @param {number} h
 * @returns {string}
 */
function fieldPane(field, w, h) {
  const source = ((field && field.rows) || []).map(mapLabels)
  const vh = Math.min(Math.max(0, h), source.length)
  const vw = Math.max(1, w)
  const grid = []
  const colors = []
  const ground = field && (field.mode === 'sur' ? SOUTH : field.mode === 'norte' ? NORTH : null)

  for (let y = 0; y < vh; y++) {
    const row_ = ascii(source[y] || '')
      .padEnd(vw)
      .slice(0, vw)
      .split('')
    grid.push(row_)
    colors.push(
      row_.map((ch) => {
        if (ground && ground[ch]) return ground[ch]
        if (field && field.mode === 'boss' && ch === '.') return 'gray'
        if (field && field.mode === 'boss' && ch === ',') return 'red'
        if (ch === '~') return 'red'
        if (ch === '.' || ch === '"') return 'green'
        if (ch === ',') return 'green'
        if (ch === '%') return 'gray'
        if (ch === ':') return 'yellow'
        if (ch === '*') return 'magenta'
        if (ch === 'o') return 'gray'
        if (ch === '<') return 'cyan'
        if (ch === '#' || ch === '|' || ch === '-' || ch === '[' || ch === ']') return 'gray'
        if (ch === '^' || ch === 'v') return 'cyan'
        if (ch === 'X') return 'cyan'
        if (ch === 'J' || ch === 'U') return 'cyan'
        if (ch === 'O') return 'magenta'
        if (ch === '=' || ch === 'T') return 'yellow'
        return null
      })
    )
  }

  const player = (field && field.player) || { x: 0, y: 0 }
  const px = Math.round(Number(player.x) || 0)
  const py = Math.round(Number(player.y) || 0)
  const worldW = Math.max(vw, Math.round(Number(field && field.width) || vw))
  const worldH = Math.max(vh, Math.round(Number(field && field.height) || vh))
  const boss = field && field.boss
  const { ox, oy } = bossCamera(player, boss, worldW, worldH, vw, vh)
  const playerArt =
    Array.isArray(player.sprite) && player.sprite.length
      ? player.sprite
      : heroSprite({ frame: px + py, items: player.items })
  const playerW = playerArt.reduce((widest, line) => Math.max(widest, ascii(line).length), 1)
  const playerH = playerArt.length

  const put = (x, y, ch, color) => {
    const gx = Math.round(x) - ox
    const gy = Math.round(y) - oy
    if (gx < 0 || gy < 0 || gx >= vw || gy >= vh) return
    grid[gy][gx] = ascii(ch || ' ')[0] || ' '
    colors[gy][gx] = color
  }

  // Un capitulo aparte (lib/sur, lib/norte) manda sus avisos y sus figuras ya resueltos.
  for (const mark of (field && field.marks) || []) put(mark.x, mark.y, mark.glyph, mark.color)
  for (const actor of (field && field.actors) || []) {
    const left = Math.round(actor.x) - Math.floor(actor.lines[0].length / 2)
    const top = Math.round(actor.y) - actor.lines.length + 1
    actor.lines.forEach((line, sy) => {
      for (let sx = 0; sx < line.length; sx++) {
        if (line[sx] !== ' ') put(left + sx, top + sy, line[sx], actor.color)
      }
    })
  }

  const occupied = new Set()
  const guideArt = ['  /\\', ' (o)', ' /|\\', ' / \\']
  for (const guide of (field && field.guides) || []) {
    const left = Math.round(guide.x) - 2
    const top = Math.round(guide.y) - guideArt.length + 1
    for (let sy = 0; sy < guideArt.length; sy++) {
      for (let sx = 0; sx < guideArt[sy].length; sx++) {
        if (guideArt[sy][sx] === ' ') continue
        put(left + sx, top + sy, guideArt[sy][sx], 'cyan')
        occupied.add(top + sy + ',' + (left + sx))
      }
    }
  }
  if (boss && !boss.defeated) {
    // Reuse Tripo geometry on the existing 43x13 canvas. Telegraphs and
    // hazards below still come from the original combat simulation.
    const facing = boss.frame === 'punchLeft' ? 5 : boss.frame === 'punchRight' ? 7 : 6
    const bossArt = FIELD_COLOSSUS.variants[0].frames[facing]
    const left = Math.round(boss.x) - WORLD_BOSS.fieldSprite.anchor.x
    const top = Math.round(boss.y) - WORLD_BOSS.fieldSprite.anchor.y
    const bossColor = boss.active ? (boss.phase === 'furia' ? 'magenta' : 'red') : 'gray'
    for (let sy = 0; sy < bossArt.length; sy++) {
      const line = bossArt[sy]
      for (let sx = 0; sx < line.length; sx++) {
        if (line[sx] === ' ') continue
        put(left + sx, top + sy, line[sx], bossColor)
        occupied.add(top + sy + ',' + (left + sx))
      }
    }
  }

  // Las celdas del monstruo que pelea con el heroe.
  const rival = new Set()
  const foes = [...((field && field.foes) || [])].filter(Boolean).sort((a, b) => {
    const ad = Math.hypot(Number(a.x) - px, Number(a.y) - py)
    const bd = Math.hypot(Number(b.x) - px, Number(b.y) - py)
    return ad - bd
  })
  for (const foe of foes) {
    if (!foe) continue
    const sprite = FIELD_SPRITES[foe.kind]
    const foeColor = foe.active ? 'red' : sprite && sprite.color
    if (!sprite) {
      put(foe.x, foe.y, foe.glyph || '?', 'red')
      continue
    }

    const height = sprite.lines.length
    const width = sprite.lines.reduce((widest, line) => Math.max(widest, line.length), 1)
    let drawX = Math.round(foe.x)
    let drawY = Math.round(foe.y)

    if (foe.active) {
      // Logical centres are one tile apart when hitboxes touch, but the ASCII
      // bodies are wider than one tile. Separate only their presentation so
      // both fighters remain readable without lying to collision or distance.
      const wantedSide = Math.sign(foe.x - px) || 1
      const playerAnchor = clamp(HERO_ANCHOR_X, 0, playerW - 1)
      const foeAnchor = Math.floor(width / 2)
      const rightGap = playerW - 1 - playerAnchor + foeAnchor + 1
      const leftGap = playerAnchor + (width - 1 - foeAnchor) + 1
      const right = px + rightGap
      const left = px - leftGap
      const minX = ox + Math.floor(width / 2)
      const maxX = ox + vw - 1 - Math.floor(width / 2)
      const preferred = wantedSide > 0 ? right : left
      const alternate = wantedSide > 0 ? left : right
      drawX = preferred >= minX && preferred <= maxX ? preferred : clamp(alternate, minX, maxX)
      drawY = clamp(py, oy + height - 1, oy + vh - 1)
    }

    const left = drawX - Math.floor(width / 2)
    const top = drawY - height + 1
    const footprint = []
    for (let sy = 0; sy < height; sy++) {
      for (let sx = 0; sx < width; sx++) footprint.push(top + sy + ',' + (left + sx))
    }

    if (footprint.some((cell) => occupied.has(cell))) {
      const centre = drawY + ',' + drawX
      if (!occupied.has(centre)) {
        put(drawX, drawY, sprite.marker, foeColor)
        occupied.add(centre)
      }
      continue
    }

    for (let sy = 0; sy < height; sy++) {
      const line = sprite.lines[sy].padEnd(width)
      for (let sx = 0; sx < width; sx++) {
        if (line[sx] === ' ') continue
        put(left + sx, top + sy, line[sx], foeColor)
        if (foe.active) rival.add(top + sy + ',' + (left + sx))
      }
    }
    for (let y = top - 1; y <= top + height; y++) {
      for (let x = left - 1; x <= left + width; x++) occupied.add(y + ',' + x)
    }
  }

  // Los aventureros, despues de los monstruos: el que esta mas al sur tapa al de
  // atras, y ninguno tapa al monstruo que pelea con el heroe.
  const adventurers = ((field && field.people) || [])
    .filter((one) => one && one.kind === 'adventurer')
    .sort((a, b) => a.y - b.y)
  for (const one of adventurers) {
    const art = adventurerArt(one)
    const left = Math.round(one.x) - 2
    const top = Math.round(one.y) - art.length + 1
    for (let sy = 0; sy < art.length; sy++) {
      for (let sx = 0; sx < art[sy].length; sx++) {
        if (art[sy][sx] === ' ' || rival.has(top + sy + ',' + (left + sx))) continue
        put(left + sx, top + sy, art[sy][sx], one.fight ? 'yellow' : 'green')
      }
    }
  }

  // Telegraphs lock the future trajectory before release. They never damage;
  // hazards paint over them once the cast becomes real.
  for (const warning of (boss && boss.telegraphs) || []) {
    const key = Math.round(warning.y) + ',' + Math.round(warning.x)
    if (occupied.has(key)) continue
    put(warning.x, warning.y, warning.glyph || '!', 'yellow')
  }

  // Powers sit above monsters so a damaging hitbox can never become invisible
  // just because a patrol crossed its coordinate. The hero remains the top
  // layer and visibly receives the contact on the next frame.
  for (const hazard of (boss && boss.hazards) || []) {
    const hazardColor =
      hazard.kind === 'rune' ? 'magenta' : hazard.kind === 'wave' ? 'cyan' : 'yellow'
    put(hazard.x, hazard.y, hazard.glyph || '*', hazardColor)
  }

  // The player is always the top layer, including when a sprite overlaps the
  // activation edge on the step that starts combat. Its logical coordinate is
  // the torso, so adding equipment never changes collision or aggro distance.
  const playerLeft = px - clamp(HERO_ANCHOR_X, 0, playerW - 1)
  const playerTop = py - playerH + 1
  for (let sy = 0; sy < playerH; sy++) {
    const line = ascii(playerArt[sy]).padEnd(playerW)
    for (let sx = 0; sx < playerW; sx++) {
      const ch = line[sx]
      if (ch === ' ') continue
      put(playerLeft + sx, playerTop + sy, ch, COLOR.hero)
    }
  }

  return grid.map((line, y) => paintRuns(line, colors[y])).join('\n')
}

// ---------------------------------------------------------------------------
// the arena
// ---------------------------------------------------------------------------

/**
 * The fight, on one horizontal line.
 *
 * Distance is the whole game here: reach decides who lands a hit, so the two
 * fighters are placed by their real `x` on a track scaled to the pane, and the
 * hero's reach is drawn under them as a run of dots. The player is meant to be
 * able to see the mistake, not read about it, which is why the dots stop
 * exactly where the weapon does.
 *
 * @param {object} c
 * @param {number} [c.span] arena length in cells, world.ARENA
 * @param {object} c.hero  { glyph, sprite?, name, x, hp, maxhp, reach, cooldown, cooldownMax }
 * @param {object} c.foe   { glyph, name, x, hp, maxhp, portrait? }
 * @param {number} [c.turn] visible combat turn
 * @param {number} [c.turnTicks] world ticks resolved by one visible turn
 * @param {string} [c.over] result banner, e.g. 'ganaste'
 * @param {number} w
 * @param {number} h
 * @returns {string}
 */
function arenaPane(c, w, h) {
  const span = Number(c && c.span) > 0 ? Number(c.span) : 40
  const hero = (c && c.hero) || {}
  const foe = (c && c.foe) || {}
  const track = Math.max(4, w)

  const at = (x) => Math.round((clamp(Number(x) || 0, 0, span) / span) * (track - 1))
  let hp = at(hero.x)
  let fp = at(foe.x === undefined ? span : foe.x)
  // Two glyphs cannot share a column. Nudging the foe (never the hero) keeps
  // the player's own position honest when the fight collapses to nothing.
  if (fp === hp) fp = Math.min(track - 1, hp + 1)
  if (fp === hp) hp = Math.max(0, fp - 1)

  const hg = ascii(hero.glyph || '@')[0] || '@'
  const fg = ascii(foe.glyph || '?')[0] || '?'

  const glyphs = new Array(track).fill(' ')
  glyphs[hp] = paint(hg, COLOR.hero)
  glyphs[fp] = paint(fg, COLOR.foe)

  const ground = '+' + '-'.repeat(Math.max(0, track - 2)) + '+'

  const reach = Math.max(0, Number(hero.reach) || 0)
  const reachCells = Math.round((reach / span) * (track - 1))
  const dots = new Array(track).fill(' ')
  for (let i = 1; i <= reachCells; i++) {
    const at_ = hp + i
    if (at_ < track) dots[at_] = '.'
  }
  const inReach = Math.abs((Number(foe.x) || 0) - (Number(hero.x) || 0)) <= reach

  const fhp = Number(foe.hp) || 0
  const fmax = Number(foe.maxhp) || 1
  const hhp = Number(hero.hp) || 0
  const hmax = Number(hero.maxhp) || 1

  const cdMax = Math.max(1, Number(hero.cooldownMax) || 1)
  const cdLeft = clamp(Number(hero.cooldown) || 0, 0, cdMax)
  const ready = cdLeft <= 0
  const cdW = Math.min(14, Math.max(6, w - 22))
  const cdBar = paint(bar(cdMax - cdLeft, cdMax, cdW), ready ? COLOR.yes : COLOR.cooldown)
  const dist = Math.round(Math.abs((Number(foe.x) || 0) - (Number(hero.x) || 0)))
  const turn = Math.max(1, Math.floor(Number(c && c.turn) || 1))
  const turnTicks = Math.max(1, Math.floor(Number(c && c.turnTicks) || 1))
  const waitTurns = Math.max(0, Math.ceil(cdLeft / turnTicks))

  const lines = [
    row(
      w,
      paint(fg + ' ' + ascii(t(foe.name || 'enemigo')), COLOR.foe),
      paint(t('TURNO ') + turn, COLOR.gold) + '  ' + fhp + '/' + fmax
    ),
    paint(bar(fhp, fmax, w), hpColor(fhp / fmax))
  ]

  const portrait = Array.isArray(foe.portrait) ? foe.portrait.slice(0, 4) : []
  const heroArt = Array.isArray(hero.sprite) ? hero.sprite.slice(0, 4) : []
  if (h >= 18 && (portrait.length || heroArt.length)) {
    lines.push('')
    const artH = Math.max(portrait.length, heroArt.length)
    for (let i = 0; i < artH; i++) {
      const foeLine = portrait[i] ? paint(ascii(portrait[i]).trimEnd(), COLOR.foe) : ''
      const heroLine = heroArt[i] ? paint(ascii(heroArt[i]).trimEnd(), COLOR.hero) : ''
      lines.push(row(w, foeLine, heroLine))
    }
  }

  lines.push(
    '',
    padTo(glyphs.join(''), w),
    padTo(paint(ground, COLOR.border), w),
    row(
      w,
      dots.join(''),
      inReach ? paint(t('EN ALCANCE'), COLOR.yes) : paint(t('FUERA DE ALCANCE'), COLOR.no)
    ),
    '',
    row(w, paint(hg + ' ' + t(ascii(hero.name || 'vos')), COLOR.hero), hhp + '/' + hmax),
    paint(bar(hhp, hmax, w), hpColor(hhp / hmax)),
    '',
    row(
      w,
      t('proximo golpe ') + cdBar,
      ready ? paint(t('LISTO'), COLOR.yes) : t('espera ') + waitTurns
    ),
    row(w, t('alcance del arma ') + reach, t('distancia ') + dist)
  )

  if (c && c.over) {
    const banner = '-- ' + ascii(c.over) + ' --'
    const left = Math.max(0, Math.floor((w - style.width(banner)) / 2))
    lines.push('')
    lines.push(padTo(' '.repeat(left) + style().bold(true).render(banner), w))
  }

  return style().width(w).height(h).alignVertical(style.position.center).render(lines.join('\n'))
}

// ---------------------------------------------------------------------------
// the shop
// ---------------------------------------------------------------------------

/**
 * A shop: what is for sale, what it costs, and what you can actually afford.
 *
 * Affordability is spelled out in words as well as in colour. A player on a
 * monochrome terminal, or one who cannot tell red from green, still has to be
 * able to see why the purchase is not happening.
 *
 * @param {object} shop
 * @param {string} [shop.title]
 * @param {number} [shop.gold]
 * @param {number} [shop.cursor] index of the highlighted row
 * @param {Array<{name: string, glyph?: string, price: number, about?: string, owned?: boolean}>} shop.items
 * @param {number} w
 * @param {number} h
 * @returns {string}
 */
function shopPane(shop, w, h) {
  const gold = Number(shop && shop.gold) || 0
  const items = (shop && shop.items) || []
  const cursor = Math.round(Number(shop && shop.cursor) || 0)

  const lines = [
    row(
      w,
      style()
        .bold(true)
        .render(ascii(t((shop && shop.title) || 'tienda'))),
      paint(t('oro ') + gold, COLOR.gold)
    ),
    '-'.repeat(w)
  ]

  const loadout = shop && shop.loadout
  if (loadout) {
    lines.push(row(w, t('izq ') + itemLabel(loadout.left), t('der ') + itemLabel(loadout.right)))
    lines.push(
      row(w, t('pecho ') + itemLabel(loadout.chest), t('casco ') + itemLabel(loadout.head))
    )
    lines.push(row(w, t('botas ') + itemLabel(loadout.boots)))
    lines.push('-'.repeat(w))
  }

  if (items.length === 0) {
    lines.push('')
    lines.push(t('no hay nada a la venta'))
    return style().width(w).height(h).render(lines.join('\n'))
  }

  const tags = items.map((it) => {
    if (it.equipped) return t('equipado')
    if (it.stored) return t('depositado')
    if (it.owned) return t('equipar')
    const price = Number(it.price) || 0
    return gold >= price ? t('comprar') : t('faltan ') + (price - gold)
  })
  let tagW = 0
  let priceW = 0
  for (let i = 0; i < items.length; i++) {
    tagW = Math.max(tagW, tags[i].length)
    priceW = Math.max(priceW, String(Number(items[i].price) || 0).length)
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const price = Number(it.price) || 0
    const here = i === cursor
    const left = (here ? '> ' : '  ') + itemLabel(it)
    const right = padLeftTo(String(price), priceW) + ' o  ' + padTo(tags[i], tagW)
    const color = it.owned ? null : gold >= price ? COLOR.yes : COLOR.no
    const line = row(w, here ? style().bold(true).render(left) : left, paint(right, color))
    lines.push(line)
  }

  if (shop && shop.hint) {
    lines.push(
      style()
        .faint(true)
        .render(padTo(ascii(t(shop.hint)), w))
    )
  }

  const sel = items[clamp(cursor, 0, items.length - 1)]
  if (sel && sel.id === 'iron_helmet') {
    const preview = turntableFrame(HELMET_TURNTABLE, w, h - lines.length - 1, shop.frame)
    if (preview) lines.push(t('YELMO DE HIERRO'), ...preview)
  }
  if (sel && sel.about) {
    lines.push('-'.repeat(w))
    for (const l of wrap(ascii(t(sel.about)), w)) lines.push(style().faint(true).render(l))
  }

  return style().width(w).height(h).render(lines.join('\n'))
}

const EQUIPMENT_LABELS = {
  left_hand: t('mano izquierda'),
  right_hand: t('mano derecha'),
  chest: t('pecho'),
  head: t('casco'),
  boots: t('botas')
}

/** Inventory and home chest share one layout so transfers remain obvious. */
function inventoryPane(model, w, h) {
  const home = !!(model && model.home)
  const tab = model && model.tab === 'stored' ? 'stored' : 'carried'
  const items = (model && model.items) || []
  const equipped = (model && model.equipment) || {}
  const cursor = clamp(
    Math.floor(Number(model && model.cursor) || 0),
    0,
    Math.max(0, items.length - 1)
  )
  const combat = (model && model.combat) || {}
  const lines = [
    row(
      w,
      style()
        .bold(true)
        .render(home ? t('DEPOSITO DEL HOGAR') : t('EQUIPO Y MOCHILA')),
      t`${items.length} / mochila`
    ),
    '-'.repeat(w)
  ]

  if (home) {
    lines.push(tab === 'carried' ? t('[ MOCHILA ]   deposito') : t('  mochila   [ DEPOSITO ]'))
    lines.push('-'.repeat(w))
  }

  lines.push(row(w, style().bold(true).render(t('EQUIPO ACTIVO')), t('5 RANURAS')))
  for (const slot of ['left_hand', 'right_hand', 'chest', 'head', 'boots']) {
    const item = equipped[slot]
    const label = `[${t(EQUIPMENT_LABELS[slot]).toUpperCase()}]`
    lines.push(
      row(
        w,
        `${padTo(label, 18)} ${itemLabel(item)}`,
        item ? paint(t('EQUIPADO'), COLOR.yes) : style().faint(true).render(t('VACIO'))
      )
    )
  }
  lines.push(
    row(
      w,
      t`ATAQUE ${Number(combat.atk) || 1}   DEFENSA ${Number(combat.defense) || 0}`,
      t`ALCANCE ${Number(combat.reach) || 1}`
    )
  )
  // Los materiales de la herreria (lib/forge.js), si la pantalla tiene lugar.
  const mats = (model && model.mats) || []
  if (mats.length && h >= 20) {
    const list = mats.map((mat) => `${ascii(mat.glyph)} ${ascii(t(mat.short))} ${mat.have}`)
    lines.push(padTo(t('MATERIALES  ') + list.join('  '), w))
  }
  lines.push('-'.repeat(w))

  const sectionTitle = tab === 'stored' ? t('DEPOSITO') : t('MOCHILA')
  lines.push(row(w, style().bold(true).render(sectionTitle), t('selecciona con arriba / abajo')))

  if (items.length === 0) {
    lines.push(tab === 'stored' ? t('el deposito esta vacio') : t('no llevas ningun objeto'))
    return style().width(w).height(h).render(lines.join('\n'))
  }

  const selectedItem = items[cursor]
  const preview =
    selectedItem && selectedItem.id === 'iron_helmet'
      ? turntableFrame(HELMET_TURNTABLE, w, h - lines.length - 6, model.frame)
      : null
  const previewRows = preview ? preview.length + 1 : 0
  const detailRows = h >= 20 ? 4 : 0
  const visibleRows = Math.max(1, h - lines.length - detailRows - previewRows)
  const start = clamp(
    cursor - Math.floor(visibleRows / 2),
    0,
    Math.max(0, items.length - visibleRows)
  )
  const end = Math.min(items.length, start + visibleRows)
  for (let index = start; index < end; index++) {
    const item = items[index]
    const selected = index === cursor
    const marker = selected ? '> ' : '  '
    const state = item.equipped ? '[E]' : '[ ]'
    const slot = t(EQUIPMENT_LABELS[item.slot] || item.slot || '')
    lines.push(
      row(
        w,
        selected
          ? style()
              .bold(true)
              .render(marker + state + ' ' + itemLabel(item))
          : marker + state + ' ' + itemLabel(item),
        item.equipped ? paint(t('EQUIPADO'), COLOR.yes) : slot
      )
    )
  }

  const selected = items[cursor]
  if (preview) lines.push(t('YELMO DE HIERRO'), ...preview)
  if (selected && detailRows) {
    lines.push('-'.repeat(w))
    const stats = []
    if (selected.atk) stats.push(t`ataque +${selected.atk}`)
    if (selected.defense) stats.push(t`defensa +${selected.defense}`)
    if (selected.reach) stats.push(t`alcance ${selected.reach}`)
    if (selected.hpBonus) stats.push(t`vida +${selected.hpBonus}`)
    if (selected.speed) stats.push(t`velocidad ${selected.speed > 0 ? '+' : ''}${selected.speed}`)
    lines.push(
      row(
        w,
        style()
          .bold(true)
          .render(t('DETALLE  ') + itemLabel(selected)),
        t(EQUIPMENT_LABELS[selected.slot] || selected.slot || '').toUpperCase()
      )
    )
    lines.push(stats.length ? stats.join('  |  ') : t('sin bonificaciones'))
    if (selected.about) {
      lines.push(
        style()
          .faint(true)
          .render(wrap(ascii(t(selected.about)), w)[0])
      )
    }
  }
  return style().width(w).height(h).render(lines.join('\n'))
}

function rankingPane(model, w, h) {
  const tab = model && model.tab === 'pvp' ? 'pvp' : 'level'
  const entries = [...((model && model.entries) || [])]
  entries.sort((a, b) => {
    if (tab === 'pvp') {
      return (
        b.wins - a.wins || a.losses - b.losses || b.level - a.level || a.name.localeCompare(b.name)
      )
    }
    return b.level - a.level || b.wins - a.wins || a.name.localeCompare(b.name)
  })

  const lines = [
    row(
      w,
      tab === 'level' ? t('[ NIVEL ]   pvp') : t('  nivel   [ PVP ]'),
      t((model && model.place) || 'estatua de los heroes')
    ),
    '-'.repeat(w),
    tab === 'level'
      ? row(w, t('#  HEROE'), t('NIVEL   ORIGEN'))
      : row(w, t('#  HEROE'), t('V  D   NIVEL')),
    '-'.repeat(w)
  ]
  const visible = Math.max(1, h - lines.length)
  for (let i = 0; i < Math.min(entries.length, visible); i++) {
    const entry = entries[i]
    const place = String(i + 1).padStart(2) + ' '
    const name = place + ascii(entry.name || 'viajero')
    if (tab === 'level') {
      lines.push(row(w, name, t`nv ${entry.level || 1}   ${t(ascii(entry.source || 'local'))}`))
    } else {
      lines.push(
        row(
          w,
          name,
          t`${Number(entry.wins) || 0}  ${Number(entry.losses) || 0}   nv ${entry.level || 1}`
        )
      )
    }
  }
  if (entries.length === 0) lines.push(t('todavia no hay heroes registrados'))
  return style().width(w).height(h).render(lines.join('\n'))
}

/** El nombre corto de la region de una piedra de viaje, para la lista. */
const TRAVEL_REGIONS = { city: 'RUNA', nox: 'NOX', field: 'pradera' }

/**
 * Las piedras de viaje: las conocidas se eligen con el cursor, las que faltan
 * se cuentan sin decir donde estan. `blocked` es el motivo si no se puede viajar.
 *
 * @param {{ entries: object[], cursor?: number, blocked?: string, fee?: number }} model
 * @param {number} w
 * @param {number} h
 * @returns {string}
 */
function travelPane(model, w, h) {
  const entries = (model && model.entries) || []
  const cursor = Math.round(Number(model && model.cursor) || 0)
  const known = entries.filter((entry) => entry.known)
  const fee = Math.max(0, Math.floor(Number(model && model.fee) || 0))
  const lines = [
    row(
      w,
      style().bold(true).render(t('PIEDRAS DE VIAJE')),
      t`conocidas ${known.length}/${entries.length}`
    ),
    '-'.repeat(w)
  ]
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (!entry.known) continue
    const here = i === cursor
    const left = (here ? '> ' : '  ') + ascii(t(entry.name))
    const tag = entry.here ? t('estas aca') : t(TRAVEL_REGIONS[entry.region] || entry.region)
    const line = row(w, here ? style().bold(true).render(left) : left, tag)
    lines.push(entry.here ? style().faint(true).render(line) : line)
  }
  const missing = entries.length - known.length
  if (missing > 0) {
    lines.push(
      style()
        .faint(true)
        .render(t`  ??? ${missing} sin descubrir`)
    )
  }
  lines.push('-'.repeat(w))
  if (model && model.blocked) {
    for (const l of wrap(ascii(t(model.blocked)), w)) lines.push(paint(l, COLOR.no))
  } else {
    const cost = fee > 0 ? t`el viaje cuesta ${fee} oro` : t('el viaje es gratis')
    for (const l of wrap(ascii(cost + t('; camina cerca de una piedra para descubrirla')), w)) {
      lines.push(style().faint(true).render(l))
    }
  }
  return style().width(w).height(h).render(lines.join('\n'))
}

// ---------------------------------------------------------------------------
// habilidades (L8, lib/skills.js)
// ---------------------------------------------------------------------------

/** Como se lee el estado de una activa en la linea de la pelea. */
const SKILL_STATES = {
  ready: ['listo', COLOR.yes],
  armed: ['armada', 'yellow'],
  used: ['usado', null],
  blocked: ['todavia no', null],
  locked: ['-', null]
}

/**
 * La linea de las tres activas en la pelea: "1 Remate listo  2 Escudo espera 2
 * 3 Aliento usado". Lo apagado va tenue.
 * @param {object[]} bar Runa.skillBar()
 * @param {number} w
 * @returns {string}
 */
function skillLine(bar, w) {
  const parts = (bar || []).map((skill) => {
    const [word, color] =
      skill.state === 'wait'
        ? [`${t('espera')} ${Number(skill.wait) || 0}`, null]
        : SKILL_STATES[skill.state] || SKILL_STATES.locked
    const text = `${ascii(skill.key)} ${ascii(t(skill.name))} ${t(word)}`
    if (color) return paint(text, color)
    return style().faint(true).render(text)
  })
  return padTo(parts.join('  '), w)
}

/**
 * El panel del campo con la linea de las activas abajo, si hay. `paint(rows)`
 * dibuja el campo en esa cantidad de filas.
 * @param {object[]|null} bar
 * @param {number} w
 * @param {number} h
 * @param {function(number): string} paintPane
 * @returns {string}
 */
function withSkillLine(bar, w, h, paintPane) {
  if (!bar || h < 4) return paintPane(h)
  const pane = String(paintPane(h - 1))
  const rows = pane.split('\n').slice(0, h - 1)
  while (rows.length < h - 1) rows.push(' '.repeat(w))
  return rows.join('\n') + '\n' + skillLine(bar, w)
}

/**
 * La charla (Runa.talkModel) en los renglones de abajo del mapa: quien habla, lo que
 * dice, la mision que ofrece y las respuestas.
 * @param {object} talk
 * @param {number} w
 * @returns {string[]}
 */
function talkRows(talk, w) {
  const head = '- ' + ascii(t(`${talk.name}, ${talk.role}`)) + ' '
  const rows = [paint(padTo(head + '-'.repeat(Math.max(0, w - style.width(head))), w), COLOR.gold)]
  for (const line of talk.lines) {
    for (const text of wrap(ascii(t(line)), w - 2)) rows.push(padTo(' ' + text, w))
  }
  if (talk.note) rows.push(paint(padTo(' ' + ascii(t(talk.note)), w), COLOR.gold))
  talk.choices.forEach((one, i) => {
    const here = i === talk.cursor
    const text = padTo(`${here ? ' > ' : '   '}${i + 1} ${ascii(t(one.text))}`, w)
    rows.push(here ? style().bold(true).render(text) : text)
  })
  return rows
}

/**
 * Un panel con la charla abajo, si hay una. `paintPane` recibe el alto que le queda.
 * @param {object|null} talk
 * @param {number} w
 * @param {number} h
 * @param {(h: number) => string} paintPane
 * @returns {string}
 */
function withTalk(talk, w, h, paintPane) {
  if (!talk) return paintPane(h)
  const rows = talkRows(talk, w).slice(-Math.max(1, h - 1))
  const free = Math.max(1, h - rows.length)
  const pane = String(paintPane(free)).split('\n').slice(0, free)
  while (pane.length < free) pane.push(' '.repeat(w))
  return [...pane, ...rows].join('\n')
}

/** Si con una charla abierta entra la ficha al costado. */
function talkSide(width) {
  return width >= TALK_SIDE_MIN
}

/**
 * La pantalla de habilidades (tecla C): los puntos libres, las seis
 * habilidades con su rango [##-], lo que dan ahora y lo que da el siguiente
 * rango de la elegida, y como reasignar.
 * @param {object} model Runa.skillsModel()
 * @param {number} w
 * @param {number} h
 * @returns {string}
 */
function skillsPane(model, w, h) {
  const rows = (model && model.rows) || []
  const cursor = Math.round(Number(model && model.cursor) || 0)
  const free = Math.max(0, Math.floor(Number(model && model.free) || 0))
  const lines = [
    row(
      w,
      style().bold(true).render(t('HABILIDADES')),
      paint(t`puntos libres: ${free}`, free > 0 ? COLOR.yes : null)
    ),
    '-'.repeat(w)
  ]
  for (let i = 0; i < rows.length; i++) {
    const skill = rows[i]
    const here = i === cursor
    const pips =
      '[' + '#'.repeat(skill.rank) + '-'.repeat(Math.max(0, skill.max - skill.rank)) + ']'
    const key = skill.key ? skill.key + ' ' : '  '
    const name = (here ? '> ' : '  ') + key + ascii(t(skill.name))
    const tag = skill.kind === 'active' ? t('activa') : t('pasiva')
    const line = row(w, here ? style().bold(true).render(name) : name, pips + ' ' + tag)
    lines.push(skill.rank > 0 ? line : style().faint(true).render(line))
  }
  lines.push('-'.repeat(w))
  const pick = rows[cursor]
  if (pick) {
    if (pick.now) lines.push(padTo(t('ahora: ') + ascii(t(pick.now)), w))
    if (pick.next) {
      const next = t`rango ${pick.rank + 1}: ` + ascii(t(pick.next))
      lines.push(padTo(pick.ok ? paint(next, COLOR.yes) : next, w))
      if (!pick.ok && pick.reason) lines.push(paint(padTo(ascii(t(pick.reason)), w), COLOR.no))
    } else {
      lines.push(padTo(t('rango maximo'), w))
    }
  }
  const respec = (model && model.respec) || {}
  const cost = Math.max(0, Math.floor(Number(respec.cost) || 0))
  const text = respec.smith
    ? respec.confirm
      ? t`x otra vez: ${ascii(respec.smith)} reasigna por ${cost} oro`
      : t`x reasignar con ${ascii(respec.smith)}: ${cost} oro`
    : t`reasignar: Sira (RUNA) o Theryn (NOX), ${cost} oro`
  for (const l of wrap(text, w)) lines.push(style().faint(!respec.smith).render(l))
  return style()
    .width(w)
    .height(h)
    .render(lines.slice(0, Math.max(1, h)).join('\n'))
}

/**
 * La pantalla del grupo (tecla U): quien va con el heroe, los aventureros con lo que
 * piden y lo que ponen, y si se los puede contratar aca.
 * @param {object} model Runa.partyModel()
 * @param {number} w
 * @param {number} h
 * @returns {string}
 */
function partyPane(model, w, h) {
  const rows = (model && model.rows) || []
  const cursor = Math.round(Number(model && model.cursor) || 0)
  const ally = model && model.ally
  // En la terminal mas chica (64x16) no entra todo: sin la segunda raya y sin el oficio
  // queda lugar para lo que hay que confirmar.
  const low = h < 14
  const lines = [
    row(w, style().bold(true).render(t('GRUPO')), paint(t`oro ${model.gold}`, COLOR.gold))
  ]
  if (ally) {
    const left = t`peleas ${ally.left}/${ally.total}`
    const whole = t`con vos: ${ascii(ally.name)}, vida ${ally.hp}/${ally.maxhp}`
    const fits = style.width(whole) + style.width(left) < w
    lines.push(row(w, fits ? whole : `${ascii(ally.name)} ${ally.hp}/${ally.maxhp}`, left))
  } else lines.push(padTo(t('no va nadie con vos'), w))
  lines.push('-'.repeat(w))
  for (let i = 0; i < rows.length; i++) {
    const one = rows[i]
    const name = (i === cursor ? '> ' : '  ') + ascii(one.name)
    const right = one.hired ? t('va con vos') : t`${one.price} oro`
    const line = row(w, i === cursor ? style().bold(true).render(name) : name, right)
    lines.push(one.hired || one.ok ? line : style().faint(true).render(line))
  }
  if (!low) lines.push('-'.repeat(w))
  const pick = rows[cursor]
  if (pick) {
    const blow = `${pick.damage} / ${decimal(pick.seconds, 1)} s`
    if (!low) lines.push(padTo(ascii(t(pick.role)), w))
    lines.push(
      padTo(t`nivel ${pick.level}, vida ${pick.maxhp}, defensa ${pick.defense}`, w),
      padTo(t`${ascii(t(pick.weapon))}: golpe ${blow}`, w)
    )
    const text = pick.hired
      ? model.confirm === 'dismiss'
        ? t`x otra vez: ${ascii(pick.name)} se va y lo pagado no vuelve`
        : t('x despedir')
      : pick.ok
        ? model.confirm === 'hire:' + pick.id
          ? t`enter otra vez: ${pick.price} oro por ${pick.fights} peleas`
          : t`enter contratar: ${pick.price} oro por ${pick.fights} peleas`
        : ascii(t(pick.reason))
    const color = pick.hired ? null : pick.ok ? COLOR.yes : COLOR.no
    for (const l of wrap(text, w)) lines.push(paint(l, color))
  }
  return style()
    .width(w)
    .height(h)
    .render(lines.slice(0, Math.max(1, h)).join('\n'))
}

/**
 * Lo que dice un item en la herreria: "golpe 5 cada 1,20 s, alcance 2" para un
 * arma y "vida +4" para una armadura.
 * @param {object} stats de Runa.smithyModel()
 * @param {number} tps ticks por segundo
 * @returns {string}
 */
function forgeStats(stats, tps) {
  if (!stats) return ''
  if (stats.weapon) {
    const secs = decimal((Number(stats.cooldown) || 0) / (Number(tps) || 30))
    return `${t('golpe')} ${stats.hit} ${t('cada')} ${secs} s, ${t('alcance')} ${stats.reach}`
  }
  return t`vida +${Number(stats.hp) || 0}`
}

/** "70 oro, 4 hierro (tenes 5), 2 acero barbaro (tenes 1)", o "gratis". */
function forgeCost(cost) {
  if (!cost) return ''
  const parts = []
  if (cost.gold) parts.push(t`${cost.gold} oro`)
  for (const mat of cost.mats || []) {
    parts.push(`${mat.need} ${ascii(t(mat.name))} ` + t`(tenes ${mat.have})`)
  }
  return parts.length ? parts.join(', ') : t('gratis')
}

/**
 * La herreria de Sira (hasta +3) o de Theryn (hasta +5): tres pestanas
 * (mejorar, templar, desguazar), los materiales, los items de la mochila y el
 * deposito con lo forjado, y para el elegido el costo y lo que cambia.
 * @param {object} model Runa.smithyModel()
 * @param {number} w
 * @param {number} h
 * @returns {string}
 */
function smithyPane(model, w, h) {
  const m = model || {}
  const rows = m.rows || []
  const cursor = clamp(Math.round(Number(m.cursor) || 0), 0, Math.max(0, rows.length - 1))
  const tabs = (m.tabs || []).map((tab) =>
    tab === m.tab ? `[ ${t(tab).toUpperCase()} ]` : `  ${t(tab)}  `
  )
  const head = t`HERRERIA DE ${ascii(m.smith || '').toUpperCase()}` + ' ' + t`(hasta +${m.tier})`
  const fit = (text) => wrap(text, w).map((l) => padTo(l, w))
  const lines = [
    row(w, style().bold(true).render(head), paint(t('oro ') + (Number(m.gold) || 0), COLOR.gold)),
    ...fit(tabs.join(' ')),
    // En un telefono no entran los cinco materiales en una linea: se parte.
    ...fit(
      (m.mats || [])
        .map((mat) => `${ascii(mat.glyph)} ${ascii(t(mat.short || mat.name))} ${mat.have}`)
        .join(' ')
    ).map((l) => l.replace(/ /g, ' ')),
    '-'.repeat(w)
  ]
  if (!rows.length) {
    lines.push(t('no llevas nada para forjar'))
    return style().width(w).height(h).render(lines.join('\n'))
  }
  const pick = m.pick
  const detail = []
  // Cada linea del detalle se parte al ancho: en un telefono el costo y el
  // temple no entran en una sola.
  const say = (text) => fit(text)
  const bold = (text) => say(text).map((l) => style().bold(true).render(l))
  const faint = (text) => say(text).map((l) => style().faint(true).render(l))
  const bad = (text) => say(ascii(t(text))).map((l) => paint(l, COLOR.no))
  if (pick) {
    const tps = m.tps
    if (m.tab === 'mejorar') {
      const up = pick.upgrade
      const title = ascii(t(pick.label)) + (up.cost ? ` -> +${up.plus}` : '')
      detail.push(...bold(title))
      if (up.cost) {
        detail.push(...say(t('costo: ') + forgeCost(up.cost)))
        detail.push(...say(forgeStats(pick.now, tps)))
        detail.push(...say('-> ' + forgeStats(up.after, tps)))
      }
      if (!up.ok && up.reason) detail.push(...bad(up.reason))
    } else if (m.tab === 'templar') {
      const temper = pick.temper
      if (!temper.weapon) {
        detail.push(...say(ascii(t(pick.label))))
        detail.push(...bad('solo las armas se templan'))
      } else {
        const now = temper.current ? ascii(t(temper.current)) : t('sin temple')
        const choice = temper.options.find((one) => one.id === temper.choice) || temper.options[0]
        const title = `${ascii(t(pick.label))}: ${now} -> < ${ascii(t(choice.name))} >`
        detail.push(...bold(title))
        detail.push(...faint(ascii(t(choice.about))))
        if (temper.cost) detail.push(...say(t('costo: ') + forgeCost(temper.cost)))
        detail.push(...say(forgeStats(pick.now, tps)))
        detail.push(...say('-> ' + forgeStats(temper.after, tps)))
        if (!temper.ok && temper.reason) detail.push(...bad(temper.reason))
      }
    } else {
      const scrap = pick.salvage
      const back = [t`${scrap.gold} oro`]
      for (const mat of scrap.mats || []) back.push(`${mat.n} ${ascii(t(mat.name))}`)
      detail.push(...bold(ascii(t(pick.label))))
      detail.push(...say(t('devuelve: ') + back.join(', ')))
      if (!scrap.ok && scrap.reason) detail.push(...bad(scrap.reason))
      else if (scrap.confirm) detail.push(...bad('x otra vez para desguazar'))
      else detail.push(...faint(t('el item se va y lo forjado con el')))
    }
  }
  const visible = Math.max(1, h - lines.length - detail.length - 1)
  const start = clamp(cursor - Math.floor(visible / 2), 0, Math.max(0, rows.length - visible))
  for (let i = start; i < Math.min(rows.length, start + visible); i++) {
    const item = rows[i]
    const here = i === cursor
    const name = (here ? '> ' : '  ') + (item.equipped ? '[E] ' : '[ ] ') + itemLabel(item)
    const where = item.where === 'stored' ? t('deposito') : t('mochila')
    lines.push(row(w, here ? style().bold(true).render(name) : name, where))
  }
  lines.push('-'.repeat(w), ...detail)
  return style()
    .width(w)
    .height(h)
    .render(lines.slice(0, Math.max(1, h)).join('\n'))
}

function smithyScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: 'runa',
    subtitle: t('herreria'),
    mainCaption: t`herreria de ${ascii((m.smithy && m.smithy.smith) || '')}`,
    main: (w, h) => smithyPane(m.smithy, w, h),
    // En un telefono (64 columnas) la ficha se va y la herreria usa todo el
    // ancho, como el mapa del caminante.
    sidebar: m.width >= SMITHY_SIDE_MIN,
    stats: m.stats,
    log: m.log,
    footer: m.footer || t('izq/der pestana | arriba/abajo item | enter | esc salir')
  })
}

function skillsScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: 'runa',
    subtitle: t('habilidades'),
    mainCaption: t('habilidades del heroe'),
    main: (w, h) => skillsPane(m.skills, w, h),
    stats: m.stats,
    log: m.log,
    footer: m.footer || t('arriba/abajo elegir | enter aprender | c / esc cerrar')
  })
}

/** The party screen (key U), beside the stats and the log. */
function partyScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: 'runa',
    subtitle: t('grupo'),
    mainCaption: t('aventureros de alquiler'),
    main: (w, h) => partyPane(m.party, w, h),
    stats: m.stats,
    log: m.log,
    footer: m.footer || t('arriba/abajo elegir | enter contratar | u / esc cerrar')
  })
}

/** Two-column controls list: complete at the minimum supported terminal size. */
function controlsPane(w, h, opts = {}) {
  const gap = 3
  const leftW = Math.max(1, Math.floor((w - gap) / 2))
  const rightW = Math.max(1, w - leftW - gap)
  const columns = (left, right = '') => padTo(left, leftW) + ' '.repeat(gap) + padTo(right, rightW)
  const heading = (text) => style().bold(true).foreground('yellow').render(text)
  const lines = [
    columns(heading(t('EXPLORACION')), heading(t('COMBATE'))),
    columns(t('WASD / flechas  mover'), t('F / espacio  atacar')),
    columns(t('E / enter  interactuar'), t('WASD hacia rival  atacar')),
    columns(t('I  inventario'), t('P  pocion   G  guardia')),
    columns(t('T  ciudad   C  habilidades'), t('B  retirada   1-3  habilidades')),
    columns(t('M  viajar   U  grupo'), t('R  recargar script')),
    '',
    columns(heading('INTERFACES'), heading('GENERAL')),
    columns(t('arriba / abajo  elegir'), t(opts.wallet === false ? 'V  PVP' : 'V  wallet y PVP')),
    columns(t('enter / espacio  confirmar'), t('Q  salir del juego')),
    columns(t('tab / izq / der  cambiar'), t('ESC  cerrar / volver')),
    columns(t('X  equipar / quitar'), t('CTRL+C  salida inmediata'))
  ]
  return style().width(w).height(h).render(lines.join('\n'))
}

// ---------------------------------------------------------------------------
// the whole screen
// ---------------------------------------------------------------------------

/**
 * Geometry of the split layout for a given terminal size. Exposed so a model
 * can size things in `update()` instead of discovering them in `view()`.
 *
 * @param {number} width
 * @param {number} height
 * @returns {{ok: boolean, width: number, height: number, bodyH: number, mainW: number, mainH: number, sideW: number}}
 */
function layout(width, height) {
  const w = Math.max(0, Math.floor(width))
  const h = Math.max(0, Math.floor(height))
  const bodyH = Math.max(3, h - 2)
  return {
    ok: w >= MIN_WIDTH && h >= MIN_HEIGHT,
    width: w,
    height: h,
    bodyH,
    mainW: Math.max(8, w - SIDE_W - 5),
    mainH: Math.max(1, bodyH - 2),
    sideW: SIDE_W
  }
}

/**
 * Assemble a frame: title bar, main pane on the left, stats over log on the
 * right, hint line at the bottom.
 *
 * `main` may be a string or a function `(w, h) => string`. The function form is
 * the one to use, because the pane cannot know how much room it has until this
 * function has measured its own chrome. The chrome is measured, never counted:
 * a hardcoded line count goes stale the day somebody adds a line to the header,
 * and the frame silently becomes one row taller than the screen.
 *
 * @param {object} opts
 * @param {number} opts.width
 * @param {number} opts.height
 * @param {string} [opts.title]
 * @param {string} [opts.subtitle]
 * @param {string|function(number, number): string} opts.main
 * @param {object} [opts.stats] see statsPanel
 * @param {Array<string|{text: string}>} [opts.log]
 * @param {string} [opts.footer]
 * @param {string} [opts.mainCaption]
 * @param {boolean} [opts.sidebar] false gives the main pane the full terminal width
 * @returns {string}
 */
function compose(opts) {
  const width = Math.max(0, Math.floor(opts.width))
  const height = Math.max(0, Math.floor(opts.height))

  const small = tooSmall(width, height)
  if (small !== null) return small

  const title = style()
    .reverse(true)
    .render(row(width, ' ' + ascii(opts.title || 'runa'), ascii(t(opts.subtitle || '')) + ' '))
  const footer = style()
    .faint(true)
    .render(row(width, ' ' + ascii(t(opts.footer || '')), ''))

  const bodyH = Math.max(3, height - style.height(title) - style.height(footer))

  if (opts.sidebar === false) {
    const mainW = Math.max(8, width - 2)
    const mainH = Math.max(1, bodyH - 2)
    const inner =
      typeof opts.main === 'function' ? opts.main(mainW, mainH) : String(opts.main || '')
    const mainBox = box(inner, mainW, mainH, opts.mainCaption)
    return style.joinVertical(style.position.left, title, mainBox, footer)
  }

  // The stats box takes what it needs, the log box takes the rest. Measuring
  // the stats box means adding a stat never silently eats the log's border.
  const statsContent = statsPanel(opts.stats, SIDE_W)
  const coordinates = opts.stats && opts.stats.coordinates
  const statsCaption = coordinates
    ? t`ficha X:${Math.round(Number(coordinates.x) || 0)} Y:${Math.round(Number(coordinates.y) || 0)} ${ascii(coordinates.area || '')}`
    : t('ficha')
  let statsBox = box(statsContent, SIDE_W, undefined, statsCaption)
  let statsH = style.height(statsBox)
  if (statsH > bodyH - 3) {
    statsH = Math.max(3, bodyH - 3)
    statsBox = box(statsContent, SIDE_W, statsH - 2, statsCaption)
  }
  const logH = Math.max(3, bodyH - statsH)
  const logBox = box(logPanel(opts.log, SIDE_W, logH - 2), SIDE_W, logH - 2, 'log')

  const mainW = Math.max(8, width - SIDE_W - 5)
  const mainH = Math.max(1, bodyH - 2)
  const inner = typeof opts.main === 'function' ? opts.main(mainW, mainH) : String(opts.main || '')
  const mainBox = box(inner, mainW, mainH, opts.mainCaption)

  const side = style.joinVertical(style.position.left, statsBox, logBox)
  const body = style.joinHorizontal(style.position.top, mainBox, ' ', side)
  return style.joinVertical(style.position.left, title, body, footer)
}

/**
 * Walking around: the map on the left, the character sheet on the right.
 * @param {object} m
 * @returns {string}
 */
function mapScreen(m) {
  const tiles = (m.map && m.map.tiles) || []
  const cellW = Math.max(1, m.cellW || CELL_W)
  // Large maps scroll inside the pane. Requiring the entire map to fit would
  // hide the character sheet forever as soon as a world grew beyond one view.
  const wide = m.talk ? talkSide(m.width) : m.width >= 64
  const sidebar = m.sidebar === undefined ? wide : m.sidebar
  const stats = m.stats || {}
  const compactStats =
    t('nv ') +
    (stats.level === undefined ? 1 : stats.level) +
    '  hp ' +
    (stats.hp === undefined ? 0 : stats.hp) +
    '/' +
    (stats.maxhp === undefined ? 1 : stats.maxhp) +
    t('  oro ') +
    (stats.gold === undefined ? 0 : stats.gold)

  return compose({
    width: m.width,
    height: m.height,
    title: m.title || 'runa',
    subtitle: m.subtitle || (sidebar ? '' : compactStats),
    mainCaption: m.place || '',
    main: (w, h) => withTalk(m.talk, w, h, (free) => mapPane(m.map, w, free, { cellW: m.cellW })),
    stats: m.stats,
    log: m.log,
    sidebar,
    footer: m.footer || t('wasd o flechas | puertas automaticas | e hablar / interactuar | q salir')
  })
}

/**
 * Fighting: the arena on the left. The player does not steer this one, their
 * script does, so the hint line says so instead of listing keys that do
 * nothing.
 * @param {object} m
 * @returns {string}
 */
function combatScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: m.title || 'runa',
    subtitle: m.subtitle || '',
    mainCaption: m.place || t('combate'),
    main: (w, h) => arenaPane(m.combat, w, h),
    stats: m.stats,
    log: m.log,
    footer: m.footer || t('espacio / enter / f siguiente turno | r recargar script | q salir')
  })
}

/**
 * Shopping.
 * @param {object} m
 * @returns {string}
 */
function shopScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: m.title || 'runa',
    subtitle: m.subtitle || '',
    mainCaption: m.place || (m.shop && m.shop.title) || t('tienda'),
    main: (w, h) => shopPane(m.shop, w, h),
    stats: m.stats,
    log: m.log,
    footer:
      m.footer || t('arriba/abajo elegir | enter comprar/equipar | x quitar | v vender | esc salir')
  })
}

function inventoryScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: m.title || 'runa',
    subtitle: m.home ? t('cofre personal') : t('equipo y mochila'),
    mainCaption: m.home ? t('tu hogar') : t('inventario'),
    main: (w, h) => inventoryPane(m, w, h),
    stats: m.stats,
    log: m.log,
    footer: m.footer || t('arriba/abajo elegir | enter equipar | x equipar/quitar | i / esc salir')
  })
}

function rankingScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: 'runa',
    subtitle: m.tab === 'pvp' ? t('clasificacion pvp') : t('clasificacion por nivel'),
    mainCaption: t('ranking de heroes'),
    main: (w, h) => rankingPane(m, w, h),
    sidebar: false,
    footer: m.footer || t('izquierda/derecha cambiar | e / esc volver')
  })
}

/**
 * De donde sale un relato: la fuente, lo que cuenta y lo que agrega el juego
 * (lib/sur/index.js `page`), en renglones del ancho del panel.
 */
function sourceLines(m, w) {
  const lines = []
  for (const one of m.lines || []) {
    const color = one.alert ? 'red' : one.strong ? 'yellow' : null
    for (const text of wrap(ascii(t(one.text)), w)) lines.push(paint(text, color))
  }
  return lines
}

/** Cuantos renglones quedan afuera del panel sin barra lateral de compose(). */
function sourceOverflow(m, width, height) {
  return Math.max(0, sourceLines(m, Math.max(8, width - 2)).length - Math.max(1, height - 4))
}

function sourceScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: 'runa',
    mainCaption: t(m.title),
    main: (w, h) => {
      const from = Math.max(0, Number(m.offset) || 0)
      return sourceLines(m, w)
        .slice(from, from + h)
        .join('\n')
    },
    sidebar: false,
    footer: m.footer
  })
}

function travelScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: 'runa',
    subtitle: t('viaje rapido'),
    mainCaption: m.place ? t`piedras de viaje | ${ascii(t(m.place))}` : t('piedras de viaje'),
    main: (w, h) => travelPane(m, w, h),
    stats: m.stats,
    log: m.log,
    footer: m.footer || t('arriba/abajo elegir | enter viajar | m / esc cerrar')
  })
}

function controlsScreen(m) {
  return compose({
    width: m.width,
    height: m.height,
    title: 'runa',
    subtitle: t('ayuda'),
    mainCaption: t('lista de controles'),
    main: (w, h) => controlsPane(w, h, { wallet: m.wallet }),
    sidebar: false,
    footer: m.footer || t('ESC / ? / ENTER volver')
  })
}

module.exports = {
  titleScreen,
  newGameScreen,
  sourceScreen,
  sourceOverflow,
  LOGO,
  // constants
  MIN_WIDTH,
  MIN_HEIGHT,
  SIDE_W,
  CELL_W,
  BORDER,
  COLOR,

  // whole screens
  compose,
  mapScreen,
  combatScreen,
  shopScreen,
  inventoryScreen,
  rankingScreen,
  travelScreen,
  skillsScreen,
  partyScreen,
  smithyScreen,
  controlsScreen,
  layout,
  tooSmall,

  // panes
  mapPane,
  fieldPane,
  heroSprite,
  arenaPane,
  shopPane,
  inventoryPane,
  rankingPane,
  travelPane,
  skillsPane,
  partyPane,
  adventurerArt,
  smithyPane,
  forgeStats,
  skillLine,
  withSkillLine,
  withTalk,
  talkSide,
  controlsPane,
  statsPanel,
  logPanel,

  // pieces
  box,
  bar,
  statLine,
  hpColor,
  itemLabel,
  row,
  wrap,
  padTo,
  padLeftTo,
  ascii,
  paintRuns
}
