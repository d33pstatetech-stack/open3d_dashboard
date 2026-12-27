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
  public(settings: LlmSettings, keyPresent: boolean): LlmConfig;
}

export function llmStore(file: string, readSecret: (name: string) => string | null): LlmStore {
  let cache: LlmSettings = { ...DEFAULT_LLM_SETTINGS };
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
      if (keyName !== null) next.key_name = keyName;
      await writeFile(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
      cache = next;
      return next;
    },
    public(settings, keyPresent) {
      return {
        provider: settings.provider,
        base_url: settings.base_url,
        model: settings.model,
        configured: settings.provider !== "none" && settings.base_url !== "" && settings.model !== "",
        has_key: keyPresent,
        key_source: settings.key_name ? "secret-file" : "none",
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
