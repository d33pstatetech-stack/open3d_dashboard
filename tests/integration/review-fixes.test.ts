/**
 * Integration regressions for the review fixes: file policy, content types,
 * secrets, LLM stubs, MCP export/foreign import, settings, images and System 1.
 */
import { afterEach, beforeEach, expect, it } from "vitest";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { appFixture } from "../support/app-fixture.js";

let fixture: Awaited<ReturnType<typeof appFixture>>;
beforeEach(async () => { fixture = await appFixture(); });
afterEach(async () => { await fixture?.dispose(); });

function appRoot() {
  return fixture.roots.list().find((root) => root.label === "App outputs")!;
}

function uploadForm(fields: Record<string, string>, file: File): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  form.set("file", file);
  return form;
}

it("writes, overwrites only with explicit confirmation, stats, trees and deletes entries", async () => {
  const root = appRoot();
  const first = await fixture.json("/api/files/write", { root_id: root.id, rel: "nested/note.txt", content: "one" });
  expect(first.status).toBe(201);
  const entry = await first.json();
  expect(entry).toMatchObject({ root_id: root.id, rel: "nested/note.txt", kind: "text", ext: ".txt", bytes: 3, previewable: false });

  const plain = await fixture.json("/api/files/write", { root_id: root.id, rel: "nested/note.txt", content: "two" });
  expect(plain.status).toBe(409);
  expect((await plain.json()).error.details.reason).toBe("confirm_overwrite_required");
  const half = await fixture.json("/api/files/write", { root_id: root.id, rel: "nested/note.txt", content: "two", overwrite: true });
  expect(half.status).toBe(409);
  const confirmed = await fixture.json("/api/files/write", { root_id: root.id, rel: "nested/note.txt", content: "two", overwrite: true, confirm_overwrite: true });
  expect(confirmed.status).toBe(201);
  expect((await confirmed.json()).bytes).toBe(3);
  expect(await readFile(path.join(root.realpath, "nested/note.txt"), "utf8")).toBe("two");

  const dir = await fixture.json("/api/files/mkdir", { root_id: root.id, rel: "nested/empty" });
  expect(dir.status).toBe(201);
  expect((await dir.json()).rel).toBe("nested/empty");

  await fixture.json("/api/files/write", { root_id: root.id, rel: "nested/empty/deep.md", content: "# hi" });
  const statRes = await fixture.app.request(`/api/files/stat?root_id=${root.id}&rel=nested/empty/deep.md`);
  expect(statRes.status).toBe(200);
  expect((await statRes.json()).rel).toBe("nested/empty/deep.md");

  const tree = await fixture.app.request(`/api/files/tree?root_id=${root.id}&path=nested&depth=2`);
  expect(tree.status).toBe(200);
  const treeBody = await tree.json();
  expect(treeBody.root_id).toBe(root.id);
  expect(treeBody.path).toBe("nested");
  expect(treeBody.children.map((child: { rel: string }) => child.rel)).toContain("nested/empty/deep.md");

  const refuse = await fixture.app.request(`/api/files/entry?root_id=${root.id}&rel=nested/empty`, { method: "DELETE", headers: { origin: fixture.origin } });
  expect(refuse.status).toBe(409);
  expect((await refuse.json()).error.details.reason).toBe("recursive_required");
  const remove = await fixture.app.request(`/api/files/entry?root_id=${root.id}&rel=nested/empty&recursive=true`, { method: "DELETE", headers: { origin: fixture.origin } });
  expect(remove.status).toBe(204);
  const fileDelete = await fixture.app.request(`/api/files/entry?root_id=${root.id}&rel=nested/note.txt`, { method: "DELETE", headers: { origin: fixture.origin } });
  expect(fileDelete.status).toBe(204);
  const gone = await fixture.app.request(`/api/files/stat?root_id=${root.id}&rel=nested/note.txt`);
  expect(gone.status).toBe(404);
});

it("uploads multipart files safely and serves RFC 5987 attachment names", async () => {
  const root = appRoot();
  const ok = await fixture.app.request("/api/files/upload", {
    method: "POST",
    headers: { origin: fixture.origin },
    body: uploadForm({ root_id: root.id, rel_dir: "up" }, new File(["hello"], "héllo.txt", { type: "text/plain" })),
  });
  expect(ok.status).toBe(201);
  const entry = await ok.json();
  expect(entry).toMatchObject({ root_id: root.id, rel: "up/héllo.txt", kind: "text", bytes: 5 });

  const again = await fixture.app.request("/api/files/upload", {
    method: "POST",
    headers: { origin: fixture.origin },
    body: uploadForm({ root_id: root.id, rel_dir: "up" }, new File(["hello2"], "héllo.txt", { type: "text/plain" })),
  });
  expect(again.status).toBe(409);
  const overwrite = await fixture.app.request("/api/files/upload", {
    method: "POST",
    headers: { origin: fixture.origin },
    body: uploadForm({ root_id: root.id, rel_dir: "up", overwrite: "true" }, new File(["hello2"], "héllo.txt", { type: "text/plain" })),
  });
  expect(overwrite.status).toBe(201);

  const traversal = await fixture.app.request("/api/files/upload", {
    method: "POST",
    headers: { origin: fixture.origin },
    body: uploadForm({ root_id: root.id }, new File(["x"], "../evil.txt", { type: "text/plain" })),
  });
  expect(traversal.status).toBe(400);

  const badRel = await fixture.app.request("/api/files/upload", {
    method: "POST",
    headers: { origin: fixture.origin },
    body: uploadForm({ root_id: root.id, rel_dir: "../out" }, new File(["x"], "evil.txt", { type: "text/plain" })),
  });
  expect(badRel.status).toBe(400);

  const raw = await fixture.app.request(`/api/files/raw?root_id=${root.id}&rel=${encodeURIComponent("up/héllo.txt")}`);
  expect(raw.status).toBe(200);
  expect(await raw.text()).toBe("hello2");
  expect(raw.headers.get("content-disposition")).toContain("filename*=UTF-8''h%C3%A9llo.txt");
});

it("enforces content types and the origin policy", async () => {
  const root = appRoot();
  const plain = await fixture.app.request("/api/files/write", {
    method: "POST",
    headers: { origin: fixture.origin, "content-type": "text/plain" },
    body: JSON.stringify({ root_id: root.id, rel: "x.txt", content: "x" }),
  });
  expect(plain.status).toBe(415);
  expect((await plain.json()).error.code).toBe("unsupported_media_type");

  const uploadAsJson = await fixture.json("/api/files/upload", { root_id: root.id });
  expect(uploadAsJson.status).toBe(415);

  const localhostOrigin = await fixture.json("/api/files/mkdir", { root_id: root.id, rel: "dev" }, "http://localhost:5173");
  expect(localhostOrigin.status).toBe(400);
  expect((await localhostOrigin.json()).error.details.reason).toBe("origin");
});

it("manages allowlisted secrets without echoing values", async () => {
  const initial = await fixture.app.request("/api/secrets");
  const items = (await initial.json()).items as Array<{ name: string; present: boolean; source: string }>;
  expect(items.find((item) => item.name === "LLM_API_KEY")).toMatchObject({ present: false, source: "none" });

  const put = await fixture.json("/api/secrets/MCP_CUSTOM_TOKEN", { value: "super-secret-token" }, fixture.origin, "PUT");
  expect(put.status).toBe(200);
  const body = await put.json();
  expect(body).toMatchObject({ name: "MCP_CUSTOM_TOKEN", present: true, source: "file" });
  expect(typeof body.updated_at).toBe("string");
  expect(JSON.stringify(body)).not.toContain("super-secret-token");
  if (process.platform !== "win32") {
    const info = await stat(path.join(fixture.paths.secrets, "MCP_CUSTOM_TOKEN"));
    expect(info.mode & 0o777).toBe(0o600);
  }

  const listed = await fixture.app.request("/api/secrets");
  const text = await listed.text();
  expect(text).toContain("MCP_CUSTOM_TOKEN");
  expect(text).not.toContain("super-secret-token");

  const bad = await fixture.json("/api/secrets/BAD-NAME", { value: "x" }, fixture.origin, "PUT");
  expect(bad.status).toBe(422);

  const del = await fixture.app.request("/api/secrets/MCP_CUSTOM_TOKEN", { method: "DELETE", headers: { origin: fixture.origin } });
  expect(del.status).toBe(204);
  const after = await fixture.app.request("/api/secrets");
  expect(await after.text()).not.toContain("MCP_CUSTOM_TOKEN");
});

it("reports LLM config accurately and stubs provider calls with tool_disabled not_implemented", async () => {
  const config = await fixture.app.request("/api/llm/config");
  expect(await config.json()).toMatchObject({ provider: "none", has_key: false, key_source: "none", configured: false });

  const badName = await fixture.json("/api/llm/config", { key_name: "../escape" }, fixture.origin, "PUT");
  expect(badName.status).toBe(422);

  const saved = await fixture.json("/api/llm/config", {
    provider: "openai-compatible", base_url: "https://llm.example/v1", model: "test-model", api_key: "sk-test-secret",
  }, fixture.origin, "PUT");
  expect(saved.status).toBe(200);
  const savedBody = await saved.json();
  expect(savedBody).toMatchObject({ configured: true, has_key: true, key_source: "secret-file" });
  expect(JSON.stringify(savedBody)).not.toContain("sk-test-secret");

  for (const [method, url] of [
    ["POST", "/api/llm/draft"],
    ["POST", "/api/llm/critique"],
    ["POST", "/api/llm/diagnose"],
    ["POST", "/api/llm/sessions"],
    ["GET", "/api/llm/sessions/s1"],
    ["DELETE", "/api/llm/sessions/s1"],
  ] as const) {
    const res = method === "POST"
      ? await fixture.json(url, {}, fixture.origin)
      : await fixture.app.request(url, { method, headers: { origin: fixture.origin } });
    expect(res.status, `${method} ${url}`).toBe(409);
    const body = await res.json();
    expect(body.error.code, `${method} ${url}`).toBe("tool_disabled");
    expect(body.error.details.reason, `${method} ${url}`).toBe("not_implemented");
  }
});

it("serves the full settings shape and enforces the image_fetch feature flag", async () => {
  const res = await fixture.app.request("/api/settings");
  expect(res.status).toBe(200);
  const settings = await res.json();
  expect(settings).toMatchObject({ host: "127.0.0.1", port: fixture.env.port, data_dir: fixture.env.dataDir, log_level: "info" });
  expect(settings.geomeshy).toHaveProperty("resolved_path");
  expect(settings.geomeshy).toHaveProperty("version");
  expect(Object.keys(settings.features).sort()).toEqual(["image_fetch", "llm", "mcp_export_global", "system1", "upload"]);
  expect(Object.keys(settings.limits).sort()).toEqual(["image_max_bytes", "json_max_bytes", "text_max_bytes", "upload_max_bytes"]);
  expect(Array.isArray(settings.roots)).toBe(true);

  const patched = await fixture.json("/api/settings", { log_level: "debug", features: { image_fetch: false } }, fixture.origin, "PATCH");
  expect(patched.status).toBe(200);
  const next = await patched.json();
  expect(next.log_level).toBe("debug");
  expect(next.features.image_fetch).toBe(false);

  const fetchRes = await fixture.json("/api/images/fetch", { url: "https://example.com/a.png" }, fixture.origin);
  expect(fetchRes.status).toBe(403);
  const body = await fetchRes.json();
  expect(body.error.code).toBe("bad_request");
  expect(body.error.details.reason).toBe("image_fetch_disabled");
});

it("validates MCP updates, saves image refs with paths, and exposes route B as not implemented", async () => {
  const missingServer = await fixture.json("/api/mcp/servers/nope", { disabled: false }, fixture.origin, "PATCH");
  expect(missingServer.status).toBe(404);
  const missingSession = await fixture.app.request("/api/mcp/sessions/nope", { method: "DELETE", headers: { origin: fixture.origin } });
  expect(missingSession.status).toBe(404);

  const literalSecret = await fixture.json("/api/mcp/servers", {
    name: "x", type: "remote", url: "https://mcp.example", headers: { Authorization: "Bearer literal" },
  });
  expect(literalSecret.status).toBe(422);

  const created = await fixture.json("/api/mcp/servers", {
    name: "mine", type: "local", command: ["echo", "hi"], disabled: false, notes: ["a note"],
  });
  expect(created.status).toBe(201);
  const patched = await fixture.json("/api/mcp/servers/mine", { notes: "updated" }, fixture.origin, "PATCH");
  expect(patched.status).toBe(200);
  expect((await patched.json()).notes).toEqual(["updated"]);

  const routes = await fixture.app.request("/api/images/routes?tool_id=geomeshy");
  const routeItems = (await routes.json()).items as Array<{ id: string; available: boolean; reason: string }>;
  const routeB = routeItems.find((route) => route.id === "B")!;
  expect(routeB.available).toBe(false);
  expect(routeB.reason).toContain("not implemented in this build");

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const upload = await fixture.app.request("/api/images/upload", {
    method: "POST",
    headers: { origin: fixture.origin },
    body: uploadForm({}, new File([png], "pixel.png", { type: "image/png" })),
  });
  expect(upload.status).toBe(201);
  const ref = await upload.json();
  expect(typeof ref.path).toBe("string");
  expect(ref.path).toContain(ref.id);
  const fetched = await fixture.app.request(`/api/images/${ref.id}`);
  expect((await fetched.json()).path).toBe(ref.path);
});

it("previews and applies project exports with foreign import, deletion and nullable fingerprint", async () => {
  const target = path.join(fixture.paths.root, "opencode.jsonc");
  await writeFile(target, '{\n  // keep this comment\n  "mcp": { "servers": { "foreign": { "type": "remote", "url": "https://foreign.example/mcp" } } },\n  "skills": { "paths": ["/skill/a"], "urls": ["https://skill.example"] },\n}\n');

  await fixture.json("/api/mcp/servers", { name: "mine", type: "local", command: ["echo", "hi"], disabled: false });
  const preview = await fixture.app.request("/api/mcp/export/preview?target=project");
  expect(preview.status).toBe(200);
  const before = await preview.json();
  expect(before.expected_sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(before.after_jsonc).toContain('"mine"');
  expect(before.after_jsonc).toContain('"foreign"');
  expect(before.after_jsonc).toContain("// keep this comment");
  expect(before.warnings.some((w: string) => w.includes("converted"))).toBe(true);

  const applied = await fixture.json("/api/mcp/export/apply", { target: "project", confirm: true, expected_sha256: before.expected_sha256 });
  expect(applied.status).toBe(200);
  const appliedBody = await applied.json();
  expect(appliedBody.written_path).toBeTruthy();
  expect(await readFile(appliedBody.written_path, "utf8")).toContain('"mine"');
  expect(typeof appliedBody.backup_path).toBe("string");

  const servers = await fixture.app.request("/api/mcp/servers");
  const serverList = (await servers.json()).items as Array<{ name: string; foreign?: boolean }>;
  expect(serverList.find((s) => s.name === "foreign")?.foreign).toBe(true);

  const del = await fixture.app.request("/api/mcp/servers/mine", { method: "DELETE", headers: { origin: fixture.origin } });
  expect(del.status).toBe(200);
  const preview2 = await fixture.app.request("/api/mcp/export/preview?target=project");
  const second = await preview2.json();
  expect(second.after_jsonc).not.toContain('"mine"');
  expect(second.after_jsonc).toContain('"foreign"');

  // Missing target: nullable fingerprint and create-new apply.
  await fixture.json("/api/mcp/servers", { name: "fresh-one", type: "local", command: ["echo", "fresh"], disabled: false });
  fixture.env.opencodeProjectConfig = path.join(fixture.env.dataDir, "fresh", "opencode.jsonc");
  const freshPreview = await fixture.app.request("/api/mcp/export/preview?target=project");
  expect(freshPreview.status).toBe(200);
  const fresh = await freshPreview.json();
  expect(fresh.expected_sha256).toBeNull();
  const badApply = await fixture.json("/api/mcp/export/apply", { target: "project", confirm: true });
  expect(badApply.status).toBe(409);
  const created = await fixture.json("/api/mcp/export/apply", { target: "project", confirm: true, expected_sha256: null });
  expect(created.status).toBe(200);
  expect(JSON.parse(await readFile(fixture.env.opencodeProjectConfig, "utf8"))).toHaveProperty("mcp.servers");
});

it("blocks unconvertible skills and ambiguous global configs, and gates global apply on acknowledgement", async () => {
  const target = path.join(fixture.paths.root, "opencode.jsonc");
  await writeFile(target, '{"skills":{"weird":true}}');
  const blocked = await fixture.app.request("/api/mcp/export/preview?target=project");
  expect(blocked.status).toBe(409);
  expect((await blocked.json()).error.details.block_reason).toBe("skills_form_unconvertible");

  // Explicit global target: preview is allowed without acknowledgement; apply requires it.
  const globalPath = path.join(fixture.paths.root, "global", "opencode.jsonc");
  fixture.env.opencodeGlobalConfig = globalPath;
  const globalPreview = await fixture.app.request("/api/mcp/export/preview?target=global");
  expect(globalPreview.status).toBe(200);
  const previewBody = await globalPreview.json();
  expect(previewBody.requires_confirmation).toBe(true);
  expect(previewBody.expected_sha256).toBeNull();
  const noAck = await fixture.json("/api/mcp/export/apply", { target: "global", confirm: true, expected_sha256: null });
  expect(noAck.status).toBe(409);
  expect((await noAck.json()).error.details.block_reason).toBe("global_ack_missing");
  const withAck = await fixture.json("/api/mcp/export/apply", { target: "global", confirm: true, expected_sha256: null, acknowledge_global_write: true });
  expect(withAck.status).toBe(200);
  expect(JSON.parse(await readFile(globalPath, "utf8"))).toEqual({});

  // Default global directory resolution blocks when both opencode.json and opencode.jsonc exist.
  fixture.env.opencodeGlobalConfig = null;
  const configBase = path.join(fixture.workspace, "xdg");
  const opencodeDir = path.join(configBase, "opencode");
  await mkdir(opencodeDir, { recursive: true });
  await writeFile(path.join(opencodeDir, "opencode.json"), "{}");
  await writeFile(path.join(opencodeDir, "opencode.jsonc"), "{}");
  const varName = process.platform === "win32" ? "APPDATA" : "XDG_CONFIG_HOME";
  const previous = process.env[varName];
  process.env[varName] = process.platform === "win32" ? configBase : configBase;
  try {
    const targets = await fixture.app.request("/api/mcp/export/targets");
    const targetItems = (await targets.json()).items as Array<{ kind: string; blocked: boolean; block_reason: string | null }>;
    const globalTarget = targetItems.find((item) => item.kind === "global")!;
    expect(globalTarget.blocked).toBe(true);
    expect(globalTarget.block_reason).toBe("ambiguous_global_config");
    const ambiguous = await fixture.app.request("/api/mcp/export/preview?target=global");
    expect(ambiguous.status).toBe(409);
    expect((await ambiguous.json()).error.details.block_reason).toBe("ambiguous_global_config");
  } finally {
    if (previous === undefined) delete process.env[varName];
    else process.env[varName] = previous;
  }
});

it("returns System 1 config and suggestion shapes expected by the contract and UI", async () => {
  const config = await (await fixture.app.request("/api/system1/config")).json();
  expect(config).toMatchObject({ provider: "heuristic", configured: true, has_key: false, key_present: false, key_source: "none", fallback: "heuristic", fallback_enabled: true });

  const suggested = await fixture.json("/api/system1/suggest-params", {
    tool_id: "geomeshy", command: "build", intent: "a simple box", tier: "balanced",
    current: { "build.views": ["front"] }, locked: [],
  });
  expect(suggested.status).toBe(200);
  const body = await suggested.json();
  expect(Array.isArray(body.suggestions)).toBe(true);
  expect(Array.isArray(body.rejected)).toBe(true);
  expect(body.provider).toBe("heuristic");
  expect(typeof body.fallback_used).toBe("boolean");

  const decided = await fixture.json("/api/system1/decide", { kind: "yesno", question: "Use detailed build?" });
  expect(decided.status).toBe(200);
  const decision = await decided.json();
  expect(decision.results).toHaveLength(1);
  expect(decision.results[0].type).toBe("yesno");
  expect(decision.results[0].probability.yes + decision.results[0].probability.no).toBeCloseTo(1, 6);
});
