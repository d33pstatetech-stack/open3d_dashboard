import { describe, expect, it } from "vitest";
import { appFixture } from "../support/app-fixture.js";

const FAKE = "fake-test-key-abcdef9876";

describe("API keys settings flow", () => {
  it("set -> masked (value never returned) -> test presence -> unset; mapsynth listed", async () => {
    const f = await appFixture();
    try {
      const put = await f.json("/api/secrets/JEV_API_KEY", { value: FAKE }, f.origin, "PUT");
      expect(put.status).toBe(200);
      const putBody = await put.text();
      expect(putBody).not.toContain(FAKE);
      expect(JSON.parse(putBody).masked).toBe("••••9876");

      const list = await (await f.app.request("/api/secrets")).json() as any;
      const names = list.items.map((i: any) => i.name);
      for (const n of ["JEV_API_KEY", "BIVIA_API_KEY", "SCALEDOWN_API_KEY", "MODAL_TOKEN_ID", "MODAL_TOKEN_SECRET", "ATLAS_API_KEY"])
        expect(names).toContain(n);
      // Atlas slot starts empty; presence-only test never calls Atlas (CNF-027).
      const atlas = list.items.find((i: any) => i.name === "ATLAS_API_KEY");
      expect(atlas.present).toBe(false);
      expect(atlas.test).toBe("presence");
      const atlasTest = await (await f.json("/api/secrets/ATLAS_API_KEY/test", {})).json() as any;
      expect(atlasTest).toMatchObject({ ok: false, configured: false });
      expect(JSON.stringify(list)).not.toContain(FAKE);
      const jev = list.items.find((i: any) => i.name === "JEV_API_KEY");
      expect(jev.present).toBe(true); expect(jev.unlocks).toBeTruthy(); expect(jev.fallback).toBeTruthy();

      // Modal pairing test: ID alone is not ok, both present is ok.
      await f.json("/api/secrets/MODAL_TOKEN_ID", { value: "ak-fake-id-1111" }, f.origin, "PUT");
      let test = await (await f.json("/api/secrets/MODAL_TOKEN_ID/test", {})).json() as any;
      expect(test.ok).toBe(false);
      await f.json("/api/secrets/MODAL_TOKEN_SECRET", { value: "as-fake-secret-2222" }, f.origin, "PUT");
      test = await (await f.json("/api/secrets/MODAL_TOKEN_ID/test", {})).json() as any;
      expect(test.ok).toBe(true);
      expect(JSON.stringify(test)).not.toContain("ak-fake");

      const unset = await f.app.request("/api/secrets/JEV_API_KEY", { method: "DELETE", headers: { origin: f.origin } });
      expect(unset.status).toBe(204);
      const after = await (await f.app.request("/api/secrets")).json() as any;
      expect(after.items.find((i: any) => i.name === "JEV_API_KEY").present).toBe(false);

      // Unknown names and empty values are refused.
      expect((await f.json("/api/secrets/NOPE_KEY", { value: "x" }, f.origin, "PUT")).status).toBe(422);
      expect((await f.json("/api/secrets/JEV_API_KEY", { value: "  " }, f.origin, "PUT")).status).toBe(422);

      // MapSynth adapter is registered (binary absent on CI -> unavailable with remedy, not a counts failure).
      const tools = await (await f.app.request("/api/tools")).json() as any;
      const items = tools.items ?? tools.tools ?? [];
      const ms = items.find((t: any) => (t.id ?? t.manifest?.id) === "mapsynth");
      expect(ms).toBeTruthy();
      expect(JSON.stringify(ms)).not.toMatch(/commands length 9 != 18/);
    } finally { await f.dispose(); }
  });
});
