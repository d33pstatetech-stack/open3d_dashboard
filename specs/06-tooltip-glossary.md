# 06 — Tooltip and glossary contract

Two contracts, one test. **100% coverage is a release gate**: no parameter-like object and
no CAD/3D term rendered in the UI may ship without a complete tooltip.

## 1. Sources and ownership

| Artefact | Path | Owner | Mutable in this project? |
| --- | --- | --- | --- |
| Capability schema (all parameter tooltips) | `docs/geomeshy-capabilities.json` | frozen input | **no** |
| Glossary source | `tools/data/glossary.mjs` (`GLOSSARY`, `REQUIRED_TERM_IDS`) | frozen input | **no** |
| App glossary overlay | `config/glossary-overlay.json` | spec-architect | yes (only additions) |

Because both frozen inputs may not be edited, any term the UI needs that is absent from
`[CAP] glossary` goes into the **overlay**, which must satisfy the same entry contract
(§2.1). The effective glossary is `CAP.glossary ∪ overlay`; an overlay entry may not
redefine an existing `id` (test fails).

## 2. Contracts

### 2.1 Glossary entry (6 fields)

| Field | Type | Rule |
| --- | --- | --- |
| `id` | string | unique, kebab-case |
| `term` | string | display term, ≥ 2 chars |
| `aliases` | string[] | other spellings/abbreviations matched in UI text; may be empty |
| `short_definition` | string | one sentence, trimmed length ≥ 15 |
| `plain_english` | string | explanation for a non-CAD user, trimmed length ≥ 15 |
| `notes` | string | tradeoffs, gotchas, or where it matters, trimmed length ≥ 15 |

`[CAP]` ships 56 entries, all complete, all with `aliases` and `notes`. The 56 required
ids are `REQUIRED_TERM_IDS` in `tools/data/glossary.mjs`: `mesh, vertex, triangle,
bounding-box, topology, manifold, open-edges, normals, normal-map, bevel, tessellation,
subdivision, solidify, extrude, lathe, sdf, smooth-union, csg, voxel-remesh, seed, noise,
glb, obj, stl, pbr, roughness, metallic, cel-toon, amb-occlusion, uv-atlas, texel, cage,
hidden-faces, lod, collision-mesh, rig, skinning, ik, animation-clip, cloth, strands,
deformation, landmark, morph-target, yaw, pitch, fov, turntable, contact-sheet, wireframe,
supersampling, pixel-scale, exposure, penetration, silhouette, sandbox`.

### 2.2 Parameter tooltip (5 required fields)

Every parameter-like object in `[CAP]` — CLI parameters (100), environment (1), model
constants (9), model functions (7), script functions (403), script options (1723), 2243
objects in total — carries:

| Field | Meaning |
| --- | --- |
| `short_definition` | What it is, one line |
| `cad_jargon_explanation` | Plain-English CAD/3D explanation of the term(s) involved |
| `impact_when_increased` | What happens when the value goes up |
| `impact_when_decreased` | What happens when the value goes down |
| `tradeoffs_or_notes` | Tradeoffs, preconditions, gotchas |

Each field must be a string whose **trimmed length is ≥ 15 characters** — the
generator's exact rule is `typeof v !== "string" || v.trim().length < 15 → fail`
(`tools/build-capabilities.mjs:627-631`), so internal spaces **count** toward the 15.
(The frozen `[CAP]` was verified to pass this rule for all 2243 objects.)
`tooltip_quality` classifies provenance and drives presentation:

| `tooltip_quality` | Count | What the UI must do |
| --- | --- | --- |
| `curated` | 100 CLI + 1 env + 16 model objects | Show all five sections as authoritative. |
| `doc-mined` | 377 script options | Show all five; the impact sections quote the documented line and name the source file; label "documented in `<file>`". |
| `registration-derived` script **functions** (403) | Show all five, render `tradeoffs_or_notes` first and never imply a numeric range or default. Functions use `type: "function"` and `default: "n/a (called from script code)"`; their tradeoff text states that defaults and ranges "are not printed by `geomeshy api`" — the UI labels this "not printed by GeoMeshy" (verified: 403/403). |
| `registration-derived` script **options** (1346) | Show all five, but the impact sections state that GeoMeshy **does not state the direction**; render `tradeoffs_or_notes` first and never imply a numeric range or default. Options use `type: "unknown (GeoMeshy does not print option types)"` and `default: "not stated by GeoMeshy"` (verified: 1346/1346). |

### 2.3 Honesty rules

- A tooltip may never state a default or range that `[CAP]` records as unknown.
- `impact_when_increased` / `impact_when_decreased` for non-numeric parameters say so
  explicitly ("Not numeric; …") — this is the existing curated wording and must be kept.
- No tooltip may describe core GeoMeshy as reading an image to build geometry `[VF §6]`.
- Tooltip text is rendered as plain text (no HTML injection); markdown is limited to
  inline code spans.

## 3. Presentation and accessibility

1. Every control has a tooltip trigger that works on **hover and on keyboard focus**
   (`:focus-visible`), plus a visible "?" affordance with `aria-label="Explain <label>"`.
2. The trigger sets `aria-describedby="tip-<param_id>"`; the tooltip element with that id
   exists in the DOM while open (and is referenced even when closed via
   `aria-describedby` pointing at a visually-hidden description, so screen readers always
   get the short definition).
3. Tooltip content order is fixed: **Definition** → **In plain English** → **If you
   increase it** → **If you decrease it** → **Trade-offs & notes**, each with a visible
   heading; missing fields are a test failure, never a silently omitted section.
4. `Escape` closes; focus returns to the trigger; the tooltip never traps focus; hover
   intent has a 150 ms open / 300 ms close delay; `prefers-reduced-motion` disables
   transitions.
5. Long tooltips render in a popover anchored to the control, never clipped by the panel,
   and remain readable at 200% zoom.
6. Glossary terms inside tooltip text and inside UI labels are wrapped in a `<Term id>`
   component that resolves to a glossary entry; unknown ids fail the build.
7. The `<Term>` resolver matches aliases case-insensitively against `id`, `term` and
   `aliases`, ignoring aliases shorter than 3 characters. The **static scan** (§4.2)
   uses whole-word matching on user-visible strings only — the generator's substring
   rule (`tools/build-capabilities.mjs:219-226`) is frozen generator behaviour for
   tooltip enrichment and is **not** the UI rule.

## 4. Coverage test (release gate)

Three layers; all three must pass.

### 4.1 Schema layer — `tests/unit/tooltip-coverage.test.ts` (node, no browser)

Fails, with the offending ids listed, when any of these is untrue:

1. `CAP.schema_version === "1.0.0"` and the §7.2 counts in `specs/01` hold
   (18 commands, 100 CLI parameters, 1 env, 9 constants, 7 model functions, 403
   functions, 1723 options, 56 glossary terms, 2243 parameter-like objects).
2. Every parameter-like object has all twelve required fields — `id`, `command`,
   `flag_or_var`, `type`, `default`, `allowed_values_or_range`, `required`,
   `category`, `accepts_image_input`, `source_md_files`, `mode_tier` and `tooltip`
   (the twelfth field **is** the tooltip object; it is not counted twice) — and each
   of the five `tooltip` sub-fields (`short_definition`, `cad_jargon_explanation`,
   `impact_when_increased`, `impact_when_decreased`, `tradeoffs_or_notes`) is a
   string whose trimmed length is ≥ 15 characters (internal spaces count;
   `tools/build-capabilities.mjs:627-631`).
3. `mode_tier` ∈ `{fast, balanced, advanced}`; `source_md_files` is a non-empty array;
   `accepts_image_input` is a boolean; all `id`s are unique.
4. Every glossary entry (`CAP` and overlay) has `term` (≥ 2 chars), `short_definition`,
   `plain_english`, `notes` (each with trimmed length ≥ 15 — the generator's glossary
   rule, `tools/build-capabilities.mjs:646-648`); all 56 `REQUIRED_TERM_IDS` exist; no
   overlay entry redefines a `CAP` id.
5. Marker rules, scoped per surface (verified counts against the frozen `[CAP]`):
   every `registration-derived` script **option** tooltip contains "not stated" or
   "does not state" (1346/1346); every `registration-derived` script **function**
   tooltip contains "not printed" (403/403 — the function tradeoff text says defaults
   and ranges "are not printed by `geomeshy api`", so the option-only "not stated"
   marker is **not** required of functions); and no script option's `type`/`default`
   claims a concrete value.
6. `tool.core_accepts_image_input === false` and no tooltip contains an image-to-3D
   claim for core GeoMeshy.

### 4.2 Static UI layer — `tests/unit/ui-term-coverage.test.ts`

1. Scans `web/src` for `<Term id="...">` usages and asserts every id resolves in
   `CAP.glossary ∪ overlay`.
2. Scans **user-visible strings only** — JSX text nodes and `label`, `title`,
   `placeholder` (and `aria-label`) prop values, never code identifiers — for every
   glossary alias of ≥ 3 characters using **whole-word/token matching** (word-boundary
   match, case-insensitive; substring matching is forbidden because it produces false
   positives such as `obj` inside `object`), and asserts that a matching `<Term>`
   wrapper or an explicit tooltip reference exists in the same file; a bare un-glossed
   CAD term fails. An explicit stop-list suppresses known collisions. Fixture test: a
   file containing "object" and "string" must **not** fail on the aliases `obj`/`rig`.
3. Asserts no parameter id or flag literal appears in `web/src` outside tests/fixtures
   (cross-check with `specs/02` §10.2).

### 4.3 Runtime layer — `tests/ui-smoke/tooltips.spec.ts` (Playwright, Linux)

For every command at Fast, Balanced and Advanced:

1. Open the panel, enumerate every control, focus it, open the tooltip, and assert the
   five sections are present and non-empty.
2. Assert `aria-describedby` resolves to an element in the DOM.
3. Assert `Escape` closes the tooltip and focus returns to the trigger.
4. Sample the script API browser: open 20 random function tooltips and 20 random option
   tooltips and assert the honesty markers from §2.2.

The runtime layer is skipped with an explicit `SKIPPED (no Playwright)` report on hosts
without Playwright; CI on the Linux box must not skip it.

## 5. Acceptance criteria (tooltips)

1. `tests/unit/tooltip-coverage.test.ts` passes against the frozen `[CAP]` and fails when
   any single tooltip field is blanked or trimmed below 15 characters (mutation test).
2. Every one of the 2243 parameter-like objects is covered by the schema layer; the test
   output names the count it verified.
3. The static UI layer finds zero un-glossed CAD terms and zero parameter literals.
4. The runtime layer verifies all five sections on every control of every command in all
   three tiers, and the Advanced script browser sample.
5. Adding a new term to `config/glossary-overlay.json` makes the static layer pass without
   touching `web/`, `tools/` or `docs/`.
6. A `registration-derived` option tooltip never displays a number as a default or range.
