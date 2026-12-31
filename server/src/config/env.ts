/**
 * Environment and configuration (specs/01-architecture.md sections 3 and 14).
 * Pure parsing: no I/O except reading an optional `.env` file.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nonEmpty, parseBoolOr, parseIntOr } from "../util/fsx.js";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LlmEnvConfig {
  provider: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  apiKey: string | null;
}

export interface System1EnvConfig {
  provider: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  apiKey: string | null;
  fallback: string;
  fallbackEnabled: boolean;
}

export interface ServerEnv {
  projectRoot: string;
  host: string;
  port: number;
  dataDir: string;
  logLevel: LogLevel;
  maxJobs: number;
  token: string | null;
  uploadMaxBytes: number;
  imageFetchEnabled: boolean;
  imageMaxBytes: number;
  jsonMaxBytes: number;
  textMaxBytes: number;
  imageUploadMaxBytes: number;
  capabilitiesPath: string;
  geomeshyBin: string | null;
  geomeshyRepo: string | null;
  geomeshyBrowser: string | null;
  meshcraftBrowser: string | null;
  geomeshyWorkspace: string | null;
  mapsynthBin: string | null;
  mapsynthRepoPath: string | null;
  mapsynthOutDir: string | null;
  mapsynthAllowCrateWrites: boolean;
  neuralLabPython: string | null;
  sf3dPython: string | null;
  opencodeProjectConfig: string;
  opencodeGlobalConfig: string | null;
  llm: LlmEnvConfig;
  system1: System1EnvConfig;
}

export const DEFAULTS = {
  host: "127.0.0.1",
  port: 4317,
  dataDir: ".3dcp",
  logLevel: "info" as LogLevel,
  maxJobs: 2,
  uploadMaxBytes: 64 * 1024 * 1024,
  imageMaxBytes: 10 * 1024 * 1024,
  jsonMaxBytes: 2 * 1024 * 1024,
  textMaxBytes: 1 * 1024 * 1024,
  imageUploadMaxBytes: 32 * 1024 * 1024,
} as const;

const LOG_LEVELS: LogLevel[] = ["debug", "info", "warn", "error"];

/** Walk up from `start` until a directory containing `server/package.json` is found. */
export function findProjectRoot(start: string): string | null {
  let current = resolve(start);
  for (let i = 0; i < 12; i += 1) {
    if (existsSync(join(current, "server", "package.json"))) return current;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

function moduleDir(): string {
  return dirname(fileURLToPath(import.meta.url));
}

/** Minimal dotenv reader: never overrides a real environment variable. */
export function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function loadDotEnvFile(projectRoot: string): Record<string, string> {
  const file = join(projectRoot, ".env");
  try {
    if (!existsSync(file)) return {};
    return parseDotEnv(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

export function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return (
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "localhost" ||
    normalized.startsWith("127.")
  );
}

export interface LoadEnvOptions {
  source?: NodeJS.ProcessEnv;
  projectRoot?: string;
  dotEnv?: Record<string, string>;
}

export function loadEnv(options: LoadEnvOptions = {}): ServerEnv {
  const source = options.source ?? process.env;
  const projectRoot =
    nonEmpty(source.CONTROL_PLANE_PROJECT_ROOT) ??
    options.projectRoot ??
    findProjectRoot(moduleDir()) ??
    process.cwd();
  const dotEnv = options.dotEnv ?? loadDotEnvFile(projectRoot);

  const get = (name: string): string | undefined => {
    const fromProcess = source[name];
    if (fromProcess !== undefined && fromProcess !== "") return fromProcess;
    const fromFile = dotEnv[name];
    return fromFile === undefined || fromFile === "" ? undefined : fromFile;
  };

  const rawLogLevel = (nonEmpty(get("CONTROL_PLANE_LOG_LEVEL")) ?? DEFAULTS.logLevel).toLowerCase();
  const logLevel: LogLevel = (LOG_LEVELS as string[]).includes(rawLogLevel) ? (rawLogLevel as LogLevel) : DEFAULTS.logLevel;

  const dataDirRaw = nonEmpty(get("CONTROL_PLANE_DATA_DIR")) ?? DEFAULTS.dataDir;
  const dataDir = isAbsolute(dataDirRaw) ? dataDirRaw : resolve(projectRoot, dataDirRaw);

  const projectConfigRaw = nonEmpty(get("OPENCODE_PROJECT_CONFIG")) ?? "./opencode.jsonc";
  const opencodeProjectConfig = isAbsolute(projectConfigRaw)
    ? projectConfigRaw
    : resolve(projectRoot, projectConfigRaw);

  return {
    projectRoot,
    host: nonEmpty(get("CONTROL_PLANE_HOST")) ?? DEFAULTS.host,
    port: parseIntOr(get("CONTROL_PLANE_PORT"), DEFAULTS.port),
    dataDir,
    logLevel,
    maxJobs: Math.max(1, parseIntOr(get("CONTROL_PLANE_MAX_JOBS"), DEFAULTS.maxJobs)),
    token: nonEmpty(get("CONTROL_PLANE_TOKEN")),
    uploadMaxBytes: Math.max(1024, parseIntOr(get("CONTROL_PLANE_UPLOAD_MAX_BYTES"), DEFAULTS.uploadMaxBytes)),
    imageFetchEnabled: parseBoolOr(get("CONTROL_PLANE_IMAGE_FETCH"), true),
    imageMaxBytes: Math.max(1024, parseIntOr(get("CONTROL_PLANE_IMAGE_MAX_BYTES"), DEFAULTS.imageMaxBytes)),
    jsonMaxBytes: DEFAULTS.jsonMaxBytes,
    textMaxBytes: DEFAULTS.textMaxBytes,
    imageUploadMaxBytes: DEFAULTS.imageUploadMaxBytes,
    capabilitiesPath: resolve(projectRoot, "docs", "geomeshy-capabilities.json"),
    geomeshyBin: nonEmpty(get("GEOMESHY_BIN")),
    geomeshyRepo: nonEmpty(get("GEOMESHY_REPO")),
    geomeshyBrowser: nonEmpty(get("GEOMESHY_BROWSER")),
    meshcraftBrowser: nonEmpty(get("MESHCRAFT_BROWSER")),
    geomeshyWorkspace: nonEmpty(get("GEOMESHY_WORKSPACE")),
    mapsynthBin: nonEmpty(get("MAPSYNTH_BIN")),
    mapsynthRepoPath: nonEmpty(get("MAPSYNTH_REPO_PATH")),
    mapsynthOutDir: nonEmpty(get("MAPSYNTH_OUT_DIR")),
    mapsynthAllowCrateWrites: (nonEmpty(get("MAPSYNTH_ALLOW_CRATE_WRITES")) ?? "") === "1",
    neuralLabPython: nonEmpty(get("NEURAL_LAB_PYTHON")),
    sf3dPython: nonEmpty(get("SF3D_PYTHON")),
    opencodeProjectConfig,
    opencodeGlobalConfig: nonEmpty(get("OPENCODE_GLOBAL_CONFIG")),
    llm: {
      provider: nonEmpty(get("LLM_PROVIDER")) ?? "none",
      baseUrl: nonEmpty(get("LLM_BASE_URL")) ?? "",
      model: nonEmpty(get("LLM_MODEL")) ?? "",
      timeoutMs: parseIntOr(get("LLM_TIMEOUT_MS"), 120000),
      apiKey: nonEmpty(get("LLM_API_KEY")),
    },
    system1: {
      provider: nonEmpty(get("SYSTEM1_PROVIDER")) ?? "heuristic",
      baseUrl: nonEmpty(get("SYSTEM1_BASE_URL")) ?? "",
      model: nonEmpty(get("SYSTEM1_MODEL")) ?? "",
      timeoutMs: parseIntOr(get("SYSTEM1_TIMEOUT_MS"), 4000),
      apiKey: nonEmpty(get("SYSTEM1_API_KEY")),
      fallback: nonEmpty(get("SYSTEM1_FALLBACK")) ?? "heuristic",
      fallbackEnabled: true,
    },
  };
}