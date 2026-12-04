# Video tools: notes and a first test

Status: **tried on 2026-12-03, not wired into the game.** Three agent tools for
making and checking videos (trailers, devlogs, playtest clips), plus a note on
three.js. All three ran in the agent sandbox on a test trailer made from
Chapter Zero screenshots of the older web page.

## Cinematic Skill (`Moh4696/cinematic-skill`, MIT, tested at `bf43556`)

Makes narrated films entirely from code (Skia in Python): one camera move over
one board of photos, cards, big type and counters, each hit timed to the word
the narrator says, then synthesised sound effects, an optional score and
burned-in captions. Needs `skia-python`, `numpy`, `pillow` and ffmpeg.

**Test:** an 18.8 s draft trailer, "Runa: Beyond Chapter Zero", from four game
screenshots in the `night` look. The project source is in
[`cinematic-trailer-test/`](cinematic-trailer-test/) (`script.json`,
`scene.py`, `photos.json`); `stills.jpg` shows five probe frames. It rendered
at 1280x720 in 110 s on one worker.

- The sandbox has no text-to-speech voice, so `placeholder_tts.py` writes a
  tone burst per line just to time the film. A real voice (any TTS or a
  person) replaces it and the film re-times itself.
- Found while reviewing the draft: the opening title does not show in the
  first seconds, and the camera sits slightly off each screenshot. Both are
  scene fixes, not tool limits.
- Fit for Runa: trailers and devlog videos from gameplay screenshots and
  renders. Use new captures from the current web build, not these.

## Watch (`bradautomates/claude-video`, MIT, tested at `03ceb42`)

Turns a video file or URL into timestamped key frames and a transcript, so an
agent can review a video. Local engine: ffmpeg and yt-dlp; captions first,
optional Whisper transcription; optional Gemini engine with a key.

**Test:** ran `watch.py` on the draft trailer with the local engine
(`--detail efficient --no-whisper`): 10 key frames in seconds. Reviewing them
is how the missing title above was caught. Its `setup.py` wizard was not run:
the sandbox blocked it, and it writes a config file in the home folder.

- Fit for Runa: reviewing trailer drafts, playtest recordings and reference
  videos frame by frame. URL downloads depend on network access.
- Its README notes it does not work in Claude Chat or Cowork; use it from a
  Claude Code session.

## rea-video (`JuneYaooo/rea-video`, Apache-2.0, tested at `601e82b`)

Reverse-engineers a video shot by shot (filmed, AI-generated, 3D or coded)
and writes a report plus a layered `VIDEO.md` that agents can read, with a
remake plan. A vision model (Gemini or another) makes its calls more
accurate; without one it uses pixel statistics only.

**Test:** `rea-video decompose` on the draft trailer, without a vision model,
OCR, speech recognition or stem separation (those download models): 6 shots in
12.7 s; `rea-video-storyboard.jpg` is its storyboard. Its verdict was wrong
(it called parts of the screenshots "live action") and it said so itself:
confidence 0.38 without a vision model.

- Fit for Runa: breaking down reference trailers to learn their pacing and
  shot list. Needs a vision model key to be reliable.
- Installed in its own virtual environment; its `install_skill.sh` links the
  skill into agent folders and was not run.

## three.js (`mrdoob/three.js`, MIT)

Runa already uses it: the web page pins `three@0.186.1` from jsDelivr with
sha256 checks (`scripts/tripo-viewer.js`), and Chapter Zero adds its
`MeshoptDecoder`. npm's latest on 2026-12-03 is `0.187.0`. Upgrading means
updating the version and every pinned hash together, then checking the page.

## Rules if they are used

- Disclose AI tools and AI voices in the pull request that adds anything
  made with them, and in the AI tools section of the Chapter Zero devlog once
  that file exists (PR #57 adds `docs/chapter-zero/DEVLOG.md`).
- Credit every image in a film; game screenshots are the team's own.
- Do not commit rendered videos to the repository; publish them elsewhere and
  link them.
- Never commit API keys (Gemini, Whisper or any TTS).
