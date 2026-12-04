# Spellcast3D: notes for later use

Status: **not used yet.** Recorded on 2026-12-03 (repository at `4538f42`) so
the team can try it later. Source: <https://github.com/IgorAherne/Spellcast3d>
and its `README - LICENSE.txt`.

## What it is

A free desktop app (Windows or Linux, used through the browser) that makes
many game-ready 3D assets at once, entirely on your own PC. It runs every asset
through each stage together, so each neural network loads once per stage:

| Stage        | What it does                                        | Tools                                             |
| ------------ | --------------------------------------------------- | ------------------------------------------------- |
| Images       | Concept images, character sheets, tileable textures | Qwen-Image 2.1 (default), FLUX.3 Klein, Forge Neo |
| 3D           | Picture (or several views) to a textured mesh       | Pixal3D, optionally Hi3D                          |
| 3D-Refine    | Optional cleaner, crisper shapes                    | Hi3D                                              |
| Omni-Texture | Optional repaint of the colours from eight sides    | Qwen-Image 2.1 with an albedo LoRA                |
| Retopo       | Clean low-poly mesh with UVs                        | TriFlow, LATO.2 or Instant Meshes                 |
| Projection   | Bakes the detail onto the clean mesh                | Its own baker; exports GLB, FBX, OBJ + PBR maps   |

It does not rig or animate. Tripo stays the tool for rigged, animated
characters and monsters.

## Requirements

- An NVIDIA GPU with 8 GB of video memory or more (GTX 10xx or newer), 16 GB of
  RAM and about 103 GB of free disk for libraries and models.
- Windows 10/11 or 64-bit Linux (glibc 2.35+, NVIDIA driver 570+).

It cannot run in the agent sandbox (no GPU, not enough disk). Someone on the
team with a suitable PC has to run it.

## How it could help Runa

- Batches of static props and set pieces for Hyperborea and the Tower of
  Babel: altars, statues, braziers, kilns, crates, ruins, runestones.
- Tileable textures (snow, ice, brick, bitumen) for terrain and walls.
- Low-poly output with clean UVs, which suits the browser's 2.5D view better
  than raw high-poly meshes.
- Free once installed: no credits, unlike cloud generators.

## Licences: what can ship

Spellcast3D itself is AGPL-3.0; use it as an external tool and do not bundle
its code into Runa. Each AI tool it runs keeps its own licence. In the
project's own plain-language summary (not legal advice):

- Images from **Qwen-Image 2.1** (default): usable commercially.
- Images from **FLUX.3 Klein**: commercial only under US$5 million yearly
  revenue.
- **Pixal3D / Hi3D** 3D models: fine for commercial work, though some
  dependencies are non-commercial.
- Retopology with **Instant Meshes or LATO.2**: fine for commercial work.
  **TriFlow is non-commercial only.**
- Baking (Projection): fine for commercial work.

For anything that ships in Runa, use Qwen-Image 2.1 and Instant Meshes or
LATO.2, avoid TriFlow, and read each linked licence first.

## Rules if it is used

- Disclose it in the pull request that adds the assets, and in the AI tools
  section of the Chapter Zero devlog once that file exists (PR #57 adds
  `docs/chapter-zero/DEVLOG.md`), naming the image, 3D and retopology tools
  used for each asset.
- Record the source of every committed asset; keep only the browser-ready GLB
  in the repository.
- Use only reference images the team owns or is cleared to use.
