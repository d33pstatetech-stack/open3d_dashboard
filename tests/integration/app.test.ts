import { afterEach, beforeEach, expect, it } from "vitest";
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { appFixture } from "../support/app-fixture.js";

let fixture: Awaited<ReturnType<typeof appFixture>>;
beforeEach(async () => { fixture = await appFixture(); });
afterEach(async () => { await fixture?.dispose(); });

it("uses the same explicit argv for preview and approved submission", async () => {
  const root = fixture.roots.list().find((item) => item.tool_id === "geomeshy" && item.label === "GeoMeshy workspace")!;
  await writeFile(path.join(root.path, "box.rhai"), 'fn build() { box(1, 1, 1).named("test") }\n');
  const request = {
    command: "build", positionals: [{ root_id: root.id, rel: "box.rhai" }],
    params: { "build.out": { root_id: root.id, value: "result" } },
  };
  const preview = await fixture.json("/api/tools/geomeshy/argv-preview", request);
  expect(preview.status).toBe(200);
  const plan = await preview.json();
  expect(plan.requires_untrusted_confirmation).toBe(true);
  expect(plan.argv.slice(1)).toEqual(["build", path.join(root.realpath, "box.rhai"), "--out", path.join(root.realpath, "result")]);
  const refused = await fixture.json("/api/tools/geomeshy/jobs", request);
  expect((await refused.json()).error.code).toBe("untrusted_script_confirmation_required");
  expect(fixture.start).not.toHaveBeenCalled();
  const submitted = await fixture.json("/api/tools/geomeshy/jobs", { ...request, confirm_untrusted: true });
  expect(submitted.status).toBe(201);
  expect((await submitted.json()).argv).toEqual(plan.argv);
  expect(fixture.start).toHaveBeenCalledTimes(1);
});

it("filters model choices by a union of allowed extensions and entry type", async () => {
  const root = fixture.roots.list().find((item) => item.label === "GeoMeshy workspace")!;
  for (const name of ["model.geo", "part.rhai", "other.txt"]) await writeFile(path.join(root.path, name), "test");
  const response = await fixture.app.request(`/api/files?root_id=${root.id}&ext=.geo,.rhai&type=file`);
  expect(response.status).toBe(200);
  expect((await response.json()).items.map((item: { rel: string }) => item.rel).sort()).toEqual(["model.geo", "part.rhai"]);
});

it("previews a project export without writing and refuses a stale fingerprint", async () => {
  const target = path.join(fixture.paths.root, "opencode.jsonc");
  const initial = '{\n  // keep this comment\n  "model": "example/model"\n}\n';
  await writeFile(target, initial);
  const result = await fixture.app.request("/api/mcp/export/preview?target=project");
  expect(result.status).toBe(200);
  const preview = await result.json();
  expect(preview.before_jsonc).toBe(initial);
  expect(preview.after_jsonc).toBe(initial);
  const unconfirmed = await fixture.json("/api/mcp/export/apply", { target: "project", expected_sha256: preview.sha256 });
  expect(unconfirmed.ok).toBe(false);
  await writeFile(target, initial + "// edited after preview\n");
  const stale = await fixture.json("/api/mcp/export/apply", { target: "project", confirm: true, expected_sha256: preview.sha256 });
  expect((await stale.json()).error.details.block_reason).toBe("sha_mismatch");
});
