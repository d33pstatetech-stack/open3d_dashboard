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

/** Rhai file import: `import "specifier" as alias;` */
const IMPORT_PATTERN = /^[ \t]*import[ \t]+"([^"]+)"[ \t]+as[ \t]+\w+[ \t]*;?[ \t]*$/gm;

export function importSpecifiers(source: string): string[] {
  const out: string[] = [];
  for (const match of source.replace(/^\uFEFF/, "").matchAll(IMPORT_PATTERN)) {
    const specifier = match[1];
    if (specifier) out.push(specifier);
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
