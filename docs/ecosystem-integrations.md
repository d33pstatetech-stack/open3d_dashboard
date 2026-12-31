# Ecosystem integrations — reference

One page: every evaluated repo, chosen dashboard surface, license caveats
(including sub-model traps), hardware fit. Verified 2026-12-31 against
upstream READMEs/releases/npm. Conflicts/bypasses: [CONFLICTS.md](../CONFLICTS.md).
Specs: `specs/eco-01..06`. Branch: `feat/ecosystem-integrations`.

Surfaces: **Viewer** (shared three previewer) · **Registry** (MCP & Skills) ·
**Actions** (File Browser drawer) · **Assets** (External Assets tab) ·
**Blender** (Blender tab presets) · **AI Workers** (remote-only tab) ·
**Excluded**.

| # | Repo / package | Surface | License | Hardware fit / notes |
|---|---|---|---|---|
| 1 | sparkjsdev/spark (`@sparkjsdev/spark` 2.5.0) | Viewer — Gaussian splats PLY/SPZ/SPLAT/KSPLAT/SOG/RAD | MIT | WebGL2, three >=0.180 (installed 0.188). Runs on A770. CNF-004. |
| 2 | takram-design-engineering/three-geospatial 0.9.1 (+atmosphere 0.19.1, clouds 0.7.6, geospatial-effects 0.6.4) | Viewer — sky/lighting (**bypassed**, CNF-003) | MIT, alpha/beta | Peers react>=19 + R3F; dashboard React 18. Local presets behind same selector. |
| 3 | Moh4696/open-3d-skills | Registry — project-local skills | MIT | Nine skills (README) vs eight (description). Duplicate-dir guard CNF-011. |
| 4 | EL4CTEO/blender-skills v2.1.3 | Registry + Blender | MIT | Blender 5.2 LTS+; native splats need 5.3. CNF-005. |
| 5 | ahujasid/mcp-for-blender | Registry — disabled-by-default option | **GPL-3.0-or-later from v2.4.0** (was MIT; old PyPI metadata still says MIT — don't rely) | Blender >=3.0, Python >=3.10, uv. Unauthenticated socket: localhost only. |
| 6 | EL4CTEO/rust-blender-mcp | Registry — disabled-by-default option (pick ONE Blender MCP) | Apache-2.0 | Blender >=4.2; 21 typed tools, transactional rollback, `--exec off` safe mode, doctor check. Vendor speed claims unverified. |
| 7 | cnr-isti-vclab/meshlab2 (pymeshlab2 2026.12.1) | Actions — Repair/Decimate | GPL (MeshLab); check wheel license on install | Release wheel only, **not PyPI**; Python >=3.12, Linux glibc >=2.34. Preview API. CNF-006. |
| 8 | google/filament (cmgen etc.) | Actions — Optimize Maps / Bake IBL | Apache-2.0 | CLI tools; detect FILAMENT_BIN_DIR/PATH. CNF-007. |
| 9 | Mesh2Motion/mesh2motion-app | Actions — Rig & Animate sidecar | Code MIT, art CC0 | **Import/export GLB/GLTF only** per README. Node 24; Docker maps 3000:5173. CNF-008. |
| 10 | Poly-Haven/Public-API | Assets — live CC0 search/download | Assets CC0; API code AGPL; ToS: unique User-Agent always, visible "Powered by Poly Haven" credit when surfacing via live API | No key. Proxy + SSRF allowlist + cache. CNF-010. |
| 11 | vvoovv/blosm | Blender preset | Addon GPL-3.0-or-later; OSM data **ODbL** (attribution + share-alike); Google/Mapbox/ArcGIS tiles need own keys/terms | Blender >=4.5; online downloads. Free base vs paid Pro. |
| 12 | princeton-vl/infinigen | Blender preset | BSD-3-Clause (some CC0 parts) | CPU/RAM heavy: plan 10–30GB RAM typical, long-tail compute. Pin commit + bpy version. |
| 13 | microsoft/TRELLIS.2 | AI Workers — Image-to-3D | Code+weights MIT, **but** stock pipeline pulls nvdiffrast/nvdiffrec (NVIDIA non-commercial), RMBG-2.0 (CC BY-NC 4.0), DINOv3 (gated license) | Remote Linux CUDA >=24GB VRAM. A770: remote only. Already proven via Modal in pipeline. |
| 14 | VAST-AI-Research/TripoSG | AI Workers — Image-to-3D | MIT code+weights; demo RMBG-1.4 **non-commercial** (swap BiRefNet); optional FlashVDM/diso traps — avoid | Remote CUDA >=8GB. Geometry only, no texture. |
| 15 | facebookresearch/vggt | AI Workers — Multi-view | Code VGGT License (commercial OK, military/ITAR etc. prohibited); default weights **CC BY-NC 4.0**; commercial weights gated application | Remote CUDA; memory scales with frames (~40–80 @24GB). |
| 16 | ByteDance-Seed/Depth-Anything-3 | AI Workers — Depth | Code Apache-2.0; Small/Base/Mono-Large/Metric-Large Apache-2.0; **Giant/Nested CC BY-NC 4.0**; Large-1.1 conflicting labels — treat NC | Remote CUDA; ~2–12GB+ by variant. |
| 17 | Tencent-Hunyuan/HunyuanWorld-1.0 | AI Workers — 360° World | Tencent Community License: commercial OK **except EU/UK/South Korea**; >1M MAU needs separate license; "Powered by Tencent Hunyuan" marking | Remote CUDA; full model heavy (budget 48–80GB class), lite ~24GB. |
| 18 | nv-tlabs/kimodo | AI Workers — Text-to-Motion | Code Apache-2.0; SOMA/G1 weights NVIDIA Open Model License; **SMPL-X variant research-only**; text encoder **gated Meta-Llama-3-8B-Instruct** | Remote CUDA ~17GB, or <3GB VRAM with CPU text encoder. |
| 19 | xirtus/mapsynth (existing) | Assets + pipeline texture stage | MPL-2.0 | Already integrated; MapSynth ≠ MatSynth disclaimer stays. |
| 20 | NVIDIA SimReady (existing link) | Assets — reference link | NVIDIA terms per asset | Link only; nothing fetched server-side. |

Also kept: MatSynth dataset (HuggingFace) reference link with the
"unrelated to MapSynth" disclaimer — never fetched, never presented as a
MapSynth feature.

## SDF / world-building additions

symplect3d, mote, Pocket Factory (watchlist), MagicaCSG, Chisel,
libfive/Fidget, three-blocks SDF, Cesium 3D Tiles, Shadertoy/Inigo
Quilez, Isoform, Womp, Unbound Loop, Substance 3D Modeler, plus
shader/three.js/Cesium/SDF skills & MCP entries: see
[WORLD-WORKFLOW.md](WORLD-WORKFLOW.md) and CONFLICTS.md CNF-014..023.

## Intentionally Excluded

Do not install or re-add without Jerry's explicit word:

- **OpenMoonRay/openmoonray** — excluded.
- **BabylonJS/Babylon.js** — excluded (three.js is the viewer/runtime).
- **carson-katri/dream-textures** — excluded.
- **Poly-Haven/polyhavenassets Blender ZIP** — paywalled; use the free
  Public API instead.

## Hardware summary (Jerry's workstation)

Intel Arc A770 16GB, no native CUDA: viewer/registry/actions/assets run
locally; every AI Worker model is remote-only with a "Remote GPU Required"
badge. No CUDA toolkit or PyTorch CUDA wheels are installed by this work.
