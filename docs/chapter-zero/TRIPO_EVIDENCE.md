# Tripo usage evidence — Runa: Chapter Zero

**Status: pending.** No Chapter Zero model has been generated yet. This file is
filled in from `tripo-manifest.json` once the requests below are made with the
team's API key.

## What we use

- **Tripo API v3, text to model**, model `P1-20260311`, with texture and PBR, through `scripts/tripo-generate.js` (existing, unchanged).
- **Tripo API v3, animations**: the free rig check (`/animations/rig-check`), auto rigging (`/animations/rig`, `v3.0-20260909` for bipeds, `v2.5-20260210` for other skeletons) and animation retargeting (`/animations/retarget`) with Tripo's preset animations, so characters, monsters and guardians move in the browser.
- `scripts/chapter-zero/tripo-batch.js` runs every step and writes `tripo-manifest.json`: for each model, every Tripo task (model, rig check, rig, retarget) with its **task id** and **credits consumed**, plus the account **balance before and after** each run.
- Each static mesh is baked offline to ASCII by `scripts/glb-to-ascii.py` (existing, unchanged): 24 views 15 degrees apart, in the sizes 64x22, 40x10 and 28x5 (plus 43x13 for the final guardian), into `assets/ascii/chapter-zero/`.

## Planned models (21)

| Name                   | Group     | Used for                                                                  | Rig and animations            |
| ---------------------- | --------- | ------------------------------------------------------------------------- | ----------------------------- |
| `babel`                | landmark  | The tower of Babel: 3D landmark in the browser, turntable in the terminal | static                        |
| `puerta-boreal`        | prop      | The boreal gate between the volcanic ruins and Hyperborea                 | static                        |
| `piedra-de-paso`       | prop      | Waystone used for fast travel across the continent                        | static                        |
| `npc-ilse`             | character | Ilse, hermit of the arrival                                               | rig biped: idle, walk         |
| `npc-oren`             | character | Oren, pilgrim of the tower                                                | rig biped: idle, walk         |
| `npc-saga`             | character | Saga, fisher of the frozen lake                                           | rig biped: idle, walk         |
| `npc-nabu`             | character | Nabu, brick scribe of floor 1                                             | rig biped: idle, walk         |
| `npc-enhedu`           | character | Enhedu, interpreter of floor 3                                            | rig biped: idle, walk         |
| `npc-tabni`            | character | Tabni, bronze smith of floor 6                                            | rig biped: idle, walk         |
| `lobo-boreal`          | monster   | Boreal wolf                                                               | rig quadruped: quadruped:walk |
| `fantasma-de-escarcha` | monster   | Frost phantom                                                             | static                        |
| `centinela-runico`     | monster   | Rune sentinel guarding the roads around the tower                         | rig biped: idle, walk, slash  |
| `albanil-maldito`      | monster   | Cursed mason of the tower                                                 | rig biped: idle, walk, slash  |
| `eco`                  | monster   | Echo, a floating voice of the tower                                       | static                        |
| `guardian-1-capataz`   | guardian  | Floor 1 guardian: brick foreman                                           | rig biped: idle, walk, slash  |
| `guardian-2-betun`     | guardian  | Floor 2 guardian: bitumen warden                                          | rig biped: idle, walk, slash  |
| `guardian-3-heraldo`   | guardian  | Floor 3 guardian: herald of tongues                                       | rig biped: idle, walk, slash  |
| `guardian-4-jardinero` | guardian  | Floor 4 guardian: hanging gardener                                        | rig biped: idle, walk, slash  |
| `guardian-5-astrologo` | guardian  | Floor 5 guardian: Chaldean astrologer                                     | rig biped: idle, walk, slash  |
| `guardian-6-portero`   | guardian  | Floor 6 guardian: bronze doorkeeper                                       | rig biped: idle, walk, slash  |
| `guardian-7-voz`       | guardian  | Floor 7 guardian: the voice of all tongues                                | rig biped: idle, walk, slash  |

The prompts share one style line so every model reads as the same game; they
are in `scripts/chapter-zero/tripo-assets.json`.

## How to reproduce

```bash
npm run tripo -- --balance
node scripts/chapter-zero/tripo-batch.js            # all models
node scripts/chapter-zero/tripo-batch.js --only babel
node scripts/chapter-zero/tripo-batch.js --group monster   # landmark, prop, character, monster, guardian
```

Finished models are skipped on later runs (`--force` regenerates and pays again).

## Screenshots to add after generation

- Tripo balance before and after the batch.
- Each GLB in the local viewer (`npm run tripo:viewer`).
- The ASCII turntable of each model in the terminal and the model in the 2.5D page.
