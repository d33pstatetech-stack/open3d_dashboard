/**
 * Regression tests for the review fixes (imports, SSRF, paths, child env, MCP export, LLM config).
 */
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

function parseLooseJsonc(text: string): unknown {
  const cleaned = text.replace(/^\s*\/\/[^\n]*$/gm, "").replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(cleaned);
}

import { importSpecifiers } from "../../server/src/security/imports.js";
import { blockReasonForAddress, parseGuardedUrl } from "../../server/src/security/ssrf.js";
import { containsPath, validateEntryName, validateRelEntryNames, validateRel } from "../../server/src/security/paths.js";
import { assertInjectAllowed, buildChildEnv } from "../../server/src/security/child.js";
import {
  McpRegistry,
  applyExport,
  buildExportDocument,
  mergeJsonc,
  prepareExport,
  recordExportState,
  type RegistryState,
} from "../../server/src/features/mcp.js";
import { isSecretName, llmStore, DEFAULT_LLM_SETTINGS } from "../../server/src/features/llm.js";

describe("rhai import lexer", () => {
  it("ignores imports inside comments and unrelated string literals", () => {
    const source = [
      '// import "/etc/evil" as e;',
      '/* import "block/evil" */',
      'fn build() { let doc = "import \\"/etc/passwd\\" as p;"; }',
    ].join("\n");
    expect(importSpecifiers(source)).toEqual([]);
  });

  it("finds mid-line, single-quoted, backticked and multi-line token imports", () => {
    expect(importSpecifiers('fn build() { let x = 1; import "part/a" as a; }')).toEqual(["part/a"]);
    expect(importSpecifiers("import 'part/b';")).toEqual(["part/b"]);
    expect(importSpecifiers("import `part/c` as c;")).toEqual(["part/c"]);
    expect(importSpecifiers("import\n  \"part/d\"\n  as d;")).toEqual(["part/d"]);
    expect(importSpecifiers("import /* c */ \"part/e\" as e;")).toEqual(["part/e"]);
  });

  it("does not treat a longer identifier ending in import as an import keyword", () => {
    expect(importSpecifiers('reimport "x";')).toEqual([]);
  });
});

describe("SSRF address classifier", () => {
  it("blocks mapped, translated, NAT64 and tunneled private IPv4 forms", () => {
    const blocked = [
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:169.254.169.254",
      "::ffff:a9fe:a9fe",
      "::127.0.0.1",
      "::ffff:0:127.0.0.1",
      "::ffff:0:7f00:1",
      "64:ff9b::127.0.0.1",
      "64:ff9b::7f00:1",
      "2002:7f00:1::",
      "2002:a9fe:a9fe::",
      "2001:0000:4136:e378:8000:63bf:3fff:fdd2",
      "fd00:ec2::254",
      "fe80::1",
      "fec0::1",
      "fc00::1",
      "ff02::1",
    ];
    for (const ip of blocked) expect(blockReasonForAddress(ip), ip).not.toBeNull();
  });

  it("allows public IPv4, IPv6 and NAT64/6to4 embeddings of public IPv4", () => {
    for (const ip of [
      "93.184.216.34",
      "2606:4700:4700::1111",
      "64:ff9b::8.8.8.8",
      "2002:0808:0808::",
    ]) {
      expect(blockReasonForAddress(ip), ip).toBeNull();
    }
  });

  it("normalizes bracketed and mixed-case IPv6 from URLs", () => {
    const host = parseGuardedUrl("http://[::FFFF:127.0.0.1]/x").hostname;
    expect(host).toBe("[::ffff:7f00:1]");
    expect(blockReasonForAddress(host)).not.toBeNull();
  });
});

describe("path helpers", () => {
  it("checks containment with the requested platform separator", () => {
    expect(containsPath("C:\\Work\\Root", "C:\\Work\\Root\\Models\\a.glb", "win32")).toBe(true);
    expect(containsPath("C:\\Work\\Root", "C:\\Work\\Root2\\a.glb", "win32")).toBe(false);
    expect(containsPath("C:/Work/Root", "C:/Work/Root/a.glb", "win32")).toBe(true);
    expect(containsPath("/srv/root", "/srv/root/models/a.glb", "linux")).toBe(true);
    expect(containsPath("/srv/root", "/srv/root2/a.glb", "linux")).toBe(false);
  });

  it("rejects path separators in entry names on every platform", () => {
    expect(validateEntryName("a/b", "linux")).not.toBeNull();
    expect(validateEntryName("a\\b", "linux")).not.toBeNull();
    expect(validateEntryName("..", "linux")).not.toBeNull();
    expect(validateEntryName("nul", "win32")).not.toBeNull();
    expect(validateEntryName("nul", "linux")).toBeNull();
    expect(validateEntryName("model.glb", "linux")).toBeNull();
    expect(validateRelEntryNames("sub/dir/model.glb", "linux")).toBeNull();
    expect(validateRelEntryNames("sub\\dir", "linux")).not.toBeNull();
    expect(validateRel("sub/dir/model.glb").ok).toBe(true);
  });
});

describe("child environment injection", () => {
  it("only allows TMP/TEMP/TMPDIR and GEOMESHY_* names with bounded values", () => {
    expect(() => assertInjectAllowed({ TMPDIR: "/tmp/x", GEOMESHY_CACHE: "1" })).not.toThrow();
    expect(() => assertInjectAllowed({ PATH: "/evil" })).toThrow();
    expect(() => assertInjectAllowed({ LD_PRELOAD: "/tmp/evil.so" })).toThrow();
    expect(() => assertInjectAllowed({ GEOMESHY_BAD: "a\u0000b" })).toThrow();
    expect(() => assertInjectAllowed({ GEOMESHY_BIG: "x".repeat(5000) })).toThrow();
  });

  it("strips inject keys from the child env unless declared", () => {
    const env = buildChildEnv({
      source: { PATH: "/usr/bin", SECRET_TOKEN: "nope" },
      inject: { TMPDIR: "/tmp/job", GEOMESHY_MODE: "safe" },
    });
    expect(env.PATH).toBe("/usr/bin");
    expect(env.TMPDIR).toBe("/tmp/job");
    expect(env.GEOMESHY_MODE).toBe("safe");
    expect(env.SECRET_TOKEN).toBeUndefined();
    expect(() => buildChildEnv({ source: {}, passThrough: [], inject: { NODE_OPTIONS: "--require /tmp/x" } })).toThrow();
  });
});

describe("MCP export helpers", () => {
  it("mergeJsonc converts deprecated skills object form and warns", () => {
    const existing = '{\n  // keep\n  "skills": { "paths": ["a"], "urls": ["https://x"] },\n}\n';
    const merged = mergeJsonc(existing, { mcp: { servers: {} }, permissions: [], skills: ["b"] });
    expect(merged.errors).toEqual([]);
    expect(merged.warnings.some((w) => w.includes("converted"))).toBe(true);
    expect(parseLooseJsonc(merged.text)).toEqual({ skills: ["a", "https://x", "b"] });
    expect(merged.text).toContain("// keep");
  });

  it("mergeJsonc rejects unconvertible skills shapes", () => {
    expect(() => mergeJsonc('{"skills":{"unknown":true}}', { mcp: { servers: {} }, permissions: [], skills: [] })).toThrow();
  });

  it("removes app-written servers but leaves foreign entries alone", () => {
    const existing = JSON.stringify({ mcp: { servers: { mine: { type: "local" }, foreign: { type: "remote", url: "https://x" } } } });
    const merged = mergeJsonc(existing, { mcp: { servers: {} }, permissions: [], skills: [] }, { removeServers: ["mine"] });
    const parsed = JSON.parse(merged.text) as { mcp: { servers: Record<string, unknown> } };
    expect(parsed.mcp.servers).not.toHaveProperty("mine");
    expect(parsed.mcp.servers).toHaveProperty("foreign");
  });

  it("export document strips registry-internal fields and foreign entries", () => {
    const state: RegistryState = {
      servers: [
        { id: "srv_a", name: "mine", type: "remote", url: "https://example.com/mcp", identity: "ident", disabled: false, builtin: false, foreign: false, notes: ["x"] },
        { id: "srv_f", name: "foreign", type: "local", command: ["x"], disabled: true, builtin: false, foreign: true },
      ],
      skills: [{ skill_id: "s1", name: "a", description: "", location: "/skills/a", source: "path", tags: [], enabled: true }],
      tools: [],
      permissions: [{ action: "read", resource: "*", effect: "allow" }],
      written: [],
      imported: true,
      exports: {},
    };
    const doc = buildExportDocument(state);
    const servers = (doc.mcp as { servers: Record<string, Record<string, unknown>> }).servers;
    expect(Object.keys(servers)).toEqual(["mine"]);
    expect(servers.mine).toMatchObject({ type: "remote", url: "https://example.com/mcp", identity: "ident", disabled: false });
    expect(servers.mine).not.toHaveProperty("notes");
    expect(servers.mine).not.toHaveProperty("id");
    expect(servers.mine).not.toHaveProperty("foreign");
    expect(doc.permissions).toEqual([{ action: "read", resource: "*", effect: "allow" }]);
    expect(doc.skills).toEqual(["/skills/a"]);
  });

  it("imports foreign config, keeps it, records per-target state and supports deletion", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "3dcp-mcp-"));
    try {
      const target = path.join(dir, "opencode.jsonc");
      const registry = new McpRegistry({
        servers: path.join(dir, "mcp-servers.json"),
        skills: path.join(dir, "skills.json"),
        tools: path.join(dir, "tools.json"),
        permissions: path.join(dir, "permissions.json"),
        written: path.join(dir, "export-state.json"),
      });
      await writeFile(target, '{\n  // keep me\n  "mcp": { "servers": { "foreign": { "type": "remote", "url": "https://foreign.example/mcp" } } },\n  "skills": ["/foreign/skill"],\n}\n');
      const exportTarget = { kind: "project", path: target, exists: true, writable: true, blocked: false, block_reason: null } as const;
      const state = await registry.read();
      state.servers.push({ id: "srv_mine", name: "mine", type: "local", command: ["echo", "hi"], disabled: false, builtin: false });
      await registry.write(state);

      const preview1 = await prepareExport({ target: exportTarget, state, acknowledgeGlobal: false, expectedSha256: undefined });
      expect(preview1.diff.after_jsonc).toContain('"mine"');
      expect(preview1.diff.after_jsonc).toContain('"foreign"');
      expect(preview1.diff.after_jsonc).toContain("// keep me");
      expect(state.servers.some((s) => s.name === "foreign" && s.foreign === true)).toBe(true);
      expect(state.exports.project?.imported).toBe(true);
      expect(preview1.state_updated).toBe(true);
      await registry.write(state);
      const applied = await applyExport({ target: exportTarget, state, acknowledgeGlobal: false, expectedSha256: preview1.expected_sha256 }, path.join(dir, "backups"));
      expect(applied.written_path).toBe(target);
      recordExportState(state, "project");
      await registry.write(state);

      const reloaded = await registry.read();
      expect(Object.keys(reloaded.exports.project?.servers ?? {})).toEqual(["mine"]);

      // Delete the app-written server from the registry; next export removes it but preserves foreign.
      reloaded.servers = reloaded.servers.filter((s) => s.name !== "mine");
      await registry.write(reloaded);
      const state2 = await registry.read();
      const preview2 = await prepareExport({ target: exportTarget, state: state2, acknowledgeGlobal: false, expectedSha256: undefined });
      const after2 = parseLooseJsonc(preview2.diff.after_jsonc) as { mcp: { servers: Record<string, unknown> } };
      expect(after2.mcp.servers).not.toHaveProperty("mine");
      expect(after2.mcp.servers).toHaveProperty("foreign");
      expect((await readFile(target, "utf8"))).toContain('"mine"');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("imports foreign entries once per target without cross-target contamination", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "3dcp-mcp-"));
    try {
      const registry = new McpRegistry({
        servers: path.join(dir, "mcp-servers.json"), skills: path.join(dir, "skills.json"),
        tools: path.join(dir, "tools.json"), permissions: path.join(dir, "permissions.json"),
        written: path.join(dir, "export-state.json"),
      });
      const project = path.join(dir, "opencode.jsonc");
      const global = path.join(dir, "global-opencode.jsonc");
      await writeFile(project, JSON.stringify({ mcp: { servers: { proj: { type: "remote", url: "https://proj.example/mcp" } } } }));
      await writeFile(global, JSON.stringify({ mcp: { servers: { glob: { type: "remote", url: "https://glob.example/mcp" } } } }));
      const state = await registry.read();
      await prepareExport({
        target: { kind: "project", path: project, exists: true, writable: true, blocked: false, block_reason: null },
        state, acknowledgeGlobal: false, expectedSha256: undefined,
      });
      await registry.write(state);
      expect(state.exports.project?.imported).toBe(true);
      expect(state.exports.global?.imported).toBeUndefined();

      const state2 = await registry.read();
      const globalPreview = await prepareExport({
        target: { kind: "global", path: global, exists: true, writable: true, blocked: false, block_reason: null },
        state: state2, acknowledgeGlobal: false, expectedSha256: undefined,
      });
      expect(globalPreview.state_updated).toBe(true);
      expect(state2.servers.map((s) => s.name).sort()).toEqual(["glob", "proj"]);
      expect(state2.servers.every((s) => s.foreign === true)).toBe(true);
      expect(state2.exports.global?.imported).toBe(true);

      // Second preview against the same target does not re-import.
      const again = await prepareExport({
        target: { kind: "global", path: global, exists: true, writable: true, blocked: false, block_reason: null },
        state: state2, acknowledgeGlobal: false, expectedSha256: undefined,
      });
      expect(again.state_updated).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("blocks invalid JSONC and literal credentials in existing target", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "3dcp-mcp-"));
    try {
      const state = await new McpRegistry({
        servers: path.join(dir, "s.json"), skills: path.join(dir, "k.json"), tools: path.join(dir, "t.json"),
        permissions: path.join(dir, "p.json"), written: path.join(dir, "e.json"),
      }).read();
      const bad = path.join(dir, "bad.jsonc");
      await writeFile(bad, "{ not json");
      await expect(prepareExport({ target: { kind: "project", path: bad, exists: true, writable: true, blocked: false, block_reason: null }, state, acknowledgeGlobal: false, expectedSha256: undefined })).rejects.toMatchObject({ code: "export_blocked" });
      const secret = path.join(dir, "secret.jsonc");
      await writeFile(secret, JSON.stringify({ mcp: { servers: { x: { type: "remote", url: "https://x", headers: { Authorization: "Bearer literal" } } } } }));
      await expect(prepareExport({ target: { kind: "project", path: secret, exists: true, writable: true, blocked: false, block_reason: null }, state, acknowledgeGlobal: false, expectedSha256: undefined })).rejects.toMatchObject({ code: "export_blocked" });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("LLM store validation", () => {
  it("accepts only allowlisted secret names", () => {
    for (const name of ["LLM_API_KEY", "SYSTEM1_API_KEY", "MCP_REMOTE_TOKEN", "MCP_REMOTE_TOKEN_CONTEXT7", "MCP_X"]) {
      expect(isSecretName(name), name).toBe(true);
    }
    for (const name of ["../LLM_API_KEY", "MCP_", "MCP_lower", "PATH", "MCP_A/B", "MCP_WITH-DASH"]) {
      expect(isSecretName(name), name).toBe(false);
    }
  });

  it("rejects traversal key_name and clamps numeric limits", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "3dcp-llm-"));
    try {
      const file = path.join(dir, "llm.json");
      const store = llmStore(file, () => null, {});
      await store.read();
      await expect(store.write({ key_name: "../escape" })).rejects.toMatchObject({ code: "validation_failed" });
      const ok = await store.write({ provider: "openai-compatible", base_url: "https://llm.example/v1", model: "m", timeout_ms: 1, max_tokens: 0 });
      expect(ok.timeout_ms).toBe(1000);
      expect(ok.max_tokens).toBe(1);
      expect(DEFAULT_LLM_SETTINGS.provider).toBe("none");
      const persisted = JSON.parse(await readFile(file, "utf8")) as { key_name: string | null };
      expect(persisted.key_name).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
