/**
 * Tool registry + router (PIPELINE-ARCHITECTURE §1.0, §2).
 * Capability declarations per tool; selection = hard filters -> domain
 * rules -> weighted scoring, with BM25 recall over registry cards.
 * User pins always win; a pin violating a hard filter warns, never
 * silently substitutes.
 */
export type Phase = "concept" | "world" | "mesh_gen" | "cleanup" | "texture" | "rig" | "animate" | "props" | "qa" | "export";
export type AssetType = "character" | "creature" | "prop" | "weapon" | "vehicle" | "building" | "environment" | "mechanical" | "world";
export type QualityTarget = "draft" | "standard" | "hero";
export type Interaction = "auto" | "gates" | "hands_on";
export type EngineTarget = "threejs" | "opengame" | "unity" | "godot" | "foreplay" | "render" | "print";
export const ENGINE_TARGETS: EngineTarget[] = ["threejs", "opengame", "unity", "godot", "foreplay", "render", "print"];

export interface ToolDecl {
  id: string; label: string; phases: Phase[]; asset_types: AssetType[] | "*";
  styles: string[]; host: "local" | "modal" | "desktop" | "runtime";
  profile: { speed: "fast" | "medium" | "slow"; quality_ceiling: QualityTarget;
    interaction: "L0" | "L1" | "L2" | "L3"; editability: "none" | "params" | "full";
    deterministic: boolean; cost_usd: number; gpu: boolean };
  contracts: { in: string[]; out: string[] };
  license: string; when_to_use: string; boundary_cases: string;
  /** Adapter slot exists in dashboard registry but tool not wired yet. */
  slot_only?: boolean;
  /** ready = runnable/wired; slot = cataloged, not wired; watchlist =
   * closed/unreleased; bypassed = cannot run here (see conflict).
   * watchlist/bypassed are hard-filtered by the router (pin still wins). */
  status?: "ready" | "slot" | "watchlist" | "bypassed";
  /** Paid license/subscription/credits required. cost_usd stays the
   * honest per-use estimate (0 for license/subscription tools — no
   * per-use charge); `paid` is what a spend_cap_usd of 0 hard-filters,
   * so a zero-spend job can never route to a paid tool by accident. */
  paid?: boolean;
  /** Explicit ownership record: false = paid app Jerry does NOT own
   * (cataloged for gap analysis only; never install/spend without
   * his word). Undefined = not tracked here. */
  owned?: boolean;
  url?: string;
  /** CONFLICTS.md reference, e.g. "CNF-014". */
  conflict?: string;
}

const T = (t: ToolDecl) => t;
export const TOOL_REGISTRY: ToolDecl[] = [
  T({ id: "trellis2", label: "TRELLIS.2 (Modal)", phases: ["mesh_gen"], asset_types: ["character","creature","prop","weapon","vehicle"],
    styles: ["realistic","stylized"], host: "modal",
    profile: { speed: "slow", quality_ceiling: "hero", interaction: "L1", editability: "none", deterministic: true, cost_usd: 0.05, gpu: true },
    contracts: { in: ["ref.png"], out: ["raw.glb"] }, license: "MIT (DINOv3 dep unverified)",
    when_to_use: "Organic/character hero mesh from reference image, baked PBR",
    boundary_cases: "NOT exact-dimension mechanical (Sculta); NOT editable source (GeoMeshy); NOT watertight/printable" }),
  T({ id: "geomeshy", label: "GeoMeshy", phases: ["concept","mesh_gen","cleanup","texture","rig","animate"],
    asset_types: ["building","environment","vehicle","prop","mechanical","world"], styles: ["stylized","realistic"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: [".geo/.rhai script"], out: ["model.glb","report.json"] }, license: "MIT",
    when_to_use: "Scripted procedural structured assets: named parts, LOD, collision, parametric variants",
    boundary_cases: "NOT hero organic fidelity from photo (TRELLIS.2); NOT exact CAD dims (Sculta)" }),
  T({ id: "sculta", label: "Sculta", phases: ["concept","mesh_gen"], asset_types: ["mechanical","prop"], styles: ["realistic"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["sculta-pipe script"], out: ["model.glb","model.step","model.stl"] }, license: "MIT (pin version; older GPL-3.0 material)",
    when_to_use: "Watertight hard-surface/mechanical solids, exact dims, STEP, printable, fast blockout",
    boundary_cases: "NOT characters/organic; NOT sculpt/rig; weak UVs (triplanar or Blender unwrap)" }),
  T({ id: "bob", label: "Bob (agent-first .pipe hard-surface + path tracing)", phases: ["concept","mesh_gen"],
    asset_types: ["mechanical","prop","vehicle"], styles: ["realistic","stylized"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L1", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: [".pipe script (Sculta-Pipe compatible)"], out: ["model.glb","model.step/stl/obj/3mf/usdz","render.png/gif","per-part checks JSON (watertight/holes/volume/bounds)"] },
    license: "MIT (Bndrwe/bob v2.0)",
    when_to_use: "Agent-first hard-surface/mechanical parts from .pipe scripts: one ~1.3MB no-dependency binary, bob spec ~3.6KB, per-part watertight/volume/bounds checks, GLB/STEP/STL export, path-traced PNG/GIF renders, batch variants; dashboard eval action .pipe -> _bob.glb",
    boundary_cases: "READY only when the bob version probe passes on the host (BOB_BIN or PATH; binary not bundled, verify SHA256, CNF-028). Young/fast-moving: repo created Dec 18, 2026, v2.0 Jan 1, 2027 — pin version+checksum. Benchmarks startup-dominated (245x Blender), ~2x Sculta average / 4x less memory, slow tail-latency outliers outside the author's corpus. NOT characters/organic/sculpt/rig. .pipe is code: load() reads mesh paths the server can read — trusted scripts only. MCP (tools/mcp) registered disabled",
    status: "ready", paid: false, url: "https://github.com/Bndrwe/bob", conflict: "CNF-028" }),
  T({ id: "mapsynth", label: "MapSynth", phases: ["texture"], asset_types: ["environment","building","prop","vehicle","mechanical","world"],
    styles: ["realistic","stylized"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L0", editability: "params", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["preset","seed"], out: ["albedo.png","normal.png","roughness.png","height.png"] }, license: "MPL-2.0",
    when_to_use: "Tileable PBR for environment/prop surfaces; texturing untextured GeoMeshy/Sculta output; retexture/variants",
    boundary_cases: "NOT character skin/face (TRELLIS baked/Blender paint); NOT unique non-tileable hero surfaces",
    slot_only: false }),
  T({ id: "blender", label: "Blender (human)", phases: ["concept","mesh_gen","cleanup","texture","rig","animate"],
    asset_types: "*", styles: ["realistic","stylized","toon"], host: "desktop",
    profile: { speed: "slow", quality_ceiling: "hero", interaction: "L3", editability: "full", deterministic: false, cost_usd: 0, gpu: false },
    contracts: { in: ["anything"], out: [".blend","model.glb"] }, license: "GPL",
    when_to_use: "Manual DCC finishing: retopo, UV, bake, sculpt fixes, hero polish",
    boundary_cases: "NOT batch throughput; NOT deterministic script work" }),
  T({ id: "blender-mcp", label: "Blender MCP (agent)", phases: ["mesh_gen","cleanup","texture","rig","animate"],
    asset_types: "*", styles: ["realistic","stylized"], host: "desktop",
    profile: { speed: "medium", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: false, cost_usd: 0, gpu: false },
    contracts: { in: ["agent python"], out: ["model.glb"] }, license: "GPL-3.0+ (MCP); unauthenticated socket, localhost only",
    when_to_use: "Agent-driven Blender: appendage/skirt bones, scripted retopo/bake, batch ops",
    boundary_cases: "NOT unattended on untrusted input; NOT final hero polish without review" }),
  T({ id: "unirig", label: "UniRig (Modal)", phases: ["rig"], asset_types: ["character","creature"], styles: ["realistic","stylized"], host: "modal",
    profile: { speed: "slow", quality_ceiling: "standard", interaction: "L0", editability: "none", deterministic: false, cost_usd: 0.08, gpu: true },
    contracts: { in: ["clean.glb"], out: ["rigged.glb"] }, license: "MIT incl. weights",
    when_to_use: "Auto-rig biped/quadruped-ish characters; rename+weight repair mandatory after",
    boundary_cases: "NOT mechanical articulation; no tail/ear/skirt bones" }),
  T({ id: "mesh2motion", label: "Mesh2Motion clips", phases: ["animate"], asset_types: ["character","creature"], styles: ["realistic","stylized"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L0", editability: "params", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["renamed rigged.glb","clip.bvh"], out: ["animated.glb"] }, license: "MIT code / CC0 assets",
    when_to_use: "CC0 human clip retarget; neutral-pose calibration mandatory",
    boundary_cases: "In-place clips; armed locomotion needs dedicated clips" }),
  T({ id: "gltf-transform", label: "glTF Transform", phases: ["cleanup","qa","export"], asset_types: "*", styles: ["*"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L0", editability: "params", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["model.glb"], out: ["model_web.glb","stats.json"] }, license: "MIT",
    when_to_use: "Packaging/optimization/validation, every asset final step",
    boundary_cases: "NOT decimation/LOD (UV seams block simplify, measured)" }),
  T({ id: "threejs", label: "three.js runtime", phases: ["qa","export"], asset_types: "*", styles: ["*"], host: "runtime",
    profile: { speed: "fast", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["final.glb","assets.json"], out: ["viewer","playable scene"] }, license: "MIT",
    when_to_use: "Runtime/viewer/engine target, QA capture, OpenGame wiring — consumes assets",
    boundary_cases: "NOT a mesh/texture generator (category difference)" }),
  T({ id: "foreplay", label: "Foreplay (experimental)", phases: ["export"], asset_types: "*", styles: ["*"], host: "desktop",
    profile: { speed: "medium", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["final.glb","assets.json"], out: ["foreplay project"] },
    license: "MPL-2.0 runtime / GPL-3.0 studio (tool only)",
    when_to_use: "Experimental R&D engine target after slice-8b spike passes; FeelSpec QA",
    boundary_cases: "NOT primary target until spike go criteria met; never ship bundled reference assets",
    slot_only: true }),
  // ---- SDF / world-building (docs/WORLD-WORKFLOW.md, CNF-014..023) ----
  T({ id: "sdf-world", label: "SDF scene graph (technique)", phases: ["world","mesh_gen"],
    asset_types: ["environment","building","world"], styles: ["stylized","realistic"], host: "local",
    profile: { speed: "fast", quality_ceiling: "hero", interaction: "L1", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["world-graph.json"], out: ["WGSL raymarch snippet","collision probes","bake inputs"] },
    license: "Technique (own evaluator/codegen in server/src/pipeline/world.ts)",
    when_to_use: "Terrain/caves/architecture/repetition/destruction as one signed-distance scene graph; same field renders, collides, bakes",
    boundary_cases: "NOT hero characters/props (TRELLIS.2); no native UVs (triplanar/MapSynth on bake); exact likeness of a real place = capture/splats",
    status: "ready" }),
  T({ id: "symplect3d", label: "symplect3d (offline SDF render/physics)", phases: ["qa","export"],
    asset_types: ["world","environment"], styles: ["realistic","stylized"], host: "local",
    profile: { speed: "slow", quality_ceiling: "hero", interaction: "L1", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["Rust scene example"], out: ["Beauty/Clay QA pair PNG","physics shot (cloth/whitewater/impact replay)"] },
    license: "MIT (tuzuminami/symplect3d v0.4.0)",
    when_to_use: "Deterministic offline Beauty/Clay QA pairs and physics shots for world/environment; agent skill installed locally",
    boundary_cases: "CPU minutes/frame (rock_pool 84-169s @960x540 proven); wgpu accelerates particles/noise only, pictures CPU-drawn; no glTF/OBJ/texture loading; NOT realtime",
    status: "slot", url: "https://github.com/tuzuminami/symplect3d", conflict: "CNF-014" }),
  T({ id: "mote", label: "mote (density-field splat planet)", phases: ["world"],
    asset_types: ["world","environment"], styles: ["realistic"], host: "runtime",
    profile: { speed: "fast", quality_ceiling: "hero", interaction: "L1", editability: "params", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["density field (WGSL)"], out: ["Gaussian splat bricks","WebGPU planet view"] },
    license: "MIT (3merillon/mote)",
    when_to_use: "Planet-scale orbit-to-pebble vistas: density field -> Gaussian splats, brick LOD",
    boundary_cases: "Chrome/Edge 157+ desktop, ~4.18GB VRAM; houses/trees/water/characters NOT built upstream; days-old, feature-incomplete",
    status: "slot", url: "https://github.com/3merillon/mote", conflict: "CNF-016" }),
  T({ id: "pocket-factory", label: "Pocket Factory (SDF modeller/engine)", phases: ["world"],
    asset_types: ["world","environment","building"], styles: ["stylized","realistic"], host: "runtime",
    profile: { speed: "fast", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["SDF scene"], out: ["single-HTML demo"] },
    license: "Closed/unreleased (@ty_kra_lab); no public license",
    when_to_use: "Watch only: proof SDF worlds + GI re-converge in-browser; build on the technique, not this product",
    boundary_cases: "NOT available to install or depend on; claims unverified from public sources",
    status: "watchlist", conflict: "CNF-015" }),
  T({ id: "magicacsg", label: "MagicaCSG (SDF editor)", phases: ["mesh_gen"],
    asset_types: ["world","environment","building","prop"], styles: ["stylized"], host: "desktop",
    profile: { speed: "medium", quality_ceiling: "standard", interaction: "L3", editability: "full", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["SDF primitives (GUI)"], out: ["PLY/mesh (Beta only)"] },
    license: "Proprietary; free Demo noncommercial-personal with NO mesh export; export is Patreon Beta",
    when_to_use: "Hands-on SDF sculpting reference on Windows if Beta access is ever bought",
    boundary_cases: "Win64 only, OpenGL 4.6, Beta 0.7.6; free Demo cannot export meshes (old 0.0.1 PLY export is gone)",
    status: "bypassed", paid: true, conflict: "CNF-017" }),
  T({ id: "chisel", label: "Chisel (Blender SDF add-on)", phases: ["mesh_gen","cleanup"],
    asset_types: ["world","environment","building","prop"], styles: ["stylized","realistic"], host: "desktop",
    profile: { speed: "medium", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["SDF shapes / mesh->SDF"], out: ["dual-contouring mesh","model.glb via Blender"] },
    license: "GPL, paid tiers $35/$60/$160; Dec 2026 GPL source-availability dispute unresolved",
    when_to_use: "Best-fit SDF editor inside Blender: exact shapes, mesh->SDF, GPU ray-marched viewport, dual-contouring meshing",
    boundary_cases: "Blender 4.5-5.2 (v6.0 Nov 2026); Blender absent on VM, desktop version unrecorded; paid + license dispute (CNF-018)",
    status: "slot", paid: true, url: "https://chisel.ezelar.com/", conflict: "CNF-018" }),
  T({ id: "libfive-fidget", label: "libfive / Fidget (implicit CAD kernel)", phases: ["cleanup","export"],
    asset_types: ["world","environment","building","mechanical"], styles: ["realistic","stylized"], host: "local",
    profile: { speed: "medium", quality_ceiling: "standard", interaction: "L1", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["implicit/SDF expression"], out: ["manifold dual-contouring mesh"] },
    license: "MPL (libfive/Fidget, Matt Keeter)",
    when_to_use: "Mesh bake of an SDF world: manifold dual contouring keeps sharp features marching cubes mushes",
    boundary_cases: "Not installed/wired yet; CAD-kernel ergonomics, no materials/UVs; SD5 is the Blender front-end",
    status: "slot", url: "https://github.com/libfive/libfive", conflict: "CNF-023" }),
  T({ id: "three-blocks-sdf", label: "three-blocks SDF raymarching", phases: ["qa","export"],
    asset_types: ["world","environment","building"], styles: ["stylized","realistic"], host: "runtime",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L1", editability: "params", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["mesh -> sampled SDF texture","splat field"], out: ["raymarched preview","solid collision field"] },
    license: "WARNING: npm packages found are PolyForm Noncommercial 1.0.0; core license unverified — do not treat as MIT",
    when_to_use: "Runtime SDF preview/collision in three.js TSL (WGSL, GLSL fallback); mesh->SDF and splat->solid",
    boundary_cases: "WebGPU/TSL-first; static SDF generation needs three-mesh-bvh; noncommercial license blocks commercial use until clarified",
    status: "slot", url: "https://threejs-blocks.com/docs/blocks/sdf-raymarching/", conflict: "CNF-021" }),
  T({ id: "cesium-3dtiles", label: "Cesium 3D Tiles (splat LOD)", phases: ["export"],
    asset_types: ["world","environment"], styles: ["realistic"], host: "runtime",
    profile: { speed: "medium", quality_ceiling: "hero", interaction: "L1", editability: "params", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["glTF KHR_gaussian_splatting / SPZ tiles"], out: ["streamed 3D Tiles world"] },
    license: "CesiumJS Apache-2.0; Cesium ion assets/keys under Cesium terms",
    when_to_use: "Stream captured/splat worlds with LOD (shipped 2026-04-27); hybrid: survey data measurable + SDF additions editable",
    boundary_cases: "3D Tiles 2.0 OGC not yet ratified; ion needs account/token; geospatial scale, not a game-level format",
    status: "slot", url: "https://cesium.com/blog/2026/04/27/3d-gaussian-splats-lod/", conflict: "CNF-019" }),
  T({ id: "shadertoy-iq", label: "Shadertoy + Inigo Quilez SDF reference", phases: ["concept"],
    asset_types: ["world","environment","building"], styles: ["stylized","realistic"], host: "runtime",
    profile: { speed: "fast", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["GLSL fragment shader"], out: ["SDF primitive/operator reference"] },
    license: "Reference material; Shadertoy shaders carry per-author licenses (check before reuse)",
    when_to_use: "Canonical SDF primitives/operators/lighting recipes (iquilezles.org) when authoring a world graph",
    boundary_cases: "Reference, not a pipeline tool; copying shader code needs its license checked",
    status: "slot", url: "https://iquilezles.org/articles/distfunctions/", conflict: "CNF-023" }),
  T({ id: "isoform", label: "Isoform (SDF modeler + MCP/CLI)", phases: ["mesh_gen","export"],
    asset_types: ["world","environment","building","prop"], styles: ["stylized"], host: "local",
    profile: { speed: "medium", quality_ceiling: "standard", interaction: "L1", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["SDF model (MCP/CLI)"], out: ["model.glb","model.stl","Shadertoy shader"] },
    license: "MIT per listing (varnholt/isoform); verify on install",
    when_to_use: "Agent-drivable SDF modelling with glTF/STL/Shadertoy export; MCP entry in registry",
    boundary_cases: "New/unproven here; not installed; verify license + export quality before depending on it",
    status: "slot", url: "https://github.com/varnholt/isoform", conflict: "CNF-023" }),
  T({ id: "womp", label: "Womp (browser SDF editor)", phases: ["mesh_gen"],
    asset_types: ["world","environment","building","prop"], styles: ["stylized"], host: "runtime",
    profile: { speed: "medium", quality_ceiling: "standard", interaction: "L3", editability: "full", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["SDF primitives (browser GUI)"], out: ["model.glb","model.usd","model.fbx"] },
    license: "Proprietary; free Starter, Pro $9.99/mo annual",
    when_to_use: "Zero-install hands-on SDF sketching with GLB/USD/FBX export",
    boundary_cases: "Closed SaaS, account-gated; not agent-drivable; export terms per plan",
    status: "slot", paid: true, url: "https://womp.com", conflict: "CNF-023" }),
  T({ id: "unbound-loop", label: "Unbound Loop (SDF/generative platform)", phases: ["mesh_gen"],
    asset_types: ["world","environment","building","prop"], styles: ["stylized"], host: "runtime",
    profile: { speed: "medium", quality_ceiling: "standard", interaction: "L2", editability: "params", deterministic: false, cost_usd: 0, gpu: true },
    contracts: { in: ["prompt / SDF scene"], out: ["model.glb"] },
    license: "Proprietary; free tier 60 credits",
    when_to_use: "Online SDF/generative experiments with GLB export (ex-Clayxels lineage)",
    boundary_cases: "Pivoted to online AI platform; credit-metered SaaS, not a local/agent tool",
    status: "slot", paid: true, conflict: "CNF-023" }),
  T({ id: "substance-modeler", label: "Substance 3D Modeler (Adobe)", phases: ["mesh_gen"],
    asset_types: ["world","environment","building","prop"], styles: ["stylized","realistic"], host: "desktop",
    profile: { speed: "medium", quality_ceiling: "hero", interaction: "L3", editability: "full", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["SDF/clay sculpt (GUI)"], out: ["mesh export"] },
    license: "Proprietary Adobe subscription",
    when_to_use: "Polished hands-on SDF/clay sculpting if an Adobe plan already exists",
    boundary_cases: "Windows-only; subscription; not agent-drivable",
    status: "bypassed", paid: true, conflict: "CNF-017" }),
  // ---- Render (Tambora, CNF-026) ----
  T({ id: "tambora", label: "Tambora (Blender Vulkan RT render engine)", phases: ["qa","export"],
    asset_types: "*", styles: ["realistic","stylized"], host: "desktop",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L1", editability: "params", deterministic: false, cost_usd: 0, gpu: true },
    contracts: { in: [".blend scene (Blender 5.3; Cycles materials/lights)"], out: ["rendered still", "preview/fast animation video"] },
    license: "GPL-3.0-or-later (ZDisket/Tambora v0.1; bundled NVIDIA NRD under its own license)",
    when_to_use: "Fast ray-traced Blender viewport preview, stills (<=32spp) and preview/fast animation via neighbor light-sharing (ReSTIR-style), bounce cache, temporal reuse and AI denoising (Vulkan OIDN3 port); pure Vulkan RT, no CUDA/OptiX",
    boundary_cases: "v0.1 (repo Dec 28, 2026), tested ONLY on NVIDIA (RTX 5090 Linux; Windows less tested) — Intel Arc/AMD claimed, unproven, so Jerry's A770 is unverified; needs Blender 5.3 + RT GPU (absent on VM); dev RTX 5090 Barbershop stills 1.2-5.6x Cycles, Persistent Data caps at 3.5x with Cycles winning 2/7, Fast Animation 8spp is NOT equal quality; simplified glass, brightness drift, no OSL/stereo/rolling shutter; NOT physically exact (Cycles for that)",
    status: "slot", paid: false, url: "https://github.com/ZDisket/Tambora", conflict: "CNF-026" }),
  // ---- World source: World Labs Atlas (CNF-027) ----
  T({ id: "atlas", label: "World Labs Atlas (image-driven splat worlds)", phases: ["world"],
    asset_types: ["world","environment"], styles: ["realistic","stylized"], host: "runtime",
    profile: { speed: "slow", quality_ceiling: "hero", interaction: "L1", editability: "params", deterministic: false, cost_usd: 5, gpu: true },
    contracts: { in: ["brief / reference images", "posed RGBD frames (Viewfinder/Chisel, images2PosedRGBD, atlasGenerate)"], out: ["Gaussian splat SPZ/PLY (posedImages2Splats)", "textured GLB + optional box colliders (splats2Mesh)", "camera-path video/images"] },
    license: "Proprietary hosted service (World Labs Atlas; per-credit pay-as-you-go, output rights per World Labs ToS — paid/API access owns output, free access is noncommercial)",
    when_to_use: "Image-driven alternative world source beside the SDF graph: pose/generate views, draft splat first (500cr/$0.50), preview in Spark, refine (5,000cr/$5) only on approval, splats2Mesh for GLB+colliders; exact likeness of a real place, photo-grounded environments",
    boundary_cases: "SLOT: needs Jerry's own ATLAS_API_KEY (Settings key slot, empty) + explicit per-run spend confirmation (confirm_spend gate in pipeline/atlas.ts); no client wired, nothing here can spend. 1,000cr=$1; mesh export 500cr, Frameboy 500cr/min, failed runs free; credit-expiry conflict billing-docs vs ToS (CNF-027). Splat artifacts on sky/foliage/thin structures/windows; mesh covers camera-visible geometry only, unseen areas invented. Successor to Marble (API discontinued 2027-01-08, no migration). NOT editable source (SDF graph), NOT deterministic, NOT free — zero-spend jobs hard-filter it",
    status: "slot", paid: true, url: "https://atlas.worldlabs.ai", conflict: "CNF-027" }),
  // ---- Character base + hand animation (MPFB2 CNF-029, Handcraft CNF-030) ----
  T({ id: "mpfb2", label: "MPFB2 (MakeHuman parametric human, Blender)", phases: ["concept","mesh_gen","rig"],
    asset_types: ["character"], styles: ["realistic","stylized"], host: "desktop",
    profile: { speed: "medium", quality_ceiling: "standard", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["age/build/face slider params (Blender GUI)"], out: ["rigged human .blend","model.glb via Blender","skin/eyes/hair/clothes asset packs"] },
    license: "GPL code; CC0 assets/output (makehumancommunity/mpfb2)",
    when_to_use: "Clean-topology rigged human base mesh dialed by sliders (age/build/face/proportions, rig + weights + finger bones included) — the editable character base TRELLIS.2 cannot give; CC0 output is commercial-clean; CPU-only",
    boundary_cases: "SLOT: Blender 4.2+ extension, not installed/verified here (disabled Blender preset, CNF-029); desktop Blender version unrecorded. Generic slider human — NO photo likeness, MakeHuman faces read as MakeHuman; not creatures/animals. Rig phase covers only its own generated human, not rigging arbitrary meshes (UniRig)",
    status: "slot", paid: false, url: "https://github.com/makehumancommunity/mpfb2", conflict: "CNF-029" }),
  T({ id: "handcraft", label: "Handcraft (procedural hand/finger animation library)", phases: ["animate"],
    asset_types: ["character"], styles: ["realistic","stylized"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L2", editability: "params", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["rigged character with finger bones"], out: ["hand/finger animation glTF/GLB","Blender/Unreal clips"] },
    license: "MIT (kevintngo/handcraft)",
    when_to_use: "Finger/hand animation layer over Mesh2Motion mitten hands: 64 procedural motions at 60fps, left/right, finger layer separable from wrist/arm so it layers onto existing arm animation; browser preview/retarget/export, glTF/GLB + Blender + Unreal",
    boundary_cases: "SLOT: published Dec 17, 2026, single maintainer, no releases, quality unverified here, not installed (CNF-030). Procedural, not mocap. Retarget needs finger bones in the target rig — MPFB2 rigs have them, UniRig output does not guarantee them. Hands only: no body/locomotion clips (Mesh2Motion)",
    status: "slot", paid: false, url: "https://github.com/kevintngo/handcraft", conflict: "CNF-030" }),
  // ---- Real-location world source: Location Scout (CNF-031) ----
  T({ id: "location-scout", label: "Location Scout / Dokodemo Rokehan (real city block from OSM, browser)", phases: ["world"],
    asset_types: ["world","environment","building"], styles: ["stylized","realistic"], host: "runtime",
    profile: { speed: "fast", quality_ceiling: "draft", interaction: "L2", editability: "params", deterministic: false, cost_usd: 0, gpu: false },
    contracts: { in: ["place name / address / coordinates (browser GUI)"], out: ["blockout.glb/fbx/obj","manga line/tone PNG","line-art SVG"] },
    license: "Free hosted web tool (MIYADAIKU, tools.oyasumi-gamedev.com/rokehan); exports commercial with OpenStreetMap (ODbL) + elevation attribution; exports may not be resold as assets",
    when_to_use: "Instant real-location blockout/background: type a place, get that city block in 3D from OpenStreetMap + elevation (buildings/roads/trees/terrain), manga line/tone render, GLB/FBX/OBJ export in about a minute; free, no signup, English UI",
    boundary_cases: "SLOT: third-party hosted browser tool, manual export only, no API — not wired, availability not guaranteed (CNF-031). Extruded footprints with mapped-or-guessed heights, no facades/textures/PBR: blockout/background grade, dress with MapSynth/Poly Haven. OSM + elevation attribution required on use. Sister tools Background Gacha (procedural interiors) and World Gacha (fictional worlds) by same author are NOT cataloged here. NOT fictional/editable world authoring (sdf-world), NOT streaming tiles (Cesium), NOT Blender OSM import (blosm preset)",
    status: "slot", paid: false, url: "https://tools.oyasumi-gamedev.com/rokehan/", conflict: "CNF-031" }),
  // ---- Stylized planet world source: Tiny Planet (CNF-032) ----
  T({ id: "tiny-planet", label: "Tiny Planet (procedural stylized planet, browser)", phases: ["world"],
    asset_types: ["world","environment"], styles: ["stylized"], host: "runtime",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L2", editability: "params", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["seed / preset / params (browser GUI, seed in URL)"], out: ["planet.glb (vertex colors, instanced props, params in extras)","settings.json"] },
    license: "NO LICENSE file in lasseastrup/Tinyplanet (Oct 2026) — all rights reserved by default; hosted tool / exported GLB is the safer path, embedding the generator code in a shipped game needs author permission or license clarification (CNF-032)",
    when_to_use: "Seeded stylized planet/diorama worlds: geodesic terrain, climate/biome model, oceans/lava, atmosphere scattering, clouds, rings/moons, villages/forests; 13 presets, deterministic seed-in-URL, flight prototype; GLB + settings JSON export, DOM-free generator embeddable in Three.js",
    boundary_cases: "SLOT: license gate (CNF-032) — no LICENSE, do not vendor/embed code into a shipped game without permission. Hosted browser tool, manual export, not wired. Stylized vertex-color look, no PBR/facades. NOT real-location blockout (Location Scout), NOT splat planet (mote), NOT authored SDF scene (sdf-world), NOT closed Pocket Factory",
    status: "slot", paid: false, url: "https://lasseastrup.github.io/Tinyplanet/", conflict: "CNF-032" }),
  // ---- Paid apps NOT owned (Jerry-directed category, 2027-01-02) ----
  // Cataloged for gap analysis only: paid=true hard-filters zero-spend
  // jobs, owned=false records no purchase, nothing installs or spends.
  T({ id: "greenlight-forge", label: "GreenLight Forge (agent-written native GPU VFX/film shots) — NOT OWNED", phases: ["qa","export"],
    asset_types: "*", styles: ["realistic","stylized"], host: "desktop",
    profile: { speed: "fast", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: false, cost_usd: 0, gpu: true },
    contracts: { in: ["shot brief + original product/logo files (coding agent writes Metal/CUDA/WebGPU/JS per shot)"], out: ["SDR video <=1080p free / 8K+HDR+EXR Pro","interactive web scene / browser game","baked FX sprite sheets"] },
    license: "Custom GreenLight Forge License 1.0 (wpsoul/greenlight-forge, Dec 21 2026); output yours incl. commercial; free 1080p SDR no watermark, Pro $69/yr or $199 lifetime for >1080p/8K/10-bit HDR/EXR passes",
    when_to_use: "USE WHEN: agent-native simulation/VFX or film shots (smoke, liquid, glass, explosions) with takes/versions and segment re-rendering (change one element, only affected frames redraw), or baking game FX sprite sheets. Gap it fills: fframes/Remotion are code-rendered video, symplect3d is offline QA, Bob renders stills — nothing in the roster does agent-written native sim shots with takes + incremental re-render",
    boundary_cases: "NOT OWNED (owned=false, CNF-033): not purchased, not installed (npx greenlight-forge, Node+FFmpeg), no spend without Jerry's word; zero-spend jobs hard-filter it. NOT for game assets/mesh generation. Forge ships NO renderer — the agent writes simulation/lighting/renderer per shot, quality = agent's GPU code; 10x Cycles / 20x Houdini claims unverified (no scene/samples/hardware published). A770 is the weak path: native = Metal (Mac) or CUDA (NVIDIA), Intel gets WebGPU/JS only. NOT >1080p/HDR/EXR on free tier",
    status: "slot", paid: true, owned: false, url: "https://github.com/wpsoul/greenlight-forge", conflict: "CNF-033" }),
  T({ id: "auto-building", label: "Auto-Building 2.0 (procedural detailed buildings, Blender) — NOT OWNED", phases: ["world","mesh_gen"],
    asset_types: ["building","environment","world"], styles: ["stylized","realistic"], host: "desktop",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["simple blockout mesh / footprint + parts collections or presets (Blender 5.2+ GUI)"], out: ["detailed editable building .blend","baked game-engine export"] },
    license: "Paid Blender add-on (Julien Gauthier, Superhive; $25 base, editions higher, ~$45 Full per promo — unverified); Geometry Nodes, requires Blender 5.2+; docs auto-building.readthedocs.io",
    when_to_use: "USE WHEN: art-directed detailed buildings from a blockout mesh — walls/windows/doors/trims/roofs procedurally placed from own parts or 82 presets/14 styles (Full), 14 standalone Auto tools (Auto-Roof/Trim/Pipe...), bake + game-engine export. Gap it fills: GeoMeshy is structured/scripted, Location Scout gives plain real blocks, blosm imports OSM — none dresses a blockout into a detailed editable building; pairs with a Location Scout footprint",
    boundary_cases: "NOT OWNED (owned=false, CNF-034): not purchased, not installed, disabled Blender preset, no spend without Jerry's word; zero-spend jobs hard-filter it. NOT for characters/props. NOT Blender <5.2 (desktop version unrecorded, same gate family as Tambora 5.3). Preset quality unverified here; GUI artist tool, not a headless pipeline stage yet",
    status: "slot", paid: true, owned: false, url: "https://superhivemarket.com/products/auto-building", conflict: "CNF-034" }),
];

export interface JobConstraints {
  asset_type: AssetType; style?: string; quality_target?: QualityTarget;
  time_budget_min?: number; interaction?: Interaction; spend_cap_usd?: number;
  editability?: "none" | "params" | "full"; target_engine?: EngineTarget;
  exact_dimensions?: boolean; printable?: boolean; shippable?: boolean;
  /** World must be a real place (address/coords), not fictional:
   * Location Scout (OSM blockout) wins world phase over sdf-world. */
  real_location?: boolean;
  hosts_available?: Array<ToolDecl["host"]>;
}
export type ToolStatus = "ready" | "slot" | "watchlist" | "bypassed";
/** Effective status: explicit status wins; legacy slot_only = slot;
 * everything else is a wired/ready tool. */
export function toolStatus(tool: ToolDecl): ToolStatus {
  return tool.status ?? (tool.slot_only ? "slot" : "ready");
}
export interface RouteCandidate {
  tool_id: string; score: number; eligible: boolean; reason: string;
  status: ToolStatus; conflict: string | null; paid: boolean;
}
export interface RoutePick {
  phase: Phase; tool_id: string | null; why: string; runner_up: string | null;
  /** Honesty fields: a pick is never presented without its status.
   * status/conflict describe the top pick, runner_up_* the fallback. */
  status: ToolStatus | null; conflict: string | null;
  runner_up_status: ToolStatus | null; runner_up_conflict: string | null;
  pinned: boolean; warnings: string[]; candidates: RouteCandidate[];
}

const INTERACTION_CEILING: Record<Interaction, number> = { auto: 1, gates: 2, hands_on: 3 };
const level = (i: string) => Number(i.slice(1));

/** BM25 recall over registry cards (stage 1; decision layer reranks). */
export function bm25Shortlist(query: string, tools: ToolDecl[] = TOOL_REGISTRY, topK = 12):
  Array<{ tool_id: string; score: number; status: ToolStatus; conflict: string | null }> {
  const docs = tools.map((t) => `${t.id} ${t.label} ${t.phases.join(" ")} ${t.when_to_use} ${t.boundary_cases}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const terms = [...new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))];
  const avgLen = docs.reduce((a, d) => a + d.length, 0) / Math.max(1, docs.length);
  return tools.map((t, i) => {
    let score = 0;
    for (const term of terms) {
      const tf = docs[i].filter((w) => w === term).length;
      if (!tf) continue;
      const df = docs.filter((d) => d.includes(term)).length;
      const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
      score += idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * docs[i].length / avgLen));
    }
    return { tool_id: t.id, score: Math.round(score * 1000) / 1000,
      status: toolStatus(t), conflict: t.conflict ?? null };
  }).sort((a, b) => b.score - a.score).slice(0, topK);
}

function domainBoost(tool: ToolDecl, phase: Phase, c: JobConstraints): { boost: number; why: string } {
  const organic = c.asset_type === "character" || c.asset_type === "creature";
  const structured = ["building", "environment", "vehicle"].includes(c.asset_type);
  if (phase === "mesh_gen") {
    if ((c.exact_dimensions || c.printable || c.asset_type === "mechanical") && tool.id === "sculta")
      return { boost: 50, why: "exact dims/mechanical niche" };
    if ((c.exact_dimensions || c.printable || c.asset_type === "mechanical") && tool.id === "bob")
      return { boost: 40, why: "agent-first hard-surface .pipe niche (Sculta-Pipe compatible, probe-gated ready, CNF-028)" };
    if (organic && tool.id === "trellis2") return { boost: 50, why: "organic/character hero niche" };
    // MPFB2 slot runner-up for characters; wins when editable source is
    // required (TRELLIS.2 output is not editable and hard-filters out).
    if (c.asset_type === "character" && tool.id === "mpfb2")
      return c.editability === "full"
        ? { boost: 50, why: "editable clean-topology rigged human base niche (slot, CNF-029)" }
        : { boost: 40, why: "parametric rigged human base niche (slot runner-up to TRELLIS.2 hero, CNF-029)" };
    if (structured && tool.id === "geomeshy") return { boost: 50, why: "structured procedural niche" };
    // Auto-Building: paid-not-owned slot runner-up for buildings only;
    // zero-spend jobs hard-filter it before scoring matters (CNF-034).
    if (c.asset_type === "building" && tool.id === "auto-building")
      return { boost: 40, why: "art-directed detailed building from blockout niche (paid slot, NOT OWNED, CNF-034)" };
    if (c.editability === "full" && tool.profile.editability === "full") return { boost: 20, why: "editable source required" };
  }
  // Real place requested: Location Scout (OSM blockout slot) is the pick
  // and sdf-world's fictional-authoring boost stands down; otherwise
  // sdf-world keeps +50 and Location Scout is the eligible runner-up.
  if (phase === "world" && tool.id === "location-scout")
    return c.real_location
      ? { boost: 50, why: "real-location OSM city-block blockout niche (slot, CNF-031)" }
      : { boost: 40, why: "real-location OSM blockout niche (slot runner-up to sdf-world, CNF-031)" };
  if (phase === "world" && tool.id === "sdf-world" && !c.real_location) return { boost: 50, why: "SDF scene-graph world niche" };
  // Tiny Planet: eligible world slot below sdf-world (+50 fictional) and
  // Location Scout (+40/+50 real place); license-gated (CNF-032).
  if (phase === "world" && tool.id === "tiny-planet")
    return { boost: 30, why: "seeded stylized planet/diorama niche (slot, license gate CNF-032)" };
  if (phase === "mesh_gen" && c.asset_type === "world" && tool.id === "sdf-world")
    return { boost: 50, why: "world asset is authored as an SDF scene graph" };
  // World only: environment QA stays on ready threejs/gltf-transform;
  // symplect3d is a slot (CNF-014) and must not win environment QA.
  if (phase === "qa" && c.asset_type === "world" && tool.id === "symplect3d")
    return { boost: 50, why: "deterministic Beauty/Clay QA pair niche" };
  if (phase === "cleanup" && c.asset_type === "world" && tool.id === "libfive-fidget")
    return { boost: 50, why: "manifold dual-contouring bake of the SDF world" };
  if (phase === "texture" && tool.id === "mapsynth" && !organic) return { boost: 50, why: "tileable PBR niche" };
  if (phase === "rig" && organic && tool.id === "unirig") return { boost: 50, why: "auto-rig niche" };
  if (phase === "animate" && organic && tool.id === "mesh2motion") return { boost: 50, why: "CC0 clip niche" };
  if (phase === "animate" && c.asset_type === "character" && tool.id === "handcraft")
    return { boost: 40, why: "finger/hand animation layer niche (slot runner-up to Mesh2Motion body clips, CNF-030)" };
  if (phase === "export" && c.target_engine === "foreplay" && tool.id === "foreplay")
    return { boost: 50, why: "pinned experimental engine target" };
  if (phase === "export" && (c.target_engine === "threejs" || c.target_engine === "opengame") && tool.id === "threejs")
    return { boost: 50, why: "web runtime target" };
  return { boost: 0, why: "" };
}

export function routePhase(phase: Phase, c: JobConstraints, pin?: string | null,
  tools: ToolDecl[] = TOOL_REGISTRY): RoutePick {
  const quality = c.quality_target ?? "standard";
  const ceiling = INTERACTION_CEILING[c.interaction ?? "gates"];
  const candidates: RouteCandidate[] = tools.filter((t) => t.phases.includes(phase)).map((tool) => {
    const reasons: string[] = [];
    const status = toolStatus(tool);
    let eligible = true;
    if (tool.asset_types !== "*" && !tool.asset_types.includes(c.asset_type)) { eligible = false; reasons.push("asset_type mismatch"); }
    if (level(tool.profile.interaction) > ceiling) { eligible = false; reasons.push(`interaction ${tool.profile.interaction} exceeds ${c.interaction ?? "gates"}`); }
    if (c.hosts_available && !c.hosts_available.includes(tool.host)) { eligible = false; reasons.push(`host ${tool.host} unavailable`); }
    if (c.spend_cap_usd !== undefined && tool.profile.cost_usd > c.spend_cap_usd) { eligible = false; reasons.push("over spend cap"); }
    if (c.spend_cap_usd !== undefined && c.spend_cap_usd <= 0 && tool.paid) {
      eligible = false; reasons.push("paid tool excluded by spend_cap_usd 0");
    }
    if (c.editability === "full" && tool.profile.editability === "none") { eligible = false; reasons.push("output not editable"); }
    if (status === "watchlist" || status === "bypassed") {
      eligible = false;
      reasons.push(`status ${status}${tool.conflict ? ` (see CONFLICTS.md#${tool.conflict})` : ""}: not runnable here`);
    }
    const { boost, why } = domainBoost(tool, phase, c);
    let score = boost;
    if (status === "slot") score -= 15; // cataloged, not wired: ready tools win ties
    score += tool.profile.speed === "fast" ? 6 : tool.profile.speed === "medium" ? 3 : 0;
    score += quality === "hero" && tool.profile.quality_ceiling === "hero" ? 10
      : quality === "draft" && tool.profile.speed === "fast" ? 10 : 4;
    score -= tool.profile.cost_usd * 20;
    if (why) reasons.push(why);
    return { tool_id: tool.id, score: Math.round(score * 100) / 100, eligible,
      reason: reasons.join("; ") || "eligible", status, conflict: tool.conflict ?? null,
      paid: tool.paid === true };
  }).sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score);

  const warnings: string[] = [];
  const assemble = (top: RouteCandidate | null, runnerUp: RouteCandidate | null,
    why: string, pinned: boolean): RoutePick => {
    // A slot top pick is always called out: cataloged, not wired.
    if (top && top.status === "slot")
      warnings.push(`top pick ${top.tool_id} is slot (cataloged, not wired${top.conflict ? `; see CONFLICTS.md#${top.conflict}` : ""})`);
    return { phase, tool_id: top?.tool_id ?? null, why,
      runner_up: runnerUp?.tool_id ?? null,
      status: top?.status ?? null, conflict: top?.conflict ?? null,
      runner_up_status: runnerUp?.status ?? null,
      runner_up_conflict: runnerUp?.conflict ?? null,
      pinned, warnings, candidates };
  };
  if (pin) {
    const pinned = candidates.find((x) => x.tool_id === pin);
    if (!pinned) warnings.push(`pin ${pin} does not serve phase ${phase}; pin ignored, router pick used`);
    else {
      if (!pinned.eligible) warnings.push(`pin ${pin} violates hard filter (${pinned.reason}); honoring pin per user-pin rule`);
      return assemble(pinned,
        candidates.find((x) => x.tool_id !== pin && x.eligible) ?? null, "user pin", true);
    }
  }
  const eligible = candidates.filter((x) => x.eligible);
  const top = eligible[0] ?? null;
  return assemble(top, eligible[1] ?? null,
    top ? `router: ${top.reason}` : "no eligible tool for phase under constraints", false);
}

export function routeJob(c: JobConstraints, pins: Partial<Record<Phase, string>> = {},
  phases?: Phase[]): RoutePick[] {
  const list = phases ?? (c.asset_type === "world"
    ? ["world", "texture", "qa", "export"] as Phase[]
    : ["mesh_gen", "cleanup", "texture", "rig", "animate", "qa", "export"] as Phase[]);
  return list.map((p) => routePhase(p, c, pins[p] ?? null));
}
