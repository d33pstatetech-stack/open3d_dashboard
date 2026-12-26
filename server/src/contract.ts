/**
 * Single import point for the frozen contract in `shared/contract.ts`.
 *
 * `shared/` is frozen: this file only re-exports it. Server-local extensions
 * live in `src/types/` and every gap is reported to the orchestrator.
 */
export * from "../../shared/contract.js";