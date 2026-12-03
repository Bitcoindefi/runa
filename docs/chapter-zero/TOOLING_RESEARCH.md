# Chapter Zero: tooling research and project history

Notes from the Chapter Zero work session (2026-12-03), kept in the repository so
the team knows what was checked, what was tried, and what is still open.

## 1. The live web build is not in this repository

`https://playruna.vercel.app` is **not** built from this repository.

- The Vercel project `playruna` is not linked to any Git repository. Its
  production deployment was uploaded with the Vercel CLI on 2026-11-06 from a
  local copy (account `leocagli`).
- That build serves a much larger 3D game under `/jugar`: terrain, walls,
  crypt, neighbours, online rooms (up to 8 players), voices, music and CC0
  Kenney models (`terreno.js`, `murallas.js`, `cripta.js`, `vecinos.js`,
  `jugadores.js`, `voces.js`, `musica.js`, and more).
- None of those files exist on any branch of `Bitcoindefi/runa`, in any other
  repository the team can reach (public or private), or in public GitHub code
  search.
- `main` here is still `80f2498` (2026-10-08). Chapter Zero (`chapter-zero`)
  was built on top of it, so its browser view targets the older page
  (`scripts/tripo-heroe.html`), not the live `/jugar` build.

**Action needed:** push the local copy behind playruna.vercel.app to a new
branch without touching `main`:

```
git add -A
git commit -m "Live version from playruna.vercel.app"
git push origin HEAD:web-vercel
```

Once it is on GitHub, Chapter Zero's game logic (continent, Tower of Babel,
foes, guardians, tests, Tripo evidence) is independent of the page and can be
moved over; only its 3D view has to be rebuilt for `/jugar`. Linking the Vercel
project to the repository would keep future deployments traceable.

## 2. Game-development libraries reviewed

A list of ten open-source game-development repositories was reviewed for Runa,
which runs in the browser on three.js.

| Library               | What it is                                                     | Fit for Runa                                                                                                                                                                                     |
| --------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| meshoptimizer         | Mesh compression and optimisation                              | **Used.** Tripo Studio delivers GLBs with `EXT_meshopt_compression`; the page now registers three.js's `MeshoptDecoder` and `scripts/chapter-zero/decompress-glb.js` writes uncompressed copies. |
| Effekseer             | Particle effect editor and runtimes, including a WebGL runtime | **Candidate for later.** Spell, hit and death effects in the 3D view. Optional polish, not needed for the jam.                                                                                   |
| Jolt Physics          | C++ physics engine                                             | No. Native engine; Runa has no rigid-body physics.                                                                                                                                               |
| The Forge             | C++ rendering framework                                        | No. Native renderer; Runa uses three.js.                                                                                                                                                         |
| ozz-animation         | C++ skeletal animation runtime                                 | No. three.js `AnimationMixer` already plays the Tripo rigs.                                                                                                                                      |
| Recast Navigation     | Navmesh generation and pathfinding (C++)                       | No. Runa's worlds are grids; grid walking already covers it.                                                                                                                                     |
| Terrain3D             | Terrain editor for Godot                                       | No. Godot only.                                                                                                                                                                                  |
| Voxel Tools for Godot | Voxel terrain for Godot                                        | No. Godot only.                                                                                                                                                                                  |
| FastNoise2            | Noise generation (C++)                                         | No. Hyperborea has its own deterministic noise (`lib/chapter-zero/noise.js`).                                                                                                                    |
| Material Maker        | Procedural material editor                                     | No. Tripo generates the textures.                                                                                                                                                                |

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

- Push the playruna.vercel.app source (section 1). Blocks the rest.
- Download the 16 animated Tripo Studio models (the sandbox cannot reach
  Tripo's file host) and the five guardians whose generation was refused for
  concurrency.
- Move Chapter Zero onto the live `/jugar` build, with per-model facing.
- Crypt and Babel floor kit with Forma; optional Effekseer effects.
