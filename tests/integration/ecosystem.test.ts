import { afterEach, describe, expect, it } from "vitest";
import { appFixture } from "../support/app-fixture.js";

let fx: Awaited<ReturnType<typeof appFixture>> | undefined;
afterEach(async () => { await fx?.dispose(); fx = undefined; });

describe("ecosystem routes", () => {
  it("registry, presets, actions status, models", async () => {
    fx = await appFixture();
    const reg = await (await fx.app.request("/api/ecosystem/registry")).json() as { items: Array<{ id: string; disabled: boolean }> };
    expect(reg.items.map(i => i.id)).toContain("rust-blender-mcp");
    expect(reg.items.map(i => i.id)).toContain("symplect3d");
    expect(reg.items.map(i => i.id)).toContain("bob");
    expect(reg.items.every(i => i.disabled)).toBe(true);
    const presets = await (await fx.app.request("/api/ecosystem/blender/presets")).json() as { items: Array<{ id: string }> };
    expect(presets.items.map(i => i.id)).toEqual(["blosm", "infinigen", "chisel", "tambora", "mpfb2", "auto-building"]);
    const actions = await (await fx.app.request("/api/ecosystem/actions/status")).json() as { items: Array<{ id: string; detail: string }> };
    expect(actions.items).toHaveLength(5);
    expect(actions.items.map(i => i.id)).toContain("symplect3d");
    expect(actions.items.map(i => i.id)).toContain("bob");
    const models = await (await fx.app.request("/api/ecosystem/ai-workers/models")).json() as { items: Array<{ license_warning: string }> };
    expect(models.items).toHaveLength(6);
    expect(models.items[0]?.license_warning).toContain("CC BY-NC");
  });
  it("ai worker mock job + cancel + unconfigured 409", async () => {
    fx = await appFixture();
    const res = await fx.json("/api/ecosystem/ai-workers/jobs", { model_id: "kimodo", driver: "mock", input: { prompt: "walk" } });
    expect(res.status).toBe(200);
    const job = await res.json() as { id: string; state: string; mock: boolean };
    expect(job.state).toBe("done"); expect(job.mock).toBe(true);
    const events = await fx.app.request(`/api/ecosystem/ai-workers/jobs/${job.id}/events`);
    expect(await events.text()).toContain("snapshot");
    const bad = await fx.json("/api/ecosystem/ai-workers/jobs", { model_id: "trellis2", driver: "generic" });
    expect(bad.status).toBe(409);
    expect(JSON.stringify(await bad.json())).toContain("CNF-009");
  });
  it("actions bypass + mesh2motion format gating + traversal blocked", async () => {
    fx = await appFixture();
    const roots = await (await fx.app.request("/api/files/roots")).json() as { items: Array<{ id: string; writable: boolean }> };
    const root = roots.items.find(r => r.writable) ?? roots.items[0];
    const fbx = await fx.json("/api/ecosystem/actions/run", { action: "mesh2motion", root_id: root?.id, rel: "x.fbx" });
    expect(fbx.status).toBe(422);
    const repair = await fx.json("/api/ecosystem/actions/run", { action: "repair", root_id: root?.id, rel: "../escape.glb" });
    expect([403, 404, 409, 422]).toContain(repair.status);
    const dl = await fx.json("/api/ecosystem/polyhaven/download",
      { url: "https://evil.example.com/x.jpg", asset_id: "x", map_key: "Diffuse", root_id: root?.id, mapsynth_scan: true, rel_dir: "refs" });
    expect(dl.status).toBe(400);
  });
});
