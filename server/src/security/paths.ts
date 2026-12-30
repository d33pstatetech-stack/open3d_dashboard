/**
 * The one path resolver (specs/01-architecture.md section 11, specs/03 section 1,
 * specs/07 section 2). Every path that enters the server goes through
 * `resolveInRoot`; pure helpers are exported for unit tests.
 */
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import { ApiError } from "../http/errors.js";
import { isProtectedPath, isReadForbiddenPath, type ProtectedSet } from "./protected.js";

export interface RootRef {
  id: string;
  path: string;
  realpath: string;
  writable: boolean;
  protected?: boolean;
  appOwned?: boolean;
  toolId?: string | null;
  label?: string;
}

export interface ResolvedPath {
  rootId: string;
  rel: string;
  path: string;
  exists: boolean;
  isDir: boolean;
}

export interface ResolveOptions {
  mode: "read" | "write";
  allRoots?: RootRef[];
  protectedSet?: ProtectedSet;
  mustExist?: boolean;
  allowRoot?: boolean;
  platform?: NodeJS.Platform;
}

const WINDOWS_RESERVED = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9",
]);

/** Containment: canonical root equality or `root + sep` prefix (case-normalized on win32). */
export function containsPath(
  rootCanonical: string,
  candidateCanonical: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const sep = platform === "win32" ? "\\" : "/";
  const normalize = (value: string): string => {
    const slashed = platform === "win32" ? value.replace(/\//g, "\\") : value.replace(/\\/g, "/");
    return platform === "win32" ? slashed.toLowerCase() : slashed;
  };
  const a = normalize(rootCanonical);
  const b = normalize(candidateCanonical);
  if (a === b) return true;
  const prefix = a.endsWith(sep) ? a : a + sep;
  return b.startsWith(prefix);
}

export interface RelCheck {
  ok: boolean;
  code?: "bad_request" | "path_outside_root";
  message?: string;
  rel?: string;
}

/**
 * Pure `rel` validation: rejects NUL, empty strings, absolute prefixes and any
 * `..` segment before resolution.
 */
export function validateRel(rel: unknown): RelCheck {
  if (typeof rel !== "string") return { ok: false, code: "bad_request", message: "rel must be a string" };
  if (rel === "") return { ok: false, code: "bad_request", message: "rel must not be empty" };
  if (rel.includes("\u0000")) return { ok: false, code: "bad_request", message: "rel must not contain NUL" };
  const normalizedSeparators = rel.replace(/\\/g, "/");
  if (normalizedSeparators.startsWith("/")) {
    return { ok: false, code: "path_outside_root", message: "rel must be relative to the root" };
  }
  if (/^[A-Za-z]:/.test(normalizedSeparators)) {
    return { ok: false, code: "path_outside_root", message: "rel must not contain a drive prefix" };
  }
  const segments = normalizedSeparators.split("/");
  if (segments.some((segment) => segment === "..")) {
    return { ok: false, code: "path_outside_root", message: "rel must not contain '..' segments" };
  }
  const cleaned = segments.filter((segment) => segment !== "" && segment !== ".").join("/");
  const posix = path.posix.normalize(cleaned);
  if (posix === "." || posix.startsWith("../") || posix === "..") {
    return { ok: false, code: "path_outside_root", message: "rel escapes the root" };
  }
  return { ok: true, rel: cleaned };
}

/** Windows reserved device names, trailing dots/spaces, over-long names and NUL. */
export function validateEntryName(name: string, platform: NodeJS.Platform = process.platform): string | null {
  if (name.length === 0) return "name must not be empty";
  if (name.includes("\u0000")) return "name must not contain NUL";
  if (name.length > 255) return "name must be at most 255 bytes";
  if (name.endsWith(".") || name.endsWith(" ")) return "name must not end with a dot or a space";
  if (name === "." || name === "..") return "name must not be '.' or '..'";
  if (name.includes("/") || name.includes("\\")) return "name must not contain a path separator";
  if (platform === "win32" && /[<>:"|?*]/.test(name)) return "name must not contain Windows-forbidden characters";
  const stem = name.split(".")[0]?.toUpperCase() ?? "";
  if (platform === "win32" && WINDOWS_RESERVED.has(stem)) return `name must not be the reserved device name ${stem}`;
  return null;
}

/** Validate every segment of a normalized relative path. */
export function validateRelEntryNames(rel: string, platform: NodeJS.Platform = process.platform): string | null {
  if (rel.includes("\\")) return "rel must use '/' separators";
  const check = validateRel(rel);
  if (!check.ok || check.rel === undefined) return check.message ?? "invalid rel";
  for (const segment of check.rel.split("/")) {
    const problem = validateEntryName(segment, platform);
    if (problem) return `${segment}: ${problem}`;
  }
  return null;
}

/** realpath the deepest existing ancestor and re-append the remaining segments. */
export async function canonicalizePath(absPath: string): Promise<string> {
  let current = absPath;
  const rest: string[] = [];
  for (let i = 0; i < 512; i += 1) {
    try {
      const real = await realpath(current);
      return rest.length === 0 ? real : path.join(real, ...rest.slice().reverse());
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return absPath;
      rest.push(path.basename(current));
      current = parent;
    }
  }
  return absPath;
}

async function realpathOrNull(target: string): Promise<string | null> {
  try {
    return await realpath(target);
  } catch {
    return null;
  }
}

/**
 * Walks the components of `lexical` below `rootCanonical` and returns the first
 * symlink whose canonical target escapes every allowlisted root.
 */
export async function findSymlinkEscape(
  rootCanonical: string,
  lexical: string,
  allowlisted: string[],
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  const relative = path.relative(rootCanonical, lexical);
  if (relative === "" || relative.startsWith("..")) return null;
  const segments = relative.split(path.sep).filter((segment) => segment !== "");
  let current = rootCanonical;
  for (const segment of segments) {
    current = path.join(current, segment);
    let info;
    try {
      info = await lstat(current);
    } catch {
      return null;
    }
    if (!info.isSymbolicLink()) continue;
    const target = await realpathOrNull(current);
    if (target === null) return current;
    const insideSomeRoot = allowlisted.some((root) => containsPath(root, target, platform));
    if (!insideSomeRoot) return current;
  }
  return null;
}

async function statOrNull(target: string): Promise<{ isDir: boolean } | null> {
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink()) {
      try {
        const { stat } = await import("node:fs/promises");
        const targetInfo = await stat(target);
        return { isDir: targetInfo.isDirectory() };
      } catch {
        return null;
      }
    }
    return { isDir: info.isDirectory() };
  } catch {
    return null;
  }
}

/**
 * Resolve `rel` inside `root`, enforcing every rule of specs/01 section 11.
 * Throws `ApiError` with the frozen codes.
 */
export async function resolveInRoot(root: RootRef, rel: string, options: ResolveOptions): Promise<ResolvedPath> {
  const platform = options.platform ?? process.platform;
  const check: RelCheck = options.mode === "read" && options.allowRoot && rel === "."
    ? { ok: true, rel: "." }
    : validateRel(rel);
  if (!check.ok || check.rel === undefined) {
    throw new ApiError(check.code ?? "bad_request", check.message ?? "invalid rel", { root_id: root.id });
  }
  const cleanRel = check.rel;

  if (options.mode === "write" && !root.writable) {
    throw new ApiError("protected_path", "root is read-only", { root_id: root.id, reason: "root_not_writable" });
  }

  // Rule 6: roots are re-canonicalized on every request.
  const currentRoot = await realpathOrNull(root.path);
  if (currentRoot === null) {
    throw new ApiError("root_not_found", "root no longer exists", { root_id: root.id });
  }
  if (currentRoot !== root.realpath) {
    throw new ApiError("path_outside_root", "root changed since registration", {
      root_id: root.id,
      reason: "root_changed",
    });
  }

  const lexical = path.resolve(root.realpath, cleanRel);
  if (!containsPath(root.realpath, lexical, platform)) {
    throw new ApiError("path_outside_root", "path escapes the root", { root_id: root.id });
  }

  const allowlisted = (options.allRoots ?? [root]).map((entry) => entry.realpath);
  const escapingLink = await findSymlinkEscape(root.realpath, lexical, allowlisted, platform);
  if (escapingLink !== null) {
    throw new ApiError("symlink_escape", "symlink target escapes every allowlisted root", { root_id: root.id });
  }

  const canonical = await canonicalizePath(lexical);
  if (!containsPath(root.realpath, canonical, platform)) {
    throw new ApiError("path_outside_root", "resolved path escapes the root", { root_id: root.id });
  }

  if (options.mode === "read" && options.protectedSet && isReadForbiddenPath(canonical, options.protectedSet, platform)) {
    throw new ApiError("protected_path", "path is inside a reads-forbidden protected path", { root_id: root.id });
  }
  if (options.mode === "write") {
    if (root.protected === true) {
      throw new ApiError("protected_path", "root is protected and read-only", { root_id: root.id });
    }
    if (options.protectedSet && isProtectedPath(canonical, options.protectedSet, platform)) {
      throw new ApiError("protected_path", "path is inside a protected path", { root_id: root.id });
    }
  }

  const info = await statOrNull(canonical);
  const exists = info !== null;
  if (options.mustExist === true && !exists) {
    throw new ApiError("not_found", "path does not exist", { root_id: root.id, rel: cleanRel });
  }

  return { rootId: root.id, rel: cleanRel, path: canonical, exists, isDir: info?.isDir ?? false };
}

/** Resolve an absolute path that must already sit inside an allowlisted root. */
export async function assertAbsoluteInsideRoots(
  absPath: string,
  roots: RootRef[],
  options: { mode: "read" | "write"; protectedSet?: ProtectedSet; platform?: NodeJS.Platform },
): Promise<{ root: RootRef; path: string }> {
  const platform = options.platform ?? process.platform;
  const canonical = await canonicalizePath(path.resolve(absPath));
  for (const root of roots) {
    if (!containsPath(root.realpath, canonical, platform)) continue;
    if (options.mode === "write" && root.writable === false) {
      throw new ApiError("protected_path", "root is read-only", { root_id: root.id, reason: "root_not_writable" });
    }
    if (options.mode === "write" && root.protected === true) {
      throw new ApiError("protected_path", "root is protected and read-only", { root_id: root.id });
    }
    if (options.mode === "write" && options.protectedSet && isProtectedPath(canonical, options.protectedSet, platform)) {
      throw new ApiError("protected_path", "path is inside a protected path", { root_id: root.id });
    }
    return { root, path: canonical };
  }
  throw new ApiError("path_outside_root", "path is not inside any allowlisted root", {
    reason: "no_containing_root",
  });
}

/** Path identity helper used by listings and artifact roots. */
export function relativeInside(rootCanonical: string, candidate: string): string | null {
  if (!containsPath(rootCanonical, candidate)) return null;
  const rel = path.relative(rootCanonical, candidate);
  return rel === "" ? "" : rel.split(path.sep).join("/");
}