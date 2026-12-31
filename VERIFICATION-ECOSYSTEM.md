# VERIFICATION — ecosystem integrations

Branch `feat/ecosystem-integrations` from `asset-pipeline-integration` @ 3c7e933.
Date 2026-12-31. Machine: Muse VM (Node v24.22.1, Python 3.12.3, glibc 2.39),
**not** Jerry's A770 workstation (CNF-001). Builder/reviewer: separate Muse
subagents, same model family (CNF-002) — not OpenCode different-model review.

## Wave status
- Wave 1 (docs/audit, Spark viewer, lighting selector, MCP/skills registry,
  Poly Haven proxy): implemented. Spark 2.5.0 installed (three 0.188 >= 0.180);
  takram bypassed (CNF-003). Poly Haven live call from VM returned empty
  (egress) — mock-verified only (CNF-010).
- Wave 2 (Actions drawer, pymeshlab2, Filament, Mesh2Motion): drawer +
  detection + arg builders implemented; pymeshlab2/Filament/Mesh2Motion
  bypassed until configured on desktop (CNF-006/007/008). Filament flags
  unverified — action stays bypassed even when detected; none fabricated.
- Wave 3 (Blender presets blosm/Infinigen): templates + detection; disabled
  (CNF-005).
- Wave 4 (AI Workers): tab + generic/RunPod-polling drivers + mock; Gradio
  bypassed; no live endpoints/keys (CNF-009). Secret↔host binding enforced.

## Test commands + results (VM, 2026-12-31)
- `npm run build` — PASS (server + web; Spark lazy chunk ~2.8MB/1MB gzip).
- `npm run typecheck` — PASS.
- `npm run test:unit` — 72/72 PASS (11 ecosystem + 61 existing).
- `npm run test:integration` — 21/22 PASS; sole failure pre-existing
  argv-preview 500 from missing 4MB docs/geomeshy-capabilities.json in VM
  copy (CNF-013; desktop checkout has it).
- `npm run test:security` — 3/3 PASS.
- `npm run lint` — FAIL pre-existing: 5 errors/1 warning in untouched
  PbrPreview.tsx/Pipeline.tsx; no new lint errors in ecosystem files.
- Live smoke: server starts on 127.0.0.1:4317, /api/health ok,
  /api/ecosystem/actions/status returns bypass states; Poly Haven live
  search empty from VM (CNF-010). Playwright UI smoke not run (no browser
  verification claimed); viewer/splat not visually verified (CNF-004).

## Review
reviews/ecosystem-review-01.md: REQUEST CHANGES (8 High). FIX-001..018
implemented. Re-review: reviews/ecosystem-review-02.md.

## Conflicts summary
| ID | Component | Bypass | Recommended reconciliation | Priority |
|---|---|---|---|---|
| CNF-001 | VM ≠ A770 workstation | detection + bypass states | desktop smoke | High |
| CNF-002 | same-family reviewer | honest record | OpenCode 2nd-model re-review | Medium |
| CNF-003 | takram vs React 18 | local lighting presets | keep local until React 19 wanted | Medium |
| CNF-004 | Spark sample verification | build/unit only | open real splat on desktop | Medium |
| CNF-005 | Blender absent/version | disabled presets/MCPs | record version, pick one MCP | High |
| CNF-006 | pymeshlab2 wheel/preview | detection stub | venv install + PYMESHLAB2_PYTHON | Medium |
| CNF-007 | Filament absent/flags | bypassed even if detected | verify --help flags, then enable | Medium |
| CNF-008 | Mesh2Motion sidecar | GLB/GLTF gating + URL config | docker compose / npm dev | Medium |
| CNF-009 | AI Worker endpoints/keys | mock + clean 409 | add endpoint+bound secret | High |
| CNF-010 | Poly Haven live untested | mock-verified proxy | desktop live search/download | Medium |
| CNF-011 | duplicate skills | names-only detection | project-local installs | Low |
| CNF-012 | nav compactness | +2 pages only | Jerry confirms | Low |
| CNF-013 | capabilities JSON absent locally | documented failure | desktop suite | Low |

## Launch (Jerry's desktop)
```bash
git fetch origin
git checkout feat/ecosystem-integrations
npm ci
cp .env.example .env   # set GEOMESHY_BIN etc.; optional FILAMENT_BIN_DIR,
                       # PYMESHLAB2_PYTHON, MESH2MOTION_URL, BLENDER_BIN
npm run build
npm start              # http://127.0.0.1:4317/
# optional Mesh2Motion sidecar (separate clone):
#   docker compose up -d   # -> http://localhost:3000, set MESH2MOTION_URL
#   or: npm install && npm run dev -- --port 3001
```
External GeoMeshy/MapSynth clones untouched by this work.
