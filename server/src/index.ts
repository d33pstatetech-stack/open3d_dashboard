/**
 * Entry point: wire the environment, the stores and the HTTP app, then serve
 * on the loopback interface (specs/01-architecture.md sections 3, 13, 15).
 */
import { serve } from "@hono/node-server";
import path from "node:path";

import { loadEnv } from "./config/env.js";
import { dataPaths, ensureDataDirs } from "./config/data.js";
import { Logger } from "./logging/logger.js";
import { Redactor } from "./security/redact.js";
import { loadProtectedPaths } from "./security/protected.js";
import { SessionTrust } from "./security/trust.js";
import { SettingsStore } from "./settings.js";
import { RootsStore } from "./files/roots.js";
import { AdapterRegistry } from "./adapters/registry.js";
import { CapabilitiesStore } from "./capabilities/loader.js";
import { JobRunner } from "./jobs/runner.js";
import { McpRegistry } from "./features/mcp.js";
import { imageStore } from "./features/images.js";
import { createApp } from "./http/app.js";

async function main(): Promise<void> {
  const env = loadEnv();
  if (env.host !== "127.0.0.1") {
    throw new Error("CONTROL_PLANE_HOST must be 127.0.0.1");
  }
  const paths = dataPaths(env.dataDir);
  await ensureDataDirs(paths);

  const redactor = new Redactor();
  if (env.token) redactor.register(env.token);
  if (env.llm.apiKey) redactor.register(env.llm.apiKey);
  if (env.system1.apiKey) redactor.register(env.system1.apiKey);
  const logger = new Logger({ level: env.logLevel, logsDir: paths.logs, redactor });

  const settings = new SettingsStore(env, paths);
  await settings.load();
  const protectedSet = await loadProtectedPaths(env);
  const roots = new RootsStore(env, paths, protectedSet);
  await roots.load();
  const trust = new SessionTrust();

  const registry = new AdapterRegistry({
    env,
    paths,
    logger,
    settings,
    roots,
    hasEnvValue: (name) => Boolean(process.env[name]),
  });
  await registry.load();

  const capabilities = new CapabilitiesStore(env.capabilitiesPath);
  await capabilities.load();

  const runner = new JobRunner({
    env,
    paths,
    logger,
    envPassThrough: ["PATH", "HOME", "USERPROFILE", "TMPDIR", "TEMP", "TMP", "LANG", "LC_ALL", "SYSTEMROOT", "COMSPEC", "GEOMESHY_BROWSER", "MESHCRAFT_BROWSER"],
    helpText: await readHelpText(),
  });
  await runner.loadPersisted();
  await runner.markInterrupted();

  const images = imageStore(paths.imagesFile, paths.uploadsImages);
  const mcp = new McpRegistry({
    servers: paths.mcpServersFile,
    skills: paths.skillsFile,
    tools: paths.toolEntriesFile,
    permissions: paths.permissionsFile,
    written: path.join(paths.registry, "export-state.json"),
  });

  const app = createApp({
    env,
    paths,
    logger,
    registry,
    capabilities,
    roots,
    settings,
    protectedSet,
    trust,
    runner,
    images,
    mcp,
  });

  const server = serve({ fetch: app.fetch, hostname: env.host, port: env.port }, (info) => {
    logger.info("control plane listening", { host: env.host, port: info.port, data_dir: env.dataDir });
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info("shutting down", { signal });
    await runner.shutdown();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGHUP", () => void shutdown("SIGHUP"));
}

/** The captured HELP text, used to detect a run that printed help and exited 0. */
async function readHelpText(): Promise<string | undefined> {
  const candidates = [
    path.resolve(process.cwd(), "../docs/cli-captures/cli/help.txt"),
    path.resolve(process.cwd(), "docs/cli-captures/cli/help.txt"),
  ];
  for (const candidate of candidates) {
    try {
      const { readFile } = await import("node:fs/promises");
      return await readFile(candidate, "utf8");
    } catch {
      continue;
    }
  }
  return undefined;
}

main().catch((err) => {
  console.error("fatal:", err);
  process.exit(1);
});
