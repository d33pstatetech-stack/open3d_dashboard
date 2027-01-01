import { describe, expect, it } from "vitest";
import path from "node:path";
import { CapabilitiesStore } from "../../server/src/capabilities/loader.js";
import { timeoutFor } from "../../server/src/validation/timeouts.js";
import { SECRET_CATALOG, maskSecret } from "../../server/src/secrets-catalog.js";
import { isSecretName } from "../../server/src/features/llm.js";
import { mapsynthManifest } from "../../server/src/adapters/builtin.js";

describe("mapsynth incorporation", () => {
  it("real mapsynth capabilities load through CapabilitiesStore (counts bug regression)", async () => {
    const store = new CapabilitiesStore(path.resolve("docs/mapsynth-capabilities.json"));
    const snap = await store.load(true);
    expect(snap.ok).toBe(true);
  });
  it("health versionRegex matches real `list` output (was quadruple-escaped)", () => {
    const re = new RegExp(mapsynthManifest("/tmp/out").health.versionRegex!);
    expect(re.test("forest_floor v1 lum 0.5 slope 0.1 tilt 0.2")).toBe(true);
  });
  it("timeouts are keyed by tool+command, not command alone", () => {
    expect(timeoutFor("fit", null, "mapsynth").hardCapMs).toBe(7_200_000);
    expect(timeoutFor("fit").hardCapMs).toBeLessThan(7_200_000);
    expect(timeoutFor("gen", null, "geomeshy").hardCapMs).toBeLessThan(1_200_000);
  });
});

describe("secrets catalog", () => {
  it("covers every key the code references and all are storable", () => {
    const names = SECRET_CATALOG.map((e) => e.name);
    for (const n of ["JEV_API_KEY", "BIVIA_API_KEY", "SCALEDOWN_API_KEY", "MODAL_TOKEN_ID",
      "MODAL_TOKEN_SECRET", "ATLAS_API_KEY", "LLM_API_KEY", "SYSTEM1_API_KEY", "MCP_REMOTE_TOKEN"]) {
      expect(names).toContain(n);
      expect(isSecretName(n)).toBe(true);
    }
    for (const e of SECRET_CATALOG) { expect(e.unlocks.length).toBeGreaterThan(10); expect(e.fallback.length).toBeGreaterThan(10); }
    // Atlas key slot: presence-only test, never a live probe on Jerry's credits (CNF-027).
    const atlas = SECRET_CATALOG.find((e) => e.name === "ATLAS_API_KEY");
    expect(atlas?.test).toBe("presence");
    expect(atlas?.fallback).toContain("slot");
  });
  it("mask shows at most last 4", () => {
    expect(maskSecret("sk-abcdefghij1234")).toBe("••••1234");
    expect(maskSecret("short")).toBe("••••");
    expect(maskSecret("")).toBeNull();
    expect(maskSecret(null)).toBeNull();
  });
});
