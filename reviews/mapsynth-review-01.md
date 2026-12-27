# MapSynth review 01

Reviewer: code-reviewer (`console-nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`), independent from builders.

## Findings

| ID | Severity | Area | file:line | Finding | Concrete fix |
| --- | --- | --- | --- | --- | --- |
| F1 | Low | Configuration | `.env.example` | `MAPSYNTH_ALLOW_CRATE_WRITES` had no default/documentation value, while code defaults to blocked | Document the default as `0` and explain that `1` enables `fit` and `ab --fit` |
| F2 | Medium | PBR preview | `web/src/ui/Files.tsx` | PBR preview only rendered for `_diff.*` files, so other members of a PBR set did not get the preview path | Render `PbrPreview` for any `_diff`, `_nor_gl`, `_rough`, or `_disp` map and derive the diff sibling from the selected file |

## Verified clean

- No invented MapSynth CLI surface: all nine subcommands and their flags are source-verified.
- No shell interpolation: jobs use argv arrays with `shell: false`.
- Path containment and symlink escape checks remain intact.
- SSRF has no new MapSynth surface: `core_accepts_image_input` is false and External Assets is static.
- No `dangerouslySetInnerHTML` with untrusted content; External Assets anchors use `rel="noopener noreferrer"`.
- No secrets in `.env.example` or child environments.
- OpenCode V2 schema remains valid: MapSynth declares `mcp: null`.
- Tooltip coverage is complete for all 43 CLI parameters and 10 library entries.
- Core vs. experiments boundary preserved; MatSynth disclaimer preserved.
- Tiering and System 1 behavior are defensible and deterministic.
- Job lifecycle and subprocess cleanup remain intact.

## Not verified

- SSRF behavior of `fetchRawResponse` was not executed.
- OpenCode V2 export file was not located for a live schema check.
- MapSynth runtime behavior was not executed (no Rust toolchain and no `target/` on this host).