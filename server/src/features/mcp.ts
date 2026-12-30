/**
 * MCP / skills / tools registry and the OpenCode V2 export.
 *
 * Export rules (specs/05-mcp-skills-registry.md, corrected by the independent
 * review): only schema-legal keys are written, `disabled` is used instead of
 * the deprecated `enabled`, `protocol` is limited to auto | legacy |
 * 2026-07-28, `permissions` is an ordered array of {action, resource, effect},
 * and the user's existing configuration is imported on first preview and kept
 * unless the app itself wrote it.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { applyEdits, modify, parse as parseJsonc, type ParseError } from "jsonc-parser";

import type { ExportDiff, ExportTarget, McpServerEntry, McpProtocol, PermissionRule, Skill, ToolEntry } from "../contract.js";
import { ApiError } from "../http/errors.js";
import { asRecord, asString, asBoolean } from "../util/objects.js";
import { writeFileAtomic } from "../util/fsx.js";

export const PROTOCOLS: McpProtocol[] = ["auto", "legacy", "2026-07-28"];
export const PERMISSION_EFFECTS = ["allow", "ask", "deny"];

/** Keys that may appear in an exported local server object. */
export const LOCAL_EXPORT_KEYS = ["type", "command", "cwd", "environment", "disabled", "codemode", "timeout", "protocol", "pool"];
/** Keys that may appear in an exported remote server object. */
export const REMOTE_EXPORT_KEYS = ["type", "url", "headers", "oauth", "identity", "disabled", "codemode", "timeout", "protocol", "pool"];

export interface RegistryFiles {
  servers: string;
  skills: string;
  tools: string;
  permissions: string;
  written: string;
}

/** Per-target record of what the app wrote, so foreign entries survive and deletions propagate. */
export interface TargetExportState {
  servers: Record<string, string>;
  permissions: string[];
  skills: string[];
  /** True once foreign entries have been imported from this target (first preview). */
  imported?: boolean;
}

export interface RegistryState {
  servers: McpServerEntry[];
  skills: Skill[];
  tools: ToolEntry[];
  permissions: PermissionRule[];
  /** names this app wrote (union over targets), kept for compatibility */
  written: string[];
  imported: boolean;
  /** keyed by target kind ("project" | "global") */
  exports: Record<string, TargetExportState>;
}

export const EMPTY_STATE: RegistryState = {
  servers: [],
  skills: [],
  tools: [],
  permissions: [],
  written: [],
  imported: false,
  exports: {},
};

interface PersistedExportState {
  written: string[];
  imported: boolean;
  exports: Record<string, TargetExportState>;
}

async function readExportState(file: string): Promise<PersistedExportState> {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as unknown;
    if (Array.isArray(parsed)) {
      return {
        written: parsed.filter((item): item is string => typeof item === "string"),
        imported: false,
        exports: {},
      };
    }
    const record = asRecord(parsed);
    if (!record) return { written: [], imported: false, exports: {} };
    const exports: Record<string, TargetExportState> = {};
    const rawExports = asRecord(record.exports);
    if (rawExports) {
      for (const [kind, value] of Object.entries(rawExports)) {
        const bag = asRecord(value);
        if (!bag) continue;
        const servers: Record<string, string> = {};
        const rawServers = asRecord(bag.servers);
        if (rawServers) {
          for (const [name, hash] of Object.entries(rawServers)) {
            if (typeof hash === "string") servers[name] = hash;
          }
        }
        exports[kind] = {
          servers,
          permissions: Array.isArray(bag.permissions) ? bag.permissions.filter((v): v is string => typeof v === "string") : [],
          skills: Array.isArray(bag.skills) ? bag.skills.filter((v): v is string => typeof v === "string") : [],
          imported: bag.imported === true,
        };
      }
    }
    return {
      written: Array.isArray(record.written) ? record.written.filter((v): v is string => typeof v === "string") : [],
      imported: record.imported === true,
      exports,
    };
  } catch {
    return { written: [], imported: false, exports: {} };
  }
}

export class McpRegistry {
  constructor(private readonly files: RegistryFiles) {}

  async read(): Promise<RegistryState> {
    const state: RegistryState = {
      ...EMPTY_STATE,
      servers: [],
      skills: [],
      tools: [],
      permissions: [],
      written: [],
      exports: {},
    };
    state.servers = (await readArray<McpServerEntry>(this.files.servers)).map((s) => ({ ...s }));
    state.skills = await readArray<Skill>(this.files.skills);
    state.tools = await readArray<ToolEntry>(this.files.tools);
    state.permissions = await readArray<PermissionRule>(this.files.permissions);
    const exportState = await readExportState(this.files.written);
    state.written = exportState.written;
    state.imported = exportState.imported;
    state.exports = exportState.exports;
    return state;
  }

  async write(state: RegistryState): Promise<void> {
    await writeFileAtomic(this.files.servers, `${JSON.stringify(state.servers, null, 2)}\n`);
    await writeFileAtomic(this.files.skills, `${JSON.stringify(state.skills, null, 2)}\n`);
    await writeFileAtomic(this.files.tools, `${JSON.stringify(state.tools, null, 2)}\n`);
    await writeFileAtomic(this.files.permissions, `${JSON.stringify(state.permissions, null, 2)}\n`);
    const exportState: PersistedExportState = {
      written: state.written,
      imported: state.imported,
      exports: state.exports,
    };
    await writeFileAtomic(this.files.written, `${JSON.stringify(exportState, null, 2)}\n`);
  }

  /** Add or update a server; literal credentials are refused. */
  async upsertServer(input: unknown): Promise<McpServerEntry> {
    const body = asRecord(input);
    if (!body) throw new ApiError("bad_request", "body must be an object");
    const name = asString(body.name);
    if (!name) throw new ApiError("validation_failed", "name is required");
    const type = asString(body.type);
    if (type !== "local" && type !== "remote") throw new ApiError("validation_failed", "type must be local or remote");
    const state = await this.read();
    const index = state.servers.findIndex((s) => s.name === name);
    const existing = index >= 0 ? state.servers[index] : undefined;
    const notesRaw = body.notes;
    let notes: string[] | undefined;
    if (typeof notesRaw === "string") notes = notesRaw.trim() ? [notesRaw] : [];
    else if (Array.isArray(notesRaw)) notes = notesRaw.filter((item): item is string => typeof item === "string");
    const oauthRaw = body.oauth;
    const oauth = typeof oauthRaw === "boolean" || (typeof oauthRaw === "object" && oauthRaw !== null && !Array.isArray(oauthRaw))
      ? (oauthRaw as boolean | Record<string, unknown>)
      : undefined;
    const entry: McpServerEntry = {
      id: asString(body.id) ?? existing?.id ?? `srv_${name.replace(/[^a-z0-9-]/gi, "-").toLowerCase()}`,
      name,
      type,
      command: type === "local" ? readStringArray(body.command, "command") : undefined,
      cwd: asString(body.cwd) ?? undefined,
      environment: type === "local" ? readEnvMap(body.environment, "environment") : undefined,
      url: type === "remote" ? asString(body.url) ?? undefined : undefined,
      headers: type === "remote" ? readEnvMap(body.headers, "headers") : undefined,
      oauth: type === "remote" ? oauth : undefined,
      identity: type === "remote" ? (asString(body.identity) ?? undefined) : undefined,
      disabled: body.disabled === undefined ? (existing?.disabled ?? true) : asBoolean(body.disabled) ?? true,
      codemode: asBoolean(body.codemode) ?? undefined,
      protocol: (asString(body.protocol) as McpProtocol | null) ?? undefined,
      pool: asBoolean(body.pool) ?? undefined,
      timeout: readTimeout(body.timeout),
      notes: notes ?? existing?.notes,
      builtin: existing?.builtin ?? false,
      placeholder: existing?.placeholder ?? false,
      last_test: existing?.last_test ?? null,
      // Editing a foreign entry in the UI explicitly adopts it as app-written.
      foreign: false,
    };
    if (type === "local" && (!entry.command || entry.command.length === 0)) {
      throw new ApiError("validation_failed", "a local server needs a command array");
    }
    if (type === "remote" && !entry.url) {
      throw new ApiError("validation_failed", "a remote server needs a url");
    }
    if (type === "remote" && entry.identity !== undefined && !/^[A-Za-z0-9._-]{1,128}$/.test(entry.identity)) {
      throw new ApiError("validation_failed", "identity must be a short identifier");
    }
    if (entry.protocol && !PROTOCOLS.includes(entry.protocol)) {
      throw new ApiError("validation_failed", `protocol must be one of ${PROTOCOLS.join(", ")}`);
    }
    const stored: McpServerEntry = { ...entry };
    if (stored.foreign === false) delete stored.foreign;
    if (index >= 0) {
      // Replacing a server type drops fields that belong to the other type.
      const merged: McpServerEntry = { ...existing, ...stored };
      if (type === "local") {
        delete merged.url; delete merged.headers; delete merged.oauth; delete merged.identity;
      } else {
        delete merged.command; delete merged.cwd; delete merged.environment;
      }
      state.servers[index] = merged;
    } else {
      state.servers.push(stored);
    }
    await this.write(state);
    return index >= 0 ? state.servers[index] : stored;
  }

  async removeServer(name: string): Promise<void> {
    const state = await this.read();
    state.servers = state.servers.filter((s) => s.name !== name);
    await this.write(state);
  }

  validatePermissions(rules: unknown): PermissionRule[] {
    if (!Array.isArray(rules)) throw new ApiError("bad_request", "permissions must be an array");
    const list = rules;
    const parsed: PermissionRule[] = [];
    for (const raw of list) {
      const rule = asRecord(raw);
      if (!rule) throw new ApiError("validation_failed", "each permission rule must be an object");
      const action = asString(rule.action);
      const resource = asString(rule.resource);
      const effect = asString(rule.effect);
      if (!action || !resource || !effect) throw new ApiError("validation_failed", "action, resource and effect are required");
      if (!PERMISSION_EFFECTS.includes(effect as (typeof PERMISSION_EFFECTS)[number])) {
        throw new ApiError("validation_failed", `effect must be one of ${PERMISSION_EFFECTS.join(", ")}`);
      }
      if (["bash", "task", "permission"].includes(action)) {
        throw new ApiError("validation_failed", `${action} is a V1 permission name and is not accepted`);
      }
      if (["doom_loop", "lsp"].includes(action)) {
        throw new ApiError("validation_failed", `${action} is not a V2 permission action`);
      }
      parsed.push({ action, resource, effect: effect as PermissionRule["effect"] });
    }
    return parsed;
  }

  async setPermissions(rules: unknown): Promise<PermissionRule[]> {
    const parsed = this.validatePermissions(rules);
    const state = await this.read();
    state.permissions = parsed;
    await this.write(state);
    return parsed;
  }
}

function readStringArray(value: unknown, field: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
    throw new ApiError("validation_failed", `${field} must be an array of strings`);
  }
  return value as string[];
}

/** Only `{env:NAME}` references are accepted; literal secrets are refused. */
function readEnvMap(value: unknown, field: string): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  const record = asRecord(value);
  if (!record) throw new ApiError("validation_failed", `${field} must be an object`);
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(record)) {
    if (typeof raw !== "string") throw new ApiError("validation_failed", `${field}.${key} must be a string`);
    if (!/^\{env:[A-Za-z_][A-Za-z0-9_]*\}$/.test(raw)) {
      throw new ApiError("validation_failed", `${field}.${key} must be a {env:NAME} reference, not a literal value`);
    }
    out[key] = raw;
  }
  return out;
}

function readTimeout(value: unknown): McpServerEntry["timeout"] {
  const record = asRecord(value);
  if (!record) return undefined;
  const out: { startup?: number; catalog?: number; execution?: number } = {};
  for (const key of ["startup", "catalog", "execution"] as const) {
    const n = record[key];
    if (typeof n === "number" && Number.isInteger(n) && n > 0) out[key] = n;
  }
  return Object.keys(out).length ? out : undefined;
}

async function readArray<T>(file: string): Promise<T[]> {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export interface ExportInput {
  target: ExportTarget;
  state: RegistryState;
  acknowledgeGlobal: boolean;
  expectedSha256: string | null | undefined;
}

export function serverToExport(entry: McpServerEntry): Record<string, unknown> {
  const base: Record<string, unknown> = {
    type: entry.type,
    disabled: entry.disabled === true,
  };
  if (entry.type === "local") {
    if (entry.command) base.command = entry.command;
    if (entry.cwd) base.cwd = entry.cwd;
    if (entry.environment) base.environment = entry.environment;
  } else {
    if (entry.url) base.url = entry.url;
    if (entry.headers) base.headers = entry.headers;
    if (entry.oauth !== undefined) base.oauth = entry.oauth;
    if (entry.identity) base.identity = entry.identity;
  }
  if (entry.codemode !== undefined) base.codemode = entry.codemode;
  if (entry.timeout) base.timeout = entry.timeout;
  if (entry.protocol) base.protocol = entry.protocol;
  if (entry.pool !== undefined) base.pool = entry.pool;
  const allowed = entry.type === "local" ? LOCAL_EXPORT_KEYS : REMOTE_EXPORT_KEYS;
  const out: Record<string, unknown> = {};
  for (const key of allowed) if (key in base) out[key] = base[key];
  return out;
}

export function buildExportDocument(state: RegistryState): Record<string, unknown> {
  const servers: Record<string, unknown> = {};
  for (const entry of state.servers) {
    if (entry.foreign) continue;
    servers[entry.name] = serverToExport(entry);
  }
  const permissions = state.permissions
    .filter((rule) => !rule.foreign)
    .map((rule) => ({ action: rule.action, resource: rule.resource, effect: rule.effect }));
  const skills = state.skills.filter((skill) => !skill.foreign && skill.enabled).map((skill) => skill.location);
  return { mcp: { servers }, permissions, skills };
}

export interface MergeOptions {
  removeServers?: string[];
  removePermissions?: string[];
  removeSkills?: string[];
}

export interface MergeResult {
  text: string;
  errors: ParseError[];
  warnings: string[];
}

function normalizeExistingSkills(value: unknown): { ok: true; items: unknown[]; converted: boolean } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, items: [], converted: false };
  if (Array.isArray(value)) return { ok: true, items: value, converted: false };
  const record = asRecord(value);
  if (record) {
    const keys = Object.keys(record);
    if (keys.every((key) => key === "paths" || key === "urls")) {
      const paths = record.paths === undefined ? [] : record.paths;
      const urls = record.urls === undefined ? [] : record.urls;
      if (
        Array.isArray(paths) && Array.isArray(urls) &&
        paths.every((item) => typeof item === "string") &&
        urls.every((item) => typeof item === "string")
      ) {
        return { ok: true, items: [...paths, ...urls], converted: true };
      }
    }
  }
  return { ok: false };
}

/** Existing target values that look like literal credentials instead of {env:NAME}. */
function hasRawSecret(parsed: unknown): boolean {
  const record = asRecord(parsed);
  const servers = asRecord(asRecord(record?.mcp)?.servers);
  if (!servers) return false;
  for (const raw of Object.values(servers)) {
    const entry = asRecord(raw);
    if (!entry) continue;
    for (const field of ["environment", "headers"] as const) {
      const map = asRecord(entry[field]);
      if (!map) continue;
      for (const value of Object.values(map)) {
        if (typeof value === "string" && !/^\{env:[A-Za-z_][A-Za-z0-9_]*\}$/.test(value)) return true;
      }
    }
  }
  return false;
}

/** Merge the exported document into existing JSONC, preserving comments. */
export function mergeJsonc(existing: string, doc: Record<string, unknown>, options: MergeOptions = {}): MergeResult {
  const errors: ParseError[] = [];
  const parsed = parseJsonc(existing, errors, { allowEmptyContent: true, allowTrailingComma: true, disallowComments: false });
  if (errors.length) return { text: existing, errors, warnings: [] };
  if (parsed !== undefined && !asRecord(parsed)) throw new ApiError("export_blocked", "the target must be a JSONC object", { block_reason: "unparsable_target" });
  let text = existing.trim() ? existing : "{}\n";
  const warnings: string[] = [];
  const formattingOptions = { insertSpaces: true, tabSize: 2 };
  const parsedObj = asRecord(parsed) ?? {};
  const existingServers = asRecord(asRecord(parsedObj.mcp)?.servers) ?? {};
  const docServers = (doc.mcp as { servers: Record<string, unknown> }).servers;
  const addServers = Object.keys(docServers);
  const removeServers = new Set(options.removeServers ?? []);
  // Remove app-written servers that the user deleted from the registry, but never foreign ones.
  for (const name of removeServers) {
    if (name in docServers) continue;
    if (!(name in existingServers)) continue;
    text = applyEdits(text, modify(text, ["mcp", "servers", name], undefined, { formattingOptions }));
  }
  for (const name of addServers) {
    const server = docServers[name];
    const before = existingServers[name];
    if (before !== undefined) {
      warnings.push(`server ${name}: the server object is replaced wholesale; every required field must be repeated`);
      const beforeTimeout = asRecord(asRecord(before)?.timeout);
      const afterTimeout = asRecord(asRecord(server)?.timeout);
      if (
        typeof beforeTimeout?.execution === "number" &&
        typeof afterTimeout?.execution === "number" &&
        afterTimeout.execution < beforeTimeout.execution
      ) {
        warnings.push(`server ${name}: execution timeout lowered from ${beforeTimeout.execution}ms to ${afterTimeout.execution}ms`);
      }
    }
    text = applyEdits(text, modify(text, ["mcp", "servers", name], server, { formattingOptions }));
  }
  for (const key of ["permissions", "skills"] as const) {
    const additions = doc[key] as unknown[];
    const removals = new Set((key === "permissions" ? options.removePermissions : options.removeSkills) ?? []);
    const rawPrevious = parsedObj[key];
    let previous: unknown[];
    if (key === "skills") {
      const normalized = normalizeExistingSkills(rawPrevious);
      if (!normalized.ok) {
        throw new ApiError("export_blocked", "the deprecated skills form cannot be converted losslessly", {
          block_reason: "skills_form_unconvertible",
        });
      }
      previous = normalized.items;
      if (normalized.converted) {
        warnings.push("deprecated skills object form converted to the array form");
        text = applyEdits(text, modify(text, ["skills"], previous, { formattingOptions }));
      }
    } else if (rawPrevious === undefined || rawPrevious === null) {
      previous = [];
    } else if (Array.isArray(rawPrevious)) {
      previous = rawPrevious;
    } else {
      throw new ApiError("export_blocked", "existing permissions must be an array", { block_reason: "unparsable_target" });
    }
    if (rawPrevious === undefined && additions.length > 0 && removals.size === 0) {
      text = applyEdits(text, modify(text, [key], additions, { formattingOptions }));
      continue;
    }
    if (additions.length === 0 && removals.size === 0) continue;
    const known = new Set(previous.map((item) => JSON.stringify(item)));
    for (const value of additions) {
      const signature = JSON.stringify(value);
      if (known.has(signature)) continue;
      text = applyEdits(text, modify(text, [key, -1], value, { formattingOptions, isArrayInsertion: true }));
      known.add(signature);
    }
    const removalIndices: number[] = [];
    previous.forEach((item, index) => {
      if (removals.has(JSON.stringify(item))) removalIndices.push(index);
    });
    for (const index of removalIndices.sort((a, b) => b - a)) {
      text = applyEdits(text, modify(text, [key, index], undefined, { formattingOptions }));
    }
  }
  return { text, errors, warnings };
}

export function sha256Of(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** Unified-style text diff with file and hunk headers. */
export function diffLines(before: string, after: string): string {
  if (before === after) return "";
  const a = before.split("\n");
  const b = after.split("\n");
  const lines: string[] = ["--- a/opencode.jsonc", "+++ b/opencode.jsonc", `@@ -1,${a.length} +1,${b.length} @@`];
  // LCS diff for reasonably sized configs; fall back to a positional diff otherwise.
  if (a.length * b.length <= 2_000_000) {
    const dp: Uint32Array[] = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i -= 1) {
      for (let j = b.length - 1; j >= 0; j -= 1) {
        dp[i]![j] = a[i] === b[j] ? (dp[i + 1]![j + 1]! + 1) : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { lines.push(` ${a[i]}`); i += 1; j += 1; }
      else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) { lines.push(`-${a[i]}`); i += 1; }
      else { lines.push(`+${b[j]}`); j += 1; }
    }
    while (i < a.length) { lines.push(`-${a[i]}`); i += 1; }
    while (j < b.length) { lines.push(`+${b[j]}`); j += 1; }
  } else {
    const max = Math.max(a.length, b.length);
    for (let i = 0; i < max; i += 1) {
      if (a[i] === b[i]) { if (a[i] !== undefined) lines.push(` ${a[i]}`); continue; }
      if (a[i] !== undefined) lines.push(`-${a[i]}`);
      if (b[i] !== undefined) lines.push(`+${b[i]}`);
    }
  }
  return lines.join("\n");
}

export interface ExportResult {
  diff: ExportDiff;
  target_text: string;
  expected_sha256: string | null;
  state_updated: boolean;
}

/** Import existing target entries as foreign registry entries (never overwritten). */
function importForeign(state: RegistryState, parsed: unknown): void {
  const record = asRecord(parsed);
  if (!record) return;
  const servers = asRecord(asRecord(record.mcp)?.servers);
  if (servers) {
    for (const [name, raw] of Object.entries(servers)) {
      if (state.servers.some((entry) => entry.name === name)) continue;
      const obj = asRecord(raw);
      if (!obj) continue;
      const type: McpServerEntry["type"] = obj.type === "remote" ? "remote" : "local";
      const entry: McpServerEntry = {
        id: `srv_${name.replace(/[^a-z0-9-]/gi, "-").toLowerCase()}`,
        name,
        type,
        disabled: obj.disabled === true,
        builtin: false,
        placeholder: false,
        foreign: true,
        notes: ["Imported from the existing OpenCode configuration."],
      };
      if (type === "local") {
        if (Array.isArray(obj.command) && obj.command.every((v) => typeof v === "string")) entry.command = obj.command;
        if (typeof obj.cwd === "string") entry.cwd = obj.cwd;
        if (asRecord(obj.environment)) entry.environment = obj.environment as Record<string, string>;
      } else {
        if (typeof obj.url === "string") entry.url = obj.url;
        if (asRecord(obj.headers)) entry.headers = obj.headers as Record<string, string>;
        if (typeof obj.identity === "string") entry.identity = obj.identity;
        if (obj.oauth === false || asRecord(obj.oauth)) entry.oauth = obj.oauth as boolean | Record<string, unknown>;
      }
      if (obj.codemode === true || obj.codemode === false) entry.codemode = obj.codemode;
      if (typeof obj.protocol === "string" && PROTOCOLS.includes(obj.protocol as McpProtocol)) entry.protocol = obj.protocol as McpProtocol;
      if (obj.pool === true || obj.pool === false) entry.pool = obj.pool;
      const timeout = asRecord(obj.timeout);
      if (timeout) {
        const parsedTimeout: NonNullable<McpServerEntry["timeout"]> = {};
        for (const key of ["startup", "catalog", "execution"] as const) {
          if (typeof timeout[key] === "number") parsedTimeout[key] = timeout[key] as number;
        }
        if (Object.keys(parsedTimeout).length) entry.timeout = parsedTimeout;
      }
      state.servers.push(entry);
    }
  }
  if (Array.isArray(record.permissions)) {
    for (const raw of record.permissions) {
      const rule = asRecord(raw);
      if (!rule) continue;
      const action = asString(rule.action);
      const resource = asString(rule.resource);
      const effect = asString(rule.effect);
      if (!action || resource === null || !effect || !PERMISSION_EFFECTS.includes(effect)) continue;
      if (state.permissions.some((p) => p.action === action && p.resource === resource && p.effect === effect)) continue;
      state.permissions.push({ action, resource, effect: effect as PermissionRule["effect"], foreign: true });
    }
  }
  const skills = normalizeExistingSkills(record.skills);
  if (skills.ok) {
    for (const item of skills.items) {
      if (typeof item !== "string") continue;
      if (state.skills.some((skill) => skill.location === item)) continue;
      state.skills.push({
        skill_id: `skl_imported_${createHash("sha256").update(item).digest("hex").slice(0, 12)}`,
        name: path.basename(item) || item,
        description: "Imported from the existing OpenCode configuration.",
        location: item,
        source: /^https?:\/\//i.test(item) ? "url" : "path",
        tags: [],
        enabled: true,
        foreign: true,
      });
    }
  }
}

/** Update per-target export state after a successful apply. */
export function recordExportState(state: RegistryState, targetKind: string): void {
  const doc = buildExportDocument(state);
  const servers = (doc.mcp as { servers: Record<string, unknown> }).servers;
  const serverHashes: Record<string, string> = {};
  for (const [name, value] of Object.entries(servers)) serverHashes[name] = sha256Of(JSON.stringify(value));
  const permissions = (doc.permissions as unknown[]).map((rule) => JSON.stringify(rule));
  const skills = (doc.skills as unknown[]).map((location) => JSON.stringify(location));
  state.exports[targetKind] = { servers: serverHashes, permissions, skills, imported: true };
  state.imported = true;
  const union = new Set<string>();
  for (const entry of Object.values(state.exports)) for (const name of Object.keys(entry.servers)) union.add(name);
  state.written = [...union];
}

export async function prepareExport(input: ExportInput): Promise<ExportResult> {
  const { target, state } = input;
  if (target.blocked) {
    throw new ApiError("export_blocked", target.block_reason ?? "the export target is blocked", {
      block_reason: target.block_reason ?? "target_not_writable",
    });
  }
  if (!target.writable) {
    throw new ApiError("export_blocked", "the export target is not writable", { block_reason: "target_not_writable" });
  }
  let existing = "";
  let exists = false;
  try {
    existing = await readFile(target.path, "utf8");
    exists = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new ApiError("export_blocked", "the target could not be read", { block_reason: "target_not_writable" });
    }
  }
  const currentSha = exists ? sha256Of(existing) : null;
  if (input.expectedSha256 !== undefined) {
    const expected = input.expectedSha256 === "" ? null : input.expectedSha256;
    if (expected === null) {
      if (exists) {
        throw new ApiError("export_blocked", "the target now exists; expected it to still be absent", {
          block_reason: "sha_mismatch",
          expected: null,
          actual: currentSha,
        });
      }
    } else if (!exists || currentSha !== expected) {
      throw new ApiError("export_blocked", "the target changed since the preview", {
        block_reason: "sha_mismatch",
        expected,
        actual: currentSha,
      });
    }
  }
  const parseErrors: ParseError[] = [];
  const parsed = parseJsonc(existing, parseErrors, { allowEmptyContent: true, allowTrailingComma: true, disallowComments: false });
  if (exists && parseErrors.length > 0) {
    throw new ApiError("export_blocked", "the target file is not valid JSONC", { block_reason: "unparsable_target" });
  }
  if (exists && parsed !== undefined && !asRecord(parsed)) {
    throw new ApiError("export_blocked", "the target must be a JSONC object", { block_reason: "unparsable_target" });
  }
  if (exists && hasRawSecret(parsed)) {
    throw new ApiError("export_blocked", "an imported server contains a literal credential instead of {env:NAME}", {
      block_reason: "raw_secret_detected",
    });
  }
  let stateUpdated = false;
  // Foreign import happens once per target ("first preview against a target"), not once
  // globally: a project preview must not suppress the first import from the global file.
  const targetImported = state.exports[target.kind]?.imported === true;
  if (!targetImported) {
    if (exists) importForeign(state, parsed);
    const prior = state.exports[target.kind];
    state.exports[target.kind] = {
      servers: prior?.servers ?? {},
      permissions: prior?.permissions ?? [],
      skills: prior?.skills ?? [],
      imported: true,
    };
    state.imported = true;
    stateUpdated = true;
  }
  const doc = buildExportDocument(state);
  const previous = state.exports[target.kind];
  const currentServerNames = new Set(Object.keys((doc.mcp as { servers: Record<string, unknown> }).servers));
  const replacedAppWritten = [...currentServerNames].some(
    (name) => Object.prototype.hasOwnProperty.call(previous?.servers ?? {}, name) && state.servers.some((s) => s.name === name && !s.foreign),
  );
  const currentPerms = new Set((doc.permissions as unknown[]).map((rule) => JSON.stringify(rule)));
  const currentSkills = new Set((doc.skills as unknown[]).map((location) => JSON.stringify(location)));
  const removeServers = Object.keys(previous?.servers ?? {}).filter((name) => !currentServerNames.has(name));
  const removePermissions = (previous?.permissions ?? []).filter((sig) => !currentPerms.has(sig));
  const removeSkills = (previous?.skills ?? []).filter((sig) => !currentSkills.has(sig));
  const merged = mergeJsonc(existing, doc, { removeServers, removePermissions, removeSkills });
  if (merged.errors.length) {
    throw new ApiError("export_blocked", "the target file is not valid JSONC", { block_reason: "unparsable_target" });
  }
  const warnings = [...merged.warnings];
  if (!exists) warnings.push("the target file does not exist yet and will be created");
  if (merged.text === existing) warnings.push("nothing would change");
  const diff: ExportDiff = {
    target: { ...target, exists, blocked: false, block_reason: null },
    before_jsonc: existing,
    after_jsonc: merged.text,
    diff: diffLines(existing, merged.text),
    warnings,
    blocked: false,
    block_reason: null,
    requires_confirmation: target.kind === "global" || replacedAppWritten,
  };
  return { diff, target_text: merged.text, expected_sha256: currentSha, state_updated: stateUpdated };
}

export interface ApplyResult {
  written_path: string | null;
  backup_path: string | null;
  sha256: string | null;
  applied_ops: string[];
  target_kind: string;
}

export async function applyExport(input: ExportInput, backupDir: string): Promise<ApplyResult> {
  const { target } = input;
  if (target.kind === "global" && !input.acknowledgeGlobal) {
    throw new ApiError("export_blocked", "writing the global OpenCode configuration needs an explicit acknowledgement", {
      block_reason: "global_ack_missing",
    });
  }
  const prepared = await prepareExport(input);
  if (prepared.diff.after_jsonc === prepared.diff.before_jsonc) {
    return { written_path: null, backup_path: null, sha256: null, applied_ops: [], target_kind: target.kind };
  }
  let backup: string | null = null;
  if (prepared.diff.target.exists) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    backup = path.join(backupDir, `${stamp}-${path.basename(target.path)}`);
    await writeFileAtomic(backup, await readFile(target.path, "utf8"), 0o600);
  }
  await writeFileAtomic(target.path, prepared.target_text, 0o600);
  return {
    written_path: target.path,
    backup_path: backup,
    sha256: sha256Of(prepared.target_text),
    applied_ops: ["write"],
    target_kind: target.kind,
  };
}
