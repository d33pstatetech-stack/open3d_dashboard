# Ecosystem review 01 (2026-12-31, read-only reviewer subagent, same model family — CNF-002)
Verdict: REQUEST CHANGES. Full findings summarized; FIX tickets in KANBAN.md.
High: (1) secret exfiltration to arbitrary endpoint; (2) SSRF allowlist defeated
by redirects; (3) result download unbound generic fetch-to-disk; (4) fabricated
Filament flags; (5) fabricated Gradio/RunPod drivers; (6) fake-async AI job
lifecycle; (7) registry export schema incompatible with repo exporter;
(8) VERIFICATION-ECOSYSTEM.md missing.
Medium: CNF inaccuracies/dead env vars; Poly Haven texture-only download +
variant collisions + nor_dx mislabel; throttle/cache races; Mesh2Motion fake
success; hardcoded Blender bypass; subprocess hygiene/path leaks; External
Assets link regressions; ActionsDrawer sprawl; guessed pymeshlab2 API;
incomplete license badges.
Low: tooltip reachability; duplicate-skill false positives; Spark disposal/
stats; weak tests; nav duplication; misc (secret placeholders, slow-drip,
board.json churn, silent coercion).
