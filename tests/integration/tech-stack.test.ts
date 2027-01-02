import { afterEach, describe, expect, it } from "vitest";
import { appFixture } from "../support/app-fixture.js";

let fx: Awaited<ReturnType<typeof appFixture>> | undefined;
afterEach(async () => { await fx?.dispose(); fx = undefined; });

describe("GET /api/ecosystem/tech-stack", () => {
  it("200 shape: 7 categories, 75 deduped items, relations resolve", async () => {
    fx = await appFixture();
    const res = await fx.app.request("/api/ecosystem/tech-stack?refresh=1");
    expect(res.status).toBe(200);
    const payload = await res.json() as {
      generated_at: string; checked_at: string;
      categories: Array<{ id: string; label: string; description: string }>;
      items: Array<{ id: string; category: string; keywords: string[];
        status: { pill: string; label: string; conflict: string | null; paid: boolean };
        installed: { verified: boolean; evidence: string[]; missing: string[] };
        integrates_with: string[]; similar: string[]; sources: string[] }>;
    };
    expect(payload.categories).toHaveLength(7);
    expect(payload.items).toHaveLength(75);
    expect(payload.items.filter((i) => i.category === "paid-not-owned")).toHaveLength(2);
    expect(payload.items.filter((i) => i.category === "generate")).toHaveLength(14);
    expect(payload.items.filter((i) => i.category === "world-terrain")).toHaveLength(18);
    expect(payload.items.filter((i) => i.category === "view-render")).toHaveLength(9);
    expect(payload.items.filter((i) => i.category === "rig-animate")).toHaveLength(4);
    const ids = new Set(payload.items.map((i) => i.id));
    expect(ids.size).toBe(75);
    for (const item of payload.items) {
      for (const ref of [...item.integrates_with, ...item.similar])
        expect(ids.has(ref), `${item.id} -> ${ref}`).toBe(true);
      if (item.installed.verified) expect(item.installed.evidence.length).toBeGreaterThan(0);
    }
    expect(payload.items.filter((i) => i.id === "opengame")).toHaveLength(1);
  });

  it("no secret/env values or absolute paths in payload; bypassed carry conflicts", async () => {
    process.env.JEV_API_KEY = "jev-secret-value-should-not-leak";
    process.env.SYMPLECT3D_BIN = process.execPath;
    process.env.BOB_BIN = "/nonexistent/bob";
    process.env.ATLAS_API_KEY = "atlas-secret-value-should-not-leak";
    try {
      fx = await appFixture();
      const res = await fx.app.request("/api/ecosystem/tech-stack?refresh=1");
      const text = await res.text();
      expect(text).not.toContain("jev-secret-value-should-not-leak");
      expect(text).not.toContain("atlas-secret-value-should-not-leak");
      expect(text).not.toContain(process.execPath);
      expect(text).not.toContain(process.cwd());
      const payload = JSON.parse(text) as { items: Array<{
        id: string; status: { pill: string; conflict: string | null };
        installed: { verified: boolean } }> };
      const byId = new Map(payload.items.map((i) => [i.id, i]));
      expect(byId.get("jev")?.installed.verified).toBe(false);
      expect(byId.get("symplect3d")?.installed.verified).toBe(false);
      expect(byId.get("symplect3d")?.status.conflict).toBe("CNF-014");
      expect(byId.get("filament")?.status.conflict).toBe("CNF-007");
      expect(byId.get("filament")?.installed.verified).toBe(false);
      expect(byId.get("tambora")?.installed.verified).toBe(false);
      expect(byId.get("tambora")?.status.conflict).toBe("CNF-026");
      // Atlas key present: configured only, never verified (CNF-027).
      expect(byId.get("atlas")?.installed.verified).toBe(false);
      expect(byId.get("atlas")?.status.pill).toBe("configured");
      expect(byId.get("atlas")?.status.conflict).toBe("CNF-027");
      // Bob absent (BOB_BIN points nowhere): never verified (CNF-028).
      expect(byId.get("bob")?.installed.verified).toBe(false);
      expect(byId.get("bob")?.status.conflict).toBe("CNF-028");
      // MPFB2/Handcraft slots: never verified (CNF-029/030).
      expect(byId.get("mpfb2")?.installed.verified).toBe(false);
      expect(byId.get("mpfb2")?.status.conflict).toBe("CNF-029");
      expect(byId.get("handcraft")?.installed.verified).toBe(false);
      expect(byId.get("handcraft")?.status.conflict).toBe("CNF-030");
      // Location Scout hosted slot: never verified (CNF-031).
      expect(byId.get("location-scout")?.installed.verified).toBe(false);
      expect(byId.get("location-scout")?.status.conflict).toBe("CNF-031");
      // Tiny Planet hosted slot: never verified (CNF-032 license gate).
      expect(byId.get("tiny-planet")?.installed.verified).toBe(false);
      expect(byId.get("tiny-planet")?.status.conflict).toBe("CNF-032");
      // Paid-not-owned slots: never verified (CNF-033/034).
      expect(byId.get("greenlight-forge")?.installed.verified).toBe(false);
      expect(byId.get("greenlight-forge")?.status.conflict).toBe("CNF-033");
      expect(byId.get("auto-building")?.installed.verified).toBe(false);
      expect(byId.get("auto-building")?.status.conflict).toBe("CNF-034");
    } finally {
      delete process.env.JEV_API_KEY;
      delete process.env.SYMPLECT3D_BIN;
      delete process.env.BOB_BIN;
      delete process.env.ATLAS_API_KEY;
    }
  });
});
