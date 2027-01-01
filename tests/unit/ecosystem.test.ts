import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  AI_MODELS, AiWorkers, BLENDER_PRESETS, REGISTRY_ENTRIES, actionsStatus, assertSecretHostBinding, detectBlender, executable, resultUrls,
  PolyhavenClient, assertPolyhavenUrl, driverPayload,
  filamentArgv, mapsynthScanName, mesh2motionSupported, pymeshlab2Argv,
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
      expect(statuses.map(s => s.id)).toEqual(["repair", "filament", "mesh2motion", "symplect3d"]);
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
