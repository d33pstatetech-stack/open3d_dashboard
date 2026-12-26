/** App-owned data directory layout (specs/01-architecture.md section 15). */
import { join } from "node:path";
import { ensureDir } from "../util/fsx.js";

export interface DataPaths {
  root: string;
  jobs: string;
  registry: string;
  secrets: string;
  uploads: string;
  uploadsImages: string;
  cache: string;
  cacheCapabilities: string;
  exportsDir: string;
  exportsBackups: string;
  logs: string;
  mcp: string;
  adaptersFile: string;
  mcpServersFile: string;
  skillsFile: string;
  toolEntriesFile: string;
  permissionsFile: string;
  rootsFile: string;
  imagesFile: string;
  settingsFile: string;
  llmConfigFile: string;
  system1ConfigFile: string;
}

/**
 * NOTE (contract gap): specs/01 section 6.1 stores adapters in
 * `.3dcp/registry/tools.json` while specs/05 section 1 stores permission-target
 * tools in the same path. Adapters therefore use `registry/adapters.json`.
 */
export function dataPaths(dataDir: string): DataPaths {
  const registry = join(dataDir, "registry");
  return {
    root: dataDir,
    jobs: join(dataDir, "jobs"),
    registry,
    secrets: join(dataDir, "secrets"),
    uploads: join(dataDir, "uploads"),
    uploadsImages: join(dataDir, "uploads", "images"),
    cache: join(dataDir, "cache"),
    cacheCapabilities: join(dataDir, "cache", "capabilities"),
    exportsDir: join(dataDir, "exports"),
    exportsBackups: join(dataDir, "exports", "backups"),
    logs: join(dataDir, "logs"),
    mcp: join(dataDir, "mcp"),
    adaptersFile: join(registry, "adapters.json"),
    mcpServersFile: join(registry, "mcp-servers.json"),
    skillsFile: join(registry, "skills.json"),
    toolEntriesFile: join(registry, "tools.json"),
    permissionsFile: join(registry, "permissions.json"),
    rootsFile: join(registry, "roots.json"),
    imagesFile: join(registry, "images.json"),
    settingsFile: join(dataDir, "settings.json"),
    llmConfigFile: join(dataDir, "llm-config.json"),
    system1ConfigFile: join(dataDir, "system1-config.json"),
  };
}

export async function ensureDataDirs(paths: DataPaths): Promise<void> {
  const dirs = [
    paths.root,
    paths.jobs,
    paths.registry,
    paths.secrets,
    paths.uploads,
    paths.uploadsImages,
    paths.cache,
    paths.cacheCapabilities,
    paths.exportsDir,
    paths.exportsBackups,
    paths.logs,
    paths.mcp,
  ];
  for (const dir of dirs) await ensureDir(dir);
}