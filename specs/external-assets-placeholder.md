# External Assets page — placeholder contract (EA-001)

Status: **FROZEN CONTRACT** (new workspace page; addendum to `specs/01-architecture.md`
§8 routing and `web/src/App.tsx` pages map). Provenance: `[MIDX]` =
`docs/mapsynth-md-index.md`, `[MCAP]` = `docs/mapsynth-capabilities.json`, `[A01]` =
`specs/01-architecture.md`.

## 1. Purpose

A single informational page that (a) lists the external datasets, scan sources and
upstream projects the 3D tools in this control plane reference but do **not** bundle, and
(b) states the name-collision boundary between MapSynth and the unrelated MatSynth
dataset. It is a placeholder in v1: static content, no downloads, no fetches.

## 2. Route and nav (frozen)

- Hash route: `#assets`; added to the `pages` map in `web/src/App.tsx` as
  `assets: 'External assets'` (renders in the Workspace navigation bar after `settings`,
  before `docs`/`kanban` ordering is preserved).
- Not tool-scoped: the page is identical for every selected tool tab.
- No API endpoint is added; content is static (a local fixture module, mirroring how
  `#docs`/`#kanban` load `virtual:local-fixtures`).

## 3. Content (frozen — exact links)

Every link below is verbatim from the MapSynth clone (`[MIDX]`, README.md) or the
capabilities document; none is invented. Rendered as static anchors, `target="_blank"`,
`rel="noopener noreferrer"`:

| # | Label | URL / path | Note shown on the page |
| --- | --- | --- | --- |
| 1 | Poly Haven | `https://polyhaven.com` | CC0 (public domain) photo PBR scans. MapSynth's `ab`/`fit`/`marks`/`oracle --refs` compare against these; the repository stores **no** scan files — download the scans yourself and add the folder as a read-only root. Scans used by the README: `bark_willow`, `forrest_ground_01`, `rock_face_04`, `brown_mud_leaves_01`. |
| 2 | MatSynth dataset (HuggingFace) | `https://huggingface.co/datasets/gvecchio/MatSynth` | **Unrelated to MapSynth.** A well-known dataset of PBR materials that shares the project's former name ("Matsynth"). The MapSynth README states the two "have nothing to do with each other" (README.md:5-6). This dashboard never presents MatSynth as a MapSynth feature or data source, and never fetches it. |
| 3 | MapSynth upstream | `https://github.com/xirtus/mapsynth` | Source of the read-only clone at `C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\Mapsynth` (commit `f214b8b`). MPL-2.0. |
| 4 | Foreplay engine | `https://github.com/xirtus/Foreplay` | The game engine where MapSynth materials are used (Flora forests); `FLORA_MATERIALS=mapsynth` is a Foreplay-side variable, not read by the `mapsynth` CLI (`[MIDX]` D11). |
| 5 | MapSynth illustrated report | local path `docs/reports/matsynth/index.html` inside the clone | Browse it through the Files page (the clone is a read-only root); it is HTML — served per the global HTML safety rules (`[A01]` §8.4: attachment/literal source, never rendered in the app origin). |

Footer note (frozen text): "Links open in a new tab. The control plane never fetches these
URLs server-side and never downloads content from them. GeoMeshy and MapSynth clones are
read-only; nothing on this page writes to them."

## 4. Safety rules (frozen)

- **No server-side fetch** of any listed URL (no SSRF surface is added by this page).
- **No download automation** in v1 (no "fetch scans" button; the user downloads and
  allowlists roots manually via Settings → File roots).
- The page introduces no secrets, no job spawning, no writes.
- If `CONTROL_PLANE_IMAGE_FETCH` is enabled elsewhere, it is irrelevant here: this page
  contains no image inputs.

## 5. Acceptance criteria (EA-001)

1. `#assets` renders the five entries with the exact URLs/paths above; nav shows
   "External assets"; the page works with any tool tab selected.
2. No network request is issued when the page loads (UI test asserts zero outbound fetches
   beyond the app's own API fixtures).
3. Anchors carry `rel="noopener noreferrer"`.
4. The MatSynth row visibly carries the "unrelated" disclaimer (the test asserts the row's
   note contains "nothing to do with each other" or the frozen equivalent).
5. The page adds no endpoint to the frozen API surface (`[A01]` §8 unchanged).
