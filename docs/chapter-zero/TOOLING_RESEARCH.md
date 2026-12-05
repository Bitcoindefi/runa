# Chapter Zero: tooling research and project history

Notes from the Chapter Zero work session (2026-12-03), kept in the repository so
the team knows what was checked, what was tried, and what is still open.

## 1. The live web build is now `main`

**Resolved.** When this was first written, `https://playruna.vercel.app` was
deployed with the Vercel CLI from a local copy that was on no branch, and
`main` was still `80f2498`. The live build (terrain, walls, crypt, neighbours,
online rooms, voices, music, CC0 models, the smithy) has since been merged into
`main` (`cd0c5ac`, the `web-integracion` line).

The first Chapter Zero branch (`chapter-zero`, from `c70c01c`) still targets
the older page. Chapter Zero was therefore ported onto `main` as
`chapter-zero-main`: the game logic came over as is, and the 3D view is wired
the way main's own modules are (`MODULES` in `scripts/tripo-viewer.js`, which
`scripts/build-web.js` publishes, and an entry in the title menu). Linking the
Vercel project to the repository would keep future deployments traceable.

## 2. Game-development libraries reviewed

A list of ten open-source game-development repositories was reviewed for Runa,
which runs in the browser on three.js.

| Library               | What it is                                                     | Fit for Runa                                                                                                                                                                         |
| --------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| meshoptimizer         | Mesh compression and optimisation                              | **Used offline.** Tripo Studio delivers GLBs with `EXT_meshopt_compression`; `scripts/chapter-zero/decompress-glb.js` decompresses each one on import, so the page needs no decoder. |
| Effekseer             | Particle effect editor and runtimes, including a WebGL runtime | **Candidate for later.** Spell, hit and death effects in the 3D view. Optional polish, not needed for the jam.                                                                       |
| Jolt Physics          | C++ physics engine                                             | No. Native engine; Runa has no rigid-body physics.                                                                                                                                   |
| The Forge             | C++ rendering framework                                        | No. Native renderer; Runa uses three.js.                                                                                                                                             |
| ozz-animation         | C++ skeletal animation runtime                                 | No. three.js `AnimationMixer` already plays the Tripo rigs.                                                                                                                          |
| Recast Navigation     | Navmesh generation and pathfinding (C++)                       | No. Runa's worlds are grids; grid walking already covers it.                                                                                                                         |
| Terrain3D             | Terrain editor for Godot                                       | No. Godot only.                                                                                                                                                                      |
| Voxel Tools for Godot | Voxel terrain for Godot                                        | No. Godot only.                                                                                                                                                                      |
| FastNoise2            | Noise generation (C++)                                         | No. Hyperborea has its own deterministic noise (`lib/chapter-zero/noise.js`).                                                                                                        |
| Material Maker        | Procedural material editor                                     | No. Tripo generates the textures.                                                                                                                                                    |

## 3. Other tools explored

### OhMyGame (`WhiteTowerAI/ohmygame`, Apache-2.0)

An open-source desktop studio where an agent designs, builds and publishes
games, with Three.js support and a Tripo v3 integration. It contains no Runa
code. Kept on the list to explore later; if any of its output is used in the
jam, it must be disclosed in the devlog as an AI tool.

### Forma (`wrong-nebula/forma`, GPL-3.0-or-later)

A headless 3D modelling engine for agents: a small declarative language,
watertight booleans, GLB import/export and a CPU-only preview renderer. Built
from source at `f5cb42d` (`cargo build --release`); the npm WASM build
(`forma-3d` 0.4.4) refuses to read local files, so it cannot inspect GLBs.

Two tests, both in [`forma/`](forma/):

1. **Inspecting Tripo models without a GPU.** `orientation-hero.png` and
   `orientation-coloso.png` show four views of existing models. They do not
   face the same way: the hero faces the front view, the Colossus faces the
   side view. Each Tripo model needs its own facing in the page instead of one
   shared `FACING` constant; Forma is a quick way to check each one.
2. **Building architecture.** `cripta.forma` is a 6 x 8 m low-poly crypt module
   (walls, arched gate, four pillars, sarcophagus, two braziers). It evaluates
   in about 1 ms, passes `--strict` (watertight, manifold) and exports a 36 KB
   GLB in metres (glTF Y-up) that loads with glTF Transform. Preview:
   `cripta.png`.

   ```
   forma eval --strict --critique --scene --out cripta.glb --render cripta.png < cripta.forma
   ```

Licence note: Forma is GPL-3.0 and Runa is Apache-2.0. Use it only as an
external tool that writes GLB files; do not bundle its code or WASM into the
game. Geometry made with Forma is procedural, not Tripo output, and must be
listed as such in the devlog.

Possible next uses: the 3D crypt, the seven Babel floors and their props,
and `decimate()` to lighten heavy Tripo models for the browser.

## 4. Open items

- ~~Push the playruna.vercel.app source (section 1).~~ Done: the live build is `main`.
- ~~Move Chapter Zero onto the live build.~~ Done on `chapter-zero-main`, for review.
- Download the 16 Tripo Studio models (the sandbox cannot reach Tripo's file
  host), decompress them with `scripts/chapter-zero/decompress-glb.js` into
  `assets/tripo`, and generate the five guardians whose generation was refused
  for concurrency.
- Per-model facing for the Tripo models (section 3, Forma test 1).
- ~~Fights in Hyperborea and Babel show the text combat screen.~~ Done: they
  use the meadow's 3D combat (`scripts/tripo-pradera.js` places).
- ~~The crowd draws procedural stand-ins only.~~ Done: a foe whose Tripo GLB is
  in `assets/tripo` shows as its model, one `SkeletonUtils` copy with its own
  `AnimationMixer` per foe (idle, walk, slash, mapped by `clipRoles` in
  `scripts/tripo-combate.mjs`). Models without a rig float; missing GLBs (the
  guardians 3 to 7 for now) keep the stand-in.
- Voices for the twelve new foes (`scripts/tripo-voces.mjs`).
- Crypt and Babel floor kit with Forma; optional Effekseer effects.
