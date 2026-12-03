# Scenario (scenario.com): notes for later use

Status: **not used yet.** Recorded on 2026-12-03 so the team can try it later.
Sources: <https://scenario.com>, <https://docs.scenario.com>,
<https://mcp.scenario.com/docs>.

## What it is

A creative AI platform for game teams. It generates images, video, 3D models
and audio, and can train custom models on your own art so assets stay on one
style. It is reachable from a web app (<https://app.scenario.com>), a REST API
and an MCP server.

- **REST API:** `https://api.cloud.scenario.com/v1`, Basic auth with an API key
  and secret. Generation is asynchronous: start a job, then poll
  `GET /jobs/{jobId}` for the asset ids. `?dryRun=true` on a generation request
  previews the credit cost without generating.
- **3D:** text-to-3D and image-to-3D through several providers, Tripo among
  them, via `POST /generate/custom/{modelId}`.
- **MCP server:** `https://mcp.scenario.com/mcp`, OAuth (recommended) or an API
  key. Main tools: `model_run`, `model_schema_get`, `plan_generation`, `train`,
  `upload_asset`, `asset_download`, `assets_list`, `usage`,
  `consumption_limit_get`. Extra tools are found with `scenario_tools_search`
  or by connecting with `?toolsets=full`.

## How to connect it

- claude.ai: Customize → Connectors → Add custom connector, paste
  `https://mcp.scenario.com/mcp`, sign in with OAuth. On Team or Enterprise an
  organization owner adds it once and each member connects.
- Claude Code:
  `claude mcp add --transport http --scope user scenario https://mcp.scenario.com/mcp`

It could not be tried from the agent sandbox on 2026-12-03: there is no
connector in this session and the sandbox's network proxy does not reach the
Scenario API. Downloads may hit the same block as Tripo's file host, so plan to
download generated files by hand or from a machine with normal network access.

## How it could help Runa

- **Consistent 2D art:** NPC and foe portraits, item icons, UI frames. Train a
  style model on Runa's existing art (portraits, Tripo renders) first.
- **Hyperborea and Babel look:** skyboxes (aurora, snowstorm), tileable
  textures (snow, ice, brick, bitumen) and loading screens.
- **Audio:** ambience and sound effects for the continent and the tower floors.

Keep Tripo as the source of the jam's 3D models. Scenario can run Tripo as a
provider, but the jam asks for proof of Tripo use (Tripo Studio or the Tripo
API); generating through Scenario would not be the same evidence.

## Rules if it is used

- Generation spends credits: preview cost with `dryRun` or `usage` first.
- Disclose it in the devlog's AI tools section, with what was made.
- Record the source of every generated file committed to the repository and
  check Scenario's terms for commercial use.
- Upload only art the team owns or is cleared to use.
- Never commit API keys or secrets.
