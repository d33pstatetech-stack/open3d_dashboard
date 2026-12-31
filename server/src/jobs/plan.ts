/**
 * Job planning: validation + path resolution + argv construction.
 * `planJob` performs no side effects and never spawns; the argv-preview endpoint
 * and job creation both call it, so the preview equals what would be spawned
 * (specs/01-architecture.md sections 8.3 and 10).
 */
import path from "node:path";
import { readFile, stat } from "node:fs/promises";
import { readFileSync } from "node:fs";
import type { CapabilitiesDocument, CapabilityCommand, CapabilityParameter } from "../contract.js";
import type { StoredAdapter } from "../adapters/types.js";
import { argvDisplay, buildArgv, type ArgvFlag } from "../adapters/argv.js";
import type { ServerEnv } from "../config/env.js";
import type { RootsStore, StoredRoot } from "../files/roots.js";
import { ApiError } from "../http/errors.js";
import { resolveInRoot } from "../security/paths.js";
import { scanImports } from "../security/imports.js";
import type { ProtectedSet } from "../security/protected.js";
import type { SessionTrust } from "../security/trust.js";
import { asRecord, asNumber, asString } from "../util/objects.js";
import { checkCrossField, modelDeclaresBuildHigh, reportHasQualitySchema2, validateLandmarksJson } from "../validation/constraints.js";
import { defaultOutRel, outPathAllowed, outPolicyFor } from "../validation/output.js";
import { isRunSubcommand, positionalSpecFor, PARAM_ONLY_COMMANDS } from "../validation/positionals.js";
import { resolveTimeout } from "../validation/timeouts.js";
import { validateParamValue, BAKE_MAPS } from "../validation/values.js";
import type { ParamSpec, ResolvedParam, Violation } from "../validation/types.js";

export interface PlanContext {
  env: ServerEnv;
  roots: RootsStore;
  protectedSet: ProtectedSet;
  trust: SessionTrust;
  capabilities: CapabilitiesDocument;
  adapter: StoredAdapter;
  jobId: string;
  /** preview mode: binary may be unresolved */
  preview: boolean;
}

export interface PlannedPositional {
  root_id: string | null;
  rel: string | null;
  path: string;
  text: boolean;
  kind: "file" | "dir" | "text" | "choice";
}

export interface PlannedParam {
  value: unknown;
  source: "user" | "default" | "system1";
  locked: boolean;
  path: string | null;
}

export interface JobPlan {
  jobId: string;
  toolId: string;
  command: string;
  argv: string[];
  display: string;
  cwd: string;
  cwdRootId: string | null;
  timeoutMs: number;
  positionals: PlannedPositional[];
  params: Record<string, PlannedParam>;
  out: { path: string | null; kind: "dir" | "file" | "none"; root_id: string | null; root_path: string | null };
  outWasDefaulted: boolean;
  warnings: string[];
  requiresUntrustedConfirmation: boolean;
  confirmedUntrusted: boolean;
  /** safe extra env injected by the adapter manifest (validated by security/child.ts) */
  envInject: Record<string, string>;
  untrusted: Array<{ path: string; root_id: string | null; rel: string | null; origin: string }>;
  binaryResolved: boolean;
}

const MAX_TEXT_READ = 1024 * 1024;
const MAX_JSON_READ = 8 * 1024 * 1024;
const SCRIPT_EXTS = [".geo", ".rhai"];
const RUN_ARG_PATTERN = /^[A-Za-z0-9_.-]{1,128}$/;

function violation(paramId: string, code: string, message: string): Violation {
  return { param_id: paramId, code, message };
}

function paramSpecOf(parameter: CapabilityParameter): ParamSpec {
  return {
    id: parameter.id,
    flag: parameter.flag_or_var,
    kind: parameter.kind === "switch" || parameter.type === "boolean" ? "switch" : "value",
    repeatable: parameter.repeatable === true,
    type: parameter.type,
    required: parameter.required === true,
    allowedText: parameter.allowed_values_or_range ?? "",
  };
}

async function readTextCapped(file: string, maxBytes: number): Promise<string | null> {
  try {
    const info = await stat(file);
    if (info.size > maxBytes) return null;
    return await readFile(file, "utf8");
  } catch {
    return null;
  }
}

async function readJsonCapped(file: string, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; reason: string }> {
  const text = await readTextCapped(file, maxBytes);
  if (text === null) return { ok: false, reason: "unreadable_or_too_large" };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "unparsable_json" };
  }
}

export async function planJob(request: unknown, ctx: PlanContext): Promise<JobPlan> {
  const body = asRecord(request);
  if (body === null) throw new ApiError("bad_request", "request body must be an object");

  const commandName = asString(body.command);
  if (commandName === null || commandName.trim() === "") {
    throw new ApiError("bad_request", "command is required");
  }
  const command: CapabilityCommand | undefined = ctx.capabilities.commands.find(
    (entry) => entry.command === commandName || entry.id === commandName,
  );
  if (!command) {
    throw new ApiError("unknown_command", "unknown command", {
      command: commandName,
      available: ctx.capabilities.commands.map((entry) => entry.command),
    });
  }
  if (command.command === "mcp") {
    throw new ApiError("bad_request", "the mcp command is served by the MCP bridge, not by the job runner", {
      reason: "mcp_uses_bridge",
    });
  }

  const allRoots = ctx.roots.rootRefs();
  const warnings: string[] = [];
  const violations: Violation[] = [];

  // ---------------------------------------------------------------- params
  const rawParams = asRecord(body.params) ?? {};
  const specs = new Map<string, ParamSpec>();
  for (const parameter of command.parameters) specs.set(parameter.id, paramSpecOf(parameter));

  const resolvedParams = new Map<string, ResolvedParam & { rootId: string | null; raw: unknown }>();
  const canonicalValues: Record<string, string[] | null> = {};

  for (const [key, rawEntry] of Object.entries(rawParams)) {
    const spec = specs.get(key);
    if (!spec) {
      const elsewhere = ctx.capabilities.commands.some((entry) => entry.parameters.some((parameter) => parameter.id === key));
      throw new ApiError("unknown_parameter", "unknown parameter id", {
        param_id: key,
        command: command.command,
        reason: elsewhere ? "not_in_command" : "unknown",
      });
    }
    const entry = asRecord(rawEntry);
    const value = entry !== null && "value" in entry ? entry.value : rawEntry;
    const source = entry !== null && (asString(entry.source) === "system1" || asString(entry.source) === "user")
      ? (asString(entry.source) as "user" | "system1")
      : "user";
    const locked = entry !== null && entry.locked === true;
    const rootId = entry !== null ? asString(entry.root_id) : null;

    const validated = validateParamValue(spec, value);
    for (const entryViolation of validated.violations) {
      violations.push(violation(spec.id, entryViolation.code, entryViolation.message));
    }
    if (!validated.ok) continue;
    resolvedParams.set(spec.id, {
      id: spec.id,
      flag: spec.flag,
      kind: spec.kind,
      repeatable: spec.repeatable,
      values: validated.values,
      value,
      source,
      locked,
      rootId,
      raw: value,
    });
    canonicalValues[spec.id] = spec.kind === "switch" ? (value === true ? ["true"] : null) : validated.values;
  }

  for (const parameter of command.parameters) {
    if (parameter.required === true && !resolvedParams.has(parameter.id)) {
      violations.push(violation(parameter.id, "required", `${parameter.flag_or_var} is required`));
    }
  }

  // ----------------------------------------------------------- positionals
  const rawPositionals = Array.isArray(body.positionals) ? body.positionals : [];
  const minPositional = command.positionals.min;
  const maxPositional = command.positionals.max;
  if (rawPositionals.length < minPositional) {
    throw new ApiError("missing_positional", "not enough positionals", {
      command: command.command,
      min: minPositional,
      received: rawPositionals.length,
    });
  }
  if (maxPositional !== null && rawPositionals.length > maxPositional) {
    throw new ApiError("too_many_positionals", "too many positionals", {
      command: command.command,
      max: maxPositional,
      received: rawPositionals.length,
    });
  }

  const positionals: PlannedPositional[] = [];
  const positionalRoots: StoredRoot[] = [];
  let runSubcommand: string | null = null;

  for (const [index, rawPositional] of rawPositionals.entries()) {
    const entry = asRecord(rawPositional);
    if (entry === null) {
      violations.push(violation(`positionals[${index}]`, "wrong_type", "positional must be an object"));
      continue;
    }
    const spec = positionalSpecFor(command.command, index);
    const text = asString(entry.text);
    const rootId = asString(entry.root_id);
    const rel = asString(entry.rel);

    if (spec.kind === "path" || (spec.kind === "run-arg" && rootId !== null && rel !== null)) {
      if (rootId === null || rel === null) {
        violations.push(
          violation(`positionals[${index}]`, "root_ref_required", "this positional must be a {root_id, rel} reference"),
        );
        continue;
      }
      const root = ctx.roots.get(rootId);
      if (!root) {
        throw new ApiError("root_not_found", "unknown root id", { root_id: rootId, index });
      }
      const resolved = await resolveInRoot(ctx.roots.toRef(root), rel, {
        mode: "read",
        allRoots,
        protectedSet: ctx.protectedSet,
        mustExist: spec.mustExist,
      });
      if (spec.exts.length > 0) {
        const ext = path.extname(resolved.path).toLowerCase();
        if (!spec.exts.includes(ext)) {
          violations.push(
            violation(`positionals[${index}]`, "wrong_extension", `expected one of ${spec.exts.join(", ")} (got '${ext}')`),
          );
        }
      }
      if (spec.mustBeDir && resolved.exists && !resolved.isDir) {
        violations.push(violation(`positionals[${index}]`, "not_a_directory", "positional must be a directory"));
      }
      if (resolved.exists && !spec.mustBeDir && resolved.isDir) {
        violations.push(violation(`positionals[${index}]`, "not_a_file", "positional must be a file"));
      }
      positionals.push({
        root_id: root.id,
        rel: resolved.rel,
        path: resolved.path,
        text: false,
        kind: spec.mustBeDir ? "dir" : "file",
      });
      positionalRoots.push(root);
      continue;
    }

    if (text === null) {
      violations.push(violation(`positionals[${index}]`, "text_required", "this positional must be a {text} value"));
      continue;
    }
    if (text.includes("\u0000")) {
      violations.push(violation(`positionals[${index}]`, "nul_byte", "text positional must not contain NUL"));
      continue;
    }
    if (text.length > spec.maxLength) {
      violations.push(violation(`positionals[${index}]`, "too_long", `text positional must be at most ${spec.maxLength} characters`));
      continue;
    }
    if (text.startsWith("-")) {
      violations.push(violation(`positionals[${index}]`, "leading_dash", "text positional must not start with '-'"));
      continue;
    }
    if (spec.kind === "run-subcommand") {
      if (!isRunSubcommand(text)) {
        violations.push(
          violation(`positionals[${index}]`, "not_in_enum", "run subcommand must be init|candidate|accept|reject|status|finish|studio"),
        );
        continue;
      }
      runSubcommand = text;
    }
    if (spec.kind === "run-arg" && !RUN_ARG_PATTERN.test(text)) {
      violations.push(
        violation(`positionals[${index}]`, "unsafe_token", "run argument must be a short token or a {root_id, rel} reference"),
      );
      continue;
    }
    positionals.push({
      root_id: null,
      rel: null,
      path: text,
      text: true,
      kind: spec.kind === "run-subcommand" ? "choice" : "text",
    });
  }

  // ------------------------------------------------- cross-field constraints
  const crossField = checkCrossField(command.command, canonicalValues);
  violations.push(...crossField.violations);
  warnings.push(...crossField.warnings);

  if (ctx.adapter.manifest.id === "mapsynth") {
    const fitParam = resolvedParams.get("ab.fit");
    const fitEnabled = fitParam?.value === true || fitParam?.values?.includes("true") === true;
    if ((command.command === "fit" || (command.command === "ab" && fitEnabled)) && !ctx.env.mapsynthAllowCrateWrites) {
      throw new ApiError("protected_path", "this job writes into the MapSynth crate directory", {
        reason: "crate_write",
      });
    }
    if (command.command === "fit" && ctx.env.mapsynthAllowCrateWrites) {
      warnings.push("crate_write: writes presets/<name>.preset into the MapSynth crate directory (CARGO_MANIFEST_DIR baked at build time); ensure the binary was built from a writable checkout");
    }
    if (command.command === "ab" && fitEnabled && ctx.env.mapsynthAllowCrateWrites) {
      warnings.push("crate_write: writes fits/<name>.calib into the MapSynth crate directory (CARGO_MANIFEST_DIR baked at build time); ensure the binary was built from a writable checkout");
    }
  }

  if (ctx.adapter.manifest.id === "mapsynth") {
    const refsParamId =
      command.command === "ab"
        ? "ab.refs"
        : command.command === "preset"
          ? "preset.ab"
          : command.command === "oracle"
            ? "oracle.refs"
            : command.command === "fit"
              ? "fit.refs"
              : command.command === "marks"
                ? "marks.refs"
                : null;
    const refsEntry = refsParamId ? resolvedParams.get(refsParamId) : null;
    const refsRootId = refsEntry?.rootId ?? null;
    const refsRel = refsEntry?.values?.[0] ?? null;
    if (refsParamId && refsRootId && typeof refsRel === "string" && refsRel !== "") {
      const root = ctx.roots.get(refsRootId);
      if (root) {
        let refsDir: string | null = null;
        try {
          const resolved = await resolveInRoot(ctx.roots.toRef(root), refsRel, {
            mode: "read",
            allRoots,
            protectedSet: ctx.protectedSet,
            mustExist: true,
          });
          refsDir = resolved.path;
        } catch {
          warnings.push(`refs directory could not be resolved inside its root; scan comparison skipped: ${refsRel}`);
        }
        if (refsDir !== null) {
        const scanStems: string[] = [];
        if (command.command === "ab") {
          const matsParam = resolvedParams.get("ab.mats");
          const rawMats = matsParam?.values ?? (typeof matsParam?.value === "string" ? [matsParam.value] : []);
          const mats = rawMats.flatMap((value) => String(value).split(",")).map((value) => value.trim()).filter(Boolean);
          const selected = mats.length > 0 ? mats : ["forest_floor", "bark", "rock_face", "mud_leaves"];
          const scanMap: Record<string, string> = {
            forest_floor: "forrest_ground_01",
            bark: "bark_willow",
            rock_face: "rock_face_04",
            mud_leaves: "brown_mud_leaves_01",
          };
          for (const mat of selected) scanStems.push(scanMap[mat] ?? mat);
        } else if (command.command === "fit") {
          const scan = resolvedParams.get("fit.scan")?.values?.[0];
          if (typeof scan === "string") scanStems.push(scan);
        } else if (command.command === "marks") {
          const scan = resolvedParams.get("marks.scan")?.values?.[0];
          if (typeof scan === "string") scanStems.push(scan);
        } else {
          const positional = positionals[0];
          const presetName = positional?.text ? positional.path : null;
          const presetEntry =
            typeof presetName === "string"
              ? (Array.isArray((ctx.capabilities as any).presets)
                  ? (ctx.capabilities as any).presets.find((entry: any) => entry?.name === presetName)
                  : null)
              : null;
          let scan: string | null = presetEntry?.scan ?? null;
          if (!scan && positional?.root_id && positional.rel) {
            try {
              const text = await readTextCapped(positional.path, MAX_TEXT_READ);
              const match = text?.match(/^\\s*scan\\s*=\\s*(.+)$/m);
              if (match) scan = match[1].trim();
            } catch {
              scan = null;
            }
          }
          if (typeof scan === "string" && scan !== "") scanStems.push(scan);
        }

        const exts = [".png", ".jpg", ".jpeg"];
        const existsAny = async (base: string): Promise<boolean> => {
          for (const ext of exts) {
            try {
              const info = await stat(base + ext);
              if (info.isFile()) return true;
            } catch {
              // try next extension
            }
          }
          return false;
        };

        for (const scan of scanStems) {
          for (const suffix of ["diff", "nor_gl", "rough"]) {
            const ok = await existsAny(path.join(refsDir, `${scan}_${suffix}_1k`));
            if (!ok) warnings.push(`missing reference scan file: ${scan}_${suffix}_1k.png (or .jpg) in ${refsRel}`);
          }
          if (command.command === "marks" || command.command === "oracle") {
            const dispOk = await existsAny(path.join(refsDir, `${scan}_disp_1k`));
            if (!dispOk) {
              warnings.push(
                command.command === "marks"
                  ? `missing required reference scan file: ${scan}_disp_1k.png (or .jpg) in ${refsRel}`
                  : `optional reference scan file missing: ${scan}_disp_1k.png (or .jpg) in ${refsRel}; scan comparison skipped`,
              );
            }
          } else if (command.command === "fit") {
            const dispOk = await existsAny(path.join(refsDir, `${scan}_disp_1k`));
            if (!dispOk) warnings.push(`optional reference scan file missing: ${scan}_disp_1k.png (or .jpg) in ${refsRel}; crack-width measurement skipped`);
          }
        }
        }
      }
    }
  }

  // ------------------------------------------------------------- cwd + out
  const cwdRootId = asString(body.cwd_root_id);
  let cwdRoot: StoredRoot | null = null;
  if (cwdRootId !== null) {
    cwdRoot = ctx.roots.get(cwdRootId) ?? null;
    if (cwdRoot === null) throw new ApiError("root_not_found", "unknown cwd root", { root_id: cwdRootId });
  } else {
    cwdRoot = positionalRoots[0] ?? null;
  }

  const outParamId = `${command.command}.out`;
  const outPolicy = outPolicyFor(command.command);
  const outParam = resolvedParams.get(outParamId) ?? null;

  let outPath: string | null = null;
  let outRootId: string | null = null;
  let outRootPath: string | null = null;
  let outWasDefaulted = false;

  const writableRoots = ctx.roots.list().filter((root) => root.writable && !root.protected);

  const pickWritableRoot = (): StoredRoot | null => {
    if (cwdRoot !== null && cwdRoot.writable && !cwdRoot.protected) return cwdRoot;
    const positionalRoot = positionalRoots[0];
    if (positionalRoot !== undefined && positionalRoot.writable && !positionalRoot.protected) return positionalRoot;
    return writableRoots[0] ?? null;
  };

  if (outPolicy.kind !== "none") {
    if (outParam !== null && outParam.values !== null && outParam.values.length > 0) {
      const requested = outParam.values[0] as string;
      const explicitRootId = outParam.rootId ?? cwdRootId;
      let root: StoredRoot | null = null;
      if (explicitRootId !== null) {
        root = ctx.roots.get(explicitRootId) ?? null;
        if (root === null) throw new ApiError("root_not_found", "unknown root id", { root_id: explicitRootId });
      } else {
        root = pickWritableRoot();
      }
      if (root === null) {
        throw new ApiError("no_writable_root", "no writable root is available for --out", {
          remedy: "Add a writable output root in Settings -> File roots.",
        });
      }
      const resolved = await resolveInRoot(ctx.roots.toRef(root), requested, {
        mode: "write",
        allRoots,
        protectedSet: ctx.protectedSet,
        mustExist: false,
      });
      const allowed = outPathAllowed(command.command, resolved.path);
      if (!allowed.ok) {
        violations.push(violation(outParamId, "bad_out_extension", allowed.message ?? "--out has the wrong extension"));
      } else if (outPolicy.kind === "dir" && resolved.exists && !resolved.isDir) {
        violations.push(violation(outParamId, "out_not_a_directory", "--out must be a directory for this command"));
      } else if (outPolicy.kind === "file" && resolved.exists && resolved.isDir) {
        violations.push(violation(outParamId, "out_is_a_directory", "--out must be a file path for this command"));
      }
      outPath = resolved.path;
      outRootId = root.id;
      outRootPath = root.realpath;
      outParam.values = [resolved.path];
      canonicalValues[outParamId] = [resolved.path];
    } else {
      const root = pickWritableRoot();
      if (root === null) {
        throw new ApiError("no_writable_root", "no writable root is available for --out", {
          remedy: "Add a writable output root in Settings -> File roots.",
        });
      }
      const firstPositional = positionals[0];
      const stem =
        firstPositional !== undefined && !firstPositional.text
          ? path.basename(firstPositional.path, path.extname(firstPositional.path))
          : command.command;
      const rel = defaultOutRel(ctx.jobId, command.command, stem);
      const resolved = await resolveInRoot(ctx.roots.toRef(root), rel, {
        mode: "write",
        allRoots,
        protectedSet: ctx.protectedSet,
        mustExist: false,
      });
      outPath = resolved.path;
      outRootId = root.id;
      outRootPath = root.realpath;
      outWasDefaulted = true;
      warnings.push(`--out was chosen by the server: ${resolved.path}`);
      resolvedParams.set(outParamId, {
        id: outParamId,
        flag: "--out",
        kind: "value",
        repeatable: false,
        values: [resolved.path],
        value: resolved.path,
        source: "default",
        locked: false,
        rootId: root.id,
        raw: resolved.path,
      });
      canonicalValues[outParamId] = [resolved.path];
    }
  }

  if (cwdRoot === null) {
    if (outRootId !== null) {
      cwdRoot = ctx.roots.get(outRootId) ?? null;
    }
    if (cwdRoot === null) {
      const first = ctx.roots.list()[0];
      if (first === undefined) {
        throw new ApiError("bad_request", "no file root is registered", { reason: "no_roots" });
      }
      cwdRoot = first;
    }
  }
  if (cwdRoot.protected) {
    throw new ApiError("protected_path", "cwd must not be inside the protected clone", { root_id: cwdRoot.id });
  }

  // ------------------------------------------------- file-backed constraints
  const firstPathPositional = positionals.find((entry) => !entry.text) ?? null;

  if (command.command === "bake") {
    const maps = canonicalValues["bake.maps"];
    const requested = maps === undefined || maps === null ? [...BAKE_MAPS] : (maps[0] ?? "").split(",");
    if (requested.includes("normal") && firstPathPositional !== null) {
      const text = await readTextCapped(firstPathPositional.path, MAX_TEXT_READ);
      if (text === null) {
        warnings.push("the model file could not be read for the build_high check");
      } else if (!modelDeclaresBuildHigh(text)) {
        violations.push(
          violation("bake.maps", "missing_build_high", "the normal map requires fn build_high() in the same model file"),
        );
      }
    }
  }

  if (command.command === "compare") {
    for (const [index, positional] of positionals.entries()) {
      if (positional.text) continue;
      const parsed = await readJsonCapped(positional.path, MAX_JSON_READ);
      if (!parsed.ok) {
        violations.push(
          violation(`positionals[${index}]`, parsed.reason, "compare needs two readable JSON reports"),
        );
        continue;
      }
      if (!reportHasQualitySchema2(parsed.value)) {
        violations.push(
          violation(`positionals[${index}]`, "report_schema", "both reports must carry quality.schema == 2"),
        );
      }
    }
  }

  if (command.command === "critic") {
    const landmarks = resolvedParams.get("critic.landmarks");
    if (landmarks !== undefined && landmarks.values !== null && landmarks.values.length > 0 && landmarks.rootId !== null) {
      // resolved below with the other path params
    }
  }

  // ------------------------------------------- non-out path parameter resolve
  for (const [parameterId, resolvedParam] of resolvedParams.entries()) {
    if (parameterId === outParamId) continue;
    const spec = specs.get(parameterId);
    if (spec === undefined || spec.type !== "path") continue;
    if (resolvedParam.values === null || resolvedParam.values.length === 0) continue;
    const requested = resolvedParam.values[0] as string;
    const isOutput = parameterId === "eval.png";
    const rootId = resolvedParam.rootId ?? cwdRoot?.id ?? positionalRoots[0]?.id ?? null;
    let root: StoredRoot | null = rootId !== null ? (ctx.roots.get(rootId) ?? null) : null;
    if (root === null) {
      root = isOutput ? pickWritableRoot() : (positionalRoots[0] ?? ctx.roots.list()[0] ?? null);
    }
    if (root === null) {
      violations.push(violation(parameterId, "no_root", "no root is available for this path parameter"));
      continue;
    }
    try {
      const resolved = await resolveInRoot(ctx.roots.toRef(root), requested, {
        mode: isOutput ? "write" : "read",
        allRoots,
        protectedSet: ctx.protectedSet,
        mustExist: !isOutput,
      });
      resolvedParam.values = [resolved.path];
      canonicalValues[parameterId] = [resolved.path];
      resolvedParams.set(parameterId, { ...resolvedParam, rootId: root.id });
      if (parameterId === "critic.landmarks") {
        const parsed = await readJsonCapped(resolved.path, MAX_TEXT_READ);
        if (!parsed.ok) {
          violations.push(violation(parameterId, "unparsable_json", "landmarks file is not readable JSON"));
        } else {
          const error = validateLandmarksJson(parsed.value);
          if (error !== null) violations.push(violation(parameterId, "bad_landmarks", error));
        }
      }
    } catch (err) {
      if (err instanceof ApiError) {
        violations.push(violation(parameterId, err.code, err.message));
      } else {
        violations.push(violation(parameterId, "unresolvable", "path parameter could not be resolved"));
      }
    }
  }

  if (violations.length > 0) {
    throw new ApiError("validation_failed", "request failed validation", { violations });
  }

  // ------------------------------------------------------------- untrusted
  const untrusted: JobPlan["untrusted"] = [];
  for (const positional of positionals) {
    if (positional.text) continue;
    const ext = path.extname(positional.path).toLowerCase();
    if (!SCRIPT_EXTS.includes(ext) || ctx.trust.has(positional.path)) continue;
    untrusted.push({
      path: positional.path,
      root_id: positional.root_id,
      rel: positional.rel,
      origin: "pre-existing",
    });
  }
  if (command.command === "eval") {
    untrusted.push({
      path: positionals[0]?.path ?? "",
      root_id: null,
      rel: null,
      origin: "inline-expression",
    });
  }
  if (command.command === "run" && runSubcommand === "candidate") {
    untrusted.push({ path: positionals[0]?.path ?? "", root_id: positionals[0]?.root_id ?? null, rel: positionals[0]?.rel ?? null, origin: "run-directory" });
  }
  const requiresConfirmation = untrusted.length > 0 && !PARAM_ONLY_COMMANDS.includes(command.command);

  // ------------------------------------------------------------ import scan
  // GeoMeshy does not contain imports (SP-03): the Rhai module resolver accepts
  // `..` and absolute specifiers, so an import can run a file outside every
  // allowlisted root. Scan the model and every transitively imported .rhai
  // before the job is allowed to spawn.
  const importViolations: Array<{ code: string; message: string }> = [];
  const rootRefs = ctx.roots.rootRefs();
  const insideAnyRoot = (candidate: string): boolean => {
    const resolved = path.resolve(candidate);
    return rootRefs.some((ref) => {
      const base = path.resolve(ref.realpath || ref.path);
      return resolved === base || resolved.startsWith(base + path.sep);
    });
  };
  for (const positional of positionals) {
    if (positional.text) continue;
    if (!/\.rhai$/i.test(positional.path)) continue;
    const scan = scanImports(
      positional.path,
      (file) => {
        try {
          return readFileSync(file, "utf8");
        } catch {
          return null;
        }
      },
      insideAnyRoot,
    );
    for (const violation of scan.violations) {
      importViolations.push({ code: violation.code, message: violation.message });
    }
  }
  if (importViolations.length > 0) {
    throw new ApiError("validation_failed", "the model imports a file that GeoMeshy would load from outside the model directory", {
      violations: importViolations.map((v) => ({ param_id: "positionals", code: v.code, message: v.message })),
      reason: "import_containment",
    });
  }
  if (requiresConfirmation && !ctx.preview && body.confirm_untrusted !== true) {
    throw new ApiError(
      "untrusted_script_confirmation_required",
      "this job would execute script content that this app did not create in this session",
      {
        files: untrusted.map((entry) => ({ root_id: entry.root_id, rel: entry.rel, origin: entry.origin })),
        constraints: [
          "The static Rhai import check is not process isolation and cannot guarantee filesystem containment. Run only scripts and dependencies you trust.",
          "The model aborts after 900 seconds.",
          ".geo files bypass the Rhai engine entirely.",
        ],
      },
    );
  }

  // -------------------------------------------------------------- argv + out
  const flags: ArgvFlag[] = [];
  for (const parameter of command.parameters) {
    const resolvedParam = resolvedParams.get(parameter.id);
    if (resolvedParam === undefined) continue;
    if (resolvedParam.kind === "switch") {
      if (resolvedParam.values !== null && resolvedParam.values[0] === "true") {
        flags.push({ flag: resolvedParam.flag, values: null });
      }
      continue;
    }
    if (resolvedParam.values === null || resolvedParam.values.length === 0) continue;
    flags.push({ flag: resolvedParam.flag, values: resolvedParam.values, repeatable: resolvedParam.repeatable });
  }

  const binaryPath =
    ctx.adapter.resolution?.resolvedPath ??
    ctx.adapter.resolution?.configured ??
    ctx.adapter.manifest.binary.path ??
    ctx.adapter.manifest.binary.name ??
    "tool";
  const binaryResolved = (ctx.adapter.resolution?.resolvedPath ?? null) !== null;
  if (!binaryResolved) {
    warnings.push("binary is not resolved: argv[0] is the configured name, not a verified path");
  }

  const argv = buildArgv({
    binary: binaryPath,
    argsPrefix: ctx.adapter.manifest.binary.argsPrefix ?? [],
    command: command.command,
    positionals: positionals.map((entry) => entry.path),
    flags,
  });

  const timeout = resolveTimeout(command.command, asNumber(body.timeout_ms), runSubcommand, ctx.adapter.manifest.id);
  warnings.push(...timeout.warnings);

  const params: Record<string, PlannedParam> = {};
  for (const [id, resolvedParam] of resolvedParams.entries()) {
    params[id] = {
      value: resolvedParam.kind === "switch" ? resolvedParam.raw === true : resolvedParam.values,
      source: resolvedParam.source,
      locked: resolvedParam.locked,
      path: resolvedParam.values !== null && specs.get(id)?.type === "path" ? (resolvedParam.values[0] ?? null) : null,
    };
  }

  return {
    jobId: ctx.jobId,
    toolId: ctx.adapter.manifest.id,
    command: command.command,
    argv,
    display: argvDisplay(argv),
    cwd: cwdRoot.realpath,
    cwdRootId: cwdRoot.id,
    timeoutMs: timeout.timeoutMs,
    positionals,
    params,
    out: { path: outPath, kind: outPolicy.kind, root_id: outRootId, root_path: outRootPath },
    outWasDefaulted,
    warnings,
    requiresUntrustedConfirmation: requiresConfirmation,
    confirmedUntrusted: !requiresConfirmation || asRecord(body)?.confirm_untrusted === true,
    envInject: { ...(ctx.adapter.manifest.env.inject ?? {}) },
    untrusted,
    binaryResolved,
  };
}