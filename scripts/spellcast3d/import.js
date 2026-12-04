#!/usr/bin/env node
'use strict'

// Brings a GLB exported by Spellcast3D into Runa as a static prop. Step by
// step guide: docs/tools/spellcast3d-guide.md.
//
//   node scripts/spellcast3d/import.js <export.glb> --pack <pack> --name <name>
//     --height <metres> --image <tool> --model <tool> --retopo <tool>
//     [--refine] [--omni-texture] [--yaw <degrees>] [--prompt "<text>"]
//     [--max-tris <n>] [--allow-qwen] [--allow-pixal3d] [--allow-flux]
//     [--allow-forge] [--check]
//
// It checks which tools made the model (some cannot ship, others need an
// --allow flag after reading their licence: see TOOLS in glb.js), checks the
// model against the browser budget, stands it on y = 0 at the given height,
// and writes assets/spellcast3d/<pack>/<name>.glb plus an entry in
// assets/spellcast3d/manifest.json. --check stops after the checks. The page
// serves the folder at /assets/spellcast3d/ (scripts/tripo-viewer.js),
// scripts/build-web.js copies it, and cc0Library('assets/spellcast3d/') from
// scripts/tripo-pradera.js loads its models.

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const {
  NAME,
  BUDGET,
  parseHeight,
  parseGlb,
  writeGlb,
  inspect,
  checkTools,
  checkModel,
  normalize
} = require('./glb.js')

const ROOT = path.join(__dirname, '..', '..')
const OUT = path.join(ROOT, 'assets', 'spellcast3d')
const MANIFEST = path.join(OUT, 'manifest.json')

// Options that take no value.
const ALLOW = {
  '--allow-qwen': 'allowQwen',
  '--allow-pixal3d': 'allowPixal3d',
  '--allow-flux': 'allowFlux',
  '--allow-forge': 'allowForge'
}
const SWITCHES = new Set([...Object.keys(ALLOW), '--refine', '--omni-texture', '--check'])

const USAGE =
  'usage: import.js <export.glb> --pack <pack> --name <name> --height <metres> ' +
  '--image <tool> --model <tool> --retopo <tool> [--refine] [--omni-texture] ' +
  '[--yaw <deg>] [--prompt <text>] [--max-tris <n>] [--allow-qwen] [--allow-pixal3d] ' +
  '[--allow-flux] [--allow-forge] [--check]'

function parseArgs(argv) {
  const args = { flags: new Set(), input: null }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (SWITCHES.has(arg)) args.flags.add(arg)
    else if (arg.startsWith('--')) args[arg.slice(2)] = argv[++i]
    else args.input = arg
  }
  return args
}

function fail(message) {
  console.error(message)
  process.exitCode = 1
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const required = ['pack', 'name', 'height', 'image', 'model', 'retopo']
  const missing = required.filter((key) => !args[key])
  if (!args.input || missing.length) {
    return fail(
      USAGE + (args.input ? `\nmissing: ${missing.map((key) => '--' + key).join(', ')}` : '')
    )
  }
  if (!NAME.test(args.pack) || !NAME.test(args.name)) {
    return fail('not imported: --pack and --name take lowercase letters, digits and dashes only')
  }
  let height
  try {
    height = parseHeight(args.height)
  } catch (err) {
    return fail('not imported: ' + err.message)
  }
  const yaw = args.yaw === undefined ? 0 : Number(args.yaw)
  if (!Number.isFinite(yaw)) return fail(`not imported: --yaw must be a number (got "${args.yaw}")`)
  const maxTris = args['max-tris'] === undefined ? BUDGET.triangles : Number(args['max-tris'])
  if (!(Number.isInteger(maxTris) && maxTris > 0)) {
    return fail('not imported: --max-tris must be a whole number above 0')
  }

  const tools = {
    image: args.image,
    model: args.model,
    refine: args.flags.has('--refine') ? '3d-refine' : 'none',
    texture: args.flags.has('--omni-texture') ? 'omni-texture' : 'none',
    retopo: args.retopo
  }
  const allow = {}
  for (const [flag, key] of Object.entries(ALLOW)) allow[key] = args.flags.has(flag)
  const licence = checkTools(tools, allow)
  for (const note of licence.notes) console.log('  ' + note)

  let glb, info, model
  try {
    glb = parseGlb(new Uint8Array(fs.readFileSync(args.input)))
    info = inspect(glb)
    model = checkModel(info, { triangles: maxTris })
  } catch (err) {
    return fail([...licence.problems, err.message].map((p) => 'not imported: ' + p).join('\n'))
  }
  const sizes = info.textures.map((t) => (t.size ? t.size.join('x') : '?')).join(', ') || 'none'
  console.log(
    `  ${info.triangles} triangles, ${info.meshes} meshes, textures: ${sizes}, ` +
      `size ${info.bounds.size.map((v) => v.toFixed(2)).join(' x ')}`
  )
  for (const warning of model.warnings) console.warn('  warning: ' + warning)
  const problems = [...licence.problems, ...model.problems]
  if (problems.length) return fail(problems.map((p) => 'not imported: ' + p).join('\n'))
  if (args.flags.has('--check')) return console.log('checks passed (--check: nothing written)')

  try {
    normalize(glb, { height, yaw, name: `spellcast3d-${args.name}` })
  } catch (err) {
    return fail('not imported: ' + err.message)
  }
  glb.json.asset = {
    ...glb.json.asset,
    generator: 'Spellcast3D, imported by scripts/spellcast3d/import.js'
  }
  const out = writeGlb(glb.json, glb.bin)
  const dir = path.join(OUT, args.pack)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${args.name}.glb`)
  fs.writeFileSync(file, out)

  const manifest = fs.existsSync(MANIFEST)
    ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))
    : { models: [] }
  const entry = {
    path: `${args.pack}/${args.name}.glb`,
    source: 'Spellcast3D',
    // tools.refine is '3d-refine' or 'none', tools.texture 'omni-texture' or
    // 'none': the disclosure lists them with the rest.
    tools,
    // The --allow flags passed: licences the importer did not clear itself.
    allowed: Object.keys(ALLOW).filter((flag) => args.flags.has(flag)),
    prompt: args.prompt || null,
    height,
    yaw,
    triangles: info.triangles,
    sha256: crypto.createHash('sha256').update(out).digest('hex'),
    imported: new Date().toISOString().slice(0, 10)
  }
  manifest.models = manifest.models.filter((m) => m.path !== entry.path).concat(entry)
  manifest.models.sort((a, b) => a.path.localeCompare(b.path))
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n')
  console.log(
    `wrote ${path.relative(ROOT, file)} (${Math.round(out.length / 1024)} KB) and the manifest entry`
  )
}

main()
