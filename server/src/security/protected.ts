/**
 * Protected paths (specs/01 section 11.5, specs/07 section 2):
 * the GeoMeshy clone is read-allowed only when the user adds it as a read-only
 * root; every write, --out, upload, mkdir and delete into it is refused.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { realpath } from "node:fs/promises";
import type { ServerEnv } from "../config/env.js";

/** Verified defaults from specs/07 section 2 (both hosts). */
export const DEFAULT_PROTECTED_PATHS = [
  "C:\\Users\\noobdenial\\Documents\\AI_Tools\\OpenCode\\GeoMeshy\\GeoMeshy",
  "/home/dev/projects/geomeshy-src",
  "/home/dev/projects/geomeshy-src/GeoMeshy",
];

export interface ProtectedSet {
  canonical: string[];
}

async function canonicalOrNull(target: string): Promise<string | null> {
  try {
    return await realpath(target);
  } catch {
    return null;
  }
}

export async function loadProtectedPaths(env: ServerEnv): Promise<ProtectedSet> {
  const raw: string[] = [...DEFAULT_PROTECTED_PATHS];
  if (env.geomeshyRepo) raw.push(env.geomeshyRepo);

  const configFile = join(env.projectRoot, "config", "protected-paths.json");
  if (existsSync(configFile)) {
    try {
      const parsed = JSON.parse(readFileSync(configFile, "utf8")) as unknown;
      const entries = Array.isArray(parsed)
        ? parsed
        : typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { paths?: unknown }).paths)
          ? ((parsed as { paths: unknown[] }).paths as unknown[])
          : [];
      for (const entry of entries) if (typeof entry === "string" && entry.trim() !== "") raw.push(entry);
    } catch {
      /* an unreadable protected-paths file never weakens the built-in defaults */
    }
  }

  const canonical: string[] = [];
  for (const entry of raw) {
    const abs = resolve(entry);
    const real = await canonicalOrNull(abs);
    canonical.push(real ?? abs);
  }
  return { canonical: [...new Set(canonical)] };
}

export function isProtectedPath(candidate: string, set: ProtectedSet, platform: NodeJS.Platform = process.platform): boolean {
  return set.canonical.some((entry) => isInsideDir(entry, candidate, platform));
}

function isInsideDir(dir: string, candidate: string, platform: NodeJS.Platform): boolean {
  const sep = platform === "win32" ? "\\" : "/";
  const a = platform === "win32" ? dir.toLowerCase() : dir;
  const b = platform === "win32" ? candidate.toLowerCase() : candidate;
  if (a === b) return true;
  return b.startsWith(a.endsWith(sep) ? a : a + sep);
}