/**
 * Tool registry + router (PIPELINE-ARCHITECTURE §1.0, §2).
 * Capability declarations per tool; selection = hard filters -> domain
 * rules -> weighted scoring, with BM25 recall over registry cards.
 * User pins always win; a pin violating a hard filter warns, never
 * silently substitutes.
 */
export type Phase = "concept" | "mesh_gen" | "cleanup" | "texture" | "rig" | "animate" | "props" | "qa" | "export";
export type AssetType = "character" | "creature" | "prop" | "weapon" | "vehicle" | "building" | "environment" | "mechanical";
export type QualityTarget = "draft" | "standard" | "hero";
export type Interaction = "auto" | "gates" | "hands_on";
export type EngineTarget = "threejs" | "opengame" | "unity" | "godot" | "foreplay" | "render" | "print";
export const ENGINE_TARGETS: EngineTarget[] = ["threejs", "opengame", "unity", "godot", "foreplay", "render", "print"];

export interface ToolDecl {
  id: string; label: string; phases: Phase[]; asset_types: AssetType[] | "*";
  styles: string[]; host: "local" | "modal" | "desktop" | "runtime";
  profile: { speed: "fast" | "medium" | "slow"; quality_ceiling: QualityTarget;
    interaction: "L0" | "L1" | "L2" | "L3"; editability: "none" | "params" | "full";
    deterministic: boolean; cost_usd: number; gpu: boolean };
  contracts: { in: string[]; out: string[] };
  license: string; when_to_use: string; boundary_cases: string;
  /** Adapter slot exists in dashboard registry but tool not wired yet. */
  slot_only?: boolean;
}

const T = (t: ToolDecl) => t;
export const TOOL_REGISTRY: ToolDecl[] = [
  T({ id: "trellis2", label: "TRELLIS.2 (Modal)", phases: ["mesh_gen"], asset_types: ["character","creature","prop","weapon","vehicle"],
    styles: ["realistic","stylized"], host: "modal",
    profile: { speed: "slow", quality_ceiling: "hero", interaction: "L1", editability: "none", deterministic: true, cost_usd: 0.05, gpu: true },
    contracts: { in: ["ref.png"], out: ["raw.glb"] }, license: "MIT (DINOv3 dep unverified)",
    when_to_use: "Organic/character hero mesh from reference image, baked PBR",
    boundary_cases: "NOT exact-dimension mechanical (Sculta); NOT editable source (GeoMeshy); NOT watertight/printable" }),
  T({ id: "geomeshy", label: "GeoMeshy", phases: ["concept","mesh_gen","cleanup","texture","rig","animate"],
    asset_types: ["building","environment","vehicle","prop","mechanical"], styles: ["stylized","realistic"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: [".geo/.rhai script"], out: ["model.glb","report.json"] }, license: "MIT",
    when_to_use: "Scripted procedural structured assets: named parts, LOD, collision, parametric variants",
    boundary_cases: "NOT hero organic fidelity from photo (TRELLIS.2); NOT exact CAD dims (Sculta)" }),
  T({ id: "sculta", label: "Sculta", phases: ["concept","mesh_gen"], asset_types: ["mechanical","prop"], styles: ["realistic"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["sculta-pipe script"], out: ["model.glb","model.step","model.stl"] }, license: "MIT (pin version; older GPL-3.0 material)",
    when_to_use: "Watertight hard-surface/mechanical solids, exact dims, STEP, printable, fast blockout",
    boundary_cases: "NOT characters/organic; NOT sculpt/rig; weak UVs (triplanar or Blender unwrap)" }),
  T({ id: "mapsynth", label: "MapSynth", phases: ["texture"], asset_types: ["environment","building","prop","vehicle","mechanical"],
    styles: ["realistic","stylized"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L0", editability: "params", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["preset","seed"], out: ["albedo.png","normal.png","roughness.png","height.png"] }, license: "MPL-2.0",
    when_to_use: "Tileable PBR for environment/prop surfaces; texturing untextured GeoMeshy/Sculta output; retexture/variants",
    boundary_cases: "NOT character skin/face (TRELLIS baked/Blender paint); NOT unique non-tileable hero surfaces",
    slot_only: false }),
  T({ id: "blender", label: "Blender (human)", phases: ["concept","mesh_gen","cleanup","texture","rig","animate"],
    asset_types: "*", styles: ["realistic","stylized","toon"], host: "desktop",
    profile: { speed: "slow", quality_ceiling: "hero", interaction: "L3", editability: "full", deterministic: false, cost_usd: 0, gpu: false },
    contracts: { in: ["anything"], out: [".blend","model.glb"] }, license: "GPL",
    when_to_use: "Manual DCC finishing: retopo, UV, bake, sculpt fixes, hero polish",
    boundary_cases: "NOT batch throughput; NOT deterministic script work" }),
  T({ id: "blender-mcp", label: "Blender MCP (agent)", phases: ["mesh_gen","cleanup","texture","rig","animate"],
    asset_types: "*", styles: ["realistic","stylized"], host: "desktop",
    profile: { speed: "medium", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: false, cost_usd: 0, gpu: false },
    contracts: { in: ["agent python"], out: ["model.glb"] }, license: "GPL-3.0+ (MCP); unauthenticated socket, localhost only",
    when_to_use: "Agent-driven Blender: appendage/skirt bones, scripted retopo/bake, batch ops",
    boundary_cases: "NOT unattended on untrusted input; NOT final hero polish without review" }),
  T({ id: "unirig", label: "UniRig (Modal)", phases: ["rig"], asset_types: ["character","creature"], styles: ["realistic","stylized"], host: "modal",
    profile: { speed: "slow", quality_ceiling: "standard", interaction: "L0", editability: "none", deterministic: false, cost_usd: 0.08, gpu: true },
    contracts: { in: ["clean.glb"], out: ["rigged.glb"] }, license: "MIT incl. weights",
    when_to_use: "Auto-rig biped/quadruped-ish characters; rename+weight repair mandatory after",
    boundary_cases: "NOT mechanical articulation; no tail/ear/skirt bones" }),
  T({ id: "mesh2motion", label: "Mesh2Motion clips", phases: ["animate"], asset_types: ["character","creature"], styles: ["realistic","stylized"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L0", editability: "params", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["renamed rigged.glb","clip.bvh"], out: ["animated.glb"] }, license: "MIT code / CC0 assets",
    when_to_use: "CC0 human clip retarget; neutral-pose calibration mandatory",
    boundary_cases: "In-place clips; armed locomotion needs dedicated clips" }),
  T({ id: "gltf-transform", label: "glTF Transform", phases: ["cleanup","qa","export"], asset_types: "*", styles: ["*"], host: "local",
    profile: { speed: "fast", quality_ceiling: "standard", interaction: "L0", editability: "params", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["model.glb"], out: ["model_web.glb","stats.json"] }, license: "MIT",
    when_to_use: "Packaging/optimization/validation, every asset final step",
    boundary_cases: "NOT decimation/LOD (UV seams block simplify, measured)" }),
  T({ id: "threejs", label: "three.js runtime", phases: ["qa","export"], asset_types: "*", styles: ["*"], host: "runtime",
    profile: { speed: "fast", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: false },
    contracts: { in: ["final.glb","assets.json"], out: ["viewer","playable scene"] }, license: "MIT",
    when_to_use: "Runtime/viewer/engine target, QA capture, OpenGame wiring — consumes assets",
    boundary_cases: "NOT a mesh/texture generator (category difference)" }),
  T({ id: "foreplay", label: "Foreplay (experimental)", phases: ["export"], asset_types: "*", styles: ["*"], host: "desktop",
    profile: { speed: "medium", quality_ceiling: "hero", interaction: "L2", editability: "full", deterministic: true, cost_usd: 0, gpu: true },
    contracts: { in: ["final.glb","assets.json"], out: ["foreplay project"] },
    license: "MPL-2.0 runtime / GPL-3.0 studio (tool only)",
    when_to_use: "Experimental R&D engine target after slice-8b spike passes; FeelSpec QA",
    boundary_cases: "NOT primary target until spike go criteria met; never ship bundled reference assets",
    slot_only: true }),
];

export interface JobConstraints {
  asset_type: AssetType; style?: string; quality_target?: QualityTarget;
  time_budget_min?: number; interaction?: Interaction; spend_cap_usd?: number;
  editability?: "none" | "params" | "full"; target_engine?: EngineTarget;
  exact_dimensions?: boolean; printable?: boolean; shippable?: boolean;
  hosts_available?: Array<ToolDecl["host"]>;
}
export interface RoutePick {
  phase: Phase; tool_id: string | null; why: string; runner_up: string | null;
  pinned: boolean; warnings: string[]; candidates: Array<{ tool_id: string; score: number; eligible: boolean; reason: string }>;
}

const INTERACTION_CEILING: Record<Interaction, number> = { auto: 1, gates: 2, hands_on: 3 };
const level = (i: string) => Number(i.slice(1));

/** BM25 recall over registry cards (stage 1; decision layer reranks). */
export function bm25Shortlist(query: string, tools: ToolDecl[] = TOOL_REGISTRY, topK = 12): Array<{ tool_id: string; score: number }> {
  const docs = tools.map((t) => `${t.id} ${t.label} ${t.phases.join(" ")} ${t.when_to_use} ${t.boundary_cases}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const terms = [...new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))];
  const avgLen = docs.reduce((a, d) => a + d.length, 0) / Math.max(1, docs.length);
  return tools.map((t, i) => {
    let score = 0;
    for (const term of terms) {
      const tf = docs[i].filter((w) => w === term).length;
      if (!tf) continue;
      const df = docs.filter((d) => d.includes(term)).length;
      const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
      score += idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * docs[i].length / avgLen));
    }
    return { tool_id: t.id, score: Math.round(score * 1000) / 1000 };
  }).sort((a, b) => b.score - a.score).slice(0, topK);
}

function domainBoost(tool: ToolDecl, phase: Phase, c: JobConstraints): { boost: number; why: string } {
  const organic = c.asset_type === "character" || c.asset_type === "creature";
  const structured = ["building", "environment", "vehicle"].includes(c.asset_type);
  if (phase === "mesh_gen") {
    if ((c.exact_dimensions || c.printable || c.asset_type === "mechanical") && tool.id === "sculta")
      return { boost: 50, why: "exact dims/mechanical niche" };
    if (organic && tool.id === "trellis2") return { boost: 50, why: "organic/character hero niche" };
    if (structured && tool.id === "geomeshy") return { boost: 50, why: "structured procedural niche" };
    if (c.editability === "full" && tool.profile.editability === "full") return { boost: 20, why: "editable source required" };
  }
  if (phase === "texture" && tool.id === "mapsynth" && !organic) return { boost: 50, why: "tileable PBR niche" };
  if (phase === "rig" && organic && tool.id === "unirig") return { boost: 50, why: "auto-rig niche" };
  if (phase === "animate" && organic && tool.id === "mesh2motion") return { boost: 50, why: "CC0 clip niche" };
  if (phase === "export" && c.target_engine === "foreplay" && tool.id === "foreplay")
    return { boost: 50, why: "pinned experimental engine target" };
  if (phase === "export" && (c.target_engine === "threejs" || c.target_engine === "opengame") && tool.id === "threejs")
    return { boost: 50, why: "web runtime target" };
  return { boost: 0, why: "" };
}

export function routePhase(phase: Phase, c: JobConstraints, pin?: string | null,
  tools: ToolDecl[] = TOOL_REGISTRY): RoutePick {
  const quality = c.quality_target ?? "standard";
  const ceiling = INTERACTION_CEILING[c.interaction ?? "gates"];
  const candidates = tools.filter((t) => t.phases.includes(phase)).map((tool) => {
    const reasons: string[] = [];
    let eligible = true;
    if (tool.asset_types !== "*" && !tool.asset_types.includes(c.asset_type)) { eligible = false; reasons.push("asset_type mismatch"); }
    if (level(tool.profile.interaction) > ceiling) { eligible = false; reasons.push(`interaction ${tool.profile.interaction} exceeds ${c.interaction ?? "gates"}`); }
    if (c.hosts_available && !c.hosts_available.includes(tool.host)) { eligible = false; reasons.push(`host ${tool.host} unavailable`); }
    if (c.spend_cap_usd !== undefined && tool.profile.cost_usd > c.spend_cap_usd) { eligible = false; reasons.push("over spend cap"); }
    if (c.editability === "full" && tool.profile.editability === "none") { eligible = false; reasons.push("output not editable"); }
    const { boost, why } = domainBoost(tool, phase, c);
    let score = boost;
    score += tool.profile.speed === "fast" ? 6 : tool.profile.speed === "medium" ? 3 : 0;
    score += quality === "hero" && tool.profile.quality_ceiling === "hero" ? 10
      : quality === "draft" && tool.profile.speed === "fast" ? 10 : 4;
    score -= tool.profile.cost_usd * 20;
    if (why) reasons.push(why);
    return { tool_id: tool.id, score: Math.round(score * 100) / 100, eligible, reason: reasons.join("; ") || "eligible" };
  }).sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score);

  const warnings: string[] = [];
  if (pin) {
    const pinned = candidates.find((x) => x.tool_id === pin);
    if (!pinned) warnings.push(`pin ${pin} does not serve phase ${phase}; pin ignored, router pick used`);
    else {
      if (!pinned.eligible) warnings.push(`pin ${pin} violates hard filter (${pinned.reason}); honoring pin per user-pin rule`);
      return { phase, tool_id: pin, why: "user pin", runner_up: candidates.find((x) => x.tool_id !== pin && x.eligible)?.tool_id ?? null,
        pinned: true, warnings, candidates };
    }
  }
  const eligible = candidates.filter((x) => x.eligible);
  const top = eligible[0] ?? null;
  return { phase, tool_id: top?.tool_id ?? null,
    why: top ? `router: ${top.reason}` : "no eligible tool for phase under constraints",
    runner_up: eligible[1]?.tool_id ?? null, pinned: false, warnings, candidates };
}

export function routeJob(c: JobConstraints, pins: Partial<Record<Phase, string>> = {},
  phases: Phase[] = ["mesh_gen", "cleanup", "texture", "rig", "animate", "qa", "export"]): RoutePick[] {
  return phases.map((p) => routePhase(p, c, pins[p] ?? null));
}
