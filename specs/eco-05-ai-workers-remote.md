# eco-05 AI Workers (remote-only, one tab)
- GET /api/ecosystem/ai-workers/models -> catalog with task, hardware,
  license/gating warnings (mandatory badges), remote_gpu_required:true.
  Models: TRELLIS.2, TripoSG, VGGT, Depth-Anything-3, HunyuanWorld-1.0, Kimodo.
- POST /api/ecosystem/ai-workers/jobs {model_id,driver:generic|gradio|runpod|mock,
  endpoint_url?,secret_env?,input} -> job {id,state,log[]}. Secret referenced
  by env-var NAME only, resolved server-side, never in response/client bundle.
  Endpoint: https only, SSRF guard (block private/loopback/link-local
  post-DNS), timeout, byte cap. Mock driver explicitly labeled, no remote call.
  Unconfigured (no endpoint) -> 409 not_configured (CNF-009), no fake success.
- GET .../jobs/:id, GET .../jobs/:id/events (SSE), POST .../jobs/:id/cancel.
- POST .../jobs/:id/download {root_id,rel} result URL re-validated (https,
  SSRF, extension allowlist, cap) into allowlisted writable root.
- Zero local CUDA. Optional System 1 recommendation hook: model catalog is
  exposed for the existing router; no auto-spend.
