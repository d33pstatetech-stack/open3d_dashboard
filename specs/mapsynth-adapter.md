# MapSynth adapter — frozen contract

Status: **FROZEN CONTRACT** (addendum to `specs/01-architecture.md`). Backend and frontend
builders implement against this file plus `docs/mapsynth-capabilities.json`. Any change
follows `specs/01` §16 change control (additive = minor; renames = breaking + `api_version`
bump).

Citation keys: `[MSRC]` = MapSynth clone source at commit
`f214b8ba8571c7a2834779e0368d5d0a961302d5` (read-only,
`C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\Mapsynth`); `[MCAP]` =
`docs/mapsynth-capabilities.json`; `[MIDX]` = `docs/mapsynth-md-index.md`; `[A01]` =
`specs/01-architecture.md`.

Method note: **no MapSynth binary was executed** (no Rust toolchain on the Windows host;
the clone has no `target/`). Every CLI fact below is static-source-verified with `[MSRC]`
line cites; runtime behaviour is UNVERIFIED until the first health probe against a real
binary.

## 1. Tool identity (built-in adapter)

| Field | Value |
| --- | --- |
| `id` | `mapsynth` |
| `displayName` | `MapSynth` |
| `summary` | `[MCAP] tool.summary` (verbatim) |
| `capabilities` | `{kind:"file", path:"docs/mapsynth-capabilities.json"}` |
| `binary` | `{name:"mapsynth"}` (PATH lookup; no `argsPrefix` — `[MIDX]` D12: the shipped form is the bare binary) |
| `health` | `{argv:["list"], expectExitCodes:[0], timeoutMs:15000}` — **never `--version`/`--help`** (`[MIDX]` D7: unknown subcommands silently run `gen` and write four materials to `./mapsynth-out` in cwd; `[MSRC] src/bin/mapsynth.rs:23-34,309-347`) |
| `outputRoots` | default proposals: `{path:<MAPSYNTH_OUT_DIR>, writable:true, label:"MapSynth outputs"}`, `{path:<MAPSYNTH_REPO_PATH>, writable:false, label:"MapSynth clone (read-only)"}`; both must pass `[A01]` §11 checks |
| `preview` | `["png"]` (see `specs/mapsynth-preview.md`) |
| `imageRoutes` | `[]` (no image-to-texture path exists; see §7) |
| `mcp` | `null` (MapSynth has no MCP server/subcommand) |
| `timeouts` | per-command table §8 |
| `env` | `{passThrough:["PATH","HOME","USERPROFILE","LANG","LC_ALL"], inject:{}}` — `TMPDIR/TEMP/TMP` overridden to the per-job temp dir per `[A01]` §14. The CLI reads no runtime env vars (`[MIDX]` D11), so nothing tool-specific is passed through. LLM/System 1 keys are never placed in a child env. |
| `state` at first run | `unavailable` (no binary resolves on either host today — UNVERIFIED whether a prebuilt binary exists; the clone has no `target/`, Windows has no Rust toolchain per `[A01]` §2). Setup card with remedy §9. |

Health success criteria: exit 0 **and** stdout contains at least one line matching
`^[a-z0-9_]+\s+\S+\s+lum\s+[\d.]+\s+slope\s+[\d.]+\s+tilt\s+[\d.]+` (the `list` format,
`[MSRC] src/bin/mapsynth.rs:38`). No version string exists — the CLI is versioned by the
captured commit `f214b8b` (`Cargo.toml` version `0.1.0`); a binary built from a different
commit is allowed but flagged "unverified build" (warning only, mirroring `[A01]` §13.2).

## 2. Environment variables (frozen)

| Var | Meaning | Default |
| --- | --- | --- |
| `MAPSYNTH_BIN` | Absolute path to the `mapsynth` binary. Highest priority. | empty |
| `MAPSYNTH_REPO_PATH` | Absolute path to the MapSynth clone. **Protected read-only root** (browsing only; never written, never a job cwd, never an `--out`). Named `…_REPO_PATH` (not `…_REPO` like GeoMeshy's) — deliberate per the MapSynth batch freeze. | empty |
| `MAPSYNTH_OUT_DIR` | Absolute path proposed as the default **writable** output root at first run (must be allowlisted; must not be inside a protected path). | empty |
| `MAPSYNTH_ALLOW_CRATE_WRITES` | `1` enables `fit` and `ab --fit` jobs (they write into the crate directory — §6). Any other value or unset = blocked. Never passed to the child process (the CLI does not read it). | empty |

Binary resolution order (mirrors `[A01]` §13.1):
1. `MAPSYNTH_BIN` (absolute).
2. `settings.mapsynth.binary` (persisted).
3. `PATH` lookup for `mapsynth` (`mapsynth.exe` on Windows), `path.delimiter` splitting, never a shell `which`.
4. Known build locations probed in order: `<MAPSYNTH_REPO_PATH>/target/release/mapsynth(.exe)`, `<MAPSYNTH_REPO_PATH>/target/debug/mapsynth(.exe)`.

Resolved path, source and probed candidates are returned in `ToolSummary` (`[A01]` §8.2).
`.env.example` / `config/.env.example` gain the four vars above as part of ticket MS-003
(spec-architect does not edit them in this batch).

## 3. Top nav tab and routes (frozen)

- **Tool tab:** the MapSynth tab is rendered by the existing tool-tab mechanism
  (`web/src/App.tsx` maps every non-builtin-excluded tool from `GET /api/tools` to a tab
  button labelled `displayName`). No new tab code path: the built-in adapter appearing in
  `/api/tools` is sufficient. Tab label: `MapSynth`.
- **Workspace routes:** unchanged (`#commands`, `#files`, `#registry`, `#harness`,
  `#images`, `#settings`, `#docs`, `#kanban`). Tool selection is client state (`tool`),
  not a URL segment; MapSynth uses the same schema-driven Commands workspace as GeoMeshy.
- **New page (EA-001):** `assets` → hash route `#assets`, nav label `External assets`,
  added to the `pages` map in `App.tsx`. Content frozen in
  `specs/external-assets-placeholder.md`.
- `#images` (Image routes) for `tool_id=mapsynth` returns an empty list and a boundary
  notice (`[MCAP] tool.image_boundary_note`); no upload/fetch affordance is offered in the
  MapSynth context.

## 4. Argv construction (frozen)

- `spawn(binary, argv, {shell:false, cwd:<job dir>, env:<§2 passthrough>, ...})` per `[A01]` §10.1.
- argv shape: `[binary, command, positional?, "--flag", value?, ...]` — command first,
  then positionals in slot order, then flags in capabilities declaration order.
- **Subcommand allowlist:** exactly `gen, ab, preset, cards, oracle, relief3d, fit, marks,
  list`. Any other first argument → `400 unknown_command` (`details.allowed`), never
  spawned. This is stricter than the CLI, which silently runs `gen` for unknown commands
  (`[MIDX]` D7).
- Help-token guard (`[A01]` §10.1) applies unchanged: no argv element equal to `--help`/`-h`;
  no `string`/`text` value starting with `-`.
- Long flag form only; `kind:"switch"` parameters emit no value and only when `true`;
  values are single argv elements, no quoting/interpolation/shell.
- Positional rules per command (`[MCAP] commands[].positionals`):
  | Command | Slot 0 |
  | --- | --- |
  | `preset`, `oracle`, `relief3d` | `text` when the value does not end in `.preset` (validated against the `[MCAP] presets.items` inventory, `^[a-z0-9_]{1,64}$`); `file` when it ends in `.preset` (resolved inside an allowlisted root per `[A01]` §11) |
  | `cards` | `text` only — shipped preset name; `.preset` paths are rejected by the dashboard (`422 validation_failed`, the CLI would panic; `[MSRC] src/bin/mapsynth.rs:153`) |
  | all others | none (`min:0,max:0`) |
- Per-parameter validation uses `[MCAP] allowed_values_or_range` + `[A01]` §10.2 types;
  control-plane ranges (stricter than the tool, documented per parameter): size `64..=4096`,
  seed `0..=9007199254740991`, sun `0..=90`, tol `0.000001..=0.01`, eye `0.001..=2`,
  width `320..=3840`, radius `1..=256`, passes `0..=10`, size-m `>0..=100`,
  scan/name stems `^[a-z0-9_]{1,64}$`, `--engine` enum `bark|rock|ground` only,
  `--set` items `^[a-z0-9_]+=<finite number>$`, `--mats` csv subset of the four core
  materials. Violations → `422 validation_failed` with `details.violations[]`.
  Strict validation also neutralises the CLI's silent numeric fallback (`[MIDX]` D8).

## 5. Output policy

Every job receives an explicit `--out` inside an allowlisted **writable** root:
`<writable root>/mapsynth/<job-id>/` (directory; created by the CLI). `cwd` is pinned to
that same directory so even a misdirected default (`mapsynth-out`, `[MIDX]` D7) cannot
escape. `marks` and `list` take no `--out` (they write nothing) but still run with cwd =
job dir. If no writable root exists → `409 no_writable_root` (`[A01]` §10.4). `out` for
commands without `--out` is `null`; `out_was_defaulted` is never true for MapSynth (the
dashboard always supplies `--out` when the command accepts it).

## 6. Crate-write gate (fit / ab --fit)

`fit` writes `<CARGO_MANIFEST_DIR>/presets/<name>.preset` and `ab --fit` writes
`<CARGO_MANIFEST_DIR>/fits/<name>.calib` — the crate directory **baked at build time**
(`[MSRC] src/bin/mapsynth.rs:298,329`), which for a stock build is the read-only clone.

- Jobs whose command is `fit`, or `ab` with `--fit` true, are rejected with
  `409 protected_path`, `details.reason = "crate_write"`, unless
  `MAPSYNTH_ALLOW_CRATE_WRITES=1`.
- When allowed, the argv preview carries the warning
  `crate_write: writes presets/<name>.preset into the MapSynth crate directory (CARGO_MANIFEST_DIR baked at build time); ensure the binary was built from a writable checkout`
  (and the `fits/<name>.calib` equivalent for `ab --fit`).
- The control plane never writes to either clone itself; with the gate open, the operator
  owns the consequence. The GeoMeshy clone is unaffected by any MapSynth code path.

## 7. Image boundary

`tool.core_accepts_image_input = false`; `imageRoutes = []`. No MapSynth command consumes
an image file as generation input. "Reference scans" are **scan sets** — Poly Haven photo
maps `<scan>_{diff,nor_gl,rough}_1k.{jpg,png}` (+ `_disp_1k` where required) — supplied as
a local directory (`--refs`), never a URL. `POST /api/images/*` is not wired to any
MapSynth parameter; if the user pastes a URL anywhere in a MapSynth context the global SSRF
rules of `specs/07` §5 apply, but no MapSynth endpoint accepts a URL in v1. The HuggingFace
**MatSynth** dataset is unrelated (`[MIDX]` D4); the External Assets page states this.

### Refs directory validation (frozen)

`--refs` must resolve (via `[A01]` §11) to an **existing directory** inside an allowlisted
root. The argv preview pre-checks file presence per command and emits `warnings[]` (never
blocks — the CLI does its own loading):

| Command | Required files in refs | Notes |
| --- | --- | --- |
| `ab` | `<scan>_{diff,nor_gl,rough}_1k.{jpg,png}` per selected material | stems from `[MCAP]` material→scan map: forest_floor→forrest_ground_01, bark→bark_willow, rock_face→rock_face_04, mud_leaves→brown_mud_leaves_01 (`[MSRC] src/lib.rs:78-83`) |
| `preset --ab`, `oracle --refs` | same as `ab`, stem = the preset's `scan` field | `oracle` additionally uses `<scan>_disp_1k.{png,jpg}`; without disp the scan comparison is skipped |
| `fit` | same as `ab`; README also lists `_disp_1k` | disp optional in code (crack-width measurement skipped without it) — `[MIDX]` D10; warn when missing |
| `marks` | same as `ab` **plus** `<scan>_disp_1k.{png,jpg}` | disp hard-required (CLI panics) — warn loudly when missing |

## 8. Timeouts (frozen; control-plane policy — MapSynth states no internal limits)

| Command | Default (ms) | Hard cap (ms) |
| --- | ---: | ---: |
| `list` (+ health probe) | 30 000 (15 000 health) | 60 000 |
| `gen`, `preset`, `cards`, `oracle` | 600 000 | 1 200 000 |
| `ab`, `relief3d` | 900 000 | 1 800 000 |
| `marks` | 300 000 | 600 000 |
| `fit` | 3 600 000 | 7 200 000 |

User `timeout_ms` may only lower the default; clamps are reported in `warnings`
(`[A01]` §12). Kill sequence per `[A01]` §9.4 (tree kill on both platforms).

## 9. Setup states (frozen ids)

| id | Condition | Severity | Remedy |
| --- | --- | --- | --- |
| `mapsynth-binary` | binary not resolved | error | "Set `MAPSYNTH_BIN` or pick the binary in Settings → MapSynth. MapSynth is a Rust crate (rust-version 1.95, `[MSRC] Cargo.toml`); build it with `cargo build --release` in a writable checkout — there is no Rust toolchain on the Windows host (`[A01]` §2), so point at a prebuilt binary or build on the Linux box." |
| `mapsynth-version` | resolved binary's provenance ≠ commit `f214b8b` (no version string exists — compare build dir/commit when detectable) | warn | "Capabilities were verified against commit `f214b8b`. Flags may differ; re-run the source capture step." |
| `mapsynth-refs-root` | no allowlisted root contains a `mapsynth-scans`-style refs directory | info | "`ab`/`fit`/`marks`/`oracle --refs` need a folder of Poly Haven scans (CC0) you download yourself; the repo stores none. Add it as a read-only root in Settings → File roots." |
| `mapsynth-crate-writes` | `MAPSYNTH_ALLOW_CRATE_WRITES` not `1` while a `fit`/`ab --fit` form is open in the GUI | info | "`fit` and `ab --fit` write into the MapSynth crate directory. They are blocked until you set `MAPSYNTH_ALLOW_CRATE_WRITES=1` and rebuild/run from a writable checkout." |
| `no-writable-root`, `no-roots` | as `[A01]` §13.3 (shared) | error | as `[A01]` §13.3 |

## 10. Capabilities serving (frozen)

`GET /api/tools/mapsynth/capabilities?sections=…` serves `docs/mapsynth-capabilities.json`
read-only with `ETag: "<sha256>"`, `Cache-Control: no-cache`, gzip when accepted, and an
in-memory mtime-checked cache (`[A01]` §7.1 mechanics). Accepted section names are exactly
the 11 top-level keys: `schema_version, generated_by, generated_from, tool, tiers,
tier_rationale, commands, presets, library, glossary, limits` (a test asserts every served
top-level key is an accepted section). `?command=<id>` filters `commands` (only with
`sections=commands`). Boot fetches `tiers,tool,commands,presets,limits`; `library`,
`glossary`, `generated_from` lazily.

Startup/QA counts asserted against `[MCAP]`: 9 commands; 43 CLI parameters
(7 fast / 16 balanced / 20 advanced; every parameter has a five-field `tooltip` with
`tooltip_quality:"curated"`); 120 presets (`{bark:22, ground:35, rock:35, masonry:28}`);
10 library entries; 20 glossary terms; `tiers.advanced.parameter_count === 43`.

## 11. Protected paths

- MapSynth clone (`MAPSYNTH_REPO_PATH`, default-detected from the batch path above):
  read-only browsing root only; no write, no `--out`, no upload, no delete, no job cwd
  → `403 protected_path` (`[A01]` §11.5).
- GeoMeshy clone: untouched by this addendum; remains protected exactly as `[A01]` §11.
- Both clones verified clean (`git status --porcelain` empty) before and after this spec
  batch; the MapSynth clone was never written.

## 12. Acceptance criteria (adapter)

1. `GET /api/tools` includes `mapsynth` with `state: "unavailable"` and setup state
   `mapsynth-binary` until `MAPSYNTH_BIN` (or a probe candidate) resolves; `state` becomes
   `ready` after a green `list` health probe.
2. Health probe argv is exactly `[<binary>, "list"]`; a stub binary that exits 0 with a
   `list`-shaped line passes; one that exits 0 printing help-like text does **not** (the
   regex must fail) — and no probe ever sends `--version`/`--help`.
3. `POST /api/tools/mapsynth/argv-preview` returns the exact argv later spawned for the
   same request; unknown subcommand → `400 unknown_command`; `--help` anywhere →
   `422 validation_failed`; `fit` without `MAPSYNTH_ALLOW_CRATE_WRITES=1` →
   `409 protected_path` (`details.reason:"crate_write"`); with the env set → preview carries
   the `crate_write` warning.
4. Every job's `cwd` and resolved `--out` are inside the job's writable root; a request
   whose `--out` resolves into either clone → `403 protected_path`.
5. Refs pre-check warnings fire for missing scan files per §7 (matrix rows), and never for
   present files.
6. Startup count assertions (§10) pass; a tampered capabilities file (e.g. 42 parameters)
   puts the adapter in `unavailable` with a setup state instead of crashing.
7. `git -C <MapSynth clone> status --porcelain` and `git -C <GeoMeshy clone> status
   --porcelain` are unchanged after the full test suite runs.
