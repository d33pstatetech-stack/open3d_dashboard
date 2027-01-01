# SDF world-building workflow

One field, four consumers. A world is authored once as a JSON SDF scene
graph and compiled to: (1) a WGSL raymarch snippet for realtime preview,
(2) a pure-TS evaluator for collision/placement probes
(per-point `groundHeight` probes only — no heightfield grid/endpoint),
(3) a mesh bake input (dual contouring -> glTF), (4) a splat bake input. SDF is the
**world/environment layer** — terrain, caves, architecture, repetition,
destruction, collision from the same function that renders. Hero
characters/props stay meshes (TRELLIS.2/UniRig); materials stay MapSynth;
scans stay Poly Haven. Research: `~/workspace/game-dev/sdf-world-building-research.md`
(Dec 31, 2026). Conflicts/bypasses: [CONFLICTS.md](../CONFLICTS.md) CNF-014..023.
World Labs Atlas is registered beside this path as the image-driven
alternative world source (slot, CNF-027) — see "Atlas alternative" below.

## Workflow stages

`GET /api/pipeline/world/workflow` returns this plan; the Pipeline page
renders it. Statuses are honest about the current machine.

| # | Stage | Tool | Status | In -> Out |
|---|---|---|---|---|
| 1 | Brief -> SDF scene graph (agent + skill bundle `phase-world-sdf`, `domain-world`, `symplect3d`, `shader-skills`) | sdf-world | slot (CNF-022) | brief -> `world-graph.json` |
| 2 | Realtime preview (three.js TSL raymarch: WGSL on WebGPU, GLSL fallback) | three-blocks-sdf / own snippet | slot (CNF-020/021) | graph -> WGSL snippet + browser preview |
| 3 | Collision / placement probes (JS evaluator) | sdf-world | ready | graph + probes -> distances, ground heights |
| 4 | Mesh bake (manifold dual contouring) | libfive-fidget (chisel = paid alt) | slot (CNF-023; chisel CNF-018) | graph -> `world.glb`, colliders, navmesh seed |
| 5 | Splat bake | mote | slot (CNF-016) | graph -> splat bricks (Spark viewer) |
| 6 | Hybrid dressing | trellis2 + mapsynth + Poly Haven | slot (CNF-009) | props placed via `groundHeight`, tileable PBR, CC0 dressing |
| 7 | QA pair + physics shot | symplect3d | slot (CNF-014) | Rust scene -> Beauty/Clay pair, cloth/whitewater/impact shot |
| 8 | Engine export | three.js/OpenGame, cesium-3dtiles | slot (CNF-019) | glb + snippet -> playable scene / 3D Tiles stream |

Brief-stage honesty: the skill bundle is **not installed** in
`.agents/skills` (`phase-world-sdf`, `domain-world`, `symplect3d`,
`shader-skills` are all missing there; registry entries disabled), so
brief authoring is a slot (CNF-022). Separately ready today: the graph
validator, evaluator, and WGSL codegen (stage 3 + the endpoint below).

`POST /api/pipeline/world/plan` with `{graph, probes?: [[x,y,z], ...]}`
validates the graph (400 + errors on failure; errors capped at 50 plus
a truncation note, `errors_truncated` flag) and returns the plan,
per-probe `{distance, ground_height}` (number|null; a non-finite
evaluator result becomes `null` + `distance_non_finite: true`),
`wgsl_bytes`, and a capped `wgsl_preview`. Probes are budgeted: max 32
and max `probes x node_count <= 8192`, truncated with explicit
`probes_requested`/`probes_evaluated`/`probes_truncated` fields; probe
coords must satisfy `|coord| <= 1e6`. The endpoint is on the 2MB JSON
body cap, not the 64MB upload cap. Pure computation: no network, no
file writes, generated WGSL is never executed server-side.

## Router

New phase `world`, new asset type `world`. World assets route
`world -> texture -> qa -> export` (manifest `phasesFor` and `routeJob`
agree). Tool declarations carry `status: ready|slot|watchlist|bypassed`
plus `url`/`conflict`; watchlist/bypassed are hard-filtered with an
explicit reason (a user pin still wins, with a warning); slot tools take
a score penalty so ready tools win ties. Every `RoutePick` carries
`status`/`conflict` for the top pick and `runner_up_status`/
`runner_up_conflict` for the fallback, and a slot top pick always adds
a warning; the Pipeline page renders the status/conflict chips and
warnings. The decision layer's mesh_gen options exclude
slot/watchlist/bypassed tools (ready only). Paid tools (Chisel, Womp,
Unbound Loop, MagicaCSG, Substance Modeler, Atlas) carry `paid: true` —
`cost_usd` stays the honest per-use estimate (0: license/subscription,
no per-use charge) and `paid` is hard-filtered under
`spend_cap_usd: 0`, so a zero-spend job never routes to a paid tool.

| Phase / asset | Pick | Why |
|---|---|---|
| world (any) / mesh_gen (world) | sdf-world | scene graph is the source of truth |
| qa (world) | symplect3d (slot, warned) | deterministic Beauty/Clay QA pairs |
| qa (environment) | threejs / gltf-transform (ready) | symplect3d boost is world-only |
| concept (hero building/environment) | geomeshy | sdf-world has no concept phase |
| cleanup (world) | libfive-fidget | manifold dual-contouring bake |
| texture (world) | mapsynth | tileable PBR on the bake |
| world (never) | pocket-factory | closed/unreleased — watchlist, hard-filtered |
| mesh_gen (never here) | magicacsg, substance-modeler | Windows-only / paid-export — bypassed |

Cataloged editors/tools (honest status in registry): mote (slot),
MagicaCSG (bypassed: Win64, free Demo noncommercial with **no mesh
export**, export is Patreon Beta), Chisel (slot: paid GPL Blender add-on,
$35/$60/$160, Blender 4.5–5.2, GPL source dispute unresolved),
libfive/Fidget (slot, MPL), three-blocks SDF (slot, **PolyForm
Noncommercial** npm packages — not MIT), Cesium 3D Tiles (slot, splat
LOD shipped 2026-04-27, 3D Tiles 2.0 not ratified), Shadertoy/Inigo
Quilez (concept reference), Isoform (slot, MIT per listing, MCP+CLI,
glTF/STL/Shadertoy export), Womp (slot, proprietary, free Starter /
Pro $9.99/mo annual, GLB/USD/FBX), Unbound Loop (slot, proprietary,
60 free credits, GLB), Substance 3D Modeler (bypassed, proprietary
Adobe, Windows-only).

## Atlas alternative (image-driven world source, slot — CNF-027)

World Labs Atlas (atlas.worldlabs.ai, full release Nov 12, 2026;
successor to Marble — Marble API discontinued Jan 8, 2027, no migration
of accounts/worlds/credits) is the photo-grounded counterpart to the SDF
graph: where SDF invents an editable field, Atlas reconstructs a splat
world from posed images. Registered as a `world`-phase router slot
(`paid: true`, CNF-027); the SDF graph stays the ready pick, a pin is
honored with the slot warning, and `spend_cap_usd: 0` hard-filters it.

Intended path once Jerry wires his key:
`brief/reference images -> pose + generate views (Viewfinder/Chisel,
images2PosedRGBD, atlasGenerate/atlasChisel) -> Atlas draft splat
(posedImages2Splats, refine:false) -> Spark preview -> refined splat
only on approval -> splats2Mesh textured GLB + optional box colliders
-> hybrid dressing / QA / export` (stages 6-8 above consume the GLB the
same way they consume the SDF bake). Camera-path video/images are also
Atlas outputs. Spark is World Labs' own OSS splat renderer and already
the dashboard viewer, so SPZ/PLY preview needs no new code.

Credit guidance (1,000 credits = $1 pay-as-you-go; docs checked
2027-01-01): **draft first** — draft splat 500cr ($0.50, 2-32 frames,
~30s) to judge composition/coverage, refined 5,000cr ($5, 2-512 frames,
~15-25min) only for a keeper, mesh export 500cr, Frameboy 500cr/min;
view-generation/posing tasks are per-image/per-frame rate-card costs, so
estimate the whole chain before confirming. Failed runs are free.
Expiry conflict: billing docs say purchased credits never expire, the
ToS says one year — plan on the shorter limit (CNF-027).

Gating (registration only today): `ATLAS_API_KEY` slot in Settings ->
API keys & tokens (write-only, empty; presence = configured, never
verified — no live probe, it would call Jerry's account), key
host-bound to `api.atlas.worldlabs.ai` in code, and
`assertAtlasRunAllowed` in `server/src/pipeline/atlas.ts` refuses any
future run without the key AND explicit per-run `confirm_spend` (the
pipeline stage gate pattern; no standing budget). No Atlas client,
sign-in, or API call exists in the dashboard. Other surfaces, all
disabled/not installed: hosted MCP `https://api.atlas.worldlabs.ai/mcp`
(sign-in based, no API key — registry entry disabled by default), CLI
`@worldlabsai/cli` (Node 22+, key at its private prompt), agent skills
`atlas-splats`/`worldlabs-cli` (worldlabsai/skills, not installed).
REST base `https://api.atlas.worldlabs.ai/api/v2`, six async tasks
(atlasTextToImage, images2PosedRGBD, atlasGenerate, atlasChisel,
posedImages2Splats, splats2Mesh; poll / `:wait` / webhook).

Limits: splat artifacts on sky/foliage/thin structures/windows; the
mesh covers camera-visible geometry only and unseen areas are invented;
output is not editable source and not deterministic. Use Atlas for
likeness/photo-grounded environments, SDF for editable structure,
collision truth, and repetition.

## Scene-graph schema

```json
{
  "version": 1,
  "name": "ruined colonnade",
  "materials": [{ "id": "stone", "albedo": [0.7, 0.65, 0.6], "roughness": 0.9 }],
  "root": { "kind": "op", "op": "union", "children": [
    { "kind": "primitive", "shape": "plane",
      "params": { "normal": [0, 1, 0], "offset": 0 }, "material": "stone" },
    { "kind": "repeat", "spacing": [6, 0, 0], "child":
      { "kind": "primitive", "shape": "capsule",
        "params": { "a": [0, 0, 0], "b": [0, 5, 0], "radius": 0.5 }, "material": "stone" } },
    { "kind": "primitive", "shape": "box", "params": { "half_extents": [3, 0.5, 2] },
      "transform": { "translate": [0, 5.5, 0] }, "material": "stone" }
  ] }
}
```

- Primitives: `sphere {radius}`, `box {half_extents}`, `torus
  {major_radius, minor_radius}`, `plane {normal, offset}`, `capsule
  {a, b, radius}`. Optional `transform {translate, scale}` (uniform
  scale only — non-uniform scale breaks the distance guarantee) and
  `material` (must reference `materials[].id`).
- Ops: `union` (min), `subtract` (max(d, -d2)...), `intersect` (max),
  `smin` (polynomial smooth-min, requires `k > 0`).
- `repeat {spacing, child}`: domain repetition; spacing 0 = no repeat
  on that axis. Note lopsided shapes need neighbor-cell checks the
  simple fold does not do — keep repeated shapes inside their cell.
- Validator caps: 512 nodes, depth 32, finite numbers
  (1e-6 <= |x| <= 1e6, or exactly 0 — nonzero magnitudes below 1e-6 are
  rejected so WGSL f32 codegen cannot underflow), identifier pattern
  for material ids, material references always checked (even when
  `materials` is omitted), and key allowlists at top level / material /
  node / transform / params (unknown keys rejected, summarized to one
  error however many there are). Collected errors cap at 50 + a
  truncation note. Graph name/material ids are never emitted into WGSL.

Evaluator: `evalSdf(graph, [x,y,z])` signed distance (+ outside);
`groundHeight(graph, x, z)` highest surface crossing (scan + bisection,
null on miss). Default scan range y in [-100, 100] at 0.5-unit
resolution (400 steps): features thinner than ~0.5 units vertically
can be missed, surfaces outside [-100, 100] are never reported, and
starting inside geometry returns null. Per-point probe only — there
is no heightfield grid/endpoint. Codegen: `generateWgsl(graph)` emits `sdSphere/sdBox/
sdTorus/sdPlane/sdCapsule`, `opSmin`, `opRepeat`, `sdfWorld`,
`sdfNormal`, `raymarchWorld` (128 steps, 0.9 step damping because
smin/repeat can overestimate distance).

## Registry additions (skills & MCP, all disabled by default)

Skills: symplect3d (MIT, installed locally), gokayfem/shader-skills
(MIT, 275 GLSL fns, `npx skills add gokayfem/shader-skills`),
gokayfem/glsl-studies (MIT corpus), cesartevisual/threejs-skills (MIT),
wolffe/three.js-skills (MIT watchlist, WebGPU/TSL only),
cazala/webgpu-skill (license unverified, watchlist).
MCPs: DmitriyGolub/threejs-devtools-mcp (MIT, needs browser tab),
gaopengbin/cesium-mcp (MIT, telemetry ON by default —
`CESIUM_TELEMETRY_DISABLED=1`, ion token for ion assets),
wilsonchenghy/ShaderToy-MCP (license unverified, `SHADERTOY_APP_KEY`,
possibly stale), vidimus/mcp-sdf (MIT, Fidget SDF+TPMS, deno/Docker),
Hekxagonal/barro (license unverified, Rust, v0.1.0),
varnholt/isoform (MIT per listing), RobertCoop/openscad-mcp (MIT,
`uvx openscad-mcp`, needs local OpenSCAD).
Atlas hosted MCP (sign-in based, no API key) is registered disabled
under the `atlas` tool id (CNF-027); World Labs skills
(`atlas-splats`, `worldlabs-cli`) are noted on its Tech Stack card, not
installed.
Omitted: CesiumGS/cesium-ai-integrations — deprecated upstream (CNF-019).
Shadertoy/Inigo Quilez is a tool-registry reference entry, not a
skill/MCP registry entry (no installable repo shape).

## Honest limits

- Per-pixel raymarching is GPU-heavy; mobile/low-end needs resolution
  scaling, step caps, or the mesh bake.
- No native UVs/textures: triplanar or baked maps; fine detail costs steps.
- Animation/rigging is not SDF's job; characters stay meshes.
- Exact likeness of a real place/object: capture (splats/photogrammetry)
  wins; SDF invents.
- Non-Lipschitz ops (twist, bend, noise displacement — not in the schema
  yet) need step damping or artifacts appear.
- symplect3d is offline CPU (minutes/frame), not a realtime world layer;
  mote is MIT but feature-incomplete; Pocket Factory is closed. Build on
  the technique, not on either product.
- The WGSL preview is generated and unit-tested as a string; it has not
  been compiled in a browser on this VM (CNF-020).

## Desktop verification checklist (Jerry's A770 box)

- [ ] `cargo build --release` symplect3d v0.4.0; set `SYMPLECT3D_BIN`;
      Actions detail reports "binary detected" but `configured` stays
      false (status-only, CNF-014); time one Beauty/Clay pair.
- [ ] Install/author the brief skill bundle in `.agents/skills`
      (`phase-world-sdf`, `domain-world`, `symplect3d`, `shader-skills`)
      to clear CNF-022.
- [ ] Open Pipeline page: World workflow panel renders stages + chips;
      route a `world` asset, confirm sdf-world/mapsynth picks and the
      symplect3d qa pick shows slot chip + warning.
- [ ] Compile `generateWgsl` output in a WebGPU page (Chrome/Edge) and a
      WebGL2/TSL fallback; screenshot the colonnade example; check fps.
- [ ] Try mote in Chrome/Edge 157+; record VRAM/fps on the A770.
- [ ] Record Blender version; decide Chisel purchase only after the GPL
      source dispute resolves; dry-run dual-contouring bake to glTF.
- [ ] Install one SDF MCP (isoform or mcp-sdf) project-local; verify
      license text in the installed package before enabling.
- [ ] Cesium: decide if ion account/token is wanted; set
      `CESIUM_TELEMETRY_DISABLED=1` before any cesium-mcp run.
- [ ] Atlas (only when Jerry says so): add his project `ATLAS_API_KEY`
      in Settings, confirm the credit balance/expiry in his account
      (CNF-027), then wire execution behind `assertAtlasRunAllowed`
      and smoke ONE draft splat (500cr) with per-run spend confirmation
      before any refined run.
