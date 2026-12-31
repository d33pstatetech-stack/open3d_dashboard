# Asset pipeline (branch asset-pipeline-integration)

Implemented Dec 30, 2026 per PIPELINE-ARCHITECTURE.md roadmap slices
1/2/3-plan/4-skeleton/9/9b. Dec 30 (later): feat/mapsynth-adapter content
incorporated into this branch (adapter, PBR preview, External Assets +
Foreplay pages; counts/source_doc_files/health-regex bugs fixed; timeouts
keyed by tool; refs-dir containment) plus Settings -> API keys & tokens
panel (Jev/Bivia/ScaleDown/Modal/LLM/System1/MCP, write-only, last-4 mask,
test buttons). Binary cli-captures from that branch are not in the snapshot
push (text-only); they are documentation captures, not runtime inputs.
docs/geomeshy-capabilities.json is inherited from main on GitHub.

## Landed
- Tool registry + router (`server/src/pipeline/registry.ts`): capability
  declarations (GeoMeshy, MapSynth, Sculta, Blender, Blender MCP,
  TRELLIS.2, UniRig, Mesh2Motion, glTF Transform, three.js, Foreplay
  experimental), hard filters -> domain rules -> scoring, BM25 shortlist,
  user pins win with warnings, quality_target, engine targets incl.
  foreplay. `GET /api/pipeline/tools`, `POST /api/pipeline/route`.
- Decision layer (`decision.ts`, slice 9): Jev/Bivia via /v1/systemone
  (Choice+Noul gate, code-owned thresholds accept .70/ask .45/noul .60,
  abstention escalates), ScaleDown classify/extract/toolcall/summarize/
  compress, per-task failover, BM25 fallback with no keys, decision log
  + credit ledger under .3dcp/decisions/. Keys: secrets dir or env
  JEV_API_KEY / BIVIA_API_KEY / SCALEDOWN_API_KEY. Never in code/argv.
- Texture stage (slice 9b): `texture` stage runs mapsynth binary
  (preset/seed/size -> PBR set in texture/). UV contract in registry
  boundary_cases. PbrPreview hookup arrives with mapsynth branch merge.
- Skills (slice 2): `.agents/skills/` seed library (12 skills),
  bundle resolver phase+domain+style, versions+hashes in lineage.
  `GET /api/pipeline/skills`, `POST /api/pipeline/skills/bundle`.
- Game-idea front end (slices 3/4 skeleton): manifest schema +
  validation, DAG batch planner (waves, spend estimate vs cap, failure
  policy), Q&A question bundle + OpenCode adapter interface.
  `GET /api/pipeline/idea/questions`, `POST /api/pipeline/idea/session`,
  `POST /api/pipeline/manifest/validate` (returns plan).
- Export stage stub: writes export/assets.json contract; engine wiring
  (threejs/OpenGame, Godot, Unity, Foreplay) not implemented. Foreplay
  needs slice-8b spike go criteria first.
- Lineage: route/decision/skill-bundle entries appended to asset.json.

## Stubbed / next
- Q&A transport (opencode serve streaming), batch execution runner,
  manifest editor + batch board UI, ComfyUI stills (slice 5), engine
  wiring slices 6-8, Foreplay spike 8b, hero extras slice 10.
- Decision layer untested against live providers (no keys in dev env);
  mock-verified. Bivia visual QA call shape follows /v1/systemone.
