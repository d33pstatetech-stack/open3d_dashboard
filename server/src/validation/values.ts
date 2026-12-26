/**
 * Per-type value validators (specs/01-architecture.md section 10.2).
 * Pure functions: no clock, no I/O. Every accepted value is returned in the
 * canonical argv form (a single string, or one string per repeatable element).
 */
import { type ParamSpec } from "./types.js";

/** Verified enum values ([VF section 1], specs/01 section 10.3). */
export const ENUM_VALUES: Record<string, readonly string[]> = {
  "render.style": ["studio", "toon", "toon-advanced"],
  "render.preset": ["dark-fantasy"],
  "beauty.device": ["cpu", "gpu"],
};

export const NAMED_VIEWS: readonly string[] = ["front", "side", "back", "three_quarter", "top", "game"];
export const BAKE_MAPS: readonly string[] = ["color", "ao", "normal"];
export const RUN_SUBCOMMANDS: readonly string[] = [
  "init",
  "candidate",
  "accept",
  "reject",
  "status",
  "finish",
  "studio",
];

const NAME_PATTERN = /^[A-Za-z0-9_-]+$/;
const NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const INTEGER_PATTERN = /^[+-]?\d+$/;
const RANGE_SPEC_NAME = /^[A-Za-z0-9_-]+$/;
export const MAX_STRING_LENGTH = 512;
export const MAX_VARIANTS = 48;
export const SIZE_MIN = 16;
export const SIZE_MAX = 8192;
export const UV_SIZE_MIN = 64;
export const BAKE_SIZE_MAX = 4096;
export const MAX_OUTPUT_PIXELS = 16_777_216;

export interface ScalarResult {
  ok: boolean;
  canonical?: string;
  code?: string;
  message?: string;
  /** only for range-spec: number of variants this element contributes */
  variants?: number;
  /** only for range-spec: whether the element is a LOW..HIGH range */
  isRange?: boolean;
}

function fail(code: string, message: string): ScalarResult {
  return { ok: false, code, message };
}

function toText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : null;
  if (typeof value === "boolean") return String(value);
  return null;
}

export function parseFiniteNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!NUMBER_PATTERN.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseInteger(text: string): number | null {
  const trimmed = text.trim();
  if (!INTEGER_PATTERN.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function parseSize(text: string): { ok: true; width: number; height: number; canonical: string } | { ok: false; message: string } {
  const trimmed = text.trim();
  const match = /^(\d+)(?:[xX](\d+))?$/.exec(trimmed);
  if (!match) return { ok: false, message: "size must be N or WxH" };
  const width = Number(match[1]);
  const height = match[2] === undefined ? width : Number(match[2]);
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)) {
    return { ok: false, message: "size sides must be integers" };
  }
  if (width < SIZE_MIN || width > SIZE_MAX || height < SIZE_MIN || height > SIZE_MAX) {
    return { ok: false, message: `each size side must be ${SIZE_MIN}..=${SIZE_MAX}` };
  }
  const canonical = match[2] === undefined ? String(width) : `${width}x${height}`;
  return { ok: true, width, height, canonical };
}

function validateEnum(spec: ParamSpec, text: string): ScalarResult {
  const known = ENUM_VALUES[spec.id];
  const allowed = known ?? parseAllowedEnumText(spec.allowedText);
  if (allowed === null || allowed.length === 0) {
    return fail("enum_unavailable", "no verified allowed values for this parameter");
  }
  if (!allowed.includes(text)) {
    return fail("not_in_enum", `value must be one of: ${allowed.join(" | ")}`);
  }
  return { ok: true, canonical: text };
}

/** Fallback: split `allowed_values_or_range` on `|` (only used for unknown enum ids). */
export function parseAllowedEnumText(allowedText: string): string[] | null {
  if (!allowedText.includes("|")) return null;
  const parts = allowedText
    .split("|")
    .map((entry) => entry.trim().replace(/^["'`]|["'`]$/g, ""))
    .filter((entry) => entry !== "" && !entry.includes(" "));
  return parts.length > 0 ? parts : null;
}

function validateEnumOrPair(text: string): ScalarResult {
  const trimmed = text.trim();
  if (NAMED_VIEWS.includes(trimmed)) return { ok: true, canonical: trimmed };
  const parts = trimmed.split(",");
  if (parts.length !== 2) {
    return fail("not_view_or_pair", 'value must be a named view or "YAW,PITCH"');
  }
  const numbers = parts.map((part) => parseFiniteNumber(part));
  if (numbers.some((value) => value === null)) {
    return fail("not_view_or_pair", 'value must be a named view or two finite numbers "YAW,PITCH"');
  }
  return { ok: true, canonical: `${numbers[0]},${numbers[1]}` };
}

function csvItemRule(spec: ParamSpec): (item: string) => ScalarResult {
  if (spec.id === "bake.maps") {
    return (item: string) =>
      BAKE_MAPS.includes(item) ? { ok: true, canonical: item } : fail("not_in_enum", `map must be one of: ${BAKE_MAPS.join(", ")}`);
  }
  // default item rule: named view or YAW,PITCH (look.views)
  return validateEnumOrPair;
}

function validateVec(text: string, arity: number): ScalarResult {
  const parts = text.split(",");
  if (parts.length !== arity) return fail("wrong_component_count", `value must be exactly ${arity} comma-separated numbers`);
  const numbers = parts.map((part) => parseFiniteNumber(part));
  if (numbers.some((value) => value === null)) return fail("not_finite", "every component must be a finite number");
  return { ok: true, canonical: numbers.join(",") };
}

function validateRangeSpec(text: string): ScalarResult {
  const trimmed = text.trim();
  const eq = trimmed.indexOf("=");
  if (eq <= 0) return fail("bad_range_spec", "value must be NAME=A,B,C or NAME=LOW..HIGH");
  const name = trimmed.slice(0, eq);
  const rest = trimmed.slice(eq + 1);
  if (!RANGE_SPEC_NAME.test(name)) return fail("bad_range_name", "NAME must match ^[A-Za-z0-9_-]+$");
  if (rest.includes("..")) {
    const [lowText, highText, extra] = rest.split("..");
    if (extra !== undefined || lowText === undefined || highText === undefined) {
      return fail("bad_range_spec", "range form must be NAME=LOW..HIGH");
    }
    const low = parseFiniteNumber(lowText);
    const high = parseFiniteNumber(highText);
    if (low === null || high === null) return fail("not_finite", "range bounds must be finite numbers");
    if (!(low < high)) return fail("bad_range_order", "range form requires LOW < HIGH");
    return { ok: true, canonical: `${name}=${low}..${high}`, isRange: true, variants: 0 };
  }
  const items = rest.split(",");
  if (items.length < 1) return fail("bad_range_spec", "list form needs at least one value");
  const numbers = items.map((item) => parseFiniteNumber(item));
  if (numbers.some((value) => value === null)) return fail("not_finite", "list values must be finite numbers");
  if (numbers.length > MAX_VARIANTS) {
    return fail("too_many_variants", `list form may not exceed ${MAX_VARIANTS} values`);
  }
  return { ok: true, canonical: `${name}=${numbers.join(",")}`, isRange: false, variants: numbers.length };
}

function isNameLike(spec: ParamSpec): boolean {
  const text = spec.allowedText.toLowerCase();
  if (text.includes("substring")) return false;
  return text.includes("part name") || text.includes("object name");
}

/** Validate one scalar value (already unwrapped from a repeatable array). */
export function validateScalar(spec: ParamSpec, raw: unknown): ScalarResult {
  if (spec.kind === "switch" || spec.type === "boolean") {
    if (typeof raw !== "boolean") return fail("not_boolean", "switch value must be true or false");
    return { ok: true, canonical: raw ? "true" : "false" };
  }

  const text = toText(raw);
  if (text === null) return fail("wrong_type", `value must be a ${spec.type}`);
  if (text.includes("\u0000")) return fail("nul_byte", "value must not contain NUL");
  const trimmed = text.trim();
  if (trimmed === "") return fail("empty_value", "value must not be empty");

  switch (spec.type) {
    case "path": {
      if (trimmed.length > 1024) return fail("too_long", "path value is too long");
      if (trimmed.startsWith("-")) return fail("leading_dash", "path value must not start with '-'");
      const normalized = trimmed.replace(/\\/g, "/");
      if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
        return fail("path_must_be_relative", "path values must be root-relative");
      }
      if (normalized.split("/").some((segment) => segment === "..")) {
        return fail("path_traversal", "path value must not contain '..' segments");
      }
      return { ok: true, canonical: trimmed };
    }
    case "size": {
      const parsed = parseSize(trimmed);
      if (!parsed.ok) return fail("invalid_size", parsed.message);
      return { ok: true, canonical: parsed.canonical };
    }
    case "integer": {
      const parsed = parseInteger(trimmed);
      if (parsed === null) return fail("not_integer", "value must be an integer literal");
      return { ok: true, canonical: String(parsed) };
    }
    case "number": {
      const parsed = parseFiniteNumber(trimmed);
      if (parsed === null) return fail("not_finite", "value must be a finite decimal number");
      return { ok: true, canonical: trimmed };
    }
    case "string": {
      if (trimmed.length > MAX_STRING_LENGTH) {
        return fail("too_long", `value must be at most ${MAX_STRING_LENGTH} characters`);
      }
      if (isNameLike(spec) && !NAME_PATTERN.test(trimmed)) {
        return fail("bad_name", "name must match ^[A-Za-z0-9_-]+$");
      }
      if (trimmed.startsWith("-")) return fail("leading_dash", "value must not start with '-'");
      return { ok: true, canonical: trimmed };
    }
    case "enum":
      return validateEnum(spec, trimmed);
    case "enum-or-pair":
      return validateEnumOrPair(trimmed);
    case "csv-enum": {
      const rule = csvItemRule(spec);
      const items = trimmed.split(",");
      if (items.length === 0) return fail("empty_value", "value must not be empty");
      const canonical: string[] = [];
      for (const rawItem of items) {
        const item = rawItem.trim();
        if (item === "") return fail("empty_item", "comma list must not contain empty items");
        const result = rule(item);
        if (!result.ok || result.canonical === undefined) {
          return fail(result.code ?? "invalid_item", result.message ?? "invalid item");
        }
        canonical.push(result.canonical);
      }
      return { ok: true, canonical: canonical.join(",") };
    }
    case "vec2":
      return validateVec(trimmed, 2);
    case "vec3":
      return validateVec(trimmed, 3);
    case "range-spec":
      return validateRangeSpec(trimmed);
    default:
      return fail("unsupported_type", `parameter type '${spec.type}' is not supported by the argv builder`);
  }
}

export interface ParamValidation {
  ok: boolean;
  values: string[] | null;
  violations: Array<{ code: string; message: string }>;
  variants: number;
  hasRange: boolean;
}

/** Validate a whole parameter value (scalar, array for repeatable, switch). */
export function validateParamValue(spec: ParamSpec, raw: unknown): ParamValidation {
  const violations: Array<{ code: string; message: string }> = [];
  if (spec.kind === "switch") {
    if (raw !== true && raw !== false) {
      violations.push({ code: "not_boolean", message: "switch value must be true or false" });
      return { ok: false, values: null, violations, variants: 0, hasRange: false };
    }
    return { ok: true, values: raw === true ? ["true"] : null, violations, variants: 0, hasRange: false };
  }

  if (Array.isArray(raw)) {
    if (!spec.repeatable) {
      violations.push({ code: "not_repeatable", message: "parameter is not repeatable; pass a single value" });
      return { ok: false, values: null, violations, variants: 0, hasRange: false };
    }
    if (raw.length === 0) {
      violations.push({ code: "empty_array", message: "repeatable parameter needs at least one element" });
      return { ok: false, values: null, violations, variants: 0, hasRange: false };
    }
    const canonical: string[] = [];
    let variants = 0;
    let hasRange = false;
    for (const element of raw) {
      const result = validateScalar(spec, element);
      if (!result.ok || result.canonical === undefined) {
        violations.push({ code: result.code ?? "invalid_value", message: result.message ?? "invalid value" });
        continue;
      }
      canonical.push(result.canonical);
      variants += result.variants ?? 0;
      if (result.isRange === true) hasRange = true;
    }
    return { ok: violations.length === 0, values: canonical, violations, variants, hasRange };
  }

  const result = validateScalar(spec, raw);
  if (!result.ok || result.canonical === undefined) {
    violations.push({ code: result.code ?? "invalid_value", message: result.message ?? "invalid value" });
    return { ok: false, values: null, violations, variants: 0, hasRange: false };
  }
  return {
    ok: true,
    values: [result.canonical],
    violations,
    variants: result.variants ?? 0,
    hasRange: result.isRange === true,
  };
}