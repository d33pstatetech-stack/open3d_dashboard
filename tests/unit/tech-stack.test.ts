import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { AI_MODELS, BLENDER_PRESETS, REGISTRY_ENTRIES } from "../../server/src/ecosystem.js";
import { TOOL_REGISTRY } from "../../server/src/pipeline/registry.js";
import { TECH_STACK_CATALOG, TECH_STACK_CATEGORIES } from "../../server/src/features/tech-stack-catalog.js";
import { buildTechStack, type TechStackDeps } from "../../server/src/features/tech-stack.js";

const EXCLUDED = /openmoonray|babylon|dream-textures|polyhavenassets/i;

describe("tech-stack catalog integrity", () => {
  it("75 tools, 7 categories, unique ids, keyword/bullet bounds, https urls", () => {
    expect(TECH_STACK_CATALOG).toHaveLength(75);
    expect(TECH_STACK_CATEGORIES).toHaveLength(7);
    expect(TECH_STACK_CATEGORIES.map((c) => c.id)).toContain("paid-not-owned");
    expect(new Set(TECH_STACK_CATALOG.map((e) => e.id)).size).toBe(75);
    expect(TECH_STACK_CATALOG.filter((e) => e.category === "paid-not-owned")).toHaveLength(2);
    expect(TECH_STACK_CATALOG.filter((e) => e.category === "generate")).toHaveLength(14);
    expect(TECH_STACK_CATALOG.filter((e) => e.category === "world-terrain")).toHaveLength(18);
    expect(TECH_STACK_CATALOG.filter((e) => e.category === "view-render")).toHaveLength(9);
    expect(TECH_STACK_CATALOG.filter((e) => e.category === "rig-animate")).toHaveLength(4);
    const categories = new Set(TECH_STACK_CATEGORIES.map((c) => c.id));
    for (const entry of TECH_STACK_CATALOG) {
      expect(categories.has(entry.category), entry.id).toBe(true);
      expect(entry.keywords.length, entry.id).toBeGreaterThanOrEqual(2);
      expect(entry.keywords.length, entry.id).toBeLessThanOrEqual(4);
      expect(entry.bullets.length, entry.id).toBeGreaterThanOrEqual(3);
      expect(entry.bullets.length, entry.id).toBeLessThanOrEqual(6);
      if (entry.url) expect(entry.url, entry.id).toMatch(/^https:\/\//);
      expect(JSON.stringify(entry), entry.id).not.toMatch(EXCLUDED);
    }
  });

  it("relations resolve, similar is never self, depends_on is acyclic", () => {
    const ids = new Set(TECH_STACK_CATALOG.map((e) => e.id));
    for (const entry of TECH_STACK_CATALOG) {
      for (const ref of [...entry.integratesWith, ...entry.similar, ...entry.dependsOn])
        expect(ids.has(ref), `${entry.id} -> ${ref}`).toBe(true);
      expect(entry.similar).not.toContain(entry.id);
    }
    const byId = new Map(TECH_STACK_CATALOG.map((e) => [e.id, e]));
    const visit = (id: string, path: string[]): void => {
      expect(path, `cycle at ${id}`).not.toContain(id);
      for (const dep of byId.get(id)?.dependsOn ?? []) visit(dep, [...path, id]);
    };
    for (const entry of TECH_STACK_CATALOG) visit(entry.id, []);
  });

  it("every registered tool has exactly one card; OpenGame is one siloed entry", () => {
    const ids = TECH_STACK_CATALOG.map((e) => e.id);
    for (const tool of TOOL_REGISTRY) expect(ids.filter((i) => i === tool.id), tool.id).toHaveLength(1);
    for (const entry of REGISTRY_ENTRIES) expect(ids, entry.id).toContain(entry.id);
    for (const model of AI_MODELS) expect(ids, model.id).toContain(model.id);
    for (const preset of BLENDER_PRESETS) expect(ids, preset.id).toContain(preset.id);
    const opengame = TECH_STACK_CATALOG.filter((e) => e.id === "opengame");
    expect(opengame).toHaveLength(1);
    expect(opengame[0]?.probe.kind).toBe("none");
    expect(TOOL_REGISTRY.map((t) => t.id)).not.toContain("opengame");
  });
});

const baseDeps = (over: Partial<TechStackDeps> = {}): TechStackDeps => ({
  projectRoot: process.cwd(),
  env: { PATH: "" },
  adapters: [], actions: [], skillIds: [],
  hasSecret: () => false,
  ...over,
});
const item = async (deps: TechStackDeps, id: string) =>
  (await buildTechStack(deps)).items.find((i) => i.id === id);

describe("tech-stack green-check honesty (injected probes)", () => {
  it("dedups: one item per tool, sources merged", async () => {
    const payload = await buildTechStack(baseDeps());
    expect(payload.items).toHaveLength(75);
    expect(new Set(payload.items.map((i) => i.id)).size).toBe(75);
    const symplect = payload.items.find((i) => i.id === "symplect3d");
    expect(symplect?.sources).toEqual(expect.arrayContaining(
      ["catalog", "pipeline-registry", "ecosystem-registry", "actions"]));
  });

  it("SYMPLECT3D_BIN=<real exe> is detected-bypassed, never verified", async () => {
    const symplect = await item(baseDeps({
      env: { PATH: "", SYMPLECT3D_BIN: process.execPath },
      actions: [{ id: "symplect3d", configured: false, detected: true, conflict: "CNF-014",
        detail: "symplect3d binary detected but Bypassed (see CONFLICTS.md#CNF-014): status-only",
        setup: "" }],
    }), "symplect3d");
    expect(symplect?.installed.verified).toBe(false);
    expect(symplect?.status.pill).toBe("bypassed");
    expect(symplect?.status.label).toContain("Detected — Bypassed");
    expect(symplect?.status.conflict).toBe("CNF-014");
  });

  it("Filament detected is bypassed; Blender detected without version is not verified", async () => {
    const filament = await item(baseDeps({
      actions: [{ id: "filament", configured: false, detected: true, conflict: "CNF-007",
        detail: "Filament detected but Bypassed (see CONFLICTS.md#CNF-007): CLI flags unverified", setup: "" }],
    }), "filament");
    expect(filament?.installed.verified).toBe(false);
    expect(filament?.status.label).toContain("Detected — Bypassed");
    const blender = await item(baseDeps({
      env: { PATH: "", BLENDER_BIN: process.execPath },
    }), "blender");
    expect(blender?.installed.verified).toBe(false);
    expect(blender?.status.label).toContain("version unrecorded");
    expect(JSON.stringify(blender)).not.toContain(process.execPath);
  });

  it("adapter degraded is amber, not verified; ready+health verifies", async () => {
    const degraded = await item(baseDeps({
      adapters: [{ id: "geomeshy", state: "degraded",
        health: { ok: true, checked_at: null, duration_ms: null, detail: null, version: "0.1.0" },
        setup_states: [{ id: "geomeshy-capabilities", ok: false, severity: "warn", message: "m", remedy: "r", docs_ref: null }] }],
    }), "geomeshy");
    expect(degraded?.installed.verified).toBe(false);
    expect(degraded?.status.pill).toBe("degraded");
    expect(degraded?.installed.missing.join(" ")).toContain("geomeshy-capabilities");
    const ready = await item(baseDeps({
      adapters: [{ id: "geomeshy", state: "ready",
        health: { ok: true, checked_at: null, duration_ms: null, detail: null, version: "0.1.0" },
        setup_states: [] }],
    }), "geomeshy");
    expect(ready?.installed.verified).toBe(true);
  });

  it("skill present but dependency missing does not verify; disabled never verifies", async () => {
    const payload = await buildTechStack(baseDeps({
      skillIds: ["blender-skills", "phase-mesh-gen"],
    }));
    const skills = payload.items.find((i) => i.id === "blender-skills");
    expect(skills?.installed.verified).toBe(false);
    expect(skills?.installed.evidence.join(" ")).toContain("present");
    expect(skills?.installed.missing.join(" ")).toContain("Blender");
    expect(skills?.status.pill).toBe("disabled");
  });

  it("env/URL presence is configured, never verified (keys, Mesh2Motion)", async () => {
    const payload = await buildTechStack(baseDeps({
      hasSecret: () => true,
      actions: [{ id: "mesh2motion", configured: true, conflict: null,
        detail: "Mesh2Motion URL configured", setup: "" }],
    }));
    for (const id of ["jev", "modal", "mesh2motion"]) {
      const found = payload.items.find((i) => i.id === id);
      expect(found?.installed.verified, id).toBe(false);
      expect(found?.status.pill, id).toBe("configured");
    }
    // trellis2 depends on Modal: presence-only dependency blocks the check.
    expect(payload.items.find((i) => i.id === "trellis2")?.installed.verified).toBe(false);
  });

  it("bundled node modules verify; spark needs three.js", async () => {
    const payload = await buildTechStack(baseDeps());
    for (const id of ["threejs", "spark", "gltf-transform", "meshoptimizer", "sdf-world"])
      expect(payload.items.find((i) => i.id === id)?.installed.verified, id).toBe(true);
    expect(payload.items.find((i) => i.id === "opengame")?.installed.verified).toBe(false);
  });

  it("source registry license/conflict wins over curation", async () => {
    const trellis = await item(baseDeps(), "trellis2");
    expect(trellis?.license).toContain("CC BY-NC"); // AI_MODELS warning, not catalog summary
    const chisel = await item(baseDeps(), "chisel");
    expect(chisel?.status.conflict).toBe("CNF-018");
    expect(chisel?.status.paid).toBe(true);
  });

  it("license warnings verbatim from pipeline registry (three-blocks, Pocket Factory, Chisel)", async () => {
    const payload = await buildTechStack(baseDeps());
    const licenseOf = (id: string) => payload.items.find((i) => i.id === id)?.license;
    // Exact registry strings, not the shorter catalog summaries.
    expect(licenseOf("three-blocks-sdf")).toBe(
      "WARNING: npm packages found are PolyForm Noncommercial 1.0.0; core license unverified \u2014 do not treat as MIT");
    expect(licenseOf("pocket-factory")).toBe("Closed/unreleased (@ty_kra_lab); no public license");
    expect(licenseOf("chisel")).toBe(
      "GPL, paid tiers $35/$60/$160; Dec 2026 GPL source-availability dispute unresolved");
  });

  it("PYMESHLAB2_PYTHON=<real executable> is configured/detected only, never verified (CNF-006)", async () => {
    const saved = process.env.PYMESHLAB2_PYTHON;
    process.env.PYMESHLAB2_PYTHON = process.execPath; // real executable file
    try {
      // No injected actions: exercises actionsStatus env detection end to end.
      const py = await item({
        projectRoot: process.cwd(), env: { PATH: "" },
        adapters: [], skillIds: [], hasSecret: () => false,
      }, "pymeshlab2");
      expect(py?.installed.verified).toBe(false);
      expect(py?.status.pill).toBe("configured");
      expect(py?.status.label).not.toContain("Verified");
      // Detail/conflict merge consistently: no stale bypassed detail.
      expect(py?.status.detail).toContain("importability unverified");
      expect(py?.status.detail).not.toContain("bypassed (not installed)");
      expect(py?.status.conflict).toBe("CNF-006");
      expect(py?.installed.missing.join(" ")).toContain("never counts as verified");
      expect(JSON.stringify(py)).not.toContain(process.execPath);
    } finally {
      if (saved !== undefined) process.env.PYMESHLAB2_PYTHON = saved;
      else delete process.env.PYMESHLAB2_PYTHON;
    }
  });

  it("PYMESHLAB2_PYTHON=<directory> does not even configure", async () => {
    const saved = process.env.PYMESHLAB2_PYTHON;
    process.env.PYMESHLAB2_PYTHON = process.cwd(); // directory: access(X_OK) passes, stat.isFile must reject
    try {
      const py = await item({
        projectRoot: process.cwd(), env: { PATH: "" },
        adapters: [], skillIds: [], hasSecret: () => false,
      }, "pymeshlab2");
      expect(py?.installed.verified).toBe(false);
      expect(py?.status.pill).toBe("bypassed");
      expect(py?.status.conflict).toBe("CNF-006");
    } finally {
      if (saved !== undefined) process.env.PYMESHLAB2_PYTHON = saved;
      else delete process.env.PYMESHLAB2_PYTHON;
    }
  });

  it("detectedOnly action reporting configured stays Detected-Bypassed, verified=false (structural, no detail-text match)", async () => {
    // Detail deliberately lacks the word "detected": pill must come from
    // the catalog detectedOnly flag + action booleans, not a regex.
    const payload = await buildTechStack(baseDeps({
      actions: [
        { id: "filament", configured: true, detected: true, conflict: "CNF-007",
          detail: "cmgen present under FILAMENT_BIN_DIR", setup: "" },
        { id: "symplect3d", configured: true, conflict: "CNF-014",
          detail: "binary present via SYMPLECT3D_BIN", setup: "" },
      ],
    }));
    for (const [id, conflict] of [["filament", "CNF-007"], ["symplect3d", "CNF-014"]] as const) {
      const found = payload.items.find((i) => i.id === id);
      expect(found?.installed.verified, id).toBe(false);
      expect(found?.status.pill, id).toBe("bypassed");
      expect(found?.status.label, id).toContain("Detected \u2014 Bypassed");
      expect(found?.status.conflict, id).toBe(conflict);
    }
  });

  it("directory paths do not detect/verify (env_executable, PATH, file, node_module probes)", async () => {
    // BLENDER_BIN pointing at a directory: not detected.
    const blender = await item(baseDeps({
      env: { PATH: "", BLENDER_BIN: process.cwd() },
    }), "blender");
    expect(blender?.installed.verified).toBe(false);
    expect(blender?.installed.evidence).toEqual([]);
    expect(blender?.status.label).not.toContain("version unrecorded");

    const root = await mkdtemp(path.join(tmpdir(), "techstack-dir-"));
    try {
      // PATH entry that is a directory named like the executable.
      await mkdir(path.join(root, "bin", "sculta"), { recursive: true });
      // node_module package.json as a directory; bundled file as a directory.
      await mkdir(path.join(root, "node_modules", "meshoptimizer", "package.json"), { recursive: true });
      await mkdir(path.join(root, "server", "src", "ecosystem.ts"), { recursive: true });
      const payload = await buildTechStack(baseDeps({
        projectRoot: root,
        env: { PATH: path.join(root, "bin") },
      }));
      for (const id of ["sculta", "meshoptimizer", "poly-haven"]) {
        const found = payload.items.find((i) => i.id === id);
        expect(found?.installed.verified, id).toBe(false);
        expect(found?.installed.evidence, id).toEqual([]);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it("Tambora never verifies on this host, even with Blender detected (CNF-026)", async () => {
    const tambora = await item(baseDeps({
      env: { PATH: "", BLENDER_BIN: process.execPath },
    }), "tambora");
    expect(tambora?.installed.verified).toBe(false);
    expect(tambora?.status.conflict).toBe("CNF-026");
    expect(tambora?.status.paid).toBe(false);
    expect(tambora?.status.pill).toBe("disabled"); // disabled preset wins over slot, as with Chisel
    expect(tambora?.status.detail).toContain("Arc untested");
    expect(tambora?.similar).toEqual(["symplect3d"]); // no Cycles/Eevee cards exist to reference
    expect(tambora?.sources).toEqual(expect.arrayContaining(
      ["catalog", "pipeline-registry", "blender-presets"]));
    expect(tambora?.installed.missing.join(" ")).toContain("Blender");
  });
  it("MPFB2 + Handcraft never verify: slot cards, honest pills (CNF-029/030)", async () => {
    const mpfb2 = await item(baseDeps({
      env: { PATH: "", BLENDER_BIN: process.execPath },
    }), "mpfb2");
    expect(mpfb2?.category).toBe("generate");
    expect(mpfb2?.installed.verified).toBe(false);
    expect(mpfb2?.status.conflict).toBe("CNF-029");
    expect(mpfb2?.status.paid).toBe(false);
    expect(mpfb2?.status.pill).toBe("disabled"); // disabled preset wins over slot, as with Tambora
    expect(mpfb2?.license).toContain("CC0");
    expect(mpfb2?.sources).toEqual(expect.arrayContaining(
      ["catalog", "pipeline-registry", "blender-presets"]));
    expect(mpfb2?.installed.missing.join(" ")).toContain("Blender");
    const handcraft = await item(baseDeps(), "handcraft");
    expect(handcraft?.category).toBe("rig-animate");
    expect(handcraft?.installed.verified).toBe(false);
    expect(handcraft?.status.conflict).toBe("CNF-030");
    expect(handcraft?.status.paid).toBe(false);
    expect(handcraft?.status.pill).toBe("slot");
    expect(handcraft?.license).toContain("MIT");
    expect(handcraft?.integrates_with).toContain("mpfb2");
    expect(handcraft?.sources).toEqual(expect.arrayContaining(
      ["catalog", "pipeline-registry"]));
  });
  it("Location Scout never verifies: hosted slot card, honest pill (CNF-031)", async () => {
    const scout = await item(baseDeps(), "location-scout");
    expect(scout?.category).toBe("world-terrain");
    expect(scout?.installed.verified).toBe(false);
    expect(scout?.status.conflict).toBe("CNF-031");
    expect(scout?.status.paid).toBe(false);
    expect(scout?.status.pill).toBe("slot");
    expect(scout?.license).toContain("attribution");
    expect(scout?.similar).toEqual(
      ["blosm", "cesium-3dtiles", "geomeshy", "sdf-world", "atlas"]);
    expect(scout?.sources).toEqual(expect.arrayContaining(
      ["catalog", "pipeline-registry"]));
  });
  it("Tiny Planet never verifies: hosted slot card, license gate pill (CNF-032)", async () => {
    const planet = await item(baseDeps(), "tiny-planet");
    expect(planet?.category).toBe("world-terrain");
    expect(planet?.installed.verified).toBe(false);
    expect(planet?.status.conflict).toBe("CNF-032");
    expect(planet?.status.paid).toBe(false);
    expect(planet?.status.pill).toBe("slot");
    expect(planet?.license).toContain("NO LICENSE");
    expect(planet?.similar).toEqual(
      ["mote", "sdf-world", "pocket-factory", "location-scout"]);
    expect(planet?.sources).toEqual(expect.arrayContaining(
      ["catalog", "pipeline-registry"]));
  });
  it("Paid-not-owned category: both cards honest, never verify (CNF-033/034)", async () => {
    for (const [id, conflict] of [["greenlight-forge", "CNF-033"], ["auto-building", "CNF-034"]] as const) {
      const card = await item(baseDeps(), id);
      expect(card?.category, id).toBe("paid-not-owned");
      expect(card?.installed.verified, id).toBe(false);
      expect(card?.status.conflict, id).toBe(conflict);
      expect(card?.status.paid, id).toBe(true);
      expect(card?.status.owned, id).toBe(false);
      expect(card?.bullets.join(" "), id).toContain("GAP IT FILLS");
      expect(card?.bullets.join(" "), id).toContain("USE WHEN");
      expect(card?.bullets.join(" "), id).toContain("NOT FOR");
      expect(card?.bullets.join(" "), id).toContain("OWNED: NO");
      expect(card?.sources, id).toEqual(expect.arrayContaining(["catalog", "pipeline-registry"]));
    }
    const forge = await item(baseDeps(), "greenlight-forge");
    expect(forge?.status.pill).toBe("slot");
    expect(forge?.similar).toEqual(["symplect3d", "tambora", "bob"]);
    const auto = await item(baseDeps(), "auto-building");
    expect(auto?.status.pill).toBe("disabled"); // disabled Blender preset wins over slot
    expect(auto?.similar).toEqual(["geomeshy", "location-scout", "blosm"]);
    expect(auto?.sources).toContain("blender-presets");
  });
  it("Atlas never green-checks: key presence is configured only (CNF-027)", async () => {
    // No key: slot/disabled, not verified, missing names the key slot.
    const noKey = await item(baseDeps(), "atlas");
    expect(noKey?.category).toBe("world-terrain");
    expect(noKey?.installed.verified).toBe(false);
    expect(noKey?.status.conflict).toBe("CNF-027");
    expect(noKey?.status.paid).toBe(true);
    expect(noKey?.status.pill).toBe("disabled"); // disabled MCP registry entry wins over slot
    expect(noKey?.installed.missing.join(" ")).toContain("ATLAS_API_KEY");
    expect(noKey?.integrates_with).toEqual(["spark", "sdf-world", "mote", "cesium-3dtiles"]);
    expect(noKey?.similar).toEqual(["mote", "pocket-factory", "sdf-world"]);
    expect(noKey?.sources).toEqual(expect.arrayContaining(
      ["catalog", "pipeline-registry", "ecosystem-registry"]));
    expect(noKey?.skills.every((s) => !s.present)).toBe(true); // worldlabs skills not installed
    expect(noKey?.mcp_servers[0]?.label).toContain("api.atlas.worldlabs.ai/mcp");
    // Key present (env or secrets store): configured pill, STILL not verified,
    // and the value never enters the payload.
    for (const deps of [
      baseDeps({ env: { PATH: "", ATLAS_API_KEY: "atlas-secret-value-should-not-leak" } }),
      baseDeps({ hasSecret: (name) => name === "ATLAS_API_KEY" }),
    ]) {
      const payload = await buildTechStack(deps);
      expect(JSON.stringify(payload)).not.toContain("atlas-secret-value-should-not-leak");
      const atlas = payload.items.find((i) => i.id === "atlas");
      expect(atlas?.installed.verified).toBe(false);
      expect(atlas?.status.pill).toBe("configured");
      expect(atlas?.status.conflict).toBe("CNF-027");
      expect(atlas?.installed.evidence.join(" ")).toContain("presence only");
    }
  });
  it("Bob green-checks ONLY on a passed version probe (CNF-028)", async () => {
    const bobAction = (over: Record<string, unknown>) => [{
      id: "bob", configured: false, detected: false, verified: false, conflict: "CNF-028",
      detail: "Not configured / Bypassed (see CONFLICTS.md#CNF-028): no bob binary via BOB_BIN or PATH",
      setup: "", ...over }];
    // Absent binary: missing, never verified, caveats attached.
    const absent = await item(baseDeps({ actions: bobAction({}) }), "bob");
    expect(absent?.category).toBe("generate");
    expect(absent?.installed.verified).toBe(false);
    expect(absent?.status.pill).toBe("missing");
    expect(absent?.status.conflict).toBe("CNF-028");
    expect(absent?.status.paid).toBe(false);
    expect(absent?.similar).toEqual(["sculta", "geomeshy", "blender", "symplect3d"]);
    expect(absent?.mcp_servers[0]?.label).toContain("disabled by default");
    expect(absent?.sources).toEqual(expect.arrayContaining(
      ["catalog", "pipeline-registry", "ecosystem-registry", "actions"]));
    // Detected but probe failed: detected, still never verified.
    const failed = await item(baseDeps({ actions: bobAction({
      detected: true,
      detail: "bob binary detected via BOB_BIN but version probe failed — not verified (see CONFLICTS.md#CNF-028)",
    }) }), "bob");
    expect(failed?.installed.verified).toBe(false);
    expect(failed?.status.label).toContain("version probe failed");
    // Configured without verified (presence only) must not green-check.
    const presence = await item(baseDeps({ actions: bobAction({
      configured: true, detected: true, detail: "bob present" }) }), "bob");
    expect(presence?.installed.verified).toBe(false);
    // Probe passed: verified even though the MCP registry entry is
    // disabled (that disables one surface, not the tool); conflict
    // chip stays for the caveats.
    const ok = await item(baseDeps({ actions: bobAction({
      configured: true, detected: true, verified: true,
      detail: "bob 2.0 verified via BOB_BIN (bob version probe passed; CNF-028 caveats apply)",
    }) }), "bob");
    expect(ok?.installed.verified).toBe(true);
    expect(ok?.status.pill).toBe("ready");
    expect(ok?.status.conflict).toBe("CNF-028");
    expect(ok?.installed.evidence.join(" ")).toContain("bob 2.0 verified via BOB_BIN");
    expect(JSON.stringify(ok)).not.toContain(process.cwd());
  });
});
