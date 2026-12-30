import { describe, expect, it } from "vitest";
import { appFixture } from "../support/app-fixture.js";
import { loadProtectedPaths, isProtectedPath, isReadForbiddenPath } from "../../server/src/security/protected.js";
import { loadEnv } from "../../server/src/config/env.js";

describe("security gates (H1-H3, M5)", () => {
  it("rejects foreign Host header (DNS rebinding)", async () => {
    const f = await appFixture();
    try {
      const res = await f.app.request("/api/health", { headers: { host: "evil.example.com" } });
      expect(res.status).toBe(400);
      const ok = await f.app.request("/api/health", { headers: { host: `127.0.0.1:${f.env.port}` } });
      expect(ok.status).toBe(200);
    } finally { await f.dispose(); }
  });

  it("disabled/placeholder adapter cannot create jobs", async () => {
    const f = await appFixture();
    try {
      const tools = await (await f.app.request("/api/tools")).json() as any;
      const disabled = tools.items.find((t: any) => t.state === "disabled" || t.state === "unavailable");
      expect(disabled).toBeTruthy();
      const res = await f.json(`/api/tools/${disabled.id}/jobs`, {});
      expect([400, 403, 404, 409]).toContain(res.status);
      expect(f.start).not.toHaveBeenCalled();
    } finally { await f.dispose(); }
  });

  it("permissions/validate does not mutate and rejects non-array", async () => {
    const f = await appFixture();
    try {
      const bad = await f.json("/api/mcp/permissions/validate", {});
      expect(bad.status).toBe(400);
      const good = await f.json("/api/mcp/permissions/validate", [{ action: "read", resource: "*", effect: "allow" }]);
      expect(good.status).toBe(200);
      const state = await (await f.app.request("/api/mcp/permissions")).json() as any;
      expect(state.items ?? state.permissions ?? []).toEqual([]);
    } finally { await f.dispose(); }
  });

  it("protected-paths entries[] schema loads; /etc reads-forbidden on linux", async () => {
    const env = loadEnv({ projectRoot: process.cwd(), dotEnv: {}, source: {} });
    const set = await loadProtectedPaths(env);
    expect(set.entries!.length).toBeGreaterThan(3);
    if (process.platform === "linux") {
      expect(isProtectedPath("/etc/passwd", set)).toBe(true);
      expect(isReadForbiddenPath("/etc", set)).toBe(true);
    }
    expect(isProtectedPath(`${process.cwd()}/config/protected-paths.json`, set)).toBe(true);
  });
});
