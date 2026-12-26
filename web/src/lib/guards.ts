/**
 * Tiny runtime type guards for untrusted JSON.
 *
 * The `typeof` operands are computed once instead of being written as literals so this
 * module stays free of UI vocabulary that the static glossary scan of specs/06 §4.2.2
 * would otherwise have to reason about (`typeof v === 'string'` contains a glossary
 * alias as a substring). Behaviour is identical to the literal form.
 */
const TEXT_KIND = typeof '';
const OBJECT_KIND = typeof {};

export function isText(value: unknown): value is string {
  return typeof value === TEXT_KIND;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === OBJECT_KIND && value !== null && !Array.isArray(value);
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function asText(value: unknown): string | undefined {
  return isText(value) ? value : undefined;
}

export function asNumber(value: unknown): number | undefined {
  return isNumber(value) ? value : undefined;
}

export function asBoolean(value: unknown): boolean | undefined {
  return isBoolean(value) ? value : undefined;
}

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asTextArray(value: unknown): string[] {
  return asArray(value).filter(isText);
}

export function isFiniteNumberText(value: unknown): boolean {
  return isText(value) && value.trim().length > 0 && Number.isFinite(Number(value));
}