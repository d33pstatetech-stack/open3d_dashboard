# CONFLICTS — ecosystem integrations

Protocol: conflicts are logged, bypassed safely (feature off / stub / runtime
detection), mirrored as Deferred / Needs Review in KANBAN.md, and surfaced in
the UI as "Not configured / Bypassed (see CONFLICTS.md#CNF-XXX)". Nothing is
force-upgraded or silently hacked. Dates: 2026-12-31. Branch:
`feat/ecosystem-integrations` (from `asset-pipeline-integration` @ 3c7e933).

## CNF-001 — Build machine is Muse's VM, not Jerry's A770 workstation
- Wave/ticket: all (ECO-001). Component: runtime environment.
- Requested vs actual: spec assumes Intel Arc A770 16GB workstation with
  Blender/Filament/Mesh2Motion/Docker. Actual VM: Node v24.22.1, Python
  3.12.3, glibc 2.39, Linux x86_64; **no Blender, Docker, Podman, uv, pnpm,
  Filament/cmgen**, no GPU. Ports: dashboard 4317 free; 3000 free here.
- Risk if forced: installing workstation tools on the VM proves nothing about
  the A770 box and could break the working dashboard.
- Bypass: runtime detection everywhere; workstation-only tools render
  "Not configured / Bypassed" states with setup instructions. Verified on
  Jerry's desktop later.
- Reconciliation: (1) Jerry runs VERIFICATION-ECOSYSTEM.md launch + smoke on
  the A770 box (recommended, ~30 min); (2) Tailscale/SSH access for Muse to
  verify remotely (parked until Jerry is home); (3) accept VM-only evidence.
- Re-enable checklist: [ ] Blender version recorded [ ] Filament bin dir set
  [ ] Mesh2Motion reachable [ ] pymeshlab2 wheel installed in venv.

## CNF-002 — Builder/reviewer model separation (OpenCode vs Muse)
- Wave/ticket: §2/§3 process (ECO-002). Component: subagent tooling.
- Requested vs actual: spec wants .opencode/agents with a different
  read-only reviewer model. Actual: this run uses Muse subagents; builder and
  reviewer are separate agents but the **same model family**. No OpenCode
  config was read for secrets or modified (global or project).
- Risk if forced: fabricating a model-separation claim.
- Bypass: independent read-only reviewer subagent; recorded honestly here and
  in VERIFICATION-ECOSYSTEM.md. Existing .opencode/agents untouched.
- Reconciliation: (1) re-run review in OpenCode on the workstation with a
  second model (recommended); (2) accept same-family review; (3) external
  human review.
- Re-enable checklist: [ ] reviewer model recorded [ ] findings diffed.

## CNF-003 — Takram atmosphere/geospatial/clouds vs React 18 (no R3F)
- Wave/ticket: Wave 1 (ECO-010). Component: viewer sky/lighting.
- Requested vs actual: @takram/three-atmosphere 0.19.1 / three-clouds 0.7.6 /
  three-geospatial 0.9.1 peer-require react >=19, @react-three/fiber >=9,
  drei/postprocessing; dashboard is React 18.3.1, plain three 0.188, no R3F.
  Takram is alpha/beta, last publishes ~May 2026, r188 compat unverified.
- Risk if forced: React 19 + R3F migration to gain a sky preset; high
  regression risk to GeoMeshy/MapSynth viewers.
- Bypass: Sky/Lighting preset selector (Studio Neutral/Day/Sunset/Overcast)
  implemented with existing three lights/environment behind the same UI
  interface; takram not installed. Selector API is the seam for a later swap.
- Reconciliation: (1) keep local presets (recommended until React 19 is
  wanted for other reasons); (2) isolated R3F island just for sky (medium);
  (3) full React 19/R3F migration (large, separate project).
- Re-enable checklist: [ ] React 19 decision [ ] takram r188+ compat verified
  [ ] bundle-size check.

## CNF-004 — Spark splats: three version OK, sample verification limited
- Wave/ticket: Wave 1 (ECO-009). Component: @sparkjsdev/spark viewer.
- Requested vs actual: spark 2.5.0 peers three >=0.180.0; installed three
  0.188.0 — **compatible, installed**. Formats PLY/SPZ/SPLAT/KSPLAT/SOG
  (pcsogs/pcsogszip)/RAD per installed types. No real splat sample on VM;
  headless WebGL may be unavailable in Playwright here.
- Risk if forced: claiming visual verification from a typecheck.
- Bypass: none needed for install; verification limited to build + unit
  format-gating + (if WebGL works) a synthetic minimal .splat smoke. Labeled
  as such in VERIFICATION-ECOSYSTEM.md.
- Reconciliation: (1) Jerry opens a real .ply/.spz splat on desktop
  (recommended); (2) commit a small CC0 splat fixture; (3) accept build-only.
- Re-enable checklist: [ ] real splat opened [ ] RAD streaming checked.

## CNF-005 — Blender absent; blender-skills needs 5.2 LTS+, splats 5.3
- Wave/ticket: Wave 1/3 (ECO-011, ECO-030). Component: Blender tab/presets.
- Requested vs actual: EL4CTEO/blender-skills v2.1.3 requires Blender
  5.2 LTS+, native Gaussian splats 5.3; rust-blender-mcp needs Blender >=4.2;
  mcp-for-blender >=3.0 (GPL-3.0+ from v2.4.0). VM has no Blender; Jerry's
  desktop version unrecorded.
- Risk if forced: presets that fail on his actual Blender.
- Bypass: Blender page with preset templates (blosm, infinigen) as
  documented, disabled-by-default job presets; both MCP options registered
  disabled-by-default; nothing executed.
- Reconciliation: (1) record desktop Blender version, enable matching preset
  (recommended); (2) install 5.3 side-by-side; (3) stay on 5.2 LTS, skip
  splat skill.
- Re-enable checklist: [ ] `blender --version` recorded [ ] one MCP chosen
  (not both — same server slot) [ ] preset dry-run.

## CNF-006 — pymeshlab2 not installed (release wheel only, preview)
- Wave/ticket: Wave 2 (ECO-020). Component: Repair/Decimate action.
- Requested vs actual: pymeshlab2 2026.12.1 is a GitHub-release wheel
  (cp312-abi3, Linux x86_64, glibc >=2.34 — VM qualifies), **not on PyPI**,
  4th preview, API may change. Not installed; no uv on VM.
- Risk if forced: unverified binary in the dashboard venv; preview API churn.
- Bypass: headless worker adapter with runtime detection
  (PYMESHLAB2_PYTHON env only; no venv auto-probe); action shows Bypassed state with
  exact install commands. Arg builder unit-tested (shell:false, sibling output); worker filter
  API is UNVERIFIED against the preview library — labeled as such.
- Reconciliation: (1) Jerry installs wheel into a dedicated venv on desktop
  and sets PYMESHLAB2_PYTHON (recommended); (2) VM venv install for smoke
  only; (3) drop MeshLab, use glTF Transform simplification (already present,
  weaker repair).
- Re-enable checklist: [ ] wheel checksum recorded [ ] venv path set
  [ ] repair smoke on a holed mesh.

## CNF-007 — Filament CLI absent
- Wave/ticket: Wave 2 (ECO-021). Component: Optimize Maps / Bake IBL.
- Requested vs actual: cmgen/roughness-prefilter/normal-blending/filamesh not
  on PATH; FILAMENT_BIN_DIR unset.
- Risk if forced: bundling/downloading a large SDK unverified.
- Bypass: detection on FILAMENT_BIN_DIR then PATH; action stays bypassed
  even when detected — CLI flags are unverified and none are fabricated.
- Reconciliation: (1) install Filament release on desktop, set
  FILAMENT_BIN_DIR (recommended); (2) build from source (slow); (3) skip IBL
  bake, keep RoomEnvironment.
- Re-enable checklist: [ ] cmgen --help runs [ ] IBL bake smoke.

## CNF-008 — Mesh2Motion sidecar not running; GLB/GLTF only
- Wave/ticket: Wave 2 (ECO-022). Component: Rig & Animate action.
- Requested vs actual: upstream README import/export **GLB/GLTF only** (DAE/FBX
  claims elsewhere are not in the repo README — treated as unsupported).
  Docker absent on VM; port 3000 free here but may be taken on desktop.
  Node 24 present (matches upstream).
- Risk if forced: FBX/DAE buttons that fail; port collision with existing
  services.
- Bypass: action gated to .glb/.gltf; MESH2MOTION_URL configurable (no default; documented compose/npm setup
  maps 3000, nothing started).
  Link/embed only when URL configured; otherwise Bypassed state.
- Reconciliation: (1) docker compose on desktop (recommended); (2) npm dev
  server on a free port, set MESH2MOTION_URL; (3) keep using pipeline clips
  stage (Mesh2Motion CC0 BVH already integrated).
- Re-enable checklist: [ ] sidecar reachable [ ] GLB round-trip checked.

## CNF-009 — AI Workers: no remote endpoints/keys configured
- Wave/ticket: Wave 4 (ECO-040). Component: remote GPU tab.
- Requested vs actual: no TRELLIS.2/TripoSG/VGGT/DA3/HunyuanWorld/Kimodo
  endpoint URLs or keys in this environment; zero local CUDA by design
  (A770 has no CUDA). Jerry has Modal/RunPod/Jev/Bivia/ScaleDown credits but
  keys are not in the VM.
- Risk if forced: fake "working" demos; spending without approval.
- Bypass: generic HTTP + RunPod (with status polling) drivers; Gradio queue
  protocol bypassed/unimplemented + explicit
  **Mock (no remote call)** driver labeled in UI; jobs fail cleanly with
  "Not configured" when no endpoint is set. License/gating badges always
  shown. Secrets referenced by env-var name only, never sent to client.
- Reconciliation: (1) Jerry adds endpoint + key via Settings/env on desktop
  (recommended); (2) deploy TRELLIS.2/UniRig Modal apps as endpoints (already
  proven in pipeline); (3) HF Spaces public endpoints (quota-limited).
- Re-enable checklist: [ ] endpoint URL set [ ] secret ref set [ ] one real
  job + result download verified [ ] license badge acknowledged.

## CNF-010 — Poly Haven live API from VM untested against real service
- Wave/ticket: Wave 1 (ECO-012). Component: External Assets search/download.
- Requested vs actual: proxy implemented per ToS (unique User-Agent
  `3d-control-plane/0.1.0 (+https://github.com/d33pstatetech-stack/open3d_dashboard; local 3D dashboard)` (POLYHAVEN_USER_AGENT overrides),
  SSRF allowlist api.polyhaven.com + download hosts, 5-min TTL cache (cache-control honoring deferred), serialized throttle, "Powered by Poly Haven" credit). Live call from
  VM may be blocked by egress policy; tests use mocked API.
- Risk if forced: claiming live verification from mocks.
- Bypass: none in code; verification labeled mock-only if live call fails.
- Reconciliation: (1) Jerry searches/downloads on desktop (recommended);
  (2) allowlist egress here; (3) accept mock evidence.
- Re-enable checklist: [ ] live search returns [ ] download into root works
  [ ] MapSynth scan-dir suffix mapping checked.

## CNF-011 — Duplicate-skill risk across skill directories
- Wave/ticket: Wave 1 (ECO-011). Component: MCP & Skills registry.
- Requested vs actual: ~/.claude/skills and ~/.config/opencode/skills may
  both exist on Jerry's desktop; VM state is not his desktop state.
  open-3d-skills README says nine skills, repo description eight.
- Risk if forced: duplicate skill listings, silent global config edits.
- Bypass: registry shows project-local entries + duplicate detection across
  the three known dirs (names only); global opencode.jsonc export is
  diff-preview only, never written silently.
- Reconciliation: (1) install skills project-local only (recommended);
  (2) symlink one canonical dir; (3) accept duplicates with badges.
- Re-enable checklist: [ ] desktop skill dirs inventoried [ ] duplicates
  resolved.

## CNF-012 — Top-nav compactness vs existing pages
- Wave/ticket: Wave 1/4 (ECO-013). Component: navigation.
- Requested vs actual: spec smoke test wants compact nav (GeoMeshy, MapSynth,
  Blender, External Assets, AI Workers — no tab sprawl); existing dashboard
  already has Commands/Files/MCP-Skills/Harness/Images/Pipeline/Settings/
  Assets/Foreplay pages Jerry uses.
- Risk if forced: removing working pages to satisfy a nav list.
- Bypass: added exactly two pages (Blender, AI Workers); no existing page
  removed or renamed. Tool tabs (GeoMeshy/MapSynth/…) unchanged.
- Reconciliation: (1) keep all pages (recommended); (2) group secondary pages
  under a "More" menu; (3) Jerry picks a reduced nav.
- Re-enable checklist: [ ] Jerry confirms nav acceptable.

## CNF-013 — geomeshy-capabilities.json absent from VM copy
- Wave/ticket: testing (ECO-050). Component: integration suite.
- Requested vs actual: 4MB docs/geomeshy-capabilities.json exists on GitHub
  main/branch but cannot be fetched into the VM copy (>1MB connector limit);
  one pre-existing integration failure locally.
- Risk if forced: none — desktop checkout has the file.
- Bypass: failure documented as pre-existing, not counted as regression.
- Reconciliation: (1) run suite on desktop (recommended); (2) split the JSON;
  (3) accept.
- Re-enable checklist: [ ] desktop suite 100%.

## Intentionally Excluded (never install)
OpenMoonRay/openmoonray, BabylonJS/Babylon.js, carson-katri/dream-textures,
paywalled Poly-Haven/polyhavenassets Blender ZIP. See
docs/ecosystem-integrations.md.
