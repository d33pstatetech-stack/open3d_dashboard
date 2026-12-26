/**
 * Frozen cross-field and range constraints (specs/01-architecture.md section 10.3).
 * Pure functions over canonical validated values:
 *   key absent      -> parameter not provided
 *   value `null`    -> switch provided as false
 *   value `string[]`-> canonical value(s), `["true"]` for a switch set to true
 */
import { BAKE_MAPS, MAX_VARIANTS, MAX_OUTPUT_PIXELS, SIZE_MAX, UV_SIZE_MIN, BAKE_SIZE_MAX } from "./values.js";
import type { Violation } from "./types.js";

export type CanonicalValues = Record<string, string[] | null>;

export interface ConstraintResult {
  violations: Violation[];
  warnings: string[];
}

interface RangeRule {
  min?: number;
  max?: number;
  /** value must be strictly greater than 0 */
  positive?: boolean;
  /** a violation is expected rather than a clamp warning */
  hard: boolean;
  message: string;
}

/** Verified hard ranges and GeoMeshy clamp ranges ([VF section 1]). */
export const RANGE_RULES: Record<string, RangeRule> = {
  "render.ss": { min: 1, max: 4, hard: true, message: "--ss must be 1..4" },
  "render.pixel-scale": { min: 1, max: 8, hard: true, message: "--pixel-scale must be 1..8" },
  "showcase.pixel-scale": { min: 1, max: 8, hard: true, message: "--pixel-scale must be 1..8" },
  "render.line": { min: 0, max: 4, hard: true, message: "--line must be 0..4" },
  "render.ink": { min: 0, max: 1, hard: true, message: "--ink must be 0..1" },
  "photo.samples": { min: 0, hard: true, message: "--samples must be a non-negative integer" },
  "turntable.samples": { min: 0, hard: true, message: "--samples must be a non-negative integer" },
  "vary.samples": { min: 0, hard: true, message: "--samples must be a non-negative integer" },
  "bake.samples": { min: 1, max: 4, hard: true, message: "--samples must be 1..4" },
  "vary.count": { min: 1, max: MAX_VARIANTS, hard: true, message: `--count must be 1..${MAX_VARIANTS}` },
  "uv.hard-angle": { min: 1, max: 180, hard: true, message: "--hard-angle must be 1..=180" },
  "bake.hard-angle": { min: 1, max: 180, hard: true, message: "--hard-angle must be 1..=180" },
  "uv.max-stretch": { min: 1, max: 4, hard: true, message: "--max-stretch must be 1..=4" },
  "bake.max-stretch": { min: 1, max: 4, hard: true, message: "--max-stretch must be 1..=4" },
  "bake.rays": { min: 1, max: 1024, hard: true, message: "--rays must be 1..1024" },
  "bake.ao-distance": { positive: true, hard: true, message: "--ao-distance must be positive" },
  "bake.cage": { positive: true, hard: true, message: "--cage must be positive" },
  "compare.min-triangle-ratio": { min: 0, max: 1, hard: true, message: "--min-triangle-ratio must be within 0..1" },
  "photo.zoom": { min: 0.01, hard: false, message: "--zoom below 0.01 is clamped up by GeoMeshy" },
  "turntable.zoom": { min: 0.01, hard: false, message: "--zoom below 0.01 is clamped up by GeoMeshy" },
  "vary.zoom": { min: 0.01, hard: false, message: "--zoom below 0.01 is clamped up by GeoMeshy" },
  "photo.fov": { min: 2, max: 120, hard: false, message: "--fov is clamped to 2..120 by GeoMeshy" },
  "turntable.fov": { min: 2, max: 120, hard: false, message: "--fov is clamped to 2..120 by GeoMeshy" },
  "vary.fov": { min: 2, max: 120, hard: false, message: "--fov is clamped to 2..120 by GeoMeshy" },
  "turntable.frames": { min: 2, max: 240, hard: false, message: "--frames is clamped to 2..240 by GeoMeshy" },
};

export const SIZE_BOUNDS: Record<string, { min: number; max: number }> = {
  "uv.size": { min: UV_SIZE_MIN, max: SIZE_MAX },
  "bake.size": { min: UV_SIZE_MIN, max: BAKE_SIZE_MAX },
};

export const BG_PARAMS = ["render.bg", "photo.bg", "turntable.bg", "vary.bg"] as const;

/** Verified `--preset dark-fantasy` implications ([VF section 1]). */
export const DARK_FANTASY_PRESET = {
  view: "45,-35.2643897",
  size: "960x816",
  bg: "0.075,0.059,0.106",
  sun: "-0.65,0.85,0.4",
  style: "toon",
  ss: "1",
  ink: "0.45",
  line: "0.7",
  pixelScale: "3",
} as const;

function first(values: CanonicalValues, id: string): string | null {
  const entry = values[id];
  if (entry === undefined || entry === null) return null;
  return entry.length > 0 ? (entry[0] ?? null) : null;
}

function isPresent(values: CanonicalValues, id: string): boolean {
  return values[id] !== undefined;
}

function numberOf(values: CanonicalValues, id: string): number | null {
  const text = first(values, id);
  if (text === null) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function isTrue(values: CanonicalValues, id: string): boolean {
  const value = values[id];
  return Array.isArray(value) && value[0] === "true";
}

function applyRangeRules(values: CanonicalValues, result: ConstraintResult): void {
  for (const [id, rule] of Object.entries(RANGE_RULES)) {
    if (!isPresent(values, id)) continue;
    const value = numberOf(values, id);
    if (value === null) continue;
    const outOfRange =
      (rule.min !== undefined && value < rule.min) ||
      (rule.max !== undefined && value > rule.max) ||
      (rule.positive === true && !(value > 0));
    if (!outOfRange) continue;
    if (rule.hard) {
      result.violations.push({ param_id: id, code: "out_of_range", message: rule.message });
    } else {
      result.warnings.push(rule.message);
    }
  }
}

function applySizeBounds(values: CanonicalValues, result: ConstraintResult): void {
  for (const [id, bounds] of Object.entries(SIZE_BOUNDS)) {
    const text = first(values, id);
    if (text === null) continue;
    const match = /^(\d+)(?:x(\d+))?$/.exec(text);
    if (!match) continue;
    const width = Number(match[1]);
    const height = match[2] === undefined ? width : Number(match[2]);
    if (width < bounds.min || height < bounds.min || width > bounds.max || height > bounds.max) {
      result.violations.push({
        param_id: id,
        code: "out_of_range",
        message: `texture size must be ${bounds.min}..=${bounds.max} per side`,
      });
    }
  }
}

function applyBackgroundBounds(values: CanonicalValues, result: ConstraintResult): void {
  for (const id of BG_PARAMS) {
    const text = first(values, id);
    if (text === null) continue;
    const components = text.split(",").map((part) => Number(part));
    if (components.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
      result.violations.push({ param_id: id, code: "out_of_range", message: "--bg components must each be 0..1" });
    }
  }
}

function applyPaddingBound(commandId: string, values: CanonicalValues, result: ConstraintResult): void {
  const paddingId = `${commandId}.padding`;
  if (!isPresent(values, paddingId)) return;
  const padding = numberOf(values, paddingId);
  if (padding === null) return;
  // Verified CLI default: padding = min(4, size/128).max(1); uv/bake size default 1024.
  const effectiveSize = numberOf(values, `${commandId}.size`) ?? 1024;
  const max = Math.floor(effectiveSize / 16);
  if (padding < 1 || padding > max) {
    result.violations.push({
      param_id: paddingId,
      code: "out_of_range",
      message: `--padding must be 1..=${max} for size ${effectiveSize}`,
    });
  }
}

function checkRender(values: CanonicalValues, result: ConstraintResult): void {
  const style = first(values, "render.style");
  const hasLine = isPresent(values, "render.line");
  const hasInk = isPresent(values, "render.ink");
  if ((hasLine || hasInk) && style !== "toon-advanced") {
    result.violations.push({
      param_id: hasLine ? "render.line" : "render.ink",
      code: "requires_style",
      message: "--line and --ink require --style toon-advanced",
    });
  }

  const hasPreset = isPresent(values, "render.preset");
  const hasPixelScale = isPresent(values, "render.pixel-scale");
  const pixelPath = hasPreset || hasPixelScale;
  if (pixelPath && isPresent(values, "render.ss") && numberOf(values, "render.ss") !== 1) {
    result.violations.push({
      param_id: "render.ss",
      code: "pixel_path_requires_ss_1",
      message: "the pixel path (--preset or --pixel-scale) requires --ss 1",
    });
  }

  if (pixelPath) {
    const scale = numberOf(values, "render.pixel-scale") ?? (hasPreset ? Number(DARK_FANTASY_PRESET.pixelScale) : null);
    const sizeText = first(values, "render.size");
    const match = sizeText === null ? null : /^(\d+)(?:x(\d+))?$/.exec(sizeText);
    const width = match ? Number(match[1]) : 512;
    const height = match ? Number(match[2] ?? match[1]) : 512;
    if (scale !== null && Number.isFinite(scale) && scale > 0) {
      if (width % scale !== 0 || height % scale !== 0) {
        result.violations.push({
          param_id: "render.pixel-scale",
          code: "pixel_size_not_divisible",
          message: `pixel output requires dimensions divisible by --pixel-scale (${width}x${height} / ${scale})`,
        });
      }
      if (width * scale * (height * scale) > MAX_OUTPUT_PIXELS) {
        result.violations.push({
          param_id: "render.pixel-scale",
          code: "too_many_output_pixels",
          message: `pixel output must not exceed ${MAX_OUTPUT_PIXELS} pixels`,
        });
      }
    }
  }

  if (hasPreset && first(values, "render.preset") === "dark-fantasy") {
    const conflicts: string[] = [];
    const compare = (id: string, expected: string): void => {
      const actual = first(values, id);
      if (actual !== null && actual !== expected) conflicts.push(`${id}=${actual} (preset implies ${expected})`);
    };
    compare("render.view", DARK_FANTASY_PRESET.view);
    compare("render.size", DARK_FANTASY_PRESET.size);
    compare("render.bg", DARK_FANTASY_PRESET.bg);
    compare("render.sun", DARK_FANTASY_PRESET.sun);
    compare("render.style", DARK_FANTASY_PRESET.style);
    compare("render.ss", DARK_FANTASY_PRESET.ss);
    compare("render.ink", DARK_FANTASY_PRESET.ink);
    compare("render.line", DARK_FANTASY_PRESET.line);
    compare("render.pixel-scale", DARK_FANTASY_PRESET.pixelScale);
    if (conflicts.length > 0) {
      result.warnings.push(
        `--preset dark-fantasy implies preset values; explicit flags override it: ${conflicts.join(", ")}`,
      );
    }
  }
}

function checkVary(values: CanonicalValues, result: ConstraintResult): void {
  const sets = values["vary.set"];
  if (sets === undefined || sets === null || sets.length === 0) {
    result.violations.push({ param_id: "vary.set", code: "required", message: "--set is required and repeatable" });
    return;
  }
  let hasRange = false;
  let product = 1;
  for (const element of sets) {
    const body = element.slice(element.indexOf("=") + 1);
    if (body.includes("..")) {
      hasRange = true;
      continue;
    }
    product *= body.split(",").length;
  }
  const count = numberOf(values, "vary.count");
  // Verified: any LOW..HIGH range or an explicit --count switches to sampling with
  // count default 12; MAX_VARIANTS = 48.
  const total = hasRange ? (count ?? 12) : product;
  if (total > MAX_VARIANTS) {
    result.violations.push({
      param_id: count !== null ? "vary.count" : "vary.set",
      code: "too_many_variants",
      message: `total variants must not exceed ${MAX_VARIANTS} (computed ${total})`,
    });
  }
}

function checkBake(values: CanonicalValues, result: ConstraintResult): void {
  const mapsText = first(values, "bake.maps");
  const maps = mapsText === null ? [...BAKE_MAPS] : mapsText.split(",");
  if (isTrue(values, "bake.ao-in-color") && !(maps.includes("color") && maps.includes("ao"))) {
    result.violations.push({
      param_id: "bake.ao-in-color",
      code: "ao_in_color_requires_maps",
      message: "--ao-in-color requires both color and ao in --maps",
    });
  }
  if (isPresent(values, "bake.maps")) {
    const invalid = maps.filter((map) => !BAKE_MAPS.includes(map));
    if (invalid.length > 0) {
      result.violations.push({
        param_id: "bake.maps",
        code: "not_in_enum",
        message: `--maps must be a subset of ${BAKE_MAPS.join(",")}`,
      });
    }
  }
}

export function checkCrossField(commandId: string, values: CanonicalValues): ConstraintResult {
  const result: ConstraintResult = { violations: [], warnings: [] };
  applyRangeRules(values, result);
  applySizeBounds(values, result);
  applyBackgroundBounds(values, result);

  if (commandId === "render") checkRender(values, result);
  if (commandId === "vary") checkVary(values, result);
  if (commandId === "bake") checkBake(values, result);
  if (commandId === "uv" || commandId === "bake") applyPaddingBound(commandId, values, result);
  if (commandId === "look" && isPresent(values, "look.views") && isPresent(values, "look.angle")) {
    result.warnings.push("--views or --angle replaces the model's own VIEWS; both are passed through");
  }
  return result;
}

/** Pure file-content checks used by the planner (bake normal map, compare, critic). */
export function modelDeclaresBuildHigh(text: string): boolean {
  return /\bfn\s+build_high\s*\(\s*\)/.test(text);
}

export function reportHasQualitySchema2(json: unknown): boolean {
  if (typeof json !== "object" || json === null) return false;
  const quality = (json as { quality?: unknown }).quality;
  if (typeof quality !== "object" || quality === null) return false;
  return (quality as { schema?: unknown }).schema === 2;
}

export function validateLandmarksJson(json: unknown): string | null {
  if (typeof json !== "object" || json === null) return "landmarks file must contain a JSON object";
  const record = json as Record<string, unknown>;
  for (const key of ["reference", "candidate"]) {
    const points = record[key];
    if (!Array.isArray(points)) return `landmarks.${key} must be an array of normalized 0..1 2D points`;
    for (const point of points) {
      if (!Array.isArray(point) || point.length !== 2) return `landmarks.${key} entries must be [x, y] pairs`;
      const [x, y] = point as unknown[];
      if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) {
        return `landmarks.${key} entries must be finite numbers`;
      }
      if (x < 0 || x > 1 || y < 0 || y > 1) return `landmarks.${key} entries must be normalized 0..1`;
    }
  }
  return null;
}