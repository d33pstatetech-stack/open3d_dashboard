/**
 * Health probe (specs/01-architecture.md section 13.2): `geomeshy --version`
 * with the same restricted env as a job. A version mismatch is a warning only.
 */
import type { ToolManifest } from "./types.js";
import { buildChildEnv, spawnNoShell } from "../security/child.js";
import { TIMEOUT_CLASSES } from "../validation/timeouts.js";

export interface HealthProbe {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  version: string | null;
  durationMs: number;
  detail: string;
  versionMismatch: boolean;
}

export const CAPTURED_GEOMESHY_VERSION = "geomeshy 0.1.0";

export async function runHealthProbe(options: {
  manifest: ToolManifest;
  binaryPath: string;
  cwd: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}): Promise<HealthProbe> {
  const started = Date.now();
  const health = options.manifest.health;
  const argv = health.argv.length > 0 ? health.argv : ["--version"];
  const expect = health.expectExitCodes.length > 0 ? health.expectExitCodes : [0];
  const timeoutMs = Math.min(options.timeoutMs ?? health.timeoutMs ?? TIMEOUT_CLASSES.health.defaultMs, TIMEOUT_CLASSES.health.hardCapMs);
  const childEnv = options.env ?? buildChildEnv({
    passThrough: options.manifest.env?.passThrough ?? [],
    inject: options.manifest.env?.inject,
  });

  return await new Promise<HealthProbe>((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer: NodeJS.Timeout | null = null;
    let timedOut = false;

    const finish = (result: Omit<HealthProbe, "durationMs">): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({ ...result, durationMs: Date.now() - started });
    };

    let child;
    try {
      child = spawnNoShell(options.binaryPath, argv, { cwd: options.cwd, env: childEnv, detached: false });
    } catch (err) {
      finish({
        ok: false,
        exitCode: null,
        stdout: "",
        stderr: err instanceof Error ? err.message : String(err),
        version: null,
        detail: "not_executable",
        versionMismatch: false,
      });
      return;
    }

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      if (stdout.length < 64 * 1024) stdout += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      if (stderr.length < 64 * 1024) stderr += chunk;
    });

    child.on("error", (err: NodeJS.ErrnoException) => {
      finish({
        ok: false,
        exitCode: null,
        stdout,
        stderr,
        version: null,
        detail: err.code === "ENOENT" ? "not_found" : "not_executable",
        versionMismatch: false,
      });
    });

    child.on("close", (code) => {
      if (timedOut) {
        finish({ ok: false, exitCode: code, stdout, stderr, version: null, detail: "timeout", versionMismatch: false });
        return;
      }
      const versionText = stdout.trim().split(/\r?\n/)[0] ?? "";
      const regex = health.versionRegex ? new RegExp(health.versionRegex) : null;
      const matchesRegex = regex ? regex.test(versionText) : true;
      const mismatch = versionText !== "" && versionText !== CAPTURED_GEOMESHY_VERSION;
      if (code === null || !expect.includes(code)) {
        finish({
          ok: false,
          exitCode: code,
          stdout,
          stderr,
          version: versionText === "" ? null : versionText,
          detail: `exit_${code === null ? "signal" : code}`,
          versionMismatch: false,
        });
        return;
      }
      if (!matchesRegex) {
        finish({
          ok: false,
          exitCode: code,
          stdout,
          stderr,
          version: versionText === "" ? null : versionText,
          detail: "version_mismatch",
          versionMismatch: true,
        });
        return;
      }
      finish({
        ok: true,
        exitCode: code,
        stdout,
        stderr,
        version: versionText === "" ? null : versionText,
        detail: mismatch ? "version_mismatch" : `exit_${code}`,
        versionMismatch: mismatch,
      });
    });

    timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* already gone */
      }
    }, timeoutMs);
  });
}