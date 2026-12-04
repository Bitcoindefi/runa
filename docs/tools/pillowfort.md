# Pillowfort (Google Labs): notes for later use

Status: **not used yet.** Recorded on 2026-12-03 so the team can try it later.
Source: <https://labs.google.com/pillowfort/about> and
<https://labs.google.com/pillowfort/help>, re-checked on 2026-12-03 together
with Google's Terms of Service.

## What it is

A Google Labs experiment for making and playing games with AI. You describe a
game in plain language, edit it visually with simple drawing tools, play it and
share it. No code is required, but the project files can be downloaded to read
or extend the code outside the app.

- Makes browser-playable 2D and 3D games. The pages do not name the engine or
  the language, or the format of the downloaded files.
- You can upload your own drawings, characters, sprites or other images. The
  pages do not mention 3D model formats such as GLB.
- Games are private by default. Sharing gives a link, but players must sign in
  with an eligible personal Google Account. Remixing is off by default.
- AI-generated visuals and audio carry invisible SynthID watermarks.

## Access limits

- Web only: no API, CLI, SDK or MCP server is mentioned, so an agent cannot
  drive it from the sandbox. Someone has to use it in a browser.
- Personal Google Account, 18 or older.
- Countries: US, India, Japan, Mexico, Nigeria, Pakistan and the Philippines.
  Argentina is not on the list; elsewhere there is a waitlist.
- Free preview with weekly and per-session generation limits that Google may
  change, queue or restrict.
- Use is governed by Google's Terms of Service and Generative AI Prohibited Use
  Policy.

## Ownership and training

- **Ownership.** Google's Terms of Service (effective 2026-07-30, "Your
  content") say that some services let you generate original content and that
  Google won't claim ownership over it
  (<https://policies.google.com/terms>). That is not a licence check: the
  output may still resemble someone else's work, so review anything before it
  goes into Runa.
- **Training.** The help page says uploaded reference images and custom images
  are always excluded from model training, whatever a training toggle is set
  to. It does not say what that toggle covers for prompts, chats or generated
  games, so keep confidential material out of them, as the page also advises.

## How it could help Runa

Good for quick prototypes, not for the shipped game:

- Sketch a mechanic before building it in Runa, for example a puzzle for one
  of the Tower of Babel floors or a crypt room, and play it in minutes.
- Download the project files and read how it solved the mechanic, then
  reimplement it in Runa's own code and tests.
- Upload Runa's own art (portraits, Tripo renders) to keep the prototype close
  to the game's look.

Not suitable for:

- Hosting Runa: players would need an eligible Google sign-in.
- Phone players: the showcase games on the about page are marked "Play on
  desktop only".
- Copying generated code or art straight into Runa without a licence check.

## Rules if it is used

- Disclose it in the pull request that adds anything based on it, and in the
  AI tools section of the Chapter Zero devlog once that file exists (PR #57
  adds `docs/chapter-zero/DEVLOG.md`).
- Do not paste generated code or assets into the repository without checking
  the terms and recording where they came from.
- Keep uploads to images the team owns or is cleared to use.
