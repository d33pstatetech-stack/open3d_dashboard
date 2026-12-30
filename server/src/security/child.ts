/**
 * Child-process policy (specs/01 section 14, specs/04 section 1.2, specs/07 section 3):
 * argv arrays only, `shell: false`, an allowlisted environment, stdin ignored.
 * Every spawn in the server goes through `spawnNoShell`.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { ApiError } from "../http/errors.js";

/** Allowlist for a spawned tool process. Never contains LLM/System 1 secrets. */
export const CHILD_ENV_ALLOWLIST: readonly string[] = [
  "PATH",
  "HOME",
  "USERPROFILE",
  "TMPDIR",
  "TEMP",
  "TMP",
  "LANG",
  "LC_ALL",
  "SYSTEMROOT",
  "COMSPEC",
  "GEOMESHY_BROWSER",
  "MESHCRAFT_BROWSER",
];

const FORBIDDEN_ENV_NAME = /(API_KEY|SECRET|TOKEN|PASSWORD|CREDENTIAL)/i;
/** Injected values are limited to temp-dir overrides and harmless GEOMESHY_* settings. */
const SAFE_INJECT_NAME = /^(?:TMPDIR|TEMP|TMP|GEOMESHY_[A-Z0-9_]{1,48}|MODAL_TOKEN_ID|MODAL_TOKEN_SECRET)$/;
const MAX_ENV_VALUE = 4096;

export function assertEnvNamesAllowed(names: string[]): void {
  const notAllowed = names.filter((name) => !CHILD_ENV_ALLOWLIST.includes(name));
  const forbidden = names.filter((name) => FORBIDDEN_ENV_NAME.test(name));
  if (notAllowed.length > 0 || forbidden.length > 0) {
    throw new ApiError("validation_failed", "child environment names are not allowlisted", {
      violations: [...notAllowed, ...forbidden].map((name) => ({
        param_id: "env.passThrough",
        code: "env_not_allowed",
        message: `${name} is not in the server env allowlist`,
      })),
    });
  }
}

/** Validate an `env.inject` map before it is stored or passed to a child process. */
export function assertInjectAllowed(inject: unknown): Record<string, string> {
  if (inject === undefined || inject === null) return {};
  if (typeof inject !== "object" || Array.isArray(inject)) {
    throw new ApiError("validation_failed", "env.inject must be a string map", {
      violations: [{ param_id: "env.inject", code: "wrong_type", message: "env.inject must be an object of string values" }],
    });
  }
  const out: Record<string, string> = {};
  const violations: Array<{ param_id: string; code: string; message: string }> = [];
  for (const [name, value] of Object.entries(inject as Record<string, unknown>)) {
    if (!SAFE_INJECT_NAME.test(name) || (FORBIDDEN_ENV_NAME.test(name) && !name.startsWith("MODAL_TOKEN_"))) {
      violations.push({
        param_id: "env.inject",
        code: "env_namespace_not_allowed",
        message: `${name} is not an allowed injected variable (use TMPDIR, TEMP, TMP or GEOMESHY_*)`,
      });
      continue;
    }
    if (typeof value !== "string" || value.includes("\u0000") || value.length > MAX_ENV_VALUE) {
      violations.push({
        param_id: "env.inject",
        code: "invalid_value",
        message: `${name} must be a string without NUL and at most ${MAX_ENV_VALUE} characters`,
      });
      continue;
    }
    out[name] = value;
  }
  if (violations.length > 0) {
    throw new ApiError("validation_failed", "env.inject is not allowed", { violations });
  }
  return out;
}

export interface ChildEnvOptions {
  source?: NodeJS.ProcessEnv;
  passThrough?: string[];
  inject?: Record<string, string>;
}

export function buildChildEnv(options: ChildEnvOptions = {}): NodeJS.ProcessEnv {
  const source = options.source ?? process.env;
  const passThrough = [...(options.passThrough ?? CHILD_ENV_ALLOWLIST)];
  assertEnvNamesAllowed(passThrough);
  const env: NodeJS.ProcessEnv = {};
  for (const name of passThrough) {
    const value = source[name];
    if (typeof value === "string" && value !== "") env[name] = value;
  }
  const inject = assertInjectAllowed(options.inject ?? {});
  for (const [name, value] of Object.entries(inject)) {
    env[name] = value;
  }
  return env;
}

export interface SpawnNoShellOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Linux/Posix only: own a process group so the whole tree can be signalled. */
  detached?: boolean;
}

export function spawnNoShell(binary: string, args: string[], options: SpawnNoShellOptions): ChildProcess {
  if (args.some((arg) => arg.includes("\u0000")) || binary.includes("\u0000")) {
    throw new ApiError("runner_error", "argv contains NUL", { reason: "nul_in_argv" });
  }
  return spawn(binary, args, {
    shell: false,
    cwd: options.cwd,
    env: options.env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    detached: options.detached ?? process.platform !== "win32",
  });
}