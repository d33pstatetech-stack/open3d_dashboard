import { describe, expect, it } from "vitest";
import { appFixture } from "../support/app-fixture.js";

describe("pipeline service", () => {
  it("creates asset, gates spend, requires reference before trellis", async () => {
    const f = await appFixture();
    try {
      const created = await f.json("/api/pipeline/assets", { name: "Test Mouse", brief: "a mouse" });
      expect(created.status).toBe(201);
      const asset = await created.json() as any;
      expect(asset.slug).toBe("test-mouse");
      expect(asset.stages.map((s: any) => s.stage_id)).toEqual(["trellis2", "cleanup", "unirig", "rename", "clips", "texture", "export"]);
      const noConfirm = await f.json(`/api/pipeline/assets/${asset.slug}/stages/trellis2/run`, {});
      expect(noConfirm.status).toBe(400);
      const noRef = await f.json(`/api/pipeline/assets/${asset.slug}/stages/trellis2/run`, { confirm_spend: true });
      expect(noRef.status).toBe(400);
      const list = await (await f.app.request("/api/pipeline/assets")).json() as any;
      expect(list.items).toHaveLength(1);
    } finally { await f.dispose(); }
  });
});
