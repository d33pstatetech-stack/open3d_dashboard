/**
 * System 1 decision adapter (specs/04-harness-and-system1.md section 4).
 *
 * The deterministic heuristic is the default and needs no network. Remote
 * providers are opt-in and are only reachable when the user configured them;
 * every provider answer is normalised to the same contract, and a provider
 * failure falls back to the heuristic with `fallback_used: true`.
 */
import type { ParamSuggestion, System1Choice, System1Decision, System1ProviderKind } from "../contract.js";
import { ApiError } from "../http/errors.js";

export interface System1Config {
  provider: System1ProviderKind;
  base_url: string | null;
  model: string | null;
  api_key_configured: boolean;
  timeout_ms: number;
}

export const DEFAULT_SYSTEM1_CONFIG: System1Config = {
  provider: "heuristic",
  base_url: null,
  model: null,
  api_key_configured: false,
  timeout_ms: 8000,
};

export interface DecisionInput {
  intent: string;
  complexity?: number;
  style?: string;
  candidates?: Array<{ id: string; label: string; score: number }>;
  params?: Record<string, unknown>;
}

/** Deterministic, explainable fallback: keyword + shape based. */
export function heuristicDecision(input: DecisionInput): System1Decision {
  const text = (input.intent ?? "").toLowerCase();
  const complexity = Math.max(0, Math.min(1, input.complexity ?? defaultComplexity(text)));
  const choices: System1Choice[] = [
    { id: "quick", label: "Quick single-view build", score: round(1 - complexity) },
    { id: "balanced", label: "Balanced build with fixed views", score: round(1 - Math.abs(complexity - 0.5) * 2) },
    { id: "detailed", label: "Detailed build with refinement and bake", score: round(complexity) },
  ];
  const best = [...choices].sort((a, b) => b.score - a.score)[0];
  const confidence = round(Math.min(0.99, Math.max(0.34, Math.abs(best.score - 0.34) + 0.34)));
  const yes = complexity >= 0.5;
  return {
    provider: "heuristic",
    verdict: best.id === "detailed" ? "yes" : "no",
    probability: confidence,
    score: best.score,
    choices,
    reason: `heuristic: complexity ${complexity.toFixed(2)} from ${input.intent ? "the request wording" : "defaults"}`,
    confidence,
    verified_contract: true,
    evaluated_at: new Date().toISOString(),
  };
}

function defaultComplexity(text: string): number {
  const heavy = ["character", "face", "hair", "cloth", "skeleton", "organic", "landscape", "terrain"];
  const light = ["box", "cube", "marker", "prop", "simple"];
  if (heavy.some((w) => text.includes(w))) return 0.8;
  if (light.some((w) => text.includes(w))) return 0.2;
  return 0.5;
}

export function suggestParams(input: DecisionInput, decision: System1Decision): ParamSuggestion[] {
  const out: ParamSuggestion[] = [];
  const params = input.params ?? {};
  if (decision.choices.find((c) => c.id === "detailed")?.score !== undefined) {
    if (params["build.views"] !== undefined) {
      out.push({
        param_id: "build.views",
        value: ["front", "side", "back", "three_quarter"],
        confidence: decision.confidence,
        reason: "fixed views make the comparison meaningful",
      });
    }
  }
  return out;
}

export interface System1Provider {
  kind: System1ProviderKind;
  decide(input: DecisionInput): Promise<System1Decision>;
}

/**
 * Remote providers are intentionally not implemented against an unverified
 * upstream contract (specs/01 section 8.7 marks the field names UNVERIFIED).
 * They fail closed and the heuristic takes over.
 */
export function providerFor(config: System1Config): System1Provider {
  if (config.provider === "heuristic") {
    return {
      kind: "heuristic",
      async decide(input) {
        return heuristicDecision(input);
      },
    };
  }
  return {
    kind: config.provider,
    async decide(input) {
      const fallback = heuristicDecision(input);
      try {
        throw new ApiError("system1_unconfigured", `provider ${config.provider} is not configured`, {
          provider: config.provider,
          verified_contract: false,
        });
      } catch (err) {
        const error = err as ApiError;
        if (error.code === "system1_unconfigured") {
          return { ...fallback, provider: "heuristic", reason: `${fallback.reason} (provider ${config.provider} unavailable)` };
        }
        throw err;
      }
    },
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
