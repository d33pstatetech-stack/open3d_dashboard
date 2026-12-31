# MapSynth harness and System 1 — frozen contract

Status: **FROZEN CONTRACT** (addendum to `specs/04-harness-and-system1.md`). Reuses the
deterministic subprocess harness, SSE streaming, cancel semantics and the System 1
decision adapter unchanged; this file freezes only MapSynth-specific behaviour.
Provenance: `[MCAP]` = `docs/mapsynth-capabilities.json`, `[MSRC]` = MapSynth clone source
at `f214b8b`, `[A01]` = `specs/01-architecture.md`, `[ADP]` = `specs/mapsynth-adapter.md`.

## 1. Subprocess harness

Inherited from `[A01]` §9/§10 and `[ADP]` §4/§5/§6/§8: argv arrays, `shell:false`,
subcommand allowlist, help-token guard, explicit `--out`, pinned cwd, per-command
timeouts, tree-kill cancel, orphan reaping, SSE event names (`snapshot`, `state`, `stdout`,
`stderr`, `artifact`, `exit`, `error`, `done`, `ping`), job states.

MapSynth-specific harness rules:

1. **Exit-code mapping (frozen; `[MCAP] limits.control_plane.exit_code_mapping`):**
   - `0` → `succeeded`.
   - `101` → `failed`; `failure_kind: "model_error"` when stderr matches `/panicked at/`
     (Rust panic — every CLI error path panics: unknown material/preset/knob/template,
     missing required flags, unwritable dirs; `[MSRC] src/bin/mapsynth.rs` uses
     `expect`/`panic!` throughout), else `"unknown"`.
   - any other non-zero → `failed` / `"unknown"`.
   - **No `check_failed`**: MapSynth writes no JSON report; the GeoMeshy report-parsing
     branch of `[A01]` §9.1 does not apply.
   - **No `usage_error` exit-2 class**: the CLI has no clap-style usage errors; a missing
     required flag is a panic (101).
   - Panic messages are surfaced in `diagnose` via `details.error_line` = the first
     `panicked at '<msg>'` line.
2. **Partial artifacts:** a panic can occur after some files were written (maps are saved
   one by one). The runner's final artifact scan (`[A01]` GM-093 behaviour) reports
   whatever exists; the job still fails.
3. **No browser children, no GPU:** all nine commands are CPU-only (`gpu` feature optional,
   `[MSRC] Cargo.toml`); the harness needs no `GEOMESHY_BROWSER`-style dependency. Tree
   kill still applies (defence in depth).
4. **Env:** child env = `[ADP]` §2 passthrough + per-job TMPDIR override. `MAPSYNTH_*`
   vars are server-side only and never injected into the child (the CLI reads no runtime
   env vars — `[MIDX]` D11).
5. **Health probe:** `[<binary>, "list"]`, exit 0 + list-format regex (`[ADP]` §1). Never
   `--version`/`--help` (they would run `gen` — `[MIDX]` D7).

## 2. Cancel/timeout notes

- `fit` is the long pole (default 3 600 000 ms, cap 7 200 000 ms — policy numbers; MapSynth
  states no internal limit). Cancel during a fit leaves a partially-written crate preset
  **only when the crate-write gate was open**; the gate (`[ADP]` §6) is the protection.
- Timeout kill uses the `[A01]` §9.4 sequence; a killed `fit` cannot corrupt the shipped
  preset library of the running binary (presets are compiled in, `[MSRC] build.rs`), only
  the on-disk `presets/` copy of a writable checkout.

## 3. LLM harness (frozen scope)

| Route | MapSynth behaviour |
| --- | --- |
| `POST /api/llm/draft` | `tool_id: "mapsynth"` → `422 validation_failed`, `details.reason: "no_script_language"` — MapSynth has no `.geo`/`.rhai` text-artefact language. v1 does not LLM-draft `.preset` files (knob semantics are engine-specific; a hallucinated knob panics the CLI — `[MSRC] src/bin/mapsynth.rs:290` "no knob"). |
| `POST /api/llm/diagnose` | **Supported.** Input: job id. The diagnosis prompt receives: the argv, exit code, first panic line, the command's `[MCAP]` notes/tooltip tradeoffs, and the preset inventory (names only, capped). Known failure shapes to encode: unknown preset name (suggest inventory matches), unknown material name, missing refs files (list the §7 adapter matrix expectations), `--size-m` panic, unknown knob (`no knob <k>`), unknown template, `scan needs a disp map`, `--refs DIR` panic. Proposals may include corrected argv hints (validated through argv-preview, never spawned directly). |
| `POST /api/llm/critique` | **Supported** for A/B review: baseline/candidate = the refs scan maps + the grown maps or an `ab_<material>.png` sheet, with `ab.md` rows as text context. Images are passed as image refs per `[A01]` §8.6 (subject to the same SSRF/upload rules; refs files are local, never fetched). |
| `POST /api/llm/sessions` | Not offered for MapSynth in v1 (no iterate-build loop: the artefacts are maps, judged by `ab`, not by a build/critique cycle with reports). The UI hides the session affordance for `tool_id=mapsynth`. |

Keys remain server-side only (`[A01]` §8.9); no MapSynth-specific secret names are
introduced.

## 4. System 1 decision adapter (frozen scope)

The normalized contract (`[A01]` §8.7: `choice|score|yesno`, Jev `/v1/systemone`-compatible
shape, deterministic heuristic fallback, UNVERIFIED upstream field names) is unchanged.
MapSynth adds **suggestion scope** for `POST /api/system1/suggest-params`:

| Command | Suggestable params | Heuristic rules (deterministic) |
| --- | --- | --- |
| `gen` | `size`, `seed` | size: 1024 unless the user's last job at this root used a different size (sticky-default, confidence 0.4); seed: random-in-range is never "suggested" as a change — the heuristic keeps the current seed unless it equals the default (then suggests 7, confidence 0.5) |
| `preset` | `size` | same sticky-default rule |
| `cards` | `sun` | keep 14 (default) unless the last job used another elevation |
| `relief3d` | `tol`, `sun`, `eye`, `width` | keep defaults; no content-based reasoning in v1 |
| `fit` | `passes`, `engine` | passes: 3; engine: only from the GUI's explicit selection (System 1 never picks the growth engine on its own — it changes what is written to the crate) |
| `marks` | `radius` | keep 12 |

Rules:
- Locked fields (`[A01]` §8.7 / `specs/mapsynth-gui.md` §5) are never suggested over;
  suggestions for locked params are dropped into `rejected[]` with `reason:"locked"`.
- The heuristic provider is the default and the only provider exercised in v1 tests;
  provider-backed System 1 for MapSynth uses the same config/secrets as GeoMeshy.
- `system1_unconfigured` setup state behaves as `[A01]` §13.3 (fallback to heuristic).

## 5. MCP bridge

Not applicable: MapSynth has no MCP server (`mcp: null`, `[ADP]` §1). No bridge endpoints
are wired for `tool_id=mapsynth`; `GET /api/mcp/servers` never gains a MapSynth entry.

## 6. Acceptance criteria (harness/System 1)

1. A stub binary exiting 101 with `panicked at 'unknown preset foo'` produces
   `failed` + `model_error` + `details.error_line`, and `diagnose` proposes a name from the
   inventory (fixture test, no real binary needed).
2. A stub exiting 1 without a panic line → `failed` + `unknown`.
3. `llm/draft` for mapsynth → 422 `no_script_language` (unit test).
4. `suggest-params` honours locked fields and never suggests `fit.engine` changes
   (unit test); heuristic output is deterministic for identical input (golden test).
5. Cancel on a running stub job reaches a terminal `cancelled` state with the §9.4
   sequence (integration test, Linux runner).
6. No `MAPSYNTH_*` variable appears in any spawned child env (assertion in the runner
   env-allowlist test).
