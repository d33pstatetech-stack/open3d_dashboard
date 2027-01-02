import { describe, expect, it } from "vitest";
import { TOOL_REGISTRY, bm25Shortlist, routeJob, routePhase } from "../../server/src/pipeline/registry.js";
import { DecisionLayer } from "../../server/src/pipeline/decision.js";
import { phasesFor, planBatch, validateManifest } from "../../server/src/pipeline/manifest.js";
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

describe("world routing (SDF)", () => {
  it("world asset routes world->sdf-world, texture->mapsynth, qa->symplect3d", () => {
    const picks = routeJob({ asset_type: "world", interaction: "gates" });
    expect(picks.map(p => p.phase)).toEqual(["world", "texture", "qa", "export"]);
    expect(picks.find(p => p.phase === "world")?.tool_id).toBe("sdf-world");
    expect(picks.find(p => p.phase === "texture")?.tool_id).toBe("mapsynth");
    expect(picks.find(p => p.phase === "qa")?.tool_id).toBe("symplect3d");
    expect(routePhase("mesh_gen", { asset_type: "world", interaction: "gates" }).tool_id).toBe("sdf-world");
    expect(routePhase("cleanup", { asset_type: "world", interaction: "gates" }).tool_id).toBe("libfive-fidget");
    // Environment QA returns to a ready tool (symplect3d boost is world-only).
    const envQa = routePhase("qa", { asset_type: "environment", interaction: "gates" });
    expect(["threejs", "gltf-transform"]).toContain(envQa.tool_id);
    expect(envQa.status).toBe("ready");
  });
  it("watchlist/bypassed never eligible; pin honored with warning", () => {
    const world = routePhase("world", { asset_type: "world", interaction: "hands_on" });
    const pocket = world.candidates.find(c => c.tool_id === "pocket-factory");
    expect(pocket?.eligible).toBe(false);
    expect(pocket?.reason).toContain("watchlist");
    expect(world.tool_id).not.toBe("pocket-factory");
    const mesh = routePhase("mesh_gen", { asset_type: "world", interaction: "hands_on" });
    expect(mesh.candidates.find(c => c.tool_id === "magicacsg")?.eligible).toBe(false);
    expect(mesh.candidates.find(c => c.tool_id === "substance-modeler")?.eligible).toBe(false);
    const pinned = routePhase("world", { asset_type: "world", interaction: "gates" }, "pocket-factory");
    expect(pinned.tool_id).toBe("pocket-factory");
    expect(pinned.warnings.join(" ")).toContain("watchlist");
  });
  it("manifest world asset phases + validation", () => {
    const v = validateManifest({ game: "trench", engine_target: "threejs", spend_cap_usd: 5,
      assets: [{ slug: "battlefield", asset_type: "world", brief: { subject: "endless trench" } }] });
    expect(v.ok).toBe(true);
    expect(phasesFor(v.manifest!.assets[0])).toEqual(["world", "texture", "qa", "export"]);
  });
});

describe("slot honesty + paid filter (review fixes)", () => {
  it("world qa picks symplect3d as slot with warning + runner-up status", () => {
    const pick = routePhase("qa", { asset_type: "world", interaction: "gates" });
    expect(pick.tool_id).toBe("symplect3d");
    expect(pick.status).toBe("slot");
    expect(pick.conflict).toBe("CNF-014");
    expect(pick.warnings.join(" ")).toContain("is slot");
    expect(pick.runner_up).not.toBeNull();
    expect(pick.runner_up_status).toBe("ready");
    const cand = pick.candidates.find(c => c.tool_id === "symplect3d");
    expect(cand?.status).toBe("slot"); expect(cand?.conflict).toBe("CNF-014");
  });
  it("hero concept building/environment returns to GeoMeshy (sdf-world has no concept phase)", () => {
    for (const asset_type of ["building", "environment"] as const) {
      const pick = routePhase("concept", { asset_type, quality_target: "hero", interaction: "gates" });
      expect(pick.tool_id).toBe("geomeshy");
      expect(pick.status).toBe("ready");
      expect(pick.candidates.map(c => c.tool_id)).not.toContain("sdf-world");
    }
  });
  it("paid tools hard-filtered under spend_cap_usd 0", () => {
    const free = routePhase("mesh_gen", { asset_type: "world", interaction: "hands_on", spend_cap_usd: 0 });
    for (const id of ["chisel", "womp", "unbound-loop", "magicacsg", "substance-modeler"]) {
      const cand = free.candidates.find(c => c.tool_id === id);
      expect(cand?.paid, id).toBe(true);
      expect(cand?.eligible, id).toBe(false);
      expect(cand?.reason, id).toContain("paid");
    }
    expect(free.tool_id).toBe("sdf-world");
    const uncapped = routePhase("mesh_gen", { asset_type: "world", interaction: "hands_on" });
    expect(uncapped.candidates.find(c => c.tool_id === "chisel")?.eligible).toBe(true);
  });
  it("tambora is a free slot: never the ready pick, pin honored with slot warning (CNF-026)", () => {
    const decl = TOOL_REGISTRY.find(t => t.id === "tambora");
    expect(decl?.status).toBe("slot");
    expect(decl?.paid).toBe(false);
    expect(decl?.conflict).toBe("CNF-026");
    expect(decl?.url).toBe("https://github.com/ZDisket/Tambora");
    for (const phase of ["qa", "export"] as const) {
      const pick = routePhase(phase, { asset_type: "environment", interaction: "gates", spend_cap_usd: 0 });
      expect(pick.tool_id, phase).not.toBe("tambora");
      expect(pick.status, phase).toBe("ready");
      const cand = pick.candidates.find(c => c.tool_id === "tambora");
      expect(cand?.status, phase).toBe("slot");
      expect(cand?.paid, phase).toBe(false);
      expect(cand?.conflict, phase).toBe("CNF-026");
    }
    const pinned = routePhase("qa", { asset_type: "environment", interaction: "gates" }, "tambora");
    expect(pinned.tool_id).toBe("tambora");
    expect(pinned.pinned).toBe(true);
    expect(pinned.status).toBe("slot");
    expect(pinned.conflict).toBe("CNF-026");
    expect(pinned.warnings.join(" ")).toContain("is slot");
    expect(pinned.warnings.join(" ")).toContain("CNF-026");
  });
  it("atlas is a paid slot: never the ready pick, zero-spend hard-filter, pin warned (CNF-027)", () => {
    const decl = TOOL_REGISTRY.find(t => t.id === "atlas");
    expect(decl?.status).toBe("slot");
    expect(decl?.paid).toBe(true);
    expect(decl?.conflict).toBe("CNF-027");
    expect(decl?.phases).toEqual(["world"]);
    expect(decl?.license).toContain("Proprietary hosted service");
    // Uncapped: SDF graph is the ready world pick, Atlas only a slot candidate.
    const pick = routePhase("world", { asset_type: "world", interaction: "gates" });
    expect(pick.tool_id).toBe("sdf-world");
    expect(pick.status).toBe("ready");
    const cand = pick.candidates.find(c => c.tool_id === "atlas");
    expect(cand?.status).toBe("slot");
    expect(cand?.paid).toBe(true);
    expect(cand?.conflict).toBe("CNF-027");
    // Zero-spend cap hard-filters the paid slot.
    const free = routePhase("world", { asset_type: "world", interaction: "gates", spend_cap_usd: 0 });
    const freeCand = free.candidates.find(c => c.tool_id === "atlas");
    expect(freeCand?.eligible).toBe(false);
    expect(freeCand?.reason).toContain("paid");
    expect(free.tool_id).toBe("sdf-world");
    // Pin honored, with slot + hard-filter warnings under zero spend.
    const pinned = routePhase("world",
      { asset_type: "world", interaction: "gates", spend_cap_usd: 0 }, "atlas");
    expect(pinned.tool_id).toBe("atlas");
    expect(pinned.pinned).toBe(true);
    expect(pinned.status).toBe("slot");
    expect(pinned.conflict).toBe("CNF-027");
    expect(pinned.warnings.join(" ")).toContain("is slot");
    expect(pinned.warnings.join(" ")).toContain("CNF-027");
    expect(pinned.warnings.join(" ")).toContain("violates hard filter");
  });
  it("bob is probe-gated ready beside Sculta: runner-up mechanical, pin honored (CNF-028)", () => {
    const decl = TOOL_REGISTRY.find(t => t.id === "bob");
    expect(decl?.status).toBe("ready");
    expect(decl?.paid).toBe(false);
    expect(decl?.conflict).toBe("CNF-028");
    expect(decl?.phases).toEqual(["concept", "mesh_gen"]);
    expect(decl?.url).toBe("https://github.com/Bndrwe/bob");
    expect(decl?.license).toContain("MIT");
    // Exact-dimension mechanical: Sculta still wins, Bob is the
    // eligible ready runner-up (not a slot, no slot warning).
    const pick = routePhase("mesh_gen",
      { asset_type: "mechanical", exact_dimensions: true, printable: true, interaction: "gates", spend_cap_usd: 0 });
    expect(pick.tool_id).toBe("sculta");
    expect(pick.runner_up).toBe("bob");
    expect(pick.runner_up_status).toBe("ready");
    expect(pick.runner_up_conflict).toBe("CNF-028");
    expect(pick.warnings.join(" ")).not.toContain("is slot");
    const cand = pick.candidates.find(c => c.tool_id === "bob");
    expect(cand?.eligible).toBe(true);
    expect(cand?.reason).toContain("agent-first hard-surface");
    // Pin honored as a ready pick.
    const pinned = routePhase("mesh_gen", { asset_type: "mechanical", interaction: "gates" }, "bob");
    expect(pinned.tool_id).toBe("bob");
    expect(pinned.status).toBe("ready");
    expect(pinned.conflict).toBe("CNF-028");
  });
  it("mpfb2 is a free slot: TRELLIS.2 hero wins, editable-source flips to MPFB2, pin warned (CNF-029)", () => {
    const decl = TOOL_REGISTRY.find(t => t.id === "mpfb2");
    expect(decl?.status).toBe("slot");
    expect(decl?.paid).toBe(false);
    expect(decl?.conflict).toBe("CNF-029");
    expect(decl?.phases).toEqual(["concept", "mesh_gen", "rig"]);
    expect(decl?.url).toBe("https://github.com/makehumancommunity/mpfb2");
    expect(decl?.license).toContain("CC0");
    // Hero character: TRELLIS.2 wins, MPFB2 is the eligible slot runner-up.
    const pick = routePhase("mesh_gen", { asset_type: "character", interaction: "gates" });
    expect(pick.tool_id).toBe("trellis2");
    expect(pick.runner_up).toBe("mpfb2");
    expect(pick.runner_up_status).toBe("slot");
    expect(pick.runner_up_conflict).toBe("CNF-029");
    const cand = pick.candidates.find(c => c.tool_id === "mpfb2");
    expect(cand?.eligible).toBe(true);
    expect(cand?.reason).toContain("parametric rigged human base");
    // Editable source required: TRELLIS.2 hard-filters, MPFB2 slot wins
    // and is called out as slot, never presented as ready.
    const editable = routePhase("mesh_gen",
      { asset_type: "character", editability: "full", interaction: "gates", spend_cap_usd: 0 });
    expect(editable.tool_id).toBe("mpfb2");
    expect(editable.status).toBe("slot");
    expect(editable.conflict).toBe("CNF-029");
    expect(editable.warnings.join(" ")).toContain("is slot");
    expect(editable.candidates.find(c => c.tool_id === "trellis2")?.eligible).toBe(false);
    // Rig phase: UniRig stays the pick (MPFB2 rigs only its own human).
    const rig = routePhase("rig", { asset_type: "character", interaction: "gates" });
    expect(rig.tool_id).toBe("unirig");
    // Pin honored with slot warning.
    const pinned = routePhase("mesh_gen", { asset_type: "character", interaction: "gates" }, "mpfb2");
    expect(pinned.tool_id).toBe("mpfb2");
    expect(pinned.pinned).toBe(true);
    expect(pinned.status).toBe("slot");
    expect(pinned.warnings.join(" ")).toContain("CNF-029");
  });
  it("handcraft is a free animate slot below Mesh2Motion, pin warned (CNF-030)", () => {
    const decl = TOOL_REGISTRY.find(t => t.id === "handcraft");
    expect(decl?.status).toBe("slot");
    expect(decl?.paid).toBe(false);
    expect(decl?.conflict).toBe("CNF-030");
    expect(decl?.phases).toEqual(["animate"]);
    expect(decl?.url).toBe("https://github.com/kevintngo/handcraft");
    expect(decl?.license).toContain("MIT");
    const pick = routePhase("animate", { asset_type: "character", interaction: "gates", spend_cap_usd: 0 });
    expect(pick.tool_id).toBe("mesh2motion");
    expect(pick.status).toBe("ready");
    expect(pick.runner_up).toBe("handcraft");
    expect(pick.runner_up_status).toBe("slot");
    expect(pick.runner_up_conflict).toBe("CNF-030");
    const cand = pick.candidates.find(c => c.tool_id === "handcraft");
    expect(cand?.eligible).toBe(true);
    expect(cand?.reason).toContain("finger/hand animation layer");
    const pinned = routePhase("animate", { asset_type: "character", interaction: "gates" }, "handcraft");
    expect(pinned.tool_id).toBe("handcraft");
    expect(pinned.pinned).toBe(true);
    expect(pinned.status).toBe("slot");
    expect(pinned.warnings.join(" ")).toContain("is slot");
    expect(pinned.warnings.join(" ")).toContain("CNF-030");
  });
  it("location-scout is a free world slot: sdf-world wins fictional, real_location flips pick, pin warned (CNF-031)", () => {
    const decl = TOOL_REGISTRY.find(t => t.id === "location-scout");
    expect(decl?.status).toBe("slot");
    expect(decl?.paid).toBe(false);
    expect(decl?.conflict).toBe("CNF-031");
    expect(decl?.phases).toEqual(["world"]);
    expect(decl?.url).toBe("https://tools.oyasumi-gamedev.com/rokehan/");
    expect(decl?.license).toContain("attribution");
    // Fictional world: sdf-world ready pick, Location Scout slot runner-up.
    const pick = routePhase("world", { asset_type: "world", interaction: "gates", spend_cap_usd: 0 });
    expect(pick.tool_id).toBe("sdf-world");
    expect(pick.status).toBe("ready");
    expect(pick.runner_up).toBe("location-scout");
    expect(pick.runner_up_status).toBe("slot");
    expect(pick.runner_up_conflict).toBe("CNF-031");
    const cand = pick.candidates.find(c => c.tool_id === "location-scout");
    expect(cand?.eligible).toBe(true);
    expect(cand?.reason).toContain("real-location OSM blockout");
    // Real place requested: Location Scout slot wins, called out as slot;
    // sdf-world stays eligible without its fictional-authoring boost.
    const real = routePhase("world",
      { asset_type: "world", interaction: "gates", spend_cap_usd: 0, real_location: true });
    expect(real.tool_id).toBe("location-scout");
    expect(real.status).toBe("slot");
    expect(real.conflict).toBe("CNF-031");
    expect(real.warnings.join(" ")).toContain("is slot");
    expect(real.warnings.join(" ")).toContain("CNF-031");
    expect(real.candidates.find(c => c.tool_id === "sdf-world")?.eligible).toBe(true);
    // Pin honored with slot warning.
    const pinned = routePhase("world", { asset_type: "world", interaction: "gates" }, "location-scout");
    expect(pinned.tool_id).toBe("location-scout");
    expect(pinned.pinned).toBe(true);
    expect(pinned.status).toBe("slot");
    expect(pinned.warnings.join(" ")).toContain("CNF-031");
  });
  it("tiny-planet is a free world slot below sdf-world/Location Scout, pin warned (CNF-032)", () => {
    const decl = TOOL_REGISTRY.find(t => t.id === "tiny-planet");
    expect(decl?.status).toBe("slot");
    expect(decl?.paid).toBe(false);
    expect(decl?.conflict).toBe("CNF-032");
    expect(decl?.phases).toEqual(["world"]);
    expect(decl?.url).toBe("https://lasseastrup.github.io/Tinyplanet/");
    expect(decl?.license).toContain("NO LICENSE");
    // Fictional world: sdf-world pick, Location Scout runner-up, Tiny Planet eligible below both.
    const pick = routePhase("world", { asset_type: "world", interaction: "gates", spend_cap_usd: 0 });
    expect(pick.tool_id).toBe("sdf-world");
    expect(pick.runner_up).toBe("location-scout");
    const cand = pick.candidates.find(c => c.tool_id === "tiny-planet");
    expect(cand?.eligible).toBe(true);
    expect(cand?.reason).toContain("stylized planet");
    const scout = pick.candidates.find(c => c.tool_id === "location-scout");
    expect((cand?.score ?? 0)).toBeLessThan(scout?.score ?? 0);
    // Real place: Location Scout pick preserved, Tiny Planet still eligible below.
    const real = routePhase("world",
      { asset_type: "world", interaction: "gates", spend_cap_usd: 0, real_location: true });
    expect(real.tool_id).toBe("location-scout");
    expect(real.candidates.find(c => c.tool_id === "tiny-planet")?.eligible).toBe(true);
    // Pin honored with slot + license-gate warning.
    const pinned = routePhase("world", { asset_type: "world", interaction: "gates" }, "tiny-planet");
    expect(pinned.tool_id).toBe("tiny-planet");
    expect(pinned.pinned).toBe(true);
    expect(pinned.status).toBe("slot");
    expect(pinned.warnings.join(" ")).toContain("CNF-032");
  });
  it("paid-not-owned slots hard-filter at zero spend, owned=false (CNF-033/034)", () => {
    for (const [id, conflict] of [["greenlight-forge", "CNF-033"], ["auto-building", "CNF-034"]] as const) {
      const decl = TOOL_REGISTRY.find(t => t.id === id);
      expect(decl?.status, id).toBe("slot");
      expect(decl?.paid, id).toBe(true);
      expect(decl?.owned, id).toBe(false);
      expect(decl?.conflict, id).toBe(conflict);
      expect(decl?.when_to_use, id).toContain("Gap it fills");
      expect(decl?.boundary_cases, id).toContain("NOT OWNED");
    }
    expect(TOOL_REGISTRY.find(t => t.id === "greenlight-forge")?.phases).toEqual(["qa", "export"]);
    // Zero spend: Forge ineligible in qa; Auto-Building ineligible for buildings.
    const qa = routePhase("qa", { asset_type: "world", interaction: "gates", spend_cap_usd: 0 });
    expect(qa.candidates.find(c => c.tool_id === "greenlight-forge")?.eligible).toBe(false);
    expect(qa.candidates.find(c => c.tool_id === "greenlight-forge")?.reason).toContain("paid tool excluded");
    const mesh = routePhase("mesh_gen", { asset_type: "building", interaction: "gates", spend_cap_usd: 0 });
    expect(mesh.tool_id).toBe("geomeshy");
    expect(mesh.candidates.find(c => c.tool_id === "auto-building")?.eligible).toBe(false);
    // Spend allowed: Auto-Building is the building runner-up below GeoMeshy.
    const paidMesh = routePhase("mesh_gen", { asset_type: "building", interaction: "gates" });
    expect(paidMesh.tool_id).toBe("geomeshy");
    expect(paidMesh.runner_up).toBe("auto-building");
    expect(paidMesh.candidates.find(c => c.tool_id === "auto-building")?.reason).toContain("NOT OWNED");
    // Pin honored with slot + conflict warning, never silent.
    const pinned = routePhase("export", { asset_type: "world", interaction: "gates" }, "greenlight-forge");
    expect(pinned.tool_id).toBe("greenlight-forge");
    expect(pinned.warnings.join(" ")).toContain("CNF-033");
  });
  it("slot tools carry conflict refs; registry ids unique; bm25 carries status", () => {
    for (const id of ["libfive-fidget", "isoform", "womp", "unbound-loop", "shadertoy-iq"])
      expect(TOOL_REGISTRY.find(t => t.id === id)?.conflict, id).toMatch(/^CNF-\d+$/);
    const ids = TOOL_REGISTRY.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const short = bm25Shortlist("sdf world raymarch");
    for (const entry of short) expect(entry.status).toBeDefined();
    expect(short.find(e => e.tool_id === "sdf-world")?.status).toBe("ready");
  });
});
