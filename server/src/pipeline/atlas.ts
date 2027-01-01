/**
 * World Labs Atlas registration (CNF-027): constants + spend gate only.
 *
 * Atlas is a proprietary hosted service (atlas.worldlabs.ai, full release
 * 2026-11-12; successor to Marble, whose API is discontinued 2027-01-08
 * with no migration of accounts/worlds/credits). This module deliberately
 * contains NO network/client code: nothing here can sign in, spend
 * credits, or call the Atlas API. It records the task surface and the
 * gate every future run must pass — Jerry's own ATLAS_API_KEY present
 * AND explicit per-run spend confirmation (the pipeline service's
 * confirm_spend pattern, server/src/pipeline/service.ts) — before any
 * execution code is wired.
 *
 * Pricing (docs.atlas.worldlabs.ai/billing, checked 2027-01-01):
 * 1,000 credits = $1 pay-as-you-go; draft splat 500cr ($0.50), refined
 * 5,000cr ($5), mesh export 500cr, Frameboy 500cr/min; failed runs free.
 * Expiry conflict (CNF-027): billing docs say purchased credits do not
 * expire; the Terms of Service say API credits expire after one year.
 * Plan on the shorter limit until World Labs reconciles them.
 */
import { ApiError } from "../http/errors.js";

export const ATLAS_API_BASE = "https://api.atlas.worldlabs.ai/api/v2";
export const ATLAS_MCP_URL = "https://api.atlas.worldlabs.ai/mcp";
export const ATLAS_CLI_PACKAGE = "@worldlabsai/cli"; // Node 22+; key entered at its private prompt
export const ATLAS_KEY_ENV = "ATLAS_API_KEY";
export const ATLAS_CREDITS_PER_USD = 1000;

/** The six core async tasks (POST /api/v2/tasks:<name>; poll, :wait, or webhook). */
export const ATLAS_TASKS = [
  "atlasTextToImage",
  "images2PosedRGBD",
  "atlasGenerate",
  "atlasChisel",
  "posedImages2Splats",
  "splats2Mesh",
] as const;
export type AtlasTask = (typeof ATLAS_TASKS)[number];

/** Known per-run credit costs; null = rate-card/dynamic, estimate before confirming. */
export const ATLAS_TASK_CREDITS: Record<AtlasTask, number | null> = {
  atlasTextToImage: null, // per-output-image rate card (RGB/RGBD)
  images2PosedRGBD: null, // per-input-image rate card
  atlasGenerate: null, // per-frame rate card
  atlasChisel: null, // per-frame rate card
  posedImages2Splats: 500, // draft (refine:false); refined is 5,000 — see ATLAS_REFINED_SPLAT_CREDITS
  splats2Mesh: 500,
};
export const ATLAS_REFINED_SPLAT_CREDITS = 5000;

export interface AtlasRunGate {
  /** Presence only — the key value never enters this module. */
  hasKey: boolean;
  /** Explicit per-run confirmation (confirm_spend), never a standing budget. */
  confirmSpend?: boolean;
  task: AtlasTask;
  /** Caller's credit estimate for this run; required when the task cost is dynamic. */
  estimatedCredits?: number;
}

/**
 * Gate a future Atlas run. Throws before any spend can happen:
 * - unknown task / missing estimate for a dynamic-cost task: validation
 * - no key configured: secret_missing (slot stays a slot)
 * - no per-run spend confirmation: bad_request/spend_confirmation,
 *   mirroring PipelineService.runStage's confirm_spend refusal.
 * Returns the confirmed estimate in credits and USD when allowed.
 * Passing this gate does not execute anything; no client is wired yet.
 */
export function assertAtlasRunAllowed(gate: AtlasRunGate): { task: AtlasTask; credits: number; cost_usd_est: number } {
  if (!(ATLAS_TASKS as readonly string[]).includes(gate.task))
    throw new ApiError("validation_failed", `unknown Atlas task ${gate.task}`, { allowed: [...ATLAS_TASKS] });
  const known = ATLAS_TASK_CREDITS[gate.task];
  const credits = gate.estimatedCredits ?? known;
  if (credits === null || credits === undefined || !Number.isFinite(credits) || credits <= 0)
    throw new ApiError("validation_failed",
      `Atlas task ${gate.task} has a dynamic rate-card cost; pass estimatedCredits so the spend confirmation is informed`,
      { reason: "estimate_required", task: gate.task });
  if (!gate.hasKey)
    throw new ApiError("secret_missing",
      `Atlas is a slot (see CONFLICTS.md#CNF-027): set ${ATLAS_KEY_ENV} in Settings -> API keys & tokens before any run`,
      { secret_env: ATLAS_KEY_ENV, conflict: "CNF-027" });
  const costUsd = credits / ATLAS_CREDITS_PER_USD;
  if (gate.confirmSpend !== true)
    throw new ApiError("bad_request",
      `Atlas task ${gate.task} spends ~${credits} credits (~$${costUsd}) of Jerry's Atlas balance; pass confirm_spend:true`,
      { reason: "spend_confirmation", cost_usd_est: costUsd, credits_est: credits, conflict: "CNF-027" });
  return { task: gate.task, credits, cost_usd_est: costUsd };
}
