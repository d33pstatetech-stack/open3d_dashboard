# MapSynth review 02 (re-review after remediation)

Reviewer: code-reviewer (`console-nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`), independent from builders.

## Findings

No new Critical, High, or Medium findings. The earlier F1 and F2 items are verified fixed. The checklist rows below are mandatory review dimensions that passed.

| ID | Severity | Area | file:line | Finding | Concrete fix |
| --- | --- | --- | --- | --- | --- |
| F1 | Low | Configuration | `.env.example:16-17` | Verified fixed: `MAPSYNTH_ALLOW_CRATE_WRITES=0` is documented with the enablement rule | None |
| F2 | Medium | PBR preview | `web/src/ui/Files.tsx:77` | Verified fixed: all PBR suffixes are previewed and siblings are derived from any selected map | None |
| C1 | Medium | No invented GeoMeshy surface | `specs/02-geomeshy-gui.md:220` | Checklist dimension; all MapSynth flags are source-verified and no GeoMeshy surface was changed | None |
| C2 | High | Injection and containment | `server/src/jobs/runner.ts` | Checklist dimension; argv arrays and realpath containment remain intact | None |
| C3 | High | SSRF | `server/src/security/ssrf.ts:156` | Checklist dimension; no new SSRF surface was added by MapSynth | None |
| C4 | Medium | XSS and iframe safety | `web/src/App.tsx:92` | Checklist dimension; External Assets uses safe anchors and no untrusted HTML rendering | None |
| C5 | Medium | Secret leakage | `.env.example` | Checklist dimension; no secrets added | None |
| C6 | Medium | OpenCode V2 schema correctness | `server/src/features/mcp.ts:341-352` | Checklist dimension; MapSynth declares `mcp: null` | None |
| C7 | Medium | Tooltip coverage | `docs/geomeshy-capabilities.json` | Checklist dimension; MapSynth tooltips are complete | None |
| C8 | Medium | Core vs experiments | `specs/02-geomeshy-gui.md:220` | Checklist dimension; boundary preserved | None |
| C9 | Medium | Tiering and System 1 | `specs/02-geomeshy-gui.md:57-65` | Checklist dimension; tiers and heuristic fallback are defensible | None |
| C10 | Medium | Robustness | `server/src/jobs/runner.ts` | Checklist dimension; job lifecycle remains intact | None |

## Verified clean

- F1 and F2 are fixed.
- No invented GeoMeshy surface: MapSynth flags are source-verified and GeoMeshy is untouched.
- No shell interpolation or path traversal regressions.
- No new SSRF surface.
- No `dangerouslySetInnerHTML` with untrusted content; External Assets anchors use `rel="noopener noreferrer"`.
- No secrets added.
- OpenCode V2 schema remains valid.
- Tooltip coverage is complete.
- Core vs. experiments boundary and MatSynth disclaimer are preserved.
- Tiering and System 1 behavior remain defensible.
- Job lifecycle and subprocess cleanup remain intact.

## Not verified

- SSRF behavior of `fetchRawResponse` was not executed.
- OpenCode V2 export file was not located for a live schema check.
- MapSynth runtime behavior was not executed (no Rust toolchain and no `target/` on this host).
- GeoMeshy clone source was not directly cross-checked in this session.