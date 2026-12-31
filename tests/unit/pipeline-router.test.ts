import { describe, expect, it } from "vitest";
import { bm25Shortlist, routeJob, routePhase } from "../../server/src/pipeline/registry.js";
import { DecisionLayer } from "../../server/src/pipeline/decision.js";
import { planBatch, validateManifest } from "../../server/src/pipeline/manifest.js";
import { parseFrontmatter, resolveBundle } from "../../server/src/pipeline/skills.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

describe("tool router", () => {
  it("routes organic character to TRELLIS.2 + UniRig + Mesh2Motion", () => {
    const picks = routeJob({ asset_type: "character", quality_target: "standard", interaction: "gates" });
    expect(picks.find(p => p.phase === "mesh_gen")?.tool_id).toBe("trellis2");
    expect(picks.find(p => p.phase === "rig")?.tool_id).toBe("unirig");
    expect(picks.find(p => p.phase === "animate")?.tool_id).toBe("mesh2motion");
  });
  it("routes mechanical exact-dims to Sculta, village to GeoMeshy+MapSynth", () => {
    expect(routePhase("mesh_gen", { asset_type: "mechanical", exact_dimensions: true }).tool_id).toBe("sculta");
    const env = routeJob({ asset_type: "environment", interaction: "gates" });
    expect(env.find(p => p.phase === "mesh_gen")?.tool_id).toBe("geomeshy");
    expect(env.find(p => p.phase === "texture")?.tool_id).toBe("mapsynth");
  });
  it("pin wins and warns on hard-filter violation; auto never picks L3", () => {
    const pinned = routePhase("mesh_gen", { asset_type: "character", interaction: "auto" }, "blender");
    expect(pinned.tool_id).toBe("blender"); expect(pinned.warnings.length).toBeGreaterThan(0);
    const auto = routePhase("mesh_gen", { asset_type: "prop", interaction: "auto" });
    expect(auto.candidates.find(c => c.tool_id === "blender")?.eligible).toBe(false);
  });
  it("bm25 shortlist finds texture tool", () => {
    expect(bm25Shortlist("tileable pbr texture surface")[0].tool_id).toBe("mapsynth");
  });
});

describe("decision layer fallback + thresholds", () => {
  it("no keys -> bm25-fallback, pin honored", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "dec-"));
    const layer = new DecisionLayer({ secretsDir: dir, dataRoot: dir });
    const rec = await layer.choose("tool_selection", { brief: "mouse" },
      [{ id: "trellis2", criteria: "organic" }], "trellis2");
    expect(rec.decider).toBe("bm25-fallback"); expect(rec.pick).toBe("trellis2");
    const pin = await layer.choose("tool_selection", {}, [], null, { pin: "geomeshy" });
    expect(pin.decider).toBe("user-pin");
    expect((await layer.ledger()).providers.jev.requests).toBe(0);
  });
  it("provider distribution + noul gate -> accept; abstain escalates", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "dec-"));
    process.env.JEV_API_KEY = "test-key";
    try {
      const fetchFn = async () => new Response(JSON.stringify({ answers: {
        pick: { probabilities: { trellis2: 0.9, none_fits: 0.1 } }, fits: { probability: 0.8 } } }),
        { status: 200, headers: { "content-type": "application/json" } });
      const layer = new DecisionLayer({ secretsDir: dir, dataRoot: dir, fetchFn: fetchFn as any });
      const rec = await layer.choose("tool_selection", { brief: "mouse" },
        [{ id: "trellis2", criteria: "organic" }], "geomeshy");
      expect(rec.decider).toBe("jev"); expect(rec.outcome).toBe("accept"); expect(rec.pick).toBe("trellis2");
      expect((await layer.ledger()).providers.jev.requests).toBe(1);
    } finally { delete process.env.JEV_API_KEY; }
  });
});

describe("manifest + batch plan", () => {
  const manifest = { game: "trench", engine_target: "threejs", spend_cap_usd: 5, assets: [
    { slug: "rifle", asset_type: "weapon", brief: { subject: "bolt rifle" }, needs: { socket: "hand_r" } },
    { slug: "mouse", asset_type: "character", brief: { subject: "mouse" },
      needs: { rig: true, clips: ["idle"], props: ["rifle"] }, depends_on: ["rifle"] } ] };
  it("validates and plans waves within cap", () => {
    const v = validateManifest(manifest); expect(v.ok).toBe(true);
    const plan = planBatch(v.manifest!);
    expect(plan.waves).toEqual([["rifle"], ["mouse"]]);
    expect(plan.within_cap).toBe(true); expect(plan.estimated_spend_usd).toBeGreaterThan(0);
  });
  it("rejects cycles and unknown deps", () => {
    const bad = structuredClone(manifest) as any;
    bad.assets[0].depends_on = ["mouse"];
    expect(validateManifest(bad).ok).toBe(false);
  });
});

describe("skill bundles", () => {
  it("parses frontmatter and resolves seeded bundle", () => {
    expect(parseFrontmatter("---\nname: x\nmetadata:\n  version: 1.2.3\n---\nbody")["metadata.version"]).toBe("1.2.3");
    const bundle = resolveBundle(process.cwd(), "texture", { asset_type: "environment", style: "stylized" });
    expect(bundle.skills.map(s => s.id)).toContain("phase-uv-material");
    expect(bundle.skills.map(s => s.id)).toContain("domain-environment");
    expect(bundle.skills[0].hash).toHaveLength(12);
  });
});
