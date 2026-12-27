# Handoff — 3D Control Plane (GeoMeshy dashboard)

Last updated: 2026-12-27

## Snapshot

- **Repo:** `https://github.com/d33pstatetech-stack/open3d_dashboard.git` (private), branch `main`.
- **Verified code commit:** `8a6b754` (`fix: remove per-job scratch directory when a job finishes or is deleted`), following `d6130df` (`fix: harden job runner, file policy, MCP export and security boundaries`), `c2986a1`, `7b432b2`, `4df68e7`.
- **Project:** `C:\Users\noobdenial\Documents\AI_Tools\OpenCode\3d-control-plane` (Windows host for editing; Linux is the primary verification target).
- **Original GeoMeshy clone (read-only):** `C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\GeoMeshy`, HEAD `e8dbc00cc58ccf3a44dd7138e48ce168caa5fc31`. Never modify it; the only change is the pre-existing `AGENTS.md` modification. The committed tree does not include it.
- **Status:** Linux full matrix and real-binary Chromium UI passed at `8a6b754`; released by pushing `main` to the private GitHub repo. Not an unqualified security sign-off — see remaining gaps below.

## Environment

- Windows portable Node/npm: prepend `C:\Users\noobdenial\tools\node-v26.15.1-win-x64` to `PATH` and invoke `npm.cmd` (PowerShell policy blocks `npm.ps1`).
- Linux host: `dev@192.168.1.222` (`AIproxbox`, Debian 13, Node `v24.24.0`, npm `11.21.3`). Key-based SSH works (`C:\Users\noobdenial\Documents\AI_Tools\config\.ssh\id_rsa`); the old password from the earlier transcript was not reused.
- Remote wrappers (outside the repo): `C:\Users\noobdenial\tools\remote\rk.ps1` (`exec` and `put`). Remote mirror: `/home/dev/projects/3d-control-plane` (non-git; preserves `.3dcp`, `workspace`, `node_modules`). GeoMeshy binary: `/home/dev/projects/geomeshy-src/target/debug/geomeshy` (`geomeshy 0.1.0`). Artifacts/logs: `/home/dev/artifacts/`.
- Windows browser tests (if needed): Playwright with installed Edge (`CONTROL_PLANE_BROWSER_CHANNEL=msedge`). Linux uses installed Chromium.
- Full command history, created files and processes: `docs/environment-log.md`. Measured results: `VERIFICATION.md`.

## What exists

- **Server** (`server/src`): Hono/Node API with loopback-only startup (`CONTROL_PLANE_HOST=127.0.0.1`), Origin and content-type gate, jobs planner/runner with SSE logs, cancel, final artifact scan, persistence/interrupted reload, delete and `max_jobs`, file roots browser with write/upload/mkdir/delete/stat/tree/preview/raw, image reference store (upload, SSRF-guarded fetch behind env + feature flag), heuristic System 1, MCP/skills/tools/permissions registry with per-target OpenCode JSONC export, allowlisted secrets store, full settings payload, adapter registry with built-in GeoMeshy adapter and disabled Blender placeholder.
- **Web** (`web/src`): Vite/React/Tailwind/Three.js UI — tool tabs, schema-driven Fast/Balanced/Advanced forms with tooltips, jobs drawer, dual-mode file browser, literal-source HTML preview, MCP/skills panel, export preview dialog, settings/secrets.
- **Shared contract:** `shared/contract.ts` (includes `JobPositional` kinds, `foreign` flags, nullable export fingerprint and LLM key sources).
- **Artifacts/docs:** `specs/01`–`07`, `docs/geomeshy-capabilities.json`, `docs/cli-captures/`, `reviews/code-review-00-specs.md`, `reviews/code-review-01.md`, `reviews/code-review-02.md`, `kanban/board.json` + rendered `KANBAN.md` (regenerate with `node tools/render-kanban.mjs`), `VERIFICATION.md`, `.env.example`, `config/.env.example`, `README.md`.
- **Tests:** `tests/unit/security-fixes.test.ts` (19), `tests/unit/server.test.ts` (27), `tests/integration/review-fixes.test.ts` (10), `tests/integration/app.test.ts` (3), `tests/security/boundaries.test.ts` (3), `tests/ui/smoke.spec.ts` (11 Playwright), web 6. `tools/verify-linux.sh` runs the Linux sequence and stops its server on exit.

## Verification state

- **Linux at `8a6b754`:** `GEOMESHY_BIN=/home/dev/projects/geomeshy-src/target/debug/geomeshy bash tools/verify-linux.sh` exited 0. Typecheck, lint, build, 46 unit, 13 integration, 3 security, 6 web, and **11/11 Chromium UI tests** passed. The real-binary test submitted a build, matched argv preview, streamed logs, opened the mesh, and left no files in the per-job temp dir. Data dir `/tmp/3dcp-verify.rK1qgPjH`; log `/home/dev/artifacts/verify-linux-8a6b754.log`. The mirror was then synced from the final LF archive and all 159 tracked files matched `main` by SHA-256 (`/home/dev/artifacts/parity.log`).
- **Windows at `8a6b754`:** typecheck, lint, build, unit/integration/security (62) and web (6) pass. Windows browser tests were not rerun for this commit; Linux is authoritative UI evidence.
- **Not verified / intentionally unavailable:** provider-backed LLM calls (endpoints return `409 tool_disabled` with `reason:"not_implemented"`), experimental Python Route A (disabled), non-heuristic System 1 providers, MCP bridge sessions/server tests, loading exported config in a real OpenCode install, full endpoint/browser coverage, crash-restart under real failures.
- **Known security limits:** Rhai import scanning is best-effort defense in depth, not a sandbox; no OS-level process isolation. Run trusted models/dependencies only.

## Fixes completed in the remediation batch

- **H1/M1/M2/M3/M4/M5/M6/M7 and selected Low items (L2–L7):** mapped/compatible/translated/NAT64/6to4/Teredo/ULA/link-local/multicast IPv6 SSRF blocking; lexer-based Rhai import scanning; persisted job reload with interrupted marking, atomic persistence, terminal delete, `max_jobs`, temp dir cleanup; per-target MCP export state with first-preview-per-target foreign import, deletion of app-written servers, foreign survival, key allowlist, `identity`/`oauth`, skills conversion/`skills_form_unconvertible`, raw-secret block, JSONC preservation, unified diff, nullable expected fingerprint, global config resolution/`ambiguous_global_config`; inject/env validation and PATCH validation; image-route consistency and re-probe; platform-aware path checks and single-entry stat/tree. L1 (`security/trust.ts` is still unused) remains open.
- **H2/H3/L4/L6/L7:** overwrite confirmation and FileEntry/mkdir/delete contract, multipart/JSON content-type and origin policy with `CONTROL_PLANE_DEV=1`; explicit LLM `not_implemented` stubs plus env-aware config/key-source; allowlisted secrets; RFC 5987 download names; 404 on missing MCP server/session.
- **Contract shapes:** full `/api/settings`, System 1 config/decide/suggest-params shapes, web `key_source` normalization (`secret-file`), and `some`/contract fixes recorded in `shared/contract.ts`.

## Policy decisions to preserve

- Keep the original GeoMeshy clone unchanged; all work stays in the dashboard project.
- Server binds only `CONTROL_PLANE_HOST=127.0.0.1`; `CONTROL_PLANE_TOKEN` does not enable other hosts.
- Python Route A stays disabled even if `NEURAL_LAB_PYTHON`/`SF3D_PYTHON` is configured; no subprocess starts until a runner contract is verified.
- App-written/LLM/uploaded `.geo`/`.rhai` models require `confirm_untrusted: true`; there is no persistent file-origin trust ledger.
- Rhai import scanning is best-effort defense in depth, not a sandbox. Only run trusted models and dependencies.
- `VITE_API_MOCK=1` is opt-in fixtures only and is not live verification; core GeoMeshy is not image-to-3D.
- Never reuse the old SSH password; key-based access only. Never print secret values.

## Remaining board tickets and next steps

- Open broad tickets (GM-063, GM-066, GM-080, GM-081, GM-082, etc.) keep their own broader acceptance criteria; `GM-093` records this completed Linux/remediation batch and `GM-090` remains In Progress until its dependency tickets close. See `kanban/board.json` / `KANBAN.md`.
- Next useful work: verify a real OpenCode load of an exported config in a disposable profile, exercise MCP bridge sessions/server tests if enabled, expand browser coverage for cancel and image/GIF compare flows, and decide whether OS-level process isolation is in scope.
- Recheck the original GeoMeshy clone before any future release: `git -C <clone> status --porcelain` should still show only `M AGENTS.md`.

## Useful commands

- Render board: `node tools/render-kanban.mjs`
- Local checks (portable Node on `PATH`): `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd test`, `npm.cmd run build`, `npm.cmd run test --workspace web`
- Sync to Linux:
  - `git -c core.autocrlf=false archive --format=tar -o $env:TEMP\3dcp-sync\sync.tar HEAD` (without `core.autocrlf=false`, Git for Windows writes CRLF into the tar)
  - `rk.ps1 put $env:TEMP\3dcp-sync\sync.tar /home/dev/artifacts/3dcp-sync.tar`
  - `rk.ps1 put tools/verify-linux.sh /home/dev/artifacts/verify-linux.sh`
  - remote: `cd /home/dev/projects/3d-control-plane && tar -xf /home/dev/artifacts/3dcp-sync.tar && cp /home/dev/artifacts/verify-linux.sh tools/verify-linux.sh && chmod +x tools/verify-linux.sh`
- Linux verification: `GEOMESHY_BIN=/home/dev/projects/geomeshy-src/target/debug/geomeshy bash tools/verify-linux.sh`
- Remote command wrapper: `powershell -NoProfile -ExecutionPolicy Bypass -File 'C:\Users\noobdenial\tools\remote\rk.ps1' exec '<cmd>'`
