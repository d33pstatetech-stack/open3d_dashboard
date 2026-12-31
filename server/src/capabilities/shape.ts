/**
 * Capabilities shape self-check (specs/01-architecture.md section 7.2) and the
 * sectioned payload builder. Pure functions: no I/O.
 */
import { CAPABILITY_COUNTS, MAPSYNTH_CAPABILITY_COUNTS, CAPABILITY_SECTIONS, type CapabilitiesDocument } from "../contract.js";

export const ALL_SECTIONS: readonly string[] = [...CAPABILITY_SECTIONS, "commands"];

export const REQUIRED_PARAMETER_FIELDS = [
  "id",
  "command",
  "flag_or_var",
  "type",
  "default",
  "allowed_values_or_range",
  "required",
  "category",
  "accepts_image_input",
  "source_md_files",
  "mode_tier",
  "tooltip",
] as const;

export const REQUIRED_TOOLTIP_FIELDS = [
  "short_definition",
  "cad_jargon_explanation",
  "impact_when_increased",
  "impact_when_decreased",
  "tradeoffs_or_notes",
] as const;

export const REQUIRED_COMMAND_FIELDS = ["id", "command", "positionals", "parameters"] as const;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkParameter(param: unknown, where: string, violations: string[], toolId = ""): void {
  if (!isObject(param)) {
    violations.push(`${where}: parameter is not an object`);
    return;
  }
  for (const field of REQUIRED_PARAMETER_FIELDS) {
    // MapSynth's document names the provenance field source_doc_files.
    const present = field === "source_md_files" && toolId === "mapsynth"
      ? ("source_md_files" in param || "source_doc_files" in param)
      : field in param;
    if (!present || param[field] === undefined || param[field] === null) {
      if (field === "source_md_files" && toolId === "mapsynth" && param["source_doc_files"] != null) continue;
      violations.push(`${where}: missing required field '${field}'`);
    }
  }
  const tooltip = param.tooltip;
  if (!isObject(tooltip)) {
    violations.push(`${where}: tooltip is missing`);
  } else {
    for (const field of REQUIRED_TOOLTIP_FIELDS) {
      if (typeof tooltip[field] !== "string") violations.push(`${where}: tooltip.${field} must be a string`);
    }
  }
}

/** Returns an empty array when the document satisfies the frozen shape and counts. */
export function assertCapabilitiesShape(doc: unknown, expectedCounts?: Record<string, number>): string[] {
  const violations: string[] = [];
  if (!isObject(doc)) return ["document is not an object"];

  const toolId = isObject(doc.tool) && typeof doc.tool.id === "string" ? doc.tool.id : "";
  const counts =
    expectedCounts ??
    (toolId === "mapsynth" ? (MAPSYNTH_CAPABILITY_COUNTS as unknown as Record<string, number>) : (CAPABILITY_COUNTS as unknown as Record<string, number>));

  for (const key of ["schema_version", "tool", "tiers", "commands"]) {
    if (!(key in doc)) violations.push(`missing top-level key '${key}'`);
  }
  if (typeof doc.schema_version !== "string") violations.push("schema_version must be a string");

  const commands = doc.commands;
  if (!Array.isArray(commands)) {
    violations.push("commands must be an array");
  } else {
    if (commands.length !== counts.commands) {
      violations.push(`commands length ${commands.length} != ${counts.commands}`);
    }
    let cliParameters = 0;
    const perTier: Record<string, number> = { fast: 0, balanced: 0, advanced: 0 };
    for (const command of commands) {
      if (!isObject(command)) {
        violations.push("command entry is not an object");
        continue;
      }
      const id = typeof command.id === "string" ? command.id : "<unnamed>";
      for (const field of REQUIRED_COMMAND_FIELDS) {
        if (!(field in command)) violations.push(`commands[${id}]: missing '${field}'`);
      }
      const params = command.parameters;
      if (!Array.isArray(params)) {
        violations.push(`commands[${id}]: parameters must be an array`);
        continue;
      }
      for (const param of params) {
        cliParameters += 1;
        if (isObject(param) && typeof param.mode_tier === "string" && param.mode_tier in perTier) {
          perTier[param.mode_tier] = (perTier[param.mode_tier] ?? 0) + 1;
        }
        checkParameter(param, `commands[${id}].parameters`, violations, toolId);
      }
    }
    if (cliParameters !== counts.cliParameters) {
      violations.push(`cli parameters ${cliParameters} != ${counts.cliParameters}`);
    }
    if (perTier.fast !== counts.cliParametersFast) {
      violations.push(`fast cli parameters ${perTier.fast} != ${counts.cliParametersFast}`);
    }
    if (perTier.balanced !== counts.cliParametersBalanced) {
      violations.push(`balanced cli parameters ${perTier.balanced} != ${counts.cliParametersBalanced}`);
    }
    if (perTier.advanced !== counts.cliParametersAdvanced) {
      violations.push(`advanced cli parameters ${perTier.advanced} != ${counts.cliParametersAdvanced}`);
    }
  }

  const environment = doc.environment;
  if (environment !== undefined) {
    if (!Array.isArray(environment) || (counts.environment !== undefined && environment.length !== counts.environment)) {
      violations.push(`environment entries != ${counts.environment ?? 0}`);
    } else {
      for (const param of environment) checkParameter(param, "environment", violations, toolId);
    }
  }

  const model = doc.model;
  if (model !== undefined) {
    if (!isObject(model)) {
      violations.push("model must be an object");
    } else {
      const required = Array.isArray(model.required_functions) ? model.required_functions : [];
      const optional = Array.isArray(model.optional_functions) ? model.optional_functions : [];
      const constants = Array.isArray(model.constants) ? model.constants : [];
      if (counts.modelFunctions !== undefined && required.length + optional.length !== counts.modelFunctions) {
        violations.push(`model functions ${required.length + optional.length} != ${counts.modelFunctions}`);
      }
      if (counts.modelConstants !== undefined && constants.length !== counts.modelConstants) {
        violations.push(`model constants ${constants.length} != ${counts.modelConstants}`);
      }
      for (const param of [...required, ...optional, ...constants]) checkParameter(param, "model", violations, toolId);
    }
  }

  const scriptApi = doc.script_api;
  if (scriptApi !== undefined) {
    if (!isObject(scriptApi)) {
      violations.push("script_api must be an object");
    } else {
      const functions = Array.isArray(scriptApi.functions) ? scriptApi.functions : [];
      const options = Array.isArray(scriptApi.options) ? scriptApi.options : [];
      if (counts.scriptFunctions !== undefined && functions.length !== counts.scriptFunctions) {
        violations.push(`script functions ${functions.length} != ${counts.scriptFunctions}`);
      }
      if (counts.scriptOptions !== undefined && options.length !== counts.scriptOptions) {
        violations.push(`script options ${options.length} != ${counts.scriptOptions}`);
      }
    }
  }

  const glossary = doc.glossary;
  if (glossary !== undefined) {
    if (!Array.isArray(glossary) || (counts.glossaryTerms !== undefined && glossary.length !== counts.glossaryTerms)) {
      violations.push(`glossary terms != ${counts.glossaryTerms ?? 0}`);
    }
  }

  const presets = doc.presets;
  if (Array.isArray(presets) && counts.presets !== undefined && presets.length !== counts.presets) {
    violations.push(`presets length ${presets.length} != ${counts.presets}`);
  }

  const library = doc.library;
  const libraryItems = isObject(library) && Array.isArray(library.items) ? library.items : null;
  if (libraryItems !== null) {
    if (counts.libraryItems !== undefined && libraryItems.length !== counts.libraryItems) {
      violations.push(`library items ${libraryItems.length} != ${counts.libraryItems}`);
    }
    for (const item of libraryItems) checkParameter(item, "library.items", violations, toolId);
  }

  const tiers = doc.tiers;
  if (isObject(tiers) && isObject(tiers.advanced)) {
    if (counts.advancedParameterCount !== undefined && tiers.advanced.parameter_count !== counts.advancedParameterCount) {
      violations.push(
        `tiers.advanced.parameter_count ${String(tiers.advanced.parameter_count)} != ${counts.advancedParameterCount}`,
      );
    }
  } else if (counts.advancedParameterCount !== undefined) {
    violations.push("tiers.advanced.parameter_count is missing");
  }

  if (counts.parameterLikeObjects !== undefined) {
    const total =
      (Array.isArray(commands) ? commands.reduce((sum, command) => sum + (isObject(command) && Array.isArray(command.parameters) ? command.parameters.length : 0), 0) : 0) +
      (Array.isArray(environment) ? environment.length : 0) +
      (isObject(model)
        ? (Array.isArray(model.required_functions) ? model.required_functions.length : 0) +
          (Array.isArray(model.optional_functions) ? model.optional_functions.length : 0) +
          (Array.isArray(model.constants) ? model.constants.length : 0)
        : 0) +
      (isObject(scriptApi)
        ? (Array.isArray(scriptApi.functions) ? scriptApi.functions.length : 0) +
          (Array.isArray(scriptApi.options) ? scriptApi.options.length : 0)
        : 0) +
      (libraryItems ? libraryItems.length : 0);
    if (total !== counts.parameterLikeObjects) {
      violations.push(`parameter-like objects ${total} != ${counts.parameterLikeObjects}`);
    }
  }

  return violations;
}

export interface SectionPayload {
  payload: Record<string, unknown>;
  omitted: string[];
  sections: string[];
}

export function parseSectionsParam(raw: string | null | undefined): { ok: true; sections: string[] } | { ok: false; unknown: string[] } {
  if (raw === null || raw === undefined || raw.trim() === "") return { ok: true, sections: [] };
  const names = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  const unknown = names.filter((name) => !ALL_SECTIONS.includes(name));
  if (unknown.length > 0) return { ok: false, unknown };
  return { ok: true, sections: [...new Set(names)] };
}

/** Build a sectioned payload plus the list of omitted top-level keys. */
export function buildSectionPayload(
  doc: CapabilitiesDocument,
  sections: string[],
  commandId?: string | null,
): SectionPayload {
  const requested = sections.length === 0 ? [...ALL_SECTIONS] : sections;
  const payload: Record<string, unknown> = {};
  const source = doc as unknown as Record<string, unknown>;
  for (const name of requested) {
    if (name === "commands" && commandId) {
      const commands = Array.isArray(source.commands) ? (source.commands as Array<{ id?: unknown }>) : [];
      const filtered = commands.filter((command) => command?.id === commandId);
      payload.commands = filtered;
      continue;
    }
    if (name in source) payload[name] = source[name];
  }
  const omitted = Object.keys(source).filter((key) => !requested.includes(key));
  return { payload, omitted, sections: requested };
}