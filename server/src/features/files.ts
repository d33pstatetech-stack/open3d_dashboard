/**
 * File listing, preview descriptors and safe reads (specs/03).
 *
 * Every path is resolved through `resolveInRoot`, so containment, symlink
 * escapes and protected paths are enforced by the shared guard.
 */
import { readFile, readdir, stat } from "node:fs/promises";
import type { Dirent } from "node:fs";
import path from "node:path";

import type { FileEntry, FileKind, PreviewDescriptor, ReportSummary } from "../contract.js";
import { ApiError } from "../http/errors.js";
import type { RootsStore, StoredRoot } from "../files/roots.js";
import { resolveInRoot } from "../security/paths.js";
import type { ProtectedSet } from "../security/protected.js";

export interface ListFilters {
  root_id?: string | null;
  tool_id?: string | null;
  ext?: string | null;
  since?: string | null;
  until?: string | null;
  search?: string | null;
  kind?: string | null;
  path?: string | null;
  type?: string | null;
  limit?: number;
}

export function kindOf(file: string): FileKind {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".glb" || ext === ".gltf") return "mesh";
  if (ext === ".obj") return "mesh";
  if (ext === ".stl") return "mesh";
  if ([".ply", ".spz", ".splat", ".ksplat", ".sog", ".rad"].includes(ext)) return "splat";
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".webp") return "image";
  if (ext === ".gif") return "gif";
  if (ext === ".html" || ext === ".htm") return "html";
  if (ext === ".json") return "json";
  if (ext === ".geo" || ext === ".rhai") return "script";
  if (ext === ".log") return "log";
  if (ext === ".txt" || ext === ".md") return "text";
  return "other";
}

export function mimeOf(file: string): string {
  const ext = path.extname(file).toLowerCase();
  const map: Record<string, string> = {
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
    ".obj": "model/obj",
    ".stl": "model/stl",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".html": "text/html",
    ".htm": "text/html",
    ".json": "application/json",
    ".geo": "text/plain",
    ".rhai": "text/plain",
    ".log": "text/plain",
    ".txt": "text/plain",
  };
  return map[ext] ?? "application/octet-stream";
}

export function isPreviewable(kind: FileKind): boolean {
  return ["mesh", "splat", "image", "gif", "html", "json", "script"].includes(kind);
}

export interface ListingDeps {
  roots: RootsStore;
  protectedSet: ProtectedSet;
}

export async function listFiles(deps: ListingDeps, filters: ListFilters): Promise<FileEntry[]> {
  const roots = deps.roots.list().filter((root) => (filters.root_id ? root.id === filters.root_id : true));
  const out: FileEntry[] = [];
  const requestedLimit = filters.limit ?? 500;
  const limit = Number.isFinite(requestedLimit) ? Math.min(2000, Math.max(1, Math.trunc(requestedLimit))) : 500;
  const extensions = new Set((filters.ext ?? "").toLowerCase().split(",").map((ext) => ext.trim()).filter(Boolean).map((ext) => ext.startsWith(".") ? ext : `.${ext}`));
  for (const root of roots) {
    if (filters.tool_id && root.tool_id !== null && root.tool_id !== filters.tool_id) continue;
    await walk(root, filters.path ?? "", deps, filters, extensions, out, limit);
    if (out.length >= limit) break;
  }
  return out;
}

async function walk(
  root: StoredRoot,
  rel: string,
  deps: ListingDeps,
  filters: ListFilters,
  extensions: ReadonlySet<string>,
  out: FileEntry[],
  limit: number,
): Promise<void> {
  if (out.length >= limit) return;
  let dir = rel;
  let resolved: { path: string; isDir: boolean };
  try {
    const r = await resolveInRoot(deps.roots.toRef(root), rel === "" ? "." : rel, {
      mode: "read",
      allowRoot: true,
      protectedSet: deps.protectedSet,
      mustExist: true,
    });
    resolved = { path: r.path, isDir: r.isDir };
    dir = r.rel;
  } catch {
    return;
  }
  let entries: Dirent[];
  try {
    entries = await readdir(resolved.path, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= limit) return;
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    const childRel = dir === "." ? entry.name : `${dir}/${entry.name}`;
    const full = path.join(resolved.path, entry.name);
    const matchesSearch = !filters.search || childRel.toLowerCase().includes(filters.search.toLowerCase());
    if (entry.isDirectory()) {
      if (filters.type !== "file" && !extensions.size && (!filters.kind || filters.kind === "dir") && matchesSearch) out.push({
        root_id: root.id,
        rel: childRel,
        path: full,
        name: entry.name,
        kind: "dir",
        sha256: null,
        previewable: false,
        preview_kind: null,
        writable: root.writable,
        bytes: 0,
        mtime: new Date().toISOString(),
        ext: "",
        tool_id: root.tool_id,
        symlink: false,
        link_target: null,
        meta_error: null,
      });
      await walk(root, childRel, deps, filters, extensions, out, limit);
      continue;
    }
    if (!entry.isFile() || filters.type === "dir" || !matchesSearch) continue;
    const kind = kindOf(entry.name);
    const ext = path.extname(entry.name).toLowerCase();
    if (extensions.size && !extensions.has(ext)) continue;
    if (filters.kind && kind !== filters.kind) continue;
    const info = await stat(full).catch(() => null);
    if (!info?.isFile()) continue;
    if (filters.since && info.mtime.toISOString() < filters.since) continue;
    if (filters.until && info.mtime.toISOString() > filters.until) continue;
    out.push({
      root_id: root.id,
      rel: childRel,
      path: full,
      name: entry.name,
      kind,
      sha256: null,
      previewable: isPreviewable(kind),
      preview_kind: previewKindOf(kind, entry.name),
      writable: root.writable,
      bytes: info.size,
      mtime: info.mtime.toISOString(),
      ext,
      tool_id: root.tool_id,
      symlink: false,
      link_target: null,
      meta_error: null,
    });
  }
}

/** Stat one entry directly (never walks the whole root). */
export async function statEntry(deps: ListingDeps, root: StoredRoot, rel: string): Promise<FileEntry> {
  const resolved = await resolveInRoot(deps.roots.toRef(root), rel, {
    mode: "read",
    allowRoot: true,
    protectedSet: deps.protectedSet,
    mustExist: true,
  });
  const info = await stat(resolved.path);
  const name = path.basename(resolved.path);
  if (info.isDirectory()) {
    return {
      root_id: root.id,
      rel: resolved.rel,
      path: resolved.path,
      name,
      kind: "dir",
      sha256: null,
      previewable: false,
      preview_kind: null,
      writable: root.writable,
      bytes: 0,
      mtime: info.mtime.toISOString(),
      ext: "",
      tool_id: root.tool_id,
      symlink: false,
      link_target: null,
      meta_error: null,
    };
  }
  const kind = kindOf(name);
  return {
    root_id: root.id,
    rel: resolved.rel,
    path: resolved.path,
    name,
    kind,
    sha256: null,
    previewable: isPreviewable(kind),
    preview_kind: previewKindOf(kind, name),
    writable: root.writable,
    bytes: info.size,
    mtime: info.mtime.toISOString(),
    ext: path.extname(name).toLowerCase(),
    tool_id: root.tool_id,
    symlink: false,
    link_target: null,
    meta_error: null,
  };
}

/** List the immediate children of one directory (plus subdirectories when flattening). */
export async function listTree(
  deps: ListingDeps,
  root: StoredRoot,
  rel: string,
  depth: number,
): Promise<FileEntry[]> {
  const start = rel === "" ? "." : rel;
  const base = await resolveInRoot(deps.roots.toRef(root), start, {
    mode: "read",
    allowRoot: true,
    protectedSet: deps.protectedSet,
    mustExist: true,
  });
  if (!base.isDir) throw new ApiError("bad_request", "tree path must be a directory", { rel: base.rel });
  const out: FileEntry[] = [];
  const maxDepth = Math.min(8, Math.max(1, Math.trunc(depth)));
  const visit = async (dirRel: string, level: number): Promise<void> => {
    if (level > maxDepth) return;
    const dir = await resolveInRoot(deps.roots.toRef(root), dirRel === "" ? "." : dirRel, {
      mode: "read",
      allowRoot: true,
      protectedSet: deps.protectedSet,
      mustExist: true,
    });
    let entries: Dirent[];
    try {
      entries = await readdir(dir.path, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const childRel = dir.rel === "." ? entry.name : `${dir.rel}/${entry.name}`;
      const child = await statEntry(deps, root, childRel).catch(() => null);
      if (!child) continue;
      out.push(child);
      if (child.kind === "dir" && level < maxDepth) await visit(childRel, level + 1);
    }
  };
  await visit(base.rel === "." ? "" : base.rel, 1);
  return out;
}

function previewKindOf(kind: FileKind, name: string): PreviewDescriptor["preview_kind"] {
  const ext = path.extname(name).toLowerCase();
  switch (kind) {
    case "mesh": {
      if (ext === ".obj") return "obj";
      if (ext === ".stl") return "stl";
      return "glb";
    }
    case "splat":
      return ext.slice(1) as PreviewDescriptor["preview_kind"];
    case "image":
      return "png";
    case "gif":
      return "gif";
    case "html":
      return "html";
    case "json":
      return "json";
    case "script":
      return ext === ".geo" ? "geo" : "rhai";
    default:
      return null;
  }
}

export interface PreviewInput {
  root: StoredRoot;
  rel: string;
  roots: RootsStore;
  protectedSet: ProtectedSet;
  baseUrl: string;
}

export async function previewDescriptor(input: PreviewInput): Promise<PreviewDescriptor> {
  const resolved = await resolveInRoot(input.roots.toRef(input.root), input.rel, {
    mode: "read",
    protectedSet: input.protectedSet,
    mustExist: true,
  });
  const info = await stat(resolved.path);
  const kind = kindOf(resolved.path);
  const warnings: string[] = [];
  const descriptor: PreviewDescriptor = {
    kind,
    preview_kind: previewKindOf(kind, resolved.path),
    path: resolved.path,
    rel: resolved.rel,
    root_id: input.root.id,
    bytes: info.size,
    url: `${input.baseUrl}/api/files/raw?root_id=${encodeURIComponent(input.root.id)}&rel=${encodeURIComponent(resolved.rel)}`,
    mime: mimeOf(resolved.path),
    warnings,
    meta: null,
    hint: null,
    sandbox: null,
    report: null,
    script: null,
    compare_candidates: [],
  };
  if (kind === "html") {
    descriptor.sandbox = {
      mode: "sandboxed-cdn-warning",
      cdnWarning:
        "GeoMeshy's HTML viewer loads Three.js from a CDN, so it renders nothing offline. The preview is sandboxed with allow-scripts and never runs in the app origin.",
    };
  }
  if (kind === "script") {
    descriptor.script = {
      language: resolved.path.endsWith(".geo") ? "geo" : "rhai",
      untrustedWarning:
        "Model scripts are executable code. Only run scripts you trust; running one can read and write files outside the dashboard.",
    };
  }
  if (kind === "json") {
    descriptor.report = await summariseReport(resolved.path);
  }
  return descriptor;
}

async function summariseReport(file: string): Promise<ReportSummary> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(file, "utf8"));
  } catch {
    return { kind: "unknown-json", checks: [], metrics: {}, warnings: [], errors: [], raw: null };
  }
  const record = (parsed ?? {}) as Record<string, unknown>;
  const checksRaw = (record.checks ?? {}) as Record<string, { value?: unknown; range?: unknown; ok?: boolean }>;
  const checks = Object.entries(checksRaw).map(([key, value]) => ({
    key,
    value: value?.value ?? null,
    range: Array.isArray(value?.range) ? ([value.range[0], value.range[1]] as [number, number]) : null,
    ok: value?.ok === true,
  }));
  const kind = record.quality !== undefined ? "build-report" : record.ok !== undefined ? "uv-report" : "unknown-json";
  return {
    kind: kind as ReportSummary["kind"],
    checks,
    metrics: {
      triangles: record.triangles ?? null,
      size_m: record.size_m ?? null,
      open_edges: record.open_edges ?? null,
      nonmanifold_edges: record.nonmanifold_edges ?? null,
      parts: record.parts ?? null,
    },
    warnings: Array.isArray(record.warnings) ? (record.warnings as string[]) : [],
    errors: Array.isArray(record.errors) ? (record.errors as string[]) : [],
    raw: parsed,
  };
}

export async function readTextFile(file: string, maxBytes: number): Promise<string> {
  const info = await stat(file);
  if (info.size > maxBytes) throw new ApiError("payload_too_large", `file larger than ${maxBytes} bytes`);
  return readFile(file, "utf8");
}
