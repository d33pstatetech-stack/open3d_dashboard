/**
 * Game-idea front end skeleton (PIPELINE-ARCHITECTURE §4): manifest
 * schema + validation, Q&A adapter interface (OpenCode first), DAG batch
 * planner with spend caps and failure routing. Planning is real;
 * execution rides the existing job spine (batch runner = next slice).
 */
import { ENGINE_TARGETS, type AssetType, type EngineTarget, type Phase, type QualityTarget } from "./registry.js";

export interface ManifestAsset {
  slug: string; asset_type: AssetType;
  brief: { subject: string; proportions?: string; scale_m?: number; palette?: string[];
    must_have?: string[]; must_not?: string[] };
  needs?: { rig?: boolean; clips?: string[]; props?: string[]; collider?: string;
    nav_agent?: boolean; modular?: boolean; navmesh?: boolean; materials?: string; socket?: string };
  depends_on?: string[]; priority?: number;
  pins?: Partial<Record<Phase, string>>;
  constraints?: { quality?: QualityTarget; interaction?: string };
}
export interface Manifest {
  game: string; engine_target: EngineTarget; style?: string;
  quality_target?: QualityTarget; spend_cap_usd: number; assets: ManifestAsset[];
}
const ASSET_TYPES = ["character","creature","prop","weapon","vehicle","building","environment","mechanical","world"];

export function validateManifest(m: unknown): { ok: boolean; errors: string[]; manifest?: Manifest } {
  const errors: string[] = [];
  const o = (m ?? {}) as Record<string, any>;
  if (!o.game || typeof o.game !== "string") errors.push("game: required string");
  if (!ENGINE_TARGETS.includes(o.engine_target)) errors.push(`engine_target: must be one of ${ENGINE_TARGETS.join("|")}`);
  if (typeof o.spend_cap_usd !== "number" || o.spend_cap_usd < 0) errors.push("spend_cap_usd: required non-negative number");
  if (!Array.isArray(o.assets) || !o.assets.length) errors.push("assets: required non-empty array");
  const slugs = new Set<string>();
  for (const [i, a] of (Array.isArray(o.assets) ? o.assets : []).entries()) {
    const at = `assets[${i}]`;
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(a?.slug ?? "")) errors.push(`${at}.slug: invalid`);
    else if (slugs.has(a.slug)) errors.push(`${at}.slug: duplicate ${a.slug}`);
    else slugs.add(a.slug);
    if (!ASSET_TYPES.includes(a?.asset_type)) errors.push(`${at}.asset_type: invalid`);
    if (!a?.brief?.subject) errors.push(`${at}.brief.subject: required`);
  }
  for (const a of Array.isArray(o.assets) ? o.assets : [])
    for (const dep of a?.depends_on ?? [])
      if (!slugs.has(dep)) errors.push(`${a.slug}.depends_on: unknown asset ${dep}`);
  // Cycle check (Kahn).
  if (!errors.length) {
    const indeg = new Map([...slugs].map((s) => [s, 0]));
    for (const a of o.assets) for (const d of a.depends_on ?? []) indeg.set(a.slug, (indeg.get(a.slug) ?? 0) + 1);
    const queue = [...indeg].filter(([, n]) => n === 0).map(([s]) => s);
    let seen = 0;
    while (queue.length) { const s = queue.shift()!; seen++;
      for (const a of o.assets) if ((a.depends_on ?? []).includes(s)) {
        indeg.set(a.slug, (indeg.get(a.slug) ?? 1) - 1);
        if (indeg.get(a.slug) === 0) queue.push(a.slug); } }
    if (seen !== slugs.size) errors.push("depends_on: cycle detected");
  }
  return errors.length ? { ok: false, errors } : { ok: true, errors, manifest: o as Manifest };
}

/** Per-phase known costs (measured, asset_pipeline runbook). */
export const PHASE_COST_USD: Partial<Record<Phase, number>> = { mesh_gen: 0.05, rig: 0.08 };
export interface BatchPlan {
  waves: string[][]; estimated_spend_usd: number; spend_cap_usd: number;
  within_cap: boolean; per_asset: Array<{ slug: string; phases: Phase[]; est_usd: number }>;
  failure_policy: string;
}
export function phasesFor(a: ManifestAsset): Phase[] {
  // World assets are SDF scene graphs: author -> dress -> QA pair -> bake/export.
  if (a.asset_type === "world") return ["world", "texture", "qa", "export"];
  const phases: Phase[] = ["mesh_gen", "cleanup"];
  if (a.needs?.materials || a.asset_type === "environment" || a.asset_type === "building") phases.push("texture");
  if (a.needs?.rig) phases.push("rig");
  if (a.needs?.clips?.length) phases.push("animate");
  if (a.needs?.props?.length || a.needs?.socket) phases.push("props");
  phases.push("qa", "export");
  return phases;
}
export function planBatch(m: Manifest): BatchPlan {
  const per_asset = m.assets.map((a) => {
    const phases = phasesFor(a);
    const seeds = (a.constraints?.quality ?? m.quality_target) === "hero" ? 3 : 1;
    const est = phases.reduce((sum, p) => sum + (PHASE_COST_USD[p] ?? 0) * (p === "mesh_gen" ? seeds : 1), 0);
    return { slug: a.slug, phases, est_usd: Math.round(est * 100) / 100 };
  });
  const done = new Set<string>(); const waves: string[][] = [];
  const sorted = [...m.assets].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
  while (done.size < m.assets.length) {
    const wave = sorted.filter((a) => !done.has(a.slug)
      && (a.depends_on ?? []).every((d) => done.has(d))).map((a) => a.slug);
    if (!wave.length) break; // cycle: validation catches this upstream
    waves.push(wave); wave.forEach((s) => done.add(s));
  }
  const total = Math.round(per_asset.reduce((a, x) => a + x.est_usd, 0) * 100) / 100;
  return { waves, estimated_spend_usd: total, spend_cap_usd: m.spend_cap_usd,
    within_cap: total <= m.spend_cap_usd, per_asset,
    failure_policy: "phase failure -> fallback tool / back one phase, max 3 loops, then asset parked needs_decision; batch continues; hard stop at spend cap pauses queue" };
}

/** Q&A protocol (§4.2): dashboard owns schema; agents are adapters. */
export interface QaQuestion { id: string; prompt: string; options?: string[]; default?: string; }
export type QaEvent = { type: "question"; question: QaQuestion }
  | { type: "spec_draft"; markdown: string }
  | { type: "manifest"; manifest: unknown };
export interface QaAdapter {
  id: "opencode" | "hermes" | "claude-task-packet";
  /** STUB: real transport wiring is slice 4; interface + packet shape are final. */
  startSession(idea: string, skillBundleIds: string[]): AsyncIterable<QaEvent>;
}
export const QA_QUESTIONS: QaQuestion[] = [
  { id: "genre_camera", prompt: "Genre and camera?", options: ["fps","third-person","isometric","side-scroller","top-down"] },
  { id: "engine_target", prompt: "Engine target?", options: [...ENGINE_TARGETS], default: "threejs" },
  { id: "art_style", prompt: "Art style + reference titles?" },
  { id: "scope", prompt: "Scope: hero assets or modular kit?", options: ["hero","kit","mixed"], default: "mixed" },
  { id: "roster", prompt: "Character roster?" },
  { id: "environments", prompt: "Environments?" },
  { id: "props_weapons", prompt: "Props/weapons?" },
  { id: "animation", prompt: "Animation needs (clips per character)?" },
  { id: "quality_target", prompt: "Quality target?", options: ["draft","standard","hero"], default: "standard" },
  { id: "budget", prompt: "Time/spend budget? (spend cap USD)", default: "5" },
  { id: "interaction", prompt: "Interaction appetite?", options: ["auto","gates","hands_on"], default: "gates" },
];
export function opencodeAdapter(baseUrl = process.env.OPENCODE_BASE_URL ?? "http://127.0.0.1:4096"): QaAdapter {
  return { id: "opencode",
    async *startSession(idea, skillBundleIds) {
      // STUB transport: emits the bundled Q&A; answers -> ScaleDown Extract
      // -> validateManifest is wired in routes. Real `opencode serve`
      // session streaming lands in slice 4.
      void baseUrl; void idea; void skillBundleIds;
      for (const question of QA_QUESTIONS) yield { type: "question", question };
    } };
}
