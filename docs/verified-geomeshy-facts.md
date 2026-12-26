# Verified GeoMeshy facts (source of truth)

Everything here was read from the GeoMeshy clone at commit
`e8dbc00cc58ccf3a44dd7138e48ce168caa5fc31`. **This file is authoritative for the
control plane**; Markdown docs in the GeoMeshy repo are secondary and may drift.
Where a doc disagrees, the source line listed here wins.

Ignore entries marked `PENDING` until they are replaced with captured output.

## 0. Build / platform

| Fact | Value | Source |
| --- | --- | --- |
| Workspace | `members = ["crates/*"]`, 14 crates, resolver 2 | `Cargo.toml:1-3` |
| Edition / MSRV | 2021 / `rust-version = "1.80"` | `Cargo.toml:7,10` |
| Profiles | release `opt-level=3, lto, codegen-units=1, strip, panic="abort"`; dev and test `opt-level=2` | `Cargo.toml:36-48` |
| CLI crate | `geomeshy-cli`, one declared bin `geomeshy` (`src/main.rs`) **plus** an auto-discovered bin `bench_models` (`src/bin/bench_models.rs`) → `cargo run -p geomeshy-cli` without `--bin geomeshy` is ambiguous | `crates/geomeshy-cli/Cargo.toml:9-11`, `src/bin/bench_models.rs` |
| Stack size | CLI runs its work on a thread with a 256 MB stack ("the default 1 MB stack on Windows ends before the script limit") | `crates/geomeshy-cli/src/main.rs:766-772` |
| No fmt/clippy config | no `rustfmt.toml`, `.clippy.toml`, `rust-toolchain*` in the repo | repo root listing |

## 1. CLI surface (`crates/geomeshy-cli/src/main.rs`)

Dispatch (`main.rs:782-823`): `build, eval, skin, render, beauty, showcase, run, compare, critic, look, photo, turntable, vary, uv, bake, api, tools, mcp`.
`--help` / `-h` / `help` (also whenever any later arg is `--help`/`-h`) prints `HELP`; `--version` / `-V` prints `geomeshy <pkg version>`.
Unknown command → `error: unknown command …; see geomeshy --help`, **exit code 2**. Any `Err` from a command → `error: <msg>` on stderr, **exit 2**. Command-level failures (check failures, failed gates) → **exit 1** (`ExitCode::FAILURE`).

### Argument grammar (`Args::parse`, `main.rs:66-117`)

- `--name value` pairs; `-o` is an alias for `--out`.
- A flag listed in that command's `switches` set takes **no** value.
- `one(k)` returns the **last** occurrence; `many(k)` collects **all** occurrences.
- `check(&[...])` rejects any flag not in the command's allowlist: `error: unknown option --<name>`.
- Switches per command: `mcp → allow-build`; `photo`/`turntable`/`vary → no-floor`; `bake → remove-hidden, ao-in-color` (`main.rs:796-801`).

### Per-command contract

| Command | Positionals | Allowed flags | Exit / output |
| --- | --- | --- | --- |
| `build` | 1..n model files (`.geo`/`.rhai`) | `out` | writes per model; exit 1 if any `checks.<k>.ok != true` **or** any model errored; artifacts are still written (`main.rs:151-181`) |
| `eval` | 1 expression | `out`, `png` | exports mesh to `out`; optional PNG sheet; prints report JSON (`main.rs:201-214`) |
| `skin` | 1 model | `out` | `out` must end in `.glb`; prints bones/vertices/triangles/animations (`main.rs:183-199`) |
| `render` | 1 model | `out, view, size, style, sun, bg, ss, preset, pixel-scale, line, ink` | PNG; `--line`/`--ink` require `--style toon-advanced`; `--ss` 1..4; `--pixel-scale` 1..8; `--preset` only `dark-fantasy` (implies pixel-scale 3); pixel path requires `--ss 1` (`main.rs:220-287`) |
| `beauty` | 1 model **or** `.glb` | `out, yaw, pitch, size, fov, dist, device` | headless Chrome/Edge; `--device cpu\|gpu`; reads `SCENE` from the model; `.glb` input adds `materials` (`main.rs:592-640`) |
| `showcase` | actor + scene (exactly 2) | `out`, `pixel-scale` (default 3, 1..8) | one horizontal strip PNG (`main.rs:576-590`) |
| `run` | `<dir> <init\|candidate\|accept\|reject\|status\|finish\|studio> [arg]` | `change`, `remove` (repeatable) | prints JSON; `candidate` exits 1 unless `result.ok == true` (`main.rs:642-678`) |
| `compare` | exactly 2 JSON paths | `allow-change`, `allow-removal` (repeatable), `min-triangle-ratio` (default **0.6**), `out` | reads `["quality"]` from **both** reports; exit 1 unless `r.ok == true` (`main.rs:680-709`) |
| `critic` | exactly 2 PNG paths | `view` (default `front`), `landmarks` (JSON file with `reference`/`candidate`) | prints diagnostics JSON; always exit 0 (`main.rs:711-731`) |
| `look` | 1 model | `out, views, angle (repeatable), focus, size` | quick sheet, no exports; prints `<out>: N triangles` plus asset warnings (`main.rs:289-319`) |
| `photo` | 1 model | `PHOTO_FLAGS` = `out, yaw, pitch, size, samples, zoom, fov, bg, sun, exposure, object, focus, no-floor` | CPU presentation PNG (`main.rs:321-383`) |
| `turntable` | 1 model | `PHOTO_FLAGS` + `frames`, `seconds` | GIF; defaults size **480×480**, samples **24**; `frames` default **36** clamped 2..240; `seconds` default **4** (`main.rs:357-383`) |
| `vary` | 1 model | `PHOTO_FLAGS` + `set` (repeatable), `count` | contact sheet of variants; base photo options size **360×360**, samples **12**; `MAX_VARIANTS = 48`; any `NAME=LOW..HIGH` range or an explicit `--count` switches to low-discrepancy sampling with `count` default **12**; exit 1 if any variant failed (`main.rs:447-568`) |
| `uv` | exactly 1 model | `out, size, padding, hard-angle, max-stretch` | writes layout PNG + prints report; exit 1 unless `r.ok == true` (`main.rs:393-414`) |
| `bake` | exactly 1 model | UV flags + `maps, remove-hidden, ao-in-color, rays, ao-distance, cage, samples` | `--maps` default `color,ao,normal` (only those three); `--ao-in-color` requires **both** `color` and `ao`; `out` defaults to `<model dir>/out`; exit 1 unless `r["uv"]["ok"] == true` (`main.rs:416-445`) |
| `api` | optional text filter | none | prints exact signatures (`geomeshy_lang::help::reference`) (`main.rs:570-574`) |
| `tools` | **none** (positional text is an error: `tools: use --query TEXT`) | `query` | prints discovery JSON (`main.rs:733-738`) |
| `mcp` | none | `workspace` (required), `allow-build` | stdio MCP server (`main.rs:740-747`) |

### Size / number parsing

- `size(s)` accepts `N` (square) or `WxH`; each side must be **16..=8192** (`main.rs:131-145`).
- `floats(s, n, what)` requires exactly `n` comma-separated numbers.
- `number(k, default)` rejects non-finite values.
- `whole(k, default)` parses `usize`.

### Verified numeric defaults

| Setting | Default | Source |
| --- | --- | --- |
| `render` view/size/ss/ink/line/style | `(35,-15)`, `512×512`, `ss 2`, `ink 0.75`, `line 1.6`, `Studio` | `crates/geomeshy-render/src/lib.rs:110-125` |
| Named views | `front (0,0)`, `side (90,0)`, `back (180,0)`, `three_quarter (35,-15)`, `top (0,-89.9)`, `game (35,-52)`; anything else must be `"YAW,PITCH"` | `lib.rs:20-37` |
| Styles | `studio`, `toon`, `toon-advanced` | `lib.rs:79-86` |
| Sheet defaults (`build`/`look`) | views `front, side, back, three_quarter`; cell size `420` | `lib.rs:727-739` |
| `photo` defaults | size `960×720`, yaw `35`, pitch `-18`, fov `26`, zoom `1`, samples `48`, background `[0.80,0.84,0.87]`, floor `true`, sun `(-0.55,0.85,0.6)`, exposure `1.0` | `crates/geomeshy-render/src/photo.rs:375-392` |
| photo clamps | `zoom >= 0.01`, `fov` clamped to `2..=120` | `main.rs:327-328` |
| UV options | `size 1024`, `padding 4`, `hard_angle 50.0`, `max_stretch 1.35` | `crates/geomeshy-mesh/src/uv.rs:31-35` |
| UV validity | triangles `1..=500_000`; `size 64..=8192`; `padding <= size/16`; `hard_angle 1..=180`; `max_stretch 1..=4`; coordinates finite and `|x| <= 1e9` | `uv.rs:55-72` |
| CLI UV padding default | `min(default_padding, size/128).max(1)` | `main.rs:395-404` |
| Bake defaults | `color,ao,normal` on; `ao_in_color false`; `rays 64`; `ao_distance None` (= 15% of **each space's** diagonal); `cage None` (= 3% of a part diagonal); `samples 2` | `crates/geomeshy-bake/src/lib.rs:50-84,281,294`, `main.rs:420-436` |
| Bake validation | `rays` 1..1024; `samples` 1..4; texture `size` ≤ 4096; `cage` and `ao_distance` must be positive | `crates/geomeshy-bake/src/lib.rs:259-266` |
| Hidden-face defaults | `rays 64` (8..1024), `spacing` → diagonal/64, `ground` none, `backfaces true` | `crates/geomeshy-mesh/src/hidden.rs:24-28,32-34,47` |
| `--preset dark-fantasy` | view (45, −35.2643897), size 960×816, bg [0.075,0.059,0.106], sun (−0.65,0.85,0.4), toon, ss 1, ink 0.45, line 0.7; `--pixel-scale` defaults to 3 | `crates/geomeshy-render/src/pixel.rs:8-20`, `main.rs:273` |
| `beauty` defaults | yaw 35, pitch 35, size 1600×900, budget 60,000 ms, gpu false; page fov 30, sun [−0.5,0.8,0.45], exposure 1.05, sunPower 3.0 | `crates/geomeshy-render/src/beauty.rs:75-93` |
| `compare` constraints | `--min-triangle-ratio` must be within 0..1; both reports must carry `quality.schema == 2` | `crates/geomeshy-validation/src/quality.rs:17,93,120,123` |
| `critic` thresholds | `iou_min 0.85`, `landmark_max 0.05`; foreground mask = luma ≥ 128; landmarks are normalized 0..1 2D points | `crates/geomeshy-validation/src/critic.rs:12-19,42-49,79-86` |
| `vary` worker stacks | 64 MB per worker; workers = ceil(cores/2) capped at the variant count | `main.rs:520-527` |
| `compare --min-triangle-ratio` | `0.6` | `main.rs:689-693` |
| Time limits | `BUILD_LIMIT = 900 s` for **every** command that loads a model (`build`, `bake`, `uv`, `render`, `look`, `photo`, `turntable`, `vary`, `showcase`, `beauty`, `run candidate`); `300 s` for `eval` and `skin`; MCP `PREVIEW_LIMIT = 180 s` | `crates/geomeshy-workflow/src/lib.rs:23`, `crates/geomeshy-cli/src/main.rs:216-218`, `crates/geomeshy-lang/src/lib.rs:378,391,407`, `crates/geomeshy-mcp/src/lib.rs:18` |
| Rhai engine limits | `max_call_levels 256`, `max_expr_depths(256,256)`; sandboxed (no file/network/process) | `geomeshy-lang/src/lib.rs:97-108` |
| Pixel renderer limits | scale `1..8`, dimensions divisible, native size `>= 16`, at most 16 M output pixels | `crates/geomeshy-render/src/pixel.rs:31` |
| `.geo` tessellation counts | integers `3..=512` | `crates/geomeshy-lang/src/declarative.rs:40-48` |

## 2. Model contract (`crates/geomeshy-lang/src/lib.rs`)

- Required: `fn build()` with **zero** parameters, returning a mesh, an object, or a list of objects. A trailing `;` makes it return `()` and fails with a hint (`lib.rs:289-322`).
- Optional hooks, detected by name+arity: `build_high()` (bake detail source), `build_lods()` (map of numeric level → mesh, sorted numerically), `build_collision()`, `extra_checks(m)`, `data()` (written to `<stem>.data.json`), `build_skin()` / `build_animations()` (only `skin` uses them; max 32 clips).
- Metadata constants read from the top-level scope: `TITLE`, `STYLE`, `EXPECT`, `RULER`, `NOTES`, `VIEWS`, `MATERIALS`, `RIG`, `SCENE`. Inside functions they are read as `global::NAME` (`lib.rs:5-27,123-162`).
- `import "name" as alias;` resolves through a `FileModuleResolver` rooted at the **importing file's own directory**; imported constants must be `export const` (`lib.rs:99-108,213-222`).
- `vary("name", default)` is injected by the CLI when `--set` values exist; naming a knob the script never calls is an error (`lib.rs:278-307`).
- `.geo` files bypass the Rhai engine entirely (`declarative::run`), so they cannot import, and `load_high` returns `None` for them (`lib.rs:208-212,227-231`).

### `.geo` statement set (`declarative.rs:51-318`)

`model "Title"` (quoted, non-empty, once) · `style studio|toon|toon-advanced` (once) · `expect height min..max` (**height only**, non-negative, ordered, once) · `mirror <source> <new_name> x` · part lines
`<box|roundbox|sphere|cylinder|cone|capsule|torus> <name> <dimensions> <#RRGGBB> <x> <y> <z> [rx ry rz] [metal|smooth|glow]`
Dimensions: `box` w,h,d · `roundbox` w,h,d,radius · `sphere` radius,segments,rings · `cylinder` radius,height,segments · `cone` radius,height,segments · `capsule` radius,total height,segments,rings · `torus` major,minor,segments,sides.
Names must be unique and use letters/digits/`_`/`-`; at least one part is required; `//` starts a comment; rotation is applied before translation; unknown modifiers and malformed lines are errors with line numbers.

## 3. Build outputs and report (`crates/geomeshy-workflow/src/lib.rs`)

`build` writes, into `out` (default `<model dir>/out`, `lib.rs:303-309`), named by file stem:
`<stem>.glb`, `<stem>.obj`, `<stem>.stl`, `<stem>.html`, `<stem>.png` (contact sheet), `<stem>.json` (report); plus `<stem>_lod<level>.glb` per LOD, `<stem>_collision.glb`, `<stem>.data.json` when declared (`lib.rs:55-166`).
`bake` writes `<stem>_baked.glb` + `.html`, `<stem>_color.png`, `<stem>_ao.png`, `<stem>_normal.png`, `<stem>_uv.png`, `<stem>_bake.json` (`crates/geomeshy-workflow/src/bake.rs:107-177`).
An empty mesh from `build()` is an error (`lib.rs:45-50`).

Report fields (`crates/geomeshy-validation/src/check.rs:56-105`): `triangles`, `size_m{width,height,depth}`, `ground_y`, `open_edges`, `nonmanifold_edges`, `parts`, `degenerate_tris`, `colors`, `checks{}`; plus `extra`, `quality`, `objects`, `warnings`, `asset_exports`, `build_seconds` added by the workflow.
`EXPECT` keys may be `width|height|depth` (from `size_m`) or any top-level numeric fact (`triangles`, `parts`, `open_edges`, `nonmanifold_edges`, `degenerate_tris`, `colors`, `ground_y`); each value must be `[min, max]`; unknown metric or non-numeric value is an error. Topology welds vertices by position at 1e-5 m (`check.rs:20-54`).
`compare` consumes only the `quality` object of two build reports.

## 4. MCP (`crates/geomeshy-mcp/src/lib.rs`)

Read-only tools (**four**): `discover_tools(query)`, `api_reference(query)`, `run_status(run)`, `inspect_revision(run, revision)` (`lib.rs:73-86`; a test asserts `tools.len() == 4`).
`--allow-build` additionally exposes eight tools — `preview_model`, `build_model`, `bake_model`, `init_run(run, plan)`, `build_candidate(run, model, changes, removals)`, `decide_candidate(run, accept, evidence)`, `finish_run(run)`, `open_studio(run)` — and every one of them is refused without the flag (`lib.rs:88-137`, test at `:340-341`).
All file arguments are workspace-relative, no parent traversal. Preview/build/bake replies move a base64 PNG into an MCP image block (`lib.rs:19-20,259-265`). Protocol version is `2025-06-18` (`lib.rs:22`). `preview_model` size defaults to 420 and is clamped to 128..1024 with 1..8 views (`lib.rs:161,167`); `bake_model` size defaults to 1024 and its schema maximum of 4096 is **not enforced in code** (`lib.rs:203`). `api_reference` with an empty query returns roughly 10k tokens (`lib.rs:74`).

### Guarded run artifacts (`crates/geomeshy-workflow/src/run.rs:61-245`, `crates/geomeshy-validation/src/plan.rs:8-55`)

`run.json` `{schema 1, accepted, pending, finished, history}`, `plan.json`, and one directory per revision `rev-<32 hex>/` containing `source.<ext>.txt`, `build.log`, `revision.json`, `<stem>.{glb,obj,stl,html,png,json}` and a `.lock`. A plan must declare `schema: 1` and a non-empty `parts` array with unique `id` values; `parent` is optional but must precede its child; optional `anchor_m`; `max_triangles ≥ 1`; `max_gap_m` requires a `parent`.

## 5. Discovery and signatures

`geomeshy api` / `geomeshy tools` parse registrations **at compile time** from `include_str!("api.rs")` and `include_str!("asset.rs")` (`crates/geomeshy-lang/src/help.rs:8-11`).
Only calls spelled `.register_fn(`, `reg!(`, `part!(`, `.set_native_fn(` inside a function named `fn register_<group>` are indexed; module prefix comes from group+receiver (`register_sdf` on `m` → `sdf::`, `register_procedural` on `s` → `scenery::` / `arch::`); lines starting with `//` are skipped; the comment immediately above a registration becomes its note; option keys are harvested from `Opts::` lists, match arms and `get(&o, "key")` lookups (`help.rs:50-170`).
`tools --query` caps results at **6 categories** and **24 matches** and sets `truncated` (`discovery.rs:114-126`); an empty query lists categories only. Discovery never executes a model.

## 6. Image input — verified boundary

- The core Rust CLI has **no image-to-3D path**. `load_model` reads only a `.geo`/`.rhai` source file, and the Rhai engine has no file access (`geomeshy-lang/src/lib.rs:97-108,208-223`).
- Image files *are* accepted in three non-generative roles:
  1. `critic <reference.png> <candidate.png>` — diagnostics that compare two already-rendered images (`main.rs:711-731`, `geomeshy-validation/src/critic.rs`).
  2. `beauty <model.glb>` — renders an existing GLB (`main.rs:596-603`).
  3. Facial fitting helpers in the Rhai API work on **landmark/contour data**, not image files: `camera_fit(marks, size)`, `on_ground(cam, pixels)`, plus registered `calibrate_facial_camera`, `render_facial_silhouette`, `compare_facial_silhouette`, `fit_facial_contours`, `project_facial_landmarks`, `triangulate_facial_point`, `fit_facial_multiview` (verified present in `crates/geomeshy-lang/src/api.rs`; the browser annotators in `tools/facial-*-annotator.html` produce that landmark JSON).
- Therefore any UI that offers "image → 3D" must be labeled as one of: experimental Python (`experiments/neural-lab`, `experiments/sf3d-cpu`), an LLM visual reference for drafting code, or a future adapter. Never as core GeoMeshy.

## 7. Environment variables

- Rust workspace: `GEOMESHY_BROWSER` and the undocumented legacy `MESHCRAFT_BROWSER` select the headless browser for `beauty` (`crates/geomeshy-render/src/beauty.rs:35-56`); `PATH` participates in the lookup; `CARGO_PKG_VERSION` is baked in at compile time (`main.rs:788`).
- Python experiments (not reachable from the CLI): `GEOMESHY_NEURAL_HOME`, `LOCALAPPDATA`, `HF_HOME`, `HF_HUB_DISABLE_SYMLINKS_WARNING`, `HF_HUB_OFFLINE`, `TRANSFORMERS_OFFLINE`, `SF3D_USE_CPU`. See `docs/geomeshy-md-index.md` for the full table.

## 8. Help text and error-string gaps

- `HELP` (`main.rs:12-58`) omits several flags the code accepts: `render --ss`, `beauty --fov` / `--dist`, and `.glb` input for `beauty`. `--help` is therefore not a complete contract; the `a.check(&[...])` allowlists are.
- Two error strings are stale: `main.rs:298` and `geomeshy-mcp/src/lib.rs:171` say `STYLE must be "studio" or "toon"` although `Style::parse` accepts `toon-advanced` (`crates/geomeshy-render/src/lib.rs:79-86`). `crates/geomeshy-workflow/src/lib.rs:84-88` has the correct message.
- The HTML viewer written by every build loads Three.js from a CDN (`crates/geomeshy-export/src/viewer.rs:1`), so it renders nothing on an offline machine.

## 9. Capture status

Captured from the Linux build of commit `e8dbc00` into `docs/cli-captures/cli/`:
`help.txt`, `version.txt` (`geomeshy 0.1.0`), `tools-all.json`, `tools-face.json`,
`tools-bake.json`, `api-all.txt` (25 categories, 504 lines), `api-box.txt`,
`api-sdf.txt`, `probes.txt` (unknown-flag rejection, `tools` positional rejection,
failing-check exit code 1 with artifacts still written, report shape) and a real
smoke build of `examples/robot_arm/robot.geo` (`smoke/robot.json`, 36 triangles).

## 10. Observed runtime behaviour (probe runs)

From `docs/cli-captures/probes.txt` (second probe pass, Linux build):

- **`build` stdout, one line per model**:
  `robot.geo: 36 tris, {"width":0.6,"height":1.0,"depth":0.5}, parts=3, open_edges=0, checks=OK -> /abs/out/dir`
  Several models in one call produce several lines.
- **Exit codes in practice**: usage/flag errors exit **2**; a missing model file inside
  `build` prints `error: <path>: No such file or directory (os error 2)` and exits **1**
  (the command marks the run failed rather than raising a usage error); a failed
  `expect` check also exits 1 with all files written.
- **`look` stdout**: `<out>: <N> triangles`.
- **`compare` JSON**: `{ok, removed[], added[], changed[], unchanged[], errors[], warnings[]}`;
  comparing the `.geo` and `.rhai` versions of `robot_detail` reported 11 unchanged parts and `ok: true`.
- **`uv` report JSON**: `{ok, size, faces, charts, coverage, gutter_texels,
  texels_per_meter{mean,p2,p98}, stretch{mean,p95,max}, overlap_texels,
  flipped_faces, outside_faces, collapsed_faces, faces_below_a_texel, errors[], warnings[]}`.
- **`api` with no match** prints `nothing matches "<text>"` and exits 0.
- **MCP handshake** (stdio): `initialize` answers `protocolVersion 2025-06-18`,
  `serverInfo {name: "GeoMeshy", version: "0.1.0"}` and a server `instructions` string;
  `tools/list` returns exactly the four read-only tools; calling `init_run` without
  `--allow-build` returns `isError: true` with
  `this server is read-only; start it with --allow-build`.
- **Process model**: `build`/`look`/`render`/`photo` use threads only; `beauty` launches an
  external browser process, so cancellation must kill a process group (Linux) or a process
  tree (Windows).

## 11. Empirically confirmed security findings

Verified on the Linux build on 2026-12-26; full transcript in
`docs/cli-captures/import-escape-verification.txt`.

1. **Rhai imports are NOT contained (review SP-03).** A model in `/tmp/rhiescape/inner/`
   that imports `"../outer/evil"` builds successfully and the resulting part is named
   `escaped-outside-model-dir`: the file outside the model's own directory was loaded and
   executed. An absolute import (`import "/tmp/rhiescape/outer/evil"`) behaves the same.
   Root cause: `FileModuleResolver::new_with_path(dir)` (crates/geomeshy-lang/src/lib.rs:99-108,
   rhai 1.27.0) resolves relative paths against the base without rejecting `..`, accepts
   absolute paths verbatim, and never canonicalises or prefix-checks.
   **Consequence for the control plane:** any statement that imports "resolve only inside the
   model's own directory" is false. Before spawning, statically scan the model and every
   transitively imported `.rhai` and reject `..` or absolute import components
   (`422 validation_failed`).
2. **`--help`/`-h` anywhere in argv makes GeoMeshy print HELP and exit 0 (review SP-12).**
   Confirmed for `tools --query --help`, `api -h` and `run <dir> accept --help`: each printed
   the HELP text and exited **0**, i.e. a job would look successful while nothing ran.
   The control plane must reject any argv element equal to `--help` or `-h`, and any
   string/text value starting with `-`, and should treat "exit 0 + stdout equals the captured
   HELP text + no artifacts" as a warning.
3. **`critic --landmarks` needs objects, not arrays (review SP-26).** Verified on the Linux
   build: `{"reference":{"chin":[0.5,0.9]},"candidate":{"chin":[0.5,0.91]}}` succeeds and
   reports `landmarks: {chin: 0.01}`; the array form fails with `error: landmarks must be
   objects` (exit 2) and a key mismatch fails with `error: landmark names must match` (exit 2).
   `critic` also exits 0 with `requires_visual_review: true` even for identical images.
   Its JSON shape is `{view, metrics{iou, missing_fraction, extra_fraction}, landmarks{},
   issues[], requires_visual_review}` (crates/geomeshy-validation/src/critic.rs:35-39,117).
   Transcript: `docs/cli-captures/landmarks-verification.txt`.
