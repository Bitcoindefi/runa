#!/usr/bin/env node
'use strict'

// Chapter Zero: generate the new Tripo models, keep the evidence, bake ASCII.
//
//   node scripts/chapter-zero/tripo-batch.js [--only babel] [--dry-run] [--skip-ascii]
//
// For every entry of scripts/chapter-zero/tripo-assets.json this runs the
// existing generator (scripts/tripo-generate.js, unchanged: Tripo API v3,
// text to model) and the existing offline converter (scripts/glb-to-ascii.py,
// unchanged: 24 views, 15 degrees apart). It appends one record per request to
// docs/chapter-zero/tripo-manifest.json: prompt, model, face limit, task id,
// credits consumed, balance before and after, timestamps and output files.
// That manifest is the usage evidence submitted with the jam entry.
//
// The API key never touches this script: tripo-generate.js reads it from
// TRIPO_API_KEY or ~/.config/tripo/key.txt, as before. GLB files stay in
// assets/tripo/ (outside git); the ASCII frames go to assets/ascii/chapter-zero/.

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const root = path.resolve(__dirname, '..', '..')
const ASSETS = require('./tripo-assets.json')
const GENERATE = path.join(root, 'scripts', 'tripo-generate.js')
const BAKE = path.join(root, 'scripts', 'glb-to-ascii.py')
const MANIFEST = path.join(root, 'docs', 'chapter-zero', 'tripo-manifest.json')
const ASCII_DIR = path.join(root, 'assets', 'ascii', 'chapter-zero')
const MODEL = 'P1-20260311'

function parse(argv) {
  const args = { only: null, dryRun: false, skipAscii: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') args.only = argv[++i]
    else if (argv[i] === '--dry-run') args.dryRun = true
    else if (argv[i] === '--skip-ascii') args.skipAscii = true
    else throw new Error(`unknown option ${argv[i]}`)
  }
  return args
}

function run(command, argv) {
  const result = spawnSync(command, argv, { cwd: root, encoding: 'utf8' })
  return { code: result.status, out: result.stdout || '', err: result.stderr || '' }
}

function balance() {
  const result = run(process.execPath, [GENERATE, '--balance'])
  const match = /balance (\S+)\s+frozen (\S+)/.exec(result.out)
  return match ? { balance: Number(match[1]), frozen: Number(match[2]) } : null
}

function readManifest() {
  try {
    return JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))
  } catch {
    return { about: 'Tripo API usage for Runa: Chapter Zero (Hyperborea)', requests: [] }
  }
}

function writeManifest(manifest) {
  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true })
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n')
}

function main() {
  const args = parse(process.argv.slice(2))
  const list = ASSETS.filter((asset) => !args.only || asset.name === args.only)
  if (!list.length) throw new Error(`no asset named ${args.only}`)
  const manifest = readManifest()

  for (const asset of list) {
    console.error(`\n== ${asset.name}: ${asset.role}`)
    const generateArgs = [GENERATE, '--name', asset.name, '--faces', String(asset.faces)]
    if (args.dryRun) generateArgs.push('--dry-run')
    generateArgs.push(asset.prompt)

    const before = args.dryRun ? null : balance()
    const startedAt = new Date().toISOString()
    const result = run(process.execPath, generateArgs)
    process.stderr.write(result.err)
    const record = {
      name: asset.name,
      role: asset.role,
      api: 'Tripo API v3, text to model',
      model: MODEL,
      prompt: asset.prompt,
      faceLimit: asset.faces,
      texture: true,
      pbr: true,
      dryRun: args.dryRun,
      taskId: (/tarea (\S+)/.exec(result.err) || [])[1] || null,
      creditsConsumed: Number((/creditos (\S+)/.exec(result.err) || [])[1]) || null,
      balanceBefore: before,
      balanceAfter: args.dryRun ? null : balance(),
      startedAt,
      finishedAt: new Date().toISOString(),
      ok: result.code === 0,
      glb: result.code === 0 && !args.dryRun ? path.relative(root, result.out.trim()) : null,
      ascii: []
    }

    if (record.ok && record.glb && !args.skipAscii) {
      fs.mkdirSync(ASCII_DIR, { recursive: true })
      for (const sizes of asset.ascii) {
        const suffix = sizes.includes(',') ? '' : '-' + sizes
        const output = path.join(ASCII_DIR, `${asset.name}${suffix}.json`)
        const baked = run('python3', [BAKE, record.glb, '--output', output, '--sizes', sizes])
        process.stderr.write(baked.err + baked.out)
        if (baked.code === 0) record.ascii.push(path.relative(root, output))
      }
    }

    if (!args.dryRun) {
      manifest.requests.push(record)
      writeManifest(manifest)
    }
    console.error(
      record.ok ? `ok ${record.taskId || ''} ${record.glb || ''}` : `failed (exit ${result.code})`
    )
  }
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
