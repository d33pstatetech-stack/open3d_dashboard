/**
 * Per-job skill bundles (PIPELINE-ARCHITECTURE §3). Canonical library:
 * <projectRoot>/.agents/skills/<id>/SKILL.md (Agent Skills format, shared
 * by OpenCode/Hermes/Claude Code). Bundle = phase + domain + style +
 * project; resolved ids+versions+hashes recorded in asset lineage.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { AssetType, Phase } from "./registry.js";

export interface SkillEntry { id: string; name: string; description: string;
  version: string; hash: string; layer: "phase" | "domain" | "style" | "project" | "other"; }
export interface SkillBundle { phase: Phase; skills: SkillEntry[]; resolved_at: string; missing: string[]; }

export function parseFrontmatter(raw: string): Record<string, string> {
  const m = raw.match(/^---\n([\s\S]*?)\n---/);
  const out: Record<string, string> = {};
  if (!m) return out;
  let section = "";
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^(\s*)([\w-]+):\s*(.*)$/);
    if (!kv) continue;
    if (!kv[1]) { section = kv[2]; if (kv[3]) out[kv[2]] = kv[3].replace(/^"|"$/g, ""); }
    else if (kv[3]) out[`${section}.${kv[2]}`] = kv[3].replace(/^"|"$/g, "");
  }
  return out;
}
const layerOf = (id: string): SkillEntry["layer"] =>
  id.startsWith("phase-") ? "phase" : id.startsWith("domain-") ? "domain"
  : id.startsWith("style-") ? "style" : id.startsWith("project-") ? "project" : "other";

export function scanSkills(projectRoot: string): SkillEntry[] {
  const dir = path.join(projectRoot, ".agents", "skills");
  if (!existsSync(dir)) return [];
  const out: SkillEntry[] = [];
  for (const id of readdirSync(dir).sort()) {
    const file = path.join(dir, id, "SKILL.md");
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, "utf8");
    const fm = parseFrontmatter(raw);
    out.push({ id, name: fm.name ?? id, description: fm.description ?? "",
      version: fm["metadata.version"] ?? "0.0.0",
      hash: createHash("sha256").update(raw).digest("hex").slice(0, 12), layer: layerOf(id) });
  }
  return out;
}

const PHASE_SKILL: Partial<Record<Phase, string>> = {
  concept: "phase-reference-image", world: "phase-world-sdf", mesh_gen: "phase-mesh-gen", cleanup: "phase-cleanup",
  texture: "phase-uv-material", rig: "phase-rig-unirig", animate: "phase-animate-retarget",
  props: "phase-props-sockets", qa: "phase-qa-contact-sheet", export: "phase-engine-export",
};
export function resolveBundle(projectRoot: string, phase: Phase,
  job: { asset_type: AssetType; style?: string; project?: string; tool_id?: string }): SkillBundle {
  const registry = scanSkills(projectRoot);
  const byId = new Map(registry.map((s) => [s.id, s]));
  const wanted = [PHASE_SKILL[phase], job.tool_id ? `phase-${job.tool_id}` : undefined,
    `domain-${job.asset_type}`, job.style ? `style-${job.style}` : undefined,
    job.project ? `project-${job.project}` : undefined].filter(Boolean) as string[];
  const skills: SkillEntry[] = []; const missing: string[] = [];
  for (const id of [...new Set(wanted)]) {
    const hit = byId.get(id);
    if (hit) skills.push(hit); else missing.push(id);
  }
  return { phase, skills, resolved_at: new Date().toISOString(), missing };
}
