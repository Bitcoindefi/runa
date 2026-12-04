# Runa: Chapter Zero, Hyperborea · Devlog

Entry for the **Tripothon S1.5 Game Jam: Chapter Zero**. This devlog covers only
the new level built for the jam: the continent of **Hyperborea** and the
seven-floor **tower of Babel**. Everything listed under "Reused" existed before
and is not part of what we ask to be judged.

Primary track: **Action & Adventure** (exploration RPG).

## Starting point (declared)

Runa won Best Game at Tripothon São Paulo. That project is the base, and it is
left intact:

| Reference                                  | Commit    | Date       | What it is                                                           |
| ------------------------------------------ | --------- | ---------- | -------------------------------------------------------------------- |
| `main` (São Paulo submission, Runa v0.2.0) | `80f2498` | 2026-10-08 | Terminal game on Bare + bare-tui, Tripo models baked to ASCII        |
| `integracion-tripo-navegador` / `gh-pages` | `c70c01c` | 2026-10-09 | The same game in a 2.5D browser page (three.js), English translation |

Chapter Zero was first built on the `chapter-zero` branch, which starts from
`c70c01c` (`git diff c70c01c..chapter-zero`). It was then ported onto the
current `main` (`cd0c5ac`, the build the live site runs) as the
`chapter-zero-main` branch; see "Ported onto main" below. The change set there is
`git diff cd0c5ac..chapter-zero-main`.

### When the work was done

The official submission window runs from 2026-12-31 16:00 UTC to 2027-01-31
15:59 UTC. Development of this level started on **2026-12-03**, during the
jam's pre-registration period, and every commit carries its real date. Work
done before the window is listed here with its dates so nothing is hidden.

## What is new in Chapter Zero

| Area              | New files                                                  | What it does                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Continent         | `lib/chapter-zero/continent.js`, `noise.js`                | Hyperborea: 4096 x 2048 cells (about 4 x 4 km), generated in 64 x 32 chunks from a seed with an LRU cache. Roads, a river, a frozen lake, ruins, six waystones, the tower.   |
| Playable zone     | `lib/chapter-zero/hyperborea.js`                           | Walking, creatures streamed in and out with the chunks around the player, respawn at the last waystone. Waystones use the game's shared fast travel and fog.                 |
| Tower of Babel    | `lib/chapter-zero/babel.js`                                | Seven floors, each a level of its own, narrower as they climb. One guardian and one "tongue" per floor; the stairs up stay sealed until the guardian falls.                  |
| Creatures         | `lib/chapter-zero/foes.js`                                 | 5 creatures and 7 guardians, as data in the existing format, with forge materials, weighed by the same balance tests as the kingdom's foes.                                  |
| Game integration  | `lib/chapter-zero/index.js`                                | The only surface the game loop talks to: events, save/load, hud, defeat.                                                                                                     |
| English text      | `lib/locales/en.chapter-zero.json`                         | Every new line of text, in its own table.                                                                                                                                    |
| 3D in the browser | `scripts/chapter-zero/hiperborea-3d.js`                    | Streams the continent in 64 x 64 m tiles, snow and ice ground, runestones, the tower, falling snow, an arrow to the tower, low-poly creatures, each Babel floor as a 3D map. |
| Tripo pipeline    | `scripts/chapter-zero/tripo-batch.js`, `tripo-assets.json` | Generates the new models with the Tripo API and records the evidence (see below).                                                                                            |
| Tests             | `test/chapter-zero.test.js`                                | Determinism, bounded memory, walkable critical path, sealed stairs, the full trip in and out, save/load.                                                                     |
| Docs              | `docs/chapter-zero/`                                       | This devlog and the Tripo evidence.                                                                                                                                          |

### Changes to existing files (extension points only)

No map, art, model or save of the São Paulo version was redrawn or replaced.
Existing files only gained hooks:

- `lib/boss-zone.js`: a boreal gate in the volcanic ruins, beyond the Colossus, leading to Hyperborea. It stays sealed, with a hint, until the Colossus falls.
- `lib/discovery.js`: the six Hyperborea waystones join the shared list, with coarser fog blocks for the continent and no travel from inside the tower.
- `lib/game.js`: one-line delegations to `lib/chapter-zero/index.js` (events, save, load, fast travel, hud caption, footer, defeat, the `T` key). Part of its diff is the formatter re-indenting the ternaries it touched.
- `lib/locale.js`: merges the new English table over the original one.
- `scripts/tripo-mundo.js`: a map may bring its own ground colours, soil kinds, mood, leaves, flowers and palette.
- `scripts/tripo-estado.js`, `scripts/tripo-juego.js`, `scripts/tripo-atlas.mjs`: the page learns about Chapter Zero regions, gates and awake creatures; the bundle exports the continent and the floor plans.
- `scripts/tripo-heroe.html`: loads the new module, a "Chapter Zero: Hyperborea" menu entry, and hands the module's fight places to the meadow.
- `scripts/tripo-lugares.mjs`: the map ids `hyperborea` and `babel-N`, so the meadow's 3D combat finds the new places.
- `scripts/tripo-viewer.js`: serves `hiperborea.js` as one of the page's modules, so `scripts/build-web.js` publishes it with the rest.
- `test/index.js`, `test/balance.test.js`, `test/viaje.test.js`, `test/voces.test.js`: the new test file, the new foes on the balance, the larger waystone list, and the voices left for later.

## Game information (draft)

- **Title:** Runa: Chapter Zero, Hyperborea
- **Track:** Action & Adventure
- **Idea:** beyond the north wind lies Hyperborea, a snow continent several kilometres wide. At its centre stands the tower of Babel: seven floors, seven tongues, seven guardians. Reach the summit and every tongue becomes one again.
- **Core loop:** explore the continent → fight with the strategy you wrote in `script.txt` → discover waystones → climb a floor → beat its guardian → the stairs understand you again → climb.
- **Audience:** players who like exploration RPGs, ASCII and low-poly art, and the idea of programming their own fighter.
- **Why it is fun:** scale you can feel (kilometres on foot, a tower you are always walking toward), short floors with a clear goal each, and fights you win by tuning a rule rather than mashing a key.
- **Play time:** about 3 to 5 minutes to the tower door and the first floors; about 10 minutes for the full climb.

## Development log

### 2026-12-03: Plan, continent, tower, browser view

- Inventory of the existing repo; plan agreed: a new continent, a tower of Babel where every floor is its own level, playable in the browser in 2.5D, inside the same game.
- Chunked continent generator. Measured about 1.3 ms per 64 x 32 chunk; a terminal view touches at most 12 chunks, so the 4 km map costs the same as a small one.
- First playable pass in the terminal: arrival through the boreal gate, waystones, the tower door, seven floors with guardians.
- Balance pass by simulation: with the traveller's kit, regular creatures are beatable at level 3, guardians get harder floor by floor, and the final guardian needs about level 5, which the climb provides.
- Two creature definitions clashed with the existing strategy assistant, which tells creatures apart by max HP and name: we changed the new wolf's HP, the first guardian's HP and one name. The existing tests caught it.
- Browser: the existing 2.5D renderer draws each 64 x 64 m tile of the continent; snow and ice became new ground kinds; the camera looks down, so an arrow at the hero's feet points to the tower.
- Translation fix: the engine translates by fragments, so new sentences were mixed ("piedra **of** paso"). All new text now has exact English entries.

### 2026-12-03: Reuse while the new models are pending

- No new Tripo model could be generated from the development session (no API access there). The level now loads Chapter Zero's own models by file name as soon as they exist (`babel.glb`, `lobo-boreal.glb`, `centinela-runico.glb`, `voz-de-las-lenguas.glb`, `piedra-de-paso.glb`, `puerta-boreal.glb`), replacing the procedural stand-ins.
- Meanwhile the São Paulo Colossus was reused as a frozen statue on the critical path.

### 2026-12-03: Rigged Tripo characters, monsters and guardians

- Characters must be real rigged 3D models, not flat sprites. The Tripo list grew to 21 models: 6 characters (three in Hyperborea, three living inside the tower), 5 monsters, the 7 floor guardians, the tower, the waystone and the boreal gate.
- The batch script now rigs and animates with Tripo's own API (rig check, auto rig, preset retarget: idle, walk, slash; walk for the wolf) and records every task.
- The browser plays those clips: idle when still, walk when moving, attack in combat. Until a model exists its stand-in remains.
- Three people now live in the tower and talk with E: Nabu the brick scribe (floor 1), Enhedu the interpreter (floor 3) and Tabni the bronze smith (floor 6).
- The pipeline was tested end to end against a local fake of the Tripo API; no fake output was kept.

### 2026-12-03: Generating with the team's Tripo Studio account

- Connected the official Tripo Studio MCP to the session and generated in the team's own Studio account: 16 models (Smart Mesh Nexus v2, low-poly triangles with PBR), 10 auto-rigged with Tripo, 24 preset animations retargeted, 10 GLB exports with the clips baked in. 63 successful Tripo tasks, all listed in `tripo-manifest.json`.
- Five guardian requests hit the plan's concurrency limit and were not generated; they are listed as pending rather than retried blindly, so nothing is paid twice.
- Each step took 5 to 60 seconds. The development session cannot reach Tripo's file host, so the GLBs still have to be brought into `assets/tripo/` from Studio before the browser can show them.

### 2026-12-03: Loading Tripo Studio models

Tripo Studio delivers GLBs compressed with `EXT_meshopt_compression`. On the first branch the browser page registered three.js's `MeshoptDecoder`. On `main` the page deliberately ships without meshopt or draco decoders (`scripts/glb-ligero.js` says so, and every GLB in `assets/tripo` is uncompressed), so the port drops the decoder: `scripts/chapter-zero/decompress-glb.js` (glTF Transform + meshoptimizer, from the same `../tools/gltf` install `glb-ligero.js` uses) decompresses each Studio download once, on import, before it goes into `assets/tripo`. The light copies and `scripts/glb-to-ascii.py` then read plain buffers too.

### 2026-12-03: Tooling research and the live build

Reviewed ten game-development libraries (only meshoptimizer fits; Effekseer kept for later effects), tried Forma for GPU-free model previews and a low-poly crypt module, and found that playruna.vercel.app was deployed from a local copy that was not on GitHub. That copy has since been merged into `main`. Details and open items: [TOOLING_RESEARCH.md](TOOLING_RESEARCH.md).

### 2026-12-03: Ported onto main

The live build is now `main`, so Chapter Zero was carried onto it (branch `chapter-zero-main`) instead of the older page, with the review fixes:

- **Retreat (L5):** Hyperborea and the Babel floors use main's `Field.retreat()`. Their own `endFight` handles the retreat reason and passes it on, a retreat never triggers the waystone respawn, and stepping back never lands on a gate, a stair or a waystone.
- **Balance:** the five creatures and seven guardians are weighed by `test/balance.test.js` with main's weapon cooldowns and `COMBAT_RULES.foePace`, like every other foe. They already sat in the kingdom's bands; the summit guardian was moved into the skeleton king's band (both bows win at level 5). Each drops forge materials (bone, iron, steel, rune; the shard stays a boss drop).
- **Waystones:** Hyperborea's own stones and the free `e` cycling are gone. Its six stones are part of `lib/discovery.js`: discovered by walking near them, listed with `m` or `e` in the same travel list as the kingdom's, travel to and from the kingdom, and the continent has fog (32 x 32 cell blocks, about 1 KB in the save). The save version stays 7: a save from the first branch has its attuned stones handed to the atlas on load.
- **Boreal gate:** sealed until the Colossus is beaten, with a line in the log and the hud saying why.
- **Browser:** `hiperborea.js` is one of the page's modules (`MODULES` in `scripts/tripo-viewer.js`), the title menu has its own entry, and starting a Chapter Zero hero waits for the new character with a timeout instead of an endless poll.

### 2026-12-03: Fights in 3D, and the portal's footer

- **3D combat:** fights in Hyperborea and on the Babel floors no longer open the text combat screen. Both are indoor places of `scripts/tripo-pradera.js`, like the crypt and the camps (`chapterZeroPlaces()` in `hiperborea.js`, map ids `hyperborea` and `babel-N` in `scripts/tripo-lugares.mjs`): the meadow's crowd draws the foes as procedural stand-ins, and its effects show the blows, damage numbers, hp bars, charge rings, the second wind and the touch buttons. The rules stay in `lib/`: `Field.retreat`, each field's `endFight`, `Runa.syncCombat` (a retreat never wakes the hero at a waystone) and the forge materials.
- **Footer:** for a hero who started straight in Chapter Zero, with no way back and the Colossus standing, the arrival portal leads to their capital; the Hyperborea footer now says so ("P vuelve a tu reino", "P back to your kingdom") instead of naming the ruins. `chapterZero.portalLeadsHome` holds the rule for both.
- Checked in muted headless Chrome at desktop size and at 412 x 915 with touch.

## Tripo usage

See [TRIPO_EVIDENCE.md](TRIPO_EVIDENCE.md). The generation list is in
`scripts/chapter-zero/tripo-assets.json`; each real request is recorded in
`docs/chapter-zero/tripo-manifest.json` by `scripts/chapter-zero/tripo-batch.js`.

## Reused (not judged)

- **Engine and game:** Runa v0.2.0 on Bare and bare-tui: combat, script language, inventory, saves, the kingdoms, the meadow, the crypt, the volcanic ruins and the Colossus.
- **Browser page:** the 2.5D three.js page and its renderer (`scripts/tripo-mundo.js`), from `c70c01c`.
- **Tripo tooling:** `scripts/tripo-generate.js` and `scripts/glb-to-ascii.py`, used unchanged.
- **Tripo models from São Paulo:** kingdom landscape, stone Colossus, medieval hero, iron helmet.
  In Hyperborea, **the sleeping Colossus** beside the road to the tower reuses the São Paulo Colossus: its GLB (`coloso.glb`) with an ice tint in the browser, and its existing 43x13 ASCII frame (`assets/ascii/coloso-field.json`) as the statue's shape in the terminal. It is reused content, not a new Tripo generation.
- **Third-party:** three.js (MIT), model-viewer (Apache-2.0), esbuild, numpy, Prettier, brittle, glTF Transform (MIT), meshoptimizer (MIT).

## AI tools

- **Tripo API** (text to 3D): new models for this level (see the evidence file).
- **Claude (Anthropic)**, Claude Opus 5.5 model: wrote most of the Chapter Zero code, tests and docs, directed and reviewed by the team.
- Used before Chapter Zero and still visible in the game: **Higgsfield** rigged and animated the Tripo hero for the browser page; an image generation tool made the São Paulo cover art.
