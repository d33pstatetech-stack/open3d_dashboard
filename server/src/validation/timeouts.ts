/**
 * Timeout table (specs/01-architecture.md section 12). GeoMeshy's own limits are
 * the floor; the server adds a grace period and enforces a hard kill.
 */
export interface TimeoutRule {
  defaultMs: number;
  hardCapMs: number;
}

export const TIMEOUT_CLASSES = {
  modelLoading: { defaultMs: 960_000, hardCapMs: 1_020_000 },
  evalSkin: { defaultMs: 360_000, hardCapMs: 420_000 },
  quick: { defaultMs: 60_000, hardCapMs: 120_000 },
  runOther: { defaultMs: 120_000, hardCapMs: 300_000 },
  health: { defaultMs: 15_000, hardCapMs: 60_000 },
  mcpRequest: { defaultMs: 200_000, hardCapMs: 600_000 },
  llm: { defaultMs: 120_000, hardCapMs: 300_000 },
  system1: { defaultMs: 4_000, hardCapMs: 15_000 },
  imageFetch: { defaultMs: 10_000, hardCapMs: 30_000 },
} as const satisfies Record<string, TimeoutRule>;

const MODEL_LOADING = [
  "build",
  "bake",
  "uv",
  "render",
  "look",
  "photo",
  "turntable",
  "vary",
  "showcase",
  "beauty",
];

const MAPSYNTH_TIMEOUTS: Record<string, TimeoutRule> = {
  list: { defaultMs: 30_000, hardCapMs: 60_000 },
  gen: { defaultMs: 600_000, hardCapMs: 1_200_000 },
  preset: { defaultMs: 600_000, hardCapMs: 1_200_000 },
  cards: { defaultMs: 600_000, hardCapMs: 1_200_000 },
  oracle: { defaultMs: 600_000, hardCapMs: 1_200_000 },
  ab: { defaultMs: 900_000, hardCapMs: 1_800_000 },
  relief3d: { defaultMs: 900_000, hardCapMs: 1_800_000 },
  marks: { defaultMs: 300_000, hardCapMs: 600_000 },
  fit: { defaultMs: 3_600_000, hardCapMs: 7_200_000 },
};

export function timeoutFor(commandId: string, subcommand?: string | null, toolId?: string): TimeoutRule {
  if (toolId === "mapsynth" && commandId in MAPSYNTH_TIMEOUTS) return MAPSYNTH_TIMEOUTS[commandId]!;
  if (commandId === "run") {
    return subcommand === "candidate" ? TIMEOUT_CLASSES.modelLoading : TIMEOUT_CLASSES.runOther;
  }
  if (MODEL_LOADING.includes(commandId)) return TIMEOUT_CLASSES.modelLoading;
  if (commandId === "eval" || commandId === "skin") return TIMEOUT_CLASSES.evalSkin;
  if (["compare", "critic", "tools", "api", "mcp"].includes(commandId)) return TIMEOUT_CLASSES.quick;
  return TIMEOUT_CLASSES.quick;
}

export interface TimeoutDecision {
  timeoutMs: number;
  warnings: string[];
}

/**
 * A user-supplied timeout may only lower the default; values above the hard cap
 * are clamped and reported (specs/01 section 12).
 */
export function resolveTimeout(
  commandId: string,
  requested: number | null | undefined,
  subcommand?: string | null,
  toolId?: string,
): TimeoutDecision {
  const rule = timeoutFor(commandId, subcommand, toolId);
  const warnings: string[] = [];
  if (requested === null || requested === undefined || !Number.isFinite(requested)) {
    return { timeoutMs: rule.defaultMs, warnings };
  }
  const value = Math.trunc(requested);
  if (value <= 0) {
    warnings.push(`timeout_ms must be positive; using the ${rule.defaultMs} ms default`);
    return { timeoutMs: rule.defaultMs, warnings };
  }
  if (value > rule.hardCapMs) {
    warnings.push(`timeout_ms ${value} exceeds the hard cap; clamped to ${rule.hardCapMs} ms`);
    return { timeoutMs: rule.hardCapMs, warnings };
  }
  if (value > rule.defaultMs) {
    warnings.push(`timeout_ms ${value} is above the ${rule.defaultMs} ms server default`);
  }
  return { timeoutMs: value, warnings };
}