import { describe, expect, it } from "vitest";
import {
  ATLAS_MCP_URL, ATLAS_TASKS, assertAtlasRunAllowed,
} from "../../server/src/pipeline/atlas.js";
import { ApiError } from "../../server/src/http/errors.js";

const code = (fn: () => unknown) => {
  try { fn(); return null; } catch (e) { return e instanceof ApiError ? e : null; }
};

describe("Atlas spend gate (CNF-027): registration only, nothing can spend", () => {
  it("six core tasks + hosted MCP URL recorded", () => {
    expect([...ATLAS_TASKS]).toEqual([
      "atlasTextToImage", "images2PosedRGBD", "atlasGenerate",
      "atlasChisel", "posedImages2Splats", "splats2Mesh",
    ]);
    expect(ATLAS_MCP_URL).toBe("https://api.atlas.worldlabs.ai/mcp");
  });
  it("no key: refused as secret_missing even with spend confirmation", () => {
    const err = code(() => assertAtlasRunAllowed(
      { hasKey: false, confirmSpend: true, task: "posedImages2Splats" }));
    expect(err?.code).toBe("secret_missing");
    expect(err?.message).toContain("CNF-027");
  });
  it("key but no per-run confirmation: refused as spend_confirmation with estimate", () => {
    const err = code(() => assertAtlasRunAllowed(
      { hasKey: true, task: "posedImages2Splats" }));
    expect(err?.code).toBe("bad_request");
    expect(err?.details?.reason).toBe("spend_confirmation");
    expect(err?.details?.credits_est).toBe(500); // draft-first default
    expect(err?.details?.cost_usd_est).toBe(0.5);
  });
  it("dynamic-cost task needs an explicit estimate before confirmation", () => {
    const err = code(() => assertAtlasRunAllowed(
      { hasKey: true, confirmSpend: true, task: "atlasGenerate" }));
    expect(err?.code).toBe("validation_failed");
    expect(err?.details?.reason).toBe("estimate_required");
  });
  it("key + confirmation + estimate passes the gate (execution still not wired)", () => {
    expect(assertAtlasRunAllowed(
      { hasKey: true, confirmSpend: true, task: "splats2Mesh" }))
      .toEqual({ task: "splats2Mesh", credits: 500, cost_usd_est: 0.5 });
    expect(assertAtlasRunAllowed(
      { hasKey: true, confirmSpend: true, task: "posedImages2Splats", estimatedCredits: 5000 }))
      .toEqual({ task: "posedImages2Splats", credits: 5000, cost_usd_est: 5 });
  });
  it("unknown task and non-positive estimates refused", () => {
    expect(code(() => assertAtlasRunAllowed(
      { hasKey: true, confirmSpend: true, task: "marbleGenerate" as never }))?.code)
      .toBe("validation_failed");
    expect(code(() => assertAtlasRunAllowed(
      { hasKey: true, confirmSpend: true, task: "splats2Mesh", estimatedCredits: 0 }))?.code)
      .toBe("validation_failed");
  });
});
