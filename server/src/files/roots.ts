/**
 * File roots allowlist (specs/03-file-browser-and-preview.md section 1,
 * specs/01 section 11). A root exists only because the user added it or because
 * it is an app-owned default. Deleting a root removes the allowlist entry only.
 */
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import type { DataPaths } from "../config/data.js";
import type { ServerEnv } from "../config/env.js";
import { ApiError } from "../http/errors.js";
import { newId } from "../http/ids.js";
import { containsPath, type RootRef } from "../security/paths.js";
import { isProtectedPath, isReadForbiddenPath, type ProtectedSet } from "../security/protected.js";
import { ensureDir, nowIso, pathExists, readJsonFile, writeJsonAtomic } from "../util/fsx.js";

export interface StoredRoot {
  id: string;
  path: string;
  realpath: string;
  label: string;
  writable: boolean;
  tool_id: string | null;
  added_at: string;
  app_owned: boolean;
  protected: boolean;
}

export interface RootApi {
  root_id: string;
  id: string;
  tool_id: string | null;
  path: string;
  realpath: string;
  label: string;
  writable: boolean;
  exists: boolean;
  added_at: string;
  protected: boolean;
  app_owned: boolean;
}

interface RootsFile {
  schema_version: number;
  roots: StoredRoot[];
}

function isFilesystemRoot(candidate: string): boolean {
  const parsed = path.parse(candidate);
  return parsed.root === candidate || candidate === path.sep;
}

export class RootsStore {
  private readonly env: ServerEnv;
  private readonly paths: DataPaths;
  private readonly protectedSet: ProtectedSet;
  private roots: StoredRoot[] = [];

  constructor(env: ServerEnv, paths: DataPaths, protectedSet: ProtectedSet) {
    this.env = env;
    this.paths = paths;
    this.protectedSet = protectedSet;
  }

  async load(): Promise<void> {
    const stored = await readJsonFile<RootsFile>(this.paths.rootsFile);
    const roots = stored && Array.isArray(stored.roots) ? stored.roots : [];
    this.roots = roots.filter((root) => typeof root?.id === "string" && typeof root?.path === "string");
    await this.ensureAppOwnedDefaults();
  }

  list(): StoredRoot[] {
    return [...this.roots];
  }

  get(id: string): StoredRoot | undefined {
    return this.roots.find((root) => root.id === id);
  }

  require(id: string): StoredRoot {
    const root = this.get(id);
    if (!root) throw new ApiError("root_not_found", "unknown root id", { root_id: id });
    return root;
  }

  rootRefs(): RootRef[] {
    return this.roots.map((root) => this.toRef(root));
  }

  toRef(root: StoredRoot): RootRef {
    return {
      id: root.id,
      path: root.path,
      realpath: root.realpath,
      writable: root.writable,
      protected: root.protected,
      appOwned: root.app_owned,
      toolId: root.tool_id,
      label: root.label,
    };
  }

  async exists(root: StoredRoot): Promise<boolean> {
    return await pathExists(root.realpath);
  }

  async toApi(root: StoredRoot): Promise<RootApi> {
    return {
      root_id: root.id,
      id: root.id,
      tool_id: root.tool_id,
      path: root.path,
      realpath: root.realpath,
      label: root.label,
      writable: root.writable,
      exists: await this.exists(root),
      added_at: root.added_at,
      protected: root.protected,
      app_owned: root.app_owned,
    };
  }

  async add(input: {
    path: string;
    label?: string;
    tool_id?: string | null;
    writable?: boolean;
    app_owned?: boolean;
  }): Promise<StoredRoot> {
    if (typeof input.path !== "string" || input.path.trim() === "") {
      throw new ApiError("bad_request", "path is required");
    }
    if (input.path.includes("\u0000")) throw new ApiError("bad_request", "path must not contain NUL");
    const absolute = path.resolve(path.isAbsolute(input.path) ? input.path : path.join(this.env.projectRoot, input.path));
    if (isFilesystemRoot(absolute)) {
      throw new ApiError("bad_request", "a filesystem root cannot be added", { reason: "filesystem_root" });
    }
    let canonical: string;
    try {
      canonical = await realpath(absolute);
    } catch {
      throw new ApiError("not_found", "path does not exist", { reason: "root_path_missing" });
    }
    const info = await stat(canonical);
    if (!info.isDirectory()) {
      throw new ApiError("bad_request", "root must be a directory", { reason: "not_a_directory" });
    }

    for (const existing of this.roots) {
      if (existing.realpath === canonical) {
        throw new ApiError("conflict", "root already registered", { existing_root_id: existing.id });
      }
      if (containsPath(existing.realpath, canonical) || containsPath(canonical, existing.realpath)) {
        throw new ApiError("conflict", "root nests inside or contains an existing root", {
          existing_root_id: existing.id,
        });
      }
    }

    if (isReadForbiddenPath(canonical, this.protectedSet)) {
      throw new ApiError("protected_path", "a reads-forbidden path cannot be registered as a root", { reason: "reads_forbidden" });
    }
    const isProtected = isProtectedPath(canonical, this.protectedSet);
    const writable = input.writable === true;
    if (isProtected && writable) {
      throw new ApiError("protected_path", "a protected path may only be added read-only", { reason: "protected" });
    }

    const root: StoredRoot = {
      id: newId("root"),
      path: input.path,
      realpath: canonical,
      label: input.label?.trim() || path.basename(canonical) || canonical,
      writable,
      tool_id: input.tool_id ?? null,
      added_at: nowIso(),
      app_owned: input.app_owned === true,
      protected: isProtected,
    };
    this.roots.push(root);
    await this.persist();
    return root;
  }

  async patch(id: string, input: { label?: string; writable?: boolean }): Promise<StoredRoot> {
    const root = this.require(id);
    if (input.label !== undefined) {
      if (typeof input.label !== "string" || input.label.trim() === "") {
        throw new ApiError("validation_failed", "label must be a non-empty string");
      }
      root.label = input.label.trim();
    }
    if (input.writable !== undefined) {
      if (typeof input.writable !== "boolean") {
        throw new ApiError("validation_failed", "writable must be a boolean");
      }
      if (input.writable && root.protected) {
        throw new ApiError("protected_path", "a protected root stays read-only", { root_id: root.id });
      }
      root.writable = input.writable;
    }
    await this.persist();
    return root;
  }

  async remove(id: string): Promise<void> {
    const root = this.require(id);
    if (root.app_owned) {
      throw new ApiError("conflict", "app-owned default roots cannot be removed", { root_id: id });
    }
    this.roots = this.roots.filter((entry) => entry.id !== id);
    await this.persist();
  }

  findsByRealpath(realpath: string): StoredRoot | undefined {
    return this.roots.find((root) => root.realpath === realpath);
  }

  /** Register an adapter-declared output root if it is valid and not already present. */
  async ensureDeclared(outputRoot: { path: string; writable: boolean; label?: string }, toolId: string): Promise<StoredRoot | null> {
    try {
      const absolute = path.isAbsolute(outputRoot.path)
        ? outputRoot.path
        : path.join(this.env.projectRoot, outputRoot.path);
      if (!(await pathExists(absolute))) await ensureDir(absolute);
      const canonical = await realpath(absolute);
      const existing = this.findsByRealpath(canonical);
      if (existing) return existing;
      return await this.add({
        path: absolute,
        label: outputRoot.label ?? path.basename(canonical),
        tool_id: toolId,
        writable: outputRoot.writable,
        app_owned: false,
      });
    } catch {
      return null;
    }
  }

  private async ensureAppOwnedDefaults(): Promise<void> {
    const outputs = path.join(this.env.dataDir, "outputs");
    try {
      await ensureDir(outputs);
    } catch {
      /* the root is reported as missing instead */
    }
    const defaults: Array<{ path: string; label: string; writable: boolean }> = [
      { path: outputs, label: "App outputs", writable: true },
    ];
    if (this.env.geomeshyWorkspace) {
      defaults.push({ path: this.env.geomeshyWorkspace, label: "GeoMeshy workspace", writable: true });
    }
    for (const entry of defaults) {
      try {
        const canonical = await realpath(entry.path);
        if (this.findsByRealpath(canonical)) continue;
        await this.add({ ...entry, app_owned: true, tool_id: entry.path === outputs ? null : "geomeshy" });
      } catch {
        /* a missing default root becomes a diagnostics item */
      }
    }
  }

  private async persist(): Promise<void> {
    const file: RootsFile = { schema_version: 1, roots: this.roots };
    await writeJsonAtomic(this.paths.rootsFile, file);
  }
}