# Tripo usage evidence: Runa, Chapter Zero

**Status (2026-12-04):** all 21 planned models generated in the team's
Tripo Studio account, 15 of them rigged and animated. 93 Tripo tasks
succeeded. Guardians 3 to 7 were generated on 2026-12-04, after the first
attempt hit the plan's concurrency limit. The full record, with every task id, is
[`tripo-manifest.json`](tripo-manifest.json).

## How the models were made

Through the official **Tripo Studio MCP** connector, on the team's personal
Studio account, from the development session:

1. **Text to model:** Smart Mesh `Nexus-v2.0-20260801`, triangles, texture and PBR.
2. **Rig:** Tripo auto rigging `v3.0-20260909` (biped, or quadruped for the wolf).
3. **Retarget:** Tripo platform presets: `preset:biped:idle`, `preset:biped:walk`, `preset:biped:slash`, `preset:quadruped:walk`.
4. **Export:** GLB with the retarget clips baked in, which is what the browser plays. Studio exports come with `EXT_meshopt_compression`; each one is decompressed once with `scripts/chapter-zero/decompress-glb.js` before it goes into `assets/tripo` (the page has no meshopt decoder).

| Model                  | Group     | Model task                             | Rig task                               | Animations        | Export                                 | Status |
| ---------------------- | --------- | -------------------------------------- | -------------------------------------- | ----------------- | -------------------------------------- | ------ |
| `npc-ilse`             | character | `01a23d0b-8d6d-70f9-b3e3-e9a9fbfef841` | `01a23d0c-e3c4-7efc-bf41-0face97742c5` | idle, walk        | `01a23d0f-a392-77dd-ae96-56b3f466a755` | done   |
| `babel`                | landmark  | `01a23d0d-111d-75a7-b2f9-7d5698cf6c76` | -                                      | -                 | -                                      | done   |
| `lobo-boreal`          | monster   | `01a23d0d-157a-755b-a160-e616c6a66d8c` | `01a23d0f-8239-783a-be5d-de9883d2bf49` | walk              | `01a23d11-cdec-7374-bd8e-31afd3e6cd9e` | done   |
| `npc-oren`             | character | `01a23d0e-4141-78fb-8ccd-ddf712da9f5d` | `01a23d0f-8012-72c6-9993-a4a6fd0e8743` | idle, walk        | `01a23d11-d193-7e2b-a3d5-fc42bc9fb30c` | done   |
| `npc-saga`             | character | `01a23d0e-47d1-7b86-8e01-4b303e8628d8` | `01a23d10-6ca0-7eec-9e01-cd4121060b17` | idle, walk        | `01a23d14-ffd7-70ca-ab0e-23d5141f675a` | done   |
| `npc-nabu`             | character | `01a23d10-8e7a-79b9-a88e-ab5eada24a8a` | `01a23d11-9f88-7329-802d-ce27c2bf24a3` | idle, walk        | `01a23d17-ff5c-7d3d-b595-969c90c4109e` | done   |
| `npc-enhedu`           | character | `01a23d10-9112-73e3-b6f9-d0cc1e1ed6d5` | `01a23d14-df26-7e1f-8fbb-305249d87294` | idle, walk        | `01a23d19-c105-7c68-b3c8-5404d23510ef` | done   |
| `npc-tabni`            | character | `01a23d11-a20f-7524-860a-69e9f9c9708e` | `01a23d14-e150-715f-81bd-6b47843d363d` | idle, walk        | `01a23d19-b936-734d-8cbd-4792b74c8e11` | done   |
| `centinela-runico`     | monster   | `01a23d11-fe98-74b8-9163-18046271dd33` | `01a23d15-034f-7d63-9204-2844943c2870` | idle, walk, slash | `01a23d19-e40a-7898-84de-1c0cb5b7132a` | done   |
| `albanil-maldito`      | monster   | `01a23d12-016c-747c-827e-cf2a3e714c61` | `01a23d15-0831-78b0-822b-325cc6050eac` | idle, walk, slash | `01a23d19-a68d-7c02-a0d0-0a56adbc9034` | done   |
| `fantasma-de-escarcha` | monster   | `01a23d12-04e2-7f31-80fd-797f4b030c71` | -                                      | -                 | -                                      | done   |
| `eco`                  | monster   | `01a23d12-076d-73d7-9235-c32be0429ab4` | -                                      | -                 | -                                      | done   |
| `puerta-boreal`        | prop      | `01a23d12-0a01-721d-8984-70a4783b7e94` | -                                      | -                 | -                                      | done   |
| `piedra-de-paso`       | prop      | `01a23d12-0cb6-7557-a98e-5ad2d2cbf117` | -                                      | -                 | -                                      | done   |
| `guardian-1-capataz`   | guardian  | `01a23d12-4eb1-7421-bc3e-d49f4a5f5e2d` | `01a23d15-0a1d-7b0f-a367-817bc46e94ba` | idle, walk, slash | `01a23d1a-00a5-781a-9a52-32da4f631ea9` | done   |
| `guardian-2-betun`     | guardian  | `01a23d12-5133-7af6-84a5-31c5283c91a3` | `01a23d15-0c08-7672-a9da-4a1192b86a5a` | idle, walk, slash | `01a23d19-edeb-7901-8a96-3441cb05707f` | done   |
| `guardian-3-heraldo`   | guardian  | `01a2437a-77d6-7da9-93fb-ea045a188a8d` | `01a2437b-c93e-7642-a9ec-43a7621c646a` | idle, walk, slash | `01a2437c-cb9e-753b-862e-c237f747856d` | done   |
| `guardian-4-jardinero` | guardian  | `01a2437a-8f02-7134-a41d-976bb4304549` | `01a2437c-664f-732a-b690-f2f9c1922943` | idle, walk, slash | `01a2437d-9942-74f8-ad3c-71f17e66f4d8` | done   |
| `guardian-5-astrologo` | guardian  | `01a2437a-a973-70c2-bcd1-1b167474b935` | `01a2437c-fac2-76ed-9e99-21e54f9b482e` | idle, walk, slash | `01a2437e-03f8-7916-9c38-b93e64844114` | done   |
| `guardian-6-portero`   | guardian  | `01a2437b-7530-755c-8640-ba13289ac5b7` | `01a2437d-5da6-70b9-9430-b60e53fab8c2` | idle, walk, slash | `01a2437e-f15e-745f-bed8-26f1d2f6fcf4` | done   |
| `guardian-7-voz`       | guardian  | `01a2437b-98ec-7374-9ec0-150d47f564f1` | `01a2437d-be25-75c7-950d-0579b0e46499` | idle, walk, slash | `01a2437e-d2ff-744f-990c-c177974543cf` | done   |

The API route below (`tripo-batch.js` with an API key) stays available and is
equivalent; it was not needed once the Studio connector was in place.

## Licence of the Tripo output

The models above were generated on the team's **paid Tripo Studio plan**, not
on the free tier. Tripo's help center states that paid users have full rights
to use, modify, distribute and commercially exploit the models they generate,
that the copyright of the generated models belongs to the user, and that Tripo
takes no responsibility for the copyright status of outputs. Free-tier outputs
are treated differently (Tripo keeps the rights, Terms section 5.2.1, per the
same help center), so a model is only shipped in Runa if it was made on the
paid plan.

- [Can I use the model for commercial purposes?](https://www.tripo3d.ai/help/privacy-policy/can-i-use-models-commercially) (Tripo help center)
- [How to Use Tripo Models Commercially](https://www.tripo3d.ai/help/privacy-policy/how-to-use-tripo-models-commercially) (Tripo help center)
- [Tripo Terms of Service](https://www.tripo3d.ai/terms), the binding text

Two limits, from Tripo's own pages: the rights do not include an indemnity or
an exclusive copyright, and they do not clear third-party IP that a prompt or
an input image might copy. Our prompts are original descriptions
(`scripts/chapter-zero/tripo-assets.json`) and use no reference images. The
Terms page could not be read from the development session (it answers 403 to
automated clients), so the plan and the clause above should be checked against
it before the jam submission.

## Characters of the main game

Residents of RUNA and NOX and adventurers of the meadow who have a body of their own
(`docs/vecinos.md`). They are the project owner's characters, made, rigged and
exported in Tripo Studio, separately from the batch above: they are not in
`tripo-manifest.json`, and their task ids, plan and source images are not recorded
yet. Each file in `assets/tripo` is prepared from one Studio export (its bones
renamed to the hero's, the weapon bound to the hand, the game's clips baked in).

| File             | Who                       | Studio export |
| ---------------- | ------------------------- | ------------- |
| `pj-ilyra.glb`   | Ilyra, moon priestess     | `runa-p025`   |
| `pj-theryn.glb`  | Theryn, smith             | `runa-p021`   |
| `pj-mirael.glb`  | Mirael, alchemist         | `runa-p011`   |
| `pj-nym.glb`     | Nym, merchant             | `runa-p023`   |
| `pj-vaelis.glb`  | Vaelis, adventurer        | `runa-p022`   |
| `pj-yara.glb`    | Yara, adventurer (archer) | `runa-p026`   |
| `pj-veyra.glb`   | Veyra, sentinel of NOX    | `runa-p060`   |
| `pj-sael.glb`    | Sael, mycologist of NOX   | `runa-p084`   |
| `pj-aldren.glb`  | Aldren, the king          | `runa-p020`   |
| `pj-cedric.glb`  | Cedric, knight            | `runa-p018`   |
| `pj-roan.glb`    | Roan, guard               | `runa-p017`   |
| `pj-brom.glb`    | Brom, weaponsmith         | `runa-p043`   |
| `pj-bruno.glb`   | Bruno, innkeeper          | `runa-p013`   |
| `pj-sira.glb`    | Sira, apprentice smith    | `runa-p015`   |
| `pj-alma.glb`    | Alma, priestess           | `runa-p046`   |
| `pj-olmo.glb`    | Olmo, scribe              | `runa-p014`   |
| `pj-odo.glb`     | Odo, adventurer           | `runa-p076`   |
| `pj-iris.glb`    | Iris, alchemist of RUNA   | `runa-p048`   |
| `pj-lina.glb`    | Lina, neighbor            | `runa-p047`   |
| `pj-ines.glb`    | Ines, herbalist           | `runa-p045`   |
| `pj-tadeo.glb`   | Tadeo, lamplighter        | `runa-p005`   |
| `pj-bastian.glb` | Bastian, adventurer       | `runa-p008`   |
| `pj-zynrae.glb`  | Zynrae, armorer of NOX    | `runa-p006`   |
| `pj-dara.glb`    | Dara, adventurer          | `runa-p059`   |

Teo, Mara, Gael, Nora, Vera and Elian (`pj-teo.glb`, `pj-mara.glb`, `pj-gael.glb`,
`pj-nora.glb`, `pj-vera.glb`, `pj-elian.glb`) are not Tripo models: they are adapted from
OpenGame Game Character Database.

## Foes of the kingdom

The foes of the meadow, the crypt and the barbarian camps ([docs/enemigos.md](../enemigos.md))
come from the same account and go through the same preparation. Our own pass also recolors
them to match their portraits and adds the glow of their eyes.

| File                        | Who               | Studio export      | Tripo model                            |
| --------------------------- | ----------------- | ------------------ | -------------------------------------- |
| `foe-skeleton.glb`          | Skeleton          | `runa-e-esqueleto` | `eac2496d-3655-40bc-969e-1a4bdb81c340` |
| `foe-skeleton_archer.glb`   | Skeleton archer   | `runa-e-arquero`   | `927104ed-7b11-49b8-a960-42ecaa3d362f` |
| `foe-skeleton_knight.glb`   | Skeleton knight   | `runa-e-caballero` | `8045d3db-cd12-4254-afc0-7025f6202bdd` |
| `foe-skeleton_elite.glb`    | Elite skeleton    | `runa-e-elite`     | `cf3805da-6665-45d5-8020-153afc0f10f1` |
| `foe-skeleton_king.glb`     | Skeleton king     | `runa-e-rey`       | `6faa797b-6828-4b8e-83e4-547474bc82fa` |
| `foe-golem.glb`             | Golem             | `runa-e-golem`     | `e31a508c-4c94-4f3f-bf77-d4c1d67467d5` |
| `foe-espectro.glb`          | Specter           | `runa-e-espectro`  | `a8e7658f-4686-417a-ac29-476585636971` |
| `foe-barbarian_raider.glb`  | Barbarian raider  | `runa-e-saqueador` | `023f12b9-8cfd-4e26-8c15-1e967337ecb7` |
| `foe-barbarian_thrower.glb` | Barbarian thrower | `runa-e-lanzador`  | `3f38748f-466a-4911-b201-6464dc9903b9` |
| `foe-barbarian_chief.glb`   | Barbarian chief   | `runa-e-caudillo`  | `2a7d3342-f956-4875-957c-b7fe010f81c3` |

The mosquito and the slime are not Tripo models: `scripts/personajes/bichos.py` builds and
paints them in Blender.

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
