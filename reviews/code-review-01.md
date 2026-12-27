# Code review 01 — implementation (independent model)

Reviewer: `console-nvidia/nvidia/nemotron-3.5-lightning-30b-a3b` — a different model
family from the builders (backend written by the orchestrator on `minimax-m4` and by an
earlier agent on `kimi-k3.1-pro`; frontend written by `arena/arena-auto`). Strictly
read-only: edit and shell denied; the orchestrator saved the report verbatim.

Scope: `server/src/**`, `web/src/**`, `shared/contract.ts`, `tests/**`, checked against
`docs/verified-geomeshy-facts.md` and `docs/geomeshy-capabilities.json`.

Severity: 1 High, 1 Medium, no Critical.

| ID | Severity | Area | file:line | Finding | Concrete fix |
|---|---|---|---|---|---|
| F1 | Medium | SSRF | `server/src/security/ssrf.ts:263` | `sniffImageMime` is defined but never called in the image fetch path. `fetchImage` (`server/src/features/images.ts`) relies on the `IMAGE_CONTENT_TYPES` allowlist only, so the magic-byte verification rule from `specs/07` §5 is not enforced during image fetches. | Integrate `sniffImageMime` into the fetch pipeline after `fetchGuarded`, or document that the content-type allowlist replaces magic-byte checks. |
| F2 | High | Import-escape | `server/src/jobs/plan.ts:540-577` | The import scan is wired in, but it is an approximation: GeoMeshy's Rhai resolver accepts `..` and absolute paths verbatim, so a static scan cannot *guarantee* containment the way a real sandbox would. | Annotate the limitation: the scan removes the realistic escape routes but cannot reproduce the resolver exactly; state the residual risk in the spec and in the UI copy. |

## Verified clean (as reported by the reviewer)

1. **No invented GeoMeshy surface** — every subcommand, flag, default, range and env var
   used in code traces to `docs/verified-geomeshy-facts.md`, `docs/cli-captures/` or the
   clone's `crates/geomeshy-cli/src/main.rs`; all 18 commands and allowlists match.
2. **Injection and containment** — no `shell: true` anywhere; all children go through
   `spawnNoShell` with `shell: false`, argv arrays only and an env allowlist;
   `validateRel`/`resolveInRoot` block traversal; `findSymlinkEscape` handles symlinks.
3. **Import-escape control** — the scan runs for every `.rhai` positional from both
   `/api/tools/:toolId/argv-preview` and `/api/tools/:toolId/jobs`; no API bypass found.
4. **SSRF** — scheme allowlist, DNS resolution with address blocking, redirect
   re-validation (≤3 hops), timeout, byte cap, content-type allowlist, no credentials or
   proxy use. (Magic-byte integration is F1.)
5. **XSS and iframe safety** — the HTML CSP is
   `sandbox allow-scripts; default-src 'none'; ...; frame-ancestors 'self'`, never
   `allow-same-origin` with `allow-scripts`; the previewer uses `sandbox="allow-scripts"`;
   no `dangerouslySetInnerHTML`/`innerHTML`/`eval` in `web/src` (the `offlineDocument`
   helper strips `script`, `iframe` and friends before injecting).
6. **Secret leakage** — `/api/secrets` returns booleans only; `llm.public()` returns
   `has_key` without the value; the redactor and error sanitiser cover logs and messages.
7. **OpenCode V2 export** — `mcp.servers.<name>`, `disabled` (never `enabled`),
   `protocol` limited to `auto|legacy|2026-07-28`, `permissions` as an ordered array of
   `{action, resource, effect}` with `allow|ask|deny`, schema-legal keys only, JSONC
   comments preserved, no silent global write.
8. **Tooltip and tier coverage** — every parameter in the capabilities JSON carries all
   five tooltip parts; tier counts Fast 4/3, Balanced 8/26, Advanced 18/100 match.
9. **Core vs experiments** — route A is labelled experimental and disabled when
   undetected, route B says the image never becomes geometry, route C says no adapter is
   registered; `core_accepts_image_input` is `false`.
10. **Robustness** — `markInterrupted()`, `shutdown()`, cancel with process-tree cleanup
    (Linux `kill(-pid)`, Windows `taskkill /T`), SSE termination, artifact polling that
    ignores transient files, timeouts cleared on settle.

## Not verified (as reported by the reviewer)

- The import-escape transcript was not re-run by the reviewer (it relied on
  `docs/verified-geomeshy-facts.md`).
- Benchmark timings in `benchmarks/*` are unverified.
- The `offlineDocument` sanitiser was not formally proven against every HTML vector.
- Custom `resolveHost` implementations for SSRF were not examined beyond the default.
- Whether omitting `sniffImageMime` was intentional could not be determined.
