#!/usr/bin/env node
'use strict'

// Chapter Zero: generate the new Tripo models, rig and animate the characters,
// keep the evidence, bake ASCII.
//
//   node scripts/chapter-zero/tripo-batch.js [--only name] [--group monster]
//                                            [--dry-run] [--skip-ascii] [--force]
//
// For every entry of scripts/chapter-zero/tripo-assets.json:
//
//   1. Text to model: the existing generator (scripts/tripo-generate.js,
//      unchanged: Tripo API v3, model P1-20260311, texture and PBR).
//   2. Entries with "rig": Tripo's free rig check, then auto rigging
//      (v3.0-20260909 for bipeds, v2.5-20260210 for other skeletons), then
//      retargeting of the listed preset animations (idle, walk, slash...).
//      The animated GLB is what the browser plays.
//   3. The existing offline converter (scripts/glb-to-ascii.py, unchanged:
//      24 views 15 degrees apart) bakes the static mesh to ASCII frames.
//
// Every Tripo task (model, rig check, rig, retarget) is appended to
// docs/chapter-zero/tripo-manifest.json with its task id, credits consumed and
// timestamps, plus the account balance before and after: the usage evidence
// of the jam entry. Finished models are skipped on later runs unless --force,
// so a run that stops halfway does not pay twice.
//
// The API key is read like tripo-generate.js reads it: TRIPO_API_KEY or
// ~/.config/tripo/key.txt. It is never printed or written anywhere.

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const root = path.resolve(__dirname, '..', '..')
const ASSETS = require('./tripo-assets.json')
const GENERATE = path.join(root, 'scripts', 'tripo-generate.js')
const BAKE = path.join(root, 'scripts', 'glb-to-ascii.py')
const MODELS_DIR = path.join(root, 'assets', 'tripo')
const MANIFEST = path.join(root, 'docs', 'chapter-zero', 'tripo-manifest.json')
const ASCII_DIR = path.join(root, 'assets', 'ascii', 'chapter-zero')
const BASE = process.env.TRIPO_BASE_URL || 'https://openapi.tripo3d.ai/v3'
const MODEL = 'P1-20260311'
const RIG_MODELS = { biped: 'v3.0-20260909', other: 'v2.5-20260210' }
const POLL_MS = 3000
const DEADLINE_MS = 10 * 60 * 1000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function parse(argv) {
  const args = { only: null, group: null, dryRun: false, skipAscii: false, force: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') args.only = argv[++i]
    else if (argv[i] === '--group') args.group = argv[++i]
    else if (argv[i] === '--dry-run') args.dryRun = true
    else if (argv[i] === '--skip-ascii') args.skipAscii = true
    else if (argv[i] === '--force') args.force = true
    else throw new Error(`unknown option ${argv[i]}`)
  }
  return args
}

function apiKey() {
  let key = process.env.TRIPO_API_KEY
  if (!key) {
    try {
      key = fs.readFileSync(path.join(os.homedir(), '.config', 'tripo', 'key.txt'), 'utf8')
    } catch {}
  }
  key = (key || '').trim()
  if (!key) throw new Error('missing key: TRIPO_API_KEY or ~/.config/tripo/key.txt')
  return key
}

async function tripo(pathname, body) {
  const response = await fetch(BASE + pathname, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000)
  })
  let json = {}
  try {
    json = JSON.parse(await response.text())
  } catch {}
  if (!response.ok || json.code !== 0) {
    throw new Error(`Tripo ${response.status} ${pathname} ${JSON.stringify(json)}`)
  }
  return json.data
}

/** Create a task, wait for it, return the finished task. */
async function runTask(pathname, body, label) {
  const { task_id: taskId } = await tripo(pathname, body)
  console.error(`${label}: task ${taskId}`)
  const until = Date.now() + DEADLINE_MS
  while (Date.now() < until) {
    await sleep(POLL_MS)
    let task
    try {
      task = await tripo(`/tasks/${encodeURIComponent(taskId)}`)
    } catch (error) {
      console.error(`${label}: poll failed, retrying (${error.message})`)
      continue
    }
    console.error(`${label}: ${task.status} ${task.progress ?? ''}`)
    if (task.status === 'success') return { taskId, task }
    if (['failed', 'cancelled', 'banned', 'expired'].includes(task.status)) {
      throw new Error(
        `${label} ${task.status} ${task.error_code || ''} ${task.error_message || ''}`
      )
    }
  }
  throw new Error(`${label}: no result after ${DEADLINE_MS / 60000} minutes (task ${taskId})`)
}

async function download(url, dest) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) })
  if (!response.ok) throw new Error(`download ${response.status}`)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, Buffer.from(await response.arrayBuffer()))
  return dest
}

function run(command, argv) {
  const result = spawnSync(command, argv, { cwd: root, encoding: 'utf8' })
  return { code: result.status, out: result.stdout || '', err: result.stderr || '' }
}

async function balance() {
  try {
    const data = await tripo('/account/balance')
    return { balance: Number(data.balance), frozen: Number(data.frozen) }
  } catch {
    return null
  }
}

function readManifest() {
  try {
    return JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))
  } catch {
    return {
      about: 'Tripo API usage for Runa: Chapter Zero (Hyperborea and the tower of Babel)',
      runs: [],
      assets: []
    }
  }
}

function writeManifest(manifest) {
  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true })
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n')
}

function finished(manifest, asset) {
  const done = manifest.assets.find((entry) => entry.name === asset.name && entry.ok)
  return !!done && fs.existsSync(path.join(MODELS_DIR, `${asset.name}.glb`))
}

/** Text to model through the existing generator. */
function generate(asset, name, dryRun) {
  const argv = [GENERATE, '--name', name, '--faces', String(asset.faces)]
  if (dryRun) argv.push('--dry-run')
  argv.push(asset.prompt)
  const startedAt = new Date().toISOString()
  const result = run(process.execPath, argv)
  process.stderr.write(result.err)
  return {
    step: 'text_to_model',
    api: 'Tripo API v3, text to model',
    model: MODEL,
    prompt: asset.prompt,
    faceLimit: asset.faces,
    taskId: (/tarea (\S+)/.exec(result.err) || [])[1] || null,
    creditsConsumed: Number((/creditos (\S+)/.exec(result.err) || [])[1]) || null,
    startedAt,
    finishedAt: new Date().toISOString(),
    ok: result.code === 0,
    glb: result.code === 0 && !dryRun ? path.relative(root, result.out.trim()) : null
  }
}

/** Rig check, rig and retarget: the animated GLB the browser plays. */
async function animate(asset, modelTaskId, record) {
  const step = async (name, pathname, body) => {
    const startedAt = new Date().toISOString()
    const { taskId, task } = await runTask(pathname, body, `${asset.name} ${name}`)
    const entry = {
      step: name,
      api: `Tripo API v3, ${pathname}`,
      request: body,
      taskId,
      creditsConsumed: task.credits_consumed ?? null,
      startedAt,
      finishedAt: new Date().toISOString(),
      ok: true
    }
    record.steps.push(entry)
    return { task, entry }
  }

  const check = await step('rig_check', '/animations/rig-check', { input: modelTaskId })
  const result = check.task.output || check.task.result || check.task
  const riggable = result.riggable !== false
  const rigType = result.rig_type || asset.rig.type
  check.entry.riggable = riggable
  check.entry.rigType = rigType
  if (!riggable) {
    record.note = 'Tripo rig check: not riggable; the static model is used'
    return null
  }

  const rig = await step('rig', '/animations/rig', {
    input: modelTaskId,
    model: rigType === 'biped' ? RIG_MODELS.biped : RIG_MODELS.other,
    rig_type: rigType,
    spec: 'tripo',
    out_format: 'glb'
  })
  // Biped presets need a biped rig; anything else gets its own walk preset.
  const animations = rigType === asset.rig.type ? asset.rig.animations : [`preset:${rigType}:walk`]
  const retarget = await step('retarget', '/animations/retarget', {
    input: rig.entry.taskId,
    animations,
    out_format: 'glb',
    animate_in_place: true
  })
  const url = retarget.task.output && retarget.task.output.model_url
  if (!url) throw new Error(`${asset.name}: retarget finished without a model`)
  const dest = path.join(MODELS_DIR, `${asset.name}.glb`)
  await download(url, dest)
  retarget.entry.glb = path.relative(root, dest)
  retarget.entry.animations = animations
  return dest
}

async function main() {
  const args = parse(process.argv.slice(2))
  const list = ASSETS.filter(
    (asset) =>
      (!args.only || asset.name === args.only) && (!args.group || asset.group === args.group)
  )
  if (!list.length) throw new Error('nothing matches --only / --group')
  const manifest = readManifest()
  const runInfo = { startedAt: new Date().toISOString(), balanceBefore: null, balanceAfter: null }
  if (!args.dryRun) {
    runInfo.balanceBefore = await balance()
    manifest.runs.push(runInfo)
    writeManifest(manifest)
  }

  for (const asset of list) {
    console.error(`\n== ${asset.name} (${asset.group}): ${asset.role}`)
    if (!args.force && !args.dryRun && finished(manifest, asset)) {
      console.error('already done, skipping (use --force to pay for it again)')
      continue
    }
    const record = {
      name: asset.name,
      group: asset.group,
      role: asset.role,
      steps: [],
      ok: false,
      glb: null,
      ascii: []
    }
    try {
      // A rigged character keeps its static mesh as <name>-base.glb.
      const baseName = asset.rig ? `${asset.name}-base` : asset.name
      const model = generate(asset, baseName, args.dryRun)
      record.steps.push(model)
      if (!model.ok) throw new Error('text to model failed')
      if (args.dryRun) continue
      let glb = model.glb
      if (asset.rig && model.taskId) {
        const animated = await animate(asset, model.taskId, record)
        if (animated) glb = path.relative(root, animated)
        else fs.copyFileSync(path.join(root, model.glb), path.join(MODELS_DIR, `${asset.name}.glb`))
        if (!animated) glb = path.relative(root, path.join(MODELS_DIR, `${asset.name}.glb`))
      }
      record.glb = glb
      record.ok = true
      if (!args.skipAscii) {
        fs.mkdirSync(ASCII_DIR, { recursive: true })
        for (const sizes of asset.ascii) {
          const suffix = sizes.includes(',') ? '' : '-' + sizes
          const output = path.join(ASCII_DIR, `${asset.name}${suffix}.json`)
          const baked = run('python3', [BAKE, model.glb, '--output', output, '--sizes', sizes])
          process.stderr.write(baked.err + baked.out)
          if (baked.code === 0) record.ascii.push(path.relative(root, output))
        }
      }
      console.error(`ok ${record.glb}`)
    } catch (error) {
      record.error = error.message
      console.error(`failed: ${error.message}`)
    } finally {
      if (!args.dryRun) {
        manifest.assets.push(record)
        writeManifest(manifest)
      }
    }
  }

  if (!args.dryRun) {
    runInfo.balanceAfter = await balance()
    runInfo.finishedAt = new Date().toISOString()
    writeManifest(manifest)
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
