# Code review 02 — read-only follow-up

This is a summary of the independent follow-up review returned by the `code-reviewer` subagent, with maintainer dispositions separated below. Source inspection is not live verification. The reviewed snapshot predates the final documentation updates and was not the final working tree.

| ID | Reviewer severity | Finding | Maintainer disposition |
| --- | --- | --- | --- |
| F2 | Medium | The static Rhai import scan cannot enforce filesystem isolation. | Open (`CR-002`). The UI and specs warn operators to run only trusted models and dependencies. OS isolation is still required before supporting untrusted scripts. |
| F3 | Low | HTML preview parsed artifact markup through `innerHTML`; scanner coverage was not established. | Removed the artifact markup parser and iframe. The UI displays escaped source as text. The raw response retains its attachment and sandbox headers. A live Edge test confirmed that a sample HTML heading is shown as literal source, not rendered. See `CR-004`. |
| F5 | Low | No root `.env.example` in the reviewed snapshot. | The current root `.env.example` contains local defaults and optional blank paths, not credentials. |

## What the reviewer inspected

- GeoMeshy command and option provenance, argv-only subprocess invocation, path resolution, and the Rhai confirmation and warning paths.
- Default image fetch controls, including address checks, redirect re-validation, size limits, and raster signature checks. This follow-up confirmed the F1 fix was wired in by inspection, not by running a live remote fetch.
- HTML sandbox and CSP on the reviewed implementation, API secret metadata and logging redaction, and the intended OpenCode V2 export structure.
- Tooltip definitions and tiers, the distinction between core and experimental image routes, and heuristic System 1 suggestions and locks.
- Code paths for startup interruption handling, process-tree cancellation, timeout and artifact handling, and SSE cleanup. These were not exercised as part of the review.

## Still unverified

The reviewer did not run the live CLI or browser, re-run the import-boundary fixture, test a custom DNS resolver, verify benchmark timings, or exhaustively test the old HTML sanitizer. Do not treat the review as a guarantee against secret leakage: the project export preview includes the before/after config text, and credentials in an existing config have not been audited for redaction. Live Linux browser-to-CLI verification and final release sign-off remain pending.
