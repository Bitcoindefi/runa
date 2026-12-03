# Pillowfort (Google Labs): notes for later use

Status: **not used yet.** Recorded on 2026-12-03 so the team can try it later.
Source: <https://labs.google.com/pillowfort/about> and
<https://labs.google.com/pillowfort/help>.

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
  Policy. The pages do not say who owns the generated output; check the terms
  before shipping anything made with it.

## How it could help Runa

Good for quick prototypes, not for the shipped game:

- Sketch a mechanic before building it in Runa, for example a puzzle for one
  of the Tower of Babel floors or a crypt room, and play it in minutes.
- Download the project files and read how it solved the mechanic, then
  reimplement it in Runa's own code and tests.
- Upload Runa's own art (portraits, Tripo renders) to keep the prototype close
  to the game's look.

Not suitable for:

- The jam's playable link: players would need an eligible Google sign-in.
- Replacing Runa code or Tripo models: generated code and art would need a
  licence check, and Tripo must stay the source of the jam's 3D models.

## Rules if it is used

- Disclose it in the devlog's AI tools section, with what it was used for.
- Do not paste generated code or assets into the repository without checking
  the terms and recording where they came from.
- Keep uploads to images the team owns or is cleared to use.
