# Verification

**Linux verification passed on commit `8a6b754`.** The full local matrix — typecheck, lint, unit, integration, security, web tests, production build, and the real-binary browser-to-CLI/GLB Playwright flow — passed on the Linux host. This is not an unqualified security sign-off: see the remaining gaps at the end.

## Latest observed results

| Check | Result | Scope |
| --- | --- | --- |
| `bash tools/verify-linux.sh` with `GEOMESHY_BIN=/home/dev/projects/geomeshy-src/target/debug/geomeshy` | **Pass, exit 0** | Linux host `AIproxbox` (Debian 13, Node `v24.24.0`, npm `11.21.3`), commit `8a6b754`, isolated data dir `/tmp/3dcp-verify.rK1qgPjH`, log `/home/dev/artifacts/verify-linux-8a6b754.log`. |
| Linux `npm run typecheck` | Pass | Server and web TypeScript. |
| Linux `npm run lint` | Pass | Web ESLint; no root server lint command. |
| Linux `npm run build` | Pass | Production server and SPA bundles. |
| Linux `npm test` | Pass, 62/62 | 46 unit, 13 HTTP integration, 3 defensive boundary tests. |
| Linux `npm run test --workspace web` | Pass, 6/6 | Frontend utilities and capability coverage. |
| Linux `npm run test:ui` (Playwright Chromium) | **Pass, 11/11** | Real production API on `127.0.0.1` with no frontend or API fixtures. Includes tier counts, tooltip accessibility, server-resolved argv, **real GeoMeshy build matching argv preview, streamed logs and openable mesh**, file browser modes, literal-source HTML preview, MCP panel, export preview, labelled image routes, and zero unexpected console errors or failed API requests. |
| Real-build job cleanup | Pass | After the UI run, `/tmp/3dcp-verify.rK1qgPjH/tmp` was empty while the job record under `jobs/` remained. |
| Windows local matrix at `8a6b754` | Pass | Same Node 26.15.1 commands: typecheck, lint, build, 46 unit, 13 integration, 3 security, 6 web. Windows browser tests were not rerun for this commit; Linux Chromium is the release UI evidence. |
| GeoMeshy clone on Windows | Unchanged relative to baseline | HEAD `e8dbc00cc58ccf3a44dd7138e48ce168caa5fc31`; only the pre-existing `AGENTS.md` modification. |
| `git -c core.safecrlf=false diff --check` | Pass | Tracked diff checked. |

Earlier Linux evidence before this run (replaced by the run above): the real API submitted a 36-triangle build and returned artifacts, served the SPA, and refused the parent-import fixture. The previous 10/11 Playwright run failed the real-binary test because the job runner did not perform a final artifact scan after short builds exited; that defect is fixed and now passes end to end.

## How to rerun on Linux

From an up-to-date Linux mirror (sync source and lockfile, not runtime state, secrets, workspace, dist or `node_modules`):

```bash
cd /home/dev/projects/3d-control-plane
npm install --no-audit --no-fund
GEOMESHY_BIN=/home/dev/projects/geomeshy-src/target/debug/geomeshy bash tools/verify-linux.sh
```

The script propagates failures, starts a loopback server with isolated runtime state, and stops that process on exit. For an already running disposable test instance, `npm run test:smoke:geomeshy` selects the real-binary case. Add `CONTROL_PLANE_URL` if the instance uses a different port.

Access uses key-based SSH (`dev@192.168.1.222` / `AIproxbox`); the old SSH password was not reused. The local key was installed into the remote `~/.ssh/authorized_keys` and `/home/dev` permissions were corrected to `0755` for StrictModes. `tools/verify-linux.sh` is uploaded separately and kept LF. When archiving from Windows use `git -c core.autocrlf=false archive ...`, otherwise Git for Windows writes CRLF into the tar. After the final LF sync, a SHA-256 manifest (`/home/dev/artifacts/main.sha256`, log `/home/dev/artifacts/parity.log`) confirmed all 159 tracked files in `/home/dev/projects/3d-control-plane` matched `main` byte-for-byte.

## Fixes verified in this pass

- **Job runner / real-binary UI:** final artifact scan after process exit, sha256 artifact metadata, root-relative `rel`, file-vs-directory output kinds, persisted job reload plus `interrupted` marking on restart, terminal-only delete, `max_jobs` enforcement, and per-job `TMPDIR`/`TEMP`/`TMP` cleanup.
- **File API:** overwrite requires `overwrite:true` and `confirm_overwrite:true` (409 `confirm_overwrite_required` otherwise); write/upload return `201 FileEntry`; multipart uploads validate entry names and `rel_dir`; mkdir returns `201`; delete returns `204` and requires `recursive:true` for non-empty directories; single-entry stat and tree/hidden entries work; download `Content-Disposition` uses RFC 5987; content types and the `CONTROL_PLANE_DEV=1` origin allowance are enforced.
- **Security:** IPv4-mapped/compatible/translated/NAT64/6to4/Teredo/ULA/link-local IPv6 SSRF classifier; lexer-based Rhai import scanning across comments, strings, quotes and whitespace; platform-aware path containment and entry-name validation; child env injection allowlist; image fetch feature flag.
- **MCP/OpenCode export:** per-target export state, foreign import on first preview per target, removal of deleted app-written entries, `foreign` survival, schema-key allowlist, `identity`/`oauth`, deprecated skills conversion or `skills_form_unconvertible`, raw-secret block, JSONC comment preservation, non-ack-blocked global preview, apply-only global acknowledgement, nullable `expected_sha256` for missing targets, real target existence/writability, global config resolution via XDG/APPDATA with `ambiguous_global_config` when both files exist.
- **LLM/System 1/Secrets:** no outbound LLM provider call exists; draft/critique/diagnose/sessions return explicit `409 tool_disabled` `{reason:"not_implemented"}` regardless of config; config endpoints report env/secret-file key sources and never echo keys; secret names are allowlisted; System 1 config, decide (`yesno`/`choice`/`score`) and suggest-params return the documented shapes.

Regression tests: `tests/unit/security-fixes.test.ts` (19 tests) and `tests/integration/review-fixes.test.ts` (10 tests), alongside the existing suites.

## Review and remaining gaps

- [Review 01](reviews/code-review-01.md) and [Review 02](reviews/code-review-02.md) are historical/independent reviews, not a current security sign-off. Static Rhai import scanning remains best-effort defense in depth, not a sandbox, and there is no OS-level process isolation. Run trusted models and dependencies only.
- **LLM provider calls are not implemented in this build.** The UI can store configuration, but draft/critique/diagnose/session endpoints deliberately return `tool_disabled`. No live provider call was tested or made.
- Experimental Python Route A is disabled even when an interpreter is configured; no Python subprocess ran. Image route B is advertised as unavailable (`not implemented in this build`). Route C remains a placeholder.
- System 1 was verified only for the deterministic heuristic. Non-heuristic providers are unverified/unavailable; no remote System 1 call was made.
- MCP bridge sessions and server `test` execution are not verified end to end. Global export was verified only against temporary test targets; loading an exported file in a real OpenCode installation was not tested, and no live user config was touched.
- Full endpoint coverage, every browser view (including image/GIF compare/critic and interactive cancel from the UI), pagination filters, and restart behavior under real crashes need further verification. Browser tests do not cover every view or workflow.
- The safety policy is loopback-only, Python Route A disabled, no persistent file-origin trust, and app-written models still require `untrusted` confirmation. `VITE_API_MOCK=1` is opt-in fixture mode and is not live verification.
- Board tickets with their own broader acceptance criteria (for example GM-063, GM-066, GM-080, GM-081, GM-082) remain open; completed fixes from this batch are tracked in `kanban/board.json` / `KANBAN.md`.
