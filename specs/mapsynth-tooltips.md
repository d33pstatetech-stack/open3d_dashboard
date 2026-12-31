# MapSynth tooltips — coverage contract

Status: **FROZEN CONTRACT** (addendum to `specs/06-tooltip-glossary.md`).
Provenance: `[MCAP]` = `docs/mapsynth-capabilities.json`, `[A01]` = `specs/01-architecture.md`.

## 1. Requirement

**100% coverage, five fields, per parameter and per library entry.** Every one of the 43
CLI parameters in `[MCAP] commands[].parameters` and every one of the 10 entries in
`[MCAP] library.items` carries `tooltip_quality: "curated"` and a `tooltip` object with:

| Field | Rule |
| --- | --- |
| `short_definition` | what the parameter/library is, ≤ 300 chars, no placeholders |
| `cad_jargon_explanation` | plain-English graphics/CAD explanation (what a texture artist or TA would say) |
| `impact_when_increased` | effect of raising the value — for switches/enums/choices: the effect of turning on / choosing (never empty, never "n/a" alone) |
| `impact_when_decreased` | effect of lowering / turning off (same rule) |
| `tradeoffs_or_notes` | bounds, CLI quirks (silent fallbacks, panics, crate writes), cross-references |

Glossary (20 terms, `[MCAP] glossary`) covers the PBR jargon used in the tooltips:
albedo, normal-map-gl, roughness, height-displacement, pbr-set, tileable, poly-haven,
scan-stem, patina, tone-calib, ab-distance, grazing-sun, cavity, curvature, porosity,
micromesh, meshlet, pom, grain-alignment, size-m. Each has `{id, term, aliases[],
short_definition, plain_english, notes}` (same shape as `[A01]` §7.2 glossary entries).

## 2. Enforcement test (frozen)

`tests/unit/mapsynth-tooltips.test.ts` (ticket MS-007) asserts, reading the served or
on-disk document:

1. For every `commands[].parameters[]`: `tooltip_quality === "curated"`; all five tooltip
   fields present, trimmed-non-empty; `short_definition` ≤ 300 chars; no field matches
   `/(TODO|TBD|FIXME|placeholder|lorem)/i`.
2. Same five-field check for every `library.items[]` entry.
3. Parameter count === 43; library count === 10; glossary count ≥ 20; glossary ids unique
   and matching `^[a-z0-9-]+$`.
4. Every `mode_tier` ∈ `{fast, balanced, advanced}`; tier parameter lists in `tiers` match
   the per-parameter `mode_tier` fields exactly (fast 7 / balanced 16 / advanced 20).
5. UI test (web): rendering the `fit` command form at Advanced tier, every control exposes
   its `short_definition` via an accessible tooltip element (hover/focus), and at least one
   glossary term from `[MCAP] glossary` resolves in the glossary overlay.
6. Drift guard: the test fails if a parameter's `source_code` cite is removed (every
   parameter keeps its `[MSRC]` line citation) — provenance is part of coverage.

## 3. Curation rules for future edits

- New parameters require all five fields **before** merge; the test above is the gate.
- Tool-verified bounds vs control-plane bounds: `allowed_values_or_range` must state which
  is which (pattern established in this batch: "no bound in source; control plane restricts
  to X (stricter, documented)").
- CLI quirks belong in `tradeoffs_or_notes` (silent numeric fallbacks, panic messages,
  crate writes, undocumented enum members) — they are the difference between a tooltip and
  a manual.
- GeoMeshy-style `accepts_image_input: false` + the boundary note stay; MapSynth adds
  `accepts_reference_scans` (true only for parameters whose directory must contain Poly
  Haven scan sets: `ab.refs`, `ab.fit`, `preset.ab`, `oracle.refs`, `fit.refs`,
  `marks.refs`).

## 4. Acceptance criteria (tooltips)

1. Test §2 passes against the served document (not only the file) — i.e. through
   `GET /api/tools/mapsynth/capabilities`.
2. A deliberately corrupted copy (one empty tooltip field) fails the test.
3. Glossary overlay resolves all 20 MapSynth terms when the MapSynth tab is active.
