# Verification

**Not release-ready.** The local application builds and the Windows browser subset passes against the real backend. The independent follow-up review is recorded, but the latest Linux browser-to-CLI workflow and final release sign-off are pending.

## Latest observed results

| Check | Result | Scope |
| --- | --- | --- |
| `npm run typecheck` | Pass | Server and web app on Windows, Node 26.15.1. |
| `npm run lint` | Pass | Web ESLint; no root server lint command. |
| `npm run build` | Pass | Production server and SPA bundles. |
| `npm test` | Pass, 33/33 | 27 unit, 3 HTTP integration, 3 defensive boundary tests. The integration suite substitutes a job runner for submission; it does not run GeoMeshy. No coverage percentage measured. |
| `npm run test --workspace web` | Pass, 6/6 | Frontend utilities and capability coverage. |
| Playwright using installed Edge | Pass, 10/10 selected | Real production API on `127.0.0.1:4318`; no frontend or API fixtures. Checked output argument changes, file browser modes, literal HTML source display, MCP registry/editor, project export preview, and raster upload/removal. Excluded one real-binary test because there is no verified Windows GeoMeshy binary here. |
| GeoMeshy clone on Windows | Unchanged relative to baseline | HEAD `e8dbc00cc58ccf3a44dd7138e48ce168caa5fc31`; only the pre-existing `AGENTS.md` change. |
| `git -c core.safecrlf=false diff --check` | Pass | Tracked diff checked after removing four trailing blank-line issues. |

Earlier Linux evidence (not a rerun of the latest tree): the real API submitted a 36-triangle build that exited 0 and returned artifacts, production served the SPA, and the supplied import-boundary fixture was refused in the last recorded API smoke. The previous browser run did not verify the full path. It had a failing real-job test and assertions that could silently skip checks. The current version requires an approved submission, explicit argv parity, streamed log output, exit 0, and a loadable `.glb` artifact, but that case has not run against the current Linux build yet.

## Run the remaining Linux check

From an up-to-date Linux mirror (sync source and lockfile, not runtime `.3dcp`, `.env`, `workspace`, `dist` or `node_modules`):

```bash
cd /home/dev/projects/3d-control-plane
npm ci
npx playwright install --with-deps chromium
GEOMESHY_BIN=/home/dev/projects/geomeshy-src/target/debug/geomeshy bash tools/verify-linux.sh
```

The script propagates failures, starts a loopback server with isolated runtime state, and stops that process on exit. For an already running test instance, `npm run test:smoke:geomeshy` selects the real-binary case. Add `CONTROL_PLANE_URL` if the instance uses a different port. Use only a disposable server instance: the suite writes a small model and image reference to verify the actual flows.

Port 22 on the Linux host was reachable after the firewall change. The earlier SSH password appeared in the session transcript and was not reused. The latest tree was not synchronized; use a rotated credential with a secure handoff or provision key-based SSH before rerunning remotely.

## Review and remaining gaps

- [Review 01](reviews/code-review-01.md) is the historical independent implementation review, not a current security sign-off. F1 now checks image signatures; F2 is still open for OS isolation. Static Rhai import scanning is not a sandbox. Run trusted inputs only.
- [Review 02](reviews/code-review-02.md) is complete and recorded. The HTML preview now shows literal source and the root `.env.example` is present. Rhai execution isolation remains open, and the review is not release sign-off. See `CR-*` and `FIX-*` on the board.
- Project export preview was verified against the local server, including confirmation and stale target rejection in integration tests. Actual global export, loading the result in OpenCode, and possible disclosure of existing inline credentials in the before/after preview have not been signed off. Do not test against a live config.
- The spec remediation pass updated all seven specs. It does not establish implementation parity or close the `FIX-*` tickets. Current safety policy is loopback-only, Python Route A disabled, and no automatic trust for app-written models. Known contract gaps include System 1 decision shapes, setup/health field names, and MCP export fields and merge semantics. In particular, the live preview returns `sha256` and apply requires the fingerprint even for a missing target; the specs describe a nullable `expected_sha256` for a missing target. No wire contract change was shipped as part of the spec pass.
- Full endpoint coverage, paginated/advanced file filters, process-tree cancellation, restart persistence, and all outbound paths need more verification. Browser tests do not cover every view or workflow.
- No verified experimental Python execution, live LLM provider iteration, MCP bridge session, or non-heuristic System 1 provider. No release or push was performed.
