# 03 — File browser and previewers

All file access is allowlist-only. There is no "open arbitrary path" affordance anywhere
in the UI or the API.

## 1. Roots

`Root`: `{root_id, tool_id|null, path, realpath, label, writable, exists, added_at, protected}`.

| Rule | Detail |
| --- | --- |
| Explicit | A root exists only because the user added it in Settings → File roots, or because it is an app-owned default (`.3dcp/outputs`, and `GEOMESHY_WORKSPACE` when set). |
| Canonical | On registration the server resolves `fs.realpath` and stores both `path` (as typed) and `realpath` (canonical). Containment is always tested against `realpath`. |
| Read vs write | `writable` defaults to `false`. Writes (`write`, `upload`, `mkdir`, `delete`, job `--out`) require a writable root: a write into a read-only, non-protected root → `403 root_not_writable`; into the protected clone → `403 protected_path` (`specs/07` §2). |
| Protected | The GeoMeshy clone (`GEOMESHY_REPO` / `config/protected-paths.json`) may be added **read-only**; every write attempt into it returns `403 protected_path`. |
| No nesting | A new root that is inside, or contains, an existing root is rejected with `409 conflict` and `details.existing_root_id` (keeps containment unambiguous). |
| Duplicates | Same canonical path twice → `409 conflict`. |
| Missing | If a root disappears, `exists: false`, listings skip it, and a setup state appears; the root is not silently deleted. |
| Removal | `DELETE /api/files/roots/:rootId` removes the allowlist entry only — never the files. App-owned default roots cannot be removed (`409 conflict`). |
| Re-validation | Containment is re-checked on **every** request, because a root can be replaced by a symlink after registration. |

Symlink policy: an entry that is a symlink is listed with `symlink: true` and
`link_target` only when its canonical target stays inside some allowlisted root; a
symlink whose target escapes every root is omitted from listings and any direct access
returns `403 symlink_escape`.

## 2. Per-tool browser

- Scoped to `tool_id` (roots tagged with that tool) plus app-owned outputs of that tool's
  jobs.
- Default sort: `mtime desc` (newest artifact first), then `name asc`.
- Breadcrumb shows the **root label + relative path**, never a raw absolute path alone;
  the absolute path is available on hover/copy.
- Directory view lists `FileEntry` rows with kind icon, size, mtime, `previewable`,
  `writable`, and a link to the producing job when the file matches a job artifact.

## 3. Consolidated cross-tool browser

`GET /api/files` **without** `root_id` unions every root and tags each entry with
`root_id` and `tool_id`. Response includes `roots: [root_id…]` so the UI can show which
roots contributed.

Filters (all optional, all server-side):

| Filter | Values |
| --- | --- |
| `tool_id` | adapter id (`geomeshy`, `blender-mcp`, …) |
| `root_id` | single root; omit for consolidated |
| `path` | directory prefix relative to the root |
| `ext` | one or comma list: `.glb,.obj,.stl,.png,.gif,.html,.json,.geo,.rhai,.log,.txt` |
| `kind` | `FileKind` from §4 (`mesh`, `image`, `gif`, `html`, `json`, `script`, `text`, `log`, `dir`, `other`, `unsupported`) |
| `type` | `file` \| `dir` — directories are excluded unless `type=dir` |
| `content` | `true` — extend `q` to file contents (see below) |
| `include_ignored` | `true` — include the ignore list (see below) |
| `q` | case-insensitive substring on name; with `content=true` also searches `.geo`, `.rhai`, `.json`, `.txt`, `.log` files ≤ 256 KiB |
| `since` / `until` | ISO-8601 mtime bounds |
| `min_bytes` / `max_bytes` | size bounds |
| `job_id` | only files produced by that job |
| `checks` | `pass` \| `fail` \| `any` — JSON reports whose `checks.<k>.ok` are all true / any false |
| `triangles_min` / `triangles_max` | JSON report `triangles` bounds (metadata filter) |
| `sort` / `order` | `name` \| `mtime` \| `size` \| `triangles`, `asc` \| `desc` |
| `limit` / `cursor` | default 200, max 1000 |

Defaults: directories are excluded unless `type=dir`; the ignore list
`[".git","node_modules","target",".3dcp"]` is skipped unless `include_ignored=true`.
Metadata filters (`checks`, `triangles_*`) are computed by parsing the JSON report
server-side with a size cap of 8 MiB; a file that fails to parse is never silently
dropped — it is returned with `meta_error: "unparsable_json"`.

## 4. Preview kinds and mapping

One `FileKind` vocabulary (defined in `specs/01` §8.4; mirrored in
`shared/contract.ts`) — `FileEntry.kind` / `PreviewDescriptor.kind` use it, and
`preview_kind` is the previewer id (`PreviewKind`: `glb`, `obj`, `stl`, `png`, `gif`,
`html`, `json`, `geo`, `rhai`, or `null`):

| Extension | `FileKind` | `preview_kind` | Previewer | Inline cap |
| --- | --- | --- | --- | --- |
| `.glb` | `mesh` | `glb` | Three.js mesh | 64 MiB |
| `.obj` | `mesh` | `obj` | Three.js mesh | 64 MiB |
| `.stl` | `mesh` | `stl` | Three.js mesh | 64 MiB |
| `.png`, `.jpg`, `.jpeg`, `.webp` | `image` | `png` | image (shared previewer renders png/jpg/webp) | 32 MiB |
| `.gif` | `gif` | `gif` | image (animated) | 32 MiB |
| `.html`, `.htm` | `html` | `html` | literal source (never rendered — §5.4) | Server text limit, up to the 8 MiB preview limit |
| `.json` | `json` | `json` | report viewer | 8 MiB |
| `.geo` | `script` | `geo` | read-only script view | 1 MiB |
| `.rhai` | `script` | `rhai` | read-only script view | 1 MiB |
| `.txt`, `.md` | `text` | `null` | capped text | 1 MiB |
| `.log` | `log` | `null` | capped text | 1 MiB |
| anything else | `other` | `null` | download only | – |

`unsupported` is reserved for descriptors of files that cannot be previewed safely
(over the inline cap or an unknown binary); directories use `kind: "dir"`.

`PreviewDescriptor` (see `specs/01` §8.4) is the only source of the preview URL, warnings
and parsed `meta`. The client never constructs a file URL itself.

## 5. Previewers

### 5.1 Mesh (`.glb`, `.obj`, `.stl`) — Three.js, bundled, offline

Controls: orbit / pan / zoom, **wireframe toggle**, **reset camera**, fit-to-view,
axes/grid toggle, background toggle (dark/light/checker), auto-rotate toggle.

Stats panel (computed client-side from the loaded geometry):

| Stat | Source |
| --- | --- |
| Triangles | geometry index/position count |
| Vertices | position attribute count |
| Bounding box min/max | `Box3` from the loaded object, in **metres** |
| Size (w × h × d) | box extent |
| Materials / meshes | scene traversal |

Notes:
- GeoMeshy is metres, Y up, front is +Z `[CAP script_api.preamble]`; the previewer uses
  the same convention so a rendered view matches GeoMeshy's renders.
- Load failures (corrupt file, unsupported extension, over cap) render an explicit error
  card with the reason and a download link — never a blank canvas.
- The previewer uses the local `three` bundle; it makes **no** network request.
- `.glb` is loaded with `GLTFLoader` (with a Draco-free default), `.obj` with `OBJLoader`,
  `.stl` with `STLLoader`.

### 5.2 Image (`.png`, `.jpg`, `.webp`, `.gif`)

Zoom/pan, fit, 1:1, pixel dimensions and file size, checkerboard background for
transparency, and a plain `<img>` for GIFs (plays natively). No server transformation.

### 5.3 Baseline vs candidate

- Pick two images (A = baseline, B = candidate). Default pairing heuristic: same file
  name in two different roots, else same stem in the same directory with different
  extensions, else manual pick.
- Modes: side-by-side, **flip/blink** (A↔B at a fixed interval, with pause), and
  overlay with an opacity slider.
- **"Run critic"** creates a `critic` job with the two paths as positionals, `--view`
  from a select (default `front`), and optional `--landmarks` JSON picker. `critic`
  "compares a reference PNG with a candidate PNG and reports geometric differences for
  one view"; it never generates geometry and always exits 0 `[CAP commands[critic]]`.
  The landmark picker enforces the **object** shape
  (`{"reference":{"chin":[0.5,0.9]},"candidate":{"chin":[0.5,0.91]}}` — smoke fixture;
  arrays are rejected by GeoMeshy with `landmarks must be objects`, exit 2,
  `[VF §11.3]`).
- Findings are rendered from the job's stdout JSON — the field names are **verified**
  (`[VF §11.3]`, `crates/geomeshy-validation/src/critic.rs:21-40,88-118`,
  `docs/cli-captures/landmarks-verification.txt`): `view`, `metrics` (`iou`,
  `missing_fraction`, `extra_fraction`), `landmarks` (`{name: distance}`), `issues[]`
  (`{severity, part, view, evidence, fix}`), `requires_visual_review`. The viewer may
  label only the verified constants (`iou_min 0.85`, `landmark_max 0.05`, foreground
  mask = luma ≥ 128, landmarks normalized 0..1 2D) `[VF §1]` and must render unknown
  JSON generically underneath.

### 5.4 HTML (GeoMeshy viewer) — source only

- Serve raw HTML as an attachment with `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and a CSP containing `sandbox` and `default-src 'none'`.
- Fetch HTML through the size-limited text endpoint and display it as literal source. Do not parse artifact markup or embed it in a frame.
- Use the separate local mesh preview for interactivity.

### 5.5 JSON — pass/fail report viewer

Renders only verified keys; everything else goes to a collapsible raw tree.

| Section | Keys |
| --- | --- |
| Verdict | `checks.<k>.{value, range, ok}` — pass/fail chips, failed checks first |
| Measurements | `triangles`, `size_m.{width,height,depth}`, `ground_y`, `parts`, `colors`, `open_edges`, `nonmanifold_edges`, `degenerate_tris` |
| Quality | `quality.schema` (warn when ≠ 2: `compare` rejects such reports `[VF §1]`), `quality.components.<name>.{triangles, bounds_m, size_m, connected_components, open_edges, nonmanifold_edges, degenerate_tris, fingerprint, smooth, metal, glow}` plus the conditionally-present `material`, `joint` and `animation_tracks` keys the workflow adds when the model declares materials or a rig (`workflow/lib.rs:110-134`) |
| Extras | `warnings[]`, `asset_exports`, `build_seconds`, `extra`, `objects` (only when present) |
| UV / bake reports | `ok`, `errors`, `coverage`, `texels_per_meter`, `stretch`, `gutter_texels`, `faces_below_a_texel`, `charts`, `warnings`, `texels_without_detail`, `hidden_removed` `[IDX]` |

Both captured reports (`[SMOKE]`, `[BAD]`) show that `warnings`, `objects` and `extra` are
absent when empty — the viewer must treat them as optional and must not show "missing"
errors for absent optional keys. `checks.height` renders as `value 1.0, range [0.8, 1.2],
ok true` `[SMOKE]` / `range [5.0, 6.0], ok false` `[BAD]`.

### 5.6 `.geo` / `.rhai` — read-only, with an explicit untrusted-script warning

- Read-only, syntax-highlighted, line-numbered view with copy and download. **The browser
  never executes the script.**
- Warning banner shown before any action that would run it:
  "Only run models and dependencies you trust. GeoMeshy's Rhai imports are not confined to the model directory. The control plane's static import checks are not a sandbox."
- Running requires an explicit confirmation that sets `confirm_untrusted: true`
  (`specs/07` §6); the confirmation names the file, its root and its origin (uploaded,
  LLM-drafted, or pre-existing).
- `.geo` files bypass the Rhai engine entirely (`declarative::run`), cannot import, and
  `load_high` returns `None` for them `[VF §2]` — the viewer states this for `.geo`.

## 6. Download and raw access

- `GET /api/files/raw?disposition=attachment` sets
  `Content-Disposition: attachment; filename="<basename>"` (basename only, so no
  traversal via the filename) plus `X-Content-Type-Options: nosniff`.
- `disposition=inline` is only honoured for the preview kinds in §4; anything else is
  forced to `attachment`.
- No range requests, no server-side conversion, no thumbnail generation (keeps the
  server read-only and dependency-free).

## 7. Acceptance criteria (browser and preview)

1. Adding a root outside the filesystem, a non-existent path, a nested path, or a
   protected path as writable is rejected with the documented code.
2. `GET /api/files/raw` for `..`-escapes, absolute paths, NUL bytes, and symlinks pointing
   outside all roots returns `403 path_outside_root` / `403 symlink_escape`; no bytes are
   returned.
3. A write, upload, mkdir or delete into a read-only, non-protected root returns
   `403 root_not_writable`; into the protected clone returns `403 protected_path`.
4. The consolidated browser returns entries from at least two roots, each tagged with
   `root_id` and `tool_id`, and every documented filter changes the result set.
5. A `.glb`, an `.obj` and an `.stl` each render with orbit, wireframe toggle, reset
   camera and a bounding-box/dimension readout; a corrupt file shows an error card.
6. A `.png` and a `.gif` preview; the baseline-vs-candidate view offers side-by-side and
   blink, and "Run critic" creates a `critic` job.
7. The `.html` preview shows literal source. Artifact tags do not become page elements.
8. The JSON viewer shows `checks.height` as pass for `[SMOKE]` and fail for `[BAD]`, warns
   when `quality.schema != 2`, and does not report absent optional keys as errors.
9. A `.rhai` preview shows the untrusted-script warning and cannot be executed without a
   confirmation that reaches the server as `confirm_untrusted: true`.
10. No previewer performs a network request other than the documented raw/preview fetch.
