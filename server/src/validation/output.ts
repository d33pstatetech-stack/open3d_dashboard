/**
 * Output-path policy (specs/01-architecture.md section 10.4).
 * Every job receives an explicit `--out` inside an allowlisted writable root;
 * GeoMeshy's implicit `<model dir>/out` default is never relied on.
 */
export type OutKind = "dir" | "file" | "none";

export interface OutPolicy {
  kind: OutKind;
  exts: readonly string[];
  defaultExt: string | null;
}

const PNG = [".png"];
const GIF = [".gif"];
const MESH = [".glb", ".obj", ".stl"];

/** Verified per-command output kinds and extensions ([HELP], [CAP], specs/01 section 10.4). */
export const OUT_POLICY: Record<string, OutPolicy> = {
  build: { kind: "dir", exts: [], defaultExt: null },
  bake: { kind: "dir", exts: [], defaultExt: null },
  render: { kind: "file", exts: PNG, defaultExt: ".png" },
  look: { kind: "file", exts: PNG, defaultExt: ".png" },
  photo: { kind: "file", exts: PNG, defaultExt: ".png" },
  beauty: { kind: "file", exts: PNG, defaultExt: ".png" },
  vary: { kind: "file", exts: PNG, defaultExt: ".png" },
  uv: { kind: "file", exts: PNG, defaultExt: ".png" },
  showcase: { kind: "file", exts: PNG, defaultExt: ".png" },
  turntable: { kind: "file", exts: GIF, defaultExt: ".gif" },
  skin: { kind: "file", exts: [".glb"], defaultExt: ".glb" },
  compare: { kind: "file", exts: [".json"], defaultExt: ".json" },
  eval: { kind: "file", exts: MESH, defaultExt: ".glb" },
  critic: { kind: "none", exts: [], defaultExt: null },
  tools: { kind: "none", exts: [], defaultExt: null },
  api: { kind: "none", exts: [], defaultExt: null },
  run: { kind: "none", exts: [], defaultExt: null },
  mcp: { kind: "none", exts: [], defaultExt: null },
};

export function outPolicyFor(commandId: string): OutPolicy {
  return OUT_POLICY[commandId] ?? { kind: "none", exts: [], defaultExt: null };
}

export function outPathAllowed(commandId: string, outPath: string): { ok: boolean; message?: string } {
  const policy = outPolicyFor(commandId);
  if (policy.kind !== "file") return { ok: true };
  const lower = outPath.toLowerCase();
  if (policy.exts.some((ext) => lower.endsWith(ext))) return { ok: true };
  // `skin` and `eval` enforce the extension in GeoMeshy itself (case-sensitive check
  // in the CLI), so only the exact lowercase form is accepted here.
  if (policy.exts.some((ext) => outPath.endsWith(ext))) return { ok: true };
  return { ok: false, message: `--out must end in ${policy.exts.join(" | ")} for '${commandId}'` };
}

const STEM_PATTERN = /^[A-Za-z0-9._-]{1,96}$/;

export function sanitizeStem(stem: string | null | undefined, fallback: string): string {
  if (typeof stem === "string" && STEM_PATTERN.test(stem)) return stem;
  return fallback;
}

/** `outputs/<job id>/` for directory commands, a file inside it for file commands. */
export function defaultOutRel(jobId: string, commandId: string, stem: string | null): string {
  const policy = outPolicyFor(commandId);
  if (policy.kind === "none") return "";
  const base = `outputs/${jobId}`;
  if (policy.kind === "dir") return base;
  const safeStem = sanitizeStem(stem, commandId);
  return `${base}/${safeStem}${policy.defaultExt ?? ""}`;
}