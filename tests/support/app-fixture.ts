import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { vi } from "vitest";
import { AdapterRegistry } from "../../server/src/adapters/registry.js";
import { CapabilitiesStore } from "../../server/src/capabilities/loader.js";
import { dataPaths, ensureDataDirs } from "../../server/src/config/data.js";
import { loadEnv } from "../../server/src/config/env.js";
import { imageStore } from "../../server/src/features/images.js";
import { McpRegistry } from "../../server/src/features/mcp.js";
import { RootsStore } from "../../server/src/files/roots.js";
import { createApp } from "../../server/src/http/app.js";
import { JobRunner } from "../../server/src/jobs/runner.js";
import { Logger } from "../../server/src/logging/logger.js";
import { Redactor } from "../../server/src/security/redact.js";
import { SessionTrust } from "../../server/src/security/trust.js";
import { SettingsStore } from "../../server/src/settings.js";

export async function appFixture() {
  const temp = await mkdtemp(path.join(tmpdir(), "3dcp-tests-"));
  const dispose = () => rm(temp, { recursive: true, force: true });
  try {
    const workspace = path.join(temp, "models");
    await mkdir(workspace);
    const env = loadEnv({ projectRoot: process.cwd(), dotEnv: {}, source: {
      CONTROL_PLANE_DATA_DIR: path.join(temp, "data"),
      GEOMESHY_WORKSPACE: workspace,
      GEOMESHY_BIN: path.join(temp, "missing-binary"),
      OPENCODE_PROJECT_CONFIG: path.join(temp, "data", "opencode.jsonc"),
    } });
    const paths = dataPaths(env.dataDir);
    await ensureDataDirs(paths);
    const logger = new Logger({ level: "error", logsDir: paths.logs, redactor: new Redactor() });
    const settings = new SettingsStore(env, paths);
    const protectedSet = { canonical: [] };
    const roots = new RootsStore(env, paths, protectedSet);
    await settings.load();
    await roots.load();
    const registry = new AdapterRegistry({ env, paths, logger, settings, roots, hasEnvValue: () => false });
    await registry.load();
    const capabilities = new CapabilitiesStore(env.capabilitiesPath);
    await capabilities.load();
    const runner = new JobRunner({ env, paths, logger });
    const start = vi.spyOn(runner, "start").mockImplementation(async (plan, toolId) => ({
      id: plan.jobId, tool_id: toolId, command: plan.command, argv: plan.argv, cwd: plan.cwd,
      state: "queued", failure_kind: null, exit_code: null, signal: null, pid: null,
      positionals: [], params: {}, out: plan.out.path, out_was_defaulted: plan.outWasDefaulted,
      stdout_bytes: 0, stderr_bytes: 0, artifacts: [], warnings: [], confirmed_untrusted: true,
      origin: null, created_at: new Date().toISOString(), started_at: null, ended_at: null,
      duration_ms: null, timeout_ms: plan.timeoutMs, truncated: { stdout: false, stderr: false },
    }));
    const app = createApp({ env, paths, logger, registry, capabilities, roots, settings, protectedSet, runner,
      trust: new SessionTrust(), images: imageStore(paths.imagesFile, paths.uploadsImages),
      mcp: new McpRegistry({ servers: paths.mcpServersFile, skills: paths.skillsFile, tools: paths.toolEntriesFile,
        permissions: paths.permissionsFile, written: path.join(paths.registry, "exported-names.json") }),
    });
    const origin = `http://${env.host}:${env.port}`;
    const json = (url: string, body: unknown, requestOrigin = origin) => app.request(url, {
      method: "POST", headers: { origin: requestOrigin, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    return { app, json, paths, workspace, roots, start, dispose, origin };
  } catch (error) {
    await dispose();
    throw error;
  }
}
