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
import { copyFile } from "node:fs/promises";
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

export interface RegistryState {
  servers: McpServerEntry[];
  skills: Skill[];
  tools: ToolEntry[];
  permissions: PermissionRule[];
  /** names this app wrote to the target, so foreign entries survive */
  written: string[];
  imported: boolean;
}

export const EMPTY_STATE: RegistryState = {
  servers: [],
  skills: [],
  tools: [],
  permissions: [],
  written: [],
  imported: false,
};

export class McpRegistry {
  constructor(private readonly files: RegistryFiles) {}

  async read(): Promise<RegistryState> {
    const state: RegistryState = { ...EMPTY_STATE, servers: [], skills: [], tools: [], permissions: [], written: [] };
    state.servers = (await readArray<McpServerEntry>(this.files.servers)).map((s) => ({ ...s }));
    state.skills = await readArray<Skill>(this.files.skills);
    state.tools = await readArray<ToolEntry>(this.files.tools);
    state.permissions = await readArray<PermissionRule>(this.files.permissions);
    state.written = await readArray<string>(this.files.written);
    return state;
  }

  async write(state: RegistryState): Promise<void> {
    await writeFile(this.files.servers, `${JSON.stringify(state.servers, null, 2)}\n`, "utf8");
    await writeFile(this.files.skills, `${JSON.stringify(state.skills, null, 2)}\n`, "utf8");
    await writeFile(this.files.tools, `${JSON.stringify(state.tools, null, 2)}\n`, "utf8");
    await writeFile(this.files.permissions, `${JSON.stringify(state.permissions, null, 2)}\n`, "utf8");
    await writeFile(this.files.written, `${JSON.stringify(state.written, null, 2)}\n`, "utf8");
  }

  /** Add or update a server; literal credentials are refused. */
  async upsertServer(input: unknown): Promise<McpServerEntry> {
    const body = asRecord(input);
    if (!body) throw new ApiError("bad_request", "body must be an object");
    const name = asString(body.name);
    if (!name) throw new ApiError("validation_failed", "name is required");
    const type = asString(body.type);
    if (type !== "local" && type !== "remote") throw new ApiError("validation_failed", "type must be local or remote");
    const entry: McpServerEntry = {
      id: asString(body.id) ?? `srv_${name.replace(/[^a-z0-9-]/gi, "-").toLowerCase()}`,
      name,
      type,
      command: type === "local" ? readStringArray(body.command, "command") : undefined,
      cwd: asString(body.cwd) ?? undefined,
      environment: type === "local" ? readEnvMap(body.environment, "environment") : undefined,
      url: type === "remote" ? asString(body.url) ?? undefined : undefined,
      headers: type === "remote" ? readEnvMap(body.headers, "headers") : undefined,
      oauth: type === "remote" ? (body.oauth === false ? false : undefined) : undefined,
      disabled: body.disabled === undefined ? true : asBoolean(body.disabled) ?? true,
      codemode: asBoolean(body.codemode) ?? undefined,
      protocol: (asString(body.protocol) as McpProtocol | null) ?? undefined,
      pool: asBoolean(body.pool) ?? undefined,
      timeout: readTimeout(body.timeout),
      notes: asString(body.notes) ? [asString(body.notes) as string] : undefined,
      builtin: false,
      placeholder: false,
    };
    if (type === "local" && (!entry.command || entry.command.length === 0)) {
      throw new ApiError("validation_failed", "a local server needs a command array");
    }
    if (type === "remote" && !entry.url) {
      throw new ApiError("validation_failed", "a remote server needs a url");
    }
    if (entry.protocol && !PROTOCOLS.includes(entry.protocol)) {
      throw new ApiError("validation_failed", `protocol must be one of ${PROTOCOLS.join(", ")}`);
    }
    const state = await this.read();
    const index = state.servers.findIndex((s) => s.name === name);
    if (index >= 0) state.servers[index] = { ...state.servers[index], ...entry };
    else state.servers.push(entry);
    await this.write(state);
    return entry;
  }

  async removeServer(name: string): Promise<void> {
    const state = await this.read();
    state.servers = state.servers.filter((s) => s.name !== name);
    await this.write(state);
  }

  async setPermissions(rules: unknown): Promise<PermissionRule[]> {
    const list = Array.isArray(rules) ? rules : [];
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
  for (const entry of state.servers) servers[entry.name] = serverToExport(entry);
  return {
    mcp: { servers },
    permissions: state.permissions,
    skills: state.skills.map((s) => s.location),
  };
}

/** Merge the exported document into existing JSONC, preserving comments. */
export function mergeJsonc(existing: string, doc: Record<string, unknown>): { text: string; errors: ParseError[] } {
  const errors: ParseError[] = [];
  const parsed = parseJsonc(existing, errors, { allowEmptyContent: true, allowTrailingComma: true, disallowComments: false });
  if (errors.length) return { text: existing, errors };
  if (parsed !== undefined && !asRecord(parsed)) throw new ApiError("export_blocked", "the target must be a JSONC object");
  let text = existing.trim() ? existing : "{}\n";
  const formattingOptions = { insertSpaces: true, tabSize: 2 };
  for (const [name, server] of Object.entries((doc.mcp as { servers: Record<string, unknown> }).servers)) {
    text = applyEdits(text, modify(text, ["mcp", "servers", name], server, { formattingOptions }));
  }
  for (const key of ["permissions", "skills"] as const) {
    const additions = doc[key] as unknown[];
    const previous = asRecord(parsed)?.[key];
    if (!additions.length) continue;
    if (previous === undefined) {
      text = applyEdits(text, modify(text, [key], additions, { formattingOptions }));
      continue;
    }
    if (!Array.isArray(previous)) throw new ApiError("export_blocked", `existing ${key} must be an array`);
    const known = new Set(previous.map((item) => JSON.stringify(item)));
    for (const value of additions) {
      const signature = JSON.stringify(value);
      if (known.has(signature)) continue;
      text = applyEdits(text, modify(text, [key, -1], value, { formattingOptions, isArrayInsertion: true }));
      known.add(signature);
    }
  }
  return { text, errors };
}

export function sha256Of(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function diffLines(before: string, after: string): string {
  const a = before.split("\n");
  const b = after.split("\n");
  const lines: string[] = [];
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i += 1) {
    if (a[i] === b[i]) continue;
    if (a[i] !== undefined) lines.push(`-${a[i]}`);
    if (b[i] !== undefined) lines.push(`+${b[i]}`);
  }
  return lines.join("\n");
}

export interface ExportResult {
  diff: ExportDiff;
  target_text: string;
}

export async function prepareExport(input: ExportInput): Promise<ExportResult> {
  const { target, state } = input;
  let existing = "";
  let exists = false;
  try {
    existing = await readFile(target.path, "utf8");
    exists = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new ApiError("export_blocked", "the target could not be read", { block_reason: "unreadable_target" });
    }
  }
  const currentSha = sha256Of(existing);
  if (input.expectedSha256 !== undefined && input.expectedSha256 !== null && currentSha !== input.expectedSha256) {
    throw new ApiError("export_blocked", "the target changed since the preview", {
      block_reason: "sha_mismatch",
      expected: input.expectedSha256,
      actual: currentSha,
    });
  }
  if (target.kind === "global" && !input.acknowledgeGlobal) {
    throw new ApiError("export_blocked", "writing the global OpenCode configuration needs an explicit acknowledgement", {
      block_reason: "global_ack_missing",
    });
  }
  const doc = buildExportDocument(state);
  const merged = mergeJsonc(existing, doc);
  if (merged.errors.length) {
    throw new ApiError("export_blocked", "the target file is not valid JSONC", { block_reason: "unparsable_target" });
  }
  const warnings: string[] = [];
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
    requires_confirmation: true,
  };
  return { diff, target_text: merged.text };
}

export async function applyExport(input: ExportInput, backupDir: string): Promise<{ file: string; backup: string | null }> {
  const prepared = await prepareExport(input);
  const { target } = input;
  let backup: string | null = null;
  if (prepared.diff.target.exists) {
    backup = path.join(backupDir, `opencode-${Date.now()}.jsonc`);
    await copyFile(target.path, backup);
  }
  await writeFileAtomic(target.path, prepared.target_text, 0o600);
  return { file: target.path, backup };
}
