# Scenario (scenario.com): notes for later use

Status: **not used yet.** Recorded on 2026-12-03 so the team can try it later.
Facts re-checked on 2026-12-03 against the official sources:

- Terms and Conditions v2.1.1, last updated 2026-07-16:
  <https://scenario.com/terms-and-conditions>
- Plans and API credits: <https://help.scenario.com/en/articles/pricing-plans/>
  and <https://help.scenario.com/en/articles/api-usage-and-credits-creative-units/>
- API docs and OpenAPI spec: <https://docs.scenario.com>
- MCP server docs: <https://mcp.scenario.com/docs>
- Tripo on Scenario:
  <https://help.scenario.com/articles/4692888910-tripo-family-the-complete-guide>

Prices, plans and terms change; read them again before paying or shipping.

## What it is

A creative AI platform for game teams. It generates images, video, 3D models
and audio, and can train custom models on your own art so assets stay on one
style. It is reachable from a web app (<https://app.scenario.com>), a REST API
and an MCP server.

## Ownership, training and third-party models

- **You own what you generate (terms 4.3).** Scenario assigns you its rights in
  your Generated Assets, and you may use, sell and license them, commercially
  included, with no fee beyond your plan. API outputs may be used commercially
  within the scope of your plan (7.4). Section 4.5 adds that outputs are not
  guaranteed unique or copyrightable, and that infringement checks are on you.
- **Free plan outputs are not for commercial use (pricing page).** The pricing
  article says Free plan outputs are for personal and evaluation use only, and
  that upgrading does not extend commercial rights back to assets made on
  Free: they have to be regenerated on a paid plan. Anything meant for Runa
  should therefore be generated on a paid plan from the start.
- **Your content may train their models (terms 4.6).** On self-serve plans
  (Free, Starter, Pro, Max) Scenario may use your content and de-identified
  usage data to operate, secure and improve the Services and its AI models.
  The terms describe no opt-out. The promise not to train, fine-tune, evaluate
  or benchmark on your content, prompts, Generated Assets or Custom Models
  exists only under an Enterprise MSA and DPA.
- **Each third-party model has its own terms (9.1 to 9.3).** Many models on
  Scenario come from outside providers (Tripo, Flux and others). How a provider
  handles your inputs depends on the model, and its usage policy applies to
  you as well. Only Enterprise workspaces can be restricted to "Enterprise
  Ready" models whose providers are bound not to retain or train on inputs.

**Why it matters for Runa.** Training a style model means uploading Runa's own
art (portraits, NPC art, Tripo renders) as the dataset. On a self-serve plan
that dataset, the prompts and the trained model itself may be used to improve
Scenario's models, and a third-party base model may add its own rules. Upload
only art the team is happy to share on those terms, check the licence of the
base model before training, and treat Enterprise as the only way to keep the
dataset out of training.

## API, credits and the MCP server

- **Paid plan required.** The API works on every paid plan from Starter up.
  The Free plan cannot use it, and API keys stop working if the organization
  moves back to Free. Custom model training is also a paid feature (listed
  under Pro on the pricing page).
- **One credit pool.** The plan's Compute Units (CU) are shared by the web app
  and the API; there is no separate API allowance. An image costs roughly 2
  to 15 CU depending on the model (FLUX 2 Dev from about 3 CU), while training
  a model costs from a few hundred to several thousand CU depending on the
  base model, dataset size and epochs.
- **REST API:** `https://api.cloud.scenario.com/v1`, Basic auth with an API key
  and secret. Generation is asynchronous: start a job, then poll
  `GET /jobs/{jobId}` for the asset ids.
- **Cost preview with `dryRun`, only where supported.** `?dryRun=true` returns
  the CU cost without spending it, but only on the operations that declare the
  parameter: in the OpenAPI spec that is 39 of 200 operations, among them
  `POST /generate/custom/{modelId}` and `PUT /models/{modelId}/train`. Check
  the operation's parameters before relying on it.
- **`usage` is not a preview.** The MCP `usage` tool and `GET /usages` report
  what was already consumed (CU, assets generated) over a time range. Use them
  to watch spending, not to price a job in advance.
- **MCP server:** `https://mcp.scenario.com/mcp`. It needs a Scenario account;
  generating through it spends the same CU, so in practice it needs a paid
  plan too. Auth is OAuth (recommended, each person signs in with their own
  account) or an API key and secret sent as a Basic `Authorization` header.

### MCP tools

Default tools, listed on connect:

- Discovery: `teams_list`, `projects_list`, `search`, `recommend`, `skill_get`
- Generation: `model_schema_get`, `model_run`, `prompt_spark`
- Assets: `upload_asset`, `upload_asset_complete`, `asset_get`,
  `asset_download`, `asset_display`
- Models and workflows: `models_list`, `workflows_list`, `workflow_get`,
  `workflow_run`
- Jobs: `job_get`, `jobs_wait`, `jobs_list`, `job_cancel`
- Other: `memory_recall`, `usage`, `diagnostics_run`, `feedback_request`,
  `feedback_submit`
- Catalog access: `scenario_tools_search`, `scenario_tools_list`,
  `scenario_tool_execute_read`, `scenario_tool_execute_write`,
  `scenario_tool_execute_delete`

Catalog tools are hidden to keep the agent's context small. Find them with
`scenario_tools_search` and run them through `scenario_tool_execute_*`, or
connect to `https://mcp.scenario.com/mcp?toolsets=full` to list every tool at
once.

## How to connect it

- **claude.ai, Free, Pro or Max:** Customize > Connectors > Add > Add custom
  connector, paste `https://mcp.scenario.com/mcp`, then finish the OAuth
  sign-in in the browser.
- **claude.ai, Team or Enterprise:** an owner (on Enterprise, also a custom
  role with library management access) goes to Organization settings >
  Connectors > Add > Custom > Web, enters a name and
  `https://mcp.scenario.com/mcp`, and leaves auth to OAuth. Each member then
  opens Customize > Connectors, clicks Connect on the Scenario connector and
  signs in with their own Scenario account. Never set a fixed API key header
  on an organization connector: every member would use the same credential
  and spend the same account's credits.
- **Claude Code:**
  `claude mcp add --transport http --scope user scenario https://mcp.scenario.com/mcp`

It could not be tried from the agent sandbox on 2026-12-03: there is no
connector in this session and the sandbox's network proxy does not reach the
Scenario API. Downloads may hit the same block as Tripo's file host, so plan to
download generated files by hand or from a machine with normal network access.

## Use for Runa

- **Tripo through Scenario.** The Tripo API credits are spent, and Scenario
  offers the Tripo family as models: text-to-3D (Tripo P2 Text to 3D,
  preview), image-to-3D (Tripo 3.1 with Multi View, plus P1, P2 and 3.0; Tripo
  2.5 stopped working on 2026-12-01) and auto rigging (Tripo Rigging 1.0
  [Biped] for humanoids such as Runa's characters; Tripo Rigging 2.5 is for
  quadrupeds and other non-biped bodies). Only the P2 models are marked
  preview. That would let us keep making GLBs for the 3D page from scripts or
  the MCP, paid from the Scenario plan. Tripo's usage policies still apply to
  what they generate (terms 9.2).
- **Consistent portraits and icons:** NPC and foe portraits, item icons and UI
  frames from one style model, so new art matches the old.
- **Skyboxes and textures for the 3D maps:** sky domes (aurora, snowstorm),
  tileable textures (snow, ice, brick, bitumen) and loading screens.
- **Ambience:** background loops and sound effects for the continent and the
  tower floors.

Risks to weigh first:

- **Cost.** One CU pool for everything; 3D, video and training are the
  expensive parts, and a single training run can take thousands of CU. Price
  each job with `dryRun` where the operation supports it, set a consumption
  limit, and watch `usage`.
- **Training.** On a self-serve plan the style model's dataset and the model
  itself may be used to improve Scenario's models (4.6). Decide which art the
  team is willing to upload before training anything.

## Rules if it is used

- Generation spends credits: price jobs with `dryRun` where supported, and
  track spending with `usage`.
- Disclose it in the pull request that adds anything made with it, and in the
  AI tools section of the Chapter Zero devlog once that file exists (PR #57
  adds `docs/chapter-zero/DEVLOG.md`).
- Record the source (model, provider and date) of every generated file
  committed to the repository, and check both Scenario's terms and the model
  provider's terms for commercial use.
- Upload only art the team owns or is cleared to use, knowing it may be used
  for training on a self-serve plan.
- Never commit API keys or secrets.
