# 01 — Architecture and frozen contracts

Status: **FROZEN CONTRACT** for `3d-control-plane` v1. Backend and frontend builders
implement against this file. Any change requires a new `api_version` or an explicit
addendum entry in §16.

Citation keys used across all specs:

| Key | Source |
| --- | --- |
| `[VF §n]` | `docs/verified-geomeshy-facts.md`, section `n` (authoritative for GeoMeshy) |
| `[CAP]` | `docs/geomeshy-capabilities.json` (frozen capability schema, `schema_version 1.0.0`) |
| `[IDX]` | `docs/geomeshy-md-index.md` |
| `[HELP]` | `docs/cli-captures/cli/help.txt` (captured `geomeshy --help`) |
| `[PROBES]` | `docs/cli-captures/cli/probes.txt` (first pass; its report-keys JSON is truncated at line 83 — use `[SMOKE]`/`[BAD]` for the full report shape) and `docs/cli-captures/probes.txt` (complete second pass: `build`/`look` stdout, `compare`/`uv` JSON, `tools` JSON keys, MCP handshake, exit codes). The frozen `[CAP] generated_from.captures.probes` should point at the complete file in the next `schema_version`. |
| `[SMOKE]` / `[BAD]` | `docs/cli-captures/cli/smoke/robot.json` / `bad-out/bad.json` |
| `[TOOLS]` | `docs/cli-captures/cli/tools-all.json`, `tools-bake.json` |
| `[ENVLOG]` | `docs/environment-log.md` |
| `[OC-SCHEMA]` | `https://opencode.ai/config.json` (OpenCode V2 config JSON Schema, fetched 2026-12-26) |
| `[OC-PERMS]` / `[OC-MCP]` | `https://opencode.ai/docs/permissions/` / `https://opencode.ai/docs/mcp-servers/` |

Rule for both builders: **the frontend renders controls only from `[CAP]`; the backend
builds argv only from validated `[CAP]` fields.** No hard-coded parameter lists, no
free-form flag strings.

## 1. Scope

In scope: local web dashboard + control plane that drives GeoMeshy today and other
3D tools later; deterministic subprocess harness; file browser + previewers; LLM
drafting/diagnosis harness; pluggable System 1 decision adapter; MCP/skills registry
with OpenCode V2 export.

Out of scope for v1: multi-user accounts, remote hosting, GPU rendering, Blender
execution (registered as a disabled placeholder only), any image-to-3D claim for core
GeoMeshy `[VF §6]`, telemetry, cloud sync.

## 2. Stack decision

| Layer | Choice | Why (this machine) |
| --- | --- | --- |
| Language | TypeScript 5.x, Node ≥ 20 | Node is the only runtime present on **both** hosts (Linux v24.24.0, Windows v26.15.1) `[ENVLOG]`; no Rust on Windows, so a Rust server is out. |
| HTTP server | **Hono** + `@hono/node-server` | Web-standard `Request`/`Response`, streaming SSE helper, no plugin tree, tiny dependency surface. Fastify is the accepted alternative if a builder needs its schema/validation ecosystem; the frozen API surface below is framework-neutral. |
| Frontend | Vite + React 18 + TypeScript + Tailwind CSS | Fast local build, no SSR need (single-user localhost), Tailwind keeps a dark developer UI cheap. |
| 3D preview | `three` (npm, bundled) + `GLTFLoader`/`OBJLoader`/`STLLoader` + `OrbitControls` | GeoMeshy's own HTML viewer loads Three.js from a CDN and renders nothing offline `[VF §8]`; bundling three locally is the only way to preview meshes offline. |
| State/persistence | JSON files under an app-owned data dir (no database) | Single process, single user; jobs/registry/secrets are small and inspectable. No native addons. |
| Validation | Hand-written validators driven by `[CAP]` + a frozen constraint table (§10) | A JSON-Schema library cannot express GeoMeshy's cross-field rules; the constraint table is explicit and testable. |
| JSONC editing | `jsonc-parser` (`parse` + `modify` + `applyEdits`) | Export must preserve comments/formatting in an existing `opencode.jsonc`; never reserialize the whole file. |
| Test | `vitest` (unit/integration), Playwright + Chromium (UI smoke, Linux only) | Playwright + Chromium are installed and launch-verified on the Linux box (`npx playwright install chromium` → chromium-1260 + headless shell + ffmpeg; `pw-check` passed) `[ENVLOG]`. |
| Process spawn | `node:child_process.spawn` with `shell: false` | Argv arrays only; no shell, no string interpolation `[VF §1]` grammar is `--name value` pairs. |

Rejected: Rust/Axum (no Windows toolchain), Next.js (SSR + bundler weight for a
localhost tool), tRPC (contract must be plain HTTP for the frozen spec), Electron/Tauri
(a browser tab is enough), any hosted/telemetry SDK.

Non-negotiables: zero telemetry, no outbound network request unless the user
explicitly triggers one (image URL fetch, LLM call, System 1 call, MCP remote test),
`127.0.0.1` bind by default, dark developer UI, no GPU assumptions.

## 3. Runtime, ports, hosts

| Item | Value |
| --- | --- |
| Process | One Node process: API + SSE + static SPA (production) |
| Default host | `127.0.0.1` (`CONTROL_PLANE_HOST`) |
| Default port | `4317` (`CONTROL_PLANE_PORT`) |
| Dev | API on `4317`; Vite dev server on `5173` proxying `/api` → `http://127.0.0.1:4317` |
| Production | `npm run build` then `node server/dist/index.js` serves `web/dist` from the same port |
| Non-loopback | Startup requires `CONTROL_PLANE_HOST=127.0.0.1`. `CONTROL_PLANE_TOKEN` does not enable a different bind address. |
| Timeouts | Per-route request timeouts (§12.1): 30 s for ordinary non-SSE JSON routes; `POST /api/llm/draft`, `/critique`, `/diagnose` use the LLM provider timeout (120 s default, 300 s cap); `POST /api/diagnostics/run` allows 60 s for sequential health re-probes. SSE streams are long-lived with a 15 s `ping`. |
| Body limits | JSON ≤ 2 MiB; text write ≤ 1 MiB; upload ≤ 64 MiB per file (`CONTROL_PLANE_UPLOAD_MAX_BYTES`). |

## 4. Directory layout and ownership

```
3d-control-plane/
  server/      backend-builder   Hono app: adapters, runner, files, llm, system1, mcp, security
  web/         frontend-builder  Vite + React + TS + Tailwind + three
  shared/      orchestrator      frozen contract types only — `shared/contract.ts` mirrors §8 (no runtime logic, no deps)
  config/      spec-architect    .env.example, defaults, protected-paths
  docs/        spec-architect    frozen inputs (capabilities JSON, md index, verified facts, captures)
  specs/       spec-architect    this contract set
  kanban/      spec-architect    board.json (+ KANBAN.md at repo root)
  reviews/     orchestrator      read-only reviewer's findings are persisted here by the orchestrator
  tests/       qa-tester         unit, integration, security, ui-smoke
  tools/       (frozen)          capabilities generator; nobody modifies it
  .3dcp/       runtime, gitignored  app-owned state (see §15)
```

Ownership rule: a subagent writes only inside its own directory. `docs/`, `specs/`,
`kanban/`, `KANBAN.md`, `config/` belong to `spec-architect`; `config/.env.example`
is delivered by GM-092 (spec-architect) only — the backend scaffold consumes it, it
does not create it. `shared/contract.ts` is **orchestrator-owned**: it is the single
frozen type surface mirroring §8, imported by both builders; a builder that needs a
type change reports it to the orchestrator instead of editing the file or adding a
parallel `shared/src/api.ts`. `reviews/` is written by the **orchestrator**, which
persists the read-only `code-reviewer`'s findings there (the reviewer agent cannot
write). The one exception to "own directory only" is remediation work: GM-080
(backend), GM-081 (frontend) and GM-082 (specs/export) may edit the directories
named by the findings they remediate (`tests/`, `server/src/mcp/`, `specs/`,
`config/`). Nothing in this project ever writes to the GeoMeshy clone
(`C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\GeoMeshy`, and
`~/projects/geomeshy-src` on Linux) — see §11 protected paths.

## 5. Frozen conventions

- Base path `/api`. All payloads `application/json; charset=utf-8` except SSE
  (`text/event-stream`) and raw file bytes.
- IDs: prefixed ULIDs — `job_`, `root_`, `img_`, `ses_`, `srv_`, `skl_`, `tle_`, `req_`.
- Times: ISO-8601 UTC (`2026-12-26T12:00:00.000Z`); durations in integer `*_ms`.
- Every non-2xx response uses the error envelope:

```json
{ "error": { "code": "unknown_parameter", "message": "…", "details": {}, "request_id": "req_01J…" } }
```

- Frozen `error.code` set (33 codes; mirrors `ERROR_CODES` in `shared/contract.ts`):
  `bad_request`, `validation_failed`, `unknown_command`, `unknown_parameter`,
  `invalid_value`, `missing_positional`, `too_many_positionals`, `not_found`,
  `conflict`, `no_writable_root`, `root_not_writable`, `protected_path`, `path_outside_root`,
  `symlink_escape`, `root_not_found`, `unsupported_media_type`, `payload_too_large`,
  `tool_unavailable`, `tool_disabled`, `invalid_capabilities`, `job_not_found`,
  `job_terminal`, `timeout`, `cancelled`, `spawn_failed`, `runner_error`,
  `ssrf_blocked`, `untrusted_script_confirmation_required`, `secret_missing`,
  `llm_unconfigured`, `system1_unconfigured`, `export_blocked`, `internal_error`.
- Lists: `{ "items": [ … ], "next_cursor": "opaque|null" }`; cursor is opaque and
  stable for the same query.
- Mutating requests require an `Origin` header equal to an allowed origin
  (`http://127.0.0.1:<port>` or `http://localhost:<port>`; in dev mode only,
  `CONTROL_PLANE_DEV=1`, the Vite origins `http://localhost:5173` /
  `http://127.0.0.1:5173` are also allowed). Content type depends on the route:
  JSON-body mutations require `Content-Type: application/json`; the two upload
  routes (`POST /api/files/upload`, `POST /api/images/upload`) require
  `Content-Type: multipart/form-data`. A missing or foreign `Origin` → `403
  bad_request` with `details.reason = "origin"` (`specs/07` §1).
- `ETag`/`If-None-Match` on capabilities and capabilities-section responses
  (`304 Not Modified`).

## 6. Tool Adapter interface and registry

### 6.1 Adapter contract

Every tool the control plane can drive is a `ToolAdapter`. The registry holds built-in
adapters plus user-registered manifests persisted in `.3dcp/registry/tools.json`.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | string, `^[a-z0-9][a-z0-9-]{1,31}$` | yes | Stable slug; used in URLs and in argv provenance. |
| `displayName` | string | yes | UI label. |
| `summary` | string | no | One line for the tool tab. |
| `capabilities` | `{kind:"file",path}` \| `{kind:"url",url,sha256?}` \| `{kind:"inline",json}` \| `null` | yes | Capability schema source. `null` = placeholder adapter (UI shows a setup card, no controls). |
| `binary` | `{name?,path?,argsPrefix?:string[],versionArgv?:string[]}` | yes | How the executable is found. `name` = PATH lookup, `path` = absolute. `argsPrefix` is prepended to every argv (e.g. `["run","--"]` for a package runner). |
| `health` | `{argv:string[],expectExitCodes:number[],timeoutMs:number,versionRegex?:string}` | yes | Health probe. Default `argv = ["--version"]`, `expectExitCodes = [0]`, `timeoutMs = 15000`. |
| `outputRoots` | `{path:string,writable:boolean,label?:string}[]` | yes | Default roots proposed at first run; each must pass §11 checks. |
| `preview` | subset of `["glb","obj","stl","png","gif","html","json","geo","rhai"]` | yes | Previewers the tool's outputs can use. |
| `imageRoutes` | `ImageRouteSpec[]` (§6.4) | yes | Which of A/B/C exist and how availability is detected. |
| `mcp` | `{type:"local",command:string[],cwd?,environment?,protocol?,disabled?,codemode?,pool?,timeout?}` \| `null` | yes | Pre-registered MCP entry (see `specs/05`). |
| `timeouts` | `Record<command, number>` | yes | Per-command hard timeouts in ms (§12). |
| `env` | `{passThrough:string[],inject?:Record<string,string>}` | yes | Child env allowlist. Never includes LLM/System 1 secrets. |
| `setupStates` | `SetupState[]` | yes | `{id,ok,severity,message,remedy,docsRef}` entries used by `/api/diagnostics`. |
| `state` | `"ready" \| "degraded" \| "unavailable" \| "disabled"` | derived | See §6.3. |

### 6.2 Registry behaviour

- `GET /api/tools` returns every adapter with its derived `state`, resolved binary,
  last health result, output roots and preview support.
- Built-in adapters cannot be deleted; they can be disabled (`PATCH` with
  `{"enabled": false}` → `state: "disabled"`), which makes all job creation for that
  tool return `409 tool_disabled`.
- User adapters register through `POST /api/tools` (§6.5) and start `disabled` until
  their first successful health check.
- Registry writes are atomic (write temp + rename) and validated on load; a corrupt
  registry file yields `state: "unavailable"` with a setup state, never a crash.

### 6.3 Adapter states

| State | Condition | UI |
| --- | --- | --- |
| `ready` | Binary resolved **and** last health check ok **and** capabilities loaded | Full UI |
| `degraded` | Binary + health ok but a feature dependency is missing (e.g. `beauty` browser) or capabilities partially loadable | Full UI with a warning banner and per-command notes |
| `unavailable` | Binary not found / health check failed / capabilities missing | Setup card with remedy; job creation returns `409 tool_unavailable` |
| `disabled` | Explicitly disabled by the user, or a placeholder adapter | Card says disabled; job creation returns `409 tool_disabled` |

### 6.4 Image routes (per adapter)

| Field | Meaning |
| --- | --- |
| `id` | `"A"` (experimental Python pipeline), `"B"` (LLM visual reference), `"C"` (future adapter) |
| `label`, `description` | UI copy; must state that core GeoMeshy has no image-to-3D path `[VF §6]` |
| `availability` | `{kind:"env",vars:string[]}` \| `{kind:"probe",argv:string[],expectExitCodes:number[]}` \| `{kind:"always",available:false}` |
| `available` | derived boolean |
| `reason` | Human-readable reason when unavailable (e.g. "no Python venv configured") |
| `requirements` | `string[]` setup steps |
| `run` | route A only: `{pipeline:"neural-lab"\|"sf3d-cpu", argvTemplate, timeoutMs}` — see `specs/02` §7 and `specs/07` §6 |

### 6.5 `+ Add Tool` registration flow

A new adapter must provide **all** of: `id`, `displayName`, `capabilities`, `binary`,
`health`, `outputRoots`, `preview`, `imageRoutes`, `mcp` (may be `null`), `timeouts`,
`env`. Validation on `POST /api/tools`:

1. `id` unique, slug-valid, not a reserved word.
2. `capabilities`: file must exist and be readable JSON, or URL must be `https://`
   (fetched once, cached under `.3dcp/cache/capabilities/`, sha256 pinned when
   supplied; the URL fetch obeys the outbound rules of `specs/07` §5). The document
   must satisfy the capabilities shape (§7.2) — required top-level keys
   `schema_version`, `tool`, `tiers`, `commands`; each command needs `id`, `command`,
   `positionals`, `parameters`; each parameter needs the twelve required fields from
   `[CAP]` (`id`, `command`, `flag_or_var`, `type`, `default`,
   `allowed_values_or_range`, `required`, `category`, `accepts_image_input`,
   `source_md_files`, `mode_tier`, `tooltip{5 fields}`). Field validation: every
   `commands[].command` matches `^[a-z][a-z0-9-]*$`; every `parameters[].flag_or_var`
   matches `^--[a-z][a-z0-9-]*$` (or a documented env-var name for `environment`);
   every `type` is one of the §10.2 validator types; every `positionals` block has
   `min ≥ 0` and (`max` is `null` or `min ≤ max`). Failure → `422 invalid_capabilities`
   with `details.violations[]`.
3. `binary`: exactly one of `name`/`path`; `path` must be absolute, exist and be
   executable (checked by the health probe, not by stat alone). The resolved
   executable's basename must not be a shell/interpreter (`sh`, `bash`, `dash`, `cmd`,
   `powershell`, `pwsh`, `wsh`, `cscript`, case-insensitive, with or without `.exe`) —
   otherwise `argsPrefix: ["-c", …]` would yield a shell despite `shell: false`.
   `argsPrefix` may only contain literal argv tokens (no shell metacharacters, no
   `--help`/`-h`).
4. `health.argv` must be a non-empty array of strings; no element may be `--help`/`-h`
   or a shell/interpreter token. The health probe runs (a) once at registration/enable,
   (b) on demand via `POST /api/tools/:toolId/health`, and (c) during
   `POST /api/diagnostics/run` — never on a timer.
5. `outputRoots`: each path must be absolute, exist, pass realpath containment, and not
   be protected (§11). `writable` defaults to `false`.
6. `preview` and `imageRoutes` must be subsets of the known enums. For every
   `imageRoutes[].availability.probe.argv` and `imageRoutes[].run.argvTemplate`:
   element 0 must be the adapter's resolved binary or the configured
   `NEURAL_LAB_PYTHON`/`SF3D_PYTHON` (route A only); every other element must be a
   literal token or a placeholder from the closed set `{image}`, `{out}`,
   `{workspace}`, `{pipeline}`; no element may be `--help`/`-h` or an interpreter.
   Placeholders are substituted at spawn time and validated against §10.
7. `env.passThrough` must be a subset of the server's allowlist
   (`PATH`,`HOME`,`USERPROFILE`,`TMPDIR`,`TEMP`,`TMP`,`LANG`,`LC_ALL`,`SYSTEMROOT`,
   `COMSPEC`, plus adapter-declared tool vars such as `GEOMESHY_BROWSER`,
   `MESHCRAFT_BROWSER`). Anything else → `422 validation_failed`.
8. Adapter is stored `disabled`; the response includes the initial
   `state: "unavailable"` and the setup states. The user enables it after a green
   health check.

Never accepted: a schema that claims `tool.core_accepts_image_input: true` for an
adapter that also declares itself GeoMeshy — the boundary flag stays `false` `[VF §6]`.

### 6.6 Built-in adapters

| id | State at first run | Notes |
| --- | --- | --- |
| `geomeshy` | `ready` if the binary resolves, else `unavailable` | Capabilities = `docs/geomeshy-capabilities.json`. Commands/`argv` per §10. MCP entry pre-registered (§6.7). |
| `blender-mcp` | `disabled` (placeholder) | `capabilities: null`. Documents the future setup contract: requires a local Blender install plus a Blender MCP bridge command; `preview: ["glb"]`; `outputRoots: []`; `imageRoutes: []`; `mcp: {type:"local", command:["blender-mcp"], disabled:true}`. Job creation returns `409 tool_disabled`. Blender is not installed on either host and there is no GPU `[ENVLOG]` — activation is out of scope for v1 and every field above is `UNVERIFIED` until a real bridge exists (verify: install Blender + bridge, point `binary` at it, run `POST /api/tools/blender-mcp/health`). |

### 6.7 GeoMeshy MCP entry (pre-registered)

`{ "id": "srv_geomeshy", "name": "geomeshy", "type": "local", "command": ["<resolved geomeshy>", "mcp", "--workspace", "<workspace root>"], "protocol": "legacy", "disabled": true, "codemode": true }`.

`protocol: "legacy"` because GeoMeshy speaks MCP `2025-06-18` `[VF §4]` and OpenCode's
`legacy` mode speaks revisions up to `2025-11-25`, whereas `auto` probes for
`2026-07-28` and "probing an older local server adds a short-lived extra process and
can wait up to the startup timeout" `[OC-MCP]`. The entry ships `disabled: true`; the
user enables it explicitly. `--allow-build` is **not** added by default: without it the
server exposes exactly four read-only tools `[VF §4]`.

## 7. Capabilities contract (frozen)

### 7.1 Serving rules

- `GET /api/tools/:toolId/capabilities` returns the document for that adapter.
- `?sections=a,b,c` returns only those top-level keys plus a `meta` block; allowed
  section names are exactly the top-level keys of `[CAP]` — all 14, and a test asserts
  every top-level key of the served document is an accepted section (`specs/07` §10.1):
  `schema_version`, `generated_by`, `generated_from`, `tool`, `tiers`, `commands`,
  `environment`, `model`, `geo_language`, `script_api`, `glossary`,
  `gltf_html_safety`, `limits`, `help_text_sha_hint`.
- `?command=<id>` (only with `sections=commands`) filters `commands` to one entry.
- The full document is 4,014,663 bytes; the frontend **must** use sectioned fetches
  (`tiers,tool,commands,glossary,limits` on boot, `script_api` lazily) and must never
  fetch the whole document.
- Response headers: `ETag: "<sha256>"`, `Cache-Control: no-cache`,
  `Content-Encoding: gzip` when the client accepts it.
- The server never mutates the file; it reads `docs/geomeshy-capabilities.json` read-only
  and caches it in memory with an mtime check.

### 7.2 Shape the UI may rely on

| Key | Type | Notes |
| --- | --- | --- |
| `schema_version` | string | `"1.0.0"` |
| `generated_by` | string | the frozen generator (`tools/build-capabilities.mjs`) |
| `generated_from` | object | `{geomeshy_commit, geomeshy_version, msrv, captures{help,api,tools,probes}, facts, repo_docs_used_for_snippets}` |
| `tool` | object | `{id,name,binary,summary,invocation,core_accepts_image_input,image_boundary_note}` |
| `tiers` | object | `fast`/`balanced` each `{description,commands[],parameters[]}`; `advanced` `{description,commands[],parameter_count}`. `parameters[]` are **deltas**: a control is visible at tier *T* when `rank(param.mode_tier) <= rank(T)`. |
| `commands` | array (18) | `{id,command,title,summary,positionals{min,max,kind},mode_tier,accepts_image_input,image_input_note,outputs[],notes[],source_code,parameters[]}` |
| `commands[].parameters` | array (100 total) | `{id,command,flag_or_var,kind:"value"\|"switch",repeatable,type,default,allowed_values_or_range,required,category,accepts_image_input,source_md_files,source_code,mode_tier,tooltip{…},tooltip_quality}` |
| `environment` | array (1) | `GEOMESHY_BROWSER`, `mode_tier: "advanced"` |
| `model` | object | `required_functions` (1), `optional_functions` (6), `constants` (9), plus `metadata_read_rule`, `import_rule`, `vary_rule` |
| `geo_language` | object | `statements[]`, `shapes{}`, `part_line`, `limits{}`, sources |
| `script_api` | object | `preamble[]`, `category_count` (24), `function_count` (403), `option_count` (1723), `categories[]`, `note`, `functions[]`, `options[]` |
| `glossary` | array (56) | `{id,term,aliases[],short_definition,plain_english,notes}` |
| `gltf_html_safety` | object | `geomeshy_html_viewer` — CDN warning text source |
| `limits` | object | 16 numeric/string limits (time limits — including `model_load_time_limit_applies_to`, the list of commands the 900 s limit covers — UV/bake bounds, MCP protocol, stack) |
| `help_text_sha_hint` | number | despite the name, **not** a hash: the character length of the captured HELP text at generation time (`3376`); a staleness canary for `docs/cli-captures/cli/help.txt` |

Counts the backend must assert at startup and the QA suite must assert in tests:
18 commands, 100 CLI parameters (15 fast / 44 balanced / 41 advanced), 1 environment
entry, 9 model constants, 7 model functions (1 required + 6 optional), 403 script
functions, 1723 script options, 56 glossary terms, 2243 parameter-like objects in
total, `tiers.advanced.parameter_count === 2167`.

## 8. Frozen API surface (v1)

### 8.1 Meta and diagnostics

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/health` | – | `{ok:true, app_version, uptime_ms, tools:[{id,state}]}` |
| GET | `/api/meta` | – | `{app_version, api_version:"1", platform:{os,node}, capabilities:{tool_id,schema_version,etag,sha256,bytes}}` |
| GET | `/api/diagnostics` | – | `{checked_at, items:[{id,ok,severity:"error"\|"warn"\|"info",message,remedy,docs_ref}]}` |
| POST | `/api/diagnostics/run` | `{}` | same as GET, forces a re-probe (binary, browser, roots, LLM, System 1, Playwright) |

### 8.2 Tools and capabilities

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/tools` | – | `{items:[ToolSummary]}` |
| GET | `/api/tools/:toolId` | – | `ToolSummary` |
| POST | `/api/tools` | `ToolManifest` (§6.5) | `201 ToolSummary` |
| PATCH | `/api/tools/:toolId` | `{enabled?,binary?,outputRoots?,timeouts?,env?,imageRoutes?}` | `ToolSummary` |
| DELETE | `/api/tools/:toolId` | – | `204` (built-ins → `409 conflict`) |
| POST | `/api/tools/:toolId/health` | `{}` | `{tool_id,ok,checked_at,duration_ms,exit_code,stdout,stderr,version,detail}` |
| GET | `/api/tools/:toolId/capabilities` | `?sections=&command=` | capabilities document or section subset + `meta{schema_version,etag,omitted[]}` |

`ToolSummary`:

```json
{
  "id": "geomeshy", "display_name": "GeoMeshy", "state": "ready", "enabled": true,
  "summary": "…",
  "binary": { "configured": "geomeshy", "resolved_path": "/home/dev/…/geomeshy", "resolved_from": "env|path|config", "version": "geomeshy 0.1.0" },
  "health": { "ok": true, "checked_at": "…", "duration_ms": 12, "detail": "exit 0" },
  "capabilities": { "kind": "file", "path": "docs/geomeshy-capabilities.json", "etag": "…", "schema_version": "1.0.0" },
  "output_roots": [ { "root_id": "root_…", "path": "…", "writable": true, "label": "…" } ],
  "preview": ["glb","obj","stl","png","gif","html","json","geo","rhai"],
  "image_routes": [ { "id": "A", "label": "…", "available": false, "reason": "…", "requirements": ["…"] } ],
  "mcp": { "server_id": "srv_geomeshy", "disabled": true },
  "setup_states": [ { "id": "beauty-browser", "ok": false, "severity": "warn", "message": "…", "remedy": "…", "docs_ref": "specs/01-architecture.md#13" } ]
}
```

### 8.3 Jobs (deterministic harness)

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| POST | `/api/tools/:toolId/argv-preview` | `JobRequest` | `{argv:string[], display:string, warnings:string[], resolved:{positionals:[{root_id,rel,path}], out:{path,kind:"dir"\|"file"\|"none"}, params:{id:{value,source}}}, rejected?:{code,message,details}}` — no side effects, no spawn |
| POST | `/api/tools/:toolId/jobs` | `JobRequest` | `201 Job` |
| GET | `/api/jobs` | `?tool_id=&state=&since=&limit=&cursor=` | `{items:[Job], next_cursor}` |
| GET | `/api/jobs/:jobId` | – | `Job` |
| GET | `/api/jobs/:jobId/events` | `?after_seq=` | SSE (§9) |
| GET | `/api/jobs/:jobId/log` | `?stream=stdout\|stderr\|combined&after_seq=&limit=` | `{items:[{seq,stream,t_ms,line,truncated}], next_after_seq}` |
| POST | `/api/jobs/:jobId/cancel` | `{}` | `202 {id,state:"cancelling"}`; `409 job_terminal` if already terminal |
| DELETE | `/api/jobs/:jobId` | – | `204` (terminal jobs only; deletes record + logs, never artifacts) |
| GET | `/api/jobs/:jobId/artifacts` | – | `{items:[Artifact]}` |

`JobRequest`:

```json
{
  "command": "build",
  "positionals": [ { "kind": "file", "root_id": "root_…", "rel": "robot_arm/robot.geo" } ],
  "params": { "build.out": { "value": "outputs/robot" } },
  "timeout_ms": 960000,
  "cwd_root_id": "root_…",
  "confirm_untrusted": false
}
```

Rules:
- `params` keys are **parameter ids** from `[CAP]` (`"<command>.<flag>"`), never flag
  strings. Unknown id → `400 unknown_parameter`. Value for a `repeatable` parameter is
  an array; value for a `switch` parameter is `true` (absent/`false` = flag omitted).
- `positionals` are a **typed union** matching `JobPositional` in `shared/contract.ts`:
  `{kind:"file", root_id, rel}` | `{kind:"dir", root_id, rel}` | `{kind:"text", value}` |
  `{kind:"choice", value}`. `file`/`dir` are root-relative refs (never raw paths) the
  server resolves and canonicalizes (§11) into absolute argv paths; `text` is free text
  (an `eval` Rhai expression, an `api` filter, `run` evidence); `choice` is one of a
  command's fixed tokens (the `run` subcommand). Per-command positional slots and their
  kinds come from `[CAP] commands[].positionals` (frozen table below); a positional of
  the wrong kind for its slot → `422 validation_failed`.
- Positional count must satisfy `commands[].positionals.min/max`; `max: null` means
  unbounded. `too_many_positionals` / `missing_positional` otherwise.
- `params` values are validated by §10 before argv construction; any violation →
  `422 validation_failed` with `details.violations[{param_id,code,message}]`.
- `timeout_ms` may only lower the per-command default; values above the hard cap are
  clamped and reported in `warnings`.
- `confirm_untrusted` is governed **exclusively** by the normative matrix in `specs/07`
  §4 (file origins `app-written` / `uploaded` / `llm-drafted` / `pre-existing`, tracked
  server-side). This section does not restate it. When confirmation is required and
  absent → `409 untrusted_script_confirmation_required`.
- Before any spawn, `.rhai` positionals (and every transitively imported `.rhai`) undergo
  the mandatory pre-spawn import scan (`specs/07` §4); an import whose resolved path
  contains a `..` segment or an absolute component → `422 validation_failed` with
  `details.imports[]` (file, import specifier).

Frozen per-command positional slots (from `[CAP] commands[].positionals`, verified
against `crates/geomeshy-cli/src/main.rs`):

| Command | Slots (in order) |
| --- | --- |
| `build` | `file` × 1..n (`.geo`/`.rhai` model files) |
| `look`, `render`, `photo`, `turntable`, `vary`, `uv`, `bake`, `skin` | `file` × 1 |
| `beauty` | `file` × 1 (`.geo`/`.rhai`/`.glb`) |
| `showcase` | `file` × 2 (actor, scene) |
| `eval` | `text` × 1 — a Rhai expression; **always** requires `confirm_untrusted` |
| `compare` | `file` × 2 (`before.json`, `after.json`) |
| `critic` | `file` × 2 (`reference.png`, `candidate.png`) |
| `run` | `dir` × 1, then `choice` × 1 (`init\|candidate\|accept\|reject\|status\|finish\|studio`), then: `file` × 1 for `init`/`candidate` (plan/model file), `text` × 1 for `accept`/`reject` (evidence — never executed), none for `status`/`finish`/`studio` |
| `tools`, `mcp` | none |
| `api` | `text` × 0..n (filter substrings; the CLI joins them with single spaces) |

`Job` (frozen):

```json
{
  "id": "job_01J…", "tool_id": "geomeshy", "command": "build",
  "argv": ["geomeshy","build","/abs/robot.geo","--out","/abs/out"],
  "cwd": "/abs/workspace",
  "state": "running",
  "failure_kind": null,
  "exit_code": null, "signal": null, "pid": 4242,
  "positionals": [ { "kind": "file", "root_id": "root_…", "rel": "robot.geo" } ],
  "params": { "build.out": { "value": "/abs/out", "source": "user|default|system1", "locked": false } },
  "out": "/abs/out", "out_was_defaulted": false,
  "stdout_bytes": 0, "stderr_bytes": 0,
  "truncated": { "stdout": false, "stderr": false },
  "artifacts": [ { "path": "/abs/out/robot.glb", "root_id": "root_…", "rel": "out/robot.glb", "kind": "glb", "bytes": 5960, "mtime": "…", "sha256": "…" } ],
  "warnings": [], "confirmed_untrusted": false,
  "origin": "pre-existing",
  "created_at": "…", "started_at": "…", "ended_at": null, "duration_ms": null,
  "timeout_ms": 960000
}
```

`Job` field notes (one definition each; mirrors `shared/contract.ts` `Job`):
`positionals` are the resolved `JobPositional` union (file/dir carry the resolved
`path` alongside `root_id`/`rel`; text/choice carry `value`); `params` values are
`{value, source, locked}` per parameter id (typed loosely as `Record<string, unknown>`
in `shared/contract.ts`); `out` is the resolved absolute output path (string) or `null`
for commands without `--out`, and `out_was_defaulted` is true when §10.4 computed it;
`truncated` reports ring/log truncation per stream; `origin` is the `FileOrigin` of the
job's primary script input (`app-written`, `uploaded`, `llm-drafted`, `pre-existing`,
or `null` when the command executes no script input), recorded at submission from the
server-side origin ledger (`specs/07` §4) — the submission channel (user, LLM session,
System 1, route A) is implicit from the endpoint that created the job.

Artifact `kind` (mirrors `JobArtifact` in `shared/contract.ts`): a `PreviewKind` —
`glb`, `obj`, `stl`, `png`, `gif`, `html`, `json`, `geo`, `rhai` — or `other`.
Text/log outputs are `other` artifacts; their full classification is available from the
files API (`FileEntry.kind`, §8.4).

### 8.4 Files, roots, preview, download

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/files/roots` | – | `{items:[{root_id,tool_id,path,realpath,label,writable,exists,added_at,protected}]}` |
| POST | `/api/files/roots` | `{path,label?,tool_id?,writable?}` | `201 Root` |
| PATCH | `/api/files/roots/:rootId` | `{label?,writable?}` | `Root` |
| DELETE | `/api/files/roots/:rootId` | – | `204` (app-owned default roots → `409 conflict`) |
| GET | `/api/files` | `?root_id=&path=&tool_id=&ext=&kind=&type=file\|dir&q=&content=&since=&until=&min_bytes=&max_bytes=&job_id=&checks=pass\|fail\|any&triangles_min=&triangles_max=&include_ignored=&sort=name\|mtime\|size\|triangles&order=asc\|desc&limit=&cursor=` | `{items:[FileEntry], next_cursor, roots:[root_id…]}` — omitting `root_id` = **consolidated** cross-tool browser; full filter semantics in `specs/03` §3 |
| GET | `/api/files/tree` | `?root_id=&path=&depth=1..8` | `{root_id,path,children:[FileEntry]}` |
| GET | `/api/files/stat` | `?root_id=&rel=` | `FileEntry` |
| GET | `/api/files/preview` | `?root_id=&rel=` | `PreviewDescriptor` |
| GET | `/api/files/raw` | `?root_id=&rel=&disposition=inline\|attachment` | file bytes; `kind: "html"` is always served as `attachment` with a `sandbox` + `default-src 'none'` CSP (`specs/03` §5.4) |
| GET | `/api/files/text` | `?root_id=&rel=&max_bytes=` | `{text, truncated, bytes, encoding:"utf-8"}` |
| POST | `/api/files/write` | `{root_id,rel,content,overwrite:false,confirm_overwrite?:true}` | `201 FileEntry` — `confirm_overwrite: true` is required when `overwrite: true` (acknowledges replacing an existing file); missing → `409 conflict` with `details.reason = "confirm_overwrite_required"`. Unrelated to the execution confirmation (`specs/07` §4) |
| POST | `/api/files/mkdir` | `{root_id,rel}` | `201 {root_id,rel,path}` |
| POST | `/api/files/upload` | multipart `file`, `root_id`, `rel_dir`, `overwrite` | `201 FileEntry` |
| DELETE | `/api/files/entry` | `?root_id=&rel=&recursive=false` | `204` |

`FileEntry`:

```json
{ "root_id": "root_…", "tool_id": "geomeshy", "rel": "out/robot.glb", "path": "/abs/out/robot.glb",
  "name": "robot.glb", "kind": "mesh", "preview_kind": "glb", "ext": ".glb",
  "bytes": 5960, "mtime": "…", "sha256": "…|null", "previewable": true, "writable": true,
  "job_id": "job_…|null", "symlink": false, "link_target": null, "meta_error": null }
```

`FileKind` — the single file-classification vocabulary (mirrors `FileKind` in
`shared/contract.ts`; used by `FileEntry.kind` and `PreviewDescriptor.kind`; SP-23):
`mesh`, `image`, `gif`, `html`, `json`, `script`, `text`, `log`, `dir`, `other`,
`unsupported`. Directories are `kind: "dir"` (there is no separate `type` field).
Extension mapping (one definition): `.glb`/`.obj`/`.stl` → `mesh`;
`.png`/`.jpg`/`.jpeg`/`.webp` → `image`; `.gif` → `gif`; `.html`/`.htm` → `html`;
`.json` → `json`; `.geo`/`.rhai` → `script`; `.txt`/`.md` → `text`; `.log` → `log`;
any other extension → `other`; `unsupported` is reserved for descriptors of files that
cannot be previewed safely (over the inline cap or an unknown binary). `PreviewKind`
(`glb`, `obj`, `stl`, `png`, `gif`, `html`, `json`, `geo`, `rhai`) is the previewer id,
not a file classification: `mesh` maps to `glb`/`obj`/`stl` by extension, `image` →
`png` (the shared image previewer renders png/jpg/webp), `script` → `geo`/`rhai` by
extension; `text`, `log`, `dir`, `other`, `unsupported` have no previewer id
(`preview_kind: null`).

`PreviewDescriptor` (mirrors `shared/contract.ts`):

```json
{ "kind": "mesh", "preview_kind": "glb",
  "root_id": "root_…", "rel": "out/robot.glb", "path": "/abs/out/robot.glb",
  "bytes": 5960, "url": "/api/files/raw?root_id=…&rel=…", "mime": "model/gltf-binary",
  "warnings": [ "cdn_required: GeoMeshy's HTML viewer loads Three.js from a CDN and renders nothing offline." ],
  "meta": { "checks": { "height": { "value": 1.0, "range": [0.8,1.2], "ok": true } }, "triangles": 36, "size_m": {…}, "quality_schema": 2 },
  "hint": { "triangles": 36, "size_m": { "width": 0.6, "height": 1.0, "depth": 0.5 } },
  "sandbox": null, "script": null, "report": null,
  "compare_candidates": [ { "root_id": "…", "rel": "…", "path": "…", "label": "…" } ] }
```

Optional per-kind fields: `hint` (meshes only — the server never parses geometry
itself), `sandbox` (HTML only — which sandbox mode applies + the CDN warning text),
`report` (`.json` only — a typed `ReportSummary` projection), `script` (`.geo`/`.rhai`
only — language + the untrusted warning text), `compare_candidates` (baseline/candidate
pairs the UI may compare side by side).

- `meta` for `kind: "json"` is a **pass/fail projection** of the GeoMeshy report using
  only verified keys: `checks.<k>.{value,range,ok}`, `triangles`, `size_m`,
  `open_edges`, `nonmanifold_edges`, `parts`, `degenerate_tris`, `colors`, `ground_y`,
  `quality.schema`, `quality.components.<name>.*`, `warnings`, `asset_exports`,
  `build_seconds` `[VF §3]` `[SMOKE]` `[BAD]`. Unknown keys are surfaced verbatim in a
  raw view; nothing is invented.
- `raw` response headers: `X-Content-Type-Options: nosniff`,
  `Content-Disposition: inline|attachment; filename="…"`, `Cache-Control: no-store`.
  For `kind: "html"` the server serves the file as an **attachment** with a CSP
  containing `sandbox` and `default-src 'none'` (`specs/03` §5.4); the SPA displays
  HTML as literal source through the size-limited text endpoint and never passes
  artifact markup to a DOM parser, iframe, `dangerouslySetInnerHTML` or `eval`
  (`specs/07` §10.5). Raw HTML is therefore never executed in the app origin, even
  on a top-level navigation.
- Every file endpoint resolves through §11 (realpath + containment) and returns
  `403 path_outside_root` / `403 symlink_escape` / `403 protected_path` on violation;
  a write into a read-only (non-protected) root returns `403 root_not_writable`.

### 8.5 Images and image routes

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/images/routes` | `?tool_id=` | `{items:[ImageRouteSpec]}` (A/B/C with `available`, `reason`, `requirements`) |
| POST | `/api/images/upload` | multipart `file` (png/jpg/webp/gif, ≤ 32 MiB) | `201 ImageRef` |
| POST | `/api/images/fetch` | `{url}` | `201 ImageRef` (SSRF rules `specs/07` §5) |
| GET | `/api/images/:imageId` | – | `ImageRef` |
| GET | `/api/images/:imageId/raw` | – | bytes (`nosniff`, `no-store`) |
| DELETE | `/api/images/:imageId` | – | `204` |
| POST | `/api/images/routes/A/run` | Reserved for an experimental Python runner | `tool_disabled`; no subprocess is started, even with an interpreter configured |

`ImageRef` (mirrors `shared/contract.ts`): `{id, source:"upload"|"fetch", path, original_name?, url?, bytes, content_type, width, height, sha256, created_at}`.
`id` carries the `img_` ULID; `content_type` is the validated image MIME; `width`/`height`
are the decoded pixel dimensions (`null` when unavailable); `url` is present for fetched images.
Images live under `.3dcp/uploads/images/` — never inside a tool repo.

### 8.6 LLM harness

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/llm/config` | – | `LlmConfig` (mirrors `shared/contract.ts`): `{provider,base_url,model,configured,has_key,key_source:"env"\|"secret-file"\|"none",timeout_ms?,max_tokens?,temperature?}` |
| PUT | `/api/llm/config` | `{provider,model,base_url,timeout_ms?,max_tokens?,temperature?,api_key?}` | same shape (never echoes the key) |
| POST | `/api/llm/draft` | `DraftRequest` (mirrors `shared/contract.ts`): `{tool_id,description,kind:"geo"\|"rhai",style?,tier?,references?:string[] (image ids),hints?:string[]}` | `DraftResult`: `{file_name,language,content,notes[],rejected_reason?}` — the write destination is chosen server-side (session workspace for iterate sessions, otherwise the first writable allowlisted root); the hallucination guard sets `rejected_reason` and writes nothing when the draft calls a function absent from `[CAP] script_api.functions` (`specs/04` §3.2) |
| POST | `/api/llm/critique` | `{tool_id,baseline:{root_id,rel},candidate:{root_id,rel},reports:[{root_id,rel}],images:[{image_id}],intent?}` | `{findings:[{severity:"blocker\|major\|minor\|nit",area,message,proposal}],next_prompt,usage}` |
| POST | `/api/llm/diagnose` | `{job_id}` | `{diagnosis:{failure_kind,summary,likely_causes:[{cause,evidence}],proposals:[{title,detail,patch?:{root_id,rel,content},argv_hint?:string[]}]},confidence,usage}` |
| POST | `/api/llm/sessions` | `{tool_id,workspace_root_id,base_model:{root_id,rel},iterations:1..8,references?:[{image_id}],criteria?}` | `201 Session` |
| GET | `/api/llm/sessions/:sessionId` | – | `Session` |
| GET | `/api/llm/sessions/:sessionId/events` | `?after_seq=` | SSE (§9.3) |
| POST | `/api/llm/sessions/:sessionId/cancel` | `{}` | `202 {id,state:"cancelling"}` |

`Session`: `{id, tool_id, state:"drafting|building|critiquing|writing|comparing|done|failed|cancelled", iterations:[{n,state,file:FileEntry|null,job_id,report:FileEntry|null,critique:object|null,compare_job_id,verdict}], created_at, updated_at, limits:{max_iterations,max_wall_ms,max_tokens}}`.

All LLM writes go through `POST /api/files/write` semantics (allowlisted writable
root, `overwrite:false`, `confirm_untrusted` where applicable). All GeoMeshy calls go
through the job runner. The harness never spawns anything itself.

### 8.7 System 1 decision adapter

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/system1/config` | – | `{provider,model,base_url,timeout_ms,configured,has_key,key_source:"env"\|"secret-file"\|"none",fallback:"heuristic",fallback_enabled:true}` |
| PUT | `/api/system1/config` | `{provider,model,base_url,timeout_ms?,api_key?,fallback_enabled?}` | same shape |
| POST | `/api/system1/decide` | `SystemOneRequest` | `SystemOneResponse` |
| POST | `/api/system1/suggest-params` | `{tool_id,command,model:{root_id,rel}?,intent,tier,locked:[param_id],current:{param_id:value}}` | `{suggestions:[ParamSuggestion],rejected:[{param_id,reason}],provider,fallback_used}` — `ParamSuggestion` = `{param_id,value,confidence,reason}` (mirrors `shared/contract.ts`); `provider`/`fallback_used` are response-level |

`SystemOneRequest` (normalized, provider-agnostic):

```json
{ "kind": "choice|score|yesno",
  "question": "…",
  "context": { "…": "…" },
  "options": [ { "id": "studio", "label": "Studio", "description": "…" } ],
  "subject": { "kind": "param", "param_id": "render.style" },
  "scale": { "min": 0, "max": 1 },
  "timeout_ms": 4000,
  "request_id": "req_…" }
```

`SystemOneResponse` (frozen, Jev `/v1/systemone`-compatible in shape):

```json
{ "provider": "heuristic", "model": "deterministic-v1", "fallback_used": true,
  "latency_ms": 3,
  "results": [
    { "type": "choice", "choice": { "option_id": "studio", "confidence": 0.62 } },
    { "type": "score",  "score":  { "value": 0.41, "scale": { "min": 0, "max": 1 } } },
    { "type": "yesno",  "probability": { "yes": 0.73, "no": 0.27 } }
  ],
  "reason": "…", "warnings": [] }
```

Contract rules: `results` contains exactly the result types requested by `kind`
(`choice` → one choice + one score; `score` → one score; `yesno` → one probability);
`yes + no === 1` within 1e-6; `confidence` and `value` ∈ [0,1] unless `scale` says
otherwise; deterministic fallback returns the same output for the same input.
**UNVERIFIED**: the exact upstream field names of TypeSafe AI Jev's `/v1/systemone`
endpoint. The provider adapter must map our normalized shape to the upstream shape
through a configurable field map, and the mapping file must be marked
`UNVERIFIED — verify against the vendor's published API reference and a live key before
enabling`. See `specs/04` §5.

### 8.8 MCP servers, skills, tools, permissions, export

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/mcp/servers` | – | `{items:[McpServer]}` |
| POST | `/api/mcp/servers` | `McpServerInput` | `201 McpServer` |
| PATCH | `/api/mcp/servers/:serverId` | partial `McpServerInput` | `McpServer` |
| DELETE | `/api/mcp/servers/:serverId` | – | `204` (built-ins → `409 conflict`) |
| POST | `/api/mcp/servers/:serverId/test` | `{}` | `{ok,protocol,tools:[{name,description}],duration_ms,error?}` — disabled servers return `409 tool_disabled` |
| GET | `/api/mcp/skills` | – | `{items:[Skill]}` |
| POST | `/api/mcp/skills` | `{id,name,description,source:"path"\|"url",location,enabled}` | `201 Skill` |
| PATCH | `/api/mcp/skills/:skillId` | partial | `Skill` |
| DELETE | `/api/mcp/skills/:skillId` | – | `204` |
| GET | `/api/mcp/tools` | – | `{items:[ToolEntry]}` (permission targets: builtin actions, `<server>_<tool>`, `skill`) |
| POST | `/api/mcp/tools` | `{id,action,resource_pattern,kind,source_ref}` | `201 ToolEntry` |
| PATCH | `/api/mcp/tools/:toolEntryId` | partial | `ToolEntry` |
| DELETE | `/api/mcp/tools/:toolEntryId` | – | `204` |
| GET | `/api/mcp/permissions` | – | `{rules:[PermissionRule]}` (ordered) |
| PUT | `/api/mcp/permissions` | `{rules:[PermissionRule]}` | `{rules,validated:true}` |
| POST | `/api/mcp/permissions/validate` | `{rules:[PermissionRule]}` | `{ok,violations:[{index,code,message}]}` |
| GET | `/api/mcp/export/targets` | – | `{items:[ExportTarget]}` — `ExportTarget` = `{kind:"project"\|"global",path,exists,writable,blocked,block_reason}` (mirrors `shared/contract.ts`) |
| GET | `/api/mcp/export/preview` | `?target=project\|global` | `ExportDiff` (mirrors `shared/contract.ts`): `{target:ExportTarget, before_jsonc, after_jsonc, diff, warnings:string[], blocked, block_reason, requires_confirmation}`, plus `expected_sha256` (SHA-256 of the current target bytes, or `null` when the target does not exist) for the client to echo on apply. `diff` is a unified text diff (the structured op array was dropped when the contract was regenerated; `before_jsonc`/`after_jsonc` allow a side-by-side view) |
| POST | `/api/mcp/export/apply` | `{target,confirm:true,expected_sha256:string\|null,acknowledge_global_write?:true}` | `{written_path,backup_path,sha256,applied_ops}` — `expected_sha256` is echoed from the preview and is `null` when the target did not exist (apply then requires the target to still not exist, else `sha_mismatch`); a stale `expected_sha256` returns `409 export_blocked` (`sha_mismatch`); a no-diff apply is a no-op: `{written_path:null,backup_path:null,sha256:null,applied_ops:[]}` |

`PermissionRule` (OpenCode V2, ordered, last match wins `[OC-PERMS]`):
`{ "action": "shell", "resource": "git push *", "effect": "allow|ask|deny" }`.

### 8.9 Settings and secrets

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/settings` | – | `{host,port,data_dir,log_level,geomeshy:{binary,resolved_path,version,browser_env},features:{image_fetch,llm,system1,mcp_export_global,upload},limits:{upload_max_bytes,json_max_bytes,text_max_bytes,image_max_bytes},roots:[…]}` |
| PATCH | `/api/settings` | `{log_level?,geomeshy?:{binary?,browser_env?},features?:{…}}` | same shape |
| GET | `/api/secrets` | – | `{items:[{name,present,source:"env"\|"file"\|"none",updated_at}]}` — never values |
| PUT | `/api/secrets/:name` | `{value}` | `{name,present:true,source:"file",updated_at}` |
| DELETE | `/api/secrets/:name` | – | `204` |

Secret names allowed: `LLM_API_KEY`, `SYSTEM1_API_KEY`, `MCP_REMOTE_TOKEN`, plus any
user-created name matching `^MCP_[A-Z0-9_]{1,48}$` (per-service remote MCP tokens — more
than one remote token name is allowed; e.g. `MCP_REMOTE_TOKEN_CONTEXT7`). Values are
written to `.3dcp/secrets/<name>` with mode `0600` (POSIX) and are never logged, never
returned, and never passed to a spawned child process. `{env:NAME}` references in MCP
entries resolve against the server environment first, then this store (`specs/05` §2.3).

### 8.10 MCP bridge (addendum; behaviour in `specs/04` §2)

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| POST | `/api/mcp/servers/:serverId/sessions` | `{workspace_root_id, allow_build?:false}` | `201 {session_id, server_id, protocol, state, tools:[{name,description,input_schema}]}` |
| GET | `/api/mcp/sessions/:sessionId` | – | same shape plus `{calls, created_at}` |
| POST | `/api/mcp/sessions/:sessionId/call` | `{name, arguments}` | `{ok, duration_ms, result:{content:[{type:"text",text}\|{type:"image",mime_type,image_id}], is_error}}` |
| POST | `/api/mcp/sessions/:sessionId/cancel` | `{}` | `202 {session_id, state:"cancelling"}` |
| DELETE | `/api/mcp/sessions/:sessionId` | – | `204` |
| GET | `/api/mcp/sessions/:sessionId/events` | `?after_seq=` | SSE: `snapshot`, `notification`, `state`, `error`, `done`, `ping` |

The bridge SSE event names above are frozen with the job SSE names in §9.2.
## 9. SSE, job lifecycle, cancel semantics

### 9.1 Job states

`queued → starting → running → (succeeded | failed | cancelled | timed_out | interrupted)`,
plus `cancelling` between `running` and a terminal state.

| State | Meaning |
| --- | --- |
| `queued` | Accepted, not yet spawned (concurrency cap reached) |
| `starting` | Spawn issued, pid not yet observed |
| `running` | Process alive, streams attached |
| `cancelling` | Cancel requested, termination in progress |
| `succeeded` | Exit code 0 |
| `failed` | Non-zero exit, spawn failure, or runner error |
| `cancelled` | Terminated because of a cancel request |
| `timed_out` | Hard timeout reached and the process was killed |
| `interrupted` | Server restarted while the job was `running` |

`failure_kind` (only when `failed`/`timed_out`/`cancelled`/`interrupted`; mirrors
`shared/contract.ts` `FailureKind`): `check_failed`, `model_error`, `usage_error`,
`spawn_failed`, `timeout`, `cancelled`, `interrupted`, `unknown`.

Exit-code mapping (verified; one definition, mirrored in `specs/04` §1.3):
- `0` → `succeeded`. Special case: if stdout equals the frozen HELP text and no artifacts
  were written, the job still succeeds but carries the warning `help_output_suspected`
  (`main.rs:791-794`; `[VF §11.2]`) — the control plane rejects such argv elements up
  front (§10.1), so this warning means the guard drifted.
- `1` → `failed`. `check_failed` **only** when a `<stem>.json` report exists and contains
  at least 1 failing check (`failed_checks` parsed from it; **artifacts are still written**
  `[VF §1]` `[PROBES]`). Otherwise `model_error` when stderr carries an `error:` line
  (`details.error_line`) — this covers model-load/IO failures such as a missing model
  file (`error: <path>: No such file or directory`, exit 1 `[VF §10]` `[PROBES]`) and
  `vary` partial failures — else `unknown`.
- `2` → `failed`. `usage_error` for the known usage patterns (`error: unknown command`,
  `error: unknown option --<flag>`, `error: tools: use --query TEXT`, and missing-argument
  messages like `critic: give <reference.png> <candidate.png>`) `[VF §1]` `[PROBES]`; any
  other `error: <msg>` → `model_error` with `details.error_line` — this covers build
  failures that exit 2, e.g. `vary` with every variant failing (`error: vary: no variant
  could be built`, `main.rs:562-563`) and `critic` IO errors (`masks must share a
  resolution`, `landmarks must be objects`, `provide both landmark sets`).
- Killed by signal → `cancelled` or `timed_out` depending on cause; other unknown non-zero
  → `failed` + `unknown`.

Concurrency: default max 2 running jobs (`CONTROL_PLANE_MAX_JOBS`); further submissions
are `queued` (FIFO). Geomeshy's `vary` already uses `ceil(cores/2)` workers internally
`[VF §1]`, so the cap must not multiply it.

### 9.2 Job SSE stream

`GET /api/jobs/:jobId/events?after_seq=N` — `Content-Type: text/event-stream`,
`Cache-Control: no-store`, `X-Accel-Buffering: no`. Every frame carries a monotonic
`id:` (per job sequence) so a client can resume with `after_seq` or `Last-Event-ID`.

| Event | Payload |
| --- | --- |
| `snapshot` | full `Job` record, sent immediately on connect |
| `state` | `{state, failure_kind, exit_code, signal, started_at, ended_at, duration_ms}` |
| `stdout` | `{seq, stream:"stdout", t_ms, line, truncated}` |
| `stderr` | `{seq, stream:"stderr", t_ms, line, truncated}` |
| `artifact` | `{path, root_id, rel, kind, bytes, mtime, sha256}` |
| `exit` | `{code, signal, duration_ms}` |
| `error` | `{code, message, details}` (spawn failure, stream error, artifact-scan error) |
| `done` | `{state}` — terminal; server closes the stream after sending it |
| `ping` | `{t}` every 15 s to keep proxies and the browser alive |

Rules: lines are split on `\n`; a line longer than 8192 chars is emitted with
`truncated: true` and the first 8192 chars; stdout/stderr are stored in a capped ring
(256 KiB per stream in memory, full log appended to `.3dcp/jobs/<id>/{stdout,stderr}.log`,
capped at 8 MiB per stream with a `truncated` marker in the log file); a job that is
already terminal replays `snapshot` + `done` immediately.

`GET /api/jobs/:jobId/log` serves the same lines from disk with `after_seq` paging, so
a late client never needs the live stream.

### 9.3 LLM session SSE stream

Same framing. Events: `snapshot`, `step` (`{n, phase, detail}`), `draft`
(`{n, file, content_preview}`), `job` (`{n, job_id, state}`), `report` (`{n, report, checks}`),
`critique` (`{n, findings}`), `file` (`{n, file}`), `done`, `error`, `ping`.

### 9.4 Cancel and kill

1. `POST /api/jobs/:jobId/cancel` on a `queued` job → immediately `cancelled`.
2. On `starting`/`running` → `cancelling`, then terminate:
   - **Linux**: the child is spawned with `detached: true` so it owns a process group;
     send `SIGTERM` to `-pid`, wait `5000 ms`, then `SIGKILL` to `-pid`.
   - **Windows**: `taskkill /PID <pid> /T` (grace), wait `5000 ms`, then
     `taskkill /PID <pid> /T /F`. Node's `child.kill()` does not reap descendants, and
     `beauty` launches a headless browser child `[VF §1]`, so the tree kill is required.
3. When the process exits after a cancel request the job becomes `cancelled` **unless**
   it had already exited with a code, in which case the observed terminal state wins.
4. Terminal states are final: `cancel` on a terminal job → `409 job_terminal`;
   `DELETE` removes the record only.
5. Artifacts written before the kill are still reported (`GET /api/jobs/:id/artifacts`).

### 9.5 Orphan reaping and shutdown

- On `SIGINT`/`SIGTERM`/`SIGHUP` and on `process.on("exit")`, the runner terminates
  every live child with the §9.4 sequence and marks affected jobs `interrupted`.
- On startup, any job persisted as `queued|starting|running|cancelling` is marked
  `interrupted` with `failure_kind: "interrupted"` and `details.reason = "server_restart"`.
  **The server never kills a PID it did not spawn in this process** (PID reuse risk);
  the stale pid is recorded in the job for manual cleanup.
- Per-job state is persisted to `.3dcp/jobs/<id>/job.json` (atomic write) on every state
  change, so a crash loses only buffered log lines.

## 10. Argument construction and validation

### 10.1 argv rules

- `spawn(binary, argv, {shell: false, cwd, env, stdio:["ignore","pipe","pipe"], windowsHide: true, detached: process.platform !== "win32"})`.
- `argv[0]` is the resolved binary path; `argsPrefix` (if any) follows; then the command
  name; then positionals in request order; then flags.
- Long flag form only (`--out`, never `-o`). `-o` is a verified alias `[VF §1]`, but the
  control plane emits one canonical form so the argv preview is unambiguous.
- `kind: "switch"` parameters emit **no value**; they are emitted only when the request
  value is `true` `[VF §1]`.
- Non-repeatable parameters are emitted **at most once** (GeoMeshy keeps the last
  occurrence, so duplicates would be ambiguous) `[VF §1]`.
- Repeatable parameters (`look.angle`, `vary.set`, `compare.allow-change`,
  `compare.allow-removal`, `run.change`, `run.remove`) emit one `--flag value` pair per
  array element, in order `[CAP]`.
- Values are passed as single argv elements; no quoting, no interpolation, no shell.
- The argv preview endpoint returns exactly the array that would be spawned.
- **Help-token guard (verified, `[VF §11.2]`):** GeoMeshy prints the HELP text and exits
  **0** when *any* argument after the command equals `--help` or `-h`, before parsing —
  including flag values and free-text positionals (`tools --query --help`, `api -h`,
  `run <dir> accept --help` all do this; `main.rs:791-794`,
  `docs/cli-captures/import-escape-verification.txt`). The control plane therefore
  rejects, with `422 validation_failed`: (a) any argv element equal to `--help` or `-h`;
  (b) any `string`/`text` positional or parameter value that starts with `-`. A job that
  nevertheless exits 0 with stdout equal to the frozen HELP text and no artifacts is
  reported `succeeded` with a `help_output_suspected` warning (§9.1).

### 10.2 Per-type validators

| `type` | Accepted form | Validation |
| --- | --- | --- |
| `path` | server-resolved absolute path | must resolve inside an allowlisted root (§11); for outputs, inside a writable non-protected root |
| `size` | `N` or `WxH` | integers; each side `16..=8192` `[VF §1]`; command-specific bounds in §10.3 |
| `integer` | integer literal | range per parameter (§10.3) |
| `number` | finite decimal | must be finite; range per parameter; `NaN`/`Infinity` rejected `[VF §1]` |
| `boolean` | `true`/`false` (switch) | emits flag only when `true` |
| `string` | UTF-8 string | non-empty; no NUL; length ≤ 512; part/object names must match `^[A-Za-z0-9_-]+$` where the schema says "part name"/"object name"; must not start with `-` (help-token guard, §10.1) |
| `enum` | one of the listed values | exact match, case-sensitive |
| `enum-or-pair` | named view or `"YAW,PITCH"` | named set is exactly `front, side, back, three_quarter, top, game`; otherwise exactly two finite numbers `[VF §1]` |
| `csv-enum` | comma list | each item must satisfy the item rule (named view or `YAW,PITCH` for `look.views`; `color\|ao\|normal` for `bake.maps`) |
| `vec2` | `"A,B"` | exactly two finite numbers `[VF §1]` |
| `vec3` | `"A,B,C"` | exactly three finite numbers; for `--bg` each component `0..1` |
| `range-spec` | `NAME=A,B,C` or `NAME=LOW..HIGH` | `NAME` matches `^[A-Za-z0-9_-]+$`; list form has ≥1 finite values; range form has `LOW < HIGH`; total variants ≤ 48 `[VF §1]` |

### 10.3 Frozen cross-field and range constraints

All rows are verified; unknown ranges are **not** invented.

| Command | Constraint | Source |
| --- | --- | --- |
| all `size()` users | each side `16..=8192` | `[VF §1]` |
| `render` | `--style` ∈ `studio\|toon\|toon-advanced`; `--ss` `1..4`; `--pixel-scale` `1..8`; `--preset` ∈ `dark-fantasy` only | `[VF §1]` |
| `render` | `--line` (`0..4`) and `--ink` (`0..1`) require the **effective** style to be `toon-advanced` — the explicit `--style`, or — with no `--style` and no `--preset` — a readable `const STYLE = "toon-advanced"` in the model source (`main.rs:240-250` tests the effective style, so a model can satisfy the precondition without the flag). Control-plane pre-check, not a GeoMeshy restriction; when neither is set the GUI warns (not a hard block) | `[VF §1]` `[CAP commands[render].notes]` |
| `render` | pixel path (`--preset` or `--pixel-scale`) requires `--ss 1` | `[VF §1]` |
| `render` | pixel output: dimensions divisible by `--pixel-scale`, native size ≥ 16, ≤ 16,777,216 output pixels | `[VF §1]` |
| `render` | `--preset dark-fantasy` implies view `(45, -35.2643897)`, size `960x816`, bg `[0.075,0.059,0.106]`, sun `(-0.65,0.85,0.4)`, style `toon`, `ss 1`, `ink 0.45`, `line 0.7`, `pixel-scale` default `3` — the UI must warn that explicit conflicting flags override the preset | `[VF §1]` |
| `photo`/`turntable`/`vary` | `--zoom` ≥ 0.01 (clamped up); `--fov` clamped `2..120`; `--samples` non-negative integer; `--bg` components `0..1`; `--no-floor` is a switch | `[VF §1]` |
| `turntable` | `--frames` clamped `2..240` (default 36); `--seconds` finite (default 4); defaults size `480x480`, samples `24` | `[VF §1]` |
| `vary` | `--set` **required** and repeatable; `--count` `1..48`; total variants ≤ 48 (`MAX_VARIANTS`); base photo defaults `360x360`, samples `12`; exit 1 if any variant fails; naming a knob the script never calls is an error | `[VF §1]` `[VF §2]` |
| `uv` | texture `--size` `64..=8192`; `--padding` `1..=size/16` (CLI default `min(4, size/128).max(1)`); `--hard-angle` `1..=180`; `--max-stretch` `1..=4`; mesh triangles `1..=500_000`; coordinates finite, `|x| ≤ 1e9`; exit 1 unless report ok | `[VF §1]` |
| `bake` | `--maps` ⊆ `color,ao,normal` (default all three); `--ao-in-color` requires **both** `color` and `ao`; `--rays` `1..1024` (default 64); `--samples` `1..4` (default 2); texture `--size` ≤ 4096; `--cage` and `--ao-distance` must be positive; `--out` is a directory (default `<model dir>/out`); exit 1 unless `uv.ok` | `[VF §1]` |
| `bake` | the normal map requires `fn build_high()` in the same model file | `[VF §1]` `[CAP]` |
| `beauty` | `--device` ∈ `cpu\|gpu`; input may be `.geo`, `.rhai` **or** `.glb`; needs Chrome/Edge or `GEOMESHY_BROWSER` (legacy `MESHCRAFT_BROWSER` also read) | `[VF §1]` `[VF §7]` |
| `showcase` | exactly 2 positionals (actor, scene); `--pixel-scale` `1..8`, default 3 | `[VF §1]` |
| `skin` | `--out` must end in `.glb`; never runs `build()`; ≤ 32 animation clips | `[VF §1]` `[VF §2]` |
| `eval` | `--out` must be `.glb`, `.obj` or `.stl`; `--png` optional; no imports available | `[HELP]` `[CAP]` |
| `compare` | exactly 2 JSON paths; `--min-triangle-ratio` `0..1` (default 0.6); both reports must carry `quality.schema == 2`; reads only the `quality` object; exit 1 unless ok | `[VF §1]` |
| `critic` | exactly 2 PNG paths; `--view` default `front` — any label string is passed through verbatim (`main.rs` `cmd_critic`); the control plane restricts it to at most 64 chars, no NUL, no leading `-` (a restriction stricter than GeoMeshy, documented as such); `--landmarks` JSON whose `reference`/`candidate` values are **objects** mapping a landmark name to a normalized 0..1 `[x, y]` pair, with identical key sets and both present — an array fails with `error: landmarks must be objects` (exit 2, `[VF §11.3]`); always exits 0 | `[VF §1]` |
| `run` | `<dir> <init\|candidate\|accept\|reject\|status\|finish\|studio> [arg]`; `--change`/`--remove` repeatable; `candidate` exits 1 unless `result.ok` | `[VF §1]` |
| `look` | `--views` or `--angle` replaces the model's own `VIEWS`; `--size` is the cell size (default 420); writes no exports | `[VF §1]` `[CAP]` |
| `tools` | `--query` only; a positional argument is an error (`tools: use --query TEXT`); caps 6 categories / 24 matches with `truncated` | `[VF §1]` `[PROBES]` |
| `api` | 0..n positional filter text (the CLI joins every positional with single spaces, `main.rs` `cmd_api`); no flags; unfiltered output ≈ 500 signature lines | `[VF §1]` `[CAP]` |
| `mcp` | `--workspace` **required**; `--allow-build` switch; protocol `2025-06-18`; not a sandbox | `[VF §4]` |
| `build` | 1..n `.geo`/`.rhai` models; `--out` is a directory; exit 1 if any `checks.<k>.ok != true` **or** any model errored, artifacts still written; empty mesh from `build()` is an error | `[VF §1]` `[VF §3]` |

### 10.4 Output-path policy (mandatory)

GeoMeshy's implicit default output is `<model dir>/out` `[VF §3]`. The control plane
**never** relies on it, because a model may live inside the protected GeoMeshy clone.

- Every job receives an explicit `--out` inside an allowlisted **writable** root.
- If the request omits `<command>.out`, the server computes one:
  `<writable root>/outputs/<job-id>/` for directory commands (`build`, `bake`), and a
  file inside it for file commands, using the extension verified for that command
  (`.png` for `render`, `look`, `photo`, `beauty`, `vary`, `uv`, `showcase`; `.gif` for
  `turntable`; `.glb` for `skin`; `.json` for `compare` output; `.glb|.obj|.stl` for
  `eval`) `[HELP]`.
- `critic`, `tools`, `api`, `run`, `mcp` take no `--out`.
- If no writable root exists → `409 no_writable_root` with a remedy pointing at
  Settings → File roots.
- The argv preview must show the resolved out path and a warning whenever the default
  was chosen for the user.

## 11. Filesystem safety (summary; normative detail in `specs/03` and `specs/07`)

Every path that enters the server (positional, `out`, root, upload target, raw/preview/
text/download request) goes through one resolver:

1. Reject NUL bytes, empty strings, and any path containing `..` segments before
   resolution.
2. Resolve to an absolute path, then `fs.realpath` the **deepest existing ancestor** and
   re-append the remaining segments (so a not-yet-created output path is still checked).
   On `win32` use `fs.realpath.native`: the JS implementation does not expand Windows 8.3
   short names or `subst`/mapped-drive aliases, so a root registered through an alias of
   the protected clone could otherwise defeat the protected-path, duplicate and nesting
   checks. Protected-path comparisons use the long path and are case-insensitive
   (`specs/07` §2).
3. Verify containment: the canonical path must equal the canonical root or start with
   `canonicalRoot + path.sep` (case-normalized on Windows). Violation → `403 path_outside_root`.
4. Symlink escape: if any component is a symlink whose target resolves outside every
   allowlisted root → `403 symlink_escape`.
5. Protected paths: the GeoMeshy clone (`GEOMESHY_REPO`, or a detected `.git` worktree
   matching `config/protected-paths.json`) is read-allowed for browsing only when the
   user adds it as a **read-only** root; **no write, no `--out`, no upload, no delete**
   into it → `403 protected_path`.
6. Roots are canonicalized at registration and re-checked on every request (a root can be
   replaced by a symlink after registration).

## 12. Timeouts

GeoMeshy's own limits are the floor; the server adds a grace period and enforces a hard
kill.

| Command class | GeoMeshy limit | Server default | Hard cap |
| --- | --- | --- | --- |
| Model-loading: `build`, `bake`, `uv`, `render`, `look`, `photo`, `turntable`, `vary`, `showcase`, `beauty`, `run candidate` | 900 s (`BUILD_LIMIT`) `[VF §1]` | 960 000 ms | 1 020 000 ms |
| `eval`, `skin` | 300 s `[VF §1]` | 360 000 ms | 420 000 ms |
| `compare`, `critic`, `tools`, `api` | not stated by GeoMeshy | 60 000 ms | 120 000 ms |
| `run init/accept/reject/status/finish/studio` | not stated | 120 000 ms | 300 000 ms |
| MCP bridge requests | `PREVIEW_LIMIT` 180 s for `preview_model` `[VF §4]` | 200 000 ms per request; server lifetime unlimited | 600 000 ms |
| Health checks | – | 15 000 ms | 60 000 ms |
| LLM calls | – | 120 000 ms | 300 000 ms |
| System 1 calls | – | 4 000 ms | 15 000 ms |
| Image URL fetch | – | 10 000 ms | 30 000 ms |

A user-supplied `timeout_ms` may only lower the default; it is clamped to the hard cap
and the clamp is reported in `job.warnings`. On timeout the process is killed with the
§9.4 sequence and the job becomes `timed_out`.

### 12.1 HTTP request timeouts (per route; the default for every non-SSE JSON route is 30 s)

| Route(s) | Timeout | Notes |
| --- | --- | --- |
| Default JSON routes | 30 s | everything not listed here |
| `POST /api/llm/draft`, `/critique`, `/diagnose` | `LLM_TIMEOUT_MS` (default 120 000 ms, cap 300 000 ms) | synchronous provider calls; a 45 s mock-provider call must not be cut off at 30 s (`specs/07` §10.2) |
| `POST /api/diagnostics/run` | 60 000 ms | sequential re-probe (binary, browser, roots, LLM, System 1, Playwright) |
| `POST /api/tools/:toolId/health` | 15 000 ms (hard cap 60 000 ms) | health probe |
| `POST /api/mcp/servers/:serverId/test` | 30 000 ms | 15 s startup + catalog per `specs/05` §8 |
| `POST /api/images/fetch` | 10 000 ms total deadline (cap 30 000 ms) | total deadline across DNS, redirects and body (`specs/07` §5) |
| `POST /api/system1/decide` | 4 000 ms (cap 15 000 ms) | System 1 |
| MCP bridge calls (`/api/mcp/sessions/:id/call`) | 200 000 ms default (cap 600 000 ms) | per the table above |

## 13. Binary resolution, health check, setup states

### 13.1 Resolution order (GeoMeshy)

1. `GEOMESHY_BIN` env var (absolute path) — highest priority.
2. `settings.geomeshy.binary` (persisted, absolute path or bare name).
3. `PATH` lookup for `geomeshy` (`geomeshy.exe` on Windows), using `path.delimiter`
   splitting — never a shell `which`.
4. Known build locations probed in order (Linux first):
   `/home/dev/projects/geomeshy-src/target/debug/geomeshy`,
   `/home/dev/projects/geomeshy-src/target/release/geomeshy`,
   `<GEOMESHY_REPO>/target/debug/geomeshy(.exe)`,
   `<GEOMESHY_REPO>/target/release/geomeshy(.exe)`.

The resolved path, its source and the probed candidates are returned in `ToolSummary`
so the UI can explain what happened.

### 13.2 Health check

`geomeshy --version` → expect exit 0 and stdout matching `^geomeshy \d+\.\d+\.\d+$`
(captured value: `geomeshy 0.1.0` `[VF §9]`). The probe runs with the same restricted
env as a job. Failure modes and their `detail` strings: `not_found`, `not_executable`,
`exit_<code>`, `timeout`, `version_mismatch` (warning only — the CLI is versioned by the
captured commit `e8dbc00`, and a different version is allowed but flagged with an
"unverified build" warning).

### 13.3 Setup states (what "missing" looks like)

| id | Condition | Severity | Remedy shown in UI |
| --- | --- | --- | --- |
| `geomeshy-binary` | not resolved | error | "Set `GEOMESHY_BIN` or pick the binary in Settings → GeoMeshy. On Linux the debug build is at `/home/dev/projects/geomeshy-src/target/debug/geomeshy`; Windows has no Rust toolchain, so point at a prebuilt binary or run the control plane on the Linux box." |
| `geomeshy-version` | version ≠ captured `geomeshy 0.1.0` / commit `e8dbc00` | warn | "Capabilities were verified against commit `e8dbc00`. Flags may differ; re-run the capture step." |
| `beauty-browser` | no Chrome/Edge found and neither `GEOMESHY_BROWSER` nor `MESHCRAFT_BROWSER` set | warn | "`beauty` needs a headless Chromium browser. Install Chrome/Edge or set `GEOMESHY_BROWSER`." |
| `no-writable-root` | no writable allowlisted root | error | "Add a writable output root in Settings → File roots." |
| `no-roots` | no roots at all | error | "Add at least one root to browse models and outputs." |
| `llm-unconfigured` | no provider/key | info | "LLM drafting/diagnosis is off. Configure a provider in Settings → LLM; deterministic mode still works." |
| `system1-unconfigured` | provider ≠ `heuristic` and no key | info | "System 1 falls back to the deterministic heuristic." |
| `playwright-missing` | UI smoke test dependency absent | info | "Install Playwright + Chromium on the Linux host to enable the UI smoke test." |
| `node-path` | `node` not on `PATH` (Windows session uses `C:\Users\noobdenial\tools\node-v26.15.1-win-x64`) | warn | "Prepend the Node directory to `PATH` when running scripts." |
| `python-routes` | route A Python/venv not configured | info | "Image route A is experimental and disabled. See `specs/02` §7." |

The `beauty` browser lookup is **verified** (`crates/geomeshy-render/src/beauty.rs:23-31`
`CANDIDATES`, `browser()` at :41-57): three Windows paths (Edge x86, Edge, Chrome), one
macOS path (Google Chrome.app), and the PATH names `google-chrome`, `chromium`,
`chromium-browser`, `microsoft-edge`; the `GEOMESHY_BROWSER`/`MESHCRAFT_BROWSER` env
values are returned **unchecked** (`PathBuf::from(b)`, no existence test, :42-46). The
control plane reports "browser env var set / not set" plus the outcome of a `beauty`
probe; it does not re-implement the lookup.

## 14. Environment variables

`.env.example` (no secrets; loaded from the project root, never committed with values):

```
# --- server ---
CONTROL_PLANE_HOST=127.0.0.1
CONTROL_PLANE_PORT=4317
CONTROL_PLANE_DATA_DIR=.3dcp
CONTROL_PLANE_LOG_LEVEL=info
CONTROL_PLANE_DEV=0              # 1 = dev mode: allow the Vite origins (:5173) for Origin checks; never in production
CONTROL_PLANE_LOG_PROMPTS=0      # 1 = opt-in full prompt/completion logging (debug level only); default off — debug logs shapes + prompt hashes only (specs/04 §3.1, specs/07 §9)
CONTROL_PLANE_MAX_JOBS=2
CONTROL_PLANE_TOKEN=            # optional server token; does not permit a non-loopback bind
CONTROL_PLANE_UPLOAD_MAX_BYTES=67108864
CONTROL_PLANE_IMAGE_FETCH=1     # 0 disables remote image fetch entirely
CONTROL_PLANE_IMAGE_MAX_BYTES=10485760

# --- geomeshy ---
GEOMESHY_BIN=                  # absolute path to the geomeshy binary
GEOMESHY_REPO=                 # protected read-only clone path (never written)
GEOMESHY_BROWSER=              # passed through to geomeshy for `beauty`
MESHCRAFT_BROWSER=             # legacy alias, also read by geomeshy [VF §7]
GEOMESHY_WORKSPACE=            # default model workspace root (must be allowlisted)

# --- image route A (experimental Python; execution disabled) ---
NEURAL_LAB_PYTHON=             # absolute path to a python with the neural-lab deps
SF3D_PYTHON=                   # absolute path to a python with the sf3d-cpu deps

# --- LLM harness (keys may also live in .3dcp/secrets/LLM_API_KEY) ---
LLM_PROVIDER=none              # none | openai-compatible | openrouter | anthropic | llama-cpp
LLM_BASE_URL=
LLM_MODEL=
LLM_API_KEY=
LLM_TIMEOUT_MS=120000

# --- System 1 (default provider is the deterministic heuristic) ---
SYSTEM1_PROVIDER=heuristic     # heuristic | typesafe-jev | span-02 | cloudflare-clef | gemini-decision-2 | local-encoder
SYSTEM1_BASE_URL=
SYSTEM1_MODEL=
SYSTEM1_API_KEY=
SYSTEM1_TIMEOUT_MS=4000
SYSTEM1_FALLBACK=heuristic

# --- OpenCode export ---
OPENCODE_PROJECT_CONFIG=./opencode.jsonc
OPENCODE_GLOBAL_CONFIG=        # else resolved per platform: POSIX $XDG_CONFIG_HOME/opencode (default ~/.config/opencode); Windows per-user app-data directory — UNVERIFIED exact path, verify against OpenCode docs before a first Windows global export (specs/05 §6.1)
```

Child-process env policy: a spawned `geomeshy` receives only
`PATH`, `HOME`, `USERPROFILE`, `LANG`, `LC_ALL`, `SYSTEMROOT`,
`COMSPEC`, `GEOMESHY_BROWSER`, `MESHCRAFT_BROWSER` (when configured) — and
`TMPDIR`/`TEMP`/`TMP` are **overridden** (not passed through) to the per-job temp
directory `.3dcp/tmp/<job-id>/`, which the kill sequence deletes (§9.4, §15). This
contains `beauty`, which writes a `geomeshy-beauty-<pid>-<nonce>` working directory
(vendored Three.js + base64 GLB) into the OS temp dir and removes it only on a normal
exit (`render/beauty.rs:104-108,166`) — a cancel or timeout would otherwise orphan it.
LLM and System 1 keys are **never** placed in a child env.

## 15. App-owned data directory

```
.3dcp/
  jobs/<job_id>/{job.json,stdout.log,stderr.log}
  tmp/<job_id>/                       # per-job child TMPDIR/TEMP/TMP; deleted in the kill sequence (§9.4)
  registry/tools.json                 # user-registered tool adapters (§6)
  registry/mcp-servers.json           # MCP server entries (§8.8, specs/05)
  registry/skills.json                # agent skill entries (specs/05)
  registry/mcp-tools.json             # tools/permission-target catalogue (specs/05 §4)
  registry/permissions.json           # ordered permission rules (specs/05 §5)
  # A persistent file-origin ledger is not implemented (specs/07 §4).
  registry/export-state.json          # per export target: the server names, permissions/skills hashes the app wrote (specs/05 §6.2)
  secrets/{LLM_API_KEY,SYSTEM1_API_KEY,MCP_REMOTE_TOKEN,MCP_*}   # 0600
  uploads/images/<image_id>.<ext>
  cache/capabilities/<sha256>.json
  exports/opencode.project.jsonc, exports/backups/<ts>-opencode.jsonc
  logs/server.log
```

Nothing is written outside `.3dcp/` except: (a) job outputs inside user-allowlisted
writable roots, (b) an explicitly confirmed OpenCode config export target, (c) uploads
into an allowlisted root the user chose. `.3dcp/` is gitignored — the QA suite enforces
this with `git check-ignore` (`specs/07` §10.1); the `.gitignore` entry is verified
present.

## 16. Contract freeze and change control

- This file is the contract. Backend and frontend may build in parallel against §8/§9
  without waiting for each other.
- `shared/contract.ts` mirrors the §8 tables and is orchestrator-owned. A QA
  contract-sync test diffs the TS types/enums (`ERROR_CODES`, `CAPABILITY_SECTIONS`,
  `CAPABILITY_COUNTS`, `ENDPOINTS`, `JOB_STATES`, `JOB_SSE_EVENTS`, `FileKind`,
  `JobPositional`, `FileOrigin`, provider names, `SetupState.severity`) against the
  frozen tables and JSON examples in this file (`specs/07` §10.2). Where this file and
  `shared/contract.ts` disagree, this file is corrected and the orchestrator
  regenerates `shared/contract.ts`.
- Adding an endpoint or an optional response field is a minor change (both builders must
  tolerate unknown fields). Removing/renaming a field, changing an SSE event name, or
  changing an `error.code` is a breaking change and requires bumping `api_version` in
  `/api/meta` and updating both builders plus `specs/07`'s contract tests.
- Frozen values that must not drift: the endpoint table in §8, the SSE event names in
  §9.2/§9.3, the job states in §9.1, the error-code set in §5, the capabilities shape and
  counts in §7, the validation table in §10, and the timeout table in §12.
- Any GeoMeshy-specific number in this file must trace to `[VF]`, `[CAP]`, `[HELP]`,
  `[PROBES]`, `[SMOKE]` or `[BAD]`. New GeoMeshy claims require a capture in
  `docs/cli-captures/` first; otherwise they are marked `UNVERIFIED` with the verification
  step.

### Acceptance criteria (architecture)

1. `GET /api/meta` returns `api_version: "1"` and a capabilities `etag` that changes when
   the JSON changes.
2. A full capabilities fetch is never required by the UI; sectioned fetches return only
   the requested top-level keys plus `meta`.
3. Startup asserts the §7.2 counts and refuses to serve a capabilities document that
   violates the shape (adapter goes `unavailable` with a setup state instead of crashing).
4. `POST /api/tools/geomeshy/argv-preview` returns the exact argv array later used by
   `POST /api/tools/geomeshy/jobs` for the same request body.
5. No route spawns a process with `shell: true`; a repo-wide grep for `shell: true` in
   `server/` returns nothing.
6. Every file endpoint returns `403 path_outside_root` / `403 symlink_escape` /
   `403 protected_path` for the corresponding boundary test in `specs/07`.
7. A job cancelled on Linux leaves no descendant process; the same test on Windows uses
   `taskkill /T /F` (documented as untested until a Windows geomeshy binary exists —
   **UNVERIFIED**, verify with a stub binary that spawns a child).
