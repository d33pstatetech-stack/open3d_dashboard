/**
 * Curated Tech Stack catalog (75 tools, 7 categories; 7th is
 * Paid apps — not owned, Jerry-directed 2027-01-02).
 *
 * Curated metadata only: category, keywords, bullets, relations,
 * depends_on and probe specs. Live fields (license warnings, status,
 * conflict, paid, disabled, adapter/action state) are merged from the
 * source registries in tech-stack.ts at request time — where this file
 * and a source registry disagree, the source registry wins, so license
 * warnings and status cannot drift. Curated from the Dec 31, 2026
 * tech-stack curation pass; OpenGame is exactly one siloed entry (its
 * 472 templates are internal to it, not dashboard registry entries).
 *
 * Excluded forever, never cataloged: OpenMoonRay, Babylon.js,
 * dream-textures, paywalled Poly Haven ZIP.
 */
export type TechStackStatusKind =
  | "ready" | "configured" | "remote" | "slot" | "watchlist"
  | "bypassed" | "disabled" | "reference";

export type TechStackProbe =
  | { kind: "adapter"; adapterId: string }
  | { kind: "action"; actionId: string; detectedOnly?: boolean; remoteOnly?: boolean; configuredDetail?: string;
      /** Action's configured means a real version probe passed (bob
       * CNF-028), so configured+verified green-checks. Presence-only
       * actions must never set this. */
      verifiedAction?: boolean }
  | { kind: "env_executable"; env: string; names: string[]; detectedOnly?: boolean; detectedLabel?: string }
  | { kind: "path_executable"; names: string[] }
  | { kind: "skill_dir"; skillId: string }
  | { kind: "node_module"; pkg: string }
  | { kind: "file"; rel: string; label: string }
  | { kind: "env_presence"; envs: string[] }
  | { kind: "none"; label: string };

export interface TechStackCatalogEntry {
  id: string; name: string; category: string;
  keywords: string[]; bullets: string[]; license: string;
  url: string | null; paid: boolean; owned?: boolean; conflict: string | null;
  statusKind: TechStackStatusKind; statusLabel: string; surfaces: string[];
  skills: Array<{ id: string; label: string }>;
  integratesWith: string[];
  mcpServers: Array<{ id: string | null; label: string }>;
  similar: string[]; dependsOn: string[]; probe: TechStackProbe;
  installedEvidence: string;
}

export const TECH_STACK_CATEGORIES = [
  {
    "id": "generate",
    "label": "Generate",
    "description": "Create meshes, textures and worlds from images, scripts and fields."
  },
  {
    "id": "world-terrain",
    "label": "World & Terrain",
    "description": "SDF scene graphs, terrain, splat worlds and the editors that author them."
  },
  {
    "id": "edit-convert",
    "label": "Edit & Convert",
    "description": "DCC finishing, mesh cleanup, packaging and format conversion."
  },
  {
    "id": "rig-animate",
    "label": "Rig & Animate",
    "description": "Auto-rigging and clip retargeting for characters."
  },
  {
    "id": "view-render",
    "label": "View & Render",
    "description": "Runtimes, viewers, offline renderers and engine targets that consume assets."
  },
  {
    "id": "agents-mcp-services",
    "label": "Agents, MCP & Services",
    "description": "Agent skills, MCP servers, remote GPU and decision services."
  },
  {
    "id": "paid-not-owned",
    "label": "Paid apps \u2014 not owned",
    "description": "Paid tools Jerry has NOT bought: cataloged for gap analysis only (what they fill, when to use, what not to use them for). Nothing here installs or spends without his word."
  }
] as const;

export const TECH_STACK_CATALOG: TechStackCatalogEntry[] = [
  {
    "id": "trellis2",
    "name": "TRELLIS.2",
    "category": "generate",
    "keywords": [
      "image-to-3D",
      "PBR GLB",
      "remote GPU"
    ],
    "bullets": [
      "Hero organic/character mesh from a reference image with baked PBR; pipeline stage outputs raw/model_raw.glb.",
      "Runs on Modal (L40S) via headless ComfyUI workflow; ~$0.05/run estimate, spend confirmation required in the dashboard.",
      "Not for exact-dimension mechanical parts, editable source, or watertight/printable output.",
      "License trap: MIT code/weights, but stock pipeline pulls nvdiffrast/nvdiffrec (NVIDIA non-commercial), RMBG-2.0 (CC BY-NC 4.0) and gated DINOv3."
    ],
    "license": "MIT code/weights; sub-model traps (see bullets)",
    "url": "https://github.com/microsoft/TRELLIS.2",
    "paid": true,
    "conflict": "CNF-009",
    "statusKind": "remote",
    "statusLabel": "ready (pipeline); AI Workers endpoint unconfigured",
    "surfaces": [
      "Pipeline registry/router",
      "Pipeline stages",
      "AI Workers"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      },
      {
        "id": "phase-mesh-gen",
        "label": "phase-mesh-gen"
      },
      {
        "id": "domain-character",
        "label": "domain-character"
      }
    ],
    "integratesWith": [
      "comfyui",
      "modal",
      "unirig",
      "gltf-transform",
      "triposg"
    ],
    "mcpServers": [],
    "similar": [
      "triposg",
      "geomeshy"
    ],
    "dependsOn": [
      "modal"
    ],
    "probe": {
      "kind": "file",
      "rel": "tools/pipeline/modal_trellis2.py",
      "label": "bundled Modal stage script"
    },
    "installedEvidence": "Pipeline stage wired: tools/pipeline/modal_trellis2.py + workflow_api.json; Modal token presence checked via Settings catalog"
  },
  {
    "id": "geomeshy",
    "name": "GeoMeshy",
    "category": "generate",
    "keywords": [
      "procedural 3D",
      "Rhai scripts",
      "GLB/OBJ/STL"
    ],
    "bullets": [
      "Deterministic CPU geometry engine: .geo declarations and .rhai scripts become GLB, OBJ, STL, HTML viewer, PNG contact sheet and JSON report.",
      "Router pick for structured procedural assets (buildings, environments, vehicles, props) with named parts, LOD, collision and parametric variants.",
      "No core image-to-3D path; image routes A/B/C in the adapter are unavailable/unverified placeholders.",
      "Ships its own MCP server (read-only by default, four tools; --allow-build adds eight more)."
    ],
    "license": "MIT",
    "url": "https://github.com/LucasLuchetta/GeoMeshy",
    "paid": false,
    "conflict": "CNF-013",
    "statusKind": "ready",
    "statusLabel": "ready",
    "surfaces": [
      "Pipeline registry/router",
      "Adapter",
      "Commands"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      },
      {
        "id": "phase-mesh-gen",
        "label": "phase-mesh-gen"
      },
      {
        "id": "domain-environment",
        "label": "domain-environment"
      },
      {
        "id": "domain-mechanical",
        "label": "domain-mechanical"
      }
    ],
    "integratesWith": [
      "mapsynth",
      "gltf-transform",
      "threejs",
      "sculta"
    ],
    "mcpServers": [
      {
        "id": "geomeshy",
        "label": "geomeshy"
      }
    ],
    "similar": [
      "sculta",
      "trellis2",
      "blender"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "adapter",
      "adapterId": "geomeshy"
    },
    "installedEvidence": "Built-in adapter with binary resolution + health probe (geomeshy --version, version regex); capabilities doc absent from VM copy (CNF-013)"
  },
  {
    "id": "sculta",
    "name": "Sculta",
    "category": "generate",
    "keywords": [
      "exact-dimension CAD",
      "watertight solids",
      "STEP/STL"
    ],
    "bullets": [
      "Watertight hard-surface/mechanical solids with exact dims from sculta-pipe scripts; outputs GLB, STEP and STL.",
      "Router pick for mechanical/printable parts and fast blockout; not characters/organic, no sculpt/rig, weak UVs (triplanar or Blender unwrap).",
      "Pure-Rust headless engine with CLI and MCP surface upstream; dashboard registers it in the router only, no adapter yet.",
      "Pin version: MIT from v0.6.0 (Dec 28, 2026); older material GPL-3.0."
    ],
    "license": "MIT (pin version; older GPL-3.0 material)",
    "url": "https://github.com/wrong-nebula/sculta",
    "paid": false,
    "conflict": null,
    "statusKind": "slot",
    "statusLabel": "ready (router declaration; no adapter)",
    "surfaces": [
      "Pipeline registry/router"
    ],
    "skills": [
      {
        "id": "phase-mesh-gen",
        "label": "phase-mesh-gen"
      },
      {
        "id": "domain-mechanical",
        "label": "domain-mechanical"
      }
    ],
    "integratesWith": [
      "geomeshy",
      "mapsynth",
      "blender",
      "gltf-transform"
    ],
    "mcpServers": [],
    "similar": [
      "bob",
      "geomeshy",
      "libfive-fidget",
      "openscad-mcp"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "path_executable",
      "names": [
        "sculta"
      ]
    },
    "installedEvidence": "none \u2014 router declaration only; no binary detection in the app"
  },
  {
    "id": "bob",
    "name": "Bob",
    "category": "generate",
    "keywords": [
      "agent-first CAD",
      ".pipe scripts",
      "path tracing"
    ],
    "bullets": [
      "Agent-first 3D modeling/lighting/path-tracing engine in one ~1.3MB MIT binary, no dependencies, native Linux/Windows/macOS (+FBX/GPU variants); .pipe scripts are Sculta-Pipe compatible and `bob spec` (~3.6KB) is the agent-facing language reference.",
      "Per-part checks (watertight/holes/volume/bounds), exports GLB/STL/OBJ/3MF/STEP/USDZ, PNG/GIF/video path-traced renders, shell + MCP server (tools/mcp in repo), batch variants.",
      "Dashboard: BOB_BIN or PATH detection with a real `bob version` probe \u2014 green check only when the probe passes on this host; eval action runs a .pipe in an allowlisted root to a sibling _bob.glb (--scene, 60s cap). Binary is not bundled; verify its SHA256 on install.",
      "Caveats: repo created Dec 18, 2026, v2.0 released Jan 1, 2027 (~5,656 stars then) \u2014 young and fast-moving, pin version+checksum. Benchmarks are startup-dominated (245x Blender), ~2x Sculta average with 4x less memory, and an outside-corpus test showed slow tail-latency outliers.",
      ".pipe is code: load() can read mesh files the server can read, so only run trusted scripts. MCP registry entry is disabled by default until tools/mcp/bob-mcp.py is reviewed (CNF-028)."
    ],
    "license": "MIT (Bndrwe/bob v2.0)",
    "url": "https://github.com/Bndrwe/bob",
    "paid": false,
    "conflict": "CNF-028",
    "statusKind": "ready",
    "statusLabel": "ready when the bob version probe passes (BOB_BIN or PATH); binary not bundled (CNF-028)",
    "surfaces": [
      "Pipeline registry/router",
      "Actions",
      "MCP registry (disabled)"
    ],
    "skills": [
      {
        "id": "phase-mesh-gen",
        "label": "phase-mesh-gen"
      },
      {
        "id": "domain-mechanical",
        "label": "domain-mechanical"
      }
    ],
    "integratesWith": [
      "sculta",
      "geomeshy",
      "blender",
      "gltf-transform"
    ],
    "mcpServers": [
      {
        "id": null,
        "label": "Bob MCP (tools/mcp/bob-mcp.py, disabled by default)"
      }
    ],
    "similar": [
      "sculta",
      "geomeshy",
      "blender",
      "symplect3d"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "action",
      "actionId": "bob",
      "verifiedAction": true
    },
    "installedEvidence": "Actions detection: BOB_BIN (no PATH fallback when set) or bob on PATH, then spawn `bob version` argv-only with timeout; green only on exit 0 + `bob <version>` line. Absent/probe-failed never verifies (CNF-028)"
  },
  {
    "id": "mpfb2",
    "name": "MPFB2",
    "category": "generate",
    "keywords": [
      "parametric human",
      "MakeHuman",
      "rigged base mesh",
      "CC0 output"
    ],
    "bullets": [
      "Parametric human generator inside Blender (makehumancommunity/mpfb2): age/build/face/proportion sliders, skin/eyes/hair/clothes asset packs, rig + skinning weights + finger bones included.",
      "The clean-topology, properly rigged human base TRELLIS.2 does not give: editable source, re-dialable proportions, commercial-clean CC0 assets/output (code is GPL). CPU-only, Blender 4.2+ extension.",
      "Router: slot runner-up to TRELLIS.2 for character mesh_gen; wins when editable source is required. Rig phase covers only its own generated human, not arbitrary meshes (UniRig).",
      "Limits: generic slider human \u2014 no photo likeness from a reference image, MakeHuman faces read as MakeHuman; not creatures. Pairs with Handcraft, whose finger clips need the finger bones MPFB2 rigs have.",
      "Slot only here: disabled Blender preset, not installed or verified, desktop Blender version unrecorded (CNF-029) \u2014 never green-checks from this tab."
    ],
    "license": "GPL code; CC0 assets/output",
    "url": "https://github.com/makehumancommunity/mpfb2",
    "paid": false,
    "conflict": "CNF-029",
    "statusKind": "slot",
    "statusLabel": "slot (disabled Blender preset; Blender 4.2+ required, not installed)",
    "surfaces": [
      "Pipeline registry/router",
      "Blender presets"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      },
      {
        "id": "phase-mesh-gen",
        "label": "phase-mesh-gen"
      },
      {
        "id": "domain-character",
        "label": "domain-character"
      }
    ],
    "integratesWith": [
      "blender",
      "handcraft",
      "mesh2motion",
      "gltf-transform"
    ],
    "mcpServers": [
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      },
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [
      "trellis2",
      "unirig"
    ],
    "dependsOn": [
      "blender"
    ],
    "probe": {
      "kind": "none",
      "label": "Blender 4.2+ extension not installed or probed; no Blender on VM (CNF-029)"
    },
    "installedEvidence": "none \u2014 cataloged slot + disabled preset only; no probe can verify it on this host"
  },
  {
    "id": "mapsynth",
    "name": "MapSynth",
    "category": "generate",
    "keywords": [
      "tileable PBR",
      "procedural materials",
      "preset + seed"
    ],
    "bullets": [
      "Procedural material generator: preset + seed -> tileable albedo/normal/roughness/height PBR set, grown from math (bark, rock, ground, masonry).",
      "Textures untextured GeoMeshy/Sculta output and retextures variants; not character skin/face or unique non-tileable hero surfaces.",
      "A/B, fit, marks and oracle commands compare against Poly Haven CC0 reference scans downloaded into a scan directory.",
      "Pipeline texture stage runs the local mapsynth binary; UV contract: GeoMeshy auto-UV ok, Sculta needs triplanar/Blender unwrap, never over TRELLIS baked textures."
    ],
    "license": "MPL-2.0",
    "url": "https://github.com/xirtus/mapsynth",
    "paid": false,
    "conflict": null,
    "statusKind": "ready",
    "statusLabel": "ready",
    "surfaces": [
      "Pipeline registry/router",
      "Pipeline stages",
      "Adapter",
      "External Assets"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      },
      {
        "id": "phase-uv-material",
        "label": "phase-uv-material"
      },
      {
        "id": "domain-environment",
        "label": "domain-environment"
      }
    ],
    "integratesWith": [
      "geomeshy",
      "sculta",
      "poly-haven",
      "foreplay",
      "gltf-transform"
    ],
    "mcpServers": [],
    "similar": [
      "poly-haven",
      "matsynth-dataset"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "adapter",
      "adapterId": "mapsynth"
    },
    "installedEvidence": "Built-in adapter: binary resolution + health probe (mapsynth list, output regex); clone can be a read-only root"
  },
  {
    "id": "triposg",
    "name": "TripoSG",
    "category": "generate",
    "keywords": [
      "image-to-3D",
      "geometry only",
      "remote GPU"
    ],
    "bullets": [
      "Lighter image-to-3D shape synthesis with rectified flow; geometry only, no texture \u2014 TRELLIS.2 adds PBR.",
      "Remote CUDA, >=8GB VRAM; AI Workers catalog entry, no endpoint configured.",
      "License trap: MIT code/weights, but demo RMBG-1.4 is non-commercial (swap BiRefNet); optional FlashVDM (Tencent license, EU/UK/KR excluded) and diso (CC BY-NC) \u2014 avoid for commercial."
    ],
    "license": "MIT code/weights; demo/optional deps non-commercial",
    "url": "https://github.com/VAST-AI-Research/TripoSG",
    "paid": true,
    "conflict": "CNF-009",
    "statusKind": "remote",
    "statusLabel": "remote-unconfigured",
    "surfaces": [
      "AI Workers"
    ],
    "skills": [],
    "integratesWith": [
      "trellis2",
      "runpod",
      "gradio"
    ],
    "mcpServers": [],
    "similar": [
      "trellis2",
      "vggt"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "no endpoint configured in dashboard"
    },
    "installedEvidence": "none"
  },
  {
    "id": "vggt",
    "name": "VGGT",
    "category": "generate",
    "keywords": [
      "multi-view geometry",
      "camera poses",
      "depth + point clouds"
    ],
    "bullets": [
      "Visual Geometry Grounded Transformer: camera poses, depth and point clouds from a few photos in one pass (COLMAP-style, learned).",
      "Remote CUDA; memory scales with frame count (~40-80 frames at 24GB). AI Workers entry, no endpoint configured.",
      "License trap: VGGT License prohibits military/ITAR, critical infra, transport and heavy machinery; default weights CC BY-NC 4.0, commercial needs gated VGGT-1B-Commercial."
    ],
    "license": "VGGT License; default weights CC BY-NC 4.0",
    "url": "https://github.com/facebookresearch/vggt",
    "paid": true,
    "conflict": "CNF-009",
    "statusKind": "remote",
    "statusLabel": "remote-unconfigured",
    "surfaces": [
      "AI Workers"
    ],
    "skills": [],
    "integratesWith": [
      "depth-anything-3",
      "runpod",
      "gradio"
    ],
    "mcpServers": [],
    "similar": [
      "depth-anything-3"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "no endpoint configured in dashboard"
    },
    "installedEvidence": "none"
  },
  {
    "id": "depth-anything-3",
    "name": "Depth Anything 3",
    "category": "generate",
    "keywords": [
      "depth estimation",
      "multi-view",
      "photo-to-3D"
    ],
    "bullets": [
      "ByteDance multi-view geometry model recovering depth and visual space from any views; photo-to-3D building block overlapping VGGT with friendlier terms.",
      "Remote CUDA, ~2-12GB+ VRAM by variant. AI Workers entry, no endpoint configured.",
      "License split: Small/Base/Mono-Large/Metric-Large Apache 2.0; Large/Giant/Nested CC BY-NC 4.0 (Large-1.1 labels conflict \u2014 treat as NC)."
    ],
    "license": "Apache 2.0 (small variants) / CC BY-NC 4.0 (large)",
    "url": "https://github.com/ByteDance-Seed/Depth-Anything-3",
    "paid": true,
    "conflict": "CNF-009",
    "statusKind": "remote",
    "statusLabel": "remote-unconfigured",
    "surfaces": [
      "AI Workers"
    ],
    "skills": [],
    "integratesWith": [
      "vggt",
      "runpod",
      "gradio"
    ],
    "mcpServers": [],
    "similar": [
      "vggt"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "no endpoint configured in dashboard"
    },
    "installedEvidence": "none"
  },
  {
    "id": "hunyuanworld",
    "name": "HunyuanWorld-1.0",
    "category": "generate",
    "keywords": [
      "360\u00b0 world gen",
      "Gaussian splats",
      "text/photo-to-world"
    ],
    "bullets": [
      "Tencent model generating immersive explorable 3D worlds (Gaussian splats) from text or a photo; pairs with the Spark splat viewer.",
      "Remote CUDA; full model 48-80GB class, lite ~24GB. AI Workers entry, no endpoint configured.",
      "Tencent Community License: EU/UK/South Korea excluded, >1M MAU needs separate license, 'Powered by Tencent Hunyuan' marking required."
    ],
    "license": "Tencent Community License",
    "url": "https://github.com/Tencent-Hunyuan/HunyuanWorld-1.0",
    "paid": true,
    "conflict": "CNF-009",
    "statusKind": "remote",
    "statusLabel": "remote-unconfigured",
    "surfaces": [
      "AI Workers"
    ],
    "skills": [],
    "integratesWith": [
      "spark",
      "runpod",
      "gradio",
      "modal"
    ],
    "mcpServers": [],
    "similar": [
      "mote",
      "sdf-world"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "no endpoint configured in dashboard"
    },
    "installedEvidence": "none"
  },
  {
    "id": "comfyui",
    "name": "ComfyUI",
    "category": "generate",
    "keywords": [
      "node-graph generation",
      "headless workflows",
      "image/3D pipelines"
    ],
    "bullets": [
      "Node-graph generation engine; the dashboard runs it headless on Modal with native core nodes to execute the TRELLIS.2 workflow (tools/pipeline/workflow_api.json).",
      "Cloned into the Modal image at build time, not installed locally; ComfyUI stills for concept phase are a stubbed future slice.",
      "GPL-3.0 \u2014 relevant if redistributing a bundled build."
    ],
    "license": "GPL-3.0",
    "url": "https://github.com/Comfy-Org/ComfyUI",
    "paid": false,
    "conflict": null,
    "statusKind": "remote",
    "statusLabel": "ready (remote, inside Modal image)",
    "surfaces": [
      "Pipeline stages"
    ],
    "skills": [
      {
        "id": "image_creation_tools",
        "label": "image_creation_tools"
      },
      {
        "id": "generative_ai_skills",
        "label": "generative_ai_skills"
      }
    ],
    "integratesWith": [
      "trellis2",
      "modal"
    ],
    "mcpServers": [],
    "similar": [],
    "dependsOn": [
      "modal"
    ],
    "probe": {
      "kind": "file",
      "rel": "tools/pipeline/modal_trellis2.py",
      "label": "cloned into the Modal image by the bundled stage script"
    },
    "installedEvidence": "tools/pipeline/modal_trellis2.py clones Comfy-Org/ComfyUI into the Modal image and health-checks its startup"
  },
  {
    "id": "poly-haven",
    "name": "Poly Haven",
    "category": "generate",
    "keywords": [
      "CC0 assets",
      "HDRIs + PBR scans",
      "public API"
    ],
    "bullets": [
      "CC0 (public domain) HDRIs, textures and scanned models via the free Public API, no key; live search/download in External Assets.",
      "Downloads land in an allowlisted root or a MapSynth reference-scan directory with _diff/_nor_gl/_rough/_disp suffixes (DirectX normals rejected).",
      "ToS: unique User-Agent always and visible 'Powered by Poly Haven' credit when surfacing via the live API; SSRF allowlist + throttle + 5-min cache in the proxy.",
      "Live API untested from the VM (mock-tested); desktop verification pending. The paywalled Blender ZIP is excluded \u2014 API only."
    ],
    "license": "Assets CC0; API code AGPL",
    "url": "https://polyhaven.com",
    "paid": false,
    "conflict": "CNF-010",
    "statusKind": "ready",
    "statusLabel": "ready (mock-verified; live untested)",
    "surfaces": [
      "External Assets"
    ],
    "skills": [],
    "integratesWith": [
      "mapsynth",
      "blender"
    ],
    "mcpServers": [],
    "similar": [
      "mapsynth",
      "matsynth-dataset",
      "nvidia-simready"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "file",
      "rel": "server/src/ecosystem.ts",
      "label": "bundled Poly Haven proxy client (live API untested, CNF-010)"
    },
    "installedEvidence": "Server proxy client with host allowlist (api.polyhaven.com + download hosts); no local install needed"
  },
  {
    "id": "matsynth-dataset",
    "name": "MatSynth dataset",
    "category": "generate",
    "keywords": [
      "PBR dataset",
      "reference only",
      "not MapSynth"
    ],
    "bullets": [
      "HuggingFace dataset of PBR materials sharing MapSynth's former name; the MapSynth README states the two have nothing to do with each other.",
      "Reference link only in External Assets \u2014 never fetched, never presented as a MapSynth feature or data source.",
      "Kept solely to prevent name confusion with MapSynth in search results."
    ],
    "license": "Dataset terms on HuggingFace (check per use)",
    "url": "https://huggingface.co/datasets/gvecchio/MatSynth",
    "paid": false,
    "conflict": null,
    "statusKind": "reference",
    "statusLabel": "reference-only",
    "surfaces": [
      "External Assets"
    ],
    "skills": [],
    "integratesWith": [
      "mapsynth"
    ],
    "mcpServers": [],
    "similar": [
      "poly-haven",
      "mapsynth"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "reference dataset, nothing to install"
    },
    "installedEvidence": "none"
  },
  {
    "id": "nvidia-simready",
    "name": "NVIDIA SimReady",
    "category": "generate",
    "keywords": [
      "sim-ready assets",
      "reference link",
      "Omniverse"
    ],
    "bullets": [
      "SimReady asset references linked from External Assets; nothing is fetched server-side.",
      "Check NVIDIA terms per asset before use.",
      "Link-only: no download, proxy or catalog integration in the dashboard."
    ],
    "license": "NVIDIA terms per asset",
    "url": "https://www.nvidia.com/en-us/omniverse/solutions/simready-assets/",
    "paid": false,
    "conflict": null,
    "statusKind": "reference",
    "statusLabel": "reference-only",
    "surfaces": [
      "External Assets"
    ],
    "skills": [],
    "integratesWith": [],
    "mcpServers": [],
    "similar": [
      "poly-haven"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "reference specification, nothing to install"
    },
    "installedEvidence": "none"
  },
  {
    "id": "sdf-world",
    "name": "SDF scene graph (technique)",
    "category": "world-terrain",
    "keywords": [
      "signed distance fields",
      "world graph JSON",
      "collision + bake"
    ],
    "bullets": [
      "One signed-distance scene graph for terrain/caves/architecture/repetition/destruction; the same field renders, collides and bakes.",
      "Own validator + pure-TS evaluator + WGSL codegen in server/src/pipeline/world.ts; collision/placement probes run server-side today (per-point groundHeight, no heightfield endpoint).",
      "Brief-to-graph agent authoring is a slot: the phase-world-sdf/domain-world skill bundle is not installed in .agents/skills (CNF-022).",
      "Not hero characters/props (TRELLIS.2); no native UVs (triplanar/MapSynth on bake); exact likeness of a real place = capture/splats."
    ],
    "license": "Technique (own evaluator/codegen)",
    "url": "https://iquilezles.org/articles/distfunctions/",
    "paid": false,
    "conflict": "CNF-022",
    "statusKind": "ready",
    "statusLabel": "ready (evaluator/codegen); brief stage slot",
    "surfaces": [
      "Pipeline registry/router",
      "World workflow"
    ],
    "skills": [
      {
        "id": "symplect3d",
        "label": "symplect3d"
      },
      {
        "id": "shader-skills",
        "label": "shader-skills"
      }
    ],
    "integratesWith": [
      "three-blocks-sdf",
      "libfive-fidget",
      "mote",
      "symplect3d",
      "mapsynth",
      "trellis2"
    ],
    "mcpServers": [
      {
        "id": "mcp-sdf",
        "label": "mcp-sdf"
      },
      {
        "id": "barro",
        "label": "barro"
      }
    ],
    "similar": [
      "pocket-factory",
      "chisel",
      "isoform",
      "location-scout"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "file",
      "rel": "server/src/pipeline/world.ts",
      "label": "bundled SDF evaluator/codegen"
    },
    "installedEvidence": "Bundled server code: validateSdfGraph/evalSdf/groundHeight/generateWgsl + POST /api/pipeline/world/plan"
  },
  {
    "id": "mote",
    "name": "mote",
    "category": "world-terrain",
    "keywords": [
      "density-field planet",
      "Gaussian splat bricks",
      "WebGPU"
    ],
    "bullets": [
      "Planet-scale orbit-to-pebble vistas: density field -> Gaussian splats with brick LOD (16x16x16 cells).",
      "Splat-bake slot in the world workflow; output viewable in the Spark viewer.",
      "Needs desktop Chrome/Edge 157+ and ~4.18GB VRAM; houses/trees/water/characters not built upstream; days-old and feature-incomplete."
    ],
    "license": "MIT",
    "url": "https://github.com/3merillon/mote",
    "paid": false,
    "conflict": "CNF-016",
    "statusKind": "slot",
    "statusLabel": "slot",
    "surfaces": [
      "Pipeline registry/router",
      "World workflow"
    ],
    "skills": [],
    "integratesWith": [
      "sdf-world",
      "spark",
      "cesium-3dtiles"
    ],
    "mcpServers": [],
    "similar": [
      "pocket-factory",
      "hunyuanworld",
      "cesium-3dtiles",
      "tiny-planet"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "not installed or wired"
    },
    "installedEvidence": "none"
  },
  {
    "id": "pocket-factory",
    "name": "Pocket Factory",
    "category": "world-terrain",
    "keywords": [
      "SDF modeller/engine",
      "single-HTML demos",
      "watchlist"
    ],
    "bullets": [
      "Closed/unreleased SDF modeller + engine (@ty_kra_lab); proof that SDF worlds + GI re-converge in-browser.",
      "Watch only: build on the technique, not this product; claims unverified from public sources.",
      "Router hard-filters it (watchlist); a user pin still wins with a warning."
    ],
    "license": "Closed/unreleased; no public license",
    "url": null,
    "paid": false,
    "conflict": "CNF-015",
    "statusKind": "watchlist",
    "statusLabel": "watchlist",
    "surfaces": [
      "Pipeline registry/router",
      "World workflow"
    ],
    "skills": [],
    "integratesWith": [
      "sdf-world"
    ],
    "mcpServers": [],
    "similar": [
      "mote",
      "womp",
      "unbound-loop",
      "tiny-planet"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "closed/unreleased, nothing to install"
    },
    "installedEvidence": "none"
  },
  {
    "id": "atlas",
    "name": "World Labs Atlas",
    "category": "world-terrain",
    "keywords": [
      "image-driven splat worlds",
      "posed views to SPZ/GLB",
      "paid credits"
    ],
    "bullets": [
      "Proprietary hosted world model (full release Nov 12, 2026; successor to Marble — Marble API discontinued Jan 8, 2027, no migration of accounts/worlds/credits). Pose images (Viewfinder/Chisel), generate views, posedImages2Splats -> Gaussian splat SPZ/PLY, splats2Mesh -> textured GLB + optional box colliders; camera-path video/images too.",
      "Image-driven alternative world source beside the SDF graph path: brief -> Atlas draft splat -> Spark preview -> splats2Mesh GLB+colliders -> dressing/QA/export. Draft-first: draft 500cr ($0.50), refined 5,000cr ($5, ~15-25min), mesh export 500cr, Frameboy 500cr/min at 1,000cr=$1; failed runs free.",
      "Slot only here: needs Jerry's own ATLAS_API_KEY (Settings key slot, empty) + explicit per-run spend confirmation; no client wired, nothing in the dashboard can spend his credits. Paid flag set, so a zero-spend job never routes to it; pin honored with the slot warning.",
      "Surfaces: REST https://api.atlas.worldlabs.ai/api/v2 (6 async tasks: atlasTextToImage, images2PosedRGBD, atlasGenerate, atlasChisel, posedImages2Splats, splats2Mesh; poll/:wait/webhook), CLI @worldlabsai/cli (Node 22+), hosted MCP https://api.atlas.worldlabs.ai/mcp (sign-in based, no API key; registry entry disabled by default).",
      "Limits: splat artifacts on sky/foliage/thin structures/windows; mesh covers camera-visible geometry only and unseen areas are invented — not editable source, not deterministic. Spark (World Labs' own OSS splat renderer) is the dashboard preview path.",
      "Credit-expiry conflict: billing docs say purchased credits never expire, ToS says one year — plan on the shorter limit (CNF-027). Key presence shows configured only, never verified; no probe can green-check a hosted paid service."
    ],
    "license": "Proprietary hosted service (World Labs Atlas; per-credit pay-as-you-go, output rights per World Labs ToS — paid/API access owns output, free access is noncommercial)",
    "url": "https://atlas.worldlabs.ai",
    "paid": true,
    "conflict": "CNF-027",
    "statusKind": "slot",
    "statusLabel": "slot (needs Jerry's ATLAS_API_KEY + per-run spend confirmation; no client wired)",
    "surfaces": [
      "Pipeline registry/router",
      "MCP & Skills registry",
      "Settings API keys",
      "World workflow"
    ],
    "skills": [
      {
        "id": "atlas-splats",
        "label": "atlas-splats (worldlabsai/skills, not installed)"
      },
      {
        "id": "worldlabs-cli",
        "label": "worldlabs-cli (worldlabsai/skills, not installed)"
      }
    ],
    "integratesWith": [
      "spark",
      "sdf-world",
      "mote",
      "cesium-3dtiles"
    ],
    "mcpServers": [
      {
        "id": null,
        "label": "Atlas hosted MCP https://api.atlas.worldlabs.ai/mcp (disabled; sign-in, no API key)"
      }
    ],
    "similar": [
      "mote",
      "pocket-factory",
      "sdf-world"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "env_presence",
      "envs": [
        "ATLAS_API_KEY"
      ]
    },
    "installedEvidence": "ATLAS_API_KEY presence only (Settings secrets store or env) = configured, never verified; no live probe — checking would call Jerry's Atlas account (CNF-027)"
  },
  {
    "id": "location-scout",
    "name": "Location Scout (Dokodemo Rokehan)",
    "category": "world-terrain",
    "keywords": [
      "real city block",
      "OpenStreetMap 3D",
      "manga background",
      "GLB blockout"
    ],
    "bullets": [
      "Free browser tool by MIYADAIKU (tools.oyasumi-gamedev.com/rokehan), no signup, English UI: type a place name/address/coordinates and it builds that real city block in 3D from OpenStreetMap + elevation data — buildings, roads, trees, terrain.",
      "Renders manga line art/screentone and exports PNG, SVG, GLB, FBX or OBJ. Commercial use allowed with OSM (ODbL) + elevation attribution; exported files may not be resold as assets.",
      "Router: world-phase slot — runner-up to sdf-world for fictional worlds, the pick when the job sets real_location (actual address/coords), always with the slot warning. Instant level blockout/reference for real locations; dress the plain geometry with MapSynth/Poly Haven.",
      "Limits: extruded footprints, mapped-or-guessed building heights, no facades/textures/PBR — blockout/background grade, not hero environment. Third-party hosted, manual browser export, no API, availability not guaranteed (CNF-031). Sister tools Background Gacha (interiors) and World Gacha (fictional worlds) are not cataloged.",
      "Slot only here: nothing wired, no probe can verify a hosted web tool — never green-checks from this tab."
    ],
    "license": "Free hosted web tool; exports commercial with OSM (ODbL) + elevation attribution, no reselling exports as assets",
    "url": "https://tools.oyasumi-gamedev.com/rokehan/",
    "paid": false,
    "conflict": "CNF-031",
    "statusKind": "slot",
    "statusLabel": "slot (hosted browser tool, manual export, no API; attribution required)",
    "surfaces": [
      "Pipeline registry/router",
      "World workflow"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      }
    ],
    "integratesWith": [
      "sdf-world",
      "mapsynth",
      "gltf-transform",
      "threejs"
    ],
    "mcpServers": [],
    "similar": [
      "blosm",
      "cesium-3dtiles",
      "geomeshy",
      "sdf-world",
      "atlas"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "hosted browser tool; manual export only, no local detection (CNF-031)"
    },
    "installedEvidence": "none — cataloged slot only; no probe can verify a third-party hosted tool on this host"
  },
  {
    "id": "tiny-planet",
    "name": "Tiny Planet",
    "category": "world-terrain",
    "keywords": [
      "procedural planet",
      "stylized diorama world",
      "biome climate generator",
      "planet GLB export"
    ],
    "bullets": [
      "lasseastrup/Tinyplanet (Oct 2026, TypeScript/Three.js): procedural stylized planet generator in the browser — geodesic terrain, climate/biome model, oceans/lava, atmosphere scattering, clouds, rings and moons, plus tiny diorama worlds with forests and villages.",
      "13 presets, deterministic seed stored in the URL, flight game prototype on the planets. Exports GLB (terrain vertex colors, ocean shell, instanced props/villages, params in extras) and settings JSON; the generator is DOM-free and embeddable in a Three.js project.",
      "Router: world-phase slot at +30 — eligible below sdf-world (+50 fictional authoring) and Location Scout (+40, or +50 pick for real places), always with the slot warning. The seeded planet/diorama gap mote (splat planet) and Pocket Factory (closed) leave.",
      "LICENSE GATE (CNF-032): the repo has no LICENSE file — all rights reserved by default. Using the hosted tool and exported GLBs is the safer path; embedding the generator code in a shipped game needs author permission or a license clarification first.",
      "Slot only here: hosted browser tool, manual export, nothing wired, no probe can verify it — never green-checks from this tab."
    ],
    "license": "No LICENSE file (all rights reserved); hosted tool/GLB export safer, code embedding needs permission (CNF-032)",
    "url": "https://lasseastrup.github.io/Tinyplanet/",
    "paid": false,
    "conflict": "CNF-032",
    "statusKind": "slot",
    "statusLabel": "slot (hosted browser tool, manual export; license gate CNF-032)",
    "surfaces": [
      "Pipeline registry/router",
      "World workflow"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      }
    ],
    "integratesWith": [
      "sdf-world",
      "gltf-transform",
      "threejs"
    ],
    "mcpServers": [],
    "similar": [
      "mote",
      "sdf-world",
      "pocket-factory",
      "location-scout"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "hosted browser tool; manual export only, no local detection (CNF-032)"
    },
    "installedEvidence": "none — cataloged slot only; no probe can verify a third-party hosted tool on this host"
  },
  {
    "id": "magicacsg",
    "name": "MagicaCSG",
    "category": "world-terrain",
    "keywords": [
      "SDF editor",
      "hands-on sculpting",
      "Windows"
    ],
    "bullets": [
      "Hands-on SDF sculpting reference (Ephtracy) with live primitives and path tracing.",
      "Win64 only, OpenGL 4.6; free Demo is noncommercial-personal with NO mesh export \u2014 export is Patreon Beta (old 0.0.1 PLY export is gone).",
      "Router hard-filters it as bypassed here."
    ],
    "license": "Proprietary; free Demo noncommercial, export paid Beta",
    "url": null,
    "paid": true,
    "conflict": "CNF-017",
    "statusKind": "bypassed",
    "statusLabel": "bypassed",
    "surfaces": [
      "Pipeline registry/router"
    ],
    "skills": [],
    "integratesWith": [
      "sdf-world"
    ],
    "mcpServers": [],
    "similar": [
      "chisel",
      "womp",
      "substance-modeler",
      "isoform"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "Windows-only, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "chisel",
    "name": "Chisel",
    "category": "world-terrain",
    "keywords": [
      "Blender SDF add-on",
      "dual-contouring bake",
      "mesh-to-SDF"
    ],
    "bullets": [
      "Best-fit SDF editor inside Blender: exact shapes, mesh->SDF, GPU ray-marched viewport, dual-contouring meshing to GLB via Blender.",
      "Paid GPL tiers $35/$60/$160 (v6.0 Nov 2026), Blender 4.5-5.2; Dec 2026 GPL source-availability dispute unresolved \u2014 resolve before buying.",
      "Appears both as router tool and disabled Blender preset; Blender absent on VM, desktop version unrecorded."
    ],
    "license": "GPL, paid tiers; source dispute unresolved",
    "url": "https://chisel.ezelar.com/",
    "paid": true,
    "conflict": "CNF-018",
    "statusKind": "slot",
    "statusLabel": "slot",
    "surfaces": [
      "Pipeline registry/router",
      "Blender presets",
      "World workflow"
    ],
    "skills": [
      {
        "id": "blender-skills",
        "label": "blender-skills"
      }
    ],
    "integratesWith": [
      "blender",
      "sdf-world",
      "libfive-fidget"
    ],
    "mcpServers": [
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      },
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [
      "libfive-fidget",
      "magicacsg",
      "isoform"
    ],
    "dependsOn": [
      "blender"
    ],
    "probe": {
      "kind": "none",
      "label": "Blender add-on not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "libfive-fidget",
    "name": "libfive / Fidget",
    "category": "world-terrain",
    "keywords": [
      "implicit CAD kernel",
      "manifold dual contouring",
      "mesh bake"
    ],
    "bullets": [
      "Mesh bake of an SDF world: manifold dual contouring keeps sharp features marching cubes mushes.",
      "Router pick for world cleanup/bake; cataloged, not installed or wired yet.",
      "CAD-kernel ergonomics, no materials/UVs; SD5 is the Blender front-end (not in dashboard)."
    ],
    "license": "MPL",
    "url": "https://github.com/libfive/libfive",
    "paid": false,
    "conflict": "CNF-023",
    "statusKind": "slot",
    "statusLabel": "slot",
    "surfaces": [
      "Pipeline registry/router",
      "World workflow"
    ],
    "skills": [],
    "integratesWith": [
      "sdf-world",
      "chisel",
      "gltf-transform"
    ],
    "mcpServers": [
      {
        "id": "mcp-sdf",
        "label": "mcp-sdf"
      }
    ],
    "similar": [
      "chisel",
      "sculta",
      "mcp-sdf"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "path_executable",
      "names": [
        "fidget",
        "libfive"
      ]
    },
    "installedEvidence": "none"
  },
  {
    "id": "three-blocks-sdf",
    "name": "three-blocks SDF raymarching",
    "category": "world-terrain",
    "keywords": [
      "three.js TSL",
      "raymarched preview",
      "mesh-to-SDF"
    ],
    "bullets": [
      "Runtime SDF preview/collision in three.js TSL (WGSL on WebGPU, GLSL fallback); mesh->sampled SDF texture and splat->solid collision field.",
      "Preview slot in the world workflow; dashboard's own generateWgsl() snippet is preferred until licensing clears.",
      "License warning: npm packages found are PolyForm Noncommercial 1.0.0, core license unverified \u2014 do not treat as MIT; static SDF generation needs three-mesh-bvh."
    ],
    "license": "PolyForm Noncommercial 1.0.0 (npm); core unverified",
    "url": "https://threejs-blocks.com/docs/blocks/sdf-raymarching/",
    "paid": false,
    "conflict": "CNF-021",
    "statusKind": "slot",
    "statusLabel": "slot",
    "surfaces": [
      "Pipeline registry/router",
      "World workflow"
    ],
    "skills": [
      {
        "id": "threejs-skills",
        "label": "threejs-skills"
      },
      {
        "id": "three-js-skills-webgpu",
        "label": "three.js-skills (WebGPU/TSL)"
      }
    ],
    "integratesWith": [
      "threejs",
      "sdf-world"
    ],
    "mcpServers": [
      {
        "id": "threejs-devtools-mcp",
        "label": "threejs-devtools-mcp"
      }
    ],
    "similar": [
      "sdf-world",
      "shadertoy-iq"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "node_module",
      "pkg": "three-blocks"
    },
    "installedEvidence": "none"
  },
  {
    "id": "cesium-3dtiles",
    "name": "Cesium 3D Tiles",
    "category": "world-terrain",
    "keywords": [
      "splat LOD streaming",
      "geospatial",
      "3D Tiles"
    ],
    "bullets": [
      "Stream captured/splat worlds with LOD (shipped 2026-04-27); hybrid: survey data measurable + SDF additions editable.",
      "Export slot for geospatial scale, not a game-level format; Cesium ion needs account/token.",
      "3D Tiles 2.0 OGC not yet ratified."
    ],
    "license": "CesiumJS Apache-2.0; ion assets/keys under Cesium terms",
    "url": "https://cesium.com/blog/2026/04/27/3d-gaussian-splats-lod/",
    "paid": false,
    "conflict": "CNF-019",
    "statusKind": "slot",
    "statusLabel": "slot",
    "surfaces": [
      "Pipeline registry/router",
      "World workflow"
    ],
    "skills": [],
    "integratesWith": [
      "mote",
      "spark",
      "sdf-world"
    ],
    "mcpServers": [
      {
        "id": "cesium-mcp",
        "label": "cesium-mcp"
      }
    ],
    "similar": [
      "mote",
      "spark"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "node_module",
      "pkg": "cesium"
    },
    "installedEvidence": "none"
  },
  {
    "id": "shadertoy-iq",
    "name": "Shadertoy + Inigo Quilez SDF reference",
    "category": "world-terrain",
    "keywords": [
      "SDF reference",
      "GLSL recipes",
      "primitives/operators"
    ],
    "bullets": [
      "Canonical SDF primitives/operators/lighting recipes (iquilezles.org) for authoring a world graph.",
      "Reference material, not a pipeline tool; Shadertoy shaders carry per-author licenses \u2014 check before reuse.",
      "Router concept-phase entry for world/environment/building assets."
    ],
    "license": "Reference; per-author shader licenses",
    "url": "https://iquilezles.org/articles/distfunctions/",
    "paid": false,
    "conflict": "CNF-023",
    "statusKind": "reference",
    "statusLabel": "slot (reference)",
    "surfaces": [
      "Pipeline registry/router"
    ],
    "skills": [
      {
        "id": "shader-skills",
        "label": "shader-skills"
      },
      {
        "id": "glsl-studies",
        "label": "glsl-studies"
      }
    ],
    "integratesWith": [
      "sdf-world"
    ],
    "mcpServers": [
      {
        "id": "shadertoy-mcp",
        "label": "ShaderToy-MCP"
      }
    ],
    "similar": [
      "glsl-studies",
      "shader-skills"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "reference material, nothing to install"
    },
    "installedEvidence": "none"
  },
  {
    "id": "isoform",
    "name": "Isoform",
    "category": "world-terrain",
    "keywords": [
      "SDF modeler",
      "MCP + CLI",
      "GLB/STL export"
    ],
    "bullets": [
      "Agent-drivable SDF modelling with glTF/STL/Shadertoy export; registered both as router editor and MCP entry (disabled by default).",
      "New/unproven here and not installed; verify license and export quality before depending on it.",
      "Router mesh_gen/export entry for world/environment/building/prop assets."
    ],
    "license": "MIT per listing; verify on install",
    "url": "https://github.com/varnholt/isoform",
    "paid": false,
    "conflict": "CNF-023",
    "statusKind": "slot",
    "statusLabel": "slot",
    "surfaces": [
      "Pipeline registry/router",
      "MCP & Skills registry"
    ],
    "skills": [],
    "integratesWith": [
      "sdf-world",
      "gltf-transform"
    ],
    "mcpServers": [
      {
        "id": "isoform",
        "label": "isoform"
      }
    ],
    "similar": [
      "chisel",
      "womp",
      "magicacsg",
      "mcp-sdf"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "path_executable",
      "names": [
        "isoform"
      ]
    },
    "installedEvidence": "none"
  },
  {
    "id": "womp",
    "name": "Womp",
    "category": "world-terrain",
    "keywords": [
      "browser SDF editor",
      "zero-install",
      "GLB/USD/FBX"
    ],
    "bullets": [
      "Zero-install hands-on SDF sketching in the browser with GLB/USD/FBX export.",
      "Closed SaaS, account-gated, not agent-drivable; free Starter, Pro $9.99/mo annual, export terms per plan.",
      "Paid flag set, so a zero-spend job never routes to it."
    ],
    "license": "Proprietary; free Starter, Pro $9.99/mo annual",
    "url": "https://womp.com",
    "paid": true,
    "conflict": "CNF-023",
    "statusKind": "slot",
    "statusLabel": "slot",
    "surfaces": [
      "Pipeline registry/router"
    ],
    "skills": [],
    "integratesWith": [
      "sdf-world"
    ],
    "mcpServers": [],
    "similar": [
      "magicacsg",
      "unbound-loop",
      "isoform"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "browser SaaS, no local install"
    },
    "installedEvidence": "none"
  },
  {
    "id": "unbound-loop",
    "name": "Unbound Loop",
    "category": "world-terrain",
    "keywords": [
      "SDF/generative platform",
      "online",
      "GLB export"
    ],
    "bullets": [
      "Online SDF/generative experiments with GLB export (ex-Clayxels lineage).",
      "Pivoted to a credit-metered AI platform (free tier 60 credits); not a local/agent tool.",
      "Paid flag set, so a zero-spend job never routes to it."
    ],
    "license": "Proprietary; free tier 60 credits",
    "url": null,
    "paid": true,
    "conflict": "CNF-023",
    "statusKind": "slot",
    "statusLabel": "slot",
    "surfaces": [
      "Pipeline registry/router"
    ],
    "skills": [],
    "integratesWith": [
      "sdf-world"
    ],
    "mcpServers": [],
    "similar": [
      "womp",
      "pocket-factory"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "online SaaS, no local install"
    },
    "installedEvidence": "none"
  },
  {
    "id": "substance-modeler",
    "name": "Substance 3D Modeler",
    "category": "world-terrain",
    "keywords": [
      "SDF/clay sculpting",
      "Adobe",
      "desktop"
    ],
    "bullets": [
      "Polished hands-on SDF/clay sculpting if an Adobe plan already exists.",
      "Windows-only subscription, not agent-drivable; router hard-filters it as bypassed here.",
      "Paid flag set, so a zero-spend job never routes to it."
    ],
    "license": "Proprietary Adobe subscription",
    "url": null,
    "paid": true,
    "conflict": "CNF-017",
    "statusKind": "bypassed",
    "statusLabel": "bypassed",
    "surfaces": [
      "Pipeline registry/router"
    ],
    "skills": [],
    "integratesWith": [
      "blender"
    ],
    "mcpServers": [],
    "similar": [
      "magicacsg",
      "chisel",
      "womp"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "Windows-only subscription, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "blosm",
    "name": "blosm",
    "category": "world-terrain",
    "keywords": [
      "OSM/terrain import",
      "Blender add-on",
      "real-world cities"
    ],
    "bullets": [
      "Blender add-on importing OpenStreetMap, Google 3D cities and real terrain in a few clicks; free base, optional paid Pro.",
      "Disabled Blender preset; requires Blender >=4.5 and online downloads.",
      "License/data traps: addon GPL-3.0-or-later; OSM data ODbL (attribution + share-alike); Google/Mapbox/ArcGIS tiles need own keys/terms."
    ],
    "license": "Addon GPL-3.0-or-later; OSM data ODbL",
    "url": "https://github.com/vvoovv/blosm",
    "paid": false,
    "conflict": "CNF-005",
    "statusKind": "disabled",
    "statusLabel": "disabled preset (Blender absent)",
    "surfaces": [
      "Blender presets"
    ],
    "skills": [
      {
        "id": "blender-skills",
        "label": "blender-skills"
      }
    ],
    "integratesWith": [
      "blender",
      "cesium-3dtiles"
    ],
    "mcpServers": [
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      },
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [
      "cesium-3dtiles",
      "infinigen",
      "location-scout"
    ],
    "dependsOn": [
      "blender"
    ],
    "probe": {
      "kind": "none",
      "label": "Blender preset disabled"
    },
    "installedEvidence": "none"
  },
  {
    "id": "infinigen",
    "name": "Infinigen 2.0",
    "category": "world-terrain",
    "keywords": [
      "procedural worlds",
      "indoor/material preview",
      "Blender-based"
    ],
    "bullets": [
      "Princeton procedural generation of photorealistic 3D worlds \u2014 forests, mountains, interiors \u2014 built on Blender; dashboard preset is the uv-based indoor/material preview.",
      "CPU/RAM heavy: 10-30GB RAM typical, long-tail compute; pin commit + bpy version.",
      "Disabled Blender preset; Blender absent on VM."
    ],
    "license": "BSD-3-Clause (some CC0 parts)",
    "url": "https://github.com/princeton-vl/infinigen",
    "paid": false,
    "conflict": "CNF-005",
    "statusKind": "disabled",
    "statusLabel": "disabled preset (Blender absent)",
    "surfaces": [
      "Blender presets"
    ],
    "skills": [
      {
        "id": "blender-skills",
        "label": "blender-skills"
      }
    ],
    "integratesWith": [
      "blender",
      "mapsynth"
    ],
    "mcpServers": [
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      },
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [
      "blosm",
      "sdf-world",
      "hunyuanworld"
    ],
    "dependsOn": [
      "blender"
    ],
    "probe": {
      "kind": "none",
      "label": "Blender preset disabled"
    },
    "installedEvidence": "none"
  },
  {
    "id": "blender",
    "name": "Blender (human)",
    "category": "edit-convert",
    "keywords": [
      "DCC finishing",
      "retopo/UV/bake",
      "hero polish"
    ],
    "bullets": [
      "Manual DCC finishing: retopo, UV, bake, sculpt fixes, hero polish; router covers concept through animate for any asset type.",
      "Desktop host, slow and non-deterministic \u2014 not batch throughput or scripted determinism.",
      "Blender is absent on the VM and Jerry's desktop version is unrecorded; presets/MCP options stay disabled until version is recorded (blender-skills needs 5.2 LTS+, native splats 5.3)."
    ],
    "license": "GPL",
    "url": "https://www.blender.org",
    "paid": false,
    "conflict": "CNF-005",
    "statusKind": "slot",
    "statusLabel": "slot (desktop; absent on VM)",
    "surfaces": [
      "Pipeline registry/router",
      "Blender presets"
    ],
    "skills": [
      {
        "id": "blender-skills",
        "label": "blender-skills"
      },
      {
        "id": "open-3d-skills",
        "label": "open-3d-skills"
      }
    ],
    "integratesWith": [
      "blender-mcp",
      "chisel",
      "blosm",
      "infinigen",
      "gltf-transform"
    ],
    "mcpServers": [
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      },
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [
      "geomeshy",
      "sculta"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "env_executable",
      "env": "BLENDER_BIN",
      "names": [
        "blender"
      ],
      "detectedOnly": true,
      "detectedLabel": "Blender executable detected \u2014 version unrecorded (CNF-005)"
    },
    "installedEvidence": "Blender tab detects binary on PATH/BLENDER_BIN (blender_detected); presets remain disabled until version recorded"
  },
  {
    "id": "gltf-transform",
    "name": "glTF Transform",
    "category": "edit-convert",
    "keywords": [
      "GLB packaging",
      "optimization",
      "validation"
    ],
    "bullets": [
      "Packaging/optimization/validation \u2014 the final step for every asset; cleanup stage adds normals, dedup/prune and meshopt compression, writes stats.json.",
      "Not decimation/LOD: UV seams block simplify (measured).",
      "Cleanup script falls back to copy-through with stats if @gltf-transform/* is unavailable."
    ],
    "license": "MIT",
    "url": "https://github.com/donmccurdy/glTF-Transform",
    "paid": false,
    "conflict": null,
    "statusKind": "ready",
    "statusLabel": "ready",
    "surfaces": [
      "Pipeline registry/router",
      "Pipeline stages"
    ],
    "skills": [
      {
        "id": "phase-cleanup",
        "label": "phase-cleanup"
      },
      {
        "id": "phase-engine-export",
        "label": "phase-engine-export"
      }
    ],
    "integratesWith": [
      "meshoptimizer",
      "trellis2",
      "geomeshy",
      "threejs"
    ],
    "mcpServers": [],
    "similar": [
      "pymeshlab2",
      "meshoptimizer"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "node_module",
      "pkg": "@gltf-transform/core"
    },
    "installedEvidence": "Bundled npm deps @gltf-transform/core|extensions|functions ^4.5.1 (root package.json); used by tools/pipeline/cleanup_glb.mjs"
  },
  {
    "id": "meshoptimizer",
    "name": "meshoptimizer",
    "category": "edit-convert",
    "keywords": [
      "mesh compression",
      "meshopt encoder",
      "GLB size"
    ],
    "bullets": [
      "Mesh optimization/compression library; its MeshoptEncoder provides the meshopt step in the glTF cleanup stage (medium level).",
      "Bundled as an npm dependency, not a standalone dashboard surface.",
      "Encoder must be awaited ready before use; cleanup registers it as the meshopt.encoder dependency."
    ],
    "license": "MIT",
    "url": "https://github.com/zeux/meshoptimizer",
    "paid": false,
    "conflict": null,
    "statusKind": "ready",
    "statusLabel": "ready (bundled)",
    "surfaces": [
      "Pipeline stages"
    ],
    "skills": [
      {
        "id": "phase-cleanup",
        "label": "phase-cleanup"
      }
    ],
    "integratesWith": [
      "gltf-transform"
    ],
    "mcpServers": [],
    "similar": [
      "gltf-transform"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "node_module",
      "pkg": "meshoptimizer"
    },
    "installedEvidence": "Bundled npm dep meshoptimizer ^1.3.0 (root package.json); imported by cleanup_glb.mjs"
  },
  {
    "id": "pymeshlab2",
    "name": "pymeshlab2 (MeshLab)",
    "category": "edit-convert",
    "keywords": [
      "mesh repair",
      "hole fill",
      "decimation"
    ],
    "bullets": [
      "Repair/Decimate file action: hole fill, non-manifold repair and quadric decimation on GLB/GLTF/OBJ/STL/PLY, writing a _fixed sibling (originals never overwritten).",
      "Not installed: 2026.12.1 is a GitHub-release wheel only (not PyPI), Python >=3.12, preview API \u2014 worker filter API unverified against the library.",
      "Action shows Bypassed with exact install steps until PYMESHLAB2_PYTHON points at a venv python; even then it is configured/detected only \u2014 library importability is unverified (CNF-006), so no green check."
    ],
    "license": "GPL (MeshLab); check wheel license on install",
    "url": "https://github.com/cnr-isti-vclab/meshlab2",
    "paid": false,
    "conflict": "CNF-006",
    "statusKind": "bypassed",
    "statusLabel": "bypassed (not installed)",
    "surfaces": [
      "Actions drawer"
    ],
    "skills": [],
    "integratesWith": [
      "gltf-transform",
      "geomeshy"
    ],
    "mcpServers": [],
    "similar": [
      "gltf-transform",
      "blender"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "action",
      "actionId": "repair",
      "configuredDetail": "configured/detected only: PYMESHLAB2_PYTHON executable present, pymeshlab2 library importability unverified (CNF-006) \u2014 never counts as verified"
    },
    "installedEvidence": "Actions detection: PYMESHLAB2_PYTHON env must point at an executable venv python file (no auto-probe); presence is configured/detected only, library importability unverified (CNF-006); worker at tools/ecosystem/pymeshlab2_worker.py"
  },
  {
    "id": "filament",
    "name": "Filament CLI tools",
    "category": "edit-convert",
    "keywords": [
      "IBL bake",
      "cmgen",
      "map optimization"
    ],
    "bullets": [
      "Optimize Maps / Bake IBL action wrapping cmgen, roughness-prefilter, normal-blending and filamesh (Apache-2.0 PBR engine tooling).",
      "CLI absent and flags unverified: action stays bypassed even when detected \u2014 no argv is fabricated.",
      "Detection checks FILAMENT_BIN_DIR then PATH for cmgen."
    ],
    "license": "Apache-2.0",
    "url": "https://github.com/google/filament",
    "paid": false,
    "conflict": "CNF-007",
    "statusKind": "bypassed",
    "statusLabel": "bypassed (CLI absent, flags unverified)",
    "surfaces": [
      "Actions drawer"
    ],
    "skills": [],
    "integratesWith": [
      "threejs",
      "poly-haven"
    ],
    "mcpServers": [],
    "similar": [
      "threejs"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "action",
      "actionId": "filament",
      "detectedOnly": true
    },
    "installedEvidence": "Actions detection: cmgen executable under FILAMENT_BIN_DIR or on PATH (reported in detail; configured stays false)"
  },
  {
    "id": "unirig",
    "name": "UniRig",
    "category": "rig-animate",
    "keywords": [
      "auto-rig",
      "skeleton + skin weights",
      "remote GPU"
    ],
    "bullets": [
      "Auto-rigs biped/quadruped-ish characters on Modal (~$0.08/run, L40S); joint rename + weight repair mandatory after.",
      "No tail/ear/skirt bones and not mechanical articulation \u2014 Blender MCP handles appendage bones.",
      "MIT including weights (Hugging Face checkpoint MIT, no commercial restriction found Dec 30, 2026)."
    ],
    "license": "MIT incl. weights",
    "url": "https://github.com/VAST-AI-Research/UniRig",
    "paid": true,
    "conflict": null,
    "statusKind": "remote",
    "statusLabel": "ready (pipeline stage)",
    "surfaces": [
      "Pipeline registry/router",
      "Pipeline stages"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      },
      {
        "id": "phase-rig-unirig",
        "label": "phase-rig-unirig"
      },
      {
        "id": "domain-character",
        "label": "domain-character"
      }
    ],
    "integratesWith": [
      "trellis2",
      "mesh2motion",
      "modal",
      "blender-mcp"
    ],
    "mcpServers": [],
    "similar": [
      "mesh2motion",
      "kimodo"
    ],
    "dependsOn": [
      "modal"
    ],
    "probe": {
      "kind": "file",
      "rel": "tools/pipeline/modal_unirig.py",
      "label": "bundled Modal stage script"
    },
    "installedEvidence": "Pipeline stage wired: tools/pipeline/modal_unirig.py; rename stage (rename_joints.py) follows it"
  },
  {
    "id": "mesh2motion",
    "name": "Mesh2Motion",
    "category": "rig-animate",
    "keywords": [
      "CC0 clips",
      "retargeting",
      "rig & animate"
    ],
    "bullets": [
      "CC0 human clip retargeting: pipeline clips stage retargets BVH clips onto the renamed rig (neutral-pose calibration mandatory; in-place clips).",
      "Actions drawer launches the Mesh2Motion sidecar for GLB/GLTF only \u2014 sidecar not running, MESH2MOTION_URL unconfigured (Docker absent on VM; Node 24 matches upstream).",
      "Armed locomotion needs dedicated clips; BVH clip files must be installed in tools/pipeline/clips/."
    ],
    "license": "MIT code / CC0 assets",
    "url": "https://github.com/Mesh2Motion/mesh2motion-app",
    "paid": false,
    "conflict": "CNF-008",
    "statusKind": "configured",
    "statusLabel": "ready (clips stage); sidecar bypassed",
    "surfaces": [
      "Pipeline registry/router",
      "Pipeline stages",
      "Actions drawer"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      },
      {
        "id": "phase-animate-retarget",
        "label": "phase-animate-retarget"
      }
    ],
    "integratesWith": [
      "unirig",
      "kimodo",
      "gltf-transform"
    ],
    "mcpServers": [],
    "similar": [
      "kimodo",
      "unirig"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "action",
      "actionId": "mesh2motion",
      "remoteOnly": true
    },
    "installedEvidence": "Actions detection: MESH2MOTION_URL must be a valid http(s) URL; clips stage checks tools/pipeline/clips/*.bvh"
  },
  {
    "id": "handcraft",
    "name": "Handcraft",
    "category": "rig-animate",
    "keywords": [
      "hand animation",
      "finger clips",
      "glTF retarget"
    ],
    "bullets": [
      "64 procedural (not mocap) hand motions at 60fps, left/right (kevintngo/handcraft, MIT, published Dec 17, 2026): gripping, holding, drawing, passing and similar hand actions.",
      "Finger layer is separable from wrist/arm, so clips layer onto existing arm/body animation \u2014 fills the mitten-hands hole in Mesh2Motion clips. Browser preview/retarget/export, no install; glTF/GLB + Blender + Unreal output.",
      "Router: slot runner-up to Mesh2Motion in animate for characters (body clips stay Mesh2Motion; Handcraft is the hand layer).",
      "Caveats: two weeks old at cataloging, single maintainer, no releases, quality unverified here. Retargeting needs finger bones in the target rig \u2014 MPFB2 rigs have them, UniRig output does not guarantee them (CNF-030)."
    ],
    "license": "MIT",
    "url": "https://github.com/kevintngo/handcraft",
    "paid": false,
    "conflict": "CNF-030",
    "statusKind": "slot",
    "statusLabel": "slot (not installed; quality unverified, needs finger-bone rig)",
    "surfaces": [
      "Pipeline registry/router"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      },
      {
        "id": "phase-animate-retarget",
        "label": "phase-animate-retarget"
      }
    ],
    "integratesWith": [
      "mpfb2",
      "mesh2motion",
      "unirig",
      "gltf-transform"
    ],
    "mcpServers": [],
    "similar": [
      "mesh2motion",
      "kimodo"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "not installed or probed; browser/glTF library, no local detection (CNF-030)"
    },
    "installedEvidence": "none \u2014 cataloged slot only; no probe can verify it on this host"
  },
  {
    "id": "kimodo",
    "name": "Kimodo",
    "category": "rig-animate",
    "keywords": [
      "text-to-motion",
      "humanoid animation",
      "remote GPU"
    ],
    "bullets": [
      "NVIDIA kinematic motion diffusion: humanoid motion from text prompts, BVH-style retargeting output; pairs with Mesh2Motion/UniRig rigs.",
      "Remote CUDA ~17GB VRAM, or <3GB with CPU text encoder. AI Workers entry, no endpoint configured.",
      "License traps: Apache 2.0 code; SOMA/G1 weights NVIDIA Open Model License; SMPL-X variant research-only; gated Meta-Llama-3-8B-Instruct HF access required."
    ],
    "license": "Apache 2.0 code; weights NVIDIA Open Model License",
    "url": "https://github.com/nv-tlabs/kimodo",
    "paid": true,
    "conflict": "CNF-009",
    "statusKind": "remote",
    "statusLabel": "remote-unconfigured",
    "surfaces": [
      "AI Workers"
    ],
    "skills": [],
    "integratesWith": [
      "mesh2motion",
      "unirig",
      "runpod",
      "gradio"
    ],
    "mcpServers": [],
    "similar": [
      "mesh2motion"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "no endpoint configured in dashboard"
    },
    "installedEvidence": "none"
  },
  {
    "id": "threejs",
    "name": "three.js",
    "category": "view-render",
    "keywords": [
      "WebGL/WebGPU runtime",
      "viewer",
      "playable scenes"
    ],
    "bullets": [
      "Runtime/viewer/engine target and QA capture; consumes final GLB + assets.json \u2014 not a mesh/texture generator.",
      "Dashboard viewer is plain three 0.188 (React 18, no R3F); sky/lighting presets are a local rig behind the selector seam.",
      "Router pick for threejs/OpenGame export targets; export stage currently writes the assets.json contract only."
    ],
    "license": "MIT",
    "url": "https://threejs.org",
    "paid": false,
    "conflict": null,
    "statusKind": "ready",
    "statusLabel": "ready",
    "surfaces": [
      "Pipeline registry/router",
      "Viewer",
      "Engine target"
    ],
    "skills": [
      {
        "id": "threejs-skills",
        "label": "threejs-skills"
      },
      {
        "id": "three-js-skills-webgpu",
        "label": "three.js-skills (WebGPU/TSL)"
      },
      {
        "id": "phase-engine-export",
        "label": "phase-engine-export"
      },
      {
        "id": "phase-qa-contact-sheet",
        "label": "phase-qa-contact-sheet"
      }
    ],
    "integratesWith": [
      "spark",
      "gltf-transform",
      "opengame",
      "three-blocks-sdf"
    ],
    "mcpServers": [
      {
        "id": "threejs-devtools-mcp",
        "label": "threejs-devtools-mcp"
      }
    ],
    "similar": [
      "foreplay",
      "opengame",
      "unity",
      "godot"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "node_module",
      "pkg": "three"
    },
    "installedEvidence": "Bundled npm dep three ^0.188.0 (web/package.json)"
  },
  {
    "id": "spark",
    "name": "Spark",
    "category": "view-render",
    "keywords": [
      "Gaussian splats",
      "splat viewer",
      "three.js renderer"
    ],
    "bullets": [
      "Gaussian splat rendering in the shared three.js viewer: PLY/SPZ/SPLAT/KSPLAT/SOG/RAD, bytes-only and offline.",
      "Pairs with HunyuanWorld/mote splat outputs and Cesium splat tiles.",
      "Installed and typechecked; real-splat visual verification on desktop still pending (no sample on VM)."
    ],
    "license": "MIT",
    "url": "https://github.com/sparkjsdev/spark",
    "paid": false,
    "conflict": "CNF-004",
    "statusKind": "ready",
    "statusLabel": "ready (build-verified; visual check pending)",
    "surfaces": [
      "Viewer"
    ],
    "skills": [],
    "integratesWith": [
      "threejs",
      "hunyuanworld",
      "mote",
      "cesium-3dtiles"
    ],
    "mcpServers": [],
    "similar": [
      "cesium-3dtiles",
      "mote"
    ],
    "dependsOn": [
      "threejs"
    ],
    "probe": {
      "kind": "node_module",
      "pkg": "@sparkjsdev/spark"
    },
    "installedEvidence": "Bundled npm dep @sparkjsdev/spark ^2.5.0 (web/package.json), dynamically imported in Mesh viewer"
  },
  {
    "id": "takram-three-geospatial",
    "name": "Takram three-geospatial",
    "category": "view-render",
    "keywords": [
      "atmosphere/sky",
      "clouds",
      "geospatial rendering"
    ],
    "bullets": [
      "Physically based atmosphere, clouds and sun/sky libraries for three.js \u2014 evaluated for the viewer sky/lighting preset.",
      "Bypassed: peers require React >=19 + R3F; dashboard is React 18 plain three. Alpha/beta, r188 compat unverified.",
      "Local lighting presets sit behind the same selector API as the swap seam."
    ],
    "license": "MIT, alpha/beta",
    "url": "https://github.com/takram-design-engineering/three-geospatial",
    "paid": false,
    "conflict": "CNF-003",
    "statusKind": "bypassed",
    "statusLabel": "bypassed (not installed)",
    "surfaces": [
      "Viewer"
    ],
    "skills": [],
    "integratesWith": [
      "threejs",
      "cesium-3dtiles"
    ],
    "mcpServers": [],
    "similar": [
      "threejs",
      "cesium-3dtiles"
    ],
    "dependsOn": [
      "threejs"
    ],
    "probe": {
      "kind": "node_module",
      "pkg": "@takram/three-geospatial"
    },
    "installedEvidence": "none"
  },
  {
    "id": "symplect3d",
    "name": "symplect3d",
    "category": "view-render",
    "keywords": [
      "offline SDF render",
      "Beauty/Clay QA",
      "physics shots"
    ],
    "bullets": [
      "Deterministic offline Beauty/Clay QA pairs and physics shots (cloth/whitewater/impact replay) for world/environment; bit-identical output across hosts.",
      "CPU minutes/frame (rock_pool 84-169s @960x540 proven); wgpu accelerates particles/noise only \u2014 pictures are CPU-drawn, not realtime.",
      "No glTF/OBJ/texture loading; scenes authored as Rust examples, so the Actions entry is status-only with no file action wired.",
      "Agent skill installed locally (~/workspace/custom-skills/symplect3d); proven on the VM Dec 29, 2026."
    ],
    "license": "MIT (v0.4.0)",
    "url": "https://github.com/tuzuminami/symplect3d",
    "paid": false,
    "conflict": "CNF-014",
    "statusKind": "bypassed",
    "statusLabel": "slot (status-only in Actions)",
    "surfaces": [
      "Pipeline registry/router",
      "MCP & Skills registry",
      "Actions drawer",
      "World workflow"
    ],
    "skills": [
      {
        "id": "symplect3d",
        "label": "symplect3d"
      }
    ],
    "integratesWith": [
      "sdf-world",
      "bivia"
    ],
    "mcpServers": [],
    "similar": [
      "sdf-world",
      "three-blocks-sdf"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "action",
      "actionId": "symplect3d",
      "detectedOnly": true
    },
    "installedEvidence": "Actions detection: SYMPLECT3D_BIN or symplect3d on PATH (reported in detail; configured stays false); skill installed in custom-skills"
  },
  {
    "id": "tambora",
    "name": "Tambora",
    "category": "view-render",
    "keywords": [
      "Vulkan ray tracing",
      "Blender render engine",
      "AI denoising"
    ],
    "bullets": [
      "Free Blender render engine (ZDisket, v0.1, repo created Dec 28, 2026): pure Vulkan ray tracing, no CUDA/OptiX; reads Cycles materials/lights, so most scenes open and render.",
      "Few rays, shared light: <=32spp stills, neighbor light-sharing (ReSTIR-style), bounce cache and temporal reuse, finished by AI denoising (author's Vulkan port of Intel OIDN3; NVIDIA NRD fallback).",
      "Dev benchmarks (RTX 5090, Barbershop): stills 1.2-5.6x Cycles; with Persistent Data max 3.5x and Cycles wins 2/7 scenes; Preview Animation 624 frames/33s; Fast Animation 8spp ~13min vs 12.4h Cycles at NOT equal quality.",
      "Requires Blender 5.3, Windows 10/11 or Ubuntu 24.04+, and an RT GPU. Targets RTX, AMD RX 6000-9000 and Intel Arc, but tested ONLY on NVIDIA (RTX 5090 Linux; Windows less tested) — Arc/A770 support is claimed, unproven.",
      "Aims to look right, not match Cycles: simplified glass, brightness drift, residual grain; no OSL, stereo or rolling shutter. Claude Code-written; upstream accepts frontier-LLM PRs only.",
      "Slot only here: disabled Blender preset, no Blender/GPU on the VM, desktop Blender version unrecorded (CNF-005/CNF-026) — never green-checks from this tab."
    ],
    "license": "GPL-3.0-or-later (bundled NVIDIA NRD own license)",
    "url": "https://github.com/ZDisket/Tambora",
    "paid": false,
    "conflict": "CNF-026",
    "statusKind": "slot",
    "statusLabel": "slot (disabled Blender preset; Blender 5.3 + RT GPU required, Arc untested)",
    "surfaces": [
      "Pipeline registry/router",
      "Blender presets"
    ],
    "skills": [
      {
        "id": "blender-skills",
        "label": "blender-skills"
      }
    ],
    "integratesWith": [
      "blender",
      "blender-mcp"
    ],
    "mcpServers": [
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      },
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [
      "symplect3d"
    ],
    "dependsOn": [
      "blender"
    ],
    "probe": {
      "kind": "none",
      "label": "Blender 5.3 extension not installed or probed; no Blender/GPU on VM, Arc untested (CNF-026)"
    },
    "installedEvidence": "none — cataloged slot + disabled preset only; no probe can verify it on this host"
  },
  {
    "id": "foreplay",
    "name": "Foreplay",
    "category": "view-render",
    "keywords": [
      "experimental engine",
      "Rust + three.js",
      "FeelSpec QA"
    ],
    "bullets": [
      "Experimental R&D engine target after the slice-8b spike passes; AI-native Rust/three.js engine with Godot 4-compatible studio (per its repo claims).",
      "MapSynth materials are used in Foreplay's Flora forests; MapSynth stays a separate crate, not bundled.",
      "Dashboard page is informational only \u2014 the control plane does not fetch, build or run Foreplay; never ship its bundled reference assets."
    ],
    "license": "MPL-2.0 runtime / GPL-3.0 studio (tool only)",
    "url": "https://github.com/xirtus/Foreplay",
    "paid": false,
    "conflict": null,
    "statusKind": "slot",
    "statusLabel": "slot (experimental)",
    "surfaces": [
      "Pipeline registry/router",
      "Engine target",
      "Foreplay page",
      "External Assets"
    ],
    "skills": [
      {
        "id": "phase-engine-export",
        "label": "phase-engine-export"
      }
    ],
    "integratesWith": [
      "mapsynth",
      "threejs",
      "gltf-transform"
    ],
    "mcpServers": [],
    "similar": [
      "threejs",
      "opengame",
      "godot",
      "unity"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "experimental engine target, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "opengame",
    "name": "OpenGame",
    "category": "view-render",
    "keywords": [
      "AI game studio",
      "local coding agent",
      "web publishing"
    ],
    "bullets": [
      "Open-source AI game studio built around a local coding agent (Studio + MCP tools), publishing to web and 9:16 playable ads.",
      "472 templates are internal to OpenGame and are not enumerated here; templates are remixed/re-styled rather than starting from a blank scene.",
      "Installed on Jerry's VM but not wired into the dashboard registries \u2014 dashboard only names it as an engine target (export stub); VM has no Chrome/git-lfs, so playtest/publish paths are limited.",
      "BYOA + BYOK: bring your own agent and API keys, or OpenDesign Go subscriptions."
    ],
    "license": "Apache-2.0",
    "url": "https://github.com/nexu-io/opengame",
    "paid": false,
    "conflict": null,
    "statusKind": "slot",
    "statusLabel": "installed on VM (no Chrome/git-lfs); not in dashboard registries",
    "surfaces": [
      "Engine target"
    ],
    "skills": [
      {
        "id": "generative_ai_skills",
        "label": "generative_ai_skills"
      }
    ],
    "integratesWith": [
      "threejs",
      "gltf-transform"
    ],
    "mcpServers": [
      {
        "id": null,
        "label": "OpenGame MCP (openmotion_game_*)"
      }
    ],
    "similar": [
      "threejs",
      "foreplay",
      "godot",
      "unity"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "siloed: installed on the VM outside the dashboard (no Chrome/git-lfs); dashboard does not probe it"
    },
    "installedEvidence": "none in dashboard \u2014 no adapter/registry detection; VM install known outside the app"
  },
  {
    "id": "unity",
    "name": "Unity",
    "category": "view-render",
    "keywords": [
      "game engine",
      "export target",
      "migration candidate"
    ],
    "bullets": [
      "Named engine target in the router/export contract; engine wiring is not implemented (export writes assets.json only).",
      "Flagged as an engine-migration candidate in Jerry's Game Development Assets space; no Unity tooling in the dashboard.",
      "GLB/assets.json contract is the intended handoff if wiring is built."
    ],
    "license": "Proprietary (Unity license terms)",
    "url": null,
    "paid": false,
    "conflict": null,
    "statusKind": "slot",
    "statusLabel": "slot (target only)",
    "surfaces": [
      "Engine target"
    ],
    "skills": [
      {
        "id": "phase-engine-export",
        "label": "phase-engine-export"
      }
    ],
    "integratesWith": [
      "gltf-transform"
    ],
    "mcpServers": [],
    "similar": [
      "godot",
      "threejs",
      "foreplay",
      "opengame"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "engine target only, not probed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "godot",
    "name": "Godot",
    "category": "view-render",
    "keywords": [
      "game engine",
      "export target",
      "migration candidate"
    ],
    "bullets": [
      "Named engine target in the router/export contract; engine wiring is not implemented (export writes assets.json only).",
      "Flagged as an engine-migration candidate in Jerry's Game Development Assets space; no Godot tooling in the dashboard.",
      "GLB/assets.json contract is the intended handoff if wiring is built."
    ],
    "license": "MIT",
    "url": "https://godotengine.org",
    "paid": false,
    "conflict": null,
    "statusKind": "slot",
    "statusLabel": "slot (target only)",
    "surfaces": [
      "Engine target"
    ],
    "skills": [
      {
        "id": "phase-engine-export",
        "label": "phase-engine-export"
      }
    ],
    "integratesWith": [
      "gltf-transform"
    ],
    "mcpServers": [],
    "similar": [
      "unity",
      "threejs",
      "foreplay",
      "opengame"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "engine target only, not probed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "blender-mcp",
    "name": "Blender MCP (agent, placeholder)",
    "category": "agents-mcp-services",
    "keywords": [
      "agent-driven Blender",
      "placeholder adapter",
      "disabled"
    ],
    "bullets": [
      "Router concept for agent-driven Blender (appendage/skirt bones, scripted retopo/bake, batch ops) \u2014 the built-in adapter is a disabled placeholder with unverified fields.",
      "Real bridges are the two registry options (mcp-for-blender, rust-blender-mcp); pick exactly one.",
      "Unauthenticated socket risk: localhost/safe-mode only, never unattended on untrusted input."
    ],
    "license": "GPL-3.0+ (MCP); unauthenticated socket, localhost only",
    "url": null,
    "paid": false,
    "conflict": "CNF-005",
    "statusKind": "disabled",
    "statusLabel": "disabled placeholder",
    "surfaces": [
      "Pipeline registry/router",
      "Adapter"
    ],
    "skills": [
      {
        "id": "blender-skills",
        "label": "blender-skills"
      }
    ],
    "integratesWith": [
      "blender",
      "unirig"
    ],
    "mcpServers": [
      {
        "id": "blender-mcp",
        "label": "blender-mcp"
      },
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      },
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [
      "mcp-for-blender",
      "rust-blender-mcp"
    ],
    "dependsOn": [
      "blender"
    ],
    "probe": {
      "kind": "adapter",
      "adapterId": "blender-mcp"
    },
    "installedEvidence": "Adapter manifest registered disabled; health probe expects a blender-mcp binary that does not exist here"
  },
  {
    "id": "open-3d-skills",
    "name": "open-3d-skills",
    "category": "agents-mcp-services",
    "keywords": [
      "agent skills",
      "3D workflow",
      "project-local"
    ],
    "bullets": [
      "Nine skills per README (repo description says eight), including site-check and frame-capture utilities.",
      "Registry entry is project-local and disabled by default; duplicate-skill guard across skill directories (CNF-011).",
      "Export preview forces disabled:true; global config is never written silently."
    ],
    "license": "MIT",
    "url": "https://github.com/Moh4696/open-3d-skills",
    "paid": false,
    "conflict": "CNF-011",
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [
      {
        "id": "open-3d-skills",
        "label": "open-3d-skills"
      }
    ],
    "integratesWith": [
      "blender",
      "threejs"
    ],
    "mcpServers": [],
    "similar": [
      "blender-skills",
      "threejs-skills"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "skill_dir",
      "skillId": "open-3d-skills"
    },
    "installedEvidence": "none"
  },
  {
    "id": "blender-skills",
    "name": "blender-skills",
    "category": "agents-mcp-services",
    "keywords": [
      "Blender agent skills",
      "project-local",
      "v2.1.3"
    ],
    "bullets": [
      "Blender agent skill bundle; requires Blender 5.2 LTS+, native Gaussian splats skill requires Blender 5.3.",
      "Registry entry disabled by default; Blender absent on VM, desktop version unrecorded.",
      "Also surfaced on the Blender page alongside presets and MCP options."
    ],
    "license": "MIT",
    "url": "https://github.com/EL4CTEO/blender-skills",
    "paid": false,
    "conflict": "CNF-005",
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry",
      "Blender presets"
    ],
    "skills": [
      {
        "id": "blender-skills",
        "label": "blender-skills"
      }
    ],
    "integratesWith": [
      "blender",
      "chisel",
      "spark"
    ],
    "mcpServers": [
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      },
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [
      "open-3d-skills"
    ],
    "dependsOn": [
      "blender"
    ],
    "probe": {
      "kind": "skill_dir",
      "skillId": "blender-skills"
    },
    "installedEvidence": "none"
  },
  {
    "id": "mcp-for-blender",
    "name": "mcp-for-blender",
    "category": "agents-mcp-services",
    "keywords": [
      "Blender MCP server",
      "uvx",
      "pick one"
    ],
    "bullets": [
      "Blender MCP bridge option (uvx blender-mcp), Blender >=3.0; pick exactly one Blender MCP \u2014 same server slot as rust-blender-mcp.",
      "Unauthenticated socket: localhost/safe-mode only.",
      "License changed: GPL-3.0-or-later from v2.4.0 (was MIT; old PyPI metadata still says MIT \u2014 don't rely)."
    ],
    "license": "GPL-3.0-or-later from v2.4.0",
    "url": "https://github.com/ahujasid/mcp-for-blender",
    "paid": false,
    "conflict": "CNF-005",
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry",
      "Blender presets"
    ],
    "skills": [
      {
        "id": "blender-skills",
        "label": "blender-skills"
      }
    ],
    "integratesWith": [
      "blender",
      "blender-mcp"
    ],
    "mcpServers": [
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      }
    ],
    "similar": [
      "rust-blender-mcp",
      "blender-mcp"
    ],
    "dependsOn": [
      "blender"
    ],
    "probe": {
      "kind": "none",
      "label": "registry entry disabled, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "rust-blender-mcp",
    "name": "rust-blender-mcp",
    "category": "agents-mcp-services",
    "keywords": [
      "Blender MCP server",
      "typed tools",
      "safe mode"
    ],
    "bullets": [
      "Blender MCP bridge option (npx @el4cteo/rust-blender-mcp), Blender >=4.2; default pick in the registry export preview.",
      "21 typed tools, transaction rollback, --exec off safe mode, doctor check; vendor speed claims unverified.",
      "Pick exactly one Blender MCP \u2014 same server slot as mcp-for-blender."
    ],
    "license": "Apache-2.0",
    "url": "https://github.com/EL4CTEO/rust-blender-mcp",
    "paid": false,
    "conflict": "CNF-005",
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry",
      "Blender presets"
    ],
    "skills": [
      {
        "id": "blender-skills",
        "label": "blender-skills"
      }
    ],
    "integratesWith": [
      "blender",
      "blender-mcp"
    ],
    "mcpServers": [
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [
      "mcp-for-blender",
      "blender-mcp"
    ],
    "dependsOn": [
      "blender"
    ],
    "probe": {
      "kind": "none",
      "label": "registry entry disabled, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "shader-skills",
    "name": "shader-skills",
    "category": "agents-mcp-services",
    "keywords": [
      "GLSL functions",
      "SDF authoring",
      "agent skills"
    ],
    "bullets": [
      "275 GLSL functions for SDF/shader authoring; part of the planned world-brief skill bundle (not yet installed in .agents/skills).",
      "Install: npx skills add gokayfem/shader-skills; registry entry disabled by default.",
      "World-brief bundle missing in .agents/skills is tracked as CNF-022."
    ],
    "license": "MIT",
    "url": "https://github.com/gokayfem/shader-skills",
    "paid": false,
    "conflict": "CNF-022",
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry",
      "World workflow"
    ],
    "skills": [
      {
        "id": "shader-skills",
        "label": "shader-skills"
      }
    ],
    "integratesWith": [
      "sdf-world",
      "shadertoy-iq"
    ],
    "mcpServers": [
      {
        "id": "shadertoy-mcp",
        "label": "ShaderToy-MCP"
      }
    ],
    "similar": [
      "glsl-studies",
      "shadertoy-iq"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "skill_dir",
      "skillId": "shader-skills"
    },
    "installedEvidence": "none"
  },
  {
    "id": "glsl-studies",
    "name": "glsl-studies",
    "category": "agents-mcp-services",
    "keywords": [
      "shader corpus",
      "reference",
      "~1000 studies"
    ],
    "bullets": [
      "MIT corpus of ~1000 shader studies; reference material for SDF world graphs.",
      "Check per-study provenance before reuse; registry entry disabled by default.",
      "Companion reference to shader-skills for world-graph authoring."
    ],
    "license": "MIT (check per-study provenance)",
    "url": "https://github.com/gokayfem/glsl-studies",
    "paid": false,
    "conflict": null,
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [
      {
        "id": "glsl-studies",
        "label": "glsl-studies"
      }
    ],
    "integratesWith": [
      "sdf-world",
      "shadertoy-iq"
    ],
    "mcpServers": [],
    "similar": [
      "shader-skills",
      "shadertoy-iq"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "skill_dir",
      "skillId": "glsl-studies"
    },
    "installedEvidence": "none"
  },
  {
    "id": "threejs-skills",
    "name": "threejs-skills",
    "category": "agents-mcp-services",
    "keywords": [
      "three.js agent skills",
      "candidate bundle",
      "preview stage"
    ],
    "bullets": [
      "three.js agent skills; candidate bundle for the WGSL/TSL preview stage.",
      "Registry entry disabled by default; preview wiring not browser-verified on the VM (CNF-020).",
      "Candidate bundle for the WGSL/TSL preview stage of the world workflow."
    ],
    "license": "MIT",
    "url": "https://github.com/cesartevisual/threejs-skills",
    "paid": false,
    "conflict": "CNF-020",
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [
      {
        "id": "threejs-skills",
        "label": "threejs-skills"
      }
    ],
    "integratesWith": [
      "threejs",
      "three-blocks-sdf"
    ],
    "mcpServers": [
      {
        "id": "threejs-devtools-mcp",
        "label": "threejs-devtools-mcp"
      }
    ],
    "similar": [
      "three-js-skills-webgpu",
      "webgpu-skill"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "skill_dir",
      "skillId": "threejs-skills"
    },
    "installedEvidence": "none"
  },
  {
    "id": "three-js-skills-webgpu",
    "name": "three.js-skills (WebGPU/TSL)",
    "category": "agents-mcp-services",
    "keywords": [
      "WebGPU/TSL skills",
      "watchlist",
      "raymarch preview"
    ],
    "bullets": [
      "WebGPU/TSL-only three.js skills, relevant to the raymarch preview; useless for WebGL2 fallback paths.",
      "Watchlist registry entry, disabled by default.",
      "Relevant to the three-blocks/own-snippet raymarch preview only."
    ],
    "license": "MIT",
    "url": "https://github.com/wolffe/three.js-skills",
    "paid": false,
    "conflict": null,
    "statusKind": "disabled",
    "statusLabel": "watchlist (disabled registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [
      {
        "id": "three-js-skills-webgpu",
        "label": "three.js-skills (WebGPU/TSL)"
      }
    ],
    "integratesWith": [
      "threejs",
      "three-blocks-sdf"
    ],
    "mcpServers": [],
    "similar": [
      "threejs-skills",
      "webgpu-skill"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "skill_dir",
      "skillId": "three-js-skills-webgpu"
    },
    "installedEvidence": "none"
  },
  {
    "id": "webgpu-skill",
    "name": "webgpu-skill",
    "category": "agents-mcp-services",
    "keywords": [
      "WebGPU skill",
      "watchlist",
      "license unverified"
    ],
    "bullets": [
      "WebGPU agent skill on the watchlist.",
      "License unverified \u2014 do not install until confirmed; registry entry disabled by default.",
      "Relevant only to WebGPU paths; WebGL2 fallback does not need it."
    ],
    "license": "License unverified",
    "url": "https://github.com/cazala/webgpu-skill",
    "paid": false,
    "conflict": null,
    "statusKind": "disabled",
    "statusLabel": "watchlist (disabled registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [
      {
        "id": "webgpu-skill",
        "label": "webgpu-skill"
      }
    ],
    "integratesWith": [
      "threejs"
    ],
    "mcpServers": [],
    "similar": [
      "three-js-skills-webgpu",
      "threejs-skills"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "skill_dir",
      "skillId": "webgpu-skill"
    },
    "installedEvidence": "none"
  },
  {
    "id": "threejs-devtools-mcp",
    "name": "threejs-devtools-mcp",
    "category": "agents-mcp-services",
    "keywords": [
      "three.js devtools",
      "MCP server",
      "live scene"
    ],
    "bullets": [
      "MCP server (npx threejs-devtools-mcp) for inspecting a live three.js scene.",
      "Needs a browser tab running the scene; registry entry disabled by default.",
      "Complements the Spark/three.js viewer for live scene inspection."
    ],
    "license": "MIT",
    "url": "https://github.com/DmitriyGolub/threejs-devtools-mcp",
    "paid": false,
    "conflict": null,
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [
      {
        "id": "threejs-skills",
        "label": "threejs-skills"
      }
    ],
    "integratesWith": [
      "threejs",
      "spark"
    ],
    "mcpServers": [
      {
        "id": "threejs-devtools-mcp",
        "label": "threejs-devtools-mcp"
      }
    ],
    "similar": [],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "registry entry disabled, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "cesium-mcp",
    "name": "cesium-mcp",
    "category": "agents-mcp-services",
    "keywords": [
      "Cesium MCP server",
      "geospatial",
      "ion token"
    ],
    "bullets": [
      "MCP server (npx -y cesium-mcp-runtime) for Cesium/geospatial work.",
      "Telemetry ON by default \u2014 set CESIUM_TELEMETRY_DISABLED=1; Cesium ion assets need an ion token.",
      "Registry entry disabled by default."
    ],
    "license": "MIT",
    "url": "https://github.com/gaopengbin/cesium-mcp",
    "paid": false,
    "conflict": "CNF-019",
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [],
    "integratesWith": [
      "cesium-3dtiles"
    ],
    "mcpServers": [
      {
        "id": "cesium-mcp",
        "label": "cesium-mcp"
      }
    ],
    "similar": [],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "registry entry disabled, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "shadertoy-mcp",
    "name": "ShaderToy-MCP",
    "category": "agents-mcp-services",
    "keywords": [
      "Shadertoy MCP server",
      "watchlist",
      "app key"
    ],
    "bullets": [
      "MCP bridge to Shadertoy; needs SHADERTOY_APP_KEY.",
      "License unverified and possibly stale \u2014 watchlist until license/activity confirmed; registry entry disabled.",
      "Shadertoy itself remains a reference source via the shadertoy-iq entry."
    ],
    "license": "License unverified",
    "url": "https://github.com/wilsonchenghy/ShaderToy-MCP",
    "paid": false,
    "conflict": null,
    "statusKind": "disabled",
    "statusLabel": "watchlist (disabled registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [
      {
        "id": "shader-skills",
        "label": "shader-skills"
      }
    ],
    "integratesWith": [
      "shadertoy-iq",
      "sdf-world"
    ],
    "mcpServers": [
      {
        "id": "shadertoy-mcp",
        "label": "ShaderToy-MCP"
      }
    ],
    "similar": [],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "registry entry disabled, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "mcp-sdf",
    "name": "mcp-sdf",
    "category": "agents-mcp-services",
    "keywords": [
      "SDF over MCP",
      "Fidget-based",
      "TPMS"
    ],
    "bullets": [
      "Fidget-based SDF + TPMS modelling over MCP (deno/Docker runtime); candidate mesh-bake driver for world graphs.",
      "New; registry entry disabled by default.",
      "TPMS (triply periodic minimal surface) generation is its differentiator vs plain SDF CSG."
    ],
    "license": "MIT",
    "url": "https://github.com/vidimus/mcp-sdf",
    "paid": false,
    "conflict": null,
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [],
    "integratesWith": [
      "sdf-world",
      "libfive-fidget"
    ],
    "mcpServers": [
      {
        "id": "mcp-sdf",
        "label": "mcp-sdf"
      }
    ],
    "similar": [
      "barro",
      "isoform",
      "libfive-fidget"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "registry entry disabled, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "barro",
    "name": "barro",
    "category": "agents-mcp-services",
    "keywords": [
      "Rust SDF MCP",
      "very early",
      "watchlist"
    ],
    "bullets": [
      "Rust SDF MCP server v0.1.0, very early.",
      "License unverified \u2014 watchlist; registry entry disabled by default.",
      "Candidate only; mcp-sdf and isoform are the nearer SDF MCP options."
    ],
    "license": "License unverified",
    "url": "https://github.com/Hekxagonal/barro",
    "paid": false,
    "conflict": null,
    "statusKind": "disabled",
    "statusLabel": "watchlist (disabled registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [],
    "integratesWith": [
      "sdf-world"
    ],
    "mcpServers": [
      {
        "id": "barro",
        "label": "barro"
      }
    ],
    "similar": [
      "mcp-sdf",
      "isoform"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "registry entry disabled, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "openscad-mcp",
    "name": "openscad-mcp",
    "category": "agents-mcp-services",
    "keywords": [
      "OpenSCAD MCP server",
      "CSG",
      "exact-dimension parts"
    ],
    "bullets": [
      "MCP server (uvx openscad-mcp) driving a local OpenSCAD install; CSG cousin of the SDF workflow for exact-dimension parts.",
      "Needs OpenSCAD installed locally (not in dashboard); registry entry disabled by default.",
      "Exact-dimension niche overlaps Sculta in the router."
    ],
    "license": "MIT",
    "url": "https://github.com/RobertCoop/openscad-mcp",
    "paid": false,
    "conflict": null,
    "statusKind": "disabled",
    "statusLabel": "disabled (registry)",
    "surfaces": [
      "MCP & Skills registry"
    ],
    "skills": [
      {
        "id": "domain-mechanical",
        "label": "domain-mechanical"
      }
    ],
    "integratesWith": [
      "sculta",
      "sdf-world"
    ],
    "mcpServers": [
      {
        "id": "openscad-mcp",
        "label": "openscad-mcp"
      }
    ],
    "similar": [
      "sculta",
      "libfive-fidget"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "registry entry disabled, not installed"
    },
    "installedEvidence": "none"
  },
  {
    "id": "jev",
    "name": "Jev (TypeSafe System One)",
    "category": "agents-mcp-services",
    "keywords": [
      "text judgment",
      "tool selection",
      "calibrated probabilities"
    ],
    "bullets": [
      "Decision-layer provider for text judgment: tool/skill selection, quality scoring, failure routing via /v1/systemone (Choice + Noul gate, code-owned thresholds).",
      "List price $0.042/M input tokens, output free; Jerry has credits, key not in VM \u2014 BM25+rules fallback runs without it.",
      "Mock-verified only; untested against the live provider."
    ],
    "license": "Proprietary API (credits)",
    "url": "https://api.typesafe.ai",
    "paid": true,
    "conflict": null,
    "statusKind": "configured",
    "statusLabel": "configured-by-key (absent in VM; fallback active)",
    "surfaces": [
      "Decision layer",
      "Settings/API keys"
    ],
    "skills": [],
    "integratesWith": [
      "bivia",
      "scaledown",
      "opencode"
    ],
    "mcpServers": [],
    "similar": [
      "bivia",
      "scaledown"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "env_presence",
      "envs": [
        "JEV_API_KEY"
      ]
    },
    "installedEvidence": "Settings catalog presence/live test (JEV_API_KEY); DecisionLayer.configured() reports key presence"
  },
  {
    "id": "bivia",
    "name": "Bivia (Articul8)",
    "category": "agents-mcp-services",
    "keywords": [
      "visual QA",
      "abstention",
      "failover"
    ],
    "bullets": [
      "Decision-layer provider for visual QA gates on renders/screenshots/contact sheets, grounding and abstention; failover for Jev text decisions.",
      "List price $0.042/M input tokens, output free; key not in VM \u2014 visual QA is skipped/escalated without it.",
      "Mock-verified only; call shape follows /v1/systemone."
    ],
    "license": "Proprietary API (credits)",
    "url": "https://api.articul8.ai/bivia",
    "paid": true,
    "conflict": null,
    "statusKind": "configured",
    "statusLabel": "configured-by-key (absent in VM)",
    "surfaces": [
      "Decision layer",
      "Settings/API keys"
    ],
    "skills": [
      {
        "id": "phase-qa-contact-sheet",
        "label": "phase-qa-contact-sheet"
      }
    ],
    "integratesWith": [
      "jev",
      "scaledown",
      "symplect3d"
    ],
    "mcpServers": [],
    "similar": [
      "jev",
      "scaledown"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "env_presence",
      "envs": [
        "BIVIA_API_KEY"
      ]
    },
    "installedEvidence": "Settings catalog presence/live test (BIVIA_API_KEY); DecisionLayer.configured() reports key presence"
  },
  {
    "id": "scaledown",
    "name": "ScaleDown",
    "category": "agents-mcp-services",
    "keywords": [
      "bulk classify/extract",
      "toolcall filling",
      "context compression"
    ],
    "bullets": [
      "Decision-layer provider for bulk classify, structured extract (Q&A -> manifest), toolcall argument filling, summarize/compress.",
      "List price $0.05/M input tokens, output free; free-unlimited ended 2026-12-31, burn is credits after that.",
      "Without it those stages use the LLM harness if configured, else are skipped/manual."
    ],
    "license": "Proprietary API (credits)",
    "url": "https://api.scaledown.xyz",
    "paid": true,
    "conflict": null,
    "statusKind": "configured",
    "statusLabel": "configured-by-key (absent in VM)",
    "surfaces": [
      "Decision layer",
      "Settings/API keys"
    ],
    "skills": [],
    "integratesWith": [
      "jev",
      "bivia",
      "opencode"
    ],
    "mcpServers": [],
    "similar": [
      "jev",
      "bivia"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "env_presence",
      "envs": [
        "SCALEDOWN_API_KEY"
      ]
    },
    "installedEvidence": "Settings catalog presence/live test (SCALEDOWN_API_KEY); DecisionLayer.configured() reports key presence"
  },
  {
    "id": "modal",
    "name": "Modal",
    "category": "agents-mcp-services",
    "keywords": [
      "serverless GPU",
      "pipeline stages",
      "pay per run"
    ],
    "bullets": [
      "Runs the GPU pipeline stages (TRELLIS.2 image->3D, UniRig auto-rig) as `modal run <script>` child processes; tokens injected via env, never argv, no HTTP endpoint.",
      "Spend-gated in the dashboard (~$0.05 TRELLIS.2, ~$0.08 UniRig per run); without both tokens GPU stages cannot run, local stages still work.",
      "Token presence/pairing is the Settings test; a real check would start a Modal run."
    ],
    "license": "Proprietary service (usage billing)",
    "url": "https://modal.com",
    "paid": true,
    "conflict": null,
    "statusKind": "configured",
    "statusLabel": "ready (token-gated)",
    "surfaces": [
      "Pipeline stages",
      "Settings/API keys"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      }
    ],
    "integratesWith": [
      "trellis2",
      "unirig",
      "comfyui"
    ],
    "mcpServers": [],
    "similar": [
      "runpod"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "env_presence",
      "envs": [
        "MODAL_TOKEN_ID",
        "MODAL_TOKEN_SECRET"
      ]
    },
    "installedEvidence": "Settings catalog presence/pairing check for MODAL_TOKEN_ID + MODAL_TOKEN_SECRET; modal binary via MODAL_BIN or PATH"
  },
  {
    "id": "runpod",
    "name": "RunPod Serverless",
    "category": "agents-mcp-services",
    "keywords": [
      "serverless GPU",
      "AI Workers driver",
      "status polling"
    ],
    "bullets": [
      "AI Workers driver for RunPod Serverless endpoints, with /status polling until COMPLETED/FAILED (10-minute cap).",
      "No endpoint/key configured in this environment; secrets are host-bound and referenced by env-var name only.",
      "Cancelling aborts the local request; the remote job may still finish and bill."
    ],
    "license": "Proprietary service (usage billing)",
    "url": "https://www.runpod.io",
    "paid": true,
    "conflict": "CNF-009",
    "statusKind": "configured",
    "statusLabel": "driver ready; endpoint unconfigured",
    "surfaces": [
      "AI Workers"
    ],
    "skills": [],
    "integratesWith": [
      "triposg",
      "vggt",
      "depth-anything-3",
      "hunyuanworld",
      "kimodo",
      "trellis2"
    ],
    "mcpServers": [],
    "similar": [
      "modal",
      "gradio"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "env_presence",
      "envs": [
        "RUNPOD_API_KEY"
      ]
    },
    "installedEvidence": "Driver implemented in ecosystem.ts AiWorkers; secret host-binding enforced before any send"
  },
  {
    "id": "gradio",
    "name": "Gradio / Hugging Face Spaces",
    "category": "agents-mcp-services",
    "keywords": [
      "AI Workers driver",
      "HF Spaces",
      "bypassed"
    ],
    "bullets": [
      "AI Workers driver option for Hugging Face Space / Gradio endpoints.",
      "Bypassed: Gradio queue protocol not implemented \u2014 use generic/runpod drivers, or a Space's HTTP API via the generic driver.",
      "Generic HTTP JSON and Mock (no remote call) drivers cover the other AI Workers paths."
    ],
    "license": "Apache-2.0 (Gradio); Spaces per-owner terms",
    "url": "https://www.gradio.app",
    "paid": false,
    "conflict": "CNF-009",
    "statusKind": "bypassed",
    "statusLabel": "bypassed (driver unimplemented)",
    "surfaces": [
      "AI Workers"
    ],
    "skills": [],
    "integratesWith": [
      "trellis2",
      "triposg",
      "kimodo"
    ],
    "mcpServers": [],
    "similar": [
      "runpod",
      "modal"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "driver unimplemented (CNF-009)"
    },
    "installedEvidence": "none"
  },
  {
    "id": "opencode",
    "name": "OpenCode",
    "category": "agents-mcp-services",
    "keywords": [
      "coding agent harness",
      "Q&A adapter",
      "config export target"
    ],
    "bullets": [
      "Game-idea Q&A adapter interface (opencode serve at 127.0.0.1:4096) feeding manifest validation; streaming transport still stubbed.",
      "MCP/skills registry export target: opencode.jsonc diff preview only, never written silently; exactly one Blender MCP per export.",
      "Skill library format (.agents/skills) is shared by OpenCode/Hermes/Claude Code."
    ],
    "license": "MIT",
    "url": "https://opencode.ai",
    "paid": false,
    "conflict": null,
    "statusKind": "slot",
    "statusLabel": "slot (adapter interface; transport stubbed)",
    "surfaces": [
      "Harness/Q&A",
      "MCP & Skills registry"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      }
    ],
    "integratesWith": [
      "jev",
      "scaledown",
      "mcp-for-blender",
      "rust-blender-mcp"
    ],
    "mcpServers": [
      {
        "id": "mcp-for-blender",
        "label": "mcp-for-blender"
      },
      {
        "id": "rust-blender-mcp",
        "label": "rust-blender-mcp"
      }
    ],
    "similar": [],
    "dependsOn": [],
    "probe": {
      "kind": "path_executable",
      "names": [
        "opencode"
      ]
    },
    "installedEvidence": "none \u2014 adapter interface + export preview only; no opencode binary detection"
  },
  {
    "id": "greenlight-forge",
    "name": "GreenLight Forge",
    "category": "paid-not-owned",
    "keywords": [
      "agent-written GPU VFX",
      "simulation film shots",
      "takes segment re-render",
      "FX sprite bake"
    ],
    "bullets": [
      "WHAT: wpsoul/greenlight-forge (Dec 21, 2026) \u2014 \u201cnot generated, compiled\u201d: your coding agent writes native GPU code (Metal/CUDA/WebGPU/JS) for each shot's simulation, lighting and renderer; Forge supplies editor, timeline, cameras, agent-built controls, takes/versions and frame cache. Scenes become films, interactive web pages or browser games; FX bake to sprite sheets. Install would be npx greenlight-forge (Node + FFmpeg) \u2014 not installed.",
      "GAP IT FILLS: agent-native simulation/VFX shots with takes + incremental segment re-rendering (change one element, only affected frames redraw). fframes/Remotion are code-rendered video, symplect3d is offline QA, Bob renders stills \u2014 nothing in the roster does this.",
      "USE WHEN: a VFX/film shot needs real simulated smoke, liquid, glass or explosions under art direction, multiple takes of one scene, or game FX baked to sprite sheets.",
      "NOT FOR: game assets or mesh generation; native-speed work on the A770 (native = Metal/CUDA, Intel gets WebGPU/JS only); >1080p, HDR or EXR passes on the free tier. Forge ships NO renderer \u2014 quality is the agent's GPU code, and the 10x Cycles / 20x Houdini claims are unverified.",
      "PRICE/TERMS: free tier is real (editing, previews, watermark-free SDR export to Full HD); Pro $69/yr or $199 lifetime gates >1080p/8K, 10-bit HDR, EXR passes. Custom license; output is yours including commercial. Agent/cloud costs are yours.",
      "OWNED: NO \u2014 not purchased, not installed, no spend authorized (CNF-033). Paid slot: zero-spend jobs hard-filter it; router qa/export only, always with the slot warning."
    ],
    "license": "Custom GreenLight Forge License 1.0; output yours incl. commercial; free <=1080p SDR, Pro $69/yr or $199 lifetime (CNF-033)",
    "url": "https://github.com/wpsoul/greenlight-forge",
    "paid": true,
    "owned": false,
    "conflict": "CNF-033",
    "statusKind": "slot",
    "statusLabel": "slot (paid app, NOT OWNED \u2014 not purchased/installed, CNF-033)",
    "surfaces": [
      "Pipeline registry/router"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      }
    ],
    "integratesWith": [
      "threejs",
      "symplect3d"
    ],
    "mcpServers": [],
    "similar": [
      "symplect3d",
      "tambora",
      "bob"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "paid app not owned; not installed, no probe (CNF-033)"
    },
    "installedEvidence": "none \u2014 NOT OWNED: cataloged for gap analysis only, never green-checks"
  },
  {
    "id": "auto-building",
    "name": "Auto-Building 2.0",
    "category": "paid-not-owned",
    "keywords": [
      "procedural detailed buildings",
      "Blender Geometry Nodes",
      "blockout to building",
      "game-engine bake export"
    ],
    "bullets": [
      "WHAT: Auto-Building 2.0 by Julien Gauthier (released ~Jan 1, 2027), Blender 5.2+ Geometry Nodes add-on: simple mesh in, detailed building out \u2014 walls, windows, doors, trims and roofs procedurally placed from your parts/collections or presets, always editable. 82 preset buildings / 14 styles (Full), 14 standalone Auto tools (Auto-Roof, Auto-Trim, Auto-Pipe...), baking + export to game engines. Docs: auto-building.readthedocs.io.",
      "GAP IT FILLS: art-directed detailed buildings from a blockout mesh. GeoMeshy is structured/scripted procedural, Location Scout gives plain real blocks, blosm imports OSM \u2014 none dresses a blockout into a finished editable building.",
      "USE WHEN: a level needs dressed buildings fast, especially paired with a Location Scout real footprint: real block in, detailed building out, then bake/export for the engine.",
      "NOT FOR: characters or props; Blender below 5.2 (desktop version unrecorded \u2014 same gate family as Tambora's 5.3); headless pipeline runs (GUI artist tool, not wired as a stage). Preset quality unverified here.",
      "PRICE/TERMS: $25 base on Superhive, editions above that (~$45 Full per promo reels, unverified); upgrade pays only the difference. Paid add-on \u2014 purchase is Jerry's call, cataloging costs nothing.",
      "OWNED: NO \u2014 not purchased, not installed, disabled Blender preset, no spend authorized (CNF-034). Paid slot: zero-spend jobs hard-filter it; building mesh_gen runner-up below GeoMeshy, always with the slot warning."
    ],
    "license": "Paid Blender add-on (Superhive $25 base, editions higher); Blender 5.2+ (CNF-034)",
    "url": "https://superhivemarket.com/products/auto-building",
    "paid": true,
    "owned": false,
    "conflict": "CNF-034",
    "statusKind": "slot",
    "statusLabel": "slot (paid app, NOT OWNED \u2014 not purchased/installed, CNF-034)",
    "surfaces": [
      "Pipeline registry/router",
      "Blender presets (disabled)"
    ],
    "skills": [
      {
        "id": "asset_pipeline",
        "label": "asset_pipeline"
      }
    ],
    "integratesWith": [
      "blender",
      "location-scout",
      "geomeshy"
    ],
    "mcpServers": [],
    "similar": [
      "geomeshy",
      "location-scout",
      "blosm"
    ],
    "dependsOn": [],
    "probe": {
      "kind": "none",
      "label": "paid app not owned; not installed, disabled preset only (CNF-034)"
    },
    "installedEvidence": "none \u2014 NOT OWNED: cataloged for gap analysis only, never green-checks"
  }
];
