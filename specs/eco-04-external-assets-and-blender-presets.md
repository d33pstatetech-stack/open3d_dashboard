# eco-04 External Assets & Blender presets
- Keep MatSynth HF + NVIDIA SimReady links + MapSynth-vs-MatSynth disclaimer.
- Poly Haven proxy: GET /api/ecosystem/polyhaven/search?q=&type=hdris|textures|models
  GET /api/ecosystem/polyhaven/files/:id ; POST /api/ecosystem/polyhaven/download
  {asset_id,file_key,root_id,rel_dir,mapsynth_scan?:bool}.
  SSRF allowlist: api.polyhaven.com for API; download hosts *.polyhaven.com /
  dl.polyhaven.org only; https; block private/loopback/link-local post-DNS
  (existing ssrf guard); unique User-Agent; cache honoring cache-control;
  throttle >=250ms between upstream calls; byte cap; extension check.
  UI: visible "Powered by Poly Haven" credit. No API key.
  MapSynth scan export renames maps to <id>_diff/_nor_gl/_rough/_disp suffixes.
- Blender tab (not new top-level sprawl beyond Blender+AI Workers, CNF-012):
  GET /api/ecosystem/blender/presets -> blosm (free OSM vs paid Pro, ODbL),
  infinigen (uv indoor/material preview, 10-30GB RAM warning). Presets are
  documented templates, disabled until Blender detected (CNF-005).
