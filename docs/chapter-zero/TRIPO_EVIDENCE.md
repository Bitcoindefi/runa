# Tripo usage evidence — Runa: Chapter Zero

**Status: pending.** No Chapter Zero model has been generated yet. This file is
filled in from `tripo-manifest.json` once the requests below are made with the
team's API key.

## What we use

- **Tripo API v3, text to model**, model `P1-20260311`, with texture and PBR, through `scripts/tripo-generate.js` (existing, unchanged).
- Each request is run by `scripts/chapter-zero/tripo-batch.js`, which writes `tripo-manifest.json` with: prompt, model, face limit, **task id**, **credits consumed**, **balance before and after**, timestamps and output files.
- Each GLB is baked offline to ASCII by `scripts/glb-to-ascii.py` (existing, unchanged): 24 views 15 degrees apart, in the sizes 64x22, 40x10 and 28x5 (plus 43x13 for in-map sprites), into `assets/ascii/chapter-zero/`.

## Planned models

| Name                 | Used for                                                                  |
| -------------------- | ------------------------------------------------------------------------- |
| `babel`              | The tower of Babel: 3D landmark in the browser, turntable in the terminal |
| `voz-de-las-lenguas` | Final guardian of floor 7                                                 |
| `lobo-boreal`        | Boreal wolf                                                               |
| `centinela-runico`   | Rune sentinel                                                             |
| `piedra-de-paso`     | Waystone                                                                  |
| `puerta-boreal`      | The boreal gate                                                           |

The prompts are in `scripts/chapter-zero/tripo-assets.json`.

## How to reproduce

```bash
npm run tripo -- --balance
node scripts/chapter-zero/tripo-batch.js            # all models
node scripts/chapter-zero/tripo-batch.js --only babel
```

## Screenshots to add after generation

- Tripo balance before and after the batch.
- Each GLB in the local viewer (`npm run tripo:viewer`).
- The ASCII turntable of each model in the terminal and the model in the 2.5D page.
