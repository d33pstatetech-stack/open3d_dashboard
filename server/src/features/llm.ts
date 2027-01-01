/**
 * LLM harness (specs/04-harness-and-system1.md section 3).
 *
 * Keys live on the server only. Without a configured provider every drafting
 * endpoint answers `503 llm_unconfigured` with a setup hint, which is the
 * default state of a fresh install.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { DraftResult, LlmConfig, LlmProviderKind } from "../contract.js";
import { ApiError } from "../http/errors.js";
import { asRecord, asString } from "../util/objects.js";

export interface LlmSettings {
  provider: LlmProviderKind;
  base_url: string;
  model: string;
  key_name: string | null;
  timeout_ms: number;
  max_tokens: number;
}

export const SECRET_NAME_PATTERN = /^(?:LLM_API_KEY|SYSTEM1_API_KEY|MCP_REMOTE_TOKEN|MCP_[A-Z0-9_]{1,48}|MODAL_TOKEN_ID|MODAL_TOKEN_SECRET|JEV_API_KEY|BIVIA_API_KEY|SCALEDOWN_API_KEY|ATLAS_API_KEY)$/;

/** Secret names allowed for server-side secret storage (specs/01 section 8.9). */
export function isSecretName(name: string): boolean {
  return SECRET_NAME_PATTERN.test(name);
}

export const DEFAULT_LLM_SETTINGS: LlmSettings = {
  provider: "none",
  base_url: "",
  model: "",
  key_name: null,
  timeout_ms: 120_000,
  max_tokens: 4096,
};

export interface LlmStore {
  read(): Promise<LlmSettings>;
  write(patch: unknown): Promise<LlmSettings>;
  public(settings: LlmSettings, keyPresent: boolean, keySource?: LlmConfig["key_source"]): LlmConfig;
}

export function llmStore(
  file: string,
  readSecret: (name: string) => string | null,
  defaults: Partial<LlmSettings> = {},
): LlmStore {
  const initial: LlmSettings = { ...DEFAULT_LLM_SETTINGS, ...defaults };
  let cache: LlmSettings = { ...initial };
  return {
    async read() {
      try {
        const parsed = asRecord(JSON.parse(await readFile(file, "utf8")));
        if (parsed) {
          cache = {
            provider: (asString(parsed.provider) as LlmProviderKind) ?? cache.provider,
            base_url: asString(parsed.base_url) ?? cache.base_url,
            model: asString(parsed.model) ?? cache.model,
            key_name: asString(parsed.key_name) ?? cache.key_name,
            timeout_ms: typeof parsed.timeout_ms === "number" ? parsed.timeout_ms : cache.timeout_ms,
            max_tokens: typeof parsed.max_tokens === "number" ? parsed.max_tokens : cache.max_tokens,
          };
        }
      } catch {
        /* first run: defaults */
      }
      return cache;
    },
    async write(patch) {
      const body = asRecord(patch);
      if (!body) throw new ApiError("bad_request", "body must be an object");
      // Start from the persisted state (or env/default seed) so partial PUTs merge.
      await this.read();
      const next: LlmSettings = { ...cache };
      const provider = asString(body.provider);
      if (provider) {
        if (!["none", "openai-compatible", "openrouter", "anthropic", "llama-cpp"].includes(provider)) {
          throw new ApiError("validation_failed", `unknown provider ${provider}`);
        }
        next.provider = provider as LlmProviderKind;
      }
      const baseUrl = asString(body.base_url);
      if (baseUrl !== null) next.base_url = baseUrl;
      const model = asString(body.model);
      if (model !== null) next.model = model;
      const keyName = asString(body.key_name);
      if (keyName !== null) {
        if (keyName !== "" && !isSecretName(keyName)) {
          throw new ApiError("validation_failed", `key_name ${keyName} is not an allowed secret name`, {
            allowed: ["LLM_API_KEY", "SYSTEM1_API_KEY", "MCP_REMOTE_TOKEN", "MCP_*"],
          });
        }
        next.key_name = keyName === "" ? null : keyName;
      }
      const timeout = typeof body.timeout_ms === "number" && Number.isFinite(body.timeout_ms) ? body.timeout_ms : null;
      if (timeout !== null) next.timeout_ms = Math.min(300_000, Math.max(1_000, Math.trunc(timeout)));
      const maxTokens = typeof body.max_tokens === "number" && Number.isFinite(body.max_tokens) ? body.max_tokens : null;
      if (maxTokens !== null) next.max_tokens = Math.max(1, Math.trunc(maxTokens));
      await writeFile(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
      cache = next;
      return next;
    },
    public(settings, keyPresent, keySource) {
      const source: LlmConfig["key_source"] = keySource ?? (keyPresent ? (settings.key_name ? "secret-file" : "none") : "none");
      return {
        provider: settings.provider,
        base_url: settings.base_url,
        model: settings.model,
        configured: settings.provider !== "none" && settings.base_url !== "" && settings.model !== "",
        has_key: keyPresent,
        key_source: source,
        timeout_ms: settings.timeout_ms,
        max_tokens: settings.max_tokens,
      };
    },
  };
}

export function requireConfigured(settings: LlmSettings): void {
  if (settings.provider === "none" || settings.base_url === "" || settings.model === "") {
    throw new ApiError("llm_unconfigured", "no LLM provider is configured", {
      remedy: "set a provider, base URL and model in Settings, and provide the key as a server-side secret",
    });
  }
}

/**
 * Hallucination guard: a draft may only call functions that exist in the
 * capabilities document. Anything else is rejected and nothing is written.
 */
export function guardDraft(content: string, knownFunctions: Set<string>): { ok: true } | { ok: false; unknown: string[] } {
  const unknown = new Set<string>();
  const call = /([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  const allowed = new Set([
    "build", "join", "box", "roundbox", "sphere", "icosphere", "cylinder", "cone", "capsule", "torus",
    "plane", "mesh", "vec3", "dot", "cross", "length", "normalize", "clamp", "lerp", "smoothstep",
    "linspace", "interp", "hx", "mix", "fbm", "value_noise", "hash2", "rng", "named", "move", "scale",
    "rotate", "mirror_x", "paint", "paint_where", "paint_by", "drop_where", "map_vertices", "metallic",
    "glowing", "shade_smooth", "bounds", "center", "vertices", "vary", "fn", "if", "for", "while",
    "return", "let", "const", "print", "import", "export", "true", "false",
  ]);
  let match: RegExpExecArray | null;
  while ((match = call.exec(content)) !== null) {
    const name = match[1];
    if (allowed.has(name) || knownFunctions.has(name)) continue;
    unknown.add(name);
  }
  return unknown.size === 0 ? { ok: true } : { ok: false, unknown: [...unknown] };
}

export function draftResult(fileName: string, content: string, notes: string[] = []): DraftResult {
  return {
    file_name: fileName,
    language: fileName.endsWith(".geo") ? "geo" : "rhai",
    content,
    notes,
    rejected_reason: null,
  };
}

export function defaultModelName(toolId: string): string {
  return toolId === "geomeshy" ? "model.rhai" : "model.rhai";
}
