# Spellcast3D

Background note. How to use it for Runa, step by step:
[spellcast3d-guide.md](spellcast3d-guide.md).

Source: the project's README, `HOW TO USE - INSTRUCTIONS.txt` and
`README - LICENSE.txt` at <https://github.com/IgorAherne/Spellcast3d>, commit
`4538f42` (2026-12-03).

## What it is

A free, open-source app (AGPL-3.0) that makes game-ready 3D assets on your own
PC, driven from the browser. It needs an NVIDIA card with 8 GB of video
memory, 16 GB of RAM and about 103 GB of disk.

Its idea is to work in batches: every asset goes through one stage before any
moves to the next (all images, then all 3D, then all retopology, then all
projection), so each neural net loads once per stage. The more assets in a
batch, the more time it saves.

## Stages

| Stage        | What it does                                                    | Tools                                                                 |
| ------------ | --------------------------------------------------------------- | --------------------------------------------------------------------- |
| Images       | renders or imports pictures, or makes tileable textures         | Qwen-Image 2.1 (built in), FLUX.3 Klein and Forge Neo (optional)      |
| 3D           | picture (or several views) to a textured high-poly mesh         | Pixal3D, optionally Hi3D for the shape                                |
| 3D-Refine    | optional: goes over chosen models again for crisper shapes      | Hi3D                                                                  |
| Omni-Texture | optional: repaints the colours, sharper, from 8 sides           | Qwen-Image 2.1 with an albedo LoRA; 4xNomos2 or SeedVR2-3B for detail |
| Retopo       | clean low-poly mesh with UVs                                    | TriFlow, LATO.2 or Instant Meshes                                     |
| Projection   | bakes the detailed textures onto the clean mesh; exports a file | Spellcast3D's own baker; GLB, FBX or OBJ with PBR maps                |

Finished assets go to the `exports` folder, one folder per asset; work in
progress stays in `projects`. AI models live in `models`, which updates never
touch.

## Licences, in short

Each part keeps its own licence, and some allow non-commercial use only. Which
of them Runa accepts, and why, is in section 3 of the guide and in `CLEARED`
and `TOOLS` in `scripts/spellcast3d/glb.js`.

## What it does not do

It does not rig or animate. Characters and monsters that move stay with Tripo;
Spellcast3D is for static props, set pieces and tileable textures.
