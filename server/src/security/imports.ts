/**
 * Static import scan for `.rhai` models.
 *
 * GeoMeshy does NOT contain imports. The Rhai module resolver
 * (`FileModuleResolver::new_with_path(dir)`, rhai 1.27.0) resolves relative
 * specifiers against the base directory without rejecting `..`, accepts
 * absolute paths verbatim, and never canonicalises or prefix-checks, so
 * `import "../other/model"` or `import "/abs/model"` loads and runs a file
 * outside every allowlisted root. Verified on the real binary: a model in
 * `/tmp/rhiescape/inner/` importing `"../outer/evil"` built successfully and
 * produced a part named `escaped-outside-model-dir`
 * (`docs/cli-captures/import-escape-verification.txt`).
 *
 * The control plane therefore scans the model and every transitively imported
 * `.rhai` before spawning and refuses `..` or absolute import components.
 */
import path from "node:path";

export interface ImportViolation {
  code: "parent_import" | "absolute_import" | "outside_root";
  file: string;
  specifier: string;
  message: string;
}

export interface ImportScan {
  violations: ImportViolation[];
  scanned: string[];
}

/**
 * Rhai file import: `import "specifier" as alias;`.
 *
 * The scanner is a small lexer rather than a line-anchored regex: Rhai accepts
 * imports in the middle of a line, with any whitespace/newlines between tokens,
 * and accepts several string literal forms. Comments and unrelated string
 * literals are skipped so `import` text in a comment or doc string is not
 * mistaken for a module load, while a real import token is always collected.
 */
function skipSpaceAndComments(source: string, start: number): number {
  let i = start;
  while (i < source.length) {
    const ch = source[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      i += 1;
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      i += 2;
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      i += 2;
      let depth = 1;
      while (i < source.length && depth > 0) {
        if (source[i] === "/" && source[i + 1] === "*") {
          depth += 1;
          i += 2;
        } else if (source[i] === "*" && source[i + 1] === "/") {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      continue;
    }
    break;
  }
  return i;
}

/** Read a quoted literal starting at `start`; returns the raw value or null when unterminated/on one line. */
function readQuoted(source: string, start: number): { value: string; end: number } | null {
  const quote = source[start];
  if (quote !== '"' && quote !== "'" && quote !== "`") return null;
  let i = start + 1;
  let value = "";
  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\" && i + 1 < source.length) {
      value += source[i + 1];
      i += 2;
      continue;
    }
    if (ch === quote) return { value, end: i + 1 };
    if (ch === "\n" || ch === "\r") return null;
    value += ch;
    i += 1;
  }
  return null;
}

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_]/;

export function importSpecifiers(source: string): string[] {
  const text = source.replace(/^\uFEFF/, "");
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i] as string;
    // Skip comments and non-import string literals.
    if (ch === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
      i = skipSpaceAndComments(text, i);
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const literal = readQuoted(text, i);
      i = literal ? literal.end : i + 1;
      continue;
    }
    if (!IDENT_START.test(ch)) {
      i += 1;
      continue;
    }
    let end = i + 1;
    while (end < text.length && IDENT_PART.test(text[end] as string)) end += 1;
    const word = text.slice(i, end);
    if (word !== "import") {
      i = end;
      continue;
    }
    let cursor = skipSpaceAndComments(text, end);
    const spec = readQuoted(text, cursor);
    if (!spec) {
      i = end;
      continue;
    }
    out.push(spec.value);
    cursor = skipSpaceAndComments(text, spec.end);
    // Optional `as <ident>`; advance past it so alias tokens are not rescanned.
    if (text.startsWith("as", cursor) && !IDENT_PART.test(text[cursor + 2] ?? "")) {
      const afterAs = skipSpaceAndComments(text, cursor + 2);
      if (IDENT_START.test(text[afterAs] ?? "")) {
        let aliasEnd = afterAs + 1;
        while (aliasEnd < text.length && IDENT_PART.test(text[aliasEnd] as string)) aliasEnd += 1;
        cursor = aliasEnd;
      }
    }
    i = cursor;
  }
  return out;
}

export function hasParentSegment(specifier: string): boolean {
  return specifier.split(/[\\/]/).some((segment) => segment === "..");
}

/**
 * @param read  reads a file, or returns null when it cannot be read
 * @param isAllowed  tells whether a resolved path is inside an allowlisted root
 */
export function scanImports(
  entry: string,
  read: (file: string) => string | null,
  isAllowed: (file: string) => boolean,
): ImportScan {
  const violations: ImportViolation[] = [];
  const scanned: string[] = [];
  const seen = new Set<string>();

  const visit = (file: string): void => {
    const canonical = path.resolve(file);
    if (seen.has(canonical)) return;
    seen.add(canonical);
    scanned.push(canonical);
    const source = read(canonical);
    if (source === null) return;
    for (const specifier of importSpecifiers(source)) {
      if (path.isAbsolute(specifier)) {
        violations.push({
          code: "absolute_import",
          file: canonical,
          specifier,
          message: `absolute import "${specifier}" is refused: GeoMeshy would load it verbatim, outside any allowlisted root`,
        });
        continue;
      }
      if (hasParentSegment(specifier)) {
        violations.push({
          code: "parent_import",
          file: canonical,
          specifier,
          message: `import "${specifier}" leaves the model directory and is refused: GeoMeshy's module resolver does not contain imports`,
        });
        continue;
      }
      const resolved = path.resolve(path.dirname(canonical), specifier);
      if (!isAllowed(resolved)) {
        violations.push({
          code: "outside_root",
          file: canonical,
          specifier,
          message: `import "${specifier}" resolves outside every allowlisted root`,
        });
        continue;
      }
      // Rhai's file resolver accepts the specifier as written and also with a
      // `.rhai` suffix, so the scan has to look for both.
      const target = read(resolved) !== null ? resolved : `${resolved}.rhai`;
      visit(target);
    }
  };

  visit(entry);
  return { violations, scanned };
}
