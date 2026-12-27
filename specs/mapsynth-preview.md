# MapSynth previewers — frozen contract

Status: **FROZEN CONTRACT** (addendum to `specs/03-file-browser-and-preview.md`).
Provenance: `[MCAP]` = `docs/mapsynth-capabilities.json`, `[MSRC]` = MapSynth clone source
at `f214b8b`, `[A01]` = `specs/01-architecture.md`, `[ADP]` = `specs/mapsynth-adapter.md`.

## 1. Output inventory (what MapSynth can produce)

All nine CLI commands write only **PNG** images, **markdown/text** files, and stdout:

| Command | File outputs (verified `[MSRC] src/bin/mapsynth.rs`, `src/material.rs:73-94`, `src/stack.rs:94-100`) |
| --- | --- |
| `gen` | `<scan>_diff_{k}.png`, `<scan>_nor_gl_{k}.png`, `<scan>_rough_{k}.png`, `<scan>_disp_{k}.png` per material (k = size suffix: `1k`/`2k`/raw n<1000) |
| `ab` | the four maps + `ab_<material>.png` sheets + `ab.md` (+ crate `fits/<material>.calib` with `--fit`) |
| `preset` | four maps; `ab_<name>.png` (`--ab`); `<scan>_curv_{k}.png`, `_cavity_{k}.png`, `_poro_{k}.png` (16-bit, `--stack`); `<scan>_id.png`, `<scan>_sdf.png` (16-bit, `--stack`, masonry only) |
| `cards` | `cards_<name>.png` (3×2 contact sheet) |
| `oracle` | `grazing10_<name>.png`, `grazing20_<name>.png`, `wrap2x2_<name>.png` (+ `_scan` variants with refs+disp); markdown table on stdout |
| `relief3d` | `relief3d_<name>_sun<sun_elev>.png`; stats line on stdout |
| `fit` | crate `presets/<name>.preset`; `<out>/ab_<name>.png`; `<out>/<name>.md` |
| `marks` | none (stdout only) |
| `list` | none (stdout only) |

No GLB/OBJ/STL/HTML/JSON is produced by any of the nine commands. (The experimental
`mapsynth_object` binary writes OBJ/renders and `mapsynth_events` writes lit renders —
**out of scope** for the dashboard in v1; they are not in the subcommand allowlist.)

## 2. Previewer mapping (frozen)

`adapter.preview = ["png"]`. Extension → kind mapping per `[A01]` §8.4 `FileKind`:

| Artifact | kind | preview_kind | Previewer |
| --- | --- | --- | --- |
| `*_diff_*.png`, `*_nor_gl_*.png`, `*_rough_*.png`, `*_disp_*.png`, `cards_*.png`, `grazing*.png`, `wrap2x2_*.png`, `relief3d_*.png`, `ab_*.png`, `*_curv/_cavity/_poro/_id/_sdf.png` | `image` | `png` | shared image previewer (zoom, pan) |
| `ab.md`, `<name>.md` | `text` | `null` | `GET /api/files/text` (size-capped), monospace |
| `.preset` files (browsed in the clone root, read-only) | `other` (extension `.preset`) | `null` | text endpoint; rendered read-only with the note "preset text format — not executed by the dashboard" |
| `.calib` files (browsed in the clone root) | `other` | `null` | text endpoint |
| stdout of `list` / `marks` / `oracle` / `relief3d` | — | — | job drawer log viewer (§4) |

16-bit PNGs (`_curv/_cavity/_poro/_id/_sdf`): the shared image previewer renders them as
the browser does (8-bit conversion); the descriptor adds the warning
`16-bit data: shown as 8-bit; id/sdf maps need explicit handling in engines`. No
server-side bit-depth conversion in v1.

## 3. Baseline vs candidate comparison (frozen)

MapSynth's built-in comparison artefact is the **ab sheet** (`ab_<material>.png`: scan
left, synth right; rows lit / albedo / normal). The previewer contract extends the
existing `compare_candidates` mechanism (`[A01]` §8.4) with MapSynth pairs:

| Baseline (left) | Candidate (right) | Pairing rule |
| --- | --- | --- |
| refs `<scan>_diff_1k.{jpg,png}` (read-only root) | out `<scan>_diff_{k}.png` | same scan stem, different roots; sizes may differ — rendered in a split view, not pixel-diffed |
| refs `<scan>_nor_gl_1k.*` | out `<scan>_nor_gl_{k}.png` | as above |
| refs `<scan>_rough_1k.*` | out `<scan>_rough_{k}.png` | as above |
| refs `<scan>_disp_1k.*` | out `<scan>_disp_{k}.png` | as above |
| — | `ab_<material>.png` | self-contained sheet; no pairing needed (opened directly) |

Server rule: `compare_candidates` entries are computed from **filename stems only**
(`<stem>_<layer>_<suffix>` parsing); no image content is compared server-side. When the
refs scan is missing, the candidate opens alone with a note (no error).

## 4. Stdout rendering (job drawer)

- `list`: monospace fixed-width table; the drawer parses the `{:28} {:6} lum … slope … tilt …`
  shape (`[MSRC] src/bin/mapsynth.rs:38`) into columns when it matches, else raw text.
- `oracle`: stdout contains a markdown table (`| stack | height vs normal | …`); rendered
  as a markdown table in the drawer (the app's existing markdown renderer, sanitised per
  `[A01]` §8.4 — no raw HTML pass-through).
- `marks`: two labelled blocks (`cracks` / `ridges`, each `scan`/`synth`/`distance` lines)
  — monospace.
- `relief3d`: single stats line — monospace; the drawer may surface `max error … mm` as a
  chip.
- `fit`/`ab`: progress lines (`<name>: …`) on stderr; the `ab.md`/`<name>.md` files are the
  rendered report.

## 5. Safety rules (inherited, restated)

- All preview bytes flow through `/api/files/raw|text` with `[A01]` §11 resolution and the
  `nosniff`/`no-store` headers; the MapSynth clone root is **read-only browsing** — the
  previewer never offers write/delete/upload there (`[ADP]` §11).
- No HTML previewer for MapSynth (the tool emits no HTML); the global rule that artifact
  HTML is served as attachment/literal source (`[A01]` §8.4) is untouched by this addendum.
- The `.preset`/`.calib` text views are read-only syntax views with the untrusted-content
  banner pattern of `specs/03` (these are *data* files for MapSynth, not scripts — the
  dashboard never feeds them to any interpreter; the banner states that).

## 6. Acceptance criteria (preview)

1. A successful `gen` job's artifacts all resolve to `preview_kind: "png"` descriptors;
   `ab.md` opens via the text endpoint.
2. An `ab` job's sheet opens directly; the scan-stem pairing produces the §3 candidate
   list when the refs root contains the scan, and degrades gracefully when not.
3. `list`/`oracle`/`marks`/`relief3d` stdout render per §4 in the job drawer (one UI test
   per command with stub output fixtures).
4. 16-bit `--stack` outputs carry the §2 warning descriptor.
5. No MapSynth route serves HTML as renderable content; the clone root exposes no write
   verbs (boundary test shared with `specs/07`).
