# Handoff — 3D Control Plane (GeoMeshy dashboard)

Last updated: 2026-12-26

## Snapshot

- **Repo:** `https://github.com/d33pstatetech-stack/open3d_dashboard.git` (private), branch `main`.
- **Latest commit:** `7b432b2` (app + specs + tests + reviews); base scaffold `4df68e7`. `handoff.md` is added in the commit after that.
- **Project:** `C:\Users\noobdenial\Documents\AI_Tools\OpenCode\3d-control-plane` (Windows host; code targets Linux first, Windows where practical).
- **Original GeoMeshy clone (read-only):** `C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\GeoMeshy`, HEAD `e8dbc00cc58ccf3a44dd7138e48ce168caa5fc31`. Never modify it; the committed tree does not include it.
- **Status:** local app builds and Windows tests pass, but this is **not release-ready** — see review findings below.

## Environment

- Windows portable Node/npm: prepend `C:\Users\noobdenial\tools\node-v26.15.1-win-x64` to `PATH`.
- Browser tests: Playwright with installed Edge (`CONTROL_PLANE_BROWSER_CHANNEL=msedge`).
- Linux verification host: `dev@192.168.1.222` (firewall allows port 22; no verified key-based access yet). The earlier SSH password appeared in a session transcript and **must not be reused**; rotate it and use a securely handed-off key. Clone/mirror path there: `/home/dev/projects/3d-control-plane`; GeoMeshy binary: `/home/dev/projects/geomeshy-src/target/debug/geomeshy`.
- Full command history and created files/processes: `docs/environment-log.md`. Measured results: `VERIFICATION.md`.

## What exists

- **Server** (`server/src`): Hono/Node API with loopback-only startup (`CONTROL_PLANE_HOST=127.0.0.1` required), Origin gate for mutations, jobs planner/runner with SSE logs/cancel/artifacts, file roots browser with previews, image reference store (upload/fetch), heuristic System 1, MCP/skills/tools registry + OpenCode JSONC export, secrets store, adapter registry with built-in GeoMeshy adapter and disabled Blender placeholder.
- **Web** (`web/src`): Vite/React/Tailwind/Three.js UI — tool tabs, schema-driven Fast/Balanced/Advanced forms with tooltips, jobs drawer, dual-mode file browser, literal-source HTML preview, MCP/skills panel, export preview dialog, settings/secrets.
- **Shared contract:** `shared/contract.ts`.
- **Artifacts/docs:** `specs/01`–`07`, `docs/geomeshy-capabilities.json`, `docs/cli-captures/`, `reviews/code-review-00-specs.md`, `reviews/code-review-01.md`, `reviews/code-review-02.md`, `kanban/board.json` + rendered `KANBAN.md` (regenerate with `tools/render-kanban.mjs`), `VERIFICATION.md`, `.env.example`, `config/.env.example`, `README.md`.
- **Tests:** `tests/unit`, `tests/integration`, `tests/security`, `tests/ui/smoke.spec.ts` (Playwright). `tools/verify-linux.sh` runs the Linux verification sequence against an isolated data dir and stops its server on exit.

## Verification state (as of handoff)

- Windows: `npm run typecheck`, `npm run lint`, `npm run test` (27 unit + 3 integration + 3 security), `npm run build`, `npm run test --workspace web` (6), and 10/10 selected Edge UI tests against the real local API on `127.0.0.1:4318` passed on the latest tree at that time. The real-binary UI test (`a real build matches argv preview`) was excluded because no verified Windows GeoMeshy binary exists.
- Linux: earlier production build/CLI smoke passed (36 triangles, exit 0, artifacts exposed, SPA HTTP 200, parent-import fixture refused before spawn), but it predates the latest tree. **The latest full Linux browser-to-CLI/GLB run has not been done.**
- Not verified: provider-backed LLM (and see finding H3 — not implemented), experimental Python Route A (intentionally disabled), non-heuristic System 1 providers, MCP bridge sessions (disabled), full endpoint coverage, restart persistence, process-tree cancellation details.

## Adversarial review — fresh full-tree review (uncommitted tree vs `4df68e7`)

Reviewed at commit content of `7b432b2`; no fixes applied yet. Findings in triage order.

### High

1. **H1 — SSRF blocklist bypass via IPv4-mapped IPv6 literals.** `server/src/security/ssrf.ts:42-43, 64-71`. WHATWG `URL` canonicalises `http://[::ffff:127.0.0.1]:4317/` to hostname `::ffff:7f00:1` (verified with Node). `blockReasonForAddress` only matches the dotted `::ffff:a.b.c.d` form; the hex form falls through the IPv6 branch and returns `null` (allowed). Reachable from `POST /api/images/fetch` (enabled by default: `config/env.ts:172`) and from adapter registration `capabilities.kind:"url"` (`adapters/register.ts:110-137`), where an HTTPS endpoint can redirect a hop to `http://[::ffff:169.254.169.254]/` (`ssrf.ts:216-238`). Fix: decode embedded-IPv4 hex forms in `blockReasonForAddress`; add tests using URL-parsed literals, not raw strings.
2. **H2 — File write/upload overwrite silently; contract mismatch.** `specs/01-architecture.md:475` specifies `POST /api/files/write` body `{root_id, rel, content, overwrite:false, confirm_overwrite?:true}` and `201 FileEntry`, with `409 conflict` + `confirm_overwrite_required` when overwriting without confirmation. Live code (`http/app.ts:382-389, 886-891`) ignores `overwrite`/`confirm_overwrite`, always overwrites, and returns `{ok, path}`. `POST /api/files/upload` (`app.ts:399-409`) also overwrites existing targets silently. Fix: honour the fields, return 409/FileEntry per spec.
3. **H3 — LLM drafting/iteration cannot work even when configured; errors are misleading.** `app.ts:498-511`: `/api/llm/draft` checks config, runs `guardDraft`, then returns `draftResult(content)` unchanged — never calls a provider. `app.ts:513-541`: `critique`, `diagnose`, `llm/sessions`, session events/cancel call `requireConfigured` then unconditionally throw `llm_unconfigured` ("no LLM provider is configured"), which is false once configured. Route B is still advertised as "always available; needs a configured LLM provider" (`features/images.ts:85-94`). Fix: implement the provider call path or return an explicit "not implemented in this build" code and stop asking for configuration.

### Medium

4. **M1 — Rhai import scan is regex-based and bypassable.** `server/src/security/imports.ts:32` anchors `import "..." as alias;` at line start with exact spacing/double quotes. A statement like `let a = 1; import "../evil" as e;` (or alternate spacing/quoting) is missed. Executable model inputs are positional-only (verified: only `path` params are `--out`, `--png`, `--landmarks`, `--workspace`), so `plan.ts:550-563` scope is adequate. The scan is documented as defense in depth, not containment, but should tokenise and cover same-line/variant syntax; add tests.
5. **M2 — Job restart persistence and delete are missing.** `index.ts:64` calls `runner.markInterrupted()` on an empty in-memory map; persisted `.3dcp/jobs/<id>/job.json` is never reloaded (`specs/01:779-783` requires marking `queued|starting|running|cancelling` jobs `interrupted` with `failure_kind:"interrupted"` and `details.reason:"server_restart"`). `DELETE /api/jobs/:jobId` (`app.ts:264-267`) does nothing. `runner.ts:407-418` persist is write-tmp + rewrite-target, not atomic rename.
6. **M3 — OpenCode export diverges from spec.** In `features/mcp.ts`: deleted app-written servers are never removed from the target (`mergeJsonc:246-275` only inserts/replaces); foreign import + per-target `export-state.json` tracking (`specs/05:205-213`) is not implemented (`imported` flag at `mcp.ts:46` is dead); deprecated `skills` object form `{paths, urls}` should convert losslessly and otherwise block with `block_reason:"skills_form_unconvertible"` (`specs/05:215-217`), but code blocks all non-arrays with a generic `export_blocked`; whole-object replacement warning (`[OC-MCP]`, `specs/05:225-228`) is missing; `identity` is listed in `REMOTE_EXPORT_KEYS` but never emitted; `notes` stored as `string[]` (`:102`) vs spec string. Apply-side hardening (fingerprint, `sha_mismatch`, 0o600 atomic write, backup-only-if-existed, target eligibility) looks correct.
7. **M4 — Manifest `env.inject` accepted unvalidated and silently ignored.** `adapters/register.ts:388-391, 441` only type-checks a string map; names like `LD_PRELOAD`/`PATH` pass `FORBIDDEN_ENV_NAME` in `security/child.ts:25`. Currently dead: runner injects only `TMPDIR/TEMP/TMP` (`runner.ts:206`), health probe uses `passThrough` only (`registry.ts:321-324`), patch preserves stored `inject` (`registry.ts:276`). Either reject the field or allowlist names before wiring it. Also tighten `buildChildEnv` inject name check (`child.ts:56-63`).
8. **M5 — Adapter PATCH bypasses validation; image-route state inconsistent.** `registry.ts:223-233` merges `binary` strings without absolute/exists checks and without re-validating health argv; `registry.ts:279-282` casts `imageRoutes` unchecked. `registry.ts:540-548` treats `availability.kind === "always"` as **unavailable**, so route B is disabled in tool summaries while `GET /api/images/routes` (`app.ts:421-425`, which also ignores `?tool_id=`) returns it enabled. `reconcile` only probes adapters with `lastHealth === null`, so `/api/diagnostics/run` never re-probes failed adapters.
9. **M6 — `max_jobs` advertised but unenforced.** `env.maxJobs` (default 2, `config/env.ts:63,169`) returned in `/api/meta` (`app.ts:122`); `JobRunner.start` has no concurrency check or queue. Unbounded concurrent spawns from a loopback client.
10. **M7 — Path handling Linux gaps; unused entry-name guard.** `security/paths.ts:93-99` normalises `\` to `/` on all platforms and rejects `^[A-Za-z]:`; legitimate Linux names containing `\` or starting with `X:` become unreachable. `validateEntryName` (`paths.ts:113`) has no callers, so upload `file.name` (`app.ts:406`) and rel segments never get reserved-name/trailing-dot checks. Make separator normalisation platform-conditional and use the name validator.

### Low

- **L1** `security/trust.ts` is dead (`mark` never called) and its docstring contradicts the reconciled policy (app-written does not confer trust); behaviour is conservative.
- **L2** `/api/files/stat` (`app.ts:324-330`) enumerates up to 5000 entries and string-matches `rel` → `not_found` for later entries; hidden/symlink entries skipped (`features/files.ts:123`). Resolve the single entry instead.
- **L3** `JobArtifact.sha256` is always `""` (`runner.ts:359-367`); artifact watch only for directory outputs.
- **L4** `PUT /api/llm/config` accepts arbitrary `key_name` (`features/llm.ts:75-76`), then `GET /api/llm/config` calls `readSecret(secretsDir, key_name)` (`app.ts:486-495, 867-874`) → `has_key` file-existence oracle via traversal. Allowlist secret names.
- **L5** Contract residuals (also in `VERIFICATION.md`): live export preview returns `sha256` and apply requires 64-hex even for a missing target vs spec nullable `expected_sha256`; `SetupState` emits duplicate `docs_ref`+`docsRef` (`registry.ts:616-624`); `System1Decision` flat in `shared/contract.ts:619-629` vs richer `specs/01` §8.7; `ExportDiff.diff` is an index-aligned `-`/`+` string (`mcp.ts:281-292`), not unified diff.
- **L6** Origin dev check uses `NODE_ENV !== "production"` instead of `CONTROL_PLANE_DEV=1` (`app.ts:73-76`); absent `Content-Type` skips the JSON content-type check (`app.ts:82`).
- **L7** Small mismatches: `PATCH /api/mcp/servers/:id` creates if missing (`app.ts:597-603`); `/api/mcp/export/targets` hardcodes `exists`/`writable` (`app.ts:722-731`); `/api/images/routes/A/run` unreachable `untrusted_script_confirmation_required` branch (`app.ts:474-483`); `Content-Disposition` filename unescaped (`app.ts:364`).

### Checked and sound

- HTML artifacts: `/api/files/raw` serves `.html` only as `attachment` with sandbox CSP, forces attachment on direct navigation (`app.ts:355-365`); UI renders HTML as literal `<pre>` source (`web/src/ui/Files.tsx:51-58`); no `innerHTML`/`dangerouslySetInnerHTML` in `web/src`.
- Export apply gate: requires `confirm === true` + hex fingerprint, stale `sha_mismatch`, global ack (`mcp.ts:311-323`, `app.ts:745-765`); UI requires reviewed checkbox + fingerprint (`web/src/ui/Registry.tsx:84-94`).
- Subprocess shape: `shell:false`, argv arrays, NUL guard, env pass-through allowlist, POSIX process-group kill, Windows `taskkill /T` (`security/child.ts`, `runner.ts:380-405`).
- Path containment: canonical root re-check, `..`/absolute/drive rejection, symlink-escape walk, canonical post-check, protected/writable checks (`security/paths.ts`).
- Mutation Origin gate and loopback-only startup (`app.ts:65-93`, `index.ts:25-27`).

### Review caveats

- Test matrix was not rerun during the review; last recorded Windows run was green. Review findings are static analysis plus one Node URL-normalisation probe for H1. H1 was not exercised against a live loopback listener. M1's same-line import bypass assumes Rhai accepts `import` after another statement on the same line (could not run GeoMeshy here).

## Policy decisions to preserve

- Keep the original GeoMeshy clone unchanged; all work stays in the dashboard project.
- Server binds only `CONTROL_PLANE_HOST=127.0.0.1`; `CONTROL_PLANE_TOKEN` does not enable other hosts.
- Python Route A stays disabled even if `NEURAL_LAB_PYTHON`/`SF3D_PYTHON` is configured; no subprocess starts until a runner contract is verified.
- App-written/LLM/uploaded `.geo`/`.rhai` models require `confirm_untrusted: true`; there is no persistent file-origin ledger and app-owned storage does not confer trust.
- Rhai import scanning is best-effort defense in depth, not a sandbox. Only run trusted models and dependencies.
- `VITE_API_MOCK=1` is opt-in fixtures only and is not live verification; core GeoMeshy is not image-to-3D.
- Do not reuse the old SSH password from the earlier transcript; provision key-based access.

## Suggested next steps (priority order)

1. Fix H1 (SSRF mapped-IPv6) with URL-based tests; fix H2 (overwrite confirmation contract); decide H3 (implement LLM provider path or explicitly disable/mark unimplemented).
2. Address M1–M3: tokenise import scan; load persisted jobs at startup / mark interrupted / implement delete; complete export semantics (removal of app-written entries, foreign import + `export-state.json`, skills conversion, warning, identity).
3. Address M4–M7 (manifest inject validation, PATCH validation + image-route consistency, enforce `max_jobs`, platform-conditional path handling + use `validateEntryName`).
4. Clear Low findings and contract residuals (L1–L7); regenerate `KANBAN.md` via `node tools/render-kanban.mjs` if board statuses change; update `VERIFICATION.md` and `docs/environment-log.md`.
5. Run the full Windows matrix: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npm run test --workspace web`, and Playwright Edge UI tests against an isolated server.
6. With rotated SSH/key access: sync source to `/home/dev/projects/3d-control-plane` (preserve runtime state), run `GEOMESHY_BIN=/home/dev/projects/geomeshy-src/target/debug/geomeshy bash tools/verify-linux.sh`, then full Chromium smoke including job SSE and GLB rendering (`npx playwright install --with-deps chromium`). Record tested revision and real exit status.
7. Recheck the original GeoMeshy clone is unchanged before final sign-off; update `VERIFICATION.md`, `KANBAN.md`, `reviews/`, and commit/push.

## Useful commands

- Render board: `node tools/render-kanban.mjs`
- Typecheck/lint/test/build: in project root with portable Node on `PATH`: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npm run test --workspace web`
- Isolated local UI run: start built server with `CONTROL_PLANE_DATA_DIR=<temp>`, `CONTROL_PLANE_HOST=127.0.0.1`, `CONTROL_PLANE_PORT=4318`, `CONTROL_PLANE_URL=http://127.0.0.1:4318`, `CONTROL_PLANE_BROWSER_CHANNEL=msedge`, `VITE_API_MOCK=0`, then `npm run test:ui -- --grep-invert "a real build matches argv preview"`.
- Linux verification: `GEOMESHY_BIN=/home/dev/projects/geomeshy-src/target/debug/geomeshy bash tools/verify-linux.sh`
