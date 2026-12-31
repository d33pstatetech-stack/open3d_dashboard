/**
 * Binary resolution (specs/01-architecture.md section 13.1). PATH lookup uses
 * `path.delimiter` splitting and filesystem checks - never a shell `which`.
 */
import { access, constants } from "node:fs/promises";
import path from "node:path";
import type { ServerEnv } from "../config/env.js";
import type { ToolManifest, BinaryResolution } from "./types.js";

async function exists(target: string): Promise<boolean> {
  try {
    await access(target, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export function pathCandidates(name: string, source: NodeJS.ProcessEnv = process.env): string[] {
  const rawPath = source.PATH ?? source.Path ?? "";
  const dirs = rawPath.split(path.delimiter).filter((entry) => entry.trim() !== "");
  const names = [name];
  if (process.platform === "win32") {
    const exts = (source.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter((ext) => ext !== "");
    for (const ext of exts) if (!name.toLowerCase().endsWith(ext.toLowerCase())) names.push(`${name}${ext}`);
  }
  const out: string[] = [];
  for (const dir of dirs) {
    for (const candidate of names) out.push(path.join(dir, candidate));
  }
  return out;
}

/** Verified build locations, Linux first (specs/01 section 13.1 step 4). */
export function knownBuildLocations(env: ServerEnv): string[] {
  const suffix = process.platform === "win32" ? ".exe" : "";
  const out = [
    `/home/dev/projects/geomeshy-src/target/debug/geomeshy${suffix}`,
    `/home/dev/projects/geomeshy-src/target/release/geomeshy${suffix}`,
  ];
  if (env.geomeshyRepo) {
    out.push(path.join(env.geomeshyRepo, "target", "debug", `geomeshy${suffix}`));
    out.push(path.join(env.geomeshyRepo, "target", "release", `geomeshy${suffix}`));
  }
  return out;
}

export function knownMapSynthBuildLocations(env: ServerEnv): string[] {
  const suffix = process.platform === "win32" ? ".exe" : "";
  const out: string[] = [];
  if (env.mapsynthRepoPath) {
    out.push(path.join(env.mapsynthRepoPath, "target", "release", `mapsynth${suffix}`));
    out.push(path.join(env.mapsynthRepoPath, "target", "debug", `mapsynth${suffix}`));
  }
  return out;
}

export interface ResolveInput {
  manifest: ToolManifest;
  env: ServerEnv;
  /** settings.geomeshy.binary, only used for the built-in geomeshy adapter */
  configuredBinary?: string | null;
  source?: NodeJS.ProcessEnv;
}

/**
 * Resolution order: GEOMESHY_BIN env (built-in geomeshy only) -> adapter
 * `binary.path` -> settings binary -> adapter `binary.name` on PATH -> known
 * build locations (built-in geomeshy only).
 */
export async function resolveBinary(input: ResolveInput): Promise<BinaryResolution> {
  const probed: BinaryResolution["probed"] = [];
  const source = input.source ?? process.env;
  const manifestBinary = input.manifest.binary ?? {};

  if (manifestBinary.path) {
    const absolute = path.isAbsolute(manifestBinary.path) ? manifestBinary.path : path.resolve(manifestBinary.path);
    const present = await exists(absolute);
    probed.push({ source: "manifest.path", path: absolute, exists: present });
    if (present) {
      return { configured: manifestBinary.path, resolvedPath: absolute, resolvedFrom: "manifest", probed };
    }
  }

  if (input.manifest.id === "mapsynth") {
    if (input.env.mapsynthBin) {
      const candidate = path.isAbsolute(input.env.mapsynthBin) ? input.env.mapsynthBin : path.resolve(input.env.mapsynthBin);
      const present = await exists(candidate);
      probed.push({ source: "MAPSYNTH_BIN", path: candidate, exists: present });
      if (present) return { configured: input.env.mapsynthBin, resolvedPath: candidate, resolvedFrom: "env", probed };
    }
    if (input.configuredBinary) {
      const configured = input.configuredBinary;
      if (path.isAbsolute(configured)) {
        const present = await exists(configured);
        probed.push({ source: "settings.mapsynth.binary", path: configured, exists: present });
        if (present) return { configured, resolvedPath: configured, resolvedFrom: "config", probed };
      } else {
        for (const candidate of pathCandidates(configured, source)) {
          const present = await exists(candidate);
          probed.push({ source: "settings.mapsynth.binary", path: candidate, exists: present });
          if (present) return { configured, resolvedPath: candidate, resolvedFrom: "config", probed };
        }
      }
    }
  }

  if (input.manifest.id === "geomeshy") {
    if (input.env.geomeshyBin) {
      const candidate = path.isAbsolute(input.env.geomeshyBin) ? input.env.geomeshyBin : path.resolve(input.env.geomeshyBin);
      const present = await exists(candidate);
      probed.push({ source: "GEOMESHY_BIN", path: candidate, exists: present });
      if (present) return { configured: input.env.geomeshyBin, resolvedPath: candidate, resolvedFrom: "env", probed };
    }
    if (input.configuredBinary) {
      const configured = input.configuredBinary;
      if (path.isAbsolute(configured)) {
        const present = await exists(configured);
        probed.push({ source: "settings.geomeshy.binary", path: configured, exists: present });
        if (present) return { configured, resolvedPath: configured, resolvedFrom: "config", probed };
      } else {
        for (const candidate of pathCandidates(configured, source)) {
          const present = await exists(candidate);
          probed.push({ source: "settings.geomeshy.binary", path: candidate, exists: present });
          if (present) return { configured, resolvedPath: candidate, resolvedFrom: "config", probed };
        }
      }
    }
  }

  const name = manifestBinary.name;
  if (name) {
    for (const candidate of pathCandidates(name, source)) {
      const present = await exists(candidate);
      probed.push({ source: "PATH", path: candidate, exists: present });
      if (present) return { configured: name, resolvedPath: candidate, resolvedFrom: "path", probed };
    }
  }

  if (input.manifest.id === "mapsynth") {
    for (const candidate of knownMapSynthBuildLocations(input.env)) {
      const present = await exists(candidate);
      probed.push({ source: "known-build-location", path: candidate, exists: present });
      if (present) return { configured: name ?? "mapsynth", resolvedPath: candidate, resolvedFrom: "candidates", probed };
    }
  }

  if (input.manifest.id === "geomeshy") {
    for (const candidate of knownBuildLocations(input.env)) {
      const present = await exists(candidate);
      probed.push({ source: "known-build-location", path: candidate, exists: present });
      if (present) return { configured: name ?? "geomeshy", resolvedPath: candidate, resolvedFrom: "candidates", probed };
    }
  }

  const configured = manifestBinary.path ?? input.env.geomeshyBin ?? input.configuredBinary ?? name ?? null;
  return { configured, resolvedPath: null, resolvedFrom: null, probed };
}