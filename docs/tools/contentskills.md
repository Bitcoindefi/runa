# ContentSkills: notes for later use

Status: **not used yet.** Recorded on 2026-12-03 (repository at `e3e234c`) so
the team can try it later. Source: <https://github.com/blotato/contentskills>
(MIT).

## What it is

A set of agent skills and a local pipeline for social-media content: editing
short vertical videos from a raw take (cuts, transcription, captions, zooms,
effects, transitions), faceless videos from a script with a built-in local
voice, storyboards, post writing and grading, repurposing, and scheduling to
social networks through Blotato. It works with Claude Code and other agents,
and has a local dashboard.

Requirements: Node.js 22+, ffmpeg and uv. `npm run setup` downloads about
1.5 GB into `.tools/` (voice and transcription models, a headless browser and
example videos); a lite setup is about 1 GB. Scheduling through Blotato's MCP
needs a paid Blotato plan and a connected social account; without it, posts
are saved to files to paste by hand.

## How it could help Runa

Promotion, not the game itself:

- Short vertical clips from gameplay recordings for X, TikTok or YouTube
  Shorts, with captions.
- A narrated trailer or devlog video in the built-in local voice, which the
  sandbox's video tests lacked (see `video-tools.md`).
- Drafting and grading launch and devlog posts.

## Why it was not tried

Its setup downloads large models and a browser from hosts the agent sandbox
cannot reach. Run it on a team member's machine, in its own folder outside
this repository.

## Rules if it is used

- Disclose AI voices and AI-written posts where the platform or the team
  requires it, and in the pull request or devlog that uses them.
- Keep its folder, models and rendered videos out of this repository.
- Never commit Blotato API keys or social account tokens.
