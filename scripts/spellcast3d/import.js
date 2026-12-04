#!/usr/bin/env node
'use strict'

// Brings a GLB exported by Spellcast3D into Runa as a static prop. Step by
// step guide: docs/tools/spellcast3d-guide.md.
//
//   node scripts/spellcast3d/import.js <export.glb> --pack <pack> --name <name>
//     --height <metres> --image <tool> --model <tool> --retopo <tool>
//     [--yaw <degrees>] [--prompt "<text>"] [--max-tris <n>]
//     [--allow-flux] [--allow-forge] [--check]
//
// It checks which tools made the model (some cannot ship, see TOOLS in
// glb.js), checks the model against the browser budget, stands it on y = 0 at
// the given height, and writes assets/spellcast3d/<pack>/<name>.glb plus an
// entry in assets/spellcast3d/manifest.json. --check stops after the checks.
// The page serves the folder at /assets/spellcast3d/ (scripts/tripo-viewer.js),
// scripts/build-web.js copies it, and cc0Library('assets/spellcast3d/') from
// scripts/tripo-pradera.js loads its models.

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const {
  NAME,
  BUDGET,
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

function parseArgs(argv) {
  const args = { flags: new Set(), input: null }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--allow-flux' || arg === '--allow-forge' || arg === '--check') args.flags.add(arg)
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
      'usage: import.js <export.glb> --pack <pack> --name <name> --height <metres> ' +
        '--image <tool> --model <tool> --retopo <tool> [--yaw <deg>] [--prompt <text>] ' +
        '[--max-tris <n>] [--allow-flux] [--allow-forge] [--check]' +
        (args.input ? `\nmissing: ${missing.map((key) => '--' + key).join(', ')}` : '')
    )
  }
  if (!NAME.test(args.pack) || !NAME.test(args.name)) {
    return fail('--pack and --name take lowercase letters, digits and dashes only')
  }
  const height = Number(args.height)
  const yaw = args.yaw ? Number(args.yaw) : 0
  if (!(height > 0) || !Number.isFinite(yaw)) return fail('--height must be > 0 and --yaw a number')

  const tools = { image: args.image, model: args.model, retopo: args.retopo }
  const licence = checkTools(tools, {
    allowFlux: args.flags.has('--allow-flux'),
    allowForge: args.flags.has('--allow-forge')
  })
  for (const note of licence.notes) console.log('  ' + note)

  const bytes = new Uint8Array(fs.readFileSync(args.input))
  const glb = parseGlb(bytes)
  const info = inspect(glb)
  const budget = { triangles: args['max-tris'] ? Number(args['max-tris']) : BUDGET.triangles }
  const model = checkModel(info, budget)
  const sizes = info.textures.map((t) => (t.size ? t.size.join('x') : '?')).join(', ') || 'none'
  console.log(
    `  ${info.triangles} triangles, ${info.meshes} meshes, textures: ${sizes}, ` +
      `size ${info.bounds.size.map((v) => v.toFixed(2)).join(' x ')}`
  )
  for (const warning of model.warnings) console.warn('  warning: ' + warning)
  const problems = [...licence.problems, ...model.problems]
  if (problems.length) return fail(problems.map((p) => 'not imported: ' + p).join('\n'))
  if (args.flags.has('--check')) return console.log('checks passed (--check: nothing written)')

  normalize(glb.json, { height, yaw, name: `spellcast3d-${args.name}` })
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
    tools,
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
