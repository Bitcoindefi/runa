# Spellcast3D for Runa: step by step

How to make static 3D props for Runa with Spellcast3D on your own PC and bring
them into the game. Spellcast3D: <https://github.com/IgorAherne/Spellcast3d>
(checked at `4538f42`, 2026-12-03).

**Use it for** props and set pieces: altars, statues, braziers, kilns, crates,
ruins, runestones, tower furniture, and tileable textures. **Do not use it
for** characters or monsters that move: it does not rig or animate. Those stay
with Tripo.

## 1. Check your PC

- NVIDIA GPU with 8 GB of video memory or more (GTX 10xx or newer; RTX 30xx
  and newer are fastest).
- 16 GB of RAM and about 103 GB of free disk.
- Windows 10/11, or 64-bit Linux with glibc 2.35+ and NVIDIA driver 570+.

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

Each tool in Spellcast3D has its own licence. Only these combinations pass the
import script:

| Stage  | Use                                | Avoid                                                      |
| ------ | ---------------------------------- | ---------------------------------------------------------- |
| Images | **Qwen-Image 2.1** (Turbo or Full) | FLUX.3 Klein (revenue limit), Forge Neo (depends on model) |
| 3D     | **Pixal3D**, optionally Hi3D       |                                                            |
| Retopo | **Instant Meshes** or **LATO.2**   | **TriFlow** (non-commercial only)                          |
| Export | **GLB**                            | FBX, OBJ                                                   |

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
2. Optional: **3D-Refine** for crisper shapes, **Omni-Texture** for sharper
   colours.
3. **Retopo** with Instant Meshes or LATO.2, aiming low.
4. **Projection**, then export each prop as **GLB**.

Write down, for each prop, the prompt and the tools you used: the import asks
for them.

## 6. Import into Runa

From the repository folder, once per prop:

```
node scripts/spellcast3d/import.js C:\spellcast3d\exports\kiln.glb ^
  --pack babel --name kiln --height 1.6 ^
  --image qwen-image-2.1 --model pixal3d --retopo instant-meshes ^
  --prompt "low-poly stylised game prop, a mud-brick kiln ..."
```

(on Linux or macOS, use `\` instead of `^` at the line ends.)

- `--pack` groups props (for example `babel`, `hyperborea`); `--name` is the
  file name. Lowercase letters, digits and dashes only.
- `--height` is the prop's height in metres in the game. The script scales the
  model to it, centres it and stands it on the ground (y = 0).
- `--yaw <degrees>` turns it about the vertical axis if it faces the wrong way.
- `--image`, `--model`, `--retopo` name the tools. Known values:
  `qwen-image-2.1`, `flux.3-klein`, `forge`, `none`; `pixal3d`, `hi3d`;
  `instant-meshes`, `lato.2`, `triflow`.
- `--check` runs every check and writes nothing.

It refuses a prop that went through TriFlow, FLUX.3 Klein or Forge Neo (the
last two pass only with `--allow-flux` / `--allow-forge`, after the team has
checked that licence), that is over budget, or that needs a decoder the page
does not have (Draco or meshopt compression). A skin or animations only give a
warning.

It writes `assets/spellcast3d/<pack>/<name>.glb` and an entry in
`assets/spellcast3d/manifest.json` with the tools, prompt, height, triangle
count, hash and date. The original export is not touched.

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
   from the manifest) and say it was made with Spellcast3D.
3. If the prop is for Chapter Zero, add it to the AI tools section of its
   devlog too.

## Troubleshooting

| Message                                   | Fix                                                     |
| ----------------------------------------- | ------------------------------------------------------- |
| `retopo: triflow cannot ship in Runa`     | Redo the retopology with Instant Meshes or LATO.2.      |
| `... triangles, over the 20000 budget`    | Retopologise lower; `--max-tris` only for a hero piece. |
| `a 4096 px texture, over 2048 px`         | Export textures at 2048 or 1024.                        |
| `requires KHR_draco_mesh_compression ...` | Export without compression.                             |
| `mesh N has no POSITION min/max`          | Re-export the GLB; the file breaks the glTF rules.      |
| `the GLB has no mesh in its scene`        | Export the model itself, not an empty scene.            |
