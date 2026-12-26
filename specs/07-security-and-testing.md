# 07 — Security model and required test matrix

Threat model: a single local user, but the inputs are not all trusted. Untrusted inputs
are model files (`.geo`/`.rhai`), uploaded/fetched images, LLM output, remote MCP servers,
existing OpenCode config files, and any file already on disk that a root exposes.

## 1. Network exposure

| Control | Rule |
| --- | --- |
| Bind | `127.0.0.1` by default. A non-loopback `CONTROL_PLANE_HOST` refuses to start unless `CONTROL_PLANE_TOKEN` is set. |
| Auth | None on loopback. With a token, every `/api/*` request needs `Authorization: Bearer <token>`; SSE may use `?token=` (accepted only because loopback is the supported mode; the UI shows a banner). |
| CSRF / cross-origin | Every mutating request must carry `Content-Type: application/json` and an `Origin` equal to `http://127.0.0.1:<port>` or `http://localhost:<port>`. Anything else → `403 bad_request` with `details.reason = "origin"`. |
| Response headers | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` for the app shell, `Cache-Control: no-store` for `/api/*`. |
| App CSP | `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'` — no CDN, no inline script in the SPA. |
| Telemetry | None. No analytics, no crash reporting, no update check. |
| Outbound allowlist | Only these user-triggered calls leave the machine: image URL fetch (`specs/07` §5), LLM provider calls, System 1 provider calls, remote MCP test/bridge, and capabilities-from-URL for a user-registered adapter (https only). Everything else is offline by design. |

## 2. Filesystem

Every path used by the server goes through one resolver (`specs/01` §11). Additional
rules:

| Rule | Detail |
| --- | --- |
| `rel` inputs | Must be relative, must not contain `..`, NUL, or an absolute prefix; normalized with `path.posix`-style joining then re-checked after resolution. |
| Filenames on write | Reject Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`), trailing dots/spaces, and names longer than 255 bytes. |
| Case | Containment compares case-insensitively on Windows and case-sensitively elsewhere; the canonical path from `fs.realpath` is authoritative. |
| Roots | Explicit allowlist only; no implicit `$HOME`, no `/`, no drive roots. `writable` defaults to `false`. |
| Protected paths | The GeoMeshy clone (both `C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\GeoMeshy` and `~/projects/geomeshy-src`) is blocked for every write, `--out`, upload, mkdir and delete → `403 protected_path`. Read-only browsing requires the user to add it explicitly. |
| Output paths | Always explicit and inside a writable root (`specs/01` §10.4); GeoMeshy's implicit `<model dir>/out` default is never relied on. |
| Size caps | text write ≤ 1 MiB, upload ≤ 64 MiB, JSON body ≤ 2 MiB, image ≤ 32 MiB, inline preview caps per `specs/03` §4. Over-cap → `413 payload_too_large`. |
| Deletes | Only inside writable roots; directories require `recursive=true`; the resolved path must not be the root itself. |
| No traversal in filenames | `Content-Disposition` filenames use `path.basename` only. |
| Secrets on disk | `.3dcp/secrets/<name>` with mode `0600` on POSIX; on Windows the file lives under the user profile directory and the app does not attempt ACL changes (documented limitation). |

## 3. Process spawning

| Rule | Detail |
| --- | --- |
| No shell | `spawn(bin, argv, {shell:false})` everywhere. A repo-wide test asserts `shell: true` appears nowhere in `server/`. |
| Argv provenance | Every argv element is either (a) the resolved binary, (b) the command name from `[CAP]`, (c) a positional resolved from a root-relative ref, or (d) a flag name from `[CAP]` plus a validated value. No element is ever built by concatenating user text with a flag. |
| Schema validation | Unknown parameter id → `400 unknown_parameter`; unknown command → `400 unknown_command`; invalid value → `422 validation_failed`; positional count violations → `400 missing_positional` / `too_many_positionals`. Validation happens **before** spawn. |
| Drift detection | A stderr line `error: unknown option --<flag>` for a flag the control plane emitted raises a job warning and a `geomeshy-version` setup state, because `[CAP]` was captured from commit `e8dbc00`. |
| Env | Allowlist only (`specs/01` §14). LLM/System 1 keys and the bearer token never reach a child. |
| cwd | An allowlisted root; never the protected clone. |
| Timeouts | Per command (`specs/01` §12) with a hard kill. |
| Kill | Linux: process group `SIGTERM` → 5 s → `SIGKILL`. Windows: `taskkill /PID <pid> /T` → 5 s → `/T /F`. |
| stdin | `"ignore"`; no command reads stdin. |
| No eval | LLM output is never executed as code by the server; it is written to a file and only GeoMeshy may execute it, under a confirmation. |

## 4. Untrusted-content confirmation

`confirm_untrusted: true` is required (otherwise
`409 untrusted_script_confirmation_required`) when a job would cause GeoMeshy or a Python
route to execute content that is not app-created:

| Case | Untrusted? |
| --- | --- |
| `.geo`/`.rhai` written by this app **in this session** into an app-owned root | trusted (still shown in the confirmation summary) |
| Any pre-existing `.geo`/`.rhai` in a user root | untrusted → confirm |
| Any uploaded file | untrusted → confirm |
| Any LLM-drafted file | untrusted → confirm |
| Parameter-only jobs (`compare`, `critic`, `tools`, `api`) | no execution → no confirmation |
| Python route A | always confirm (arbitrary local model code) |

The confirmation dialog names the file, its root, its origin, and states the real
constraints: the Rhai engine is sandboxed (no file, network or process access), imports
resolve only inside the model's own directory, and the model aborts after 900 s `[VF §2]`
`[VF §1]`. `.geo` files bypass the Rhai engine entirely `[VF §2]`.

Text from files, reports and tool stdout is **data, never instructions**: the LLM harness
must wrap it in a delimited block and instruct the model to treat it as data.

## 5. SSRF rules for image URL fetch

`POST /api/images/fetch` (and any other outbound fetch, including capabilities-from-URL):

1. Scheme must be `http` or `https`. `file:`, `data:`, `blob:`, `ftp:`, `gopher:` and
   anything else → `400 ssrf_blocked` (`reason: "scheme"`).
2. No credentials in the URL (`user:pass@host`) → `ssrf_blocked` (`reason: "credentials"`).
3. Resolve the hostname to **all** addresses (A + AAAA) before connecting. Block every
   address in: loopback (`127.0.0.0/8`, `::1`), private (`10/8`, `172.16/12`, `192.168/16`,
   `fc00::/7`), link-local (`169.254/16`, `fe80::/10`), CGNAT (`100.64/10`), multicast and
   broadcast, IPv4-mapped/IPv6-mapped equivalents of the above, and the cloud metadata
   endpoints (`169.254.169.254`, `fd00:ec2::254`). → `ssrf_blocked` (`reason: "address"`).
4. Connect to a **pinned resolved IP** (Host header preserved) so a second DNS answer
   cannot redirect the connection (DNS rebinding).
5. Redirects: maximum 3; **every** hop is re-validated from step 1. A redirect to a
   blocked target → `ssrf_blocked` (`reason: "redirect"`).
6. Timeout 10 s (hard cap 30 s); response body cap 10 MiB
   (`CONTROL_PLANE_IMAGE_MAX_BYTES`); abort on exceeding.
7. `Content-Type` allowlist: `image/png`, `image/jpeg`, `image/webp`, `image/gif`.
   Anything else → `415 unsupported_media_type`.
8. No cookies, no `Authorization`, no proxy environment variables honoured, no
   `Range` requests, no response caching outside `.3dcp/uploads/images/`.
9. The fetched bytes are validated as an image (magic bytes) before being stored; the
   file is stored under a server-generated name, never the URL's filename.
10. Logging records the host and the block reason code only — never query strings, which
    may contain tokens.
11. `CONTROL_PLANE_IMAGE_FETCH=0` disables the endpoint entirely (`403 bad_request`,
    `details.reason: "image_fetch_disabled"`).

The route-A Python pipelines and the LLM/System 1 providers are **not** subject to these
rules (they are configured endpoints), but their base URLs must be absolute `http(s)`
URLs and are never taken from user input at request time.

## 6. Secrets

| Rule | Detail |
| --- | --- |
| Storage | `.env` (never committed with values) or `.3dcp/secrets/<NAME>` (`0600`). Allowed names: `LLM_API_KEY`, `SYSTEM1_API_KEY`, `MCP_REMOTE_TOKEN`. |
| Never exposed | No endpoint returns a value; `GET /api/secrets` returns `{name, present, source, updated_at}` only. |
| Never logged | Log redaction replaces any value matching a known secret name or a high-entropy token pattern; redaction is unit-tested. |
| Never in argv/env of children | The child env allowlist excludes them. |
| Never in URLs | Except the SSE `?token=` fallback, which is documented as loopback-only. |
| Never in exported config | Exported `headers`/`environment` values must be `{env:NAME}`; a literal-looking credential blocks the export (`raw_secret_detected`). |
| Rotation | `DELETE /api/secrets/:name` then `PUT`; config caches that hold a key are invalidated on change. |
| Tests | A grep-based test asserts no fixture contains a real key and that responses/logs never echo a sentinel secret value. |

## 7. MCP and config-file safety

- The GeoMeshy MCP server is **not a sandbox**: `--allow-build` is never added by default
  and enabling it shows the warning `[VF §4]`.
- MCP entries ship `disabled: true`; a disabled entry is never spawned (test returns
  `409 tool_disabled`).
- Remote MCP entries require an absolute `https://` URL; OAuth tokens are never stored in
  the registry — only `{env:NAME}` references.
- The exporter never overwrites an unparsable config, never writes without a preview +
  confirmation, always backs up, and requires an explicit acknowledgement for the global
  config (`specs/05` §6).
- An existing config file is treated as untrusted input: it is parsed with `jsonc-parser`
  and only the three managed keys are modified.

## 8. Dependency and supply chain

- Lockfile committed; `npm ci` in CI; no `postinstall` network access; no telemetry SDKs.
- `three` is bundled locally — the app makes **no** CDN request at runtime (GeoMeshy's own
  HTML viewer does, which is why it is sandboxed and warned about).
- `npm audit --omit=dev` must report no high/critical findings for the server and web
  packages.

## 9. Logging and audit

- Server log at `.3dcp/logs/server.log`, rotated at 10 MiB, 3 files kept.
- Default level `info` logs: request id, method, path, status, duration, job id, tool id,
  command name, exit code, artifact count. **No** parameter values, no file contents, no
  request bodies, no prompts, no keys.
- `debug` adds argv (with positional paths) and provider request/response shapes; it still
  redacts secrets and never logs file contents or prompts' full text.
- Blocked security events (`path_outside_root`, `symlink_escape`, `protected_path`,
  `ssrf_blocked`, `untrusted_script_confirmation_required`, `export_blocked`) are logged
  at `warn` with the reason code and the root id — never the full attempted path outside
  the root, and never a URL query string.
- No log line may contain a sentinel secret value (unit-tested).

## 10. Required test matrix

Script names are part of the contract (QA implements them in `package.json`):

| Script | Scope |
| --- | --- |
| `npm run test:unit` | vitest, no network, no geomeshy |
| `npm run test:integration` | vitest + HTTP against the app with a **mocked runner** |
| `npm run test:security` | boundary tests (§10.3) |
| `npm run test:smoke:geomeshy` | real geomeshy, Linux only (§10.4) |
| `npm run typecheck` / `npm run lint` / `npm run build` | frontend gates |
| `npm run test:ui` | Playwright + Chromium, Linux only (§10.6) |

No test may write into `docs/`, `specs/`, `kanban/`, `tools/`, the GeoMeshy clone, or any
OpenCode config. All fixtures are copied into a temp directory first.

### 10.1 Unit

| Area | Cases |
| --- | --- |
| Validators | One case per `type` in `specs/01` §10.2 (accept + reject), plus every row of the §10.3 constraint table (`render` toon preconditions, pixel path needs `--ss 1`, `bake` maps/ao-in-color, size bounds 16..8192 / 64..8192 / ≤4096, `vary` ≤ 48, `compare` 0..1 + schema 2). |
| argv builder | switch emits no value; non-repeatable emitted once; repeatable emits one pair per element in order; long flags only; positional order; `argsPrefix`. |
| Output resolver | Directory vs file per command; extension per command; explicit `--out` always present; `no_writable_root`. |
| Path resolver | containment, symlink escape, protected path, `..`, NUL, absolute `rel`, Windows reserved names, case-insensitive containment on `win32`, root swapped by a symlink after registration. |
| SSRF | scheme, credentials, loopback/private/link-local/CGNAT/IPv6-mapped/metadata, redirect re-validation (3 hops max), content-type allowlist, size cap, timeout, magic-byte validation. |
| JSONC export | comment/format preservation (golden file), op diff, every `block_reason`, `expected_sha256` mismatch, backup contents equal pre-write bytes, whole-object server replacement warning. |
| Permissions | required fields, effect enum, V1 name rejection (`bash`, `task`, `permission`), `doom_loop`/`lsp` rejection, last-match simulator, wildcard semantics (`*`, `?`, trailing `*` on shell), multi-resource deny/ask resolution. |
| System 1 | heuristic determinism (same input → same output), response invariants (`yes + no = 1`, ranges), suggestion table values, not-auto-settable rejections, fallback on provider error/timeout with `fallback_used: true`. |
| Tooltips | `specs/06` §4.1 schema layer + §4.2 static UI layer, including mutation tests. |
| Capabilities | shape + counts, sectioned fetch, `ETag`/`304`, startup self-check failure → adapter `unavailable`. |
| Errors | every frozen `error.code` is produced by at least one test. |
| Redaction | sentinel secret never appears in a log line, job record, or response. |
| Hallucination guard | a draft containing a function absent from `[CAP] script_api.functions` is rejected and nothing is written. |

### 10.2 API integration (mocked runner)

| Area | Cases |
| --- | --- |
| Contract | Every endpoint in `specs/01` §8 returns its documented shape; unknown routes → `404 not_found`; error envelope on every failure. |
| Jobs | create → `snapshot`/`state`/`stdout`/`stderr`/`artifact`/`exit`/`done`; resume with `after_seq` without duplicates; exit 0/1/2 mapping; exit 1 still reports artifacts; cancel on `queued`/`running`/terminal; timeout → `timed_out`; concurrency cap → `queued`; persistence + restart → `interrupted`. |
| Files | roots CRUD (including conflicts), listing filters, consolidated union, preview descriptor, raw/text/download headers, write/upload/mkdir/delete, size caps. |
| Images | upload caps and MIME validation, fetch through a mocked resolver exercising the SSRF rules, route list with A disabled. |
| LLM | config never echoes a key; draft/critique/diagnose against a fake provider; session SSE order; cancel. |
| System 1 | decide + suggest-params with heuristic and with a failing provider. |
| MCP | servers/skills/tools/permissions CRUD, validate, export preview (no write) and apply (backup + sha), bridge session against a **stub stdio server** that advertises 4 tools (and 12 with the build flag). |
| Origin/CSRF | mutating request with a wrong or missing `Origin` → `403`. |

### 10.3 Security boundary

| Case | Expected |
| --- | --- |
| `rel` = `../../etc/passwd`, `/etc/passwd`, `..\\..\\windows\\system32`, `a\0b` | `403 path_outside_root` (or `400 bad_request` for NUL) |
| symlink inside a root → outside | `403 symlink_escape` |
| root replaced by a symlink after registration | `403 path_outside_root` |
| write/upload/delete/`--out` into the protected clone | `403 protected_path` |
| write into a read-only root | `403 protected_path` or `403 path_outside_root` (documented per endpoint) |
| model filename containing `--out`, `;`, `&&`, quotes, spaces, newline | argv element stays one literal argument; no extra process, no shell |
| parameter value containing a flag string (`"--allow-build"`) | treated as a value, never as a flag |
| unknown parameter id / unknown command | `400 unknown_parameter` / `400 unknown_command`, no spawn |
| SSRF attempts (localhost, `169.254.169.254`, `[::1]`, `10.0.0.1`, `100.64.0.1`, IPv4-mapped IPv6, redirect to private, `file://`, credentials in URL) | `400 ssrf_blocked` with the documented reason |
| oversized body / oversized upload / oversized text write | `413 payload_too_large` |
| untrusted `.rhai` without `confirm_untrusted` | `409 untrusted_script_confirmation_required` |
| global export without acknowledgement | `409 export_blocked` |
| raw secret in an exported header | `409 export_blocked` (`raw_secret_detected`) |
| target config with a JSONC syntax error | `409 export_blocked` (`unparsable_target`) |
| mutating request with a foreign `Origin` | `403` |
| `shell: true` anywhere in `server/` | test fails (static grep) |
| sentinel secret in a log/response/job record | test fails |

### 10.4 Real geomeshy smoke (Linux)

Runs only where a geomeshy binary resolves; otherwise it reports `SKIPPED (no geomeshy)`
and the run is **not** green for release.

| Case | Assertion |
| --- | --- |
| Health | `geomeshy --version` exits 0 and matches `^geomeshy \d+\.\d+\.\d+$` (captured: `geomeshy 0.1.0` `[VF §9]`) |
| Passing build | Copy a model source from the Linux clone (`examples/robot_arm/robot.geo`) into a temp dir; `build --out <tmp>` exits 0; artifacts `<stem>.glb/.obj/.stl/.html/.png/.json` exist; report has `triangles`, `size_m`, `checks`, `quality.schema == 2`, `asset_exports`, `build_seconds` `[SMOKE]` |
| Failing check | Copy `docs/cli-captures/cli/bad.geo` into a temp dir; `build` exits **1**, artifacts are still written, and `checks.height.ok === false` `[BAD]` `[PROBES]` |
| Unknown flag | `geomeshy build <model> --nope` exits 2 with `error: unknown option --nope` `[PROBES]` |
| `tools` positional | `geomeshy tools bake` exits 2 with `error: tools: use --query TEXT` `[PROBES]` |
| Discovery | `geomeshy tools --query bake` prints JSON with `query`, `kind`, `categories`, `matches`, `category_total`, `match_total`, `truncated`, `guides`, `cli` `[TOOLS]` |
| Signature dump | `geomeshy api` prints non-empty text (~500 signature lines unfiltered) |
| Protected path | A job whose `--out` would land inside the clone is rejected by the server with `403 protected_path` **before** any spawn |
| Streaming | A long job (`vary` with a range knob, or `turntable` with 240 frames) streams stdout/stderr and can be cancelled; no descendant process survives |

### 10.5 Frontend gates

`npm run typecheck` (`tsc --noEmit`), `npm run lint`, `npm run build` — all must pass.
Additional static assertions: no parameter id/flag literal in `web/src` outside tests; no
`http://`/`https://` CDN URL in the built bundle; the iframe sandbox attribute is the
literal `allow-scripts`.

### 10.6 Headless UI smoke (Playwright + Chromium, Linux)

1. App boots; the GeoMeshy tab shows `ready` (or the exact expected setup state).
2. Tier counts: Fast 4 commands / 3 parameters, Balanced 8 / 26, Advanced 18 / 100.
3. Editing a field updates the argv preview and matches the submitted job's argv.
4. Submit a real `build`; the job drawer streams logs, finishes, and lists artifacts.
5. Preview a `.glb` (canvas non-blank, stats present), a `.png`, a `.json` report with the
   check verdict, and an `.html` viewer inside `sandbox="allow-scripts"` with the CDN
   warning visible.
6. Cancel a long job from the UI; the job reaches `cancelled`.
7. Tooltip checks from `specs/06` §4.3.
8. File browser: per-tool and consolidated views, at least two filters applied.
9. MCP panel: the GeoMeshy entry is disabled, the export modal shows a diff, and applying
   to a temp project config preserves comments.
10. No console error, no failed network request other than the documented ones.

## 11. Cross-platform notes

| Topic | Linux (priority) | Windows |
| --- | --- | --- |
| geomeshy binary | `/home/dev/projects/geomeshy-src/target/debug/geomeshy` exists `[ENVLOG]` | Not built; no Rust toolchain `[ENVLOG]` → the adapter must degrade to `unavailable` with the remedy text, and every job endpoint returns `409 tool_unavailable` |
| `beauty` browser | `GEOMESHY_BROWSER` or PATH lookup `[VF §7]` | Same; the candidate list inside `beauty.rs:35-56` is **UNVERIFIED** |
| Process tree kill | `detached: true` + `kill(-pid)` | `taskkill /PID <pid> /T [/F]`; **UNVERIFIED** until a Windows geomeshy binary exists — test with a stub spawner |
| Path semantics | case-sensitive, `/` | case-insensitive, `\`, reserved device names, drive letters; use `path` APIs only, never string splitting |
| Secret file mode | `0600` | no ACL change attempted (documented limitation) |
| Node | v24.24.0 on PATH | v26.15.1 at `C:\Users\noobdenial\tools\node-v26.15.1-win-x64\node.exe`, **not on PATH** `[ENVLOG]` — scripts must document the explicit invocation |
| Playwright | installed at `~/projects/pw-tools` `[ENVLOG]` | not installed; UI smoke reports SKIPPED |

## 12. Acceptance criteria (security and testing)

1. All six scripts in §10 exist and pass on the Linux host; `test:smoke:geomeshy` and
   `test:ui` are not skipped there.
2. Every row of §10.3 has a passing negative test, and each returns the documented code.
3. `grep -rn "shell: true" server/` returns nothing.
4. No test writes outside a temp directory plus `.3dcp/`.
5. The protected clone is byte-identical before and after the full suite
   (`git status --porcelain` in the clone is unchanged).
6. A sentinel secret never appears in any response, job record, log line, exported config,
   or child process env.
7. The mutation tests in `specs/06` §4.1 fail as expected when a tooltip field is blanked.
8. Windows run (no geomeshy): the app starts, reports the documented setup state, and every
   job endpoint returns `409 tool_unavailable` without spawning anything.
