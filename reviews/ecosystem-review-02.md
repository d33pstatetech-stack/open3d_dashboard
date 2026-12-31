# Ecosystem review 02 (re-review, 2026-12-31)
Initial re-review: REQUEST CHANGES (narrow). H1/H2/H4/H8 fixed; H3/H6/H7
partial; H5 RunPod polling unauthenticated + fake-done timeout; UI never
polled job state.
Follow-up fixes applied after re-review: authenticated pinned-IP status GET
(bound secret sent), /runsync rewrite, initial FAILED/CANCELLED fails job,
poll timeout fails job (never fake done), abortable poll sleep, UI polls
GET /jobs/:id until terminal, drawer license labels, worker exits nonzero on
filter failure, cache bound/parse guard.
Remaining known partials (non-blocking, tracked in CONFLICTS.md): result
download trust bounded by endpoint honesty; Blender detection access() not
X_OK + raw fetch in UI; drawer sections render for irrelevant types; Poly
Haven scan default on; registry skills hardcoded location.
Tests after fixes: build PASS, unit 72/72, integration 21/22 (CNF-013
pre-existing), security 3/3.
