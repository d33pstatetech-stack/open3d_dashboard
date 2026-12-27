# 02 — Schema-driven GeoMeshy GUI

The GUI is generated from `docs/geomeshy-capabilities.json` (`[CAP]`, `schema_version
1.0.0`). **No control, label, default, range, enum or tooltip may be hard-coded in
`web/`.** A control exists because a `[CAP]` parameter object exists; a control's
behaviour comes from that object's `type`, `kind`, `repeatable`, `required`,
`default`, `allowed_values_or_range`, `mode_tier` and `tooltip`.

## 1. Data loading

| Phase | Sections fetched | Why |
| --- | --- | --- |
| Boot | `tool`, `tiers`, `commands`, `limits`, `glossary`, `gltf_html_safety` | Command list, tier switch, tooltips, warnings |
| On demand | `environment`, `model`, `geo_language` | Reference panels, editor helpers |
| Lazy (Advanced only) | `script_api` (403 functions + 1723 options) | Reference browser; never fetched in Fast/Balanced |
| Never | the whole 4,014,663-byte document | Cost; see `specs/01` §7.1 |

Requests use `?sections=` and honour `ETag`. The client caches per section and
revalidates with `If-None-Match`.

## 2. Tier model

### 2.1 Rule

- A command appears at tier *T* when `rank(commands[].mode_tier) <= rank(T)`, where
  `rank(fast) = 0 < rank(balanced) = 1 < rank(advanced) = 2`.
- Inside a visible command, a control appears when
  `rank(param.mode_tier) <= rank(T)`.
- `tiers.fast.parameters` (15 ids) and `tiers.balanced.parameters` (44 ids) in `[CAP]`
  are **deltas** (parameters whose own `mode_tier` equals that tier), not cumulative
  lists. The canonical visibility test is the two rules above, evaluated per command.
- **Trap:** several `fast`-tier parameters (`render.out`, `photo.out`, `turntable.out`,
  `vary.out`, `beauty.out`, `showcase.out`, `uv.out`, `bake.out`, `eval.out`,
  `skin.out`, `compare.out`, `mcp.workspace`) belong to commands whose
  `commands[].mode_tier` is `balanced` or `advanced`. The GUI must **not** render
  orphan controls for a command that is not visible at the current tier.

### 2.2 Parameter budget and why Balanced exists

Panel budget rule (fixed): **a tier is acceptable only if every command panel exposes at
most 12 controls**, counted as visible parameters plus positional slots.

| Tier | Commands visible | Visible CLI controls | Largest panel | Budget |
| --- | --- | --- | --- | --- |
| Fast | 4 (`build`, `look`, `tools`, `api`) | 3 parameters | `look` 2 controls | pass |
| Balanced | 8 (Fast + `render`, `photo`, `eval`, `compare`) | 26 parameters | `render` 8 controls | pass |
| Advanced | 18 (all) | 100 parameters + 1723 script options + 403 script functions | `turntable` 16, `vary` 16, `photo` 14, `bake` 13 controls | **fail** |

`[CAP] tiers.advanced.parameter_count = 2167` (41 advanced CLI parameters + 1723 script
options + 403 script functions). Counting every parameter-like object the Advanced tier
can surface (100 CLI + 1 env var + 9 model constants + 7 model functions + 403 functions
+ 1723 options) gives **2243**. That is two orders of magnitude above the 12-control
budget, so a single "all parameters" tier is unusable as a default. Fast alone hides the
controls that decide what the user actually looks at (views, size, style, samples,
comparison gates). Therefore:

- **Balanced is the single default tier** (first run and working). Fast is available but
  is **not** the default: it exposes only `build`, `look`, `tools`, `api`.
- Balanced is the **required working tier**: it is the largest tier within the 12-control
  budget and exposes the controls that decide **what the user looks at and compares** —
  view, size, style, samples and the comparison gates (`eval`, `compare`). It does
  **not** expose every result-changing control: at Balanced, `render` hides `--sun`/`--bg`,
  `photo` hides `--zoom`/`--fov`/`--bg`/`--sun`/`--exposure`/`--no-floor`, and
  `turntable`, `vary`, `beauty`, `showcase` are Advanced-only.
- **Advanced** is opt-in, collapsed by default, grouped by `category`, with a filter box,
  per-group "show all", and a visible counter (`N of 100 CLI parameters shown`). The
  script API surface is a **reference browser**, never a form (see §5.4).

### 2.3 Command availability by tier

| Tier | Commands (`commands[].mode_tier`) |
| --- | --- |
| fast | `build`, `look`, `tools`, `api` |
| balanced | `render`, `photo`, `eval`, `compare` |
| advanced | `turntable`, `vary`, `beauty`, `showcase`, `uv`, `bake`, `skin`, `critic`, `run`, `mcp` |

### 2.4 Exactly which parameters each tier exposes

Cumulative per command. `--flag` names are `param.flag_or_var`; ids are
`<command>.<flag>`.

| Command | Positional slots | Fast adds | Balanced adds | Advanced adds | Cumulative F / B / A |
| --- | --- | --- | --- | --- | --- |
| `build` | 1..n model files | `--out` | – | – | 1 / 1 / 1 |
| `look` | 1 model | `--out` | `--views`, `--angle`*, `--focus`, `--size` | – | 1 / 5 / 5 |
| `tools` | none (positional is an error) | `--query` | – | – | 1 / 1 / 1 |
| `api` | 0..n filter text (joined by the CLI with single spaces) | – | – | – | 0 / 0 / 0 |
| `render` | 1 model | `--out` | `--view`, `--size`, `--style`, `--ss`, `--preset`, `--pixel-scale` | `--sun`, `--bg`, `--line`, `--ink` | 1 / 7 / 11 |
| `photo` | 1 model | `--out` | `--yaw`, `--pitch`, `--size`, `--samples`, `--focus` | `--zoom`, `--fov`, `--bg`, `--sun`, `--exposure`, `--object`, `--no-floor` | 1 / 6 / 13 |
| `eval` | 1 expression | `--out` | `--png` | – | 1 / 2 / 2 |
| `compare` | 2 JSON paths | `--out` | `--allow-change`*, `--allow-removal`*, `--min-triangle-ratio` | – | 1 / 4 / 4 |
| `turntable` | 1 model | `--out` | `--yaw`, `--pitch`, `--size`, `--samples`, `--focus`, `--frames`, `--seconds` | `--zoom`, `--fov`, `--bg`, `--sun`, `--exposure`, `--object`, `--no-floor` | 1 / 8 / 15 |
| `vary` | 1 model | `--out` | `--yaw`, `--pitch`, `--size`, `--samples`, `--focus` | `--zoom`, `--fov`, `--bg`, `--sun`, `--exposure`, `--object`, `--no-floor`, `--set`*, `--count` | 1 / 6 / 15 |
| `beauty` | 1 model or `.glb` | `--out` | `--yaw`, `--pitch`, `--size`, `--device` | `--fov`, `--dist` | 1 / 5 / 7 |
| `showcase` | 2 (actor, scene) | `--out` | `--pixel-scale` | – | 1 / 2 / 2 |
| `uv` | 1 model | `--out` | `--size` | `--padding`, `--hard-angle`, `--max-stretch` | 1 / 2 / 5 |
| `bake` | 1 model | `--out` | `--size`, `--maps`, `--remove-hidden`, `--samples` | `--padding`, `--hard-angle`, `--max-stretch`, `--ao-in-color`, `--rays`, `--ao-distance`, `--cage` | 1 / 5 / 12 |
| `skin` | 1 model | `--out` | – | – | 1 / 1 / 1 |
| `critic` | 2 PNG paths | – | `--view` | `--landmarks` | 0 / 1 / 2 |
| `run` | `<dir> <cmd> [arg]` | – | `--change`*, `--remove`* | – | 0 / 2 / 2 |
| `mcp` | none | `--workspace` (required) | – | `--allow-build` | 1 / 1 / 2 |

`*` = `repeatable: true` (renders as a list editor, one `--flag value` pair per entry).

Reference-only surfaces (never CLI controls):

| Surface | Fast | Balanced | Advanced |
| --- | --- | --- | --- |
| Model constants | `TITLE`, `STYLE`, `EXPECT` | + `RULER`, `NOTES`, `VIEWS` | + `MATERIALS`, `RIG`, `SCENE` |
| Model functions | `fn build()` (required) | – | `build_high()`, `build_lods()`, `build_collision()`, `extra_checks(m)`, `data()`, `build_skin()` / `build_animations()` |
| Environment | – | – | `GEOMESHY_BROWSER` |
| `.geo` language | statements/shapes/part line/limits panel | same | same |
| Script API | hidden | hidden | 403 functions + 1723 options as a searchable reference browser |

Required parameters: only `vary.set` and `mcp.workspace` have `required: true` `[CAP]`.
Everything else is optional and defaults are command-specific.

## 3. Control rendering by `type`

| `type` | Control | Notes |
| --- | --- | --- |
| `path` | file/dir picker scoped to allowlisted roots (absolute path shown read-only) | Output paths resolve through the server; the UI shows the resolved absolute path, never a free-text box |
| `size` | two integer inputs (W, H) + "square" toggle | Emits `N` or `WxH`; sides 16..=8192 `[VF §1]`; UV 64..=8192, bake ≤ 4096 |
| `integer` / `number` | numeric input with range hint from `allowed_values_or_range` | Never renders a slider unless the range is a verified closed interval; otherwise numeric + hint |
| `boolean` (`kind: "switch"`) | checkbox | Checked → flag emitted with **no value** |
| `enum` | select | Options come from `allowed_values_or_range`; unknown extras are not offered |
| `enum-or-pair` | select of named views + custom `YAW,PITCH` input | Named set is exactly `front, side, back, three_quarter, top, game` |
| `csv-enum` | multi-select chip list (or chip list + custom pair) | Emits a single comma-joined value |
| `vec2` / `vec3` | three/two numeric inputs | Emits `"A,B"` / `"A,B,C"` |
| `range-spec` | list editor with two modes: `NAME=A,B,C` and `NAME=LOW..HIGH` | Repeatable; variant count must stay ≤ 48 |
| `string` | text input | Part/object names validated client-side and server-side |

Unknown `type` values (e.g. script options, whose `type` is literally
`"unknown (GeoMeshy does not print option types)"`) **must not** render as an input.
They render as documentation with the tooltip and a copy-to-editor snippet.

## 4. Panel behaviour

1. **Live argv preview** — always visible, updates on every keystroke by calling
   `POST /api/tools/geomeshy/argv-preview` (debounced 150 ms) and rendering:
   the exact argv array (copyable), the resolved positional absolute paths, the resolved
   `--out` path, the tier/preset warnings returned by the server, and a "spawns nothing"
   label. The preview is the server's answer, never a client-side re-implementation.
2. **Per-field reset to default** — each control shows a reset affordance when its value
   differs from `param.default`; "reset all" restores every **unlocked** field (locked fields keep their value, §5.2). `default` strings that
   are command-specific (e.g. `"command-specific (render 512x512, …)"`) render as helper
   text, and the reset target is "unset" (flag omitted), because omitting the flag is what
   makes GeoMeshy apply its own default `[VF §1]`.
3. **Dirty tracking** — a panel reports `dirty` when any visible field differs from the
   last submitted state; the Run button shows the command that will run.
4. **Validation** — client-side hints mirror `specs/01` §10 but the **server is
   authoritative**: a `422 validation_failed` response renders `details.violations[]`
   inline on the matching `param_id` and in a summary. A `409 no_writable_root` renders
   a link to Settings → File roots.
5. **Cross-field warnings** are shown before submit for the verified rules in
   `specs/01` §10.3 (`--line`/`--ink` need the *effective* style `toon-advanced` — the `--style` flag or a readable model `const STYLE = "toon-advanced"`; the GUI warns rather than hard-disables when neither is set; pixel path needs
   `--ss 1`; `--ao-in-color` needs `color` and `ao`; `--preset` overrides view/size/bg/
   sun/style/ss/ink/line/pixel-scale). The server re-checks and rejects.
6. **Untrusted input confirmation** — submitting a job whose positional or written input
   has a tracked origin other than `app-written` (or is an `eval` expression / Python
   route) shows a confirmation dialog naming the file, its source root and its origin;
   confirm sets `confirm_untrusted: true`. The single normative matrix is `specs/07` §4.
7. **Empty state** — if the tool is `unavailable` or `disabled`, the panel is replaced by
   the setup card from `ToolSummary.setup_states`.

## 5. System 1 auto-set, badges and locks

### 5.1 Field state

Every control carries: `value`, `source` ∈ `user | default | system1`, `locked`,
`lock_reason`, `confidence`, `reason`.

### 5.2 Behaviour

- `POST /api/system1/suggest-params` is called when the command, model or intent changes
  and the provider is configured (or the heuristic fallback is enabled, which is the
  default).
- Each suggestion renders a badge on the field: `auto` + confidence (e.g. `auto · 0.62`)
  plus the `reason` in the tooltip, and the field is marked `source: "system1"`.
- Applying suggestions is **explicit**: "Apply suggestions" writes only fields where
  `locked === false` **and** `source !== "user"`. A user edit sets only
  `source: "user"` — editing never sets or clears `locked`. A field is skipped when
  locked (`reason: "locked"`) or user-edited (`reason: "user_override"`), and a later
  suggestion never overwrites either.
- **Lock toggle** per field (padlock) is the only way `locked` changes. Locked fields
  are excluded from suggestion writes and from "reset all" (reset-all restores every
  field with `locked === false`); the lock state is sent as `locked: [param_id]` on
  every suggestion request.
- Suggestions that fail validation (`rejected[]`) show a small warning, never a value.
- The provider name and whether the deterministic fallback was used are shown in the
  panel footer; an unconfigured provider shows "heuristic fallback" and no badge
  pretending to be a model.
- **Never** auto-set a parameter whose `mode_tier` is above the current tier, a
  `repeatable` list, a `path`, or any field inside a locked group; the server returns
  those in `rejected[]` with `reason: "not_auto_settable"`.

## 6. Per-command panel notes

| Command | Panel specifics (all from `[CAP]` `notes`/`outputs` + `[VF]`) |
| --- | --- |
| `build` | Multi-file model list (1..n). Output is a **directory**. Warn: two models with the same file stem in one output directory overwrite each other. Exit 1 if any `checks.<k>.ok != true` or any model errored — artifacts are still written, so the panel must show artifacts **and** the failed checks. An empty mesh from `build()` is an error. 900 s limit. |
| `look` | Cheapest visual check: writes **no** exports. `--views`/`--angle` replace the model's own `VIEWS`. Prints `<out>: N triangles` plus asset warnings. |
| `render` | Single PNG. `--line`/`--ink` gated on the *effective* style `toon-advanced` (`--style` flag or a readable model `STYLE` constant; warn, don't hard-disable, when neither is set — `specs/01` §10.3). `--preset dark-fantasy` shows the implied values and a note that explicit flags override them. Pixel path (`--preset`/`--pixel-scale`) forces `--ss 1`. |
| `photo` | CPU presentation PNG. `--zoom` clamped ≥ 0.01, `--fov` clamped 2..120. Defaults 960x720, yaw 35, pitch −18, fov 26, zoom 1, samples 48. |
| `turntable` | GIF. Defaults 480x480, 24 samples, 36 frames (2..240), 4 s. |
| `vary` | Requires `--set` (repeatable). Knob editor offers `NAME=A,B,C` and `NAME=LOW..HIGH`; live variant counter must stay ≤ 48 and warn at the cap. Exit 1 if any variant fails. Naming a knob the script never calls is an error. |
| `beauty` | Input may be `.geo`, `.rhai` **or** `.glb`. Requires Chrome/Edge or `GEOMESHY_BROWSER` (legacy `MESHCRAFT_BROWSER`); shows the `beauty-browser` setup state. `--device cpu\|gpu`. This is the only command that renders `const SCENE`. |
| `showcase` | Exactly two positionals: actor then scene. `--pixel-scale` 1..8, default 3. |
| `uv` | Writes the layout PNG and prints a quality report; exit 1 unless `ok`. Texture size 64..=8192, mesh ≤ 500 000 triangles. |
| `bake` | Directory output. Requires `fn build_high()` for the normal map (show as a pre-flight hint). `--maps` ⊆ `color,ao,normal`; `--ao-in-color` needs both `color` and `ao`. Size ≤ 4096. Outputs `<stem>_baked.glb/.html`, `_color/_ao/_normal/_uv.png`, `_bake.json`. Exit 1 unless UV `ok`. |
| `eval` | Expression box (a free-Rhai `text` positional — submission **always** requires the untrusted confirmation, `specs/07` §4); no imports available; `--out` must be `.glb`/`.obj`/`.stl`; `--png` optional; 300 s limit. |
| `skin` | `--out` must end in `.glb`; never runs `build()`; ≤ 32 clips; 300 s limit. |
| `compare` | Two report pickers. Pre-flight: both reports must carry `quality.schema == 2`; reads only the `quality` object; exit 1 unless `ok`. Show "allow-change/allow-removal" as part-name list editors. |
| `critic` | Two PNG pickers (reference, candidate) — **comparison only, never generation**. `--view` labels the view (default `front`; any label string is accepted by GeoMeshy, the control plane offers the six named views + a free-text label of at most 64 chars); `--landmarks` takes a JSON file whose `reference`/`candidate` values are **objects** mapping a landmark name to a normalized 0..1 `[x, y]` pair, with identical key sets and both present (an array is rejected with `landmarks must be objects`, exit 2 — `[VF §11.3]`; the frozen `[CAP]` tooltip already states this). The landmark picker validates the object shape and offers the smoke fixture `{"reference":{"chin":[0.5,0.9]},"candidate":{"chin":[0.5,0.91]}}`. Findings come from stdout JSON: `view`, `metrics{iou, missing_fraction, extra_fraction}`, `landmarks{name: distance}`, `issues[]`, `requires_visual_review` (`[VF §11.3]`, `crates/geomeshy-validation/src/critic.rs`). |
| `run` | Subcommand selector `init \| candidate \| accept \| reject \| status \| finish \| studio`, a run directory (`dir` positional), an optional argument — a `file` positional for `init`/`candidate` (plan/model file), a free-text `text` positional for `accept`/`reject` (evidence, never executed by GeoMeshy), none for `status`/`finish`/`studio`; `--change`/`--remove` list editors. `candidate` exits 1 unless `result.ok`. Imported modules are not snapshotted; the static Studio's orbit viewer needs a Three.js CDN. |
| `tools` | Read-only discovery panel: render `categories[]`, `matches[]`, `category_total`, `match_total`, `truncated`, `guides[]`, `cli[]` from stdout JSON `[TOOLS]`. Show the 6-category / 24-match cap and a "narrow your query" hint when `truncated` is true. Never executes a model. |
| `api` | Read-only text panel of exact signatures; warn that unfiltered output is ~500 signature lines. |
| `mcp` | `--workspace` required picker; `--allow-build` switch with an explicit warning: the MCP server is **not a sandbox** and without the flag exactly four read-only tools exist, with eight more behind it `[VF §4]`. |

## 7. Image input — three routes, never "image → 3D" for core GeoMeshy

Verified boundary: the core CLI has **no image-to-3D path**; `load_model` reads only
`.geo`/`.rhai`, and the Rhai engine gives the model no file/network/process access of
its own `[VF §6]` (imports are **not** contained — `specs/07` §4). PNG image files are
job inputs only for `critic` (comparing two already-rendered PNGs). `beauty` renders an
existing **model** — `.geo`, `.rhai` **or** `.glb` (`main.rs:592-603`; a `.glb` is a mesh
container, not an image) — and `[CAP] commands[beauty].accepts_image_input` is `false`;
the UI must never present it as an image-input command.

### 7.1 Labeling contract (UI text must match)

| Element | Required wording |
| --- | --- |
| Any image affordance in a GeoMeshy command panel | "Comparison or rendering input only. GeoMeshy never builds geometry from an image." |
| Route A | "Experimental Python pipeline — not part of GeoMeshy, unavailable unless a preconfigured environment is detected." |
| Route B | "Visual reference for the model that writes `.geo`/`.rhai` code. GeoMeshy itself never reads the image." |
| Route C | "Future adapter — not implemented." |
| `tool.core_accepts_image_input` | Always rendered as `false` with `tool.image_boundary_note` verbatim; the UI must never claim otherwise. |

### 7.2 Route A — experimental Python (`experiments/neural-lab`, `experiments/sf3d-cpu`)

- **Not reachable from any `geomeshy` subcommand or MCP tool** `[IDX]`. The control plane
  treats it as a separate, optional adapter.
- Keep the route visible but disabled. `NEURAL_LAB_PYTHON` / `SF3D_PYTHON` indicate interpreter configuration only; they do not authorize a probe or enable execution. The runner contract must be verified before this route can run.
- The control plane must **not** create a venv, download weights, or write anything into
  the GeoMeshy clone (protected path, `specs/01` §11). Outputs go to an app-owned or
  user-writable root via explicit output arguments.
- Setup text (from `[IDX]`, marked unverified there):
  - neural-lab: Python 3.12, Git, stable Rust + native linker (for `contacts.rs`), CPU
    PyTorch + 15 pinned requirements, TripoSR source/weights, DINO encoder, cache under
    `%LOCALAPPDATA%/GeoMeshy/neural-lab` overridable by `GEOMESHY_NEURAL_HOME`;
    one **front-view** image.
  - sf3d-cpu: 64-bit Python 3.12, `torch==2.5.1+cpu`, 14 pinned requirements, a clone of
    `stabilityai/stable-fast-3d` at `ff21fc49…`, `config.yaml` + `model.safetensors`;
    input must be a **transparent RGBA** cutout.
- **UNVERIFIED**: weights availability, network access, exact module invocations, and any
  measured timings. Verify before enabling: check the venv exists outside the clone, run
  the probe, then run one pipeline end-to-end into an app-owned root and inspect its
  `report.json`.
- Route A runs through the job runner (argv array, timeout, cancel) and requires
  `confirm_untrusted: true` (`specs/07` §6).

### 7.3 Route B — LLM visual reference

- The image is attached to `POST /api/llm/draft` as `references: [{image_id}]` (upload via
  `POST /api/images/upload`, or `POST /api/images/fetch` under the SSRF rules).
- The LLM writes `.geo`/`.rhai` source; the drafted file is written through
  `POST /api/files/write` and then built by an ordinary `build` job.
- The panel must state that the image influences the **code**, and that the resulting
  geometry is whatever the code produces.
- If no LLM provider is configured, route B is disabled with the
  `llm-unconfigured` setup state.

### 7.4 Route C — future adapters

Registered in `ToolAdapter.imageRoutes` with `availability: {kind:"always",available:false}`
and a "not implemented" label. No UI action beyond the explanation. Reserved ids may be
claimed by a future `+ Add Tool` adapter.

## 8. Advanced extras

- **Filter + groups**: Advanced groups controls by `param.category` (`cli:<command>`,
  `model-contract`, `model-metadata`, `environment`, `script:<group>`), with a text
  filter over `flag_or_var`, `tooltip.short_definition` and `source_md_files`.
- **Provenance**: each control can reveal `source_code` and `source_md_files` (paths in
  the GeoMeshy clone / captures) so a claim can be checked. This is a read-only reference;
  the UI never links into the clone as a writable target.
- **Script API browser**: 24 categories (`categories[].purpose/docs/examples/source/
  function_count`), 403 functions with `signatures`, `notes`, `examples`, `options[]`,
  and 1723 options each rendered as documentation with `type` shown literally as
  `"unknown (GeoMeshy does not print option types)"` and `default` as
  `"not stated by GeoMeshy"` (script **options**; script functions use `type: "function"`
  and `default: "n/a (called from script code)"` — `specs/06` §2.2). The preamble
  (`script_api.preamble`, **6** lines: metres, Y up, front +Z, degrees; points; colours;
  `fn build()` return shape; mesh-method chaining; integer division; function scoping) is
  shown at the top of the browser because it is the cheapest way to stop wrong generated
  code.
- **`.geo` helper**: statements, shapes (`box` w h d; `roundbox` w h d radius; `sphere`
  radius segments rings; `cylinder`/`cone` radius height segments; `capsule` radius
  total_height segments rings; `torus` major tube segments sides), the part-line grammar
  and limits (tessellation 3..512, unique names, ≥ 1 part, `expect` is height-only)
  `[CAP geo_language]`.
- **Model contract panel**: `fn build()` (required, zero parameters, must not end with
  `;`), the six optional hooks detected by name+arity, the nine metadata constants with
  the "read at top level, `global::NAME` inside functions" rule, the import rule (resolves
  from the importing file's own directory; imported constants must be `export const`) and
  the `vary("name", default)` rule `[CAP model]`.
- **Limits panel**: the 16 `limits` entries rendered verbatim (900 s model load **and the list of commands it applies to** — `model_load_time_limit_applies_to`: build, bake, uv, render, look, photo, turntable, vary, showcase, beauty, run candidate; 300 s
  eval/skin, 180 s MCP preview, 256 Rhai call levels, 500 000 UV triangles, UV size
  64..8192, bake size ≤ 4096, bake rays 1..1024, bake samples 1..4, render size 16..8192,
  48 vary variants, compare ratio default 0.6, compare schema 2, MCP protocol
  `2025-06-18`, 256 MB stack).
- **CDN warning**: wherever a `.html` viewer artifact is offered, show
  `gltf_html_safety.geomeshy_html_viewer` (`"Every build writes an HTML orbit viewer that
  loads Three.js from a CDN."`) plus "renders nothing offline" `[VF §8]`.

## 9. Accessibility and state

- Every control has a visible label, `aria-describedby` pointing at its tooltip id, and a
  keyboard-reachable tooltip (focus, not only hover) — see `specs/06`.
- Tier switch, per-field locks, and reset are keyboard operable and announced
  (`aria-live="polite"` for the argv preview and validation summary).
- The tier choice, per-command field values, locks and the last submitted request persist
  in `localStorage` keyed by `tool_id + command`; nothing is sent anywhere.
- Long-running actions never block input: the job drawer and per-panel progress use the
  SSE stream and a cancel button.

## 10. Acceptance criteria (GUI)

1. With `docs/geomeshy-capabilities.json` replaced by a document containing one extra
   command and one extra parameter, the UI shows both without a code change (proves
   schema-driven rendering).
2. `grep -rn -- "--out\|--size\|--style\|--samples" web/src` finds no parameter id or flag
   literal outside tests/fixtures.
3. Fast shows exactly 4 commands / 3 parameters; Balanced exactly 8 commands / 26
   parameters; Advanced 18 commands / 100 CLI parameters, with the largest panel at
   Balanced ≤ 12 controls.
4. No control is rendered for a command that is hidden at the current tier (the
   `fast`-tier `out` trap in §2.1).
5. The argv preview equals the argv of the job created from the same body
   (`specs/01` §8.3).
6. Changing a field marks it dirty, shows a reset affordance, and reset returns it to
   "flag omitted".
7. A System 1 suggestion shows badge + confidence + reason, applies only to unlocked
   fields, and re-running suggestions never overwrites a user-edited or locked field.
8. Every image affordance carries the §7.1 wording; no screen describes core GeoMeshy as
   image-to-3D; route A is visibly disabled with setup steps when undetected.
9. No script option is rendered as an input control.
10. `vary` blocks submission above 48 variants; `render` gates `--line`/`--ink` on the effective style `toon-advanced` (flag or readable model `STYLE` constant — warns instead of hard-disabling when neither is set, `specs/01` §10.3); `bake` blocks `--ao-in-color` unless both `color` and `ao` are selected.
