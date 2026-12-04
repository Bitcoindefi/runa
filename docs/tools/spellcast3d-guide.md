# Spellcast3D for Runa: step by step

How to make static 3D props for Runa with Spellcast3D on your own PC and bring
them into the game. Spellcast3D: <https://github.com/IgorAherne/Spellcast3d>
(checked at `4538f42`, 2026-12-03). What it is and how its stages work:
[spellcast3d.md](spellcast3d.md).

**Use it for** props and set pieces: altars, statues, braziers, kilns, crates,
ruins, runestones, tower furniture, and tileable textures. **Do not use it
for** characters or monsters that move: it does not rig or animate. Those stay
with Tripo.

## 1. Check your PC

- NVIDIA GPU with 8 GB of video memory or more (GTX 10xx or newer; RTX 30xx
  and newer are fastest), with NVIDIA's own driver 570 or newer, on Windows
  too.
- 16 GB of RAM and about 103 GB of free disk.
- Windows 10/11 64-bit: nothing else to install (Python, git and CUDA come in
  the zip).
- Or 64-bit Linux with glibc 2.35 or newer (Ubuntu 22.04, Debian 12, Fedora
  36, or later), plus `git`, `curl`, `unzip` and a C compiler. On Ubuntu or
  Debian: `sudo apt install git curl unzip build-essential`.

## 2. Install

1. Download the zip for your system from the
   [Releases page](https://github.com/IgorAherne/spellcast3d/releases).
2. Unzip it to a short path with only English letters, for example `C:\` on
   Windows (giving `C:\spellcast3d`) or your home folder on Linux.
3. Start it: `run-browser\run-spellcast3d.bat` on Windows,
   `./run-browser/run-spellcast3d.sh` on Linux.
4. Wait. The first start takes a few minutes and opens your browser; the AI
   tools then install in the background (30 to 90 minutes, mostly downloads).

## 3. Settings that can ship in Runa

Each tool in Spellcast3D has its own licence. The import script sorts them in
three groups:

- **Passes:** your own images (`--image none`), Hi3D for 3D-Refine, Instant
  Meshes and LATO.2.
- **Refused unless the team passes a flag after reading the licence:**
  Qwen-Image 2.1 and Omni-Texture (`--allow-qwen`), Pixal3D and Hi3D shapes
  (`--allow-pixal3d`), FLUX.3 Klein (`--allow-flux`), Forge Neo
  (`--allow-forge`).
- **Never ships:** TriFlow.

Leonardo has not decided on Qwen-Image and Pixal3D yet. Until he does, every
prop made the usual way needs `--allow-qwen --allow-pixal3d`, and the manifest
records that the flags were used. Once decided, it is one switch: `CLEARED` in
`scripts/spellcast3d/glb.js`.

| Stage        | Tool                    | Import                        | Why                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------ | ----------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Images       | Qwen-Image 2.1          | needs `--allow-qwen`          | [Qwen RESEARCH LICENSE](https://huggingface.co/Qwen/Qwen-Image-2.1/blob/d26bb61231c349cf6b7896fa83353113880e1ba3/LICENSE): research or evaluation use only. Selling what it makes rests only on [a public X post by Qwen](https://x.com/QwenDevs/status/2101917379785838660), which Spellcast3D's README links to; the licence text does not say so.                                                                    |
| Images       | FLUX.3 Klein            | needs `--allow-flux`          | [FLUX Kommunity License](https://huggingface.co/unsloth/flux-3-image-klein-GGUF/blob/12ef13ce920d53f45fe805093910c899668b9e76/LICENSE.md): commercial only under US$5 million yearly revenue.                                                                                                                                                                                                                           |
| Images       | Forge Neo               | needs `--allow-forge`         | Depends on the image model you load in it.                                                                                                                                                                                                                                                                                                                                                                              |
| Images       | your own pictures       | passes (`--image none`)       | Use only art the team owns.                                                                                                                                                                                                                                                                                                                                                                                             |
| 3D           | Pixal3D (and Hi3D)      | needs `--allow-pixal3d`       | [MIT](https://github.com/IgorAherne/Pixal3D/blob/master/LICENSE), but it downloads [RMBG-2.0](https://huggingface.co/briaai/RMBG-2.0) (CC BY-NC 4.0, non-commercial) and [nvdiffrast](https://github.com/NVlabs/nvdiffrast/blob/main/LICENSE.txt) and [nvdiffrec](https://github.com/NVlabs/nvdiffrec/blob/main/LICENSE.txt) (NVIDIA Source Code License, non-commercial). Hi3D only makes the shape inside this stage. |
| 3D-Refine    | Hi3D                    | passes (`--refine`)           | [Hi3D Open License Agreement](https://huggingface.co/hi3d-official/Hi3Dv1.0/blob/d502e938cbedc6e87aba8884614c5ca6d177a4b6/LICENSE).                                                                                                                                                                                                                                                                                     |
| Omni-Texture | Qwen-Image 2.1 and LoRA | needs `--allow-qwen`          | Repaints with Qwen-Image 2.1 and Spellcast3D's albedo LoRA, both under the Qwen RESEARCH LICENSE, plus 4xNomos2 (CC BY 4.0) or SeedVR2-3B (Apache-2.0).                                                                                                                                                                                                                                                                 |
| Retopo       | Instant Meshes, LATO.2  | passes                        | BSD-3-Clause and MIT.                                                                                                                                                                                                                                                                                                                                                                                                   |
| Retopo       | TriFlow                 | **refused, no flag**          | [ADPNCL 1.0](https://github.com/IgorAherne/triflow/blob/main/LICENSE): non-commercial only.                                                                                                                                                                                                                                                                                                                             |
| Export       | GLB                     | only GLB, everything embedded | The page and the build serve only the `.glb`; FBX and OBJ do not load.                                                                                                                                                                                                                                                                                                                                                  |

Sources: Spellcast3D's README and `README - LICENSE.txt` at `4538f42`
(2026-12-03), and each licence linked above. This is not legal advice.

Keep each prop light for the browser: a few thousand triangles is plenty for a
prop seen from the 2.5D camera, and the import refuses more than 20,000.
Textures at 1024 or 2048 px; the import refuses anything larger.

## 4. Make the images

Make several props in one session: Spellcast3D runs every asset through each
stage together, so the more you make at once, the more time you save.

Keep one style across the whole batch. A prompt pattern that fits Runa's
low-poly look:

```text
low-poly stylised game prop, <object>, <material and colour>, simple shapes,
flat colours with soft shading, full object in frame, plain background
```

For example, for the Tower of Babel: `low-poly stylised game prop, a
mud-brick kiln with an arched mouth, warm ochre bricks and black bitumen
seams, simple shapes, flat colours with soft shading, full object in frame,
plain background`. You can add up to 10 example pictures; use only art the
team owns, such as Runa screenshots and Tripo renders.

## 5. 3D, retopology and export

1. Send the images you like to **3D** (Pixal3D).
2. Optional: **3D-Refine** (Hi3D) for crisper shapes, **Omni-Texture** for
   sharper colours. Note which props went through them: the import records
   them (`--refine`, `--omni-texture`), and Omni-Texture needs `--allow-qwen`.
3. **Retopo** with Instant Meshes or LATO.2, aiming low.
4. **Projection**, then export each prop as **GLB**, with textures embedded
   (no separate image or `.bin` files) and no Draco or meshopt compression.

Spellcast3D saves finished assets in the `exports` folder inside its own
folder, one folder per asset: for example
`C:\spellcast3d\exports\<asset>\` on Windows or `~/spellcast3d/exports/<asset>/`
on Linux. Your work in progress stays in `projects`.

Write down, for each prop, the prompt and the tools you used: the import asks
for them.

## 6. Import into Runa

From the repository folder, once per prop:

```
node scripts/spellcast3d/import.js C:\spellcast3d\exports\kiln\kiln.glb ^
  --pack babel --name kiln --height 1.6 ^
  --image qwen-image-2.1 --model pixal3d --retopo instant-meshes ^
  --allow-qwen --allow-pixal3d ^
  --prompt "low-poly stylised game prop, a mud-brick kiln ..."
```

(on Linux or macOS, use `\` instead of `^` at the line ends. Use the `.glb`
file you find in that asset's folder under `exports`; its exact name is the
one Spellcast3D gave it.)

- `--pack` groups props (for example `babel`, `hyperborea`); `--name` is the
  file name. Lowercase letters, digits and dashes only.
- `--height` is the prop's height in metres in the game, above 0 and at most 1000. The script measures the model from its vertices, scales it to that
  height, centres it and stands it on the ground (y = 0). A flat sign or
  banner is fine; only the height must be above zero.
- `--yaw <degrees>` turns it about the vertical axis if it faces the wrong way.
- `--image`, `--model`, `--retopo` name the tools. Known values:
  `qwen-image-2.1`, `flux.3-klein`, `forge`, `none`; `pixal3d`, `hi3d`;
  `instant-meshes`, `lato.2`, `triflow`.
- `--refine` if the prop went through 3D-Refine, `--omni-texture` if it went
  through Omni-Texture.
- `--allow-qwen`, `--allow-pixal3d`, `--allow-flux`, `--allow-forge` only
  after the team has read that licence (see section 3).
- `--check` runs every check and writes nothing.

It refuses a prop that went through TriFlow; one made with Qwen-Image 2.1,
Omni-Texture, Pixal3D, FLUX.3 Klein or Forge Neo without its `--allow` flag;
one over budget; one whose texture sizes it cannot read; one that points to
outside image or `.bin` files; one that uses Draco or meshopt compression
(even if only listed in `extensionsUsed`, GLTFLoader cannot load it); one
with an extension that `extensionsUsed` does not list, or a primitive mode
other than 0 to 6; one that draws more than 65536 GPU instances or is too
big to measure; and a broken or truncated GLB. Every refusal starts with `not imported:` and the
script exits with an error. A skin or animations only give a warning.

It writes `assets/spellcast3d/<pack>/<name>.glb` and an entry in
`assets/spellcast3d/manifest.json` with the tools (including `refine` and
`texture`), the `--allow` flags used, prompt, height, triangle count, hash and
date. The original export is not touched.

## 7. See it and place it

- **Viewer:** `npm run tripo:viewer` serves the props at
  `/assets/spellcast3d/<pack>/<name>.glb`.
- **In a scene:** the CC0 model library in `scripts/tripo-pradera.js` already
  takes another folder. A sketch of what scene code would add:

  ```js
  import { cc0Library } from './pradera.js'
  const props = cc0Library('assets/spellcast3d/')
  const kiln = await props('babel/kiln.glb')
  kiln.position.set(x, 0, z)
  group.add(kiln)
  ```

  Copies share geometry and materials (`userData.shared`), like the CC0 props,
  so many kilns cost little.

- **Site:** `npm run web:build` copies every imported prop into the build.

## 8. Commit and disclose

1. Commit the GLB and `assets/spellcast3d/manifest.json` together, never the
   Spellcast3D exports, its high-poly meshes or its project folders.
2. In the pull request, list each prop with the tools and prompt (copy them
   from the manifest), including 3D-Refine and Omni-Texture when used and any
   `--allow` flag, and say it was made with Spellcast3D.
3. If the prop is for Chapter Zero, add it to the AI tools section of its
   devlog too.

## Troubleshooting

| Message                                    | Fix                                                     |
| ------------------------------------------ | ------------------------------------------------------- |
| `retopo: triflow cannot ship in Runa`      | Redo the retopology with Instant Meshes or LATO.2.      |
| `... (pass --allow-qwen only after ...)`   | Read section 3; pass the flag only if the team agrees.  |
| `image N points to the external file ...`  | Export the GLB with textures embedded.                  |
| `image N ...: its size cannot be read`     | Export PNG or JPEG textures.                            |
| `uses EXT_meshopt_compression ...`         | Export without compression.                             |
| `the file is truncated`                    | Copy or export the GLB again.                           |
| `--height must be a number ...`            | Give the height in metres, for example `1.6`.           |
| `... triangles, over the 20000 budget`     | Retopologise lower; `--max-tris` only for a hero piece. |
| `a 4096 px texture, over 2048 px`          | Export textures at 2048 or 1024.                        |
| `requires KHR_draco_mesh_compression ...`  | Export without compression.                             |
| `... does not exist`, `not valid JSON`     | Re-export the GLB; the file breaks the glTF rules.      |
| `... which "extensionsUsed" does not list` | Re-export the GLB; the file breaks the glTF rules.      |
| `... not a glTF primitive mode`            | Re-export the GLB; the file breaks the glTF rules.      |
| `the GLB has no mesh in its scene`         | Export the model itself, not an empty scene.            |
