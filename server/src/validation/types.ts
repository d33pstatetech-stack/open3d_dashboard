/** Shared validation types. */
export interface Violation {
  param_id: string;
  code: string;
  message: string;
}

export interface ParamSpec {
  id: string;
  flag: string;
  kind: "value" | "switch";
  repeatable: boolean;
  type: string;
  required: boolean;
  /** `allowed_values_or_range` text from [CAP]; used only as a fallback hint. */
  allowedText: string;
}

export type ParamSource = "user" | "default" | "system1";

export interface ResolvedParam {
  id: string;
  flag: string;
  kind: "value" | "switch";
  repeatable: boolean;
  /** canonical argv value(s); null for a switch */
  values: string[] | null;
  value: unknown;
  source: ParamSource;
  locked: boolean;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}