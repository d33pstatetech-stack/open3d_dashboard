/**
 * Capabilities access (specs/01-architecture.md section 7.1): read-only, cached in
 * memory with an mtime check, ETag + 304, gzip, sectioned responses.
 */
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { readFile, stat } from "node:fs/promises";
import type { CapabilitiesDocument } from "../contract.js";
import { CAPABILITY_COUNTS } from "../contract.js";
import { ApiError } from "../http/errors.js";
import { assertCapabilitiesShape, buildSectionPayload, parseSectionsParam, ALL_SECTIONS } from "./shape.js";

export interface CapabilitiesSnapshot {
  ok: boolean;
  path: string;
  bytes: number;
  sha256: string;
  etag: string;
  mtimeMs: number;
  schemaVersion: string | null;
  document: CapabilitiesDocument | null;
  rawJson: string | null;
  gzip: Uint8Array | null;
  violations: string[];
  loadedAt: string;
}

export interface CapabilitiesResponseOptions {
  sectionsParam: string | null;
  commandParam: string | null;
  acceptEncoding: string | null;
  ifNoneMatch: string | null;
}

export interface CapabilitiesResponse {
  status: number;
  body: Uint8Array;
  headers: Record<string, string>;
}

export interface CapabilitiesProvider {
  snapshot(): Promise<CapabilitiesSnapshot>;
  buildResponse(options: CapabilitiesResponseOptions): Promise<CapabilitiesResponse>;
}

export function sha256Hex(input: string | Uint8Array): string {
  return createHash("sha256").update(input).digest("hex");
}

export function fullEtag(sha: string): string {
  return `"${sha}"`;
}

export function sectionEtag(sha: string, sections: string[], commandId?: string | null): string {
  const key = `${sections.slice().sort().join(",")}|${commandId ?? ""}`;
  return `"${sha}-${sha256Hex(key).slice(0, 16)}"`;
}

export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const candidates = ifNoneMatch.split(",").map((entry) => entry.trim());
  return candidates.includes(etag) || candidates.includes("*") || candidates.includes(`W/${etag}`);
}

export function emptySnapshot(path: string, violations: string[]): CapabilitiesSnapshot {
  return {
    ok: false,
    path,
    bytes: 0,
    sha256: "",
    etag: '""',
    mtimeMs: 0,
    schemaVersion: null,
    document: null,
    rawJson: null,
    gzip: null,
    violations,
    loadedAt: new Date().toISOString(),
  };
}

/** Build a snapshot from an already parsed document (inline or cached url capabilities). */
export function snapshotFromDocument(doc: unknown, label: string): CapabilitiesSnapshot {
  const rawJson = JSON.stringify(doc);
  const sha = sha256Hex(rawJson);
  const violations = assertCapabilitiesShape(doc);
  const document = doc as CapabilitiesDocument;
  return {
    ok: violations.length === 0,
    path: label,
    bytes: Buffer.byteLength(rawJson, "utf8"),
    sha256: sha,
    etag: fullEtag(sha),
    mtimeMs: 0,
    schemaVersion: typeof document?.schema_version === "string" ? document.schema_version : null,
    document,
    rawJson,
    gzip: gzipSync(Buffer.from(rawJson, "utf8"), { level: 6 }),
    violations,
    loadedAt: new Date().toISOString(),
  };
}

/**
 * Build the response body + headers for a capabilities request.
 * `sections` empty -> the full document; otherwise the subset plus `meta`.
 */
export function buildCapabilitiesResponse(
  snapshot: CapabilitiesSnapshot,
  options: CapabilitiesResponseOptions,
): CapabilitiesResponse {
  if (!snapshot.ok || snapshot.document === null || snapshot.rawJson === null) {
    throw new ApiError("tool_unavailable", "capabilities document is not usable", {
      reason: "invalid_capabilities",
      violations: snapshot.violations.slice(0, 20),
    });
  }

  const parsed = parseSectionsParam(options.sectionsParam);
  if (!parsed.ok) {
    throw new ApiError("bad_request", "unknown capabilities section", {
      unknown: parsed.unknown,
      available: ALL_SECTIONS,
    });
  }
  const sections = parsed.sections;
  if (options.commandParam && !sections.includes("commands")) {
    throw new ApiError("bad_request", "?command= requires sections=commands", {
      reason: "command_filter_requires_commands_section",
    });
  }

  const full = sections.length === 0;
  let bodyText: string;
  let etag: string;
  if (full) {
    bodyText = snapshot.rawJson;
    etag = snapshot.etag;
  } else {
    const built = buildSectionPayload(snapshot.document, sections, options.commandParam);
    if (options.commandParam && Array.isArray(built.payload.commands) && built.payload.commands.length === 0) {
      throw new ApiError("not_found", "unknown command id", { command: options.commandParam });
    }
    bodyText = JSON.stringify({
      ...built.payload,
      meta: {
        schema_version: snapshot.schemaVersion,
        etag: snapshot.etag,
        sha256: snapshot.sha256,
        sections: built.sections,
        omitted: built.omitted,
        command: options.commandParam ?? null,
      },
    });
    etag = sectionEtag(snapshot.sha256, sections, options.commandParam);
  }

  const headers: Record<string, string> = {
    ETag: etag,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
  };
  if (etagMatches(options.ifNoneMatch, etag)) {
    return { status: 304, body: new Uint8Array(0), headers };
  }

  const acceptsGzip = (options.acceptEncoding ?? "").toLowerCase().includes("gzip");
  if (acceptsGzip) {
    headers["Content-Type"] = "application/json; charset=utf-8";
    headers["Content-Encoding"] = "gzip";
    headers["Vary"] = "Accept-Encoding";
    const gz = full && snapshot.gzip ? snapshot.gzip : gzipSync(Buffer.from(bodyText, "utf8"), { level: 6 });
    return { status: 200, body: gz, headers };
  }
  headers["Content-Type"] = "application/json; charset=utf-8";
  headers["Vary"] = "Accept-Encoding";
  return { status: 200, body: Buffer.from(bodyText, "utf8"), headers };
}

export class CapabilitiesStore implements CapabilitiesProvider {
  private snapshotCache: CapabilitiesSnapshot | null = null;
  private readonly filePath: string;
  private readonly expectedCounts: Record<string, number>;

  constructor(filePath: string, expectedCounts: Record<string, number> = CAPABILITY_COUNTS as unknown as Record<string, number>) {
    this.filePath = filePath;
    this.expectedCounts = expectedCounts;
  }

  get path(): string {
    return this.filePath;
  }

  get current(): CapabilitiesSnapshot | null {
    return this.snapshotCache;
  }

  /** Re-reads only when size or mtime changed. Never writes. */
  async load(force = false): Promise<CapabilitiesSnapshot> {
    if (!force && this.snapshotCache) {
      try {
        const info = await stat(this.filePath);
        if (info.mtimeMs === this.snapshotCache.mtimeMs && info.size === this.snapshotCache.bytes) {
          return this.snapshotCache;
        }
      } catch {
        /* fall through to a full reload */
      }
    }
    try {
      const info = await stat(this.filePath);
      const buffer = await readFile(this.filePath);
      const sha = sha256Hex(buffer);
      const text = buffer.toString("utf8");
      let document: CapabilitiesDocument | null = null;
      let violations: string[] = [];
      try {
        document = JSON.parse(text) as CapabilitiesDocument;
        violations = assertCapabilitiesShape(document, this.expectedCounts);
      } catch (err) {
        violations = [`json parse failed: ${err instanceof Error ? err.message : String(err)}`];
      }
      this.snapshotCache = {
        ok: violations.length === 0 && document !== null,
        path: this.filePath,
        bytes: info.size,
        sha256: sha,
        etag: fullEtag(sha),
        mtimeMs: info.mtimeMs,
        schemaVersion: typeof document?.schema_version === "string" ? document.schema_version : null,
        document,
        rawJson: text,
        gzip: gzipSync(buffer, { level: 6 }),
        violations,
        loadedAt: new Date().toISOString(),
      };
      return this.snapshotCache;
    } catch (err) {
      this.snapshotCache = emptySnapshot(this.filePath, [
        `capabilities file unreadable: ${err instanceof Error ? err.message : String(err)}`,
      ]);
      return this.snapshotCache;
    }
  }

  async snapshot(): Promise<CapabilitiesSnapshot> {
    return await this.load();
  }

  async buildResponse(options: CapabilitiesResponseOptions): Promise<CapabilitiesResponse> {
    return buildCapabilitiesResponse(await this.load(), options);
  }
}

/** Provider for inline and cached-url capability documents. */
export class StaticCapabilities implements CapabilitiesProvider {
  private readonly snap: CapabilitiesSnapshot;

  constructor(snap: CapabilitiesSnapshot) {
    this.snap = snap;
  }

  async snapshot(): Promise<CapabilitiesSnapshot> {
    return this.snap;
  }

  async buildResponse(options: CapabilitiesResponseOptions): Promise<CapabilitiesResponse> {
    return buildCapabilitiesResponse(this.snap, options);
  }
}