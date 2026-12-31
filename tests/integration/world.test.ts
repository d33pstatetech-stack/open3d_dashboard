import { describe, expect, it } from "vitest";
import { appFixture } from "../support/app-fixture.js";

const graph = { version: 1, name: "colonnade", materials: [{ id: "stone" }],
  root: { kind: "op", op: "union", children: [
    { kind: "primitive", shape: "plane", params: { normal: [0, 1, 0], offset: 0 }, material: "stone" },
    { kind: "primitive", shape: "sphere", params: { radius: 2 }, transform: { translate: [0, 2, 0] } },
  ] } };

describe("world endpoints", () => {
  it("GET workflow lists ordered stages", async () => {
    const f = await appFixture();
    try {
      const res = await f.app.request("/api/pipeline/world/workflow");
      expect(res.status).toBe(200);
      const body = await res.json() as any;
      expect(body.stages.map((s: any) => s.id)).toEqual(
        ["brief", "preview", "collision", "bake-mesh", "bake-splat", "dressing", "qa", "export"]);
    } finally { await f.dispose(); }
  });
  it("POST plan validates, probes, and generates WGSL", async () => {
    const f = await appFixture();
    try {
      const ok = await f.json("/api/pipeline/world/plan", { graph, probes: [[0, 5, 0], [0, 0, 0], ["x"]] });
      expect(ok.status).toBe(200);
      const body = await ok.json() as any;
      expect(body.ok).toBe(true);
      expect(body.node_count).toBe(3);
      expect(body.probe_results[0].distance).toBeCloseTo(1);
      expect(body.probe_results[0].ground_height).toBeCloseTo(4, 3);
      expect(body.probe_results[2].error).toContain("[x,y,z]");
      expect(body.wgsl_bytes).toBeGreaterThan(500);
      expect(body.wgsl_preview).toContain("fn sdfWorld");
      expect(body.wgsl_preview.length).toBeLessThanOrEqual(4000);

      const bad = await f.json("/api/pipeline/world/plan",
        { graph: { version: 1, root: { kind: "primitive", shape: "cone", params: {} } } });
      expect(bad.status).toBe(400);
      expect(((await bad.json()) as any).errors.length).toBeGreaterThan(0);
    } finally { await f.dispose(); }
  });
});

describe("world plan hardening (review fixes)", () => {
  it("probes capped at 32 with explicit truncation flag; huge probe rejected per-probe", async () => {
    const f = await appFixture();
    try {
      const many = Array.from({ length: 40 }, () => [0, 5, 0]);
      const res = await f.json("/api/pipeline/world/plan", { graph, probes: many });
      const body = await res.json() as any;
      expect(body.probes_requested).toBe(40);
      expect(body.probes_evaluated).toBe(32);
      expect(body.probes_truncated).toBe(true);
      expect(body.probe_results).toHaveLength(32);

      const huge = await f.json("/api/pipeline/world/plan",
        { graph, probes: [[2e6, 0, 0], [1e6, 0, 0]] });
      const hugeBody = await huge.json() as any;
      expect(hugeBody.probe_results[0].error).toContain("|coord|");
      expect(hugeBody.probes_truncated).toBe(false);
      expect(Number.isFinite(hugeBody.probe_results[1].distance)).toBe(true);
    } finally { await f.dispose(); }
  });
  it("validation errors capped in response; world/plan on json body cap, not 64MB upload cap", async () => {
    const f = await appFixture();
    try {
      const badPrim = { kind: "primitive", shape: "sphere", params: { radius: -1 }, material: "nope", evil: 1 };
      const wide = { version: 1, root: { kind: "op", op: "union",
        children: Array.from({ length: 64 }, () => ({ kind: "op", op: "union",
          children: Array.from({ length: 8 }, () => badPrim) })) } };
      const bad = await f.json("/api/pipeline/world/plan", { graph: wide });
      expect(bad.status).toBe(400);
      const badBody = await bad.json() as any;
      expect(badBody.errors_truncated).toBe(true);
      expect(badBody.errors.length).toBeLessThanOrEqual(51);

      // Declared content-length above the 2MB json cap (but below the
      // 64MB upload cap) must be refused on this path.
      const res = await f.app.request("/api/pipeline/world/plan", {
        method: "POST",
        headers: { origin: f.origin, "content-type": "application/json",
          "content-length": String(3 * 1024 * 1024) },
        body: JSON.stringify({ graph }),
      });
      expect(res.status).toBe(413);
    } finally { await f.dispose(); }
  });
});
