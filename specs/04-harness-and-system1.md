# 04 — Harness (deterministic, MCP bridge, LLM) and System 1

Three harness modes sit on one process model. All three end in the same place: an argv
array handed to `spawn` with `shell: false`, or an MCP JSON-RPC frame over stdio. None of
them uses a shell, a string command line, or an unsanitised path.

## 1. Deterministic mode

### 1.1 Pipeline

```
request → validate (§10 of specs/01) → resolve positionals/out (§11) → build argv
        → spawn(shell:false) → stream stdout/stderr → poll artifacts
        → map exit code → persist job → emit SSE done
```

### 1.2 Spawn policy

| Aspect | Rule |
| --- | --- |
| API | `child_process.spawn(binaryPath, args, {shell:false, cwd, env, stdio:["ignore","pipe","pipe"], windowsHide:true, detached: process.platform !== "win32"})` |
| `cwd` | A writable-or-readable allowlisted root (`cwd_root_id`, default = the root of the first positional). Never the GeoMeshy clone. |
| env | Allowlist only (`specs/01` §14). LLM/System 1 secrets are never present. `TMPDIR`/`TEMP`/`TMP` are set to `.3dcp/tmp/<job-id>/` (not passed through); that directory is deleted in the kill sequence (`specs/01` §14, §15). |
| stdin | `"ignore"` — GeoMeshy never reads stdin in these commands. |
| Concurrency | `CONTROL_PLANE_MAX_JOBS` (default 2); extras queue FIFO. |
| Timeout | Per-command table (`specs/01` §12); on expiry → kill sequence → `timed_out`. |
| Cancel | `specs/01` §9.4 (Linux process group, Windows `taskkill /T /F`). |
| Shutdown | All live children terminated; jobs marked `interrupted`. |

### 1.3 Structured error capture

Exit code decides `failure_kind`; stderr and the written report decide `details`.

| Signal | `failure_kind` | `details` |
| --- | --- | --- |
| exit 0 | – (`succeeded`) | `warnings[]` from stderr lines that look like warnings; plus `help_output_suspected` when stdout equals the frozen HELP text and no artifacts were written (`main.rs:791-794`; `[VF §11.2]`) |
| exit 1 + `<stem>.json` report with at least 1 failing check | `check_failed` | `failed_checks: [{name, value, range, ok:false}]` parsed from the written `<stem>.json` reports, plus `stderr_tail`; artifacts are still written `[VF §1]` |
| exit 1, no failing-check report (model load / IO, e.g. a missing model file `[VF §10]`; `vary` partial failure) | `model_error` | `error_line` (first `error:` line on stderr, else null), `stderr_tail` |
| exit 1, no report and no `error:` line | `unknown` | `exit_code`, `stderr_tail` |
| exit 2 + `error: unknown command …` | `usage_error` | `error_line`, `code: "unknown_command"` |
| exit 2 + `error: unknown option --<flag>` | `usage_error` | `error_line`, `code: "unknown_option"`, `flag`, and a **schema-drift warning** on the job (the flag came from `[CAP]`, so the binary is not the captured commit) |
| exit 2 + `error: tools: use --query TEXT` | `usage_error` | `code: "positional_not_allowed"` |
| exit 2 + `error: vary: no variant could be built` (every variant failed — a build failure, `main.rs:562-563`) | `model_error` | `error_line` |
| exit 2 + any other `error: <msg>` (incl. `critic` IO errors: `masks must share a resolution`, `landmarks must be objects`, `provide both landmark sets`) | `model_error` | `error_line`, `stderr_tail` |
| other non-zero | `unknown` | `exit_code`, `stderr_tail` |
| spawn error (`ENOENT`, `EACCES`) | `spawn_failed` | `errno`, `path` |
| timeout | `timeout` | `timeout_ms`, `stderr_tail` |
| cancel | `cancelled` | `signal`, `phase` |
| server restart | `interrupted` | `reason: "server_restart"`, stale `pid` |

Verified anchors: unknown option rejection and the `tools` positional rejection are
captured in `[PROBES]`; `error: <msg>` + exit 2 and exit 1 with artifacts still written
are in `[VF §1]`.

**UNVERIFIED**: the exact wording of Rhai runtime errors and of the `run` stdout JSON
field names beyond the verified top-level shapes (`compare` keys are verified —
`[VF §10]`; `critic` top-level keys are verified — `[VF §11.3]`,
`crates/geomeshy-validation/src/critic.rs:21-40,88-118`). The runner stores the raw
stderr and raw stdout text alongside any parsed JSON and never rewrites a message it did
not recognise. **Verification step:** on the Linux box capture one failed build (Rhai
runtime-error wording), one `run init|candidate|accept` sequence and one `critic`
invocation into `docs/cli-captures/` and diff them against the parser expectations
before this note is resolved.

### 1.4 Structured result capture

For commands that print JSON on stdout (`tools`, `compare`, `critic`, `run`, `uv`) the
runner attempts a single `JSON.parse` of the accumulated stdout and stores it as
`job.result_json`; on failure `job.result_json = null` and `job.result_text` keeps the
raw text. `build`/`bake` write their reports to files, so their structured result comes
from the artifact scan (`<stem>.json`, `<stem>_bake.json`), not stdout `[VF §3]`.

Only these keys may be interpreted by the UI: `tools` (`query`, `kind`, `note`,
`categories[]`, `matches[]`, `category_total`, `match_total`, `truncated`, `guides[]`,
`cli[]`) `[TOOLS]`; report keys listed in `specs/03` §5.5; `uv`/`bake` `ok` and report
keys from `[IDX]`.

### 1.5 Artifact detection

- Directory outputs (`build`, `bake`): poll every 500 ms, emit `artifact` for every new
  or changed file (size or mtime change), cap 500 artifacts per job.
- File outputs: emit one `artifact` when the file appears and again if it changes.
- **Transient-file rule:** ignore names matching `.write-*`, `.lock` and `*.tmp` —
  GeoMeshy writes reports atomically through a `.write-<pid>-<nonce>` temp file in the
  same directory (`workflow/lib.rs:251-258`) and run directories contain `.lock`
  (`workflow/run.rs:66`). Re-stat a candidate immediately before hashing and skip it if
  it changed or disappeared (no mid-rename hashing). Unit-tested with a transient file.
- `sha256` is computed for artifacts ≤ 32 MiB; larger files report `sha256: null`.
- Nothing outside the resolved out path is scanned. The scan never writes.

### 1.6 Log handling

stdout/stderr are line-split and streamed immediately; each stream is appended to
`.3dcp/jobs/<id>/{stdout,stderr}.log` (cap 8 MiB per stream, then a
`[truncated]` marker line) and mirrored in a 256 KiB in-memory ring for late subscribers.

## 2. MCP bridge mode

### 2.1 What GeoMeshy exposes (verified)

| Mode | Tools |
| --- | --- |
| default (read-only) | exactly four: `discover_tools(query)`, `api_reference(query)`, `run_status(run)`, `inspect_revision(run, revision)` |
| `--allow-build` | adds eight: `preview_model`, `build_model`, `bake_model`, `init_run(run, plan)`, `build_candidate(run, model, changes, removals)`, `decide_candidate(run, accept, evidence)`, `finish_run(run)`, `open_studio(run)` — every one refused without the flag |

Protocol version `2025-06-18`. All file arguments are workspace-relative with no parent
traversal. `preview_model` size defaults to 420 and is clamped to 128..1024 with 1..8
views; `preview_model` limit is 180 s. `bake_model` size defaults to 1024; the MCP schema
declares maximum 4096 and the MCP argument layer does not clamp it, **but the baker itself
rejects sizes over 4096** (`bake/lib.rs:262-264`: `bake: size must be at most 4096`), so
an oversized size fails at bake time. Preview/build/bake replies move a base64 PNG
into an MCP image block. `api_reference` with an empty query returns roughly 10k tokens.
The server is **not a sandbox** `[VF §4]`.

### 2.2 Bridge design

- One child process per bridge session: `geomeshy mcp --workspace <root>` (plus
  `--allow-build` only when the user explicitly enabled it for that session).
- The bridge speaks JSON-RPC 2.0 over the child's stdin/stdout with request/response
  correlation by id; requests time out per `specs/01` §12 (200 s default, because
  `preview_model` alone may take 180 s).
- `--workspace` must be an allowlisted root; the bridge refuses a protected path
  (`403 protected_path`) because the MCP server can write inside it when `--allow-build`
  is on.
- Every tool call's arguments are forwarded as JSON; the bridge performs its own
  workspace-relative path check before forwarding, so a `../` argument is rejected with
  `400 bad_request` even though GeoMeshy would also refuse it.
- Image blocks are persisted under `.3dcp/uploads/images/` through the image store and
  referenced by the `image_id` returned in the call result
  (`{type:"image", mime_type, image_id}`); they are served by the existing
  `GET /api/images/:imageId/raw` and rendered by the ordinary image previewer. No
  separate `.3dcp/mcp/` store and no new endpoint is added; the stored record's
  `original_name` notes the MCP session origin (`specs/01` §8.5, §15).
- Session lifecycle: `POST` create → `POST` call → `DELETE` close; a cancel request
  terminates the child with the §9.4 kill sequence. **UNVERIFIED**: whether GeoMeshy's
  MCP server honours MCP cancellation notifications — verify by sending
  `notifications/cancelled` during a long `preview_model` and observing whether the
  child stops; until then cancel means "kill the child".
- Server→client notifications are forwarded over SSE; the bridge must tolerate servers
  that send none.

### 2.3 Endpoints (addendum to `specs/01` §8)

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| POST | `/api/mcp/servers/:serverId/sessions` | `{workspace_root_id, allow_build?:false}` | `201 {session_id, server_id, protocol, state, tools:[{name,description,input_schema}]}` |
| GET | `/api/mcp/sessions/:sessionId` | – | same shape + `{calls, created_at}` |
| POST | `/api/mcp/sessions/:sessionId/call` | `{name, arguments}` | `{ok, duration_ms, result:{content:[{type:"text",text}\|{type:"image",mime_type,image_id}], is_error}}` |
| POST | `/api/mcp/sessions/:sessionId/cancel` | `{}` | `202 {session_id, state:"cancelling"}` |
| DELETE | `/api/mcp/sessions/:sessionId` | – | `204` |
| GET | `/api/mcp/sessions/:sessionId/events` | `?after_seq=` | SSE (`snapshot`, `notification`, `state`, `error`, `done`, `ping`) |

`--allow-build` sessions are gated behind an explicit confirmation naming the workspace
and stating "the MCP server is not a sandbox: builds run scripts with the server
process's permissions" `[VF §4]`.

## 3. LLM harness mode

### 3.1 Providers and secrets

| Provider | Transport | Notes |
| --- | --- | --- |
| `openai-compatible` | `POST {base_url}/chat/completions` | Any OpenAI-compatible endpoint. |
| `openrouter` | OpenAI-compatible with `HTTP-Referer`/`X-Title` headers | Same body shape. |
| `anthropic` | `POST {base_url}/v1/messages` | Own body shape; adapter maps. |
| `llama-cpp` | `POST {base_url}/v1/chat/completions` (llama.cpp server) | Local CPU; vision only if the loaded model supports it. |
| `none` | – | All LLM endpoints return `409 llm_unconfigured`. |

Secrets: `LLM_API_KEY` from `.env` or `.3dcp/secrets/LLM_API_KEY` (mode `0600`). The key
is never returned by any endpoint, never logged, never written into a job record, and
never present in a child process env. `GET /api/llm/config` returns `key_present` and
`key_source` only.

Prompt/completion logging (one definition, `specs/07` §9): at `CONTROL_PLANE_LOG_LEVEL=debug`
the server logs provider request/response **shapes** and a SHA-256 **hash** of each
prompt — never the full text, never key material. Full prompt/completion text logging is
behind the separate opt-in `CONTROL_PLANE_LOG_PROMPTS=1` (default off; `specs/01` §14) and
is the only way full text reaches a log.

### 3.2 Drafting `.geo` / `.rhai` from a description

`POST /api/llm/draft` → writes one file through `POST /api/files/write` semantics and
returns the content. It does **not** build; the user (or an iteration session) runs the
build.

Prompt contract (assembled server-side from verified sources only):

1. `script_api.preamble` (metres, Y up, front +Z, degrees; points; colours; `fn build()`
   returns a mesh/object/list; **whole numbers divide to whole numbers**; functions see
   only their arguments and `global::CONSTANT`) `[CAP]`.
2. Model contract: `fn build()` with zero parameters, no trailing `;`; optional hooks by
   name+arity; the nine metadata constants; `import "name" as alias;` resolves from the
   importing file's own directory and imported constants must be `export const`;
   `vary("name", default)` knobs `[VF §2]`.
3. The `.geo` statement set, shape dimension table, part-line grammar and limits
   (tessellation 3..512, unique names, ≥ 1 part, `expect` is height-only) `[CAP geo_language]`.
4. The list of allowed Rhai function paths from `[CAP] script_api.functions` (403 entries)
   — the model may only call names from this list.
5. The image boundary sentence for route B: "The attached image is a visual reference
   only. GeoMeshy has no image-to-3D path; you are writing code that produces geometry."
   `[VF §6]`
6. The discovery hint: prefer `geomeshy tools --query` / `geomeshy api` semantics and
   the 6-category / 24-match cap `[VF §5]`.

**Hallucination guard (deterministic, pre-write):** every `.rhai` function call in the
draft is matched against `[CAP] script_api.functions[].flag_or_var` (plus the `mesh.`/
`sdf.`/`o.` receiver forms present in that list) and against the `.geo` statement set for
`.geo` drafts. An unknown call makes the draft fail with
`422 validation_failed` / `details.unknown_calls[]` and **nothing is written**. The
guard is a name check only; it never claims a default or range that GeoMeshy does not
print (`script_api.note`).

### 3.3 Iterate → critique → repair loop

`POST /api/llm/sessions` runs a bounded loop and streams it over SSE.

Per iteration *n*:

1. **draft** — write `iter_<NN>_<slug>.<ext>` into the workspace root
   (`overwrite: false`; existing name → new slug or `409 conflict`). Iteration files
   import the previous one, matching the verified METHOD.md pattern
   `import "iter_NN" as base;` `[IDX]`.
2. **build** — a `build` job for the new file with an explicit `--out` inside the
   workspace's writable root.
3. **read** — collect the artifacts `<stem>.png` (contact sheet) and `<stem>.json`
   (report). The report supplies `checks`, `triangles`, `size_m`, topology counters and
   `quality.schema` `[VF §3]`.
4. **critique** — one multimodal call with the PNG (as an image input) plus the report
   JSON and the original description; the model returns structured findings
   (`blocker|major|minor|nit`, area, message, proposal). Route B applies here.
5. **repair** — the next iteration's draft is produced from the findings; the loop stops
   when there are no `blocker`/`major` findings, when the iteration budget is exhausted,
   or when the user cancels.
6. **compare** — `geomeshy compare <baseline.json> <candidate.json>` with
   `--min-triangle-ratio` (default 0.6) plus `--allow-change`/`--allow-removal` for parts
   the critique declared intentional. Both reports must carry `quality.schema == 2`, and
   exit 1 means "not ok" `[VF §1]`. The compare result is attached to the iteration as
   `verdict`.

Budgets (frozen defaults): `max_iterations` 8 (request may lower), `max_wall_ms`
1 800 000, `max_tokens` per call from config, one `build` job at a time. Cancel stops the
loop after the current job is cancelled.

The session is created with `confirm_untrusted: true` (`specs/01` §8.6) — the single
acknowledgement covering every LLM-drafted file the session writes and executes
(`specs/07` §4); per-iteration builds inherit it and never re-prompt. Each written file
is recorded with origin `llm-drafted` in the origin ledger (`specs/01` §15).

Every file write goes through the file API; every GeoMeshy call goes through the job
runner; the harness itself spawns nothing.

### 3.4 Diagnosis

`POST /api/llm/diagnose` takes a `job_id` and returns
`{diagnosis:{failure_kind, summary, likely_causes[], proposals[]}, confidence}`.

Inputs: `argv`, `exit_code`, `failure_kind`, `details` (stderr tail, failed checks),
the report JSON when present, and the model source (read through the file API, capped).

Proposal shape: `{title, detail, patch?:{root_id, rel, content}, argv_hint?:string[]}`.
A `patch` is **never applied automatically** — the UI shows a diff and requires an
explicit apply, which goes through `POST /api/files/write` with `overwrite: true` and
`confirm_overwrite: true` (`specs/01` §8.4). `confirm_overwrite` acknowledges replacing
an existing file; it is unrelated to the execution confirmation (`specs/07` §4).

Verified failure vocabulary the diagnosis may use: `error: unknown command …` /
`error: unknown option --<name>` / `error: tools: use --query TEXT` (exit 2) `[PROBES]`;
"failed check" (exit 1, artifacts still written) `[VF §1]`; `STYLE must be "studio" or
"toon"` is a **stale** error string in two places although `toon-advanced` is accepted
`[VF §8]` — the diagnosis must not treat that message as proof that `toon-advanced` is
invalid.

### 3.5 What the LLM harness must never do

- Never claim GeoMeshy generated geometry from an image.
- Never invent a flag, default or range: any flag it mentions must exist in `[CAP]` for
  that command, otherwise the proposal is rejected with `details.unknown_flags[]`.
- Never write outside the session's writable root.
- Never run a command itself; it only proposes argv hints that the job runner validates.

## 4. System 1 decision adapter

### 4.1 Purpose

System 1 is the fast, cheap decision layer: parameter auto-set suggestions, "is this
failure actionable" triage, iteration verdicts, and yes/no gates in the UI. It must be
swappable, must never block the UI, and must degrade to a deterministic heuristic.

### 4.2 Frozen normalized contract

Request (`SystemOneRequest`) and response (`SystemOneResponse`) are frozen in
`specs/01` §8.7. Rules:

- `kind: "choice"` → exactly one `choice` result **and** one `score` result.
- `kind: "score"` → exactly one `score` result.
- `kind: "yesno"` → exactly one `probability` result with `yes + no === 1` (±1e-6).
- `confidence` and `score.value` are in `[0,1]` unless `scale` widens them.
- `fallback_used: true` whenever the configured provider did not answer.
- `provider` and `model` always name what actually produced the answer.
- The adapter is pure with respect to the request: same normalized request + same
  provider config → same response (the heuristic is fully deterministic; remote
  providers may vary and must say so via `warnings`).

**UNVERIFIED — upstream shape.** TypeSafe AI Jev's `/v1/systemone` request/response field
names are not verified in this repository. The provider adapter must therefore map our
normalized shape to the upstream shape through a **configurable field map** shipped as
`server/src/system1/providers/<provider>.map.json`, and that file must carry
`"verified": false` plus the verification step. Verify: read the vendor's published API
reference, then issue one `choice`, one `score` and one `yesno` call with a real key and
record the raw responses under `docs/` before flipping the flag.

### 4.3 Providers

| `provider` | Endpoint | Auth | Default | Notes |
| --- | --- | --- | --- | --- |
| `heuristic` | none | none | **yes (default)** | Deterministic rules in §4.4. Always available. |
| `typesafe-jev` | `{SYSTEM1_BASE_URL}/v1/systemone` | bearer `SYSTEM1_API_KEY` | no | Target contract; field map `UNVERIFIED`. |
| `span-02` | `UNVERIFIED` | bearer | no | Verify vendor base URL, model id and response shape before enabling. |
| `cloudflare-clef` | `UNVERIFIED` | bearer / account token | no | Same verification requirement. |
| `gemini-decision-2` | `UNVERIFIED` | API key | no | Same verification requirement. |
| `local-encoder` | `UNVERIFIED` (local CPU encoder) | none | no | No encoder is installed on either host and there is no GPU `[ENVLOG]`; verify a model + runtime exists before enabling. |

Every non-heuristic provider is **disabled unless explicitly configured** (provider,
base URL, model, key). Configuration errors, timeouts, HTTP errors and malformed
responses all fall back to the heuristic with `fallback_used: true` and a `warnings[]`
entry carrying the provider error **code** only (never a response body, never a key).

### 4.4 Deterministic heuristic fallback (default)

Pure function `heuristic(request): SystemOneResponse`. No clock, no randomness, no I/O.

**suggest-params rules** (all values are verified defaults; the source column is the
authority):

| `param_id` | Suggested value | Condition | Confidence | Source |
| --- | --- | --- | --- | --- |
| `render.style` | model `STYLE` constant if readable, else `studio` | always | 0.70 / 0.55 | `[CAP model.constants]` |
| `render.size` | `512x512`; `960x816` with preset | preset absent/present | 0.60 | `[VF §1]` |
| `render.view` | `three_quarter`; `front` when the intent mentions comparison | always | 0.55 | `[VF §1]` |
| `render.ss` | `2`; `1` when a pixel path is requested | always | 0.70 | `[VF §1]` |
| `render.pixel-scale` | `3` | only with `--preset` | 0.70 | `[VF §1]` |
| `photo.samples` / `turntable.samples` / `vary.samples` / `bake.samples` | `48` / `24` / `12` / `2` | per command | 0.65 | `[VF §1]` |
| `photo.size` / `turntable.size` / `vary.size` | `960x720` / `480x480` / `360x360` | per command | 0.65 | `[VF §1]` |
| `look.views` | `front, side, back, three_quarter` | always | 0.70 | `[VF §1]` sheet defaults |
| `look.size` | `420` | always | 0.60 | `[VF §1]` |
| `turntable.frames` / `turntable.seconds` | `36` / `4` | always | 0.60 | `[VF §1]` |
| `vary.count` | `12` | only when a range knob is used | 0.55 | `[VF §1]` |
| `uv.size` / `bake.size` | `1024` | always | 0.70 | `[VF §1]` |
| `uv.padding` / `bake.padding` | `4`, or `min(4, size/128).max(1)` when `size` is set | always | 0.55 | `[VF §1]` |
| `uv.hard-angle` / `bake.hard-angle` | `50.0` | always | 0.60 | `[VF §1]` |
| `uv.max-stretch` / `bake.max-stretch` | `1.35` | always | 0.60 | `[VF §1]` |
| `bake.maps` | `color,ao,normal` | always | 0.70 | `[VF §1]` |
| `bake.rays` | `64` | always | 0.60 | `[VF §1]` |
| `compare.min-triangle-ratio` | `0.6` | always | 0.70 | `[VF §1]` |
| `critic.view` | `front` | always | 0.60 | `[VF §1]` |
| `beauty.device` | `cpu` | always (no GPU on this machine) | 0.80 | `[ENVLOG]` |

**Never auto-settable** (returned in `rejected[]` with `reason`): every `path`
parameter; every `repeatable` parameter; every `required` parameter (`vary.set`,
`mcp.workspace`); every `switch` parameter; `enum-or-pair` custom `YAW,PITCH` values;
any parameter whose `mode_tier` is above the requested tier; any parameter the user has
locked (`reason: "locked"`); any parameter whose current `source` is `user`
(`reason: "user_override"`).

**Other heuristic kinds**

| Kind | Rule |
| --- | --- |
| `score` | `value = clamp(1 - normalizedDistance(target, candidate), 0, 1)` where the distance function is declared by the caller in `context.metric` (`triangles`, `size_m.height`, …); ties → 0.5. |
| `yesno` | `yes = clamp(base + Σ rule weights, 0.01, 0.99)`, `no = 1 - yes`; the rule table is explicit and versioned in code, not learned. |
| `choice` (non-param) | First option whose declared precondition in `context.preconditions` holds; `confidence = 1 / (1 + number of satisfied alternatives)`. |

### 4.5 Runtime behaviour

| Aspect | Rule |
| --- | --- |
| Timeout | `SYSTEM1_TIMEOUT_MS` default 4 000; hard cap 15 000. |
| Concurrency | max 4 in-flight requests; extra requests reuse the cache or fall back. |
| Cache | 10-minute TTL keyed by `sha256(normalizedRequest + provider + model)`; cleared when the System 1 config changes. |
| Retries | none (System 1 must be fast; a retry defeats the purpose). |
| Observability | counters only (`requests`, `fallbacks`, `errors`, `latency_ms` histogram); never log prompts or payloads at info level. |
| Redaction | `context` may contain: model stem, tier, parameter ids and their verified defaults, report metrics (`triangles`, `size_m`, `checks`, topology counters), and user intent text capped at 2 000 characters. It must never contain keys, absolute paths outside roots, or full file contents. |
| Offline | With no network and provider ≠ `heuristic`, every call falls back; the UI shows `fallback_used` so the badge never claims a model. |

## 5. Acceptance criteria (harness and System 1)

1. A mocked-runner integration test proves: argv equals the argv preview, exit 0/1/2 map
   per `specs/01` §9.1 (`check_failed` only with a failing report; `model_error` for
   report-less exit 1 and for non-usage exit 2; `usage_error` for the known usage
   patterns), artifacts are still reported for exit 1, and a `unknown option` stderr
   line raises the schema-drift warning.
2. Cancel on Linux leaves no descendant process (verified with a stub binary that spawns
   a child); the Windows path uses `taskkill /T /F` and is marked **UNVERIFIED** until a
   Windows geomeshy binary exists.
3. A timeout produces `timed_out` with the configured `timeout_ms` in `details` and no
   surviving process.
4. SSE delivers `snapshot` → `state`/`stdout`/`stderr`/`artifact` → `exit` → `done`, and a
   client reconnecting with `after_seq` receives no duplicate lines.
5. The MCP bridge lists exactly 4 tools without `--allow-build` and 12 with it, refuses
   `--allow-build` unless the session was created with it, rejects `../` arguments, and
   surfaces a PNG image block.
6. An LLM draft containing a function name absent from `[CAP] script_api.functions` is
   rejected **before** any file is written.
7. An iteration session writes `iter_01_*`, builds it, reads `<stem>.png` +
   `<stem>.json`, produces findings, writes `iter_02_*`, and runs `compare` against the
   baseline report; cancelling stops after the current job.
8. A diagnosis for the `[PROBES]` unknown-option case names `unknown_option` and does not
   claim the stale `STYLE must be "studio" or "toon"` string means `toon-advanced` is
   invalid.
9. With `SYSTEM1_PROVIDER=heuristic`, `POST /api/system1/suggest-params` returns the §4.4
   table values, `fallback_used: false`, and identical output for identical input.
10. With a provider configured but unreachable, the response is the heuristic's, with
    `fallback_used: true` and a `warnings[]` code — never an error, never a hang.
11. No LLM or System 1 key appears in any API response, job record, log line, or child
    process env (grep-based test in `specs/07`).
12. The pre-spawn import scan rejects a model importing `"../sibling"` (and an absolute
    import) with `422 validation_failed` / `details.imports[]`, and nothing spawns; a
    Linux smoke test covers `import "../sibling"` (`specs/07` §4, §10.4).
