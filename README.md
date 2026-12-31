# GeoMeshy control plane

A local workbench for GeoMeshy with schema-driven command forms, an argument preview, a jobs drawer, and file and artifact previews. It uses a separate GeoMeshy binary and does not need to write into the GeoMeshy source checkout. Blender / `blender-mcp` is a disabled placeholder, not a running integration.

## Run locally

Use Node.js 24 LTS or a newer supported release, npm, and a GeoMeshy binary built or installed separately. Linux is the primary target.

```bash
npm ci
cp .env.example .env
# Set GEOMESHY_BIN and, optionally, GEOMESHY_REPO in .env.
npm run build
npm start
```

Open **http://127.0.0.1:4317/**. On Windows PowerShell use `Copy-Item .env.example .env`; use a Windows GeoMeshy executable. Without the binary you can still browse the dashboard and preview arguments, but cannot run jobs. If the web app runs on a different machine, forward the loopback port over authenticated SSH instead of binding the app to a LAN address.

1. Use **Settings → File roots** to allowlist a model directory outside the GeoMeshy clone. The server already provides a writable **App outputs** root under `.3dcp/outputs`.
2. In **Commands**, select `Build models`, pick a `.geo` or `.rhai` input, review the source and dependencies, and review the command array before submitting. An explicit output directory gives the preview and submission the same argv; a default output directory is allocated per job.
3. Use **Jobs & activity** to inspect logs and artifacts. Choose a mesh artifact for the interactive preview. HTML artifacts are shown as read-only source; the app never renders their markup.

The three image routes are separate: **A** is an experimental Python pipeline and remains disabled; **B** stores an image for LLM visual reference, not for geometry conversion; **C** is reserved for future adapters. GeoMeshy's core does not convert images into 3D models.

## Status and safety

- This is a local, single-user development build, not a multi-user service or a security sandbox. Run only trusted models and dependencies. In particular, the static Rhai import check does not provide process or filesystem isolation.
- MCP/skills registry and project export are separate from MCP runtime sessions, which are not enabled. Review export diffs; do not use a live OpenCode config as a test target.
- The deterministic System 1 heuristic does not call a provider. Real provider-backed drafting and iteration, non-heuristic System 1, and experimental Python execution are not verified.
- See [VERIFICATION.md](VERIFICATION.md) for test evidence and release blockers. [Verified GeoMeshy facts](docs/verified-geomeshy-facts.md), [documentation index](docs/geomeshy-md-index.md), and [Kanban](KANBAN.md) separate evidence from intended scope.

## Verify

```bash
npm ci
npx playwright install --with-deps chromium
GEOMESHY_BIN=/absolute/path/to/geomeshy bash tools/verify-linux.sh
```

The verification script starts a temporary local instance, runs the browser suite against it and stops that instance. It leaves verification logs and artifacts in the printed temporary directory. Tests do not count `VITE_API_MOCK=1` fixture mode as live verification.

## Asset pipeline (branch: asset-pipeline-integration)

`#pipeline` page: create asset → upload reference image → run stages
(TRELLIS.2 Modal ~$0.05 → local glTF cleanup → UniRig Modal ~$0.08 → joint
rename → clips) as jobs on the existing job spine, with spend confirmation.
Modal runs via `modal run tools/pipeline/modal_*.py` child process; token from
`MODAL_TOKEN_ID`/`MODAL_TOKEN_SECRET` (secrets store or env), never argv.
Cleanup optimization needs root devDeps (`npm i` installs @gltf-transform/*).
Clips stage needs Mesh2Motion CC0 `.bvh` files in `tools/pipeline/clips/`.
Viewer: meshopt GLBs, env lighting, animation clip state machine, skeleton,
prop GLB attach to RightHand socket.

## Ecosystem integrations (branch: feat/ecosystem-integrations)

Viewer Gaussian splats (Spark, .ply/.spz/.splat/.ksplat/.sog/.rad) + sky/lighting
presets; MCP & Skills registry additions (open-3d-skills, blender-skills,
mcp-for-blender vs rust-blender-mcp, disabled by default); File Browser Actions
drawer (pymeshlab2 repair/decimate, Filament IBL, Mesh2Motion GLB/GLTF sidecar);
External Assets with live Poly Haven CC0 search/download ("Powered by Poly
Haven") incl. MapSynth reference-scan export; Blender presets (blosm, Infinigen);
one remote-only AI Workers tab (TRELLIS.2, TripoSG, VGGT, Depth Anything 3,
HunyuanWorld, Kimodo) with license/gating badges. Optional env:
`FILAMENT_BIN_DIR`, `PYMESHLAB2_PYTHON`, `MESH2MOTION_URL`, `POLYHAVEN_USER_AGENT`.
Unconfigured tools show "Not configured / Bypassed (see CONFLICTS.md#CNF-XXX)".
See docs/ecosystem-integrations.md, specs/eco-01..06, VERIFICATION-ECOSYSTEM.md.
