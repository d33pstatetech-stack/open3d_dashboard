import { describe, expect, it } from "vitest";
import {
  AI_MODELS, AiWorkers, assertSecretHostBinding, resultUrls, PolyhavenClient, assertPolyhavenUrl, driverPayload,
  filamentArgv, mapsynthScanName, mesh2motionSupported, pymeshlab2Argv,
  registryExportPreview, siblingOutput, validateEndpointUrl, validateRepairParams,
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
