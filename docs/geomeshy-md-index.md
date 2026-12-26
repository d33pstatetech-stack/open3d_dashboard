# GeoMeshy Markdown index (TL;DR reference)

Produced by the read-only `doc-indexer` subagent against the local GeoMeshy clone at
commit `e8dbc00cc58ccf3a44dd7138e48ce168caa5fc31`, then written by the orchestrator.

Scope: every `.md` file in the GeoMeshy repository — **24 files, 3,424 lines**, all read
in full (`docs/mesh-modifiers.md` is 1,519 lines and was read in 6 sections). `llms.txt`
(59 lines) was read for cross-reference but is not a `.md` file.

Source wins over prose. Every claim below is marked corroborated (read from
`crates/**`, `Cargo.toml`) or `unverified`. Machine-readable parameters live in
`docs/geomeshy-capabilities.json`; the authoritative contract summary is
`docs/verified-geomeshy-facts.md`.

Applicability tags: `core-cli`, `geo-lang`, `rhai-scripting`, `mcp`, `render`, `bake`,
`experiments-python`, `repo-meta`.

## Files indexed

| # | Path | Lines | Tags |
|---|---|---|---|
| 1 | `README.md` | 215 | core-cli, geo-lang, rhai-scripting, render, bake, repo-meta |
| 2 | `AGENTS.md` | 85 | core-cli, geo-lang, rhai-scripting, mcp, repo-meta |
| 3 | `CLAUDE.md` | 3 | core-cli, repo-meta |
| 4 | `METHOD.md` | 121 | rhai-scripting, core-cli |
| 5 | `ROADMAP.md` | 19 | repo-meta |
| 6 | `SKILL.md` | 166 | core-cli, geo-lang, rhai-scripting, bake, mcp |
| 7 | `.github/copilot-instructions.md` | 3 | core-cli, repo-meta |
| 8 | `docs/agent-pipeline.md` | 78 | core-cli, mcp, render, bake |
| 9 | `docs/agent-tools.md` | 173 | core-cli, mcp, rhai-scripting, bake, experiments-python |
| 10 | `docs/dark-fantasy-rpg.md` | 29 | render, core-cli, rhai-scripting |
| 11 | `docs/game-assets.md` | 97 | rhai-scripting, core-cli, render, bake |
| 12 | `docs/geo-language.md` | 67 | geo-lang, core-cli |
| 13 | `docs/mesh-modifiers.md` | 1519 | rhai-scripting, core-cli, render, bake |
| 14 | `docs/scene.md` | 54 | render, rhai-scripting |
| 15 | `docs/skeleton-graph.md` | 87 | rhai-scripting |
| 16 | `docs/texture-baking.md` | 163 | bake, core-cli, rhai-scripting |
| 17 | `docs/toon-advanced.md` | 35 | render, core-cli |
| 18 | `docs/tool-discovery.md` | 93 | core-cli, mcp, rhai-scripting, experiments-python |
| 19 | `benchmarks/crab-comparison.md` | 40 | repo-meta, experiments-python |
| 20 | `benchmarks/migration.md` | 113 | repo-meta, geo-lang, rhai-scripting |
| 21 | `benchmarks/token-count.md` | 37 | repo-meta |
| 22 | `benchmarks/forma/README.md` | 61 | repo-meta |
| 23 | `experiments/neural-lab/README.md` | 107 | experiments-python |
| 24 | `experiments/sf3d-cpu/README.md` | 59 | experiments-python |

## Per-file entries

### `README.md` (215)
TL;DR: marketing and navigation entry point — "3D models as code", a Blender-vs-GeoMeshy timing table, gallery, quick start, CLI synopsis, `.geo` vs `.rhai` orientation.
Features: `build`/`render`/`showcase`/`beauty`/`eval`/`run`/`compare`/`critic`/`look`/`photo`/`turntable`/`vary`/`uv`/`bake`/`api`/`tools`/`mcp`; `--out DIR`; `cargo install --path crates/geomeshy-cli`; `cargo test --locked --workspace`; imported-module naming caveat.
Parameters: `--out DIR` (default: model parent dir + `/out`); `--view 25,-6`; `--style toon-advanced`; `--size 800x1000`; `--yaw -26`; `--pitch -20`; benchmark values 6.8 s / 1.1 s, 51.8 s / 17.4 s, 960×720, 48 samples, 18,536 triangles; gallery triangle counts 28,542 / 59,220 / 24,413 / 44,922 / 36,724 / 96,754; castle "3,600 parts". Types/defaults otherwise not stated.
Tags: core-cli, geo-lang, rhai-scripting, render, bake, repo-meta.

### `AGENTS.md` (85)
TL;DR: authoritative agent routing and contributor rules — tool discovery first, exact command forms, CLI gotchas, model-file contract, crate map, test/CI rules, doc-trust warnings.
Features: `cargo fetch/build/run --locked -p geomeshy-cli --bin geomeshy`; `tools --query`; full subcommand list including `skin` and `run <dir> init|candidate|accept|reject|status|finish|studio`; MCP read-only default; MSRV 1.80.
Parameters: `--min-triangle-ratio` 0.6; limits 900 s / 300 s / 180 s; Rhai 256 call levels; valid `EXPECT` keys; `.geo` shape list and `expect height min..max`; metadata consts and optional hooks; discovery caps 6 categories / 24 matches; accumulating flags; `-o` == `--out`; last occurrence wins for repeated single-value flags.
Tags: core-cli, geo-lang, rhai-scripting, mcp, repo-meta.

### `CLAUDE.md` (3)
TL;DR: pointer to `AGENTS.md` + `docs/tool-discovery.md`; search `geomeshy tools --query` or MCP `discover_tools` before modelling; do not assume experimental branches or Rust-only APIs exist in Rhai.
Parameters: none stated. Tags: core-cli, repo-meta.

### `METHOD.md` (121)
TL;DR: why the plan → build → look → measure → critique → fix loop works; fixed views and scales, `EXPECT` ranges, iteration files that import the previous one, organic-shape and scenery guidance.
Features: `sheet()` fixed views with ruler; `render(..., sun=...)` for scenery; `check.report()`; `check.penetration(clothes, body)`; `import "iter_NN" as base;`; `mirror_x`, `mirror_scene`, `smooth(k=...)`, `shell`, `paint_where`; seeded worlds.
Parameters: 7.5-head canon landmarks (chin 6.5, nipples 5.5, navel 4.6, crotch 3.75); palette 4–8 named colors; `EXPECT` example `{"height": (1.70, 1.85)}`; seed concept (value not stated).
Tags: rhai-scripting, core-cli.

### `ROADMAP.md` (19)
TL;DR: stage table (0 Rust migration … 5 studio/agent integration) with what is in-branch versus unverified; explicitly disclaims feature completeness.
Features: versioned reports + scoped comparisons; persistent candidate/accept/reject runs; mask IoU + landmark critic; PBR GLB, rigid hierarchy, pivot animations, authored LOD/collision, automatic UVs, colour/AO/normal baking, hidden-face removal; static run inspector, local MCP.
Parameters: none stated. Tags: repo-meta.

### `SKILL.md` (166)
TL;DR: model-writing and visual-review checklist — workflow selection, mesh-vs-normal-map-vs-colour decision, `.geo` shape, setup, review loop, API-by-form table, full scenes via `const SCENE`, structured runs and MCP, rules.
Features: `geomeshy bake … --remove-hidden` then `geomeshy beauty out/model_baked.glb`; read `<name>_bake.json` (`uv.ok`, `texels_without_detail`, `warnings`); `compare … --allow-change claw`; `camera_fit`, `on_ground`; `geomeshy run` + Studio; `geomeshy mcp --workspace <dir>`.
Parameters: `EXPECT = #{ height: [0.4, 0.6] }`; `.geo` part-line grammar with 3 Euler degrees and `metal|smooth|glow`; "a bump under about two pixels at the game camera is not mesh"; `--out`; `--offline`; named modifiers (twist, taper, bend, mirror_at, align, place_on, patterns, select_facing, subdivide, extrude_facing, solidify). Most types/defaults not stated.
Tags: core-cli, geo-lang, rhai-scripting, bake, mcp.

### `.github/copilot-instructions.md` (3)
TL;DR: pointer to `AGENTS.md` and `docs/tool-discovery.md`; prefer native engines/examples; report unexecuted checks. Parameters: none. Tags: core-cli, repo-meta.

### `docs/agent-pipeline.md` (78)
TL;DR: local build and review, guarded `run` revisions, `critic` reference diagnostics, game-asset export scope, MCP launch and safety notes, verification commands.
Features: `run <dir> init|candidate|status|studio|accept|finish`; `--change` / `--remove`; `runs/robot/studio.html`; `critic reference.png candidate.png --view front`; `mcp --workspace <abs path>`; `--allow-build`; `skin` for skeletal export; `bake` for UVs/textures.
Parameters: `--change`, `--remove`, `--view`, `--allow-build`, `--workspace`, `--offline`; landmark JSON "normalized point distances" (type/default not stated).
Tags: core-cli, mcp, render, bake.

### `docs/agent-tools.md` (173)
TL;DR: crate map, CLI/MCP tables (including the MCP tool/argument/access table), retro-RPG pointer, grouped Rhai tool map, dated branch/capability snapshot, delivery-report checklist, trailing function-name lists.
Features: per-command usage rows; guarded-run example; MCP `initialize` → `tools/list` → advertised schemas; all file arguments workspace-relative without `..`; `render --preset dark-fantasy --pixel-scale 3`.
Parameters: MCP tool args (`query`, `run`, `revision`, `model`, `out`, `size`, `remove_hidden`, `ao_in_color`, `changes`, `removals`, `accept`, `evidence`, `plan`); CLI `--out`, `--view`, `--png`, `--allow-change`, `--allow-removal`, `--landmarks`, `--change`, `--remove`, `--remove-hidden`, `--focus`, `--allow-build`; reviewed commit `39d1135` dated 2026-12-09; PR #4 → `experiments/sculpt-runtime`.
Tags: core-cli, mcp, rhai-scripting, bake, experiments-python.

### `docs/dark-fantasy-rpg.md` (29)
TL;DR: native Rust/Rhai retro-isometric workflow (stone/basalt/lava kit, knight with rigid pivot tracks) plus the five-panel native `showcase`; states the README hero image is an external prototype, not a native render.
Features: multi-model `build --out out/dark_fantasy`; `render --preset dark-fantasy --pixel-scale 3`; `showcase <actor> <scene> -o …`; inspect the standalone GLB for animation.
Parameters: preset camera 45° yaw / 35.264° elevation, orthographic, violet background, toon shading, world-space sun, native 320×272 raster for 960×816 output; pixel scale 1–8 with exactly divisible dimensions; no antialiasing before nearest-neighbour expansion; rigid tracks "Idle" and "Walk".
Tags: render, core-cli, rhai-scripting.

### `docs/game-assets.md` (97)
TL;DR: asset-kit guide (objects with named materials, bevels, ray-cast AO, one GLB node per object / primitive per material), the look → photo → turntable → vary → build → bake loop, Blender-to-kit mapping.
Features: `object`, `o.box/lathe/tube/plate/grid/blob/mirror/add/cut/remove_hidden/place/finish`, `o.mesh`; `vary("name", default)` knobs; `fn data()`; `geomeshy uv` / `bake` / `beauty`; MCP `preview_model` inline source.
Parameters: `--set NAME=A,B,C` and `NAME=LOW..HIGH`, `--count 12`, max 48 combinations; `finish(#{ ao: 0.7, ao_distance: 1.0, ground: 0 })`, `#{ sharp_angle: 38 }`, `#{ bevel: 0.04, jitter: 0.01 }`, `#{ segs }`, `#{ smooth, triangles }`; `mesh.decimate_qem(n)`; `perlin3(p)`, `voronoi3(p)` (`d1`, `d2`, `cell`); rotation order "applied Z, X, Y"; sRGB colours; `<name>.data.json`.
Tags: rhai-scripting, core-cli, render, bake.

### `docs/geo-language.md` (67)
TL;DR: full `.geo` reference — declarations, shape/dimension table, placement/rotation/modifier rules, validation limits, and scope (no expressions, loops, imports, rigs, LODs, booleans).
Features: `model "title"`, `style`, `expect height min..max`, part lines, `mirror source new_name x`, `//` comments; both formats accepted by `build`, `render`, `beauty`, `run candidate`.
Parameters: shapes `box`(3), `roundbox`(w,h,d,radius), `sphere`(r,segments,rings), `cylinder`(r,h,segments), `cone`(r,h,segments), `capsule`(r,total height,segments,hemisphere rings), `torus`(major r, tube r, segments, tube sides); colour `#RRGGBB` (/255); tessellation 3–512; roundbox radius ≤ half the smallest dimension; capsule height ≥ 2×radius; torus major > tube radius; 3 bevel segments per arc; optional `rx ry rz` degrees (X, then Y, then Z; translation after rotation); modifiers `metal|smooth|glow`; **doc says `style studio|toon`, source also accepts `toon-advanced`** (see discrepancy 1).
Tags: geo-lang, core-cli.

### `docs/mesh-modifiers.md` (1519)
TL;DR: the full native geometry-operator reference — modifiers, topology, sculpting, implicit anatomy, sweeps, spatial queries, remeshing, deformation fields, rigging/skinning, animation/IK, CSG, cloth, strands, craniofacial V2–V5, multiview/contour fitting, level-zero base mesh, primary face cage, topographic face/body V1–V3 — each with contracts, limits and build commands.
Features: modifiers, boundary bridging, QEM, weld, adaptive bridge, quad recovery, sweeps, `fill_boundary`; BVH and projection family; edge remesh passes and `isotropic_remesh`; lattice/RBF/geodesic-grab/Laplacian/spine fields; rig/pose/skin + `geomeshy skin` + `build_animations()`; animation clips and IK (two-bone, CCD, FABRIK), `limit_hinge`; `solid_index`, `sdf::volume_grid`, sampled mesh CSG; cloth draping; guide-based strands; `coons_patch`/`patch_network`; craniofacial surfaces and editing; refinement engine, masks, adaptive/normal/multiscale polish, repair patch, diagnostics; mesh repair engine; artistic refinement; mathematical face V2; `anatomical_face_v3/v4/v5`; multiview and contour fitting; curvature tools and `build_base_mesh`; `primary_face_cage`; topographic face/body V1–V3; browser annotators `tools/facial-reference-annotator.html`, `tools/facial-silhouette-annotator.html`.
Parameters (as documented, with the corroborated subset): patterns ≤256 copies and 2M vertices/faces; subdivision 1..4; `decimate_qem` ≤250k triangles / 500k vertices, 128 rounds; `bridge_adaptive` 1024 vertices/ring, 500k DP cells; `recover_quads(max_angle 0..60, quality 0..1)`; `fill_boundary` loops ≤512 vertices; BVH leaf 8, ≤500k triangles / 1M vertices; `surface_correspondence` Rhai output ≤50k source vertices; projection source ≤200k vertices / 400k triangles; split/collapse/flip ≤250k elements, feature angle 0..180; `isotropic_remesh` iterations 1..8, 250k ceiling, defaults `target_length 0.05, iterations 3, feature_angle 45, relax_strength 0.5, reproject true`; `tangential_relax` 1..16; geodesic/curvature 250k cap, Rhai ≤50k vertices; lattice 2..32 per axis; RBF 1..64 controls; `laplacian_deform` 1..128; rig ≤256 bones; `bind_distance` power 1..8; `smooth_weights` 1..16; `bind_geodesic` ≤2M vertex-bone/face-bone products; `animation_clip` duration 0.0001..3600 s, 1024 keys, modes `linear`/`step`; `ik_ccd` 1..128 iterations, ≤64 joints; `build_animations()` ≤32 clips; `sdf::volume_grid` ≤2M samples, 500k triangle cap; volume ops `#{res:0.025, color:0xaaaaaa, max_triangles:250000}`, `mesh_union_many` ≤16 solids; cloth defaults `dt=1/60, steps=30, iterations=6, gravity=[0,-9.81,0], damping=0.04, stretch=0.95, bend=0.15, clearance=0.005`, caps 50k vertices / 100k triangles / 240 steps / 32 iterations; strands `width=0.04, depth=0.015, tip_scale=0.08, samples=12, sides=6, twist_deg=0`, bundle `count=12, spread=0.05, tip_spread=0.15, seed=0, max_triangles=100000`, bundle limits 512 strands / 250k triangles; `facial_surface` `jaw/cheek/brow/nose 0..1.5`, `eye_open/mouth_open 0.05..1`, `segments 32..128` (multiple of 32), `rows 16..64` (multiple of 16); refinement `strength=0.45 (0..0.8)`, `iterations=6 (1..64)`, `feature_angle=75`, `protect_layers=true`, `range_sigma=0.45`, `spike_threshold=0.005 m`, `max_displacement=0`, `compensation=1.04`; `normal_polish` sigma 1..90°, passes 1..16; `multiscale_polish` levels 1..128 (max 8), gains 0/1/2; `repair_patch` 1..256 steps, screening 0..10; `surface_deviation` 1..50k samples/direction; `self_intersections` ≤200k faces, 10M broad-phase, ≤50k returned pairs; `fill_small_holes` `max_perimeter=0.1 m, max_vertices=64, planarity=0.001 m, max_holes=8, contact_tolerance=1e-9 m, color=0xcccccc`; `subdivide_detail` ≤250k triangles, `sculpt_sharpen` gain 0..2, `sculpt_layer` gain 0..1; V2 `mathematical=false`, `skull_exponent 2.4 (2..3)`, `jaw_exponent 3.6 (2..4.5)`, `plane_strength 0.35 (0..0.8)`, `eye_gap_ratio 1.0 (0.8..1.4)`, `eye_scale 1.12 (0.95..1.25)`, `eye_tilt_deg 6 (-10..12)`, `mouth_width_ratio 0.36 (0.30..0.42)`; V3 `height 0.28 m (0.10..0.50)`, `width 0.202 m (0.60..0.84×height)`, `depth 0.224 m (0.62..0.94×height)`, `jaw/cheek/brow/nose/lip 1.0 (0.65..1.35)`, `eye_open 0.65 (0.35..1)`, `eye_gap_ratio 1.0 (0.85..1.15)`, `eye_tilt_deg 6 (-5..12)`, `ears true`, `res 0.0032 m (0.008..0.04×height)`, `max_triangles 200000 (1000..500000)`; V4 `res/height ≤ 0.014`, 10240 triangles reserved for globes, polish passes 0..4, `implicit_surface_polish` passes 1..8, strength 0..0.5; V5 `nasal_width 1.0 (0.8..1.2)`, `nasal_tip 0.9 (0.65..1.25)`, `nostril_radius 0.017 (0.014..0.022×height)`, `lip_width 1.0 (0.8..1.2)`, `lip_fullness 0.8 (0.5..1.25)`, `philtrum 0.75 (0..1)`, `jaw_plane 0.55 (0..1)`, `cheek_plane 0.45 (0..1)`, `muscle_definition 0.40 (0..1)`, `nostrils true`, 25 landmarks, 13 fitted parameters, passes 1..12, ≤26 evaluations/pass, presets `neutral, angular, anime, soft, heroic, elder`; multiview camera fields `yaw/pitch/roll/scale/cx/cy/pivot (default [0,0.14,0])/distance`, 2..8 views, config `passes 1..16 (8)`, `huber 0.001..0.25 (0.025)`, `regularization 0..0.1 (0.0001)`; contour fitting `calibrate_facial_camera` 3..25 anchors, raster 16..64, `depth_samples 24..96`, `fit_facial_contours` 2..4 views, weight 0.001..100, config `passes 1..6 (3)`, `silhouette_weight 0.01..100 (1)`, `landmark_weight 0..100 (2)`, `regularization 0..1 (0.005)`, `sample_budget 1..30000000 (8000000)`; `build_base_mesh` `target_triangles 2000`, `max_sample_error 0.035`, `max_rms_error 0.012`, `max_bounds_error 0.02`, `max_anchor_error 0.02`, `min_quality 0.005`, `samples 4096/direction`, `polish_passes 2`, `anchors []`, tolerances (0, 0.25], target 4..250000, samples 128..50000, polish 0..4, anchors ≤64; `primary_face_cage` 24 bands × 40 columns, 962 vertices, 1920 triangles; `topographic_face_study` 274 vertices / 544 triangles / 816 edges; `topographic_human_body` height 1.2..2.4 m, build 0.85..1.15, 866 vertices / 1728 triangles, 2000 cap; `_v2` `height 1.8`, `build 1.0 (0.85..1.15)`, `definition 0.7 (0..1)`, `smooth false`, 970 vertices / 1936 triangles, 17 landmarks; junction continuity `landmark_distance_mask` 1..64 centres, `constrained_joint_fairing` `normal_fraction 0..1 (0.65)`, `rest_screen 0..2 (0.12)`, `guard_contacts true`, `contact_tolerance 0..0.01 (1e-9)`, ≤16 iterations (8 + 20k faces with guard), V3 `intensity 0..1`, 28 mm cumulative displacement at 1.8 m.
Source-corroborated subset: pattern 256/2M (`mesh/modifiers.rs:208-214`); cloth defaults and 50k/100k/240/32 caps (`mesh/cloth.rs:18-19,41,103-106`); refinement defaults (`mesh/refine.rs:54-56,67-74`); `fill_small_holes` defaults (`mesh/repair/contact.rs:92`); `self_intersections` 200k / 10M / 1..50k (`contact.rs:52-54,68`); rig ≤256 bones (`mesh/rig.rs:46-48`); `animation_clip` duration and 1024 keys (`mesh/rig/animation.rs:18-19,36`); `ik_ccd` 1..128 (`animation.rs:134-135`); strand and bundle defaults/limits (`curves/strand.rs:83,147-155`); `decimate_qem` 250k/500k/128 (`mesh/remesh.rs:176-177,198`); BVH leaf 8 and 500k/1M (`mesh/spatial.rs:6-7,171`); `mesh_union_many` 1..16 (`sdf/volume.rs:137-138`); volume `MeshOptions` (`volume.rs:27,33`); Rhai 50k output caps (`api.rs:811,817,1690`); `skeleton_graph` skin budgets (`skeleton/skin.rs:13-16,34-49,118,229-244,260-265`); every sampled function name exists in `api.rs`/`asset.rs`.
Tags: rhai-scripting, core-cli, render, bake.

### `docs/scene.md` (54)
TL;DR: `const SCENE` reference for `geomeshy beauty` — camera recovered from a picture with `camera_fit`, ground painting layers, scatter, per-part materials, lights, post-processing, supersampling.
Features: `CAM = camera_fit([[x,y,z,px,py],…], [w,h])`; `on_ground(CAM, [[px,py],…])`; `CAM.error`; fields `size`, `camera` (+`frame`), `ground`, `scatter`, `materials`, `ink`, `sky`, `lights`, `post`, `supersample`; ground layer shapes `noise/rect/paths/ellipses/poly/ring/spots`.
Parameters: metres, Y up, ground points `[x, z]`, colours `"#rrggbb"` or linear `[r,g,b]`; `supersample` default 2; layer options `color, alpha, soft, grow, wobble: [[amount, cell], …], seed, lift, within, zone, zones`; `scatter` kinds `"grass"|"pebbles"|"flowers"` with `size: [min,max]`; light kinds `"sun"|"spot"|"point"`; `post` keys `exposure, ao, ao_radius, shadow, edges, glow, contrast, saturation, vignette`; `--device gpu|cpu` default `cpu`. **The field table is consumed by vendored JavaScript (`crates/geomeshy-render/web/scene.js` via `beauty.rs:16-17,99-101`) and was not verified in this pass.**
Tags: render, rhai-scripting.

### `docs/skeleton-graph.md` (87)
TL;DR: curves, profiles, sweeps/loft and the anatomy-agnostic skeleton graph (`build()` limb sweeps, `skin_wrap` implicit skin, `skin_field`) with validation and explicit limits.
Features: `bezier_curve`, `catmull_rom`, `bspline`, `resample_curve`, `curve_length`; `ellipse_profile`, `superellipse_profile`, `rect_profile`, `profile`, `p.resample`, `p.lerp`; `sweep_profile`, `sweep_profile_open`, `loft`; `skeleton_graph()` with `node/edge/chain/mirror_x/build`; `g.skin_wrap`, `g.skin_field`; `.decimate_qem(2000)`.
Parameters: `g.node(name, pos, radius [, width, depth])`; `g.build(#{ sides: 14, samples: 6, interpolation: "catmull_rom", joints: true, color })`; `skin_wrap` `#{resolution: 0.025, smoothness: 0.025, samples: 3, interpolation: "catmull_rom", offset: 0.0, relax: 1, max_triangles: 250000, color}`; `samples` 1..64; `smoothness` 0 = hard union; `relax` 0..8; `max_cells` default 2,000,000 (1..8,000,000); `sampling_budget` default 150,000,000 (1..3,000,000,000); work = cells × sampled segments × (1 + relax); limb naming `limb:<first>-<last>`, `joint:<node>`.
Source-corroborated: all `skin_wrap`/`skin_field` numbers and ranges (`skeleton/skin.rs:13-16,34-49,118,229-244,260-265`); source additionally caps `max_triangles ≤ 2,000,000` (`skin.rs:261`) and nodes/edges ≤4096, edges×samples ≤8192 (`skin.rs:122-125`) — **not stated in the doc**.
Tags: rhai-scripting.

### `docs/texture-baking.md` (163)
TL;DR: the three native CPU steps — hidden-face removal, automatic UV atlas with a measured quality report, and colour/AO/tangent-space-normal baking to a textured GLB — with option tables, `build_high()` rules, hidden-face options and hard limits.
Features: `geomeshy uv model.rhai -o out/layout.png`; `geomeshy bake model.rhai --out out --remove-hidden`; `geomeshy beauty out/model_baked.glb -o out/beauty.png`; `mesh.uv_report()` / `mesh.uv_report(#{size: 2048})`; `o.remove_hidden()`, `mesh.remove_hidden()`, `mesh.hidden_faces(#{})`; `fn build_high()`; MCP `bake_model`.
Parameters: `--size` 1024 (`uv` 64–8192, `bake` ≤4096); `--padding` 4; `--hard-angle` 50; `--max-stretch` 1.35; `--maps` default `color,ao,normal`; `--ao-in-color` off; `--ao-distance` default 15% (per space, see discrepancy 11); `--rays` 64; `--samples` 2 (1..4); `--cage` 3% of each part; `--remove-hidden` off; hidden-face options `rays` 64, `spacing` 1/64 of diagonal, `ground` none, `backfaces` true; outputs `<name>_baked.glb`, `_baked.html`, `_color.png`, `_ao.png`, `_normal.png`, `_uv.png`, `_bake.json`; report fields `ok, errors, coverage, texels_per_meter, stretch, gutter_texels, faces_below_a_texel, charts, warnings`; 500,000-triangle UV limit; "at 450 texels per metre, one texel is 2.2 mm"; bake report keys `texels_without_detail`, `hidden_removed`.
Source-corroborated: `UvOptions` defaults 1024/4/50/1.35 and validation 64..8192, padding ≤ size/16, hard_angle 1..180, max_stretch 1..4, `MAX_FACES` 500,000 (`mesh/uv.rs:17,31-35,56-67`); CLI default padding `min(4, size/128).max(1)` (`cli/main.rs:401`); bake `samples` 1..4, `rays` 1..1024, size ≤4096, cage/ao_distance must be positive (`bake/lib.rs:259-266`), cage default 0.03×part diagonal (`bake/lib.rs:294`); `HiddenOptions` defaults and `rays` 8..1024 (`mesh/hidden.rs:24-28,32-34,47`); output names and report keys (`workflow/bake.rs:107-162`); UV report fields (`validation/check.rs:138-149`).
Tags: bake, core-cli, rhai-scripting.

### `docs/toon-advanced.md` (35)
TL;DR: the opt-in third CPU style — three cel bands, selective silhouette/occlusion/crease ink, interpolated normals on smooth named parts; presentation only, no geometry/GLB/viewer change.
Features: `geomeshy render … --style toon-advanced --size 800x1000 --view 25,-6`; a validation recipe comparing studio/toon/toon-advanced in front/side/back/game, repeated with line/ink zero; `cargo test --locked -p geomeshy-render`.
Parameters: `--line 0..4` default 1.6 (0 disables ink); `--ink 0..1` default 0.75; `--ss 1..4` default 2; `--view` named or `yaw,pitch` (negative pitch looks down); "at small resolutions try `--line 1 --ink 0.9`"; `--line` measured at native raster size before nearest-neighbour scaling.
Source-corroborated: defaults `line 1.6`, `ink 0.75`, `ss 2` (`render/lib.rs:110-125`), the `--line`/`--ink` maxima and the `--style toon-advanced` precondition (`cli/main.rs:246-256`), `--ss` 1..4 (`main.rs:265-271`).
Tags: render, core-cli.

### `docs/tool-discovery.md` (93)
TL;DR: "start here" intent-to-tool routing table for native engines, plus how the compile-time registration index works, an agent workflow and maintenance rules.
Features: `geomeshy tools`, `tools --query "refinar rosto"`, `tools --query "remove_spikes"`; MCP `discover_tools`; `geomeshy api TEXT` / MCP `api_reference`; task-to-tool table covering scene/camera, asset kit, topographic body V1–V3, face V2–V5, silhouettes, multiview fitting, refinement, masks, level-zero, artistic, repair, UV/bake, hidden faces, CSG, topology, strands, cloth, rig/IK, sculpt/project, and image-to-mesh → experiments.
Parameters: query string; "empty query lists categories; a query returns ranked categories, function names, source lines"; narrowing when truncated.
Source-corroborated: category limit 6 and match limit 24 with `truncated` (`discovery.rs:116-123`); index parsed only from `api.rs` + `asset.rs` (`help.rs:8-11,105`); `api` filters by group equality or name substring (`help.rs:346`); `explain` shows ≤10 accepted forms / ≤4 suggestions (`help.rs:308,326`).
Tags: core-cli, mcp, rhai-scripting, experiments-python.

### `benchmarks/crab-comparison.md` (40)
TL;DR: Portuguese-language Python vs Rust/Rhai vs Forma crab benchmark — engine versions, 3 warmups + 9 samples, medians, part/triangle counts, BPE token counts.
Parameters: 3 warmups / 9 measurements, 4 runs per engine; medians 31,334 ms (Python), 16,368 ms (Rust, range 10,188–23,487), 17,864 ms (Forma); parts 42/42/33; triangles 3,396/3,396/6,956; tokens `o200k_base` 6,475/6,603/2,551 and `cl100k_base` 6,484/6,631/2,550.
Corroboration: harness scripts and fixtures exist; **measured numbers unverified (nothing was run)**.
Tags: repo-meta, experiments-python.

### `benchmarks/migration.md` (113)
TL;DR: Python → Rust/Rhai migration baseline (bytes, seconds, triangles per example), `.geo`-vs-Rhai-vs-Forma in-process load timings, `.geo` geometry-coverage notes, visual-quality-gate caveat.
Parameters: end-to-end `build` baselines; seven warm CLI builds; `.geo` 164 bytes vs Rhai 1,091; medians 250.5 ms (`.geo`) / 252.9 ms (Rhai); `.geo` 752 bytes / 4,728 triangles / 0.782 ms; Rhai 1,451 bytes / 4,728 / 1.990 ms; Forma-Pipe 1,689 bytes / 4,660 / 13.002 ms; `.geo` 48.2% fewer bytes than Rhai; 2.54× load speedup; 3-segment bevel arcs; SDF-rounded foot 31,512 → 4,728 triangles (−85.0%); 11 named components.
Corroboration: 3-segment bevel (`mesh/prims.rs:40`); byte counts repeated consistently in `benchmarks/token-count.md:21-25`. **Timings unverified.**
Tags: repo-meta, geo-lang, rhai-scripting.

### `benchmarks/token-count.md` (37)
TL;DR: exact `cl100k_base`/`o200k_base` source-token counts for the robot fixtures via `js-tiktoken`, kept out of the Rust runtime.
Parameters: `js-tiktoken@1.0.21`; `robot_detail.geo` 752 bytes / 362 / 361; `robot_detail.rhai` 1,451 / 631 / 632; `robot_detail.forma` 1,689 / 824 / 819; `.geo` 42.9% fewer `o200k_base` tokens than Rhai.
Corroboration: `benchmarks/count_tokens.mjs` exists; **counts unverified**.
Tags: repo-meta.

### `benchmarks/forma/README.md` (61)
TL;DR: hand-authored Forma counterpart fixtures, how to build/inspect them with the Forma npm CLI, and the in-process/WASM harnesses.
Parameters: `forma-3d@0.4.5` / `@0.4.6`; `--strict --critique --scene`, `--size 840`, `--view iso`; 3 warmups + 9 samples; 11 parts, 0 boundary/non-manifold edges, `0.02` rim bevel widths; outputs under `out/forma/`, `out/crab-forma-main/`.
Corroboration: fixtures and harnesses exist; the external Forma package is not in this checkout; **results unverified**.
Tags: repo-meta.

### `experiments/neural-lab/README.md` (107)
TL;DR: experimental local CPU pipeline turning **one front-view image** into a textured, skinned, animated GLB (TripoSR + dense field + xatlas bake + 22-joint rig), with its own Python venv, weights and Rust checker binary.
Features: `.\scripts\install.ps1`; `rustc --edition=2021 -O contacts.rs -o outputs/contacts.exe`; `python -m neural_lab.finish --image inputs/hero.png --run outputs/hero --checker outputs/contacts.exe --lod 20000`; reuse without `--image`; skip neural work with `--dense`; `python -m neural_lab.check_export`, `neural_lab.benchmark`; `pytest -q tests`.
Parameters: Python 3.12 + Git + stable Rust + native linker; `--run` (required), `--image`, `--profile` (configs/stocky.json, standard.json), `--checker` (required), `--dense`, `--budget` (default 54,500, max 55,000), `--lod` (repeatable, must be < budget), `--size` 2048|4096 (default 2048), `--output`, `--config`; `memory_limit_gb` 12.0; TripoSR `stabilityai/TripoSR` rev `5b521936…`, source commit `107cefdc…`, `facebook/dino-vitb16`, `chunk_size` 4096, `foreground_ratio` 0.85, `resolutions [64,128,192,256]`, `threshold 25.0`, `seed 0`, `torch_threads 6`; normalized 1.75 m frame; 256 reference / 512 band; texture 2048 default; 22 joints, 24 fps, 81-key mobility clip; benchmark 200,000 samples, seeds 0 and 1, silhouette IoU at 512×768; cache `%LOCALAPPDATA%/GeoMeshy/neural-lab` overridable by `GEOMESHY_NEURAL_HOME`; `HF_HUB_OFFLINE=1` for offline runs.
Corroboration: `finish.py:74-88` argparse and budget/LOD validation; `configs/default.json`; `rig.py:8-31` (22 joints); `finish.py:54` (81 keys); `metrics.py:22-24,36`; `benchmark.py:12`; `paths.py:11-15`; `requirements.txt` pins. **Weights and network unverified.**
Tags: experiments-python.

### `experiments/sf3d-cpu/README.md` (59)
TL;DR: optional Python experiment — one transparent (RGBA) image → low-poly textured GLB via Stable Fast 3D on CPU, with a separate budgeted exporter; explicitly separate from the Rust engine.
Features: venv + `pip install torch==2.5.1+cpu` + `pip install -r requirements.txt` + clone `stabilityai/stable-fast-3d` at `ff21fc49…` + weights `config.yaml`/`model.safetensors`; `reconstruct.py out/subject.png --source … --weights … --out …`; `export.py out/pass-01 --triangles 1900 --height 1.75`; `pytest -q experiments/sf3d-cpu`.
Parameters: 64-bit Python 3.12; `torch==2.5.1+cpu`; 14 pinned requirements; RGBA cutout required with transparent background; subject centred at ~86% of a square; seed 0, 6 CPU threads, 512 px input, 192³ field in batches of 32,768, marching-cubes density 10; RSS watchdog every 200 ms, abort above 12 GB; exporter defaults `--triangles 1900`, `--height 1.75` (min 4 triangles), quadric simplification + xatlas, 512 px base colour, orthographic views at 0/45/90/180°, keeps largest connected surface, refuses to overwrite a budget dir, writes `model.glb`, `review.png`, `report.json`; example trial 105.8 s / 26,480 raw triangles.
Corroboration: `reconstruct.py:22,25-31,34-46,138-144,159-172`; `export.py:14,96,117-158,164-166`; `requirements.txt`. **Weights and network unverified.**
Tags: experiments-python.

## Verified CLI surface (source of truth: `crates/geomeshy-cli/src/main.rs`)

Parser rules (`main.rs:66-117`): `--name value` pairs, `-o` is an alias of `--out`; value-less switches exist only for `mcp --allow-build`, `photo|turntable|vary --no-floor`, `bake --remove-hidden|--ao-in-color` (`main.rs:796-801`); an unknown `--option` is a hard error (`check`, `main.rs:111-116`); repeated single-value flags keep the **last** occurrence (`one`, `main.rs:88-94`); accumulating flags are `--change`, `--remove`, `--allow-change`, `--allow-removal`, `--angle`, `--set` (`many`, `main.rs:95-101`); `--help`/`-h` anywhere prints HELP and exits 0 (`main.rs:791-794`); no arguments prints HELP to stderr and exits 2 (`main.rs:777-780`); any `Err` prints `error: …` and exits 2 (`main.rs:826-830`); failed checks/comparisons exit 1.

| Subcommand | Flag allowlist (`a.check(&[…])`) | Source line |
|---|---|---|
| `build <model…>` | `out` | 152 |
| `skin <model.rhai>` | `out` | 184 |
| `eval <expr>` | `out`, `png` | 202 |
| `render <model>` | `out`, `view`, `size`, `style`, `sun`, `bg`, `ss`, `preset`, `pixel-scale`, `line`, `ink` | 221 |
| `look <model>` | `out`, `views`, `angle`, `focus`, `size` | 290 |
| `photo <model>` | `out`, `yaw`, `pitch`, `size`, `samples`, `zoom`, `fov`, `bg`, `sun`, `exposure`, `object`, `focus`, `no-floor` | 321, 359 |
| `turntable <model>` | photo flags + `frames`, `seconds` | 358-359 |
| `vary <model>` | photo flags + `set`, `count` | 509 |
| `uv <model>` | `out`, `size`, `padding`, `hard-angle`, `max-stretch` | 393, 408 |
| `bake <model>` | uv flags + `maps`, `remove-hidden`, `ao-in-color`, `rays`, `ao-distance`, `cage`, `samples` | 417 |
| `api [TEXT]` | *(none)* | 571 |
| `showcase <actor> <scene>` | `out`, `pixel-scale` | 577 |
| `beauty <model|model.glb>` | `out`, `yaw`, `pitch`, `size`, `fov`, `dist`, `device` | 593 |
| `run <dir> <cmd> [arg]` | `change`, `remove` | 643 |
| `compare <before.json> <after.json>` | `allow-change`, `allow-removal`, `min-triangle-ratio`, `out` | 681 |
| `critic <reference.png> <candidate.png>` | `view`, `landmarks` | 712 |
| `tools` | `query` | 734 |
| `mcp` | `workspace`, `allow-build` | 741 |

**No Markdown file lists a flag that the source rejects.** Source-accepted flags missing from the docs' own synopses: `render --ss/--preset/--pixel-scale/--bg/--sun`; `photo`/`turntable`/`vary` `--zoom/--fov/--bg/--sun/--exposure/--object/--no-floor`; `beauty --fov/--dist` and its `.glb` input; `showcase --pixel-scale`; `uv --padding/--hard-angle/--max-stretch`; `bake --ao-in-color/--rays/--ao-distance/--cage/--samples`; `eval --png`; `skin` and `run … status` in `README.md:163-179`.

## Verified numeric defaults and limits (source)

| Item | Value | Source |
|---|---|---|
| `BUILD_LIMIT` (every command that loads a model: `build`, `bake`, `uv`, `render`, `look`, `photo`, `turntable`, `vary`, `showcase`, `beauty`, `run candidate`) | 900 s | workflow/lib.rs:23; cli/main.rs:216-218 |
| `eval` script limit | 300 s | lang/lib.rs:378 |
| `skin` script limit | 300 s | lang/lib.rs:391, 407 |
| MCP `preview_model` limit | 180 s | mcp/lib.rs:18 |
| Rhai engine | 256 call levels, expr depth 256/256, progress probe every 4096 ops | lang/lib.rs:87-98 |
| `build_animations()` clips | ≤32 | lang/lib.rs:419 |
| CLI main thread stack / `vary` worker stacks | 256 MB / 64 MB | cli/main.rs:768, 527 |
| `--size` clamp (all `size()` users) | each side 16..=8192 | cli/main.rs:131-145 |
| `compare --min-triangle-ratio` | 0.6, must be 0..1; report schema must equal `SCHEMA = 2` | cli/main.rs:693; validation/quality.rs:93,120,17,123 |
| `photo` defaults | size 960×720, yaw 35, pitch −18, fov 26, zoom 1, samples 48, background [0.80,0.84,0.87], floor true, sun (−0.55,0.85,0.6), exposure 1.0 | render/photo.rs:375-393 |
| `photo` clamps | zoom ≥ 0.01, fov 2..120 | cli/main.rs:327-328 |
| `turntable` | size 480×480, samples 24, `all_around` true; frames 36 (clamp 2..240), seconds 4.0 | cli/main.rs:364, 369-370 |
| `vary` base | size 360×360, samples 12; sampled count default 12; 1..48 variants; sheet bar 22 px | cli/main.rs:476, 500-505, 514, 543 |
| `render` defaults | view (35,−15), size 512×512, ss 2, ink 0.75, line 1.6, style studio | render/lib.rs:110-125 |
| named views | front (0,0), side (90,0), back (180,0), three_quarter (35,−15), top (0,−89.9), game (35,−52) | render/lib.rs:20-27 |
| sheet defaults | views front/side/back/three_quarter, size 420 | render/lib.rs:727-741 |
| `--preset dark-fantasy` | view (45,−35.2643897), size 960×816, bg [0.075,0.059,0.106], sun (−0.65,0.85,0.4), toon, ss 1, ink 0.45, line 0.7; pixel-scale defaults to 3 | render/pixel.rs:8-20; cli/main.rs:273 |
| pixel renderer validation | scale 1..8, divisible dims, native ≥16, ≤16,777,216 output pixels | render/pixel.rs:26-31 |
| `beauty` defaults | yaw 35, pitch 35, size 1600×900, budget 60,000 ms, gpu false; page fov 30, sun [−0.5,0.8,0.45], exposure 1.05, sunPower 3.0 | render/beauty.rs:75-93 |
| UV defaults / validation | size 1024 (64..8192), padding 4 (CLI `min(4,size/128).max(1)`, ≤ size/16), hard_angle 50 (1..180), max_stretch 1.35 (1..4), ≤500,000 faces | mesh/uv.rs:17,31-35,56-67; cli/main.rs:395-405 |
| Bake defaults / validation | color/ao/normal true, ao_in_color false, rays 64 (1..1024), samples 2 (1..4), cage → 0.03×part diagonal, ao_distance → 15% of space diagonal, size ≤4096 | bake/lib.rs:70-84,259-266,281,294 |
| Hidden-face defaults | rays 64 (8..1024), spacing → diagonal/64, ground none, backfaces true | mesh/hidden.rs:24-28,32-34,47 |
| `critic` thresholds | `iou_min` 0.85, `landmark_max` 0.05; mask foreground = luma ≥128; landmarks normalized 0..1 2D | validation/critic.rs:12-19,42-49,79-86 |
| report metrics | weld 1e-5 m; degenerate face area < 1e-10 | validation/check.rs:11,46 |
| `.geo` tessellation | 3..512 | lang/declarative.rs:40-48 |
| MCP | protocol `2025-06-18`; `preview_model` size default 420 clamped 128..1024, views 1..8; `bake_model` size default 1024 (schema max 4096, **not enforced in code**) | mcp/lib.rs:22,161,167,203 |
| run artifacts | `run.json` {schema 1, accepted, pending, finished, history}, `plan.json`, `rev-<32 hex>/{source.<ext>.txt, build.log, revision.json, <stem>.{glb,obj,stl,html,png,json}, .lock}`; plan requires `schema: 1`, non-empty `parts` with unique `id`, optional `parent` (must precede), `anchor_m`, `max_triangles ≥1`, `max_gap_m` (parent required) | workflow/run.rs:61-245; validation/plan.rs:8-55 |
| `build` outputs | `<stem>.glb/.obj/.stl/.html/.png/.json`, optional `<stem>.data.json`, `<stem>_lod<N>.glb`, `<stem>_collision.glb`; default out `<model dir>/out` | workflow/lib.rs:37-167,304-309 |

## Discrepancies (docs vs source)

1. **`docs/geo-language.md:19`** — "`style studio|toon`" omits `toon-advanced`, which the parser accepts (`lang/declarative.rs:115-117`, test at `:325-328`). `AGENTS.md` and `docs/agent-tools.md` are correct.
2. **`docs/agent-pipeline.md`** — every command omits `--bin geomeshy` and uses `--offline`; the crate ships a second binary (`src/bin/bench_models.rs`), so bare `cargo run -p geomeshy-cli` is ambiguous.
3. **`docs/agent-pipeline.md:65`** — "read-only run status and inspection" understates it: the source registers **four** read-only tools (`discover_tools`, `api_reference`, `run_status`, `inspect_revision`; `mcp/lib.rs:73-86`, test asserts `tools.len() == 4`).
4. **`docs/agent-tools.md:81-85`** — labels `init_run`, `build_candidate`, `decide_candidate`, `finish_run`, `open_studio` as "Write", implying they work on the default server. Source gates all eight write tools behind `--allow-build` (`mcp/lib.rs:125-137`, test at `:340-341`).
5. **`docs/agent-tools.md:140`** — omits the `NOTES` and `SCENE` metadata constants (`lang/lib.rs:48-59,145-161`).
6. **`README.md:163-179`** — the CLI block omits `skin` and `run <dir> status`.
7. **`AGENTS.md:40`** — states 900 s applies to `build`/`bake` only; source applies `BUILD_LIMIT` to every model-loading command (`cli/main.rs:216-218`, `workflow/bake.rs:75,112`, `workflow/run.rs:154`).
8. **`docs/mesh-modifiers.md:57-63`** — lists UV unwrap, textured export, lattice/sweep deformation as future milestones although all exist (`mesh/uv.rs`, `bake/glb.rs`, `workflow/bake.rs:107-162`, `mesh/deform.rs`, `curves/sweep.rs`), and the same file documents them later.
9. **`docs/mesh-modifiers.md:364-372`** — "does not emit animation clips" is stale: `skin` exports `build_animations()` clips (`cli/main.rs:190-191`, `lang/lib.rs:404-425`).
10. **`docs/skeleton-graph.md:43,83`** — "no quad remeshing, rig export, skin weights or UVs yet" is only true of the graph skin itself; rigging, weights, `skin` export and UVs exist elsewhere.
11. **`docs/texture-baking.md:112`** — "`--ao-distance` … 15% of the model"; source uses 15% of **each space's** diagonal, and multi-object assets get one space per object (`bake/lib.rs:43`, `workflow/bake.rs:59-70`).
12. **`docs/agent-tools.md:144-150`** — the reviewed-commit snapshot references `experiments/sculpt-runtime`, which does not exist in this checkout.
13. **`docs/toon-advanced.md:13-14`** — documents `--line`/`--ink` without their `--style toon-advanced` precondition (`cli/main.rs:246-250`).
14. **`docs/game-assets.md:91`** — "triangles, open edges and inverted shells per object"; the per-object record is `{triangles, materials, min, max, open_edges, hidden_removed}` (`lang/asset.rs:60-61`) and inverted shells appear only as warnings (`asset.rs:52-56`).
15. **`docs/texture-baking.md:43`** — verified correct (`uv` 64..8192, `bake` ≤4096), noted because the MCP schema's 4096 maximum is **not enforced in code** (`mcp/lib.rs:203`).
16. **Help text vs code** — HELP omits `render --ss`, `beauty --fov`/`--dist` and `.glb` input although all are accepted; error strings at `cli/main.rs:298` and `mcp/lib.rs:171` say `STYLE must be "studio" or "toon"` although `Style::parse` accepts `toon-advanced` (`render/lib.rs:79-86`), while `workflow/lib.rs:84-88` has the correct message.
17. **Unverified claims** (recorded, not relied upon):
    - `README.md` Blender-vs-GeoMeshy timing table and gallery triangle counts.
    - All benchmark timings, byte counts and token counts in `benchmarks/*`.
    - The whole `SCENE` field table in `docs/scene.md` (consumed by vendored `crates/geomeshy-render/web/scene.js`).
    - Every `docs/mesh-modifiers.md` limit not listed as corroborated above.
    - The "independent Python numerical reconstruction" counts in `docs/mesh-modifiers.md` (no such script in this checkout).
    - Availability of external weights/network for both Python experiments.
    - `SKILL.md:38`'s literal `out/model_baked.glb` (correct only for a model whose stem is `model`).

## Core vs experiments boundary

**Core Rust CLI + MCP (`crates/**`)**
- Inputs are **code only**: `.geo` and sandboxed `.rhai` (no file, network or process access; imports resolve to the model's own directory; 256 call levels; 900/300/180 s limits). MCP `preview_model` also accepts inline `.rhai` text.
- Outputs: PNG sheets/renders/stills/GIF/pixel strips, JSON check + quality report, GLB/OBJ/STL, an HTML orbit viewer that loads **Three.js from a CDN** (`geomeshy-export/src/viewer.rs`), authored LOD + collision GLBs, optional `data.json`, baked textured GLB + PNG maps + UV layout + bake report, skinned/animated GLB (`skin`).
- CPU only, no GPU, no Blender; the single exception is `beauty`, which drives headless Chrome/Edge and has a `--device gpu` switch that affects `beauty` alone.
- **No image input for geometry.** The only PNG decoders in the workspace serve `critic` (comparing two already-rendered images, via foreground-mask IoU and landmark error; it creates no geometry) and `beauty` (re-reading its own screenshot). MCP schemas accept only strings, integers, booleans and model paths. `camera_fit`/`on_ground` take **manually measured pixel coordinates**, not image pixels.

**Experimental Python workflows (`experiments/neural-lab`, `experiments/sf3d-cpu`) — not part of the Rust CLI or MCP, not reachable from any `geomeshy` subcommand or MCP tool**
- `experiments/sf3d-cpu`: input is **one transparent RGBA image** (non-RGBA and fully opaque images are rejected). Requires 64-bit Python 3.12, `torch==2.5.1+cpu`, 14 pinned requirements, a clone of `Stability-AI/stable-fast-3d` at `ff21fc49…`, and `config.yaml` + `model.safetensors` weights from Hugging Face under its licence; network for provisioning, then it forces `SF3D_USE_CPU=1`, `HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1`. Writes `input.png`, `raw.ply`, then `model.glb`, `review.png`, `report.json`.
- `experiments/neural-lab`: input is **one front-view image** (flat background, visible feet, separated arms, neutral standing/A pose; "use inputs you have rights to process") or a cached dense PLY via `--dense`. Requires Python 3.12, Git, stable Rust and a native linker (for the `contacts.rs` checker), CPU PyTorch plus 15 pinned requirements, TripoSR source and weights, the DINO encoder, and a local cache under `%LOCALAPPDATA%/GeoMeshy/neural-lab`; network for provisioning, then `HF_HUB_OFFLINE=1`. Writes a textured, skinned, animated `character.glb` (22 joints, 24 fps, 81-key clip), `projection.png`, `validation.json`, `character.replay.json`, `character.html` and a contact sheet.
- Neither experiment is invoked by, imported by, or referenced from any Rust crate; the only cross-reference is a hint that Rust clients may reuse `geomeshy_export::to_textured_glb`.

**Environment variables**

| Variable | Read by | Effect |
|---|---|---|
| `PATH` | `render/beauty.rs:35` | browser lookup for `beauty` |
| `GEOMESHY_BROWSER` | `render/beauty.rs:42-43` | explicit Chrome/Edge path |
| `MESHCRAFT_BROWSER` | `render/beauty.rs:42-43` | undocumented legacy fallback, checked before the candidate list |
| `CARGO_PKG_VERSION` | `env!` at `cli/main.rs:788`, `mcp/lib.rs:248` | compile-time version string |
| OS temp dir | `beauty.rs:104` and tests | scratch files for `beauty` |
| `GEOMESHY_NEURAL_HOME` | `experiments/neural-lab/neural_lab/paths.py:11` | neural cache root override |
| `LOCALAPPDATA` | `neural_lab/paths.py:15` | default cache root fallback |
| `HF_HOME` | `install.ps1:49`, `neural_lab/triposr.py:43` | Hugging Face cache location |
| `HF_HUB_DISABLE_SYMLINKS_WARNING` | `install.ps1:49` | suppresses an HF warning |
| `HF_HUB_OFFLINE` | neural-lab README; `sf3d-cpu/reconstruct.py:159` | offline HF behaviour |
| `TRANSFORMERS_OFFLINE`, `SF3D_USE_CPU` | `sf3d-cpu/reconstruct.py:159` | forced offline/CPU mode |

## Glossary terms found in the docs

Signed distance field (SDF); unsigned distance field (UDF); smooth union / smooth blend (`smin`); hard union; implicit surface / isosurface / zero level set; surface nets; marching cubes; voxel grid / voxel remesh; CSG; boolean union / difference / intersection; mesh shell / offset / thicken; primitives (box, roundbox, sphere, icosphere, cylinder, cone, capsule, torus); tessellation (segments, rings, sides, facets); bevel / chamfer / corner radius; lathe / revolve; profile; sweep; loft; twist / taper / bend; mirror; pattern / instancing / kitbash; subdivision (midpoint, Loop — not Catmull-Clark); solidify; extrude (`extrude_facing`); topology / retopology; manifold / non-manifold / watertight; vertex links; indexed vs welded vertices; weld; open edges / boundary loop / hole; winding / consistent orientation / outward normals; normals (flat vs smooth, interpolated shading); face and vertex colours (sRGB vs linear); degenerate triangle / sliver; self-intersection / contact; separating-axis test; coplanar overlap; penetration; bounding box (AABB) / diagonal; BVH / raycast / nearest-surface query; shrinkwrap / projection along a direction; barycentric coordinates; geodesic distance / Dijkstra; curvature (angle defect, Gaussian, principal, dihedral angle); Laplacian / Taubin / bilateral smoothing; cotangent weights; harmonic interpolation; RBF field; lattice deformation; decimation / QEM; quad recovery; isotropic remeshing; edge split / collapse / flip; triangle quality; fur/hair strands (guide, lock, ribbon, bundle, clump); cloth simulation (position-based, pin, stretch/bend constraints, clearance, tunneling); rig / bones / joints / pivots; bind pose / rest pose; skinning (linear blend and dual quaternion); skin weights / `JOINTS_0` / `WEIGHTS_0` / inverse bind matrices; animation clip / keyframe / SLERP / quaternion / STEP vs LINEAR; IK (two-bone, CCD, FABRIK); hinge constraint; seed / seeded random / deterministic build; noise (value, fBm, Perlin, Voronoi); displacement / grain / mottling; ambient occlusion; occlusion map; PBR (metallic, roughness, albedo, emissive/glow); tone mapping (ACES); tangent-space normal map; UV / UV atlas / chart / seam / unwrap / flatten; texel; texel density; gutter / padding; mipmap bleed; texture baking / bake cage / texels without detail; hidden faces / culling; LOD; collision mesh; yaw / pitch / roll; orthographic vs perspective projection; field of view; zoom / framing; supersampling; rasterization / z-buffer / nearest-neighbour upscale; cel shading / toon quantization / cel bands; ink outline (silhouette, occlusion, crease strokes); silhouette; turntable; contact sheet; ruler ticks; height canon (7.5-head); A-pose; landmarks; morph target / blendshape; Coons patch / transfinite interpolation / bicubic Bézier patch / C1 continuity; superellipse / Lamé section; Hermite loft; ear clipping / Newell plane; Euler characteristic; GLB / OBJ / STL; glTF node / primitive / material; linear vs sRGB colour; IoU and silhouette IoU; Chamfer distance / Hausdorff / p95; triplane; DINOv2 encoder; monocular image-to-3D reconstruction; quadric simplification; alpha cutout / foreground mask; texel projection window; xatlas.

The control plane's authoritative glossary (definitions used by the UI) is `tools/data/glossary.mjs`, exported into `docs/geomeshy-capabilities.json`.
