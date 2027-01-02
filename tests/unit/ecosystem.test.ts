import { describe, expect, it } from "vitest";
import { chmod, mkdir, mkdtemp, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  AI_MODELS, AiWorkers, BLENDER_PRESETS, REGISTRY_ENTRIES, actionsStatus, assertSecretHostBinding, detectBlender, executable, resultUrls,
  PolyhavenClient, assertPolyhavenUrl, driverPayload,
  bobArgv, detectBob, filamentArgv, mapsynthScanName, mesh2motionSupported, pymeshlab2Argv,
  registryExportPreview, runFileAction, siblingOutput, validateEndpointUrl, validateRepairParams,
} from "../../server/src/ecosystem.js";
import { kindOf } from "../../server/src/features/files.js";

describe("ecosystem file actions", () => {
  it("sibling outputs never overwrite originals", () => {
    expect(siblingOutput("a/model.glb", "_fixed")).toBe("a/model_fixed.glb");
    expect(siblingOutput("model", "_ibl")).toBe("model_ibl");
  });
  it("arg builders are parameterized (shell injection is data)", () => {
    const argv = pymeshlab2Argv("/venv/python", "worker.py", "in; rm -rf /.glb", "out.glb",
      validateRepairParams({ hole_fill: true, decimate_ratio: 0.5 }));
    expect(argv[3]).toBe("in; rm -rf /.glb");
    expect(argv).toContain("--decimate-ratio");
    expect(() => validateRepairParams({ decimate_ratio: 2 })).toThrow();
    // Filament flags unverified: bypassed, never fabricated (CNF-007)
    expect(() => filamentArgv("/opt/filament/bin", "cmgen", "a.hdr", "b.ktx")).toThrow(/CNF-007/);
    expect(() => filamentArgv("/bin", "rm", "a", "b")).toThrow();
  });
  it("Mesh2Motion gated to GLB/GLTF only", () => {
    expect(mesh2motionSupported("x.glb")).toBe(true);
    expect(mesh2motionSupported("x.fbx")).toBe(false);
    expect(mesh2motionSupported("x.dae")).toBe(false);
  });
  it("splat kinds recognized", () => {
    for (const ext of ["ply", "spz", "splat", "ksplat", "sog", "rad"])
      expect(kindOf(`scene.${ext}`)).toBe("splat");
    expect(kindOf("model.glb")).toBe("mesh");
  });
});

describe("poly haven", () => {
  it("SSRF allowlist strict", () => {
    expect(assertPolyhavenUrl("https://api.polyhaven.com/assets", "api").hostname).toBe("api.polyhaven.com");
    expect(() => assertPolyhavenUrl("https://evil.example.com/assets", "api")).toThrow();
    expect(() => assertPolyhavenUrl("http://api.polyhaven.com/assets", "api")).toThrow();
    expect(() => assertPolyhavenUrl("https://127.0.0.1/x.jpg", "download")).toThrow();
    expect(assertPolyhavenUrl("https://dl.polyhaven.org/file.jpg", "download").hostname).toBe("dl.polyhaven.org");
  });
  it("mapsynth scan suffix mapping", () => {
    expect(mapsynthScanName("bark_willow", "Diffuse_2k_jpg", ".jpg")).toBe("bark_willow_2k_diff.jpg");
    expect(mapsynthScanName("bark_willow", "nor_gl_2k", ".png")).toBe("bark_willow_2k_nor_gl.png");
    expect(mapsynthScanName("rock", "Rough", ".jpg")).toBe("rock_rough.jpg");
    expect(mapsynthScanName("rock", "Displacement", ".png")).toBe("rock_disp.png");
    expect(mapsynthScanName("rock", "AO", ".jpg")).toBeNull();
  });
  it("client caches and sends unique UA (mocked API)", async () => {
    let calls = 0; let ua = "";
    const fake = async (_url: string, opts: { userAgent?: string }) => {
      calls++; ua = opts.userAgent ?? "";
      return { finalUrl: _url, contentType: "application/json", status: 200,
        body: new TextEncoder().encode(JSON.stringify({ bark_willow: { name: "Bark" } })) };
    };
    const client = new PolyhavenClient(fake as never, () => 1000, 0);
    const a = await client.search("bark", "textures");
    const b = await client.search("bark", "textures");
    expect(a).toEqual(b); expect(calls).toBe(1);
    expect(ua).toContain("3d-control-plane");
  });
});

describe("ai workers", () => {
  it("catalog has license warnings + remote badge for all models", () => {
    expect(AI_MODELS).toHaveLength(6);
    for (const m of AI_MODELS) {
      expect(m.remote_gpu_required).toBe(true);
      expect(m.license_warning.length).toBeGreaterThan(20);
    }
    expect(AI_MODELS.find(m => m.id === "vggt")?.license_warning).toContain("CC BY-NC");
    expect(AI_MODELS.find(m => m.id === "kimodo")?.license_warning).toContain("Llama");
  });
  it("endpoint validation + driver payloads", () => {
    expect(validateEndpointUrl("https://api.runpod.ai/v2/x/run").hostname).toBe("api.runpod.ai");
    expect(() => validateEndpointUrl("http://example.com")).toThrow();
    expect(driverPayload("runpod", "trellis2", { image: "x" })).toEqual({ input: { model: "trellis2", image: "x" } });
    expect(driverPayload("gradio", "vggt", [1])).toEqual({ data: [[1]] });
  });
  it("mock lifecycle + unconfigured fails cleanly + secret name validation", async () => {
    const workers = new AiWorkers(() => null, async () => ({ ok: true }));
    const job = await workers.create({ model_id: "trellis2", driver: "mock", input: {} });
    expect(job.state).toBe("done"); expect(job.mock).toBe(true);
    await expect(workers.create({ model_id: "trellis2", driver: "generic" })).rejects.toThrow(/CNF-009/);
    await expect(workers.create({ model_id: "trellis2", driver: "mock", secret_env: "actual-secret-value!" })).rejects.toThrow();
    expect(workers.cancel(job.id).state).toBe("done");
  });
  it("secret host binding blocks exfiltration", () => {
    expect(() => assertSecretHostBinding("JEV_API_KEY", new URL("https://evil.example.com"))).toThrow();
    expect(() => assertSecretHostBinding("RUNPOD_API_KEY", new URL("https://evil.example.com"))).toThrow();
    expect(() => assertSecretHostBinding("RUNPOD_API_KEY", new URL("https://api.runpod.ai/v2/x/run"))).not.toThrow();
    expect(resultUrls({ output: { url: "https://x.example.com/a.glb" } })).toEqual(["https://x.example.com/a.glb"]);
  });
  it("registry export preview schema", () => {
    const r = registryExportPreview({ disabled: true, protocol: "2026-07-28", permission: "deny" });
    expect(r.diff).toContain("2026-07-28");
    const doc = r.document as { mcp: { servers: Record<string, { disabled: boolean; command: string[] }> }; permissions: unknown[]; skills: string[] };
    expect(doc.mcp.servers["rust-blender-mcp"]?.disabled).toBe(true);
    expect(doc.mcp.servers["rust-blender-mcp"]?.command).toContain("--exec");
    expect(Object.keys(doc.mcp.servers)).toHaveLength(1); // pick-one Blender MCP
    expect(Array.isArray(doc.permissions)).toBe(true);
    expect(() => registryExportPreview({ protocol: "bogus" })).toThrow();
  });
});

describe("SDF/world ecosystem entries", () => {
  it("registry has symplect3d skill + shader/cesium/sdf MCPs, all disabled", () => {
    const ids = REGISTRY_ENTRIES.map(e => e.id);
    for (const id of ["symplect3d", "shader-skills", "glsl-studies", "threejs-skills",
      "threejs-devtools-mcp", "cesium-mcp", "shadertoy-mcp", "mcp-sdf", "barro", "isoform", "openscad-mcp"])
      expect(ids).toContain(id);
    for (const e of REGISTRY_ENTRIES) {
      expect(e.disabled).toBe(true);
      expect(["skill", "mcp"]).toContain(e.kind);
    }
    expect(REGISTRY_ENTRIES.find(e => e.id === "symplect3d")?.notes).toContain("tuzuminami/symplect3d");
    expect(REGISTRY_ENTRIES.find(e => e.id === "cesium-mcp")?.notes).toContain("CESIUM_TELEMETRY_DISABLED=1");
    // Deprecated CesiumGS/cesium-ai-integrations deliberately omitted (CNF-019).
    expect(ids).not.toContain("cesium-ai-integrations");
  });
  it("chisel blender preset disabled with conflict ref", () => {
    const chisel = BLENDER_PRESETS.find(p => p.id === "chisel");
    expect(chisel?.disabled).toBe(true);
    expect(chisel?.conflict).toBe("CNF-018");
    expect(chisel?.notes).toContain("GPL");
  });
  it("tambora blender preset disabled with Blender 5.3 / Arc-untested caveat", () => {
    const tambora = BLENDER_PRESETS.find(p => p.id === "tambora");
    expect(tambora?.disabled).toBe(true);
    expect(tambora?.repo).toBe("ZDisket/Tambora");
    expect(tambora?.conflict).toBe("CNF-026");
    expect(tambora?.notes).toContain("Blender 5.3");
    expect(tambora?.notes).toContain("Intel Arc (A770) claimed but untested");
  });
  it("mpfb2 blender preset disabled with CC0 / Blender 4.2+ caveat (CNF-029)", () => {
    const mpfb2 = BLENDER_PRESETS.find(p => p.id === "mpfb2");
    expect(mpfb2?.disabled).toBe(true);
    expect(mpfb2?.repo).toBe("makehumancommunity/mpfb2");
    expect(mpfb2?.conflict).toBe("CNF-029");
    expect(mpfb2?.notes).toContain("CC0");
    expect(mpfb2?.notes).toContain("Blender 4.2+");
    expect(mpfb2?.notes).toContain("no photo likeness");
  });
  it("atlas hosted MCP registered disabled, sign-in based; key host-bound (CNF-027)", () => {
    const atlas = REGISTRY_ENTRIES.find(e => e.id === "atlas");
    expect(atlas?.kind).toBe("mcp");
    expect(atlas?.disabled).toBe(true);
    expect(atlas?.notes).toContain("https://api.atlas.worldlabs.ai/mcp");
    expect(atlas?.notes).toContain("sign-in based");
    expect(atlas?.notes).toContain("@worldlabsai/cli");
    expect(atlas?.notes).toContain("CNF-027");
    // Jerry's Atlas key may only ever be sent to Atlas itself.
    expect(() => assertSecretHostBinding("ATLAS_API_KEY",
      new URL("https://api.atlas.worldlabs.ai/api/v2/tasks:splats2Mesh"))).not.toThrow();
    expect(() => assertSecretHostBinding("ATLAS_API_KEY",
      new URL("https://evil.example.com/"))).toThrow();
    expect(() => assertSecretHostBinding("ATLAS_API_KEY",
      new URL("https://api.atlas.worldlabs.ai.evil.example.com/"))).toThrow();
  });
  it("symplect3d action status bypassed without env/PATH binary", async () => {
    const savedBin = process.env.SYMPLECT3D_BIN;
    const savedPath = process.env.PATH;
    delete process.env.SYMPLECT3D_BIN;
    process.env.PATH = "/nonexistent";
    try {
      const statuses = await actionsStatus(process.cwd());
      const symp = statuses.find(s => s.id === "symplect3d");
      expect(symp?.configured).toBe(false);
      expect(symp?.conflict).toBe("CNF-014");
      expect(symp?.setup).toContain("SYMPLECT3D_BIN");
      // Existing actions intact.
      expect(statuses.map(s => s.id)).toEqual(["repair", "filament", "mesh2motion", "symplect3d", "bob"]);
    } finally {
      if (savedBin !== undefined) process.env.SYMPLECT3D_BIN = savedBin;
      process.env.PATH = savedPath;
    }
  });
});

describe("symplect3d detected-but-refused (review fix)", () => {
  it("configured stays false with binary detected; runFileAction refuses", async () => {
    const savedBin = process.env.SYMPLECT3D_BIN;
    process.env.SYMPLECT3D_BIN = process.execPath; // a real executable
    try {
      const symp = (await actionsStatus(process.cwd())).find(s => s.id === "symplect3d");
      expect(symp?.configured).toBe(false);
      expect(symp?.conflict).toBe("CNF-014");
      expect(symp?.detail).toContain("binary detected");
      await expect(runFileAction(
        { roots: { require: () => ({}) } as any, protectedSet: { canonical: [] }, projectRoot: process.cwd() },
        { action: "symplect3d", root_id: "x", rel: "scene.glb" },
      )).rejects.toThrow(/status-only/);
    } finally {
      if (savedBin !== undefined) process.env.SYMPLECT3D_BIN = savedBin;
      else delete process.env.SYMPLECT3D_BIN;
    }
  });
  it("directory paths never detect: executable/detectBlender/actionsStatus require a regular file", async () => {
    const dir = process.cwd(); // access(X_OK) passes on directories
    expect(await executable(dir)).toBe(false);
    expect(await executable(process.execPath)).toBe(true);
    expect(await detectBlender({ BLENDER_BIN: dir, PATH: "" })).toBe(false);
    expect(await detectBlender({ BLENDER_BIN: process.execPath, PATH: "" })).toBe(true);
    const saved = {
      PYMESHLAB2_PYTHON: process.env.PYMESHLAB2_PYTHON,
      SYMPLECT3D_BIN: process.env.SYMPLECT3D_BIN,
      FILAMENT_BIN_DIR: process.env.FILAMENT_BIN_DIR,
      PATH: process.env.PATH,
    };
    const filRoot = await mkdtemp(path.join(tmpdir(), "filament-dir-"));
    await mkdir(path.join(filRoot, "cmgen")); // cmgen itself is a directory
    process.env.PYMESHLAB2_PYTHON = dir;
    process.env.SYMPLECT3D_BIN = dir;
    process.env.FILAMENT_BIN_DIR = filRoot;
    process.env.PATH = "/nonexistent";
    try {
      const statuses = await actionsStatus(process.cwd());
      const repair = statuses.find(s => s.id === "repair");
      expect(repair?.configured).toBe(false);
      expect(repair?.detected).toBe(false);
      expect(repair?.conflict).toBe("CNF-006");
      const symp = statuses.find(s => s.id === "symplect3d");
      expect(symp?.configured).toBe(false);
      expect(symp?.detected).toBe(false);
      expect(symp?.detail).toContain("Not configured");
      const filament = statuses.find(s => s.id === "filament");
      expect(filament?.configured).toBe(false);
      expect(filament?.detected).toBe(false);
    } finally {
      await rm(filRoot, { recursive: true, force: true });
      for (const [key, value] of Object.entries(saved)) {
        if (value !== undefined) process.env[key] = value;
        else delete process.env[key];
      }
    }
  });
  it("registry entry ids are unique", () => {
    const ids = REGISTRY_ENTRIES.map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const presetIds = BLENDER_PRESETS.map(p => p.id);
    expect(new Set(presetIds).size).toBe(presetIds.length);
  });
});

describe("bob detection + eval action (CNF-028)", () => {
  const stub = async (dir: string, name: string, body: string) => {
    const file = path.join(dir, name);
    await writeFile(file, `#!${process.execPath}\n${body}\n`);
    await chmod(file, 0o755);
    return file;
  };
  const goodStub = (dir: string) => stub(dir, "bob", `
    const fs = require("node:fs");
    if (process.argv[2] === "version") { console.log("bob 2.0"); console.log("https://github.com/Bndrwe/bob"); process.exit(0); }
    if (process.argv[2] === "eval") {
      const out = process.argv[process.argv.indexOf("--out") + 1];
      if (!process.argv.includes("--scene")) { console.log(JSON.stringify({ ok: false, error: "no --scene" })); process.exit(1); }
      fs.writeFileSync(out, Buffer.from("glTF-stub"));
      console.log(JSON.stringify({ ok: true, elapsed_ms: 6,
        parts: { base: { faces: 12, watertight: true } }, warnings: [], written: [out] }));
      process.exit(0);
    }
    process.exit(2);`);
  it("MCP entry disabled by default; argv is parameterized with --scene", () => {
    const bob = REGISTRY_ENTRIES.find(e => e.id === "bob");
    expect(bob?.kind).toBe("mcp");
    expect(bob?.disabled).toBe(true);
    expect(bob?.repo).toBe("Bndrwe/bob");
    expect(bob?.notes).toContain("tools/mcp/bob-mcp.py");
    expect(bob?.notes).toContain("CNF-028");
    expect(bobArgv("/opt/bob", "in; rm -rf /.pipe", "out.glb"))
      .toEqual(["/opt/bob", "eval", "--json", "--scene", "--out", "out.glb", "in; rm -rf /.pipe"]);
  });
  it("detectBob: probe pass verifies; absent/wrong/hanging never verify", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "bob-detect-"));
    try {
      const good = await goodStub(dir);
      const ok = await detectBob({ BOB_BIN: good, PATH: "" });
      expect(ok).toMatchObject({ detected: true, verified: true, version: "2.0", via: "BOB_BIN" });
      // PATH lookup when BOB_BIN unset.
      const viaPath = await detectBob({ PATH: dir });
      expect(viaPath).toMatchObject({ detected: true, verified: true, via: "PATH" });
      // Absent: nothing detected.
      expect(await detectBob({ PATH: "/nonexistent" }))
        .toMatchObject({ detected: false, verified: false, version: null });
      // BOB_BIN set but wrong: no silent PATH fallback masking it.
      expect(await detectBob({ BOB_BIN: "/nonexistent/bob", PATH: dir }))
        .toMatchObject({ detected: false, verified: false, via: "BOB_BIN" });
      // Executable that is not bob: detected, probe fails, no verify.
      const wrong = await stub(dir, "wrongbob", `console.log("notbob 9.9");`);
      expect(await detectBob({ BOB_BIN: wrong, PATH: "" }))
        .toMatchObject({ detected: true, verified: false, version: null });
      // Directory as BOB_BIN never detects.
      expect(await detectBob({ BOB_BIN: dir, PATH: "" }))
        .toMatchObject({ detected: false, verified: false });
      // Hanging binary: probe timeout kills it, no verify.
      const hang = await stub(dir, "hangbob", `setTimeout(() => {}, 30_000);`);
      const started = Date.now();
      expect(await detectBob({ BOB_BIN: hang, PATH: "" }, 300))
        .toMatchObject({ detected: true, verified: false });
      expect(Date.now() - started).toBeLessThan(5_000);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it("actionsStatus + runFileAction eval: sibling _bob.glb, no overwrite, partial removed", async () => {
    const dir = await realpath(await mkdtemp(path.join(tmpdir(), "bob-eval-")));
    const savedBin = process.env.BOB_BIN;
    try {
      process.env.BOB_BIN = await goodStub(dir);
      await writeFile(path.join(dir, "bracket.pipe"), "base = box(0.1)\n");
      const status = (await actionsStatus(process.cwd())).find(s => s.id === "bob");
      expect(status).toMatchObject({ configured: true, detected: true, verified: true, conflict: "CNF-028" });
      expect(status?.detail).toContain("bob 2.0 verified via BOB_BIN");
      expect(status?.detail).not.toContain(dir); // no absolute paths to client
      const deps = {
        roots: { require: () => ({}),
          toRef: () => ({ id: "r", path: dir, realpath: dir, writable: true }) } as any,
        protectedSet: { canonical: [] }, projectRoot: process.cwd(),
      };
      const result = await runFileAction(deps, { action: "bob", root_id: "r", rel: "bracket.pipe" }) as any;
      expect(result.output).toBe("bracket_bob.glb");
      expect(result.bob.parts).toEqual([{ name: "base", watertight: true }]);
      expect((await stat(path.join(dir, "bracket_bob.glb"))).size).toBeGreaterThan(0);
      // Never overwrites a prior output.
      await expect(runFileAction(deps, { action: "bob", root_id: "r", rel: "bracket.pipe" }))
        .rejects.toThrow(/already exists/);
      // .pipe only.
      await expect(runFileAction(deps, { action: "bob", root_id: "r", rel: "bracket_bob.glb" }))
        .rejects.toThrow(/\.pipe scripts only/);
      // Failing eval removes its partial output.
      process.env.BOB_BIN = await stub(dir, "failbob", `
        const fs = require("node:fs");
        if (process.argv[2] === "version") { console.log("bob 2.0"); process.exit(0); }
        fs.writeFileSync(process.argv[process.argv.indexOf("--out") + 1], "partial");
        console.log(JSON.stringify({ ok: false, error: "line 1: boom" }));
        process.exit(1);`);
      await writeFile(path.join(dir, "bad.pipe"), "nope\n");
      await expect(runFileAction(deps, { action: "bob", root_id: "r", rel: "bad.pipe" }))
        .rejects.toThrow(/bob eval failed: line 1: boom/);
      await expect(stat(path.join(dir, "bad_bob.glb"))).rejects.toThrow();
      // Absent binary: status unconfigured, run refuses with CNF-028.
      process.env.BOB_BIN = "/nonexistent/bob";
      const absent = (await actionsStatus(process.cwd())).find(s => s.id === "bob");
      expect(absent).toMatchObject({ configured: false, detected: false, verified: false, conflict: "CNF-028" });
      await expect(runFileAction(deps, { action: "bob", root_id: "r", rel: "bad.pipe" }))
        .rejects.toThrow(/CNF-028/);
    } finally {
      if (savedBin !== undefined) process.env.BOB_BIN = savedBin;
      else delete process.env.BOB_BIN;
      await rm(dir, { recursive: true, force: true });
    }
  });
});
