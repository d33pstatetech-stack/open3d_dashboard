import { afterEach, beforeEach, expect, it } from "vitest";
import { appFixture } from "../support/app-fixture.js";

let fixture: Awaited<ReturnType<typeof appFixture>>;
beforeEach(async () => { fixture = await appFixture(); });
afterEach(async () => { await fixture?.dispose(); });

it("rejects mutating requests from a foreign Origin", async () => {
  const response = await fixture.json("/api/tools/geomeshy/jobs", { command: "build" }, "http://other.invalid");
  expect(response.ok).toBe(false);
  expect((await response.json()).error.details.reason).toBe("origin");
  expect(fixture.start).not.toHaveBeenCalled();
});

it("does not accept a text file as a raster image", async () => {
  const body = new FormData();
  body.set("file", new File(["not a raster image"], "note.png", { type: "image/png" }));
  const response = await fixture.app.request("/api/images/upload", { method: "POST", headers: { origin: fixture.origin }, body });
  expect(response.status).toBe(415);
  expect((await response.json()).error.code).toBe("unsupported_media_type");
});

it("serves an HTML artifact as a sandboxed attachment", async () => {
  const root = fixture.roots.list().find((item) => item.label === "App outputs")!;
  const write = await fixture.json("/api/files/write", { root_id: root.id, rel: "note.html", content: "<p>Test note</p>" });
  expect(write.ok).toBe(true);
  const raw = await fixture.app.request(`/api/files/raw?root_id=${root.id}&rel=note.html`);
  expect(raw.status).toBe(200);
  expect(raw.headers.get("content-disposition")).toMatch(/^attachment/);
  expect(raw.headers.get("content-security-policy")).toMatch(/^sandbox; default-src 'none'/);
  expect(raw.headers.get("x-content-type-options")).toBe("nosniff");
});
