# MapSynth Markdown index (TL;DR reference)

Produced by the spec-architect against the local MapSynth clone at commit
`f214b8ba8571c7a2834779e0368d5d0a961302d5` (read-only; never modified), 2026-12-27.
Clone path: `C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\Mapsynth`.

Scope: every `.md` file in the MapSynth repository — **2 files**: `README.md` (488 lines)
and `docs/METHOD.md` (65 lines), both read in full. `docs/reports/matsynth/index.html`
(37,421 bytes, HTML — not a `.md` file) is noted below because both Markdown files
point at it and it carries its own preset-count claim.

Source wins over prose. Every claim below is marked corroborated (read from `src/**`,
`Cargo.toml`, `presets/*.preset`, `build.rs`) or `UNVERIFIED`. Machine-readable
parameters live in `docs/mapsynth-capabilities.json`; the frozen dashboard contracts
live in `specs/mapsynth-*.md`.

**Method note:** no MapSynth binary was executed for this index (no Rust toolchain on
the Windows host; the clone has no `target/` directory). All CLI facts come from
`src/bin/mapsynth.rs` and the modules it calls, at the commit above.

Applicability tags: `core-cli`, `preset-library`, `fitting`, `ab-judging`, `wgsl-library`,
`examples`, `experimental-bins`, `repo-meta`.

## Files indexed

| # | Path | Lines | Tags |
|---|---|---|---|
| 1 | `README.md` | 488 | core-cli, preset-library, fitting, ab-judging, wgsl-library, examples, experimental-bins, repo-meta |
| 2 | `docs/METHOD.md` | 65 | core-cli, fitting, ab-judging, repo-meta |

Not `.md`, but load-bearing: `docs/reports/matsynth/index.html` — the full illustrated
report (method, judge, scores, how to add a material), linked from README.md:62-64 and
METHOD.md:9. Title: "MapSynth: materials grown from math"; H1: "Photo scans replaced by
Rust that grows them, now lighting whole objects without ray tracing".

## Per-file entries

### `README.md` (488)

TL;DR: project entry point — "Photoreal PBR materials grown from math." MapSynth (formerly
Matsynth) simulates how a surface *formed* (bark splitting as a trunk widens, leaves falling
and rotting, rock jointing and weathering) and bakes the same four maps a Poly Haven scan
ships (albedo, OpenGL normal, roughness, height) with Poly Haven file names, so an engine
swaps a scan for a grown map by path. Formerly `foreplay-matsynth` inside the Foreplay
engine.

Features: `gen` / `ab` / `fit` / `preset` / `list` CLI (Use it + preset library sections);
library use (`mapsynth::grow`, `mapsynth::flora_layers`); solid materials (27 building
materials, `solid.rs`, `SOLID_WGSL`); earth/soil (6 soils, `earth.rs`, `EARTH_WGSL`); snow
and ice (Warren & Brandt 2008 optics, `SNOW_WGSL`); murals (`mural.rs`); carvings
(`carve.rs`); trace ("a scan kept as a drawing", `trace.rs`, 85 KB/m² vs 28 MB scan);
pile/velvet (`pile.rs`, `PILES`); leather (`hide.rs`, `HIDES`); carpets (`carpet.rs`,
Persian/Turkish designs); drawings/people/scenes (`sketch.rs`, `people.rs`, `scenes.rs`,
`ceiling.rs`); stained glass from cartoons (`cartoon.rs`, `script.rs`); Egyptian reliefs
(`bas.rs`, 87 hieroglyphs, `signs.rs`, `tomb.rs`); invented Giza rooms (`lost.rs`,
`passage.rs`, `clock.rs`); whole-object baking, experimental (`object.rs`,
`mapsynth_object` bin); live surface events (`events.rs`, `mapsynth_events` bin);
horizon light memory (`horizon.rs`, METHOD.md).

Documented commands (README):
- `cargo run --release -- gen --out out/ [--size 2048] [--seed 7] [--mats bark,rock_face]` (README:70)
- `cargo run --release -- ab --refs DIR --out ab/ [--fit]` (README:73)
- `cargo run --release -- list` (README:109)
- `cargo run --release -- preset pine_bark --size 2048 --out out/` (README:110)
- `cargo run --release -- fit --refs DIR --scan rock_wall_08 --engine rock --size-m 2.0 --out ab/` (README:113)
- `cargo run --release --bin mapsynth_object -- --out out/ [--size 1024] [--spp 512] [--obj rock.obj]` (README:415, experimental)
- `cargo run --release --bin mapsynth_events -- --out DIR` (README:438, experimental)
- 16 `--example` targets (solids, earth, snow, mural, vault, wall, trace_view, carpet,
  carpet_floor, glass, tomb, …) — examples, not part of the `mapsynth` CLI.

Documented parameters (README): `--out DIR`; `--size 2048`; `--seed 7`;
`--mats bark,rock_face` (csv); `--refs DIR`; `--fit`; `--size-m 2.0` ("the scan's real
width from Poly Haven's metadata"); `--engine rock`; `--scan`; `--stack` (curvature,
cavity, porosity; stone ids/edge distance for masonry). `oracle`, `cards`, `relief3d`,
`marks` are **not** documented in README.md — they exist only in the source doc comment
(`src/bin/mapsynth.rs:1-19`) and in `docs/reports/matsynth/index.html` (which mentions
`mapsynth preset NAME --stack` at its line 83).

Documented facts: 92 KB of Rust + fitted curves replaces 11.0 MB of 1k JPEGs for the four
surfaces; any resolution 512–4k and up, tileable; one variation per seed; ~2.8 s for all
four at 1024² on 4 CPU cores; `ab` scores (mud_leaves 1.41 dB, rock_face 2.06, bark 3.22,
forest_floor 3.59; "under about 2 dB the spectra are close"); `ab --fit` refits tone curves
in `fits/` (37 numbers per material); `fit` pipeline (palette → template → measured
structure → shape search at 256 px → tone); presets are "compiled in"
(`mapsynth::presets::get("pine_bark")` needs no files); reference scans are Poly Haven,
CC0 (`bark_willow`, `forrest_ground_01`, `rock_face_04`, `brown_mud_leaves_01`); **no scan
files are stored in the repository** — `ab` reads them from a folder you download.

Discrepancies (see the table below): D1 (preset count), D3 (legacy `matsynth 1` alias),
D4 (MatSynth dataset disclaimer), D6 (`--engine` enum vs source), D7 (no `--help`),
D9 (`.jpg` vs jpg-or-png), D10 (fit disp requirement), D12 (cargo form vs binary).

Tags: core-cli, preset-library, fitting, ab-judging, wgsl-library, examples,
experimental-bins, repo-meta.

### `docs/METHOD.md` (65)

TL;DR: the contribution rules and the light-memory (horizon map) subsystem. "Every change
goes through `ab`"; materials stay tileable and deterministic (`tests/grow.rs`); component
colours are measured from the scan (k-means), not picked by eye; "Change the simulation,
never paint the output."

Documented commands (METHOD.md):
- `cargo run --release -- gen --out out/ [--size 2048] [--seed 7]` (METHOD:23)
- `cargo run --release -- ab --refs DIR --out ab/ [--fit]` (METHOD:24)
- `FLORA_MATERIALS=mapsynth cargo run --release -p foreplay-flora --bin flora_forest -- --capture shots --views floor,glade --msaa 1` (METHOD:25) — **a Foreplay-side invocation; `FLORA_MATERIALS` is not read by the `mapsynth` binary** (discrepancy D11).
- `cargo run --release --example horizon_proof -- NAME OUTDIR` (METHOD:47)
- `cargo run --release --features gpu --example horizon_gpu -- NAME SIZE` (METHOD:63-64)

Documented facts: `ab` needs `<name>_{diff,nor_gl,rough}_1k.jpg` in DIR (Poly Haven, CC0);
writes `ab_<material>.png` sheets (rows: lit by the same sun, albedo, normal; left scan,
right synth) and `ab.md`; `--fit` refits tone curves in `fits/` (37 numbers per material);
horizon maps store per-texel sky occlusion in a ring of directions (Max 1988) — CPU bake
10–13 s for 16 azimuths on 4 cores; `HORIZON_SUN_WGSL` is the reader for any shader;
accuracy table for 10/20/45° suns at 4/8/16/32 azimuths (cobblestone_square 14 mm,
bark_brown_02 85 mm); horizon maps hold the surface only — moving objects need their own
shadow (`ball_blocks`), changed surfaces need `rebake`.

Tags: core-cli, fitting, ab-judging, repo-meta.

### `docs/reports/matsynth/index.html` (HTML, noted — not a `.md` file)

The full illustrated report. Claims relevant to this index: "**92** presets fitted
automatically to Poly Haven scans (bark, rock, ground)" (line 71); "**4** engines: bark,
ground, rock, and new masonry" (line 74); "The 92 presets are compiled into the crate"
(line 184); "~1 KB per preset, against ~3 MB for the same scan's three 1k maps" (line 73);
`mapsynth preset NAME --stack` writes "albedo, 16-bit height, normals, roughness, stone
IDs, signed edge distance, cavity, curvature, porosity" (line 83); fit pipeline steps and
"Ground has six templates (litter, mud, gravel, grass, sand, leaves) and masonry has five
(ashlar, setts, cobble, plastered, asphalt)" (line 179). The "92" claim is stale relative
to the 120 files in `presets/` — see D2.

## Discrepancy register

| # | Discrepancy | Evidence | Resolution for the dashboard |
|---|---|---|---|
| D1 | README says the preset library holds "22 barks, 35 rock faces and cliffs, 35 grounds" (= 92) and never mentions masonry; the clone's `presets/` holds **120** `.preset` files: 22 bark, 35 ground, 35 rock, **28 masonry**. | README.md:100-106 vs `presets/*.preset` (counted at f214b8b; engine from each file's `engine` line) | Capabilities inventory carries all 120 with per-engine counts; GUI pickers show masonry presets; README text is treated as stale. |
| D2 | The report says "**92** presets … (bark, rock, ground)" and "The 92 presets are compiled into the crate" while also naming "4 engines: … and new masonry" — internally inconsistent with the 120 files, and `build.rs` compiles **every** file in `presets/`. | index.html:71,74,184 vs build.rs:9-12 | Same as D1. "92" = 120 − 28 masonry; the masonry presets were added after the report's count. |
| D3 | README: "Presets that begin with `matsynth 1` still load." Verified: `preset::Preset::from_text` accepts both `"mapsynth 1"` and `"matsynth 1"` headers (src/preset.rs:438). All 120 shipped files use `mapsynth 1`; **zero** shipped files use the legacy header — the alias exists for old user-supplied files. | README.md:88-89; src/preset.rs:435-450 | No dashboard action; noted so the alias is not mistaken for a second format. |
| D4 | Name collision: the HuggingFace dataset **MatSynth** (`gvecchio/MatSynth`) is unrelated to this project, which was formerly called Matsynth. README: "the two have nothing to do with each other." | README.md:5-6 | `tool.image_boundary_note` in the capabilities JSON states this explicitly; the External Assets page repeats it. Never present MatSynth as a MapSynth feature or data source. |
| D5 | Licence: MPL-2.0 (README credits section, METHOD.md:3, `Cargo.toml license`, `LICENSE` file present). | README.md:479-483; METHOD.md:3; Cargo.toml | Recorded in capabilities `tool.license`. |
| D6 | `fit --engine` is documented as `bark|rock|ground` (bin doc comment line 8; expect message line 264), but `preset::templates()` also handles `"masonry"` (5 templates), and **any other string silently falls back to the ground template set** (wildcard arm). | src/bin/mapsynth.rs:8,264,267; src/preset.rs:574-597 | Dashboard exposes only the documented enum; `masonry` marked UNVERIFIED for CLI use (verify: run `fit --engine masonry` against a scan). |
| D7 | No `--help`/`--version`: any unknown first argument (including `--help`, `-h`, `--version`) falls through to the **gen** path and writes four materials to `./mapsynth-out` relative to cwd. | src/bin/mapsynth.rs:23-34 (cmd defaults to `"gen"`, no help branch), 309-347 | Subcommand allowlist `{gen, ab, preset, cards, oracle, relief3d, fit, marks, list}`; anything else → `400 unknown_command`, never spawned. Health probe is `list`, never `--version`. |
| D8 | Silent numeric fallback: `--size`, `--seed`, `--tol`, `--sun`, `--eye`, `--width`, `--radius`, `--passes` use `parse().ok().unwrap_or(default)` — an unparseable value silently becomes the default. `--size-m` and `--set` values panic instead (`.expect`/parse-expect). | src/bin/mapsynth.rs:27-28,163,203,211-218,252,265-266,278-293 | Control plane validates every value strictly before spawn, so the CLI fallback never fires from the dashboard. |
| D9 | README says scans are `.jpg` (`<scan>_{diff,nor_gl,rough}_1k.jpg`); the code also accepts `.png` ("jpg or png", src/ab.rs:28-29; disp probed as png then jpg, src/fit.rs:51). | README.md:72,112; METHOD.md:28 vs src/ab.rs, src/fit.rs | Refs pre-check accepts `.jpg` and `.png`. |
| D10 | README:112 says `fit` "needs `<scan>_{diff,nor_gl,rough,disp}_1k.jpg`"; the code treats `disp` as **optional** for fit (missing disp → crack-width measurement skipped, src/fit.rs:36,50-58). `marks` hard-requires disp (panic "scan needs a disp map", src/bin/mapsynth.rs:246); `oracle --refs` uses it only when present. | README.md:112 vs src/fit.rs:33-58; src/bin/mapsynth.rs:246 | Refs pre-check: warn (not block) when disp is missing for fit; block-free warning for marks/oracle as documented per command. |
| D11 | METHOD.md:25 `FLORA_MATERIALS=mapsynth …` is a Foreplay-side environment variable for the `foreplay-flora` binary; the `mapsynth` CLI reads no runtime environment variables (only compile-time `env!("CARGO_MANIFEST_DIR")`, src/bin/mapsynth.rs:298,329). | METHOD.md:25; src/bin/mapsynth.rs | capabilities `environment` is empty for the CLI; nothing to pass through. |
| D12 | README/METHOD document the cargo form (`cargo run --release -- <cmd>`); the shipped binary is `mapsynth` (`[[bin]] name = "mapsynth"`, `default-run`, Cargo.toml). | Cargo.toml | Adapter resolves a `mapsynth` executable; `argsPrefix` is empty (no package-runner form). |

## Directory facts (corroborated)

- `presets/` — 120 `.preset` files (22 bark, 35 ground, 35 rock, 28 masonry); each is a
  `mapsynth 1` text file: name, scan, engine, align_grain, seed, size_m, engine knobs,
  component colours, `finish` line, 4-value `score` line, `calib` block.
- `fits/` — 4 `.calib` files: `bark`, `forest_floor`, `mud_leaves`, `rock_face` (the four
  core materials' shipped tone curves; `ab --fit` rewrites these **inside the clone**).
- `src/shaders/` — 14 `.wgsl` files; 10 public library exports (see capabilities
  `library`), 5 internal (knit, horizon_bake, trace_bake, trace_mips, trace_squeeze).
- `examples/` — 16 example targets (+1 `.wgsl` helper, trace_view.wgsl); `src/bin/` — 3 binaries
  (`mapsynth`, experimental `mapsynth_object`, `mapsynth_events`).
- `Cargo.toml` — version 0.1.0, edition 2024, rust-version 1.95, MPL-2.0, optional `gpu`
  feature (wgpu; "the generators need no GPU").
- Git state at verification: HEAD `f214b8ba8571c7a2834779e0368d5d0a961302d5`,
  `git status --porcelain` clean before and after this index was written.

## UNVERIFIED register

- Runtime behaviour of any command (no binary executed; static source inspection only).
- The 4th value of the preset `score` line (`list` prints the first three as lum/slope/tilt).
- `fit --engine masonry` (source supports it; CLI docs do not).
- Whether a prebuilt `mapsynth` binary exists on either host (clone has no `target/`;
  Windows has no Rust toolchain per `docs/environment-log.md`/specs-01 §2).
