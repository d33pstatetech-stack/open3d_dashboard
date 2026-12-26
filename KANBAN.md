# KANBAN — 3d-control-plane

Snapshot maintained by `spec-architect`. `kanban/board.json` is the source of truth; this file is a rendered view kept in sync with it (no generator script is committed).

- Updated: 2026-12-26
- Columns: Backlog → Ready → In Progress → In Review → Blocked → Done
- Assignees: spec-architect, backend-builder, frontend-builder, qa-tester, code-reviewer, orchestrator
- Granularity: one subagent finishes a ticket in one session
- Dependency rule: hard dependencies only; a ticket may not start before every dependency is Done

## Summary

| Column | Tickets |
| --- | --- |
| Backlog | 53 |
| Ready | 4 |
| In Progress | 0 |
| In Review | 0 |
| Blocked | 1 |
| Done | 9 |
| **Total** | **67** |

| Assignee | Tickets |
| --- | --- |
| spec-architect | 11 |
| backend-builder | 25 |
| frontend-builder | 18 |
| qa-tester | 8 |
| code-reviewer | 4 |
| orchestrator | 1 |

## Backlog (53)

| ID | Title | Assignee | Depends on | Artifacts |
| --- | --- | --- | --- | --- |
| GM-011 | Capabilities loader, shape self-check and sectioned endpoint | backend-builder | GM-010 | server/src/capabilities/ |
| GM-012 | Adapter types, registry, built-in geomeshy adapter and disabled blender-mcp stub | backend-builder | GM-010, GM-011 | server/src/adapters/ |
| GM-013 | Add-Tool registration flow (POST/PATCH/DELETE /api/tools) | backend-builder | GM-012 | server/src/adapters/register.ts |
| GM-014 | Binary resolution, health check and diagnostics/setup states | backend-builder | GM-012 | server/src/adapters/resolve.ts, server/src/diagnostics.ts |
| GM-015 | Argv builder, per-type validators, cross-field table and argv-preview endpoint | backend-builder | GM-011, GM-012 | server/src/adapters/argv.ts, server/src/validation/ |
| GM-016 | Path resolver and file roots CRUD (allowlist, realpath, symlink, protected paths) | backend-builder | GM-010 | server/src/files/roots.ts, server/src/security/paths.ts |
| GM-017 | Job runner: spawn policy, env allowlist, timeouts, exit mapping, persistence | backend-builder | GM-015, GM-016 | server/src/runner/ |
| GM-018 | Job store, SSE streaming and log endpoint | backend-builder | GM-017 | server/src/runner/sse.ts, server/src/runner/store.ts |
| GM-019 | Cancel, process-tree kill, orphan reaping and shutdown | backend-builder | GM-017 | server/src/runner/kill.ts |
| GM-020 | Artifact detection and artifacts endpoint | backend-builder | GM-016, GM-017 | server/src/runner/artifacts.ts |
| GM-021 | File listing: per-root, consolidated filters, tree and stat | backend-builder | GM-016 | server/src/files/list.ts |
| GM-022 | Preview descriptor, raw/text/download endpoints, HTML sandbox modes, write/upload/mkdir/delete | backend-builder | GM-021 | server/src/files/preview.ts, server/src/files/write.ts |
| GM-023 | Images: upload, SSRF-guarded fetch, route registry and route A runner (disabled unless configured) | backend-builder | GM-016 | server/src/images/, server/src/security/ssrf.ts |
| GM-024 | Secrets store and settings endpoints | backend-builder | GM-010 | server/src/security/secrets.ts, server/src/settings.ts |
| GM-025 | MCP servers, skills, tools and permissions registry with validation and simulator | backend-builder | GM-010 | server/src/mcp/registry.ts, server/src/mcp/permissions.ts |
| GM-026 | OpenCode V2 JSONC export: targets, diff preview, apply with backup, blocked reasons | backend-builder | GM-025 | server/src/mcp/export.ts, server/src/mcp/jsonc.ts |
| GM-027 | MCP server test and MCP bridge sessions (call, cancel, events) | backend-builder | GM-019, GM-025 | server/src/mcp/test.ts, server/src/mcp/bridge.ts |
| GM-028 | System 1: normalized contract, deterministic heuristic, provider adapters, decide and suggest-params | backend-builder | GM-024 | server/src/system1/ |
| GM-029 | LLM provider layer and config endpoints (keys server-side only) | backend-builder | GM-024 | server/src/llm/providers.ts |
| GM-030 | LLM draft with hallucination guard and route B image references | backend-builder | GM-022, GM-029 | server/src/llm/draft.ts |
| GM-031 | LLM critique and diagnosis endpoints | backend-builder | GM-018, GM-029 | server/src/llm/critique.ts, server/src/llm/diagnose.ts |
| GM-032 | LLM iterate session: draft, build, read PNG plus report, critique, repair, compare | backend-builder | GM-019, GM-030, GM-031 | server/src/llm/iterate.ts |
| GM-033 | Security hardening pass: Origin/CSRF, headers, app CSP, caps, log redaction | backend-builder | GM-017, GM-022 | server/src/security/ |
| GM-041 | Tool tabs, adapter status and setup-state cards, diagnostics panel | frontend-builder | GM-014, GM-040 | web/src/features/tools/ |
| GM-042 | Schema-driven command form and tier switch | frontend-builder | GM-011, GM-040 | web/src/features/commands/ |
| GM-043 | Tooltip and glossary rendering (Term component, five sections, accessibility) | frontend-builder | GM-042 | web/src/components/tooltip/, web/src/lib/glossary/ |
| GM-044 | Live argv preview, reset-to-default, dirty tracking and validation surfacing | frontend-builder | GM-015, GM-042 | web/src/features/commands/argv-preview.tsx |
| GM-045 | System 1 badges, confidence and reason, per-field lock and override | frontend-builder | GM-028, GM-044 | web/src/features/system1/ |
| GM-046 | Jobs drawer: submit, live SSE log, cancel, artifacts, exit mapping | frontend-builder | GM-018, GM-040 | web/src/features/jobs/ |
| GM-047 | File browser: per-tool view and consolidated view with filters | frontend-builder | GM-021, GM-040 | web/src/features/files/ |
| GM-048 | Mesh previewer (three.js glb/obj/stl): orbit, wireframe, reset camera, bounding box stats | frontend-builder | GM-040 | web/src/features/preview/mesh/ |
| GM-049 | Image and GIF previewer plus baseline-vs-candidate with Run critic | frontend-builder | GM-046, GM-048 | web/src/features/preview/image/ |
| GM-050 | JSON pass/fail viewer and geo/rhai read-only view with the untrusted-script warning | frontend-builder | GM-047 | web/src/features/preview/report/, web/src/features/preview/script/ |
| GM-051 | Sandboxed HTML previewer with the CDN warning | frontend-builder | GM-022, GM-047 | – |
| GM-052 | MCP, skills and tools panel with the ordered permissions editor and simulator | frontend-builder | GM-025, GM-040 | web/src/features/mcp/ |
| GM-053 | Export diff preview modal and apply confirmation | frontend-builder | GM-026, GM-052 | web/src/features/mcp/export/ |
| GM-054 | Settings, secrets and file-root management UI | frontend-builder | GM-016, GM-024, GM-040 | web/src/features/settings/ |
| GM-055 | LLM harness UI: draft, diagnose and iterate session view | frontend-builder | GM-030, GM-046 | web/src/features/llm/ |
| GM-056 | Image routes UI (A disabled and annotated, B reference attach, C placeholder) | frontend-builder | GM-023, GM-044 | web/src/features/images/ |
| GM-060 | Unit tests: validators, argv, paths, SSRF, JSONC export, permissions, System 1, redaction | qa-tester | GM-015, GM-016, GM-026, GM-028 | tests/unit/ |
| GM-061 | Tooltip coverage tests (schema layer, static UI layer, mutation tests) | qa-tester | GM-011, GM-043 | tests/unit/tooltip-coverage.test.ts, tests/unit/ui-term-coverage.test.ts |
| GM-062 | API integration tests with a mocked runner | qa-tester | GM-018, GM-019, GM-022 | tests/integration/ |
| GM-063 | Real geomeshy smoke test on Linux | qa-tester | GM-017 | tests/smoke/ |
| GM-064 | Security boundary test suite | qa-tester | GM-022, GM-023, GM-033 | tests/security/ |
| GM-065 | Frontend gates: typecheck, lint, build and static assertions | qa-tester | GM-042, GM-048 | tests/frontend/ |
| GM-066 | Headless UI smoke test (Playwright + Chromium, Linux) | qa-tester | GM-046, GM-048, GM-049, GM-050, GM-051 | tests/ui-smoke/ |
| GM-071 | Review the backend for injection, traversal, SSRF, secrets and schema drift | code-reviewer | GM-033 | reviews/backend-review.md |
| GM-072 | Review the frontend for XSS, iframe sandbox, schema purity and accessibility | code-reviewer | GM-055, GM-056 | reviews/frontend-review.md |
| GM-073 | Review the OpenCode V2 export against the published schema | code-reviewer | GM-026 | reviews/export-review.md |
| GM-080 | Remediate backend review findings | backend-builder | GM-071 | server/, tests/ |
| GM-081 | Remediate frontend review findings | frontend-builder | GM-072 | web/, tests/ |
| GM-082 | Remediate spec and export review findings | spec-architect | GM-070, GM-073 | specs/, config/, server/src/mcp/ |
| GM-090 | Final verification: full matrix green, protected clone untouched, docs and log updated | orchestrator | GM-063, GM-066, GM-080, GM-081, GM-082 | docs/environment-log.md, KANBAN.md, kanban/board.json |

### Acceptance criteria — Backlog

**GM-011 — Capabilities loader, shape self-check and sectioned endpoint**

- Reads docs/geomeshy-capabilities.json read-only, caches it, and serves ?sections= and ?command= subsets with ETag/304 and gzip.
- Startup asserts the counts in specs/01 section 7.2 and the per-parameter required fields; a violation moves the adapter to unavailable with a setup state instead of crashing.
- The full document is never required by any client; omitted keys are listed in meta.omitted.
- The file is never written.

**GM-012 — Adapter types, registry, built-in geomeshy adapter and disabled blender-mcp stub**

- ToolSummary matches specs/01 section 8.2 exactly.
- Registry persists to .3dcp/registry/tools.json atomically and validates on load.
- geomeshy adapts to the frozen capabilities document; blender-mcp registers with capabilities null and disabled, and job creation returns 409 tool_disabled.
- Derived states ready/degraded/unavailable/disabled follow specs/01 section 6.3.

**GM-013 — Add-Tool registration flow (POST/PATCH/DELETE /api/tools)**

- All eight manifest validation steps in specs/01 section 6.5 are enforced with 422 invalid_capabilities / 422 validation_failed and details.violations.
- A capabilities URL must be https and is cached with a sha256 pin when supplied.
- New adapters are stored disabled until the first green health check.
- Built-in adapters cannot be deleted (409 conflict).

**GM-014 — Binary resolution, health check and diagnostics/setup states**

- Resolution order follows specs/01 section 13.1 with no shell lookup; the resolved path, its source and the probed candidates are returned.
- Health probe is geomeshy --version, expects exit 0 and the version regex; captured value geomeshy 0.1.0.
- GET /api/diagnostics and POST /api/diagnostics/run return every documented setup state with remedy text.
- A version mismatch is a warning, not a failure.

**GM-015 — Argv builder, per-type validators, cross-field table and argv-preview endpoint**

- Every row of specs/01 sections 10.2 and 10.3 is enforced before any spawn, with 400 unknown_parameter / unknown_command and 422 validation_failed.
- Switches emit no value; non-repeatable flags emit once; repeatable flags emit one pair per element in order; long flag form only.
- Output paths are always explicit and inside a writable root (section 10.4); 409 no_writable_root otherwise.
- POST /api/tools/:toolId/argv-preview returns the exact argv that job creation would spawn and performs no side effects.

**GM-016 — Path resolver and file roots CRUD (allowlist, realpath, symlink, protected paths)**

- One resolver handles every path input and implements specs/01 section 11 (rejections, realpath of the deepest existing ancestor, containment, symlink escape, protected paths, re-validation per request).
- Roots CRUD enforces no-nesting and no-duplicate rules and never deletes files.
- Writable defaults to false; protected roots are read-only and reject every write path with 403 protected_path.
- Windows semantics covered: case-insensitive containment, reserved names, trailing dots/spaces.

**GM-017 — Job runner: spawn policy, env allowlist, timeouts, exit mapping, persistence**

- spawn uses shell:false, an allowlisted env, an allowlisted cwd and stdin ignore; a static grep for shell: true finds nothing.
- Timeout table from specs/01 section 12 enforced with a hard kill and state timed_out.
- Exit mapping and failure_kind/details follow specs/04 section 1.3, including the schema-drift warning on unknown option.
- Job state is persisted atomically per state change; steady-state concurrency respects CONTROL_PLANE_MAX_JOBS with a FIFO queue.

**GM-018 — Job store, SSE streaming and log endpoint**

- SSE emits exactly the frozen event names and payloads, with monotonic ids and a 15 s ping.
- after_seq/Last-Event-ID resume never duplicates a line; a terminal job replays snapshot plus done.
- Logs are written to .3dcp/jobs/<id>/{stdout,stderr}.log with the documented caps and a truncation marker.
- GET /api/jobs/:id/log pages the same lines from disk.

**GM-019 — Cancel, process-tree kill, orphan reaping and shutdown**

- Cancel on queued marks cancelled immediately; on running it goes through cancelling and the documented terminate sequence.
- Linux kills the process group (SIGTERM then SIGKILL after 5 s); Windows uses taskkill /T then /T /F.
- Terminal states are final; cancel on a terminal job returns 409 job_terminal.
- Shutdown terminates every live child and marks jobs interrupted; startup marks stale jobs interrupted and never kills an unknown PID.

**GM-020 — Artifact detection and artifacts endpoint**

- Directory outputs are polled and artifacts emitted for new or changed files, capped at 500 per job.
- File outputs emit one artifact on appearance and again on change.
- sha256 is computed for artifacts up to 32 MiB and null above.
- Exit-1 jobs still report their artifacts.

**GM-021 — File listing: per-root, consolidated filters, tree and stat**

- FileEntry matches the frozen shape, including kind, ext, previewable and writable.
- All documented filters work, including the metadata filters checks and triangles_min/max with an unparsable_json marker instead of silent drops.
- Consolidated mode omits root_id and tags every entry with root_id and tool_id plus the contributing roots list.
- Default ignore list applies unless include_ignored=true; pagination defaults to 200 with a max of 1000.

**GM-022 — Preview descriptor, raw/text/download endpoints, HTML sandbox modes, write/upload/mkdir/delete**

- PreviewDescriptor returns kind, mime, url, warnings and the verified report meta projection, with unknown JSON keys left to the raw view.
- raw sets nosniff, no-store and the correct disposition; HTML responses carry the sandbox CSP by default and the network CSP only on explicit request.
- write/upload/mkdir/delete enforce writable roots, size caps, reserved-name rejection and overwrite:false semantics.
- No endpoint writes outside an allowlisted writable root.

**GM-023 — Images: upload, SSRF-guarded fetch, route registry and route A runner (disabled unless configured)**

- All eleven SSRF rules in specs/07 section 5 are implemented, including IP pinning and per-hop redirect re-validation.
- ImageRef matches the frozen shape; bytes are validated by magic number and stored under a server-generated name in .3dcp/uploads/images/.
- GET /api/images/routes reports A as unavailable with the exact setup steps unless NEURAL_LAB_PYTHON/SF3D_PYTHON resolve; B and C follow the spec.
- Route A execution requires confirm_untrusted, uses argv arrays and app-owned output roots, and never writes into the GeoMeshy clone.

**GM-024 — Secrets store and settings endpoints**

- GET /api/secrets returns presence and source only; values are stored 0600 on POSIX and never logged.
- Only the three documented secret names are accepted.
- PATCH /api/settings accepts only the mutable subset and never persists a secret value.
- Config caches holding a key are invalidated on change.

**GM-025 — MCP servers, skills, tools and permissions registry with validation and simulator**

- CRUD for all four collections with stable ids; built-ins cannot be deleted.
- Server entries reject enabled, a scalar timeout, a non-array command and a relative remote URL.
- POST /api/mcp/permissions/validate implements every rejection and warning in specs/05 section 5.3.
- The last-match simulator implements the documented wildcard, normalization and multi-resource semantics.

**GM-026 — OpenCode V2 JSONC export: targets, diff preview, apply with backup, blocked reasons**

- Preview writes nothing and returns before_jsonc, after_jsonc, structured diff ops, warnings and blocked/block_reason.
- Apply requires confirm and expected_sha256, writes atomically and creates a backup whose content equals the pre-write target.
- Every block_reason in specs/05 section 6.4 is implemented, including ambiguous_global_config and raw_secret_detected.
- Only mcp.servers, permissions and skills are touched; comments, formatting and unrelated keys survive (golden-file test).

**GM-027 — MCP server test and MCP bridge sessions (call, cancel, events)**

- A disabled entry is never spawned and returns 409 tool_disabled.
- Local test spawns the command array with shell:false, performs initialize plus tools/list and terminates the child.
- Bridge sessions expose exactly 4 tools without --allow-build and 12 with it, reject parent traversal in arguments, and convert image blocks to image references.
- Cancel terminates the child; whether GeoMeshy honours MCP cancellation notifications stays marked UNVERIFIED.

**GM-028 — System 1: normalized contract, deterministic heuristic, provider adapters, decide and suggest-params**

- SystemOneResponse invariants hold (result types per kind, yes+no=1, ranges).
- The heuristic is pure and reproduces every value in the specs/04 section 4.4 table, with the not-auto-settable rejections.
- Every non-heuristic provider is disabled unless configured, and any provider error or timeout falls back with fallback_used true and a code-only warning.
- Provider field maps ship with verified: false and the verification note.

**GM-029 — LLM provider layer and config endpoints (keys server-side only)**

- Supports openai-compatible, openrouter, anthropic and llama-cpp, plus none which returns 409 llm_unconfigured.
- Config endpoints never echo a key and report key_present plus key_source only.
- Keys never reach a child process env, a job record or a log line.
- Prompts are built only from verified sources listed in specs/04 section 3.2.

**GM-030 — LLM draft with hallucination guard and route B image references**

- Draft writes through the file API with overwrite:false and returns file, content, rationale, warnings and usage.
- Every Rhai call is checked against the 403 script_api functions and the .geo statement set; an unknown call returns 422 with details.unknown_calls and writes nothing.
- Image references are passed as visual references with the boundary sentence; no image ever reaches a geomeshy argv.
- The prompt includes the script_api preamble, the model contract and the .geo grammar.

**GM-031 — LLM critique and diagnosis endpoints**

- Diagnose consumes job argv, exit code, failure_kind, details, the report JSON and the capped model source.
- Proposals carry patch and/or argv_hint and are never applied automatically.
- A proposal naming a flag absent from the capabilities document for that command is rejected with details.unknown_flags.
- The stale STYLE error string is not treated as proof that toon-advanced is invalid.

**GM-032 — LLM iterate session: draft, build, read PNG plus report, critique, repair, compare**

- Each iteration writes iter_NN_<slug>.<ext>, builds it with an explicit out path, reads <stem>.png and <stem>.json, critiques, and repairs.
- compare runs against the baseline report with the documented flags and requires quality.schema 2 on both sides.
- Session SSE emits the frozen event names; cancel stops after the current job.
- Budgets (max_iterations 8, max_wall_ms, per-call tokens) are enforced and every write and geomeshy call goes through the existing APIs.

**GM-033 — Security hardening pass: Origin/CSRF, headers, app CSP, caps, log redaction**

- Mutating requests require application/json plus a same-origin Origin header; foreign or missing Origin returns 403.
- Response headers and the app CSP match specs/07 section 1.
- Body, upload, text and image caps are enforced with 413.
- Log redaction removes secret values and payloads at info level; blocked security events log reason codes only.

**GM-041 — Tool tabs, adapter status and setup-state cards, diagnostics panel**

- Each adapter shows state, resolved binary, version, health and setup states with remedy text.
- Unavailable or disabled adapters replace the command panel with a setup card.
- Diagnostics panel lists every item with severity and a link to the docs reference.
- Add-Tool flow renders the full manifest form with server-side validation errors.

**GM-042 — Schema-driven command form and tier switch**

- Controls are generated only from the capabilities sections; no parameter literal exists in web/src outside tests.
- Tier visibility follows the per-command and per-parameter rank rules, with no orphan controls for hidden commands.
- Counts match the spec: Fast 4 commands / 3 parameters, Balanced 8 / 26, Advanced 18 / 100.
- Each control type renders per specs/02 section 3, and unknown types never render as inputs.

**GM-043 — Tooltip and glossary rendering (Term component, five sections, accessibility)**

- Five fixed sections render for every control, with the tooltip_quality honesty rules applied.
- Hover and keyboard focus both open; aria-describedby resolves; Escape closes and returns focus.
- Glossary terms resolve through CAP glossary plus the overlay and unknown ids fail the build.
- Script options never render a numeric default or range.

**GM-044 — Live argv preview, reset-to-default, dirty tracking and validation surfacing**

- The preview comes from the server endpoint, debounced, and shows argv, resolved paths, out path and warnings.
- Per-field reset returns a field to flag-omitted; reset-all respects locks.
- Dirty state and the pending command name are visible; validation violations render inline per param_id.
- Cross-field warnings from specs/01 section 10.3 appear before submit.

**GM-045 — System 1 badges, confidence and reason, per-field lock and override**

- Suggestions render a badge with confidence and reason and mark the field source as system1.
- Apply writes only unlocked fields; user-edited and locked fields are never overwritten.
- Rejected suggestions show the reason and no value.
- The footer names the provider and shows fallback_used honestly.

**GM-046 — Jobs drawer: submit, live SSE log, cancel, artifacts, exit mapping**

- Streams stdout and stderr with sequence numbers and never duplicates a line after reconnect.
- Shows state, failure_kind and exit code, including exit 1 with artifacts still present.
- Cancel is available while running and disabled on terminal jobs.
- Artifacts link to the matching previewer.

**GM-047 — File browser: per-tool view and consolidated view with filters**

- Both modes work and every documented filter is exposed.
- Breadcrumbs show root label plus relative path.
- Entries show kind, size, mtime, previewable and writable, plus the producing job link when known.
- Root management (add, edit, remove) lives in Settings and shows server errors verbatim.

**GM-048 — Mesh previewer (three.js glb/obj/stl): orbit, wireframe, reset camera, bounding box stats**

- Loads glb, obj and stl from the raw endpoint with no network request to any CDN.
- Orbit, pan, zoom, wireframe toggle, reset camera, fit, axes/grid and background toggles work.
- Stats show triangles, vertices, bounding box min/max and size in metres with Y up.
- A corrupt or oversized file shows an error card, not a blank canvas.

**GM-049 — Image and GIF previewer plus baseline-vs-candidate with Run critic**

- png, jpg, webp and gif preview with zoom, fit, 1:1, pixel dimensions and a checkerboard for transparency.
- Baseline-vs-candidate offers side-by-side, blink and overlay, with the documented default pairing heuristic.
- Run critic creates a critic job with the two paths and the selected view.
- Critic findings render generically, labelling only the verified constants.

**GM-050 — JSON pass/fail viewer and geo/rhai read-only view with the untrusted-script warning**

- Report verdict, measurements, quality components and extras render from verified keys only; unknown keys go to a raw tree.
- A quality.schema other than 2 shows the compare rejection warning.
- Absent optional keys are not reported as errors.
- The script view is read-only, syntax highlighted, and shows the untrusted-script warning plus the .geo engine note.

**GM-051 — Sandboxed HTML previewer with the CDN warning**

- The iframe sandbox attribute is exactly allow-scripts; no allow-same-origin or other token appears.
- The CDN warning from gltf_html_safety is always visible, in both sandbox and network modes.
- Network mode is opt-in per preview and shows an extra warning.
- The HTML is never executed in the app origin.

**GM-052 — MCP, skills and tools panel with the ordered permissions editor and simulator**

- Servers, skills and tools are editable with server-side validation surfaced inline.
- The permissions editor is an ordered list with move up/down and shows that the last match wins.
- The simulator shows the winning rule and the evaluated chain.
- The OpenCode base policy is shown as read-only context and never written.

**GM-053 — Export diff preview modal and apply confirmation**

- The modal shows the target path, before/after JSONC, structured ops and warnings.
- Project is the default target; global requires an explicit acknowledgement checkbox and shows the absolute path.
- Blocked exports show block_reason and offer no apply action.
- After apply, the backup path is shown.

**GM-054 — Settings, secrets and file-root management UI**

- Binary path, browser env, features, limits and roots are editable per the mutable subset.
- Secrets are write-only: the UI never displays a stored value and shows only presence and source.
- Root add/remove shows canonicalization results and protection status.
- A non-loopback token banner appears when a token is configured.

**GM-055 — LLM harness UI: draft, diagnose and iterate session view**

- Draft shows the generated file, rationale and warnings, and never claims image-to-3D.
- Diagnosis shows failure_kind, likely causes and proposals; a patch is applied only after an explicit confirmation.
- The session view streams steps, drafts, jobs, reports and critiques, with cancel.
- An unconfigured provider shows the llm-unconfigured state instead of a fake result.

**GM-056 — Image routes UI (A disabled and annotated, B reference attach, C placeholder)**

- Route A renders disabled with the exact setup steps and requirements when undetected.
- Route B attaches an uploaded or fetched image to an LLM draft as a visual reference.
- Route C renders as not implemented.
- Every image affordance in a GeoMeshy panel carries the comparison-or-rendering-only wording.

**GM-060 — Unit tests: validators, argv, paths, SSRF, JSONC export, permissions, System 1, redaction**

- One accept and one reject case per parameter type plus every cross-field constraint row.
- Path resolver covers traversal, symlink escape, protected path, Windows semantics and post-registration symlink swap.
- SSRF suite covers every blocked range, redirect re-validation, content type, size and timeout.
- Export suite covers comment preservation, every block_reason, sha mismatch and backup equality.
- Redaction test proves a sentinel secret never appears in a response, job record or log line.

**GM-061 — Tooltip coverage tests (schema layer, static UI layer, mutation tests)**

- Verifies all 2243 parameter-like objects, the 56 required glossary ids and the overlay contract.
- Fails with the offending ids when a tooltip field is blanked or shortened below 15 characters.
- Static layer fails on an un-glossed CAD term or a parameter literal in web/src.
- Registration-derived tooltips must carry the not-stated marker.

**GM-062 — API integration tests with a mocked runner**

- Every endpoint in specs/01 section 8 is exercised for its documented success and failure shapes.
- SSE order, resume without duplicates, cancel on queued/running/terminal, timeout and concurrency queueing are covered.
- Every frozen error.code is produced by at least one test.
- MCP bridge runs against a stub stdio server advertising 4 and 12 tools.

**GM-063 — Real geomeshy smoke test on Linux**

- Version, passing build, failing-check build (exit 1 with artifacts), unknown flag (exit 2), tools positional rejection, discovery JSON and api dump all assert the captured behaviour.
- Fixtures are copied into a temp dir; nothing is written into the clone or docs.
- A protected-path out is rejected before any spawn.
- A long job streams and cancels with no surviving descendant process.
- On a host without geomeshy the script reports SKIPPED explicitly and does not count as green.

**GM-064 — Security boundary test suite**

- Every row of specs/07 section 10.3 has a negative test returning the documented code.
- Argv-injection attempts stay inside a single argv element and spawn nothing extra.
- Origin and content-type enforcement is covered.
- The suite asserts shell: true appears nowhere in server/.

**GM-065 — Frontend gates: typecheck, lint, build and static assertions**

- npm run typecheck, npm run lint and npm run build pass.
- No parameter id or flag literal exists in web/src outside tests.
- The built bundle contains no CDN URL.
- The iframe sandbox attribute assertion passes.

**GM-066 — Headless UI smoke test (Playwright + Chromium, Linux)**

- Covers boot, tier counts, argv preview parity, a real build job, mesh/image/report/html previews, cancel, tooltips, file browser filters and the export modal.
- Asserts zero console errors and no unexpected network request.
- Reports SKIPPED explicitly when Playwright is absent.

**GM-071 — Review the backend for injection, traversal, SSRF, secrets and schema drift**

- No shell usage, no string-built argv, no path used without the resolver.
- SSRF rules and redirect re-validation are present and complete.
- Secrets never reach responses, logs, job records or child env.
- Validation covers the whole constraint table; drift detection is present.
- Findings only; no files are modified.

**GM-072 — Review the frontend for XSS, iframe sandbox, schema purity and accessibility**

- No hard-coded parameter or flag; controls come from the capabilities document.
- The HTML preview sandbox and CSP are exactly as specified; no dangerouslySetInnerHTML path renders untrusted content.
- Tooltip accessibility contract holds (focus, aria-describedby, Escape).
- Findings only; no files are modified.

**GM-073 — Review the OpenCode V2 export against the published schema**

- Emitted JSONC validates against https://opencode.ai/config.json for every fixture.
- No enabled key, no scalar timeout, no V1 permission names, no doom_loop or lsp.
- permissions is an ordered array and its order survives export.
- Global writes require acknowledgement and always create a backup.
- Findings only; no files are modified.

**GM-080 — Remediate backend review findings**

- Every accepted finding in reviews/backend-review.md is fixed or explicitly deferred with a reason in the ticket.
- Each fix has a regression test.
- The security and integration suites stay green.

**GM-081 — Remediate frontend review findings**

- Every accepted finding in reviews/frontend-review.md is fixed or explicitly deferred with a reason.
- Each fix has a regression test or a static assertion.
- Typecheck, lint and build stay green.

**GM-082 — Remediate spec and export review findings**

- Every accepted finding in reviews/specs-review.md and reviews/export-review.md is fixed.
- Contract changes are recorded as an addendum with the api_version impact.
- The kanban board reflects any ticket split or dependency change.

**GM-090 — Final verification: full matrix green, protected clone untouched, docs and log updated**

- All six npm scripts in specs/07 section 10 pass on the Linux host, with the geomeshy smoke and UI smoke not skipped.
- The GeoMeshy clone is byte-identical before and after (git status --porcelain unchanged).
- No UNVERIFIED item is silently promoted to a claim; each remaining item still names its verification step.
- The environment log records every process launched and every file created outside .3dcp.
- The board is updated to Done for every completed ticket.

## Ready (4)

| ID | Title | Assignee | Depends on | Artifacts |
| --- | --- | --- | --- | --- |
| GM-010 | Scaffold the server (Hono app, config, error envelope, health/meta, static serving) | backend-builder | GM-001 | server/, shared/src/api.ts, config/.env.example |
| GM-040 | Scaffold the web app (Vite, React, TypeScript, Tailwind, api client, SSE client) | frontend-builder | GM-001 | web/ |
| GM-070 | Review the spec set for invented GeoMeshy facts and contract consistency | code-reviewer | GM-001, GM-002, GM-003, GM-004, GM-005, GM-006, GM-007, GM-009 | reviews/specs-review.md |
| GM-092 | Create config/glossary-overlay.json and config/protected-paths.json | spec-architect | GM-001, GM-006 | config/glossary-overlay.json, config/protected-paths.json, config/.env.example |

### Acceptance criteria — Ready

**GM-010 — Scaffold the server (Hono app, config, error envelope, health/meta, static serving)**

- App boots on 127.0.0.1:4317 by default and refuses a non-loopback host without CONTROL_PLANE_TOKEN.
- GET /api/health and GET /api/meta return the documented shapes; request ids are attached to every response.
- Every non-2xx response uses the frozen error envelope with a code from the frozen set.
- Frozen contract types live in shared/ and are imported by both server and web.
- Static SPA serving works in production mode; Vite proxy documented for dev.

**GM-040 — Scaffold the web app (Vite, React, TypeScript, Tailwind, api client, SSE client)**

- Dark developer UI, no CDN dependency, three bundled locally.
- API client handles the frozen error envelope and surfaces error.code plus details.
- SSE client supports resume with after_seq and Last-Event-ID.
- App boots with a mocked API and renders the tool tab shell.

**GM-070 — Review the spec set for invented GeoMeshy facts and contract consistency**

- Every GeoMeshy-specific number in the specs traces to docs/verified-geomeshy-facts.md, the capabilities JSON or the captures; anything else is flagged.
- Endpoint, SSE, job-state and error-code tables are identical across specs 01, 04 and 07.
- Tier counts and parameter lists match the capabilities JSON exactly.
- Every UNVERIFIED item names a concrete verification step.
- Findings only; no files are modified.

**GM-092 — Create config/glossary-overlay.json and config/protected-paths.json**

- The overlay holds only additions: no id may redefine a capabilities glossary entry, and every entry satisfies the six-field contract (id, term, aliases, short_definition, plain_english, notes).
- App-specific terms used in the UI (allowlisted root, writable root, protected path, job, artifact, tier, lock, confidence, fallback) are defined.
- protected-paths.json lists the GeoMeshy clone paths for both hosts and is consumed by the path resolver.
- .env.example matches specs/01 section 14 with no secret values.
- Note: Referenced by specs/01 section 11 and specs/06 section 1; the frontend Term component and the coverage tests read them.

## In Progress (0)

_empty_

## In Review (0)

_empty_

## Blocked (1)

| ID | Title | Assignee | Depends on | Artifacts |
| --- | --- | --- | --- | --- |
| GM-067 | Cross-platform check: Windows degraded path, path semantics and kill stub | qa-tester | GM-014, GM-019 | tests/cross-platform/ |

### Acceptance criteria — Blocked

**GM-067 — Cross-platform check: Windows degraded path, path semantics and kill stub**

- On Windows with no geomeshy binary the app starts, shows the documented setup state and every job endpoint returns 409 tool_unavailable without spawning.
- Path semantics tests run with win32 rules.
- Process-tree kill is verified against a stub spawner, not against geomeshy.
- Note: Blocked for the real-binary portion: there is no Rust toolchain and no geomeshy build on the Windows host. The degraded-path and stub parts can proceed.

## Done (9)

| ID | Title | Assignee | Depends on | Artifacts |
| --- | --- | --- | --- | --- |
| GM-001 | Freeze architecture and API contract (specs/01-architecture.md) | spec-architect | – | specs/01-architecture.md |
| GM-002 | Write schema-driven GUI spec (specs/02-geomeshy-gui.md) | spec-architect | GM-001 | specs/02-geomeshy-gui.md |
| GM-003 | Write file browser and preview spec (specs/03-file-browser-and-preview.md) | spec-architect | GM-001 | specs/03-file-browser-and-preview.md |
| GM-004 | Write harness and System 1 spec (specs/04-harness-and-system1.md) | spec-architect | GM-001 | specs/04-harness-and-system1.md |
| GM-005 | Write MCP/skills registry and OpenCode V2 export spec (specs/05-mcp-skills-registry.md) | spec-architect | GM-001 | specs/05-mcp-skills-registry.md |
| GM-006 | Write tooltip and glossary contract (specs/06-tooltip-glossary.md) | spec-architect | GM-002 | specs/06-tooltip-glossary.md |
| GM-007 | Write security model and test matrix (specs/07-security-and-testing.md) | spec-architect | GM-003, GM-004, GM-005 | specs/07-security-and-testing.md |
| GM-008 | Produce verified GeoMeshy inputs (facts, capabilities, md index, captures) | spec-architect | – | docs/verified-geomeshy-facts.md, docs/geomeshy-capabilities.json, docs/geomeshy-md-index.md, docs/cli-captures/cli/ |
| GM-009 | Publish kanban board and ticket set | spec-architect | GM-001, GM-002, GM-003, GM-004, GM-005, GM-006, GM-007 | KANBAN.md, kanban/board.json |

### Acceptance criteria — Done

**GM-001 — Freeze architecture and API contract (specs/01-architecture.md)**

- Stack choice justified against this machine (Node on both hosts, no Rust on Windows, no GPU).
- Directory layout and ownership table present.
- Tool Adapter interface, registry, states, Add-Tool flow and blender-mcp placeholder documented.
- Full endpoint list with request/response shapes, error envelope, SSE event names, job states, cancel semantics.
- Validation/argv table, timeout table, env vars, binary resolution, setup states, data dir, change control present.
- Note: Includes the MCP bridge endpoint addendum (section 8.10).

**GM-002 — Write schema-driven GUI spec (specs/02-geomeshy-gui.md)**

- Tier rules stated (per-command and per-parameter rank test) including the fast-tier out-parameter trap.
- Balanced tier justified by the 12-control panel budget and the 2167/2243 advanced surface.
- Exact per-command parameter lists for Fast, Balanced and Advanced.
- Live argv preview, reset-to-default, System 1 badges with confidence/reason and lock/override specified.
- Image routes A/B/C specified with the labeling contract that never presents core GeoMeshy as image-to-3D.

**GM-003 — Write file browser and preview spec (specs/03-file-browser-and-preview.md)**

- Root model (allowlist, canonical realpath, symlink policy, protected paths, writable flag) specified.
- Per-tool and consolidated browsers with all filters specified.
- Previewers specified for glb/obj/stl, png/gif plus baseline-vs-candidate, html sandbox, json pass/fail, geo/rhai read-only with untrusted warning.
- Caps, download rules and acceptance criteria present.

**GM-004 — Write harness and System 1 spec (specs/04-harness-and-system1.md)**

- Deterministic mode: spawn policy, structured error capture, result capture, artifact detection, log caps.
- MCP bridge mode: verified tool counts, protocol, limits, session lifecycle, cancel caveat.
- LLM mode: providers, server-side keys, draft contract, hallucination guard, iterate-critique-repair loop, diagnosis.
- System 1: normalized contract, provider table with UNVERIFIED upstream shapes, deterministic heuristic table, runtime rules.

**GM-005 — Write MCP/skills registry and OpenCode V2 export spec (specs/05-mcp-skills-registry.md)**

- Local/remote server field contracts with disabled (never enabled), protocol, codemode, pool, timeout object.
- Permissions as an ordered array with last-match-wins, wildcard semantics, base policy, V1 name rejection.
- Export: project-local default, diff preview, backup, global acknowledgement, blocked reasons, JSONC preservation.
- GeoMeshy MCP pre-registered (protocol legacy, disabled) and a labelled disabled blender-mcp stub.

**GM-006 — Write tooltip and glossary contract (specs/06-tooltip-glossary.md)**

- Glossary entry contract and the five-field parameter tooltip contract specified.
- tooltip_quality presentation rules (curated, doc-mined, registration-derived) and honesty rules specified.
- Accessibility requirements (hover + focus, aria-describedby, Escape, fixed section order) specified.
- Three-layer coverage test specified with the 100% gate and an overlay mechanism that respects the frozen tools/docs.

**GM-007 — Write security model and test matrix (specs/07-security-and-testing.md)**

- Loopback bind, Origin/CSRF, headers, app CSP, outbound allowlist specified.
- Filesystem, process-spawn, untrusted-confirmation, SSRF, secret, MCP and dependency rules specified.
- Test matrix with the six npm scripts and per-area cases specified, including the real geomeshy smoke and the UI smoke.
- Cross-platform differences (binary, browser, process-tree kill, Node path, Playwright) documented.

**GM-008 — Produce verified GeoMeshy inputs (facts, capabilities, md index, captures)**

- Capabilities JSON validates: 18 commands, 100 CLI parameters, 1 env var, 9 constants, 7 model functions, 403 functions, 1723 options, 56 glossary terms.
- Every parameter has the twelve required fields and a complete five-field tooltip.
- Facts and index agree with the captured CLI output for commit e8dbc00.
- Note: Frozen inputs; nobody regenerates or edits them in this project.

**GM-009 — Publish kanban board and ticket set**

- All six columns present and every ticket has id, title, status, assignee, depends_on and acceptance criteria.
- Dependencies form a DAG with no cycles.
- Granularity is one-session-per-ticket.

