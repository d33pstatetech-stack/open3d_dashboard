import { describe, expect, it } from "vitest";
import {
  evalSdf, generateWgsl, groundHeight, smin, validateSdfGraph, worldWorkflowPlan,
  type SdfGraph,
} from "../../server/src/pipeline/world.js";

const sphere: SdfGraph = { version: 1, root: { kind: "primitive", shape: "sphere", params: { radius: 2 } } };
const colonnade: SdfGraph = {
  version: 1, name: "ruined colonnade",
  materials: [{ id: "stone", albedo: [0.7, 0.65, 0.6], roughness: 0.9 }, { id: "water" }],
  root: { kind: "op", op: "union", children: [
    { kind: "primitive", shape: "plane", params: { normal: [0, 1, 0], offset: 0 }, material: "stone" },
    { kind: "repeat", spacing: [6, 0, 0], child:
      { kind: "primitive", shape: "capsule", params: { a: [0, 0, 0], b: [0, 5, 0], radius: 0.5 }, material: "stone" } },
    { kind: "primitive", shape: "box", params: { half_extents: [3, 0.5, 2] },
      transform: { translate: [0, 5.5, 0] }, material: "stone" },
  ] },
};

describe("SDF graph validator", () => {
  it("accepts a colonnade graph and counts nodes", () => {
    const r = validateSdfGraph(colonnade);
    expect(r.ok).toBe(true); expect(r.node_count).toBe(5);
  });
  it("rejects unknown shape/op/kind, bad version, unknown material", () => {
    expect(validateSdfGraph({ version: 2, root: sphere.root }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "primitive", shape: "cone", params: {} } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "op", op: "xor", children: [sphere.root] } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "mesh" } }).ok).toBe(false);
    const badMat = structuredClone(colonnade) as any;
    badMat.root.children[0].material = "unobtanium";
    expect(validateSdfGraph(badMat).errors.join(" ")).toContain("unknown material");
  });
  it("rejects non-finite numbers, missing smin k, bad spacing, injection ids", () => {
    expect(validateSdfGraph({ version: 1, root: { kind: "primitive", shape: "sphere", params: { radius: NaN } } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "primitive", shape: "sphere", params: { radius: Infinity } } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "primitive", shape: "sphere", params: { radius: -1 } } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "op", op: "smin", children: [sphere.root, sphere.root] } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "repeat", spacing: [0, 0, 0], child: sphere.root } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, materials: [{ id: "x; evil()" }], root: sphere.root }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "primitive", shape: "sphere",
      params: { radius: 1, hack: 1 } } }).ok).toBe(false);
  });
  it("enforces node and depth caps", () => {
    let deep: any = sphere.root;
    for (let i = 0; i < 40; i++) deep = { kind: "repeat", spacing: [1, 0, 0], child: deep };
    expect(validateSdfGraph({ version: 1, root: deep }).ok).toBe(false);
    const wide = { version: 1, root: { kind: "op", op: "union",
      children: Array.from({ length: 64 }, () => ({ kind: "op", op: "union",
        children: Array.from({ length: 64 }, () => sphere.root) })) } };
    const r = validateSdfGraph(wide);
    expect(r.ok).toBe(false); expect(r.errors.join(" ")).toContain("node count");
  });
});

describe("SDF evaluator", () => {
  it("sphere/box/torus/plane/capsule known values", () => {
    expect(evalSdf(sphere, [3, 0, 0])).toBeCloseTo(1);
    expect(evalSdf(sphere, [0, 0, 0])).toBeCloseTo(-2);
    const box: SdfGraph = { version: 1, root: { kind: "primitive", shape: "box", params: { half_extents: [1, 2, 3] } } };
    expect(evalSdf(box, [2, 0, 0])).toBeCloseTo(1);
    expect(evalSdf(box, [0, 0, 0])).toBeCloseTo(-1);
    const torus: SdfGraph = { version: 1, root: { kind: "primitive", shape: "torus",
      params: { major_radius: 3, minor_radius: 1 } } };
    expect(evalSdf(torus, [3, 0, 0])).toBeCloseTo(-1);
    expect(evalSdf(torus, [5, 0, 0])).toBeCloseTo(1);
    const plane: SdfGraph = { version: 1, root: { kind: "primitive", shape: "plane",
      params: { normal: [0, 2, 0], offset: 0 } } };
    expect(evalSdf(plane, [0, 4, 0])).toBeCloseTo(4); // normal normalized
    const capsule: SdfGraph = { version: 1, root: { kind: "primitive", shape: "capsule",
      params: { a: [0, 0, 0], b: [0, 4, 0], radius: 0.5 } } };
    expect(evalSdf(capsule, [1.5, 2, 0])).toBeCloseTo(1);
    expect(evalSdf(capsule, [0, 6, 0])).toBeCloseTo(1.5);
  });
  it("transform translate + uniform scale", () => {
    const g: SdfGraph = { version: 1, root: { kind: "primitive", shape: "sphere",
      params: { radius: 1 }, transform: { translate: [10, 0, 0], scale: 2 } } };
    expect(evalSdf(g, [13, 0, 0])).toBeCloseTo(1);
    expect(evalSdf(g, [10, 0, 0])).toBeCloseTo(-2);
  });
  it("ops: union/subtract/intersect/smin", () => {
    const two: SdfGraph = { version: 1, root: { kind: "op", op: "subtract", children: [
      { kind: "primitive", shape: "box", params: { half_extents: [2, 2, 2] } },
      { kind: "primitive", shape: "sphere", params: { radius: 1 } } ] } };
    expect(evalSdf(two, [0, 0, 0])).toBeCloseTo(1); // carved out
    expect(evalSdf(two, [1.5, 0, 0])).toBeCloseTo(-0.5);
    expect(smin(0, 0, 1)).toBeCloseTo(-0.25);
    expect(smin(0, 10, 1)).toBeCloseTo(0);
    const blend: SdfGraph = { version: 1, root: { kind: "op", op: "smin", k: 1, children: [
      { kind: "primitive", shape: "sphere", params: { radius: 1 } },
      { kind: "primitive", shape: "sphere", params: { radius: 1 }, transform: { translate: [2, 0, 0] } } ] } };
    expect(evalSdf(blend, [1, 0, 0])).toBeLessThan(0); // bridge between touching spheres
  });
  it("domain repetition tiles the child", () => {
    const g: SdfGraph = { version: 1, root: { kind: "repeat", spacing: [6, 0, 0],
      child: { kind: "primitive", shape: "sphere", params: { radius: 1 } } } };
    expect(evalSdf(g, [6, 0, 0])).toBeCloseTo(-1);
    expect(evalSdf(g, [12, 0, 0])).toBeCloseTo(-1);
    expect(evalSdf(g, [3, 0, 0])).toBeCloseTo(2);
    expect(evalSdf(colonnade, [6, 2.5, 0])).toBeCloseTo(-0.5); // repeated column
  });
  it("groundHeight finds surfaces, null on miss/inside", () => {
    expect(groundHeight(sphere, 0, 0)).toBeCloseTo(2, 3);
    expect(groundHeight(sphere, 10, 0)).toBeNull();
    expect(groundHeight(colonnade, 3, 0)).toBeCloseTo(6, 3); // entablature top
    expect(groundHeight(colonnade, 20, 20)).toBeCloseTo(0, 3); // ground plane
  });
});

describe("WGSL codegen", () => {
  it("emits primitives/ops/raymarcher with inlined numbers", () => {
    const wgsl = generateWgsl(colonnade);
    for (const needle of ["fn sdfWorld", "fn raymarchWorld", "sdPlane", "sdCapsule", "sdBox", "opRepeat", "min("])
      expect(wgsl).toContain(needle);
    expect(wgsl).toContain("vec3<f32>(6.0, 0.0, 0.0)");
    expect(wgsl).not.toContain("ruined colonnade"); // name never emitted
    expect(wgsl).not.toContain("stone"); // material ids never emitted
  });
  it("refuses invalid graphs; no string injection surface", () => {
    const evil = { version: 1, name: "x\"; evil(); //", root: { kind: "primitive", shape: "sphere",
      params: { radius: 1 }, material: "a; evil()" } } as unknown as SdfGraph;
    expect(() => generateWgsl(evil)).toThrow(/invalid SDF graph/);
    const named = generateWgsl({ ...sphere, name: "x\"; evil(); //" });
    expect(named).not.toContain("evil");
  });
});

describe("world workflow plan", () => {
  it("ordered stages with honest statuses", () => {
    const { stages } = worldWorkflowPlan();
    expect(stages.map(s => s.id)).toEqual(
      ["brief", "preview", "collision", "bake-mesh", "bake-splat", "dressing", "qa", "export"]);
    // Brief is a slot: skill bundle not installed in .agents/skills
    // (CNF-022); validator/evaluator readiness is the collision stage.
    expect(stages.find(s => s.id === "brief")?.status).toBe("slot");
    expect(stages.find(s => s.id === "brief")?.conflict).toBe("CNF-022");
    expect(stages.find(s => s.id === "bake-mesh")?.tool_id).toBe("libfive-fidget");
    expect(stages.find(s => s.id === "bake-mesh")?.conflict).toBe("CNF-023");
    expect(stages.find(s => s.id === "collision")?.status).toBe("ready");
    expect(stages.find(s => s.id === "qa")?.tool_id).toBe("symplect3d");
    expect(stages.find(s => s.id === "qa")?.conflict).toBe("CNF-014");
    for (const s of stages) {
      expect(s.inputs.length).toBeGreaterThan(0);
      expect(s.outputs.length).toBeGreaterThan(0);
      if (s.status !== "ready") expect(s.conflict).toMatch(/^CNF-\d+$/);
    }
  });
});

describe("validator hardening (review fixes)", () => {
  it("material reference checked even when materials omitted/empty", () => {
    const ref = { kind: "primitive", shape: "sphere", params: { radius: 1 }, material: "stone" };
    expect(validateSdfGraph({ version: 1, root: ref }).errors.join(" ")).toContain("unknown material");
    expect(validateSdfGraph({ version: 1, materials: [], root: ref }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, materials: [{ id: "stone" }], root: ref }).ok).toBe(true);
  });
  it("rejects unknown keys at top level, material, node, transform", () => {
    expect(validateSdfGraph({ version: 1, root: sphere.root, evil: 1 }).errors.join(" ")).toContain("unknown key");
    expect(validateSdfGraph({ version: 1, materials: [{ id: "stone", evil: 1 }], root: sphere.root }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { ...sphere.root, evil: 1 } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "op", op: "union", evil: 1, children: [sphere.root] } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "repeat", spacing: [1, 0, 0], evil: 1, child: sphere.root } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "primitive", shape: "sphere",
      params: { radius: 1 }, transform: { rotate: [0, 1, 0] } } }).ok).toBe(false);
  });
  it("rejects nonzero magnitudes below the 1e-6 floor", () => {
    const prim = (params: unknown, extra: object = {}) =>
      ({ version: 1, root: { kind: "primitive", shape: "sphere", params, ...extra } });
    expect(validateSdfGraph(prim({ radius: 1e-9 })).ok).toBe(false);
    expect(validateSdfGraph(prim({ radius: 1e-6 })).ok).toBe(true);
    expect(validateSdfGraph(prim({ radius: 1 }, { transform: { scale: 1e-9 } })).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "repeat", spacing: [1e-9, 0, 0], child: sphere.root } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, root: { kind: "op", op: "smin", k: 1e-9,
      children: [sphere.root, sphere.root] } }).ok).toBe(false);
    expect(validateSdfGraph({ version: 1, materials: [{ id: "m", roughness: 1e-9 }], root: sphere.root }).ok).toBe(false);
    // Zero stays legal where the schema allows it (spacing axis, offset).
    expect(validateSdfGraph({ version: 1, root: { kind: "primitive", shape: "plane",
      params: { normal: [0, 1, 0], offset: 0 } } }).ok).toBe(true);
  });
  it("caps collected errors; unbounded params keys summarize to one error", () => {
    const manyKeys = { version: 1, root: { kind: "primitive", shape: "sphere",
      params: { radius: 1, ...Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`k${i}`, 1])) } } };
    const r1 = validateSdfGraph(manyKeys);
    expect(r1.ok).toBe(false);
    expect(r1.errors).toHaveLength(1);
    expect(r1.errors[0]).toContain("5000 unknown key(s)");
    const badPrim = { kind: "primitive", shape: "sphere", params: { radius: -1 }, material: "nope", evil: 1 };
    const wide = { version: 1, root: { kind: "op", op: "union",
      children: Array.from({ length: 64 }, () => ({ kind: "op", op: "union",
        children: Array.from({ length: 8 }, () => badPrim) })) } };
    const r2 = validateSdfGraph(wide);
    expect(r2.ok).toBe(false);
    expect(r2.errors_truncated).toBe(true);
    expect(r2.errors.length).toBeLessThanOrEqual(51);
    expect(r2.errors.at(-1)).toContain("errors truncated");
  });
  it("groundHeight range/resolution limits are real", () => {
    const high: SdfGraph = { version: 1, root: { kind: "primitive", shape: "sphere",
      params: { radius: 2 }, transform: { translate: [0, 150, 0] } } };
    expect(groundHeight(high, 0, 0)).toBeNull(); // above top=100 scan range
    const thin: SdfGraph = { version: 1, root: { kind: "primitive", shape: "box",
      params: { half_extents: [1, 0.1, 1] }, transform: { translate: [0, 0.25, 0] } } };
    expect(groundHeight(thin, 0, 0)).toBeNull(); // thinner than 0.5 scan step: missed
  });
});
