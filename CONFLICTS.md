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
- Amendment (2026-12-31, Tech Stack tab): Jerry explicitly requested a
  "Tech Stack" tab, so nav grows by exactly one page (#techstack, after
  Asset pipeline). This is his decision against the compact-nav bypass
  above; no existing page removed or renamed. Recorded here per protocol;
  the "More" menu reconciliation stays open if sprawl bites later.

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

## CNF-014 — symplect3d: binary not built on desktop; CPU minutes/frame; no file contract
- Wave/ticket: SDF/world (WORLD-001). Component: QA/export tool + Actions status.
- Requested vs actual: symplect3d v0.4.0 (MIT, Rust) proven on the VM
  (rock_pool 84-169s/frame @960x540; deterministic Beauty/Clay QA pairs,
  layered cloth, shore whitewater, impact bake/replay; agent skill
  installed locally). Not built on Jerry's desktop; scenes are authored
  as Rust examples — no glTF/OBJ/texture loading, no generic
  file-in/file-out contract. wgpu accelerates particles/noise only;
  pictures are CPU-drawn, so it is not a realtime world renderer.
- Risk if forced: wiring a fake file action around a scene format that
  does not exist; QA stage silently taking minutes/frame unbudgeted.
- Bypass: router slot (qa/export), registry skill entry disabled,
  Actions detection only (SYMPLECT3D_BIN or PATH) with explicit
  status-only refusal in runFileAction. `configured` stays false even
  when the binary is detected (Filament pattern; detection is reported
  in detail only). Nothing executed.
- Reconciliation: (1) cargo build v0.4.0 on desktop, set SYMPLECT3D_BIN,
  time one QA pair (recommended); (2) define a graph->Rust-scene
  codegen contract, then wire execution; (3) keep status-only.
- Re-enable checklist: [ ] binary built + version recorded
  [ ] SYMPLECT3D_BIN set [ ] one Beauty/Clay pair timed.

## CNF-015 — Pocket Factory closed/unreleased
- Wave/ticket: SDF/world (WORLD-001). Component: world tool catalog.
- Requested vs actual: Pocket Factory (@ty_kra_lab) SDF modeller/engine
  with single-HTML demos; closed/unreleased as far as public sources
  show. Claims (415KB procedural Miami, parametric human, GI
  re-converging in 2-3s) unverified.
- Risk if forced: depending on a product that cannot be installed.
- Bypass: watchlist tool entry; router hard-filters watchlist with an
  explicit reason (pin honored with warning). Build on the technique.
- Reconciliation: (1) revisit if it ships with a license (recommended);
  (2) drop the entry.
- Re-enable checklist: [ ] public release [ ] license recorded.

## CNF-016 — mote: browser/GPU/VRAM floor, feature-incomplete
- Wave/ticket: SDF/world (WORLD-002). Component: splat-bake stage.
- Requested vs actual: mote (3merillon/mote, MIT) density-field ->
  Gaussian splat planet needs desktop Chrome/Edge 157+, ~4.18GB VRAM
  (median 6.79ms GPU frame @1080p on RTX 3080 upstream). Houses, trees,
  water, digging, characters explicitly not built. VM has no GPU/browser
  verification path.
- Risk if forced: claiming planet-scale splat bake works on the A770
  from upstream numbers on different hardware.
- Bypass: slot tool + slot workflow stage. No heightfield bake or
  endpoint exists; groundHeight per-point probes are the honest subset.
- Reconciliation: (1) Jerry opens mote on desktop Chrome/Edge, records
  VRAM/fps on A770 (recommended); (2) skip mote, bake splats via Spark
  formats only.
- Re-enable checklist: [ ] mote runs on A770 [ ] brick export path checked.

## CNF-017 — Windows-only / paid-export SDF editors (MagicaCSG, Substance)
- Wave/ticket: SDF/world (WORLD-001). Component: mesh_gen editor catalog.
- Requested vs actual: MagicaCSG is Win64-only (OpenGL 4.6, Beta 0.7.6);
  the free Demo is noncommercial-personal with NO mesh export — export
  is Patreon Beta (old 0.0.1 PLY export is gone). Substance 3D Modeler
  is proprietary Adobe, Windows-only. Dashboard/VM is Linux; desktop OS
  for these editors is not the pipeline host.
- Risk if forced: router picks an editor that cannot export or cannot run.
- Bypass: both cataloged as bypassed; router hard-filters them with the
  reason. Womp/Unbound Loop cover browser-editor slots instead.
- Reconciliation: (1) buy MagicaCSG Beta only if hands-on Windows
  sculpting is wanted (recommended: skip); (2) drop entries.
- Re-enable checklist: [ ] export license/terms recorded [ ] GLB/PLY
  round-trip checked.

## CNF-018 — Chisel paid + GPL dispute; Blender absent
- Wave/ticket: SDF/world (WORLD-002). Component: mesh bake / Blender preset.
- Requested vs actual: Chisel (Blender SDF add-on) is GPL but paid
  ($35/$60/$160 tiers, v6.0 Nov 2026, Blender 4.5-5.2, dual-contouring
  meshing, mesh->SDF); a Dec 2026 GPL source-availability dispute is
  unresolved. Blender is absent on the VM (CNF-005) and the desktop
  version is unrecorded.
- Risk if forced: paying into a license dispute; presets failing on the
  actual Blender version.
- Bypass: slot tool + disabled Blender preset with this reference;
  libfive/Fidget (MPL) is the free bake path in the router.
- Reconciliation: (1) record desktop Blender version, wait for dispute
  resolution, then decide purchase (recommended); (2) libfive-only bake.
- Re-enable checklist: [ ] Blender version recorded [ ] dispute resolved
  [ ] dual-contouring bake smoke to glTF.

## CNF-019 — Cesium 3D Tiles: ion keys, unratified 2.0, dead MCP omitted
- Wave/ticket: SDF/world (WORLD-003). Component: export stage.
- Requested vs actual: Cesium 3D Tiles Gaussian splat LOD shipped
  2026-04-27 (glTF KHR_gaussian_splatting/SPZ); 3D Tiles 2.0 is not yet
  OGC-ratified. Cesium ion assets need an account/token (none
  configured, no sign-ups in this work). CesiumGS/cesium-ai-integrations
  is deprecated upstream — deliberately omitted from the registry;
  gaopengbin/cesium-mcp is cataloged instead (telemetry ON by default,
  CESIUM_TELEMETRY_DISABLED=1 required).
- Risk if forced: export stage depending on an unratified spec + a
  token nobody approved; telemetry phoning home by default.
- Bypass: slot tool + slot export stage; no ion calls, no keys.
- Reconciliation: (1) Jerry decides on ion account (recommended only if
  geospatial streaming is a real target); (2) three.js/OpenGame export
  only.
- Re-enable checklist: [ ] ion decision recorded [ ] telemetry disabled
  [ ] tileset round-trip checked.

## CNF-020 — WGSL preview generated, not browser-verified on VM
- Wave/ticket: SDF/world (WORLD-002). Component: preview stage.
- Requested vs actual: generateWgsl() emits a raymarch snippet from the
  validated graph and is unit-tested as a string (primitives/ops
  inlined, no injection surface). The VM cannot compile/run it in a
  browser; three.js TSL wiring (WGSL on WebGPU, GLSL fallback) is not
  done. UI panel is likewise not visually verified here.
- Risk if forced: claiming a working realtime preview from string tests.
- Bypass: preview stage is a slot with this reference; evaluator +
  codegen are the ready, tested subset.
- Reconciliation: (1) desktop checklist in docs/WORLD-WORKFLOW.md —
  compile in Chrome/Edge WebGPU + TSL fallback, screenshot, fps
  (recommended); (2) accept string-only evidence.
- Re-enable checklist: [ ] WGSL compiles in browser [ ] colonnade
  screenshot matches evaluator probes [ ] fps recorded on A770.

## CNF-021 — three-blocks license: PolyForm Noncommercial, core unverified
- Wave/ticket: SDF/world (WORLD-002). Component: runtime SDF preview.
- Requested vs actual: three-blocks SDF raymarching (mesh->sampled SDF,
  splat->solid, TSL WGSL/GLSL) npm packages found are PolyForm
  Noncommercial 1.0.0; core license unverified. It is NOT MIT and must
  not be presented as such. WebGPU/TSL-first; static SDF generation
  needs three-mesh-bvh.
- Risk if forced: noncommercial code landing in a commercial-bound
  pipeline under a wrong license assumption.
- Bypass: slot tool with license warning in the declaration; workflow
  prefers the dashboard's own generated WGSL/TSL snippet.
- Reconciliation: (1) verify core license upstream before any install
  (recommended); (2) own-snippet preview only.
- Re-enable checklist: [ ] license text recorded [ ] commercial-use
  decision made.

## CNF-022 — Brief skill bundle not installed in .agents/skills
- Wave/ticket: SDF/world (WORLD-002, review fix). Component: brief stage.
- Requested vs actual: brief stage claimed ready with skill bundle
  phase-world-sdf / domain-world / symplect3d / shader-skills, but none
  of the four is installed in .agents/skills (symplect3d exists only as
  a local custom skill; shader-skills is a disabled registry entry).
- Risk if forced: agent authoring presented as wired when the bundle
  resolve would report every skill missing.
- Bypass: brief stage is a slot with this reference. Separately ready:
  graph validator + evaluator + WGSL codegen (collision stage,
  POST /api/pipeline/world/plan).
- Reconciliation: (1) author/install the four skills project-local
  (recommended); (2) drop the bundle claim, hand-author graphs.
- Re-enable checklist: [ ] four skills present in .agents/skills
  [ ] bundle resolve reports no missing [ ] one brief -> graph run.

## CNF-023 — Cataloged SDF editors/kernels not installed or wired
- Wave/ticket: SDF/world (WORLD-001/002, review fix). Component:
  libfive-fidget, isoform, womp, unbound-loop, shadertoy-iq.
- Requested vs actual: all five are catalog entries only — libfive/
  Fidget (MPL) and Isoform (MIT per listing) not installed; Womp and
  Unbound Loop are paid SaaS (paid: true, hard-filtered at
  spend_cap_usd 0); Shadertoy/IQ is reference material, not a tool.
  Bake-mesh stage tool is libfive-fidget, so its conflict is this one
  (Chisel, the paid alternative, keeps CNF-018).
- Risk if forced: router/UI implying a mesh bake or editor is runnable.
- Bypass: slot status + slot-pick warning everywhere; nothing executed,
  no accounts, no installs in this work.
- Reconciliation: (1) install libfive/Fidget or Isoform and smoke a
  dual-contouring bake (recommended); (2) keep catalog-only.
- Re-enable checklist: [ ] tool installed + license recorded
  [ ] bake smoke to glTF [ ] status flipped to ready.

## CNF-024 — Tech Stack UI not browser-verified on VM
- Wave/ticket: Tech Stack tab (2026-12-31). Component: web UI.
- Requested vs actual: card grid + native <dialog> modal (backdrop-click
  close, selection swap, focus/scroll reset) implemented and build/type/
  lint/unit verified; the VM has no browser verification path (CNF-001),
  so layout, dialog behavior and better-ui shadow-ring rendering are not
  visually verified. Same class as CNF-020.
- Risk if forced: claiming a polished, working modal from code reading.
- Bypass: code follows the existing Add Tool/Registry dialog pattern;
  state is read from the component, not rendered. Nothing faked.
- Reconciliation: (1) Jerry opens #techstack on the desktop, clicks a
  card, swaps via a relation sub-card, closes via backdrop/Esc
  (recommended); (2) accept code-only evidence.
- Re-enable checklist: [ ] grid renders 6 categories [ ] modal opens/swaps/
  closes [ ] green checks match the header count.

## CNF-025 — Tech Stack curation vs source registries; siloed/unprobed entries
- Wave/ticket: Tech Stack tab (2026-12-31). Component: catalog merge.
- Requested vs actual: curated metadata (66 tools) can drift from the
  source registries. Where they disagree the source wins at request time
  (AI_MODELS license warnings over catalog summaries, e.g. TRELLIS.2;
  disabled registry/preset entries; router watchlist/bypassed; conflict
  and paid from the pipeline registry). symplect3d is the one deliberate
  exception: its registry skill entry is disabled but the card keeps its
  bypassed identity (CNF-014). Six curated tools have no URL (Pocket
  Factory, MagicaCSG, Unbound Loop, Substance Modeler, Unity,
  blender-mcp) — cards render without an external link rather than a
  guessed one. OpenGame is exactly one siloed card: installed on the VM
  (no Chrome/git-lfs), 472 templates internal, not in dashboard
  registries, and deliberately NOT probed, so it never shows a green
  check from this tab. User-added adapters with no catalog card are not
  shown (catalog integrity test fails if a registered tool lacks a card).
- Risk if forced: stale license/status presented as live truth; a green
  check the dashboard cannot actually evidence.
- Bypass: merge-at-request + honesty rules in
  server/src/features/tech-stack.ts; evidence names mechanisms only.
- Reconciliation: (1) add catalog cards when registries grow (test
  enforces); (2) probe OpenGame if it ever joins the dashboard.
- Re-enable checklist: [ ] desktop green-check set sanity-checked
  [ ] OpenGame probe decision.
- Follow-up (pre-push review of 77cc9f5, 2026-12-31): H1/H2/M1/M6 fixed
  in the follow-up commit (pymeshlab2 configured/detected only, never
  verified, CNF-006; directory paths rejected by stat.isFile in all
  probes; detectedOnly honored structurally via ActionStatus.detected,
  no detail-text regex; verbatim license assertions added). M4 left
  as-is deliberately: verified cards that still carry a conflict chip
  (Spark CNF-004 sample verification, GeoMeshy CNF-013, Poly Haven
  CNF-010, sdf-world CNF-022) are not installation-absence conflicts,
  so dropping the chip on verify would hide live caveats. M2/M3/M5
  from the same review are redesign-class and were NOT attempted;
  they remain open follow-ups under this entry for a later pass.


## CNF-026 — Tambora: Blender 5.3 required, Intel Arc untested upstream
- Wave/ticket: Tambora addition (2027-01-01). Component: pipeline
  registry/router (qa/export), Tech Stack View & Render card (catalog
  now 67 tools), Blender preset.
- Requested vs actual: Tambora (ZDisket/Tambora, v0.1, repo created
  2026-12-28, GPL-3.0-or-later, bundled NVIDIA NRD own license) is a
  pure-Vulkan RT Blender render engine (no CUDA/OptiX) targeting RTX,
  AMD RX 6000-9000 and Intel Arc — but upstream states it has been
  tested ONLY on NVIDIA (RTX 5090 Linux; Windows less tested), so
  Jerry's Arc A770 is claimed, not proven. It requires Blender 5.3
  (Win10/11 or Ubuntu 24.04+, RT GPU); the VM has no Blender/GPU and
  Jerry's desktop Blender version is still unrecorded (CNF-005), so
  even the 5.3 precondition cannot be checked from here.
- Risk if forced: presenting an untested-on-Arc v0.1 engine as a ready
  render path; dev RTX 5090 benchmarks (stills 1.2-5.6x Cycles,
  Persistent Data max 3.5x with Cycles winning 2/7, Fast Animation
  8spp not equal quality) say nothing about A770 performance/quality.
  Simplified glass, brightness drift, no OSL/stereo/rolling shutter.
- Bypass: slot status in the router (never a ready pick; pin honored
  with the slot warning, same as other slot tools), disabled Blender
  preset, Tech Stack probe `none` + depends_on blender so it can never
  green-check on this VM. Nothing installed or executed.
- Reconciliation: (1) record desktop Blender version (CNF-005); if 5.3,
  install the Tambora extension zip on the A770 box and smoke a still +
  Preview Animation, reporting Arc results upstream (recommended);
  (2) keep catalog-only until upstream tests Arc/AMD; (3) drop it.
- Re-enable checklist: [ ] Blender 5.3 recorded on desktop
  [ ] Tambora extension installed there [ ] A770 still render smoke
  [ ] status flipped from slot only after that evidence.

## CNF-027 — Atlas: paid hosted service, credit-expiry conflict, key/spend gating
- Wave/ticket: World Labs Atlas registration (2027-01-01). Component:
  pipeline registry/router (world phase), Tech Stack World & Terrain
  card (catalog now 68 tools), MCP registry entry, Settings key slot,
  docs/WORLD-WORKFLOW.md Atlas alternative.
- Requested vs actual: Atlas (atlas.worldlabs.ai, full release
  2026-11-12; successor to Marble, Marble API discontinued 2027-01-08,
  no migration) is a proprietary hosted world model: pose/generate
  views -> posedImages2Splats (SPZ/PLY) -> splats2Mesh (textured GLB +
  optional box colliders). Jerry has free Atlas credits personally, but
  registration must not sign in, use/ask for his key, or spend. Two
  facts conflict upstream: billing docs say purchased credits do not
  expire (1,000cr=$1; draft 500cr, refined 5,000cr, mesh 500cr,
  Frameboy 500cr/min, failed runs free), while the Terms of Service
  say API credits expire one year after purchase (promo grants were
  seen expiring at one year). Hosted MCP
  (https://api.atlas.worldlabs.ai/mcp) is sign-in based with no API
  key, so the usual key-slot pattern does not gate it — enabling it
  would spend under Jerry's account session.
- Risk if forced: silent credit spend (refined run $5, chains more),
  a green check the dashboard cannot evidence for a hosted service,
  credits assumed non-expiring that lapse at one year, splat artifacts
  (sky/foliage/thin structures/windows) and camera-visible-only mesh
  presented as editable world source.
- Bypass: slot status in the router (paid=true, so spend_cap_usd 0
  hard-filters it; pin honored with the slot warning), ATLAS_API_KEY
  write-only Settings slot left empty (presence = configured only,
  never verified; presence-only Test, no live probe), key host-bound
  to api.atlas.worldlabs.ai, assertAtlasRunAllowed gate
  (server/src/pipeline/atlas.ts) requiring key + explicit per-run
  confirm_spend before any future execution code, hosted MCP registry
  entry disabled by default, CLI/skills noted not installed. No Atlas
  client, sign-in, or API call in the dashboard.
- Reconciliation: (1) Jerry adds his project key in Settings and
  confirms balance/expiry in his account, then execution is wired
  behind the gate and smoked with ONE draft splat (500cr) under
  per-run confirmation (recommended when he wants it); (2) keep
  catalog-only; (3) drop it. Plan credit use on the one-year expiry
  until World Labs reconciles billing docs vs ToS.
- Re-enable checklist: [ ] Jerry's ATLAS_API_KEY in Settings slot
  [ ] balance/expiry confirmed in his account [ ] client wired behind
  assertAtlasRunAllowed [ ] one draft-splat smoke with confirm_spend
  [ ] status flipped from slot only after that evidence.

## CNF-028 — Bob: young/fast-moving, tail latency, .pipe is code, binary not bundled
- Wave/ticket: Bob addition (2027-01-01, Jerry-directed). Component:
  pipeline registry/router (concept/mesh_gen), Tech Stack Generate card
  (catalog now 69 tools), Actions eval, MCP registry entry.
- Requested vs actual: Bob (Bndrwe/bob, MIT, repo created 2026-12-18,
  v2.0 released 2027-01-01, 5,656 stars when checked that day) is an
  agent-first modeling/lighting/path-tracing engine in one ~1.3MB
  no-dependency binary (Linux/Windows/macOS, +FBX/GPU variants).
  Verified live on the VM with a SHA256-checked binary (kept outside
  the repo): bracket .pipe -> GLB in ~10ms, all parts watertight,
  640x480 16spp render 4.4s CPU. But it is two weeks old and moving
  fast; headline benchmarks are startup-dominated (245x Blender),
  ~2x Sculta average / 4x less memory, and an outside-corpus test
  showed slow tail-latency outliers. A .pipe script is code: load()
  reads mesh paths the server process can read (relative to cwd).
  The MCP server is an in-repo Python script (tools/mcp/bob-mcp.py),
  not reviewed or installed here.
- Risk if forced: bundling/committing an unpinned two-week-old binary;
  a green check from mere file presence; running untrusted .pipe
  scripts as if they were data; tail-latency hangs with no cap;
  enabling an unreviewed MCP that drives script execution.
- Bypass: ready-capable, but green ONLY when the real `bob version`
  probe passes on the host (BOB_BIN — no silent PATH fallback when
  set — or PATH; argv-only spawn, shell:false, env allowlist, 2s
  timeout, exit 0 + `bob <version>` line required; absent or
  probe-failed never verifies). Binary never bundled/downloaded by
  the dashboard. Eval action gated like the other file actions:
  user-picked .pipe in an allowlisted root only, sibling _bob.glb
  (never overwrites), `bob eval --json --scene` argv-only (--scene
  required or parts are dropped), cwd = script dir, 60s timeout with
  process-group kill, 4MiB script / 512MiB output caps, JSON ok
  check, partial output removed on failure, re-probe at run time.
  No render/batch/variant wiring yet. MCP registry entry
  disabled-by-default. Conflict chip stays even when verified
  (caveats, not absence only; CNF-025 M4 pattern).
- Reconciliation: (1) install a pinned, SHA256-verified bob on the
  desktop, set BOB_BIN, smoke a bracket .pipe -> _bob.glb and one
  render, watch tail latency on real parts (recommended);
  (2) review tools/mcp/bob-mcp.py before enabling the MCP entry;
  (3) keep catalog-only if upstream churns or tail latency bites.
- Re-enable checklist: [ ] pinned version + SHA256 recorded on desktop
  [ ] BOB_BIN set there [ ] eval smoke to _bob.glb [ ] MCP reviewed
  before enabling.

## CNF-029 — MPFB2: Blender extension slot, generic human, desktop Blender unverified
- Wave/ticket: MPFB2 + Handcraft addition (2027-01-01, Jerry-directed,
  from the 7-repo character-pipeline post evaluation; the other five
  were already-owned, noncommercial-licensed, CUDA-locked, or
  watch/skip). Component: pipeline registry/router
  (concept/mesh_gen/rig), Tech Stack Generate card (catalog now 71
  tools with CNF-030), disabled Blender preset.
- Requested vs actual: MPFB2 (makehumancommunity/mpfb2, GPL code,
  CC0 assets/output, Blender 4.2+ extension, actively maintained) is
  a parametric human generator in Blender: age/build/face/proportion
  sliders, skin/eyes/hair/clothes packs, rig + weights + finger
  bones, CPU-only. It fills the clean-topology rigged human base gap
  TRELLIS.2 leaves. But it is a generic slider human — no photo
  likeness, MakeHuman faces read as MakeHuman — and it is not
  installed or verified here: no Blender on the VM, desktop Blender
  version unrecorded (CNF-005), so the 4.2+ requirement is unchecked
  on Jerry's machine.
- Risk if forced: a green check the dashboard cannot evidence;
  routing hero characters to a generic base expecting likeness;
  treating its rig phase as rigging arbitrary meshes.
- Bypass: slot status in the router (paid=false; +40 character
  mesh_gen boost below TRELLIS.2's +50 hero, +50 and the pick when
  editability=full hard-filters TRELLIS.2 — always with the slot
  warning; rig phase unboosted so UniRig stays the auto-rig pick;
  pin honored with slot warning), disabled Blender preset (pill
  disabled, as with Tambora/Chisel), probe none + depends_on
  blender — never verifies on this host. No install, no Blender
  automation wired.
- Reconciliation: (1) install MPFB2 in desktop Blender 4.2+, generate
  a base human, export GLB, eyeball topology/rig/finger bones and a
  Handcraft clip retarget (recommended when a human character is on
  deck); (2) keep catalog-only; (3) drop it.
- Re-enable checklist: [ ] desktop Blender version recorded >= 4.2
  [ ] MPFB2 installed there [ ] base-human GLB export smoked
  [ ] status flipped from slot only after that evidence.

## CNF-030 — Handcraft: two-week-old hand-animation library, quality unverified, finger-bone gate
- Wave/ticket: MPFB2 + Handcraft addition (2027-01-01, Jerry-directed).
  Component: pipeline registry/router (animate), Tech Stack Rig &
  Animate card (catalog now 71 tools with CNF-029).
- Requested vs actual: Handcraft (kevintngo/handcraft, MIT, published
  2026-12-17, single maintainer, no releases) offers 64 procedural
  (not mocap) hand motions at 60fps, left/right, finger layer
  separable from wrist/arm, browser preview/retarget/export,
  glTF/GLB + Blender + Unreal. It fills the Mesh2Motion
  mitten-hands gap. But quality is unverified here, upstream is two
  weeks old, and retargeting only works on rigs with finger bones —
  MPFB2 rigs have them, UniRig output does not guarantee them.
- Risk if forced: presenting unverified clips as production-ready;
  retargeting onto fingerless UniRig skeletons and silently losing
  the hand layer; depending on an unreleased single-maintainer repo.
- Bypass: slot status in the router (paid=false; +40 animate
  character boost below Mesh2Motion's +50 body-clip pick, eligible
  runner-up with slot status/conflict shown; pin honored with slot
  warning), probe none — never verifies on this host. No install,
  no clip files vendored.
- Reconciliation: (1) preview clips in the browser tool, retarget one
  onto an MPFB2 rig, eyeball fingers/grip in the viewer (recommended
  with CNF-029's smoke); (2) keep catalog-only; (3) drop it if
  upstream stalls or quality disappoints.
- Re-enable checklist: [ ] clip quality eyeballed [ ] retarget smoke
  on a finger-bone rig [ ] status flipped from slot only after that
  evidence.

## CNF-031 — Location Scout: hosted OSM blockout slot, attribution, no API
- Wave/ticket: Location Scout addition (2027-01-01, Jerry-directed,
  from his check of tools.oyasumi-gamedev.com/rokehan). Component:
  pipeline registry/router (world), Tech Stack World & Terrain card
  (catalog now 72 tools).
- Requested vs actual: Location Scout / Dokodemo Rokehan (MIYADAIKU,
  free browser tool, no signup, English UI) builds a real city block
  in 3D from OpenStreetMap + elevation data (buildings/roads/trees/
  terrain) from a place name/address/coordinates, renders manga
  line/tone, exports PNG/SVG/GLB/FBX/OBJ; commercial use with OSM
  (ODbL) + elevation attribution, exports may not be resold as
  assets. It fills the instant real-location blockout gap blosm
  (Blender + cleanup), Cesium (streaming tiles, not exportable
  blocks) and GeoMeshy (fictional procedural) leave. But output is
  extruded footprints with mapped-or-guessed heights and no
  facades/textures/PBR — blockout/background grade — and it is a
  third-party hosted tool: manual browser export, no API,
  availability not guaranteed, nothing to install or probe.
- Risk if forced: presenting a hosted manual-export tool as wired
  or verified; shipping exports without OSM/elevation attribution;
  treating blockout geometry as hero environment.
- Bypass: slot status in the router (paid=false; world phase +40
  eligible runner-up below sdf-world's +50 for fictional worlds;
  new real_location job constraint flips it to the +50 pick and
  stands sdf-world's boost down — always with the slot warning;
  pin honored with slot warning), probe none — never verifies on
  this host. No client, no scraping, no vendored exports. Sister
  tools Background Gacha / World Gacha noted in boundary only, not
  cataloged.
- Reconciliation: (1) export a known block (e.g. Columbia, MD) as
  GLB, eyeball scale/heights in the viewer, dress with
  MapSynth/Poly Haven, confirm attribution wording (recommended
  when a real-location level is on deck); (2) keep catalog-only;
  (3) drop it if the hosted tool disappears or terms change.
- Re-enable checklist: [ ] GLB export smoked + eyeballed
  [ ] attribution line recorded for shipped use
  [ ] status flipped from slot only after that evidence.

## CNF-032 — Tiny Planet: no-license planet generator slot
- Wave/ticket: Tiny Planet addition (2027-01-02, Jerry-directed,
  from his check of github.com/lasseastrup/tinyplanet). Component:
  pipeline registry/router (world), Tech Stack World & Terrain card
  (catalog now 73 tools).
- Requested vs actual: Tiny Planet (lasseastrup/Tinyplanet, Oct
  2026, TypeScript/Three.js) is a procedural stylized planet
  generator in the browser — geodesic terrain, climate/biome model,
  oceans/lava, atmosphere scattering, clouds, rings/moons, tiny
  diorama worlds with forests/villages, 13 presets, deterministic
  seed-in-URL, flight prototype; exports GLB (vertex colors,
  instanced props, params in extras) + settings JSON, generator
  DOM-free/embeddable. It fills the seeded stylized planet/diorama
  gap mote (splat planet) and Pocket Factory (closed) leave. BUT
  the repo has NO LICENSE file — all rights reserved by default —
  so embedding/vendoring the generator code in a shipped game is
  not licensed; hosted tool use and exported GLBs are the safer
  path.
- Risk if forced: shipping embedded Tiny Planet code without a
  license; presenting a hosted manual-export tool as wired or
  verified.
- Bypass: slot status in the router (paid=false; world phase +30
  eligible below sdf-world +50 fictional and Location Scout
  +40/+50 real-location, pin honored with slot warning), probe
  none — never verifies on this host. No vendored code, no client,
  no scraping.
- Reconciliation: (1) ask author for a license / permission before
  any code embedding (recommended if a planet world is on deck);
  (2) use hosted tool + GLB export only, eyeball an export in the
  viewer; (3) drop it if terms/repo change adversely.
- Re-enable checklist: [ ] license clarified or permission recorded
  [ ] GLB export smoked + eyeballed
  [ ] status flipped from slot only after that evidence.

## CNF-033 — GreenLight Forge: paid app NOT OWNED, agent-written GPU shots
- Wave/ticket: Paid-apps-not-owned category (2027-01-02,
  Jerry-directed: new category for paid apps he has not got, with
  description/gap/when/not-for). Component: pipeline registry/router
  (qa/export), Tech Stack Paid apps — not owned card (catalog 75).
- Requested vs actual: GreenLight Forge (wpsoul/greenlight-forge,
  Dec 21 2026) — coding agent writes native GPU code (Metal/CUDA/
  WebGPU/JS) per shot; Forge gives editor/timeline/takes/controls/
  segment re-render; films, interactive scenes, browser games, FX
  sprite-sheet bakes. Fills the agent-native sim/VFX-shot gap
  fframes/Remotion (code video), symplect3d (offline QA) and Bob
  (stills) leave. BUT: not purchased/installed; Forge ships no
  renderer (quality = agent GPU code); 10x Cycles claims unverified;
  A770 = WebGPU/JS weak path (native is Metal/CUDA); free tier caps
  at 1080p SDR, Pro $69/yr or $199 lifetime for 8K/HDR/EXR.
- Risk if forced: spending/installing without Jerry's word;
  presenting an unowned tool as available/verified; expecting
  native speed on Intel Arc.
- Bypass: slot, paid=true (zero-spend hard-filter), owned=false,
  probe none — never verifies. No install, no npx run, no spend.
- Reconciliation: (1) Jerry buys Pro only if a VFX/film shot is on
  deck (free 1080p tier can be trialed first, on his word);
  (2) keep catalog-only; (3) drop if terms/pricing worsen.
- Re-enable checklist: [ ] Jerry's explicit purchase/install word
  [ ] trial shot rendered + eyeballed [ ] owned flipped only then.

## CNF-034 — Auto-Building 2.0: paid app NOT OWNED, Blender 5.2 gate
- Wave/ticket: Paid-apps-not-owned category (2027-01-02,
  Jerry-directed). Component: pipeline registry/router
  (world/mesh_gen building runner-up), disabled Blender preset,
  Tech Stack Paid apps — not owned card (catalog 75).
- Requested vs actual: Auto-Building 2.0 (Julien Gauthier, ~Jan 1
  2027, Blender 5.2+ Geometry Nodes) turns a blockout mesh into a
  detailed editable building (walls/windows/doors/roof from parts
  or 82 presets/14 styles Full, 14 Auto tools, bake + game-engine
  export). Fills the art-directed-building gap GeoMeshy
  (structured), Location Scout (plain real blocks) and blosm (OSM
  import) leave; pairs with a Location Scout footprint. BUT: not
  purchased/installed ($25 base Superhive, editions higher, ~$45
  Full unverified); Blender 5.2+ gate with desktop version
  unrecorded; preset quality unverified; GUI tool, not headless.
- Risk if forced: spending without Jerry's word; presenting an
  unowned add-on as available; Blender-version breakage.
- Bypass: slot, paid=true (zero-spend hard-filter), owned=false,
  disabled preset, probe none — never verifies. No purchase.
- Reconciliation: (1) Jerry buys only when dressed buildings are
  on deck and desktop Blender >=5.2 is confirmed; (2) keep
  catalog-only; (3) drop if pricing/terms worsen.
- Re-enable checklist: [ ] Jerry's explicit purchase word
  [ ] Blender >=5.2 confirmed [ ] sample building baked/exported
  + eyeballed [ ] owned flipped only then.

## Intentionally Excluded (never install)
OpenMoonRay/openmoonray, BabylonJS/Babylon.js, carson-katri/dream-textures,
paywalled Poly-Haven/polyhavenassets Blender ZIP. See
docs/ecosystem-integrations.md.
