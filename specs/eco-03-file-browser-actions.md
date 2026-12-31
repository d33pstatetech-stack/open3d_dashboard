# eco-03 File Browser Actions drawer
Both per-tool and consolidated browsers (same Files component). Originals
never overwritten: deterministic sibling outputs <name>_fixed.glb etc. in same
allowlisted root; writable root required for writes.
- GET /api/ecosystem/actions/status -> per-action {configured,bypassed?,
  conflict,setup} runtime detection (PYMESHLAB2_PYTHON, FILAMENT_BIN_DIR/PATH,
  MESH2MOTION_URL).
- POST /api/ecosystem/actions/run {action,root_id,rel,params} shell:false,
  parameterized argv builders (unit-tested), timeout, capped output.
  1. repair (pymeshlab2): hole_fill bool, nonmanifold check/repair,
     decimate_ratio 0..1 (quadric). Output <name>_fixed.<ext>.
  2. filament: tool cmgen|roughness-prefilter|normal-blending|filamesh on
     image/mesh inputs; sibling output.
  3. mesh2motion: no server run; returns launch URL; gated .glb/.gltf only
     (CNF-008). MESH2MOTION_URL default http://127.0.0.1:3000.
- Bypassed actions return 409 not_configured with CNF reference; UI shows
  "Not configured / Bypassed (see CONFLICTS.md#CNF-XXX)", never fake success.
