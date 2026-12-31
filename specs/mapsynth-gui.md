# MapSynth GUI — schema-driven form contract

Status: **FROZEN CONTRACT** (addendum to `specs/02-geomeshy-gui.md`). The MapSynth tab
reuses the shared schema-driven Commands workspace; this file freezes only what is
MapSynth-specific. Provenance: `[MCAP]` = `docs/mapsynth-capabilities.json`, `[MSRC]` =
MapSynth clone source at `f214b8b`, `[A01]` = `specs/01-architecture.md`,
`[ADP]` = `specs/mapsynth-adapter.md`.

Rule (as `[A01]` §0): the frontend renders controls **only** from `[MCAP]`; the backend
builds argv only from validated `[MCAP]` fields. No hard-coded parameter lists.

## 1. Tab and workspace

- Tool tab `MapSynth` via the existing tool-tab mechanism (`[ADP]` §3); Commands page
  renders `CommandWorkspace` with `cap.tool.id === "mapsynth"`.
- Header line shows `core_accepts_image_input: false` + `[MCAP] tool.image_boundary_note`
  (the existing boundary notice in `App.tsx` does this; the note must render in full —
  it is the MatSynth-dataset disclaimer).
- Tier switch Fast / Balanced / Advanced exactly as `[A02]` (GeoMeshy GUI): a control is
  visible at tier T when `rank(param.mode_tier) <= rank(T)`; a command is selectable when
  `rank(command.mode_tier) <= rank(T)`.

## 2. Tier contents (frozen; rationale in `[MCAP] tier_rationale`)

| Tier | Commands | Parameters visible |
| --- | --- | ---: |
| Fast | `list`, `gen`, `preset`, `cards` | 7 (`gen.size/seed/out`, `preset.size/out`, `cards.size/out`) |
| Balanced | + `ab`, `oracle`, `relief3d` | 23 (adds the 16 balanced params: `ab.*` refs/size/seed/out/mats, `ab` sheet flow, `preset.ab`, `cards.sun`, `oracle.*`, `relief3d.*`) |
| Advanced | + `fit`, `marks` | 43 (adds the 20 advanced params: `gen.mats`, `ab.fit`, `preset.stack`, `fit.*` ×10, `marks.*` ×7) |

The advanced-only delta is 20 parameters (> 12) and contains every crate-writing and
scan-fitting knob — Balanced is therefore a justified subset, not "everything collapsed".

## 3. Per-command form specifics

All controls are schema-driven; the rows below freeze the *widget* each parameter maps to
and the client-side affordances. Validation stays server-side (`[ADP]` §4).

### 3.1 `gen` (Fast)
- `--mats` (Advanced): multi-select chips of the four core materials (csv value joined
  with `,`). Not free text — the CLI panics on unknown names (`[MSRC] src/bin/mapsynth.rs:31`).
- `--size`: number input, step 1, slider-optional; `--seed`: number input + "reroll" button
  (random integer in the allowed range — client convenience only, the value is what spawns);
  `--out`: dir picker rooted at writable roots (default shown, never spawned raw).

### 3.2 `ab` (Balanced)
- `--refs` (required): dir picker + inline **refs matrix** (§4): per selected material show
  the expected `<scan>_{diff,nor_gl,rough}_1k` files and their presence (from the files
  API), warn-only.
- `--fit` (Advanced): switch with a persistent warning chip "rewrites fits/<material>.calib
  inside the MapSynth crate" + the crate-write gate state (`[ADP]` §6). When the gate is
  closed the switch renders disabled with the remedy tooltip.

### 3.3 `preset` (Fast)
- Positional: combobox over `[MCAP] presets.items` (120 entries; filterable by engine
  `bark|ground|rock|masonry` and by name substring; each row shows `scan`, `size_m`,
  `score[0..2]` as lum/slope/tilt hints). Plus a "…or pick a .preset file" file-picker
  branch (root-scoped). The picked value routes through the `[ADP]` §4 positional rule
  (`.preset` suffix → `file`, else inventory `text`).
- `--ab` (Balanced): optional dir picker (same refs matrix against the preset's `scan`).
- `--stack` (Advanced): switch with the 16-bit-PNG note from the tooltip.

### 3.4 `cards` (Fast)
- Positional: combobox over the inventory — **names only**; the form rejects `.preset`
  values client-side with the documented reason (CLI would panic, `[MSRC]
  src/bin/mapsynth.rs:153`).
- `--sun`: number input 0..90 with the grazing-sun glossary link.

### 3.5 `oracle` (Balanced)
- Positional: inventory combobox + `.preset` branch (same rule as `preset`).
- `--refs`: optional dir picker; when set, the form shows "scan comparison needs
  `<scan>_disp_1k`" inline (warn-only).

### 3.6 `relief3d` (Balanced)
- Positional: inventory combobox + `.preset` branch.
- `--tol/--sun/--eye/--width`: number inputs with units in the label (m / ° / m / px) and
  the derived-height note on `--width` ("height = width × 9/16").

### 3.7 `fit` (Advanced)
- `--refs` + `--scan`: dir picker + stem text input (`^[a-z0-9_]{1,64}$` hint) + refs
  matrix (disp row marked "optional for fit, required for marks").
- `--engine`: segmented enum `bark | rock | ground`. **No masonry option** (undocumented
  in the CLI; `[MIDX]` D6). A tooltip carries the UNVERIFIED note.
- `--template`: dependent select — options switch on `--engine` using the table in
  `[MCAP] commands[fit].parameters[fit.template].tooltip.tradeoffs_or_notes` (bark: bark,
  scarred, shingle; rock: rock; ground: litter, mud, gravel, grass, sand, leaves). Empty
  = "closest template wins".
- `--from`: inventory combobox (shipped presets); selecting it disables `--template`
  client-side with the reason "`--from` replaces the template list".
- `--set`: chip editor — add `name=value` chips; known knob names offered as suggestions
  per engine (from `[MCAP] fit.set` tooltip, which lists the verified knob names);
  format validated client-side for UX only.
- `--size-m`: number input with "Poly Haven metadata width" hint; `--passes`: number
  input 0..10 with the "0 = keep shape, refit measured only" hint.
- Whole form carries the crate-write banner (`[ADP]` §6).

### 3.8 `marks` (Advanced)
- `--refs` + `--scan`: as `fit`; refs matrix marks disp **required**.
- Synth selector: radio `--preset` (inventory combobox) vs `--mat` (four core materials);
  at least one required (client mirrors the CLI expect).
- `--radius`: number 1..256; `--align`: switch (grain-alignment glossary link).

### 3.9 `list` (Fast)
- No controls. Run button → job; stdout rendered as a monospace table (name/engine/lum/
  slope/tilt columns; fixed-width format `[MSRC] src/bin/mapsynth.rs:38`).

## 4. Refs matrix widget (shared)

For any command with a `--refs` parameter the GUI renders, per selected material/preset:
expected filenames (`<scan>_diff_1k`, `_nor_gl_1k`, `_rough_1k`, and `_disp_1k` where the
§7 adapter matrix requires it) with present/missing status fetched from
`GET /api/files` (root-scoped). Missing files produce warnings in the argv preview and an
inline notice — never a hard block (the CLI does its own loading; `[MIDX]` D9/D10).

## 5. Shared behaviours (inherited, restated for MapSynth)

- **Live argv preview:** `POST /api/tools/mapsynth/argv-preview` on every form change;
  the exact array renders next to the form; `warnings[]` (crate_write, missing refs files,
  clamped timeouts, defaulted out) render as chips above the run button.
- **Run:** `POST /api/tools/mapsynth/jobs`; job drawer + SSE per `[A01]` §8.3/§9.
- **Per-field lock for System 1 auto-set values:** unchanged — a param value whose
  `source === "system1"` renders with a lock chip and an "accept/discard" affordance;
  locked fields are echoed in `suggest-params` requests (`[A01]` §8.7).
- **Reset-to-default:** per command, restores `[MCAP]` `default` values (client-side;
  server re-validates anyway).
- **Tooltips:** every control shows its five-field tooltip from `[MCAP]` on hover/focus
  (contract + test in `specs/mapsynth-tooltips.md`); glossary terms link into the existing
  glossary overlay.
- **Outputs panel:** after a job succeeds, list `[MCAP] commands[].outputs` artifacts with
  previewers per `specs/mapsynth-preview.md`; stdout-only commands (`list`, `marks`,
  `oracle` table, `relief3d` stats) render their stdout in the job drawer (markdown table
  rendering for `oracle`'s table row).

## 6. Disabled/absent affordances (frozen negatives)

- No image upload / URL paste in the MapSynth context (`[ADP]` §7).
- No `masonry` option in `--engine`.
- No `.preset` file option in the `cards` positional.
- No mcp panel entry for MapSynth (`mcp: null`).
- No LLM *drafting* for MapSynth (`kind:"geo"|"rhai"` does not apply; see
  `specs/mapsynth-harness-system1.md` §3).

## 7. Acceptance criteria (GUI)

1. With `[MCAP]` served, the MapSynth tab renders 9 command selectors; tier Fast shows 4
   commands/7 params, Balanced 7/23, Advanced 9/43 (counts asserted from the served
   document, not hard-coded).
2. Every rendered control has a non-empty five-field tooltip; glossary links resolve.
3. argv preview matches the spawned argv for a sample request per command (contract test
   shared with the backend, `[A01]` §16).
4. `fit` form: `--template` options change with `--engine`; `--from` disables `--template`;
   crate-write banner visible when the gate is closed; run button disabled with remedy.
5. `cards` positional rejects `.preset` values; `preset/oracle/relief3d` accept them via
   the file branch.
6. Refs matrix shows the §4 file expectations for `ab`, `preset --ab`, `oracle`, `fit`,
   `marks` with the correct disp-required flags.
