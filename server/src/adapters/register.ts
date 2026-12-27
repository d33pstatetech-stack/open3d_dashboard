/**
 * `+ Add Tool` registration contract (specs/01-architecture.md section 6.5).
 * All eight validation steps; violations are returned as
 * `422 validation_failed` / `422 invalid_capabilities` with `details.violations`.
 */
import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { CapabilitiesDocument, ImageRouteSpec, McpServerEntry, OutputRoot, PreviewKind } from "../contract.js";
import { assertCapabilitiesShape } from "../capabilities/shape.js";
import type { DataPaths } from "../config/data.js";
import type { ServerEnv } from "../config/env.js";
import type { RootsStore } from "../files/roots.js";
import { ApiError } from "../http/errors.js";
import type { Logger } from "../logging/logger.js";
import { assertEnvNamesAllowed, assertInjectAllowed } from "../security/child.js";
import { isProtectedPath } from "../security/protected.js";
import { fetchGuarded } from "../security/ssrf.js";
import { ensureDir, pathExists, writeFileAtomic } from "../util/fsx.js";
import type { ToolManifest } from "./types.js";

export interface RegisterContext {
  env: ServerEnv;
  paths: DataPaths;
  roots: RootsStore;
  knownIds: Set<string>;
  logger: Logger;
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,31}$/;
const RESERVED_IDS = new Set([
  "api",
  "tools",
  "files",
  "jobs",
  "images",
  "llm",
  "system1",
  "mcp",
  "settings",
  "secrets",
  "health",
  "meta",
  "diagnostics",
  "opencode",
]);

const KNOWN_PREVIEW: PreviewKind[] = ["glb", "obj", "stl", "png", "gif", "html", "json", "geo", "rhai"];
const KNOWN_ROUTE_IDS = ["A", "B", "C"];

/** Health argv elements may only use flags the adapter declares, plus verified CLI flags. */
const VERIFIED_HEALTH_FLAGS = new Set(["--version", "-V", "--help", "-h"]);

function violation(paramId: string, code: string, message: string): { param_id: string; code: string; message: string } {
  return { param_id: paramId, code, message };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function declaredFlagSet(document: unknown): Set<string> {
  const flags = new Set<string>(VERIFIED_HEALTH_FLAGS);
  const commands = asRecord(document)?.commands;
  if (Array.isArray(commands)) {
    for (const command of commands) {
      const parameters = asRecord(command)?.parameters;
      if (!Array.isArray(parameters)) continue;
      for (const parameter of parameters) {
        const flag = asRecord(parameter)?.flag_or_var;
        if (typeof flag === "string" && flag.startsWith("-")) flags.add(flag);
      }
    }
  }
  return flags;
}

async function loadCapabilitiesDocument(
  input: unknown,
  ctx: RegisterContext,
  violations: Array<{ param_id: string; code: string; message: string }>,
): Promise<{ value: ToolManifest["capabilities"]; document: unknown }> {
  const record = asRecord(input);
  if (record === null) {
    violations.push(violation("capabilities", "required", "capabilities must be an object"));
    return { value: null, document: null };
  }
  const kind = record.kind;
  if (kind === "file") {
    if (typeof record.path !== "string" || record.path.trim() === "") {
      violations.push(violation("capabilities.path", "required", "capabilities.path must be a non-empty string"));
      return { value: null, document: null };
    }
    const absolute = isAbsolute(record.path) ? record.path : join(ctx.env.projectRoot, record.path);
    if (!(await pathExists(absolute))) {
      violations.push(violation("capabilities.path", "not_found", "capabilities file does not exist"));
      return { value: null, document: null };
    }
    try {
      const text = await readFile(absolute, "utf8");
      return { value: { kind: "file", path: record.path }, document: JSON.parse(text) as unknown };
    } catch {
      violations.push(violation("capabilities.path", "unreadable_json", "capabilities file is not readable JSON"));
      return { value: null, document: null };
    }
  }
  if (kind === "inline") {
    return { value: { kind: "inline", json: record.json }, document: record.json };
  }
  if (kind === "url") {
    if (typeof record.url !== "string" || !record.url.startsWith("https://")) {
      violations.push(violation("capabilities.url", "not_https", "capabilities url must be an https:// url"));
      return { value: null, document: null };
    }
    try {
      const result = await fetchGuarded(record.url, {
        timeoutMs: 10_000,
        maxBytes: 16 * 1024 * 1024,
        allowedContentTypes: null,
      });
      const text = Buffer.from(result.body).toString("utf8");
      if (typeof record.sha256 === "string" && record.sha256 !== "") {
        const sha = createHash("sha256").update(result.body).digest("hex");
        if (sha !== record.sha256) {
          violations.push(violation("capabilities.sha256", "sha_mismatch", "fetched document does not match the pinned sha256"));
          return { value: null, document: null };
        }
      }
      const document = JSON.parse(text) as unknown;
      await ensureDir(ctx.paths.cacheCapabilities);
      const cachePath = join(ctx.paths.cacheCapabilities, `${createHash("sha256").update(record.url).digest("hex")}.json`);
      await writeFileAtomic(cachePath, text);
      ctx.logger.info("capabilities document cached", { source: "url" });
      return {
        value: typeof record.sha256 === "string" ? { kind: "url", url: record.url, sha256: record.sha256 } : { kind: "url", url: record.url },
        document,
      };
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "fetch_failed";
      violations.push(violation("capabilities.url", code, "capabilities url could not be fetched"));
      return { value: null, document: null };
    }
  }
  violations.push(violation("capabilities.kind", "not_in_enum", "capabilities.kind must be file | url | inline"));
  return { value: null, document: null };
}

export async function validateManifest(input: unknown, ctx: RegisterContext): Promise<ToolManifest> {
  const record = asRecord(input);
  if (record === null) throw new ApiError("bad_request", "manifest must be an object");

  const violations: Array<{ param_id: string; code: string; message: string }> = [];
  const requiredFields = [
    "id",
    "displayName",
    "capabilities",
    "binary",
    "health",
    "outputRoots",
    "preview",
    "imageRoutes",
    "mcp",
    "timeouts",
    "env",
  ];
  for (const field of requiredFields) {
    if (!(field in record)) violations.push(violation(field, "required", `${field} is required`));
  }
  if ("mcp" in record && record.mcp !== null && asRecord(record.mcp) === null) {
    violations.push(violation("mcp", "wrong_type", "mcp must be an object or null"));
  }

  // Step 1: id
  const id = record.id;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) {
    violations.push(violation("id", "bad_id", "id must match ^[a-z0-9][a-z0-9-]{1,31}$"));
  } else if (RESERVED_IDS.has(id)) {
    violations.push(violation("id", "reserved", "id is reserved"));
  } else if (ctx.knownIds.has(id)) {
    throw new ApiError("conflict", "adapter id already exists", { tool_id: id });
  }

  const displayName = typeof record.displayName === "string" && record.displayName.trim() !== "" ? record.displayName.trim() : null;
  if (displayName === null) violations.push(violation("displayName", "required", "displayName must be a non-empty string"));

  // Step 2: capabilities
  const capabilitiesResult = await loadCapabilitiesDocument(record.capabilities, ctx, violations);
  let capabilitiesDocument: unknown = capabilitiesResult.document;
  if (capabilitiesResult.value !== null || "capabilities" in record) {
    if (record.capabilities === null) {
      violations.push(violation("capabilities", "required", "a new adapter must provide a capabilities document"));
    } else if (capabilitiesDocument !== null && capabilitiesDocument !== undefined) {
      const shapeViolations = assertCapabilitiesShape(capabilitiesDocument);
      if (shapeViolations.length > 0) {
        throw new ApiError("invalid_capabilities", "capabilities document does not satisfy the frozen shape", {
          violations: shapeViolations.map((message) => ({ param_id: "capabilities", code: "shape", message })),
        });
      }
      const tool = asRecord(capabilitiesDocument)?.tool;
      const toolId = asRecord(tool)?.id;
      const coreAcceptsImage = asRecord(tool)?.core_accepts_image_input;
      if (toolId === "geomeshy" && coreAcceptsImage !== false) {
        throw new ApiError("invalid_capabilities", "a GeoMeshy schema may never claim core image input", {
          violations: [
            { param_id: "tool.core_accepts_image_input", code: "boundary", message: "core_accepts_image_input must stay false [VF section 6]" },
          ],
        });
      }
    } else if (capabilitiesResult.value === null) {
      capabilitiesDocument = null;
    }
  }

  // Step 3: binary
  const binary = asRecord(record.binary);
  let normalizedBinary: ToolManifest["binary"] = {};
  if (binary === null) {
    violations.push(violation("binary", "required", "binary must be an object"));
  } else {
    const hasName = typeof binary.name === "string" && binary.name.trim() !== "";
    const hasPath = typeof binary.path === "string" && binary.path.trim() !== "";
    if (hasName === hasPath) {
      violations.push(violation("binary", "exactly_one", "binary needs exactly one of name or path"));
    }
    if (hasPath && !isAbsolute(String(binary.path))) {
      violations.push(violation("binary.path", "not_absolute", "binary.path must be absolute"));
    }
    if (hasPath && !(await pathExists(String(binary.path)))) {
      violations.push(violation("binary.path", "not_found", "binary.path does not exist"));
    }
    const argsPrefix = binary.argsPrefix;
    if (argsPrefix !== undefined && (!Array.isArray(argsPrefix) || argsPrefix.some((entry) => typeof entry !== "string"))) {
      violations.push(violation("binary.argsPrefix", "wrong_type", "binary.argsPrefix must be an array of strings"));
    }
    const versionArgv = binary.versionArgv;
    if (versionArgv !== undefined && (!Array.isArray(versionArgv) || versionArgv.some((entry) => typeof entry !== "string"))) {
      violations.push(violation("binary.versionArgv", "wrong_type", "binary.versionArgv must be an array of strings"));
    }
    normalizedBinary = {
      ...(hasName ? { name: String(binary.name).trim() } : {}),
      ...(hasPath ? { path: String(binary.path) } : {}),
      ...(Array.isArray(argsPrefix) ? { argsPrefix: argsPrefix as string[] } : {}),
      ...(Array.isArray(versionArgv) ? { versionArgv: versionArgv as string[] } : {}),
    };
  }

  // Step 4: health
  const health = asRecord(record.health);
  let normalizedHealth: ToolManifest["health"] = { argv: ["--version"], expectExitCodes: [0], timeoutMs: 15_000 };
  if (health === null) {
    violations.push(violation("health", "required", "health must be an object"));
  } else {
    const argv = health.argv;
    const declared = declaredFlagSet(capabilitiesDocument);
    if (!Array.isArray(argv) || argv.length === 0 || argv.some((entry) => typeof entry !== "string")) {
      violations.push(violation("health.argv", "wrong_type", "health.argv must be a non-empty array of strings"));
    } else {
      for (const element of argv as string[]) {
        if (element.startsWith("-") && !declared.has(element)) {
          violations.push(violation("health.argv", "undeclared_flag", `${element} is not in the adapter's declared flag set`));
        }
      }
    }
    const expect = health.expectExitCodes;
    if (expect !== undefined && (!Array.isArray(expect) || expect.some((code) => typeof code !== "number"))) {
      violations.push(violation("health.expectExitCodes", "wrong_type", "health.expectExitCodes must be an array of numbers"));
    }
    const timeoutMs = health.timeoutMs;
    if (timeoutMs !== undefined && (typeof timeoutMs !== "number" || !Number.isFinite(timeoutMs) || timeoutMs <= 0)) {
      violations.push(violation("health.timeoutMs", "wrong_type", "health.timeoutMs must be a positive number"));
    }
    normalizedHealth = {
      argv: Array.isArray(argv) ? (argv as string[]) : ["--version"],
      expectExitCodes: Array.isArray(expect) ? (expect as number[]) : [0],
      timeoutMs: typeof timeoutMs === "number" ? timeoutMs : 15_000,
      ...(typeof health.versionRegex === "string" ? { versionRegex: health.versionRegex } : {}),
    };
  }

  // Step 5: outputRoots
  const outputRoots: OutputRoot[] = [];
  if (!Array.isArray(record.outputRoots)) {
    violations.push(violation("outputRoots", "wrong_type", "outputRoots must be an array"));
  } else {
    for (const [index, entry] of (record.outputRoots as unknown[]).entries()) {
      const root = asRecord(entry);
      if (root === null || typeof root.path !== "string" || root.path.trim() === "") {
        violations.push(violation(`outputRoots[${index}].path`, "required", "outputRoots[].path must be a non-empty string"));
        continue;
      }
      if (!isAbsolute(root.path)) {
        violations.push(violation(`outputRoots[${index}].path`, "not_absolute", "outputRoots[].path must be absolute"));
        continue;
      }
      if (!(await pathExists(root.path))) {
        violations.push(violation(`outputRoots[${index}].path`, "not_found", "outputRoots[].path does not exist"));
        continue;
      }
      let canonical: string;
      try {
        canonical = await realpath(root.path);
      } catch {
        violations.push(violation(`outputRoots[${index}].path`, "not_found", "outputRoots[].path could not be canonicalized"));
        continue;
      }
      const writable = root.writable === true;
      const protectedSet = { canonical: [] as string[] };
      void protectedSet;
      if (isProtectedPath(canonical, { canonical: ctx.roots.list().filter((entryRoot) => entryRoot.protected).map((entryRoot) => entryRoot.realpath) })) {
        violations.push(violation(`outputRoots[${index}].path`, "protected_path", "a protected path cannot be an output root"));
        continue;
      }
      outputRoots.push({
        path: root.path,
        writable,
        ...(typeof root.label === "string" ? { label: root.label } : {}),
      });
    }
  }

  // Step 6: preview + imageRoutes enums
  const preview: PreviewKind[] = [];
  if (!Array.isArray(record.preview)) {
    violations.push(violation("preview", "wrong_type", "preview must be an array"));
  } else {
    for (const entry of record.preview as unknown[]) {
      if (typeof entry !== "string" || !KNOWN_PREVIEW.includes(entry as PreviewKind)) {
        violations.push(violation("preview", "not_in_enum", `preview entries must be a subset of ${KNOWN_PREVIEW.join(",")}`));
        continue;
      }
      preview.push(entry as PreviewKind);
    }
  }

  const imageRoutes: ImageRouteSpec[] = [];
  if (!Array.isArray(record.imageRoutes)) {
    violations.push(violation("imageRoutes", "wrong_type", "imageRoutes must be an array"));
  } else {
    for (const entry of record.imageRoutes as unknown[]) {
      const route = asRecord(entry);
      if (route === null || typeof route.id !== "string" || !KNOWN_ROUTE_IDS.includes(route.id)) {
        violations.push(violation("imageRoutes", "not_in_enum", "imageRoutes[].id must be A | B | C"));
        continue;
      }
      if (typeof route.label !== "string" || typeof route.description !== "string") {
        violations.push(violation(`imageRoutes[${route.id}]`, "required", "label and description are required"));
        continue;
      }
      const availability = asRecord(route.availability);
      if (availability === null || !["env", "probe", "always"].includes(String(availability.kind))) {
        violations.push(violation(`imageRoutes[${route.id}].availability`, "not_in_enum", "availability.kind must be env | probe | always"));
        continue;
      }
      imageRoutes.push({
        id: route.id as "A" | "B" | "C",
        label: route.label,
        description: route.description,
        availability: route.availability as ImageRouteSpec["availability"],
        available: false,
        reason: typeof route.reason === "string" ? route.reason : "",
        requirements: Array.isArray(route.requirements) ? (route.requirements as string[]) : [],
        ...(asRecord(route.run) !== null ? { run: route.run as ImageRouteSpec["run"] } : {}),
      });
    }
  }

  // Step 7: env allowlist
  const envRecord = asRecord(record.env);
  let passThrough: string[] = [];
  if (envRecord === null) {
    violations.push(violation("env", "required", "env must be an object"));
  } else if (!Array.isArray(envRecord.passThrough) || envRecord.passThrough.some((name) => typeof name !== "string")) {
    violations.push(violation("env.passThrough", "wrong_type", "env.passThrough must be an array of strings"));
  } else {
    passThrough = envRecord.passThrough as string[];
    try {
      assertEnvNamesAllowed(passThrough);
    } catch (err) {
      if (err instanceof ApiError) {
        for (const entry of (err.details.violations as Array<{ param_id: string; code: string; message: string }>) ?? []) {
          violations.push(entry);
        }
      } else {
        violations.push(violation("env.passThrough", "env_not_allowed", "env.passThrough is not allowlisted"));
      }
    }
  }
  const inject = envRecord?.inject;
  let normalizedInject: Record<string, string> | undefined;
  if (inject !== undefined) {
    if (asRecord(inject) === null) {
      violations.push(violation("env.inject", "wrong_type", "env.inject must be a string map"));
    } else {
      try {
        normalizedInject = assertInjectAllowed(inject);
      } catch (err) {
        if (err instanceof ApiError) {
          for (const entry of (err.details.violations as Array<{ param_id: string; code: string; message: string }>) ?? []) {
            violations.push(entry);
          }
        } else {
          violations.push(violation("env.inject", "env_namespace_not_allowed", "env.inject is not allowed"));
        }
      }
    }
  }

  // timeouts
  const timeouts: Record<string, number> = {};
  if (asRecord(record.timeouts) === null) {
    violations.push(violation("timeouts", "wrong_type", "timeouts must be an object of command -> ms"));
  } else {
    for (const [key, value] of Object.entries(record.timeouts as Record<string, unknown>)) {
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
        violations.push(violation(`timeouts.${key}`, "wrong_type", "timeouts values must be positive numbers"));
        continue;
      }
      timeouts[key] = value;
    }
  }

  const mcpRecord = asRecord(record.mcp);
  const mcp: McpServerEntry | null =
    mcpRecord === null
      ? null
      : {
          id: typeof mcpRecord.id === "string" ? mcpRecord.id : `srv_${String(id)}`,
          name: typeof mcpRecord.name === "string" ? mcpRecord.name : String(id),
          type: mcpRecord.type === "remote" ? "remote" : "local",
          ...(Array.isArray(mcpRecord.command) ? { command: mcpRecord.command as string[] } : {}),
          ...(typeof mcpRecord.url === "string" ? { url: mcpRecord.url } : {}),
          disabled: mcpRecord.disabled !== false,
          ...(typeof mcpRecord.protocol === "string" ? { protocol: mcpRecord.protocol as McpServerEntry["protocol"] } : {}),
          ...(typeof mcpRecord.codemode === "boolean" ? { codemode: mcpRecord.codemode } : {}),
          ...(typeof mcpRecord.pool === "boolean" ? { pool: mcpRecord.pool } : {}),
        };

  if (violations.length > 0) {
    throw new ApiError("validation_failed", "adapter manifest is not valid", { violations });
  }

  return {
    id: String(id),
    displayName: displayName as string,
    ...(typeof record.summary === "string" ? { summary: record.summary } : {}),
    capabilities: capabilitiesResult.value,
    binary: normalizedBinary,
    health: normalizedHealth,
    outputRoots,
    preview,
    imageRoutes,
    mcp,
    timeouts,
    env: {
      passThrough,
      ...(normalizedInject !== undefined ? { inject: normalizedInject } : {}),
    },
    setupStates: [],
  };
}

export function isCapabilitiesDocument(value: unknown): value is CapabilitiesDocument {
  return assertCapabilitiesShape(value).length === 0;
}