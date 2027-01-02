/**
 * Ecosystem integrations (specs/eco-01..06, docs/ecosystem-integrations.md).
 * Safe-bypass protocol: unconfigured tools report bypassed state with a
 * CONFLICTS.md reference; nothing here fakes success, runs local CUDA, or
 * exposes secrets to the client.
 */
import { spawn } from "node:child_process";
import { access, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { ApiError } from "./http/errors.js";
import { assertHostAllowed, fetchGuarded, parseGuardedUrl } from "./security/ssrf.js";
import { resolveInRoot } from "./security/paths.js";
import type { RootsStore } from "./files/roots.js";
import type { ProtectedSet } from "./security/protected.js";
import { pathCandidates } from "./adapters/resolve.js";

export const POLYHAVEN_UA =
  "3d-control-plane/0.1.0 (+https://github.com/d33pstatetech-stack/open3d_dashboard; local 3D dashboard)";

// ---------------------------------------------------------------- catalogs
export interface AiModel {
  id: string; name: string; task: string; repo: string; hardware: string;
  license_warning: string; remote_gpu_required: true;
}
export const AI_MODELS: AiModel[] = [
  { id: "trellis2", name: "TRELLIS.2", task: "Image-to-3D", repo: "microsoft/TRELLIS.2",
    hardware: "Remote Linux CUDA, >=24GB VRAM", remote_gpu_required: true,
    license_warning: "MIT code/weights, but stock pipeline pulls nvdiffrast/nvdiffrec (NVIDIA non-commercial), RMBG-2.0 (CC BY-NC 4.0), DINOv3 (gated). Check commercial terms." },
  { id: "triposg", name: "TripoSG", task: "Image-to-3D", repo: "VAST-AI-Research/TripoSG",
    hardware: "Remote CUDA, >=8GB VRAM; geometry only", remote_gpu_required: true,
    license_warning: "MIT code/weights; demo RMBG-1.4 non-commercial (swap BiRefNet); optional FlashVDM (Tencent license, EU/UK/KR excluded) and diso (CC BY-NC) — avoid for commercial." },
  { id: "vggt", name: "VGGT", task: "Multi-view / Depth", repo: "facebookresearch/vggt",
    hardware: "Remote CUDA; memory scales with frame count", remote_gpu_required: true,
    license_warning: "VGGT License: military/ITAR, critical infra, transport, heavy machinery prohibited. Default weights CC BY-NC 4.0; commercial needs gated VGGT-1B-Commercial." },
  { id: "depth-anything-3", name: "Depth Anything 3", task: "Multi-view / Depth", repo: "ByteDance-Seed/Depth-Anything-3",
    hardware: "Remote CUDA; ~2-12GB+ VRAM by variant", remote_gpu_required: true,
    license_warning: "Small/Base/Mono-Large/Metric-Large Apache 2.0; Large/Giant/Nested CC BY-NC 4.0 (Large-1.1 labels conflict — treat as NC)." },
  { id: "hunyuanworld", name: "HunyuanWorld-1.0", task: "360° World", repo: "Tencent-Hunyuan/HunyuanWorld-1.0",
    hardware: "Remote CUDA; full model 48-80GB class, lite ~24GB", remote_gpu_required: true,
    license_warning: "Tencent Community License: EU/UK/South Korea excluded, >1M MAU needs separate license, 'Powered by Tencent Hunyuan' marking." },
  { id: "kimodo", name: "Kimodo", task: "Text-to-Motion", repo: "nv-tlabs/kimodo",
    hardware: "Remote CUDA ~17GB VRAM, or <3GB with CPU text encoder", remote_gpu_required: true,
    license_warning: "Apache 2.0 code; SOMA/G1 weights NVIDIA Open Model License; SMPL-X variant research-only; gated Meta-Llama-3-8B-Instruct HF access required." },
];

export const REGISTRY_ENTRIES = [
  { id: "open-3d-skills", kind: "skill", name: "open-3d-skills", repo: "Moh4696/open-3d-skills",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT. Nine skills per README (repo description says eight). Includes site-check and frame-capture utilities. Install project-local; guard duplicates (CNF-011)." },
  { id: "blender-skills", kind: "skill", name: "blender-skills", repo: "EL4CTEO/blender-skills",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT v2.1.3. Requires Blender 5.2 LTS+; native Gaussian splats skill requires Blender 5.3 (CNF-005)." },
  { id: "mcp-for-blender", kind: "mcp", name: "mcp-for-blender", repo: "ahujasid/mcp-for-blender",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "GPL-3.0-or-later from v2.4.0. Blender >=3.0. Unauthenticated socket — localhost/safe-mode only. Pick ONE Blender MCP." },
  { id: "rust-blender-mcp", kind: "mcp", name: "rust-blender-mcp", repo: "EL4CTEO/rust-blender-mcp",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "Apache-2.0. Blender >=4.2. Typed tools, transaction rollback, --exec off safe mode, doctor check. Pick ONE Blender MCP." },
  // ---- SDF / world-building (docs/WORLD-WORKFLOW.md, CNF-014..023) ----
  { id: "symplect3d", kind: "skill", name: "symplect3d", repo: "tuzuminami/symplect3d",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT v0.4.0. Installed locally (~/workspace/custom-skills/symplect3d); upstream skill at skills/symplect3d (npx skills add tuzuminami/symplect3d). CPU SDF renderer+physics, Beauty/Clay QA pairs; minutes/frame, no glTF/OBJ loading (CNF-014)." },
  { id: "shader-skills", kind: "skill", name: "shader-skills", repo: "gokayfem/shader-skills",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT. 275 GLSL functions for SDF/shader authoring. Install: npx skills add gokayfem/shader-skills." },
  { id: "glsl-studies", kind: "skill", name: "glsl-studies", repo: "gokayfem/glsl-studies",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT corpus of ~1000 shader studies; reference material for SDF world graphs, check per-study provenance before reuse." },
  { id: "threejs-skills", kind: "skill", name: "threejs-skills", repo: "cesartevisual/threejs-skills",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT. three.js agent skills; candidate bundle for the WGSL/TSL preview stage (CNF-020)." },
  { id: "three-js-skills-webgpu", kind: "skill", name: "three.js-skills (WebGPU/TSL)", repo: "wolffe/three.js-skills",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT, watchlist. WebGPU/TSL only — relevant to raymarch preview, useless for WebGL2 fallback paths." },
  { id: "webgpu-skill", kind: "skill", name: "webgpu-skill", repo: "cazala/webgpu-skill",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "License unverified, watchlist. Do not install until license is confirmed." },
  { id: "threejs-devtools-mcp", kind: "mcp", name: "threejs-devtools-mcp", repo: "DmitriyGolub/threejs-devtools-mcp",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT. npx threejs-devtools-mcp. Needs a live browser tab running the three.js scene." },
  { id: "cesium-mcp", kind: "mcp", name: "cesium-mcp", repo: "gaopengbin/cesium-mcp",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT. npx -y cesium-mcp-runtime. Telemetry ON by default — set CESIUM_TELEMETRY_DISABLED=1. Cesium ion assets need an ion token (CNF-019)." },
  { id: "shadertoy-mcp", kind: "mcp", name: "ShaderToy-MCP", repo: "wilsonchenghy/ShaderToy-MCP",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "License unverified; needs SHADERTOY_APP_KEY; possibly stale. Watchlist until license/activity confirmed." },
  { id: "mcp-sdf", kind: "mcp", name: "mcp-sdf", repo: "vidimus/mcp-sdf",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT. Fidget-based SDF + TPMS over MCP; deno/Docker runtime. New — candidate mesh-bake driver for world graphs." },
  { id: "barro", kind: "mcp", name: "barro", repo: "Hekxagonal/barro",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "License unverified. Rust SDF MCP v0.1.0, very early. Watchlist." },
  { id: "isoform", kind: "mcp", name: "isoform", repo: "varnholt/isoform",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT per listing; verify on install. SDF modeler with MCP + CLI, glTF/STL/Shadertoy export. Also a tool-registry editor entry." },
  { id: "openscad-mcp", kind: "mcp", name: "openscad-mcp", repo: "RobertCoop/openscad-mcp",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT. uvx openscad-mcp; needs a local OpenSCAD install. CSG cousin of the SDF workflow, exact-dimension parts." },
  // ---- Bob (CNF-028): same id as the pipeline tool, like isoform/atlas ----
  { id: "bob", kind: "mcp", name: "Bob MCP", repo: "Bndrwe/bob",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "MIT v2.0. MCP server ships in-repo at tools/mcp/bob-mcp.py (Python; README alongside). Disabled by default: review bob-mcp.py before enabling — it drives the bob binary, and .pipe scripts are code (load() reads mesh paths). The dashboard wires the CLI eval action only; the binary itself is not bundled (BOB_BIN or PATH, version-probe gated, CNF-028)." },
  // ---- World Labs Atlas (CNF-027): same id as the pipeline tool, like isoform ----
  { id: "atlas", kind: "mcp", name: "Atlas hosted MCP (World Labs)", repo: "api.atlas.worldlabs.ai/mcp",
    scope: "project-local", disabled: true, protocol: "auto", permission: "ask",
    notes: "Proprietary hosted MCP at https://api.atlas.worldlabs.ai/mcp — sign-in based (World Labs account, no API key). Disabled by default: enabling it spends Jerry's Atlas credits, so it stays off until he signs in himself and confirms spend per run (CNF-027). REST API https://api.atlas.worldlabs.ai/api/v2 (project API key, ATLAS_API_KEY slot in Settings) and CLI @worldlabsai/cli (Node 22+, key at its private prompt) are the other surfaces; none wired here." },
] as const;

export const BLENDER_PRESETS = [
  { id: "blosm", name: "blosm (OSM/terrain)", repo: "vvoovv/blosm", disabled: true,
    notes: "Free OSM/terrain base; optional paid Pro. Addon GPL-3.0-or-later; OSM data ODbL (attribution + share-alike); Google/Mapbox/ArcGIS tiles need own keys/terms. Blender >=4.5.",
    conflict: "CNF-005" },
  { id: "infinigen", name: "Infinigen 2.0 (indoor/material preview)", repo: "princeton-vl/infinigen", disabled: true,
    notes: "uv-based indoor/material preview. CPU/RAM warning: 10-30GB RAM typical, long-tail compute. BSD-3-Clause.",
    conflict: "CNF-005" },
  { id: "chisel", name: "Chisel (SDF modelling + dual-contouring bake)", repo: "chisel.ezelar.com", disabled: true,
    notes: "Paid GPL add-on ($35/$60/$160 tiers, v6.0 Nov 2026): exact SDF shapes, mesh->SDF, GPU ray-marched viewport, dual-contouring meshing. Blender 4.5-5.2. Dec 2026 GPL source-availability dispute unresolved — resolve before buying (CNF-018).",
    conflict: "CNF-018" },
  { id: "tambora", name: "Tambora (Vulkan RT render engine)", repo: "ZDisket/Tambora", disabled: true,
    notes: "Free GPL-3.0-or-later Blender render engine v0.1 (bundled NVIDIA NRD own license): pure Vulkan RT + AI denoising, reads Cycles materials/lights. Requires Blender 5.3, Win10/11 or Ubuntu 24.04+, RT GPU. Tested only on NVIDIA (RTX 5090 Linux) — Intel Arc (A770) claimed but untested (CNF-026).",
    conflict: "CNF-026" },
  { id: "mpfb2", name: "MPFB2 (MakeHuman parametric human)", repo: "makehumancommunity/mpfb2", disabled: true,
    notes: "Parametric human generator in Blender (age/build/face sliders, skin/eyes/hair/clothes packs, rig + weights + finger bones). GPL code, CC0 assets/output — commercial-clean. Blender 4.2+ extension, CPU-only. Generic slider human, no photo likeness. Not installed/verified; desktop Blender version unrecorded (CNF-029).",
    conflict: "CNF-029" },
  { id: "auto-building", name: "Auto-Building 2.0 (procedural detailed buildings) — NOT OWNED", repo: "superhivemarket.com/products/auto-building", disabled: true,
    notes: "Paid Blender 5.2+ Geometry Nodes add-on (Julien Gauthier, $25 base Superhive, editions higher): blockout mesh -> detailed editable building, 82 presets/14 styles (Full), 14 Auto tools, bake + game-engine export. NOT OWNED: not purchased/installed, preset disabled, no spend without Jerry's word (CNF-034).",
    conflict: "CNF-034" },
] as const;

export const SPLAT_EXTS = [".ply", ".spz", ".splat", ".ksplat", ".sog", ".rad"] as const;
export const MESH2MOTION_EXTS = [".glb", ".gltf"] as const;
export const mesh2motionSupported = (rel: string) =>
  (MESH2MOTION_EXTS as readonly string[]).includes(path.extname(rel).toLowerCase());

// ------------------------------------------------------------- file actions
export function siblingOutput(rel: string, suffix: string): string {
  const ext = path.extname(rel);
  const stem = ext ? rel.slice(0, -ext.length) : rel;
  return `${stem}${suffix}${ext}`;
}

export interface RepairParams { hole_fill?: boolean; repair_nonmanifold?: boolean; decimate_ratio?: number }
export function validateRepairParams(p: RepairParams): Required<RepairParams> {
  const ratio = p.decimate_ratio ?? 1;
  if (typeof ratio !== "number" || !Number.isFinite(ratio) || ratio <= 0 || ratio > 1)
    throw new ApiError("validation_failed", "decimate_ratio must be in (0, 1]");
  return { hole_fill: p.hole_fill === true, repair_nonmanifold: p.repair_nonmanifold !== false, decimate_ratio: ratio };
}
/** Argv for the pymeshlab2 headless worker. Values are data, never shell text. */
export function pymeshlab2Argv(python: string, worker: string, input: string, output: string, p: Required<RepairParams>): string[] {
  return [python, worker, "--input", input, "--output", output,
    "--hole-fill", String(p.hole_fill), "--repair-nonmanifold", String(p.repair_nonmanifold),
    "--decimate-ratio", String(p.decimate_ratio)];
}
export const FILAMENT_TOOLS = ["cmgen", "roughness-prefilter", "normal-blending", "filamesh"] as const;
/** Filament CLI flags are NOT verified (CNF-007): no argv is fabricated.
 * The action stays bypassed until flags are checked against a real install. */
export function filamentArgv(_binDir: string, tool: string, _input: string, _output: string): string[] {
  if (!(FILAMENT_TOOLS as readonly string[]).includes(tool))
    throw new ApiError("validation_failed", `unknown filament tool ${tool}`, { allowed: [...FILAMENT_TOOLS] });
  throw new ApiError("tool_unavailable",
    "Not configured / Bypassed (see CONFLICTS.md#CNF-007): Filament CLI flags unverified against a real install",
    { conflict: "CNF-007" });
}

/** Argv for the Bob eval action. Values are data, never shell text.
 * --scene is required: plain --out writes only the last part and warns
 * the rest were left out (verified against bob 2.0, 2027-01-01). */
export function bobArgv(bin: string, input: string, output: string): string[] {
  return [bin, "eval", "--json", "--scene", "--out", output, input];
}
export const BOB_PROBE_TIMEOUT_MS = 2_000;
export const BOB_EVAL_TIMEOUT_MS = 60_000;
export const BOB_MAX_SCRIPT_BYTES = 4 * 1024 * 1024;
export const BOB_MAX_OUTPUT_BYTES = 512 * 1024 * 1024;
export interface BobDetection {
  /** Resolved binary path — internal only, never sent to the client. */
  bin: string | null; via: "BOB_BIN" | "PATH" | null;
  detected: boolean; verified: boolean; version: string | null;
}
/** Real detection for Bob (CNF-028): BOB_BIN if set (no silent PATH
 * fallback masking a wrong explicit path), else PATH lookup; then spawn
 * `bob version` argv-only (shell:false, env allowlist, timeout, output
 * cap) and require exit 0 + a `bob <version>` line. Presence alone
 * never verifies. The binary is never bundled or downloaded here. */
export async function detectBob(env: NodeJS.ProcessEnv = process.env,
  timeoutMs: number = BOB_PROBE_TIMEOUT_MS): Promise<BobDetection> {
  const fromEnv = env.BOB_BIN?.trim() || null;
  const bin = fromEnv
    ? (await executable(fromEnv) ? fromEnv : null)
    : await onPath("bob", env);
  const via = fromEnv ? "BOB_BIN" as const : bin ? "PATH" as const : null;
  if (!bin) return { bin: null, via, detected: false, verified: false, version: null };
  const probe = await new Promise<{ code: number | null; output: string }>((resolve) => {
    let out = ""; let settled = false;
    const done = (code: number | null) => { if (!settled) { settled = true; resolve({ code, output: out }); } };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(bin, ["version"], { shell: false, detached: process.platform !== "win32",
        env: { PATH: env.PATH ?? "", HOME: env.HOME ?? "", TMPDIR: env.TMPDIR ?? "/tmp" },
        stdio: ["ignore", "pipe", "pipe"] });
    } catch { done(null); return; }
    const cap = (d: Buffer) => { if (out.length < 4096) out += d.toString("utf8"); };
    child.stdout?.on("data", cap); child.stderr?.on("data", cap);
    const timer = setTimeout(() => {
      try { if (child.pid && process.platform !== "win32") process.kill(-child.pid, "SIGKILL"); else child.kill("SIGKILL"); }
      catch { child.kill("SIGKILL"); }
      done(null);
    }, timeoutMs);
    child.on("error", () => { clearTimeout(timer); done(null); });
    child.on("close", (code) => { clearTimeout(timer); done(code); });
  });
  const version = probe.code === 0
    ? (probe.output.match(/^bob\s+(\d+(?:\.\d+)*)/m)?.[1] ?? null) : null;
  return { bin, via, detected: true, verified: version !== null, version };
}

async function executable(p: string): Promise<boolean> {
  // access(X_OK) passes on directories; require a regular file too
  // (stat follows symlinks, so venv-python symlinks still count).
  try {
    if (!(await stat(p)).isFile()) return false;
    await access(p, constants.X_OK); return true;
  } catch { return false; }
}
/** PATH lookup via pathCandidates (Windows PATHEXT-aware), fs-access only. */
async function onPath(name: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  for (const candidate of pathCandidates(name, env)) {
    if (await executable(candidate)) return candidate;
  }
  return null;
}
export { executable, onPath };

/** Shared Blender detection (BLENDER_BIN or PATH, executable bit required).
 * Detection only: version stays unrecorded until checked on the desktop
 * (CNF-005), so callers must not treat this as verified. */
export async function detectBlender(env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const bin = env.BLENDER_BIN?.trim();
  if (bin && await executable(bin)) return true;
  return (await onPath("blender", env)) !== null;
}

export interface ActionStatus {
  id: string; configured: boolean; conflict: string | null; detail: string; setup: string;
  /** Structural detection signal (binary/python/URL present), separate
   * from configured: detected-but-bypassed actions (Filament, symplect3d)
   * set detected true while configured stays false. Consumers must use
   * this boolean, never parse detail text. */
  detected?: boolean;
  /** True only when a real version probe passed (bob, CNF-028):
   * configured then means verified, not mere presence. Other actions
   * leave this unset and can never verify via configured. */
  verified?: boolean;
}
export async function actionsStatus(projectRoot: string): Promise<ActionStatus[]> {
  const py = process.env.PYMESHLAB2_PYTHON?.trim() || null;
  const pyOk = py ? await executable(py) : false;
  const filDir = process.env.FILAMENT_BIN_DIR?.trim() || null;
  const cmgen = filDir ? (await executable(path.join(filDir, "cmgen")) ? path.join(filDir, "cmgen") : null) : await onPath("cmgen");
  const sympBin = process.env.SYMPLECT3D_BIN?.trim() || null;
  const symp = sympBin ? (await executable(sympBin) ? sympBin : null) : await onPath("symplect3d");
  const bob = await detectBob();
  const m2mRaw = process.env.MESH2MOTION_URL?.trim() || null;
  let m2m: string | null = null;
  if (m2mRaw) { try { const u = new URL(m2mRaw); if (u.protocol === "http:" || u.protocol === "https:") m2m = u.toString(); } catch { m2m = null; } }
  void projectRoot;
  return [
    // configured = executable python present only; the pymeshlab2 library
    // itself is never import-probed, so CNF-006 stays attached either way.
    { id: "repair", configured: pyOk, detected: pyOk, conflict: "CNF-006",
      detail: pyOk ? "pymeshlab2 python configured (library importability unverified, CNF-006)" : "Not configured / Bypassed (see CONFLICTS.md#CNF-006)",
      setup: "Download pymeshlab2 wheel from github.com/cnr-isti-vclab/meshlab2 releases (not PyPI), pip install into a venv (Python >=3.12), set PYMESHLAB2_PYTHON to that venv python." },
    { id: "filament", configured: false, detected: Boolean(cmgen), conflict: "CNF-007",
      detail: cmgen ? "Filament detected but Bypassed (see CONFLICTS.md#CNF-007): CLI flags unverified"
        : "Not configured / Bypassed (see CONFLICTS.md#CNF-007)",
      setup: "Install Filament CLI tools, set FILAMENT_BIN_DIR, then verify cmgen/filamesh flags against --help before enabling." },
    { id: "mesh2motion", configured: Boolean(m2m), detected: Boolean(m2m), conflict: m2m ? null : "CNF-008",
      detail: m2m ? "Mesh2Motion URL configured" : "Not configured / Bypassed (see CONFLICTS.md#CNF-008)",
      setup: "Run Mesh2Motion sidecar (docker compose up -d -> :3000, or npm run dev on a free port) and set MESH2MOTION_URL. GLB/GLTF only." },
    // symplect3d is status-only: scenes are authored as Rust examples, so
    // there is no generic file-in/file-out contract to execute yet
    // (CNF-014). Like Filament above, configured stays false even when
    // the binary is detected — detection is reported in detail only,
    // and runFileAction refuses it explicitly.
    { id: "symplect3d", configured: false, detected: Boolean(symp), conflict: "CNF-014",
      detail: symp ? "symplect3d binary detected but Bypassed (see CONFLICTS.md#CNF-014): status-only, scene authoring is Rust examples, no file action wired"
        : "Not configured / Bypassed (see CONFLICTS.md#CNF-014)",
      setup: "cargo build --release from github.com/tuzuminami/symplect3d v0.4.0, then set SYMPLECT3D_BIN to the binary (or put symplect3d on PATH). CPU render: minutes/frame." },
    // Bob (CNF-028): configured == version probe passed (verified), the
    // one action where configured is more than presence. Absent or
    // probe-failed binaries never verify; conflict chip stays either
    // way (young project / tail-latency caveats, not absence only).
    { id: "bob", configured: bob.verified, detected: bob.detected, verified: bob.verified,
      conflict: "CNF-028",
      detail: bob.verified
        ? `bob ${bob.version} verified via ${bob.via} (bob version probe passed; CNF-028 caveats apply)`
        : bob.detected
          ? `bob binary detected via ${bob.via} but version probe failed — not verified (see CONFLICTS.md#CNF-028)`
          : "Not configured / Bypassed (see CONFLICTS.md#CNF-028): no bob binary via BOB_BIN or PATH",
      setup: "Download the bob release binary from github.com/Bndrwe/bob (pin version, verify its SHA256), then set BOB_BIN to it or put bob on PATH. The binary is not bundled with the dashboard." },
  ];
}

function runArgv(argv: string[], timeoutMs = 120_000, cwd?: string): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(argv[0] as string, argv.slice(1), { shell: false, detached: process.platform !== "win32",
      ...(cwd ? { cwd } : {}),
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", TMPDIR: process.env.TMPDIR ?? "/tmp" },
      stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    const cap = (d: Buffer) => { if (out.length < 65_536) out += d.toString("utf8"); };
    child.stdout.on("data", cap); child.stderr.on("data", cap);
    const timer = setTimeout(() => {
      try { if (child.pid && process.platform !== "win32") process.kill(-child.pid, "SIGKILL"); else child.kill("SIGKILL"); }
      catch { child.kill("SIGKILL"); }
    }, timeoutMs);
    child.on("error", (e) => { clearTimeout(timer); reject(new ApiError("spawn_failed", `could not start ${path.basename(argv[0] as string)}: ${e.message}`)); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, output: out.slice(0, 65_536) }); });
  });
}

export async function runFileAction(deps: { roots: RootsStore; protectedSet: ProtectedSet; projectRoot: string },
  body: { action?: string; root_id?: string; rel?: string; params?: Record<string, unknown> }) {
  const action = body.action ?? "";
  const root = deps.roots.require(body.root_id ?? "");
  const rel = body.rel ?? "";
  const status = (await actionsStatus(deps.projectRoot)).find((s) => s.id === action);
  if (!status) throw new ApiError("validation_failed", `unknown action ${action}`);
  if (action === "symplect3d")
    throw new ApiError("tool_unavailable",
      "symplect3d is status-only (see CONFLICTS.md#CNF-014): scenes are Rust examples, no generic file-in/file-out contract yet",
      { conflict: "CNF-014", setup: status.setup });
  if (action === "mesh2motion") {
    if (!mesh2motionSupported(rel))
      throw new ApiError("validation_failed", "Mesh2Motion supports GLB/GLTF only (CNF-008)", { rel });
    if (!status.configured) throw new ApiError("tool_unavailable", status.detail, { conflict: "CNF-008", setup: status.setup });
    await resolveInRoot(deps.roots.toRef(root), rel, { mode: "read", protectedSet: deps.protectedSet, mustExist: true });
    return { action, launch_url: process.env.MESH2MOTION_URL, note: "Open Mesh2Motion and import the GLB/GLTF file; export GLB back into this root." };
  }
  // Bob format gate before the configured gate (Mesh2Motion pattern).
  if (action === "bob" && path.extname(rel).toLowerCase() !== ".pipe")
    throw new ApiError("validation_failed", "bob eval supports .pipe scripts only");
  if (!status.configured) throw new ApiError("tool_unavailable", status.detail, { conflict: status.conflict, setup: status.setup });
  if (action === "repair" && ![".glb", ".gltf", ".obj", ".stl", ".ply"].includes(path.extname(rel).toLowerCase()))
    throw new ApiError("validation_failed", "repair supports mesh files only (.glb/.gltf/.obj/.stl/.ply)");
  // Bob eval (CNF-028): a .pipe is code (load() can read mesh paths
  // the server can read), so this runs only the exact file the user
  // picked in an allowlisted root — same trust class as GeoMeshy
  // scripts; never run an untrusted .pipe.
  const input = await resolveInRoot(deps.roots.toRef(root), rel, { mode: "read", protectedSet: deps.protectedSet, mustExist: true });
  const outRel = action === "bob"
    ? `${rel.slice(0, -path.extname(rel).length)}_bob.glb`
    : siblingOutput(rel, action === "repair" ? "_fixed" : "_ibl");
  const output = await resolveInRoot(deps.roots.toRef(root), outRel, { mode: "write", protectedSet: deps.protectedSet });
  if (output.exists) throw new ApiError("conflict", `output already exists: ${outRel} (originals and prior outputs are never overwritten)`);
  const { lstat } = await import("node:fs/promises");
  const pre = await lstat(output.path).catch(() => null);
  if (pre?.isSymbolicLink()) throw new ApiError("symlink_escape", "output path is a symlink; refusing");
  await mkdir(path.dirname(output.path), { recursive: true });
  let argv: string[];
  if (action === "bob") {
    const inputStat = await stat(input.path).catch(() => null);
    if (!inputStat?.isFile())
      throw new ApiError("validation_failed", "bob eval input is not a regular file");
    if (inputStat.size > BOB_MAX_SCRIPT_BYTES)
      throw new ApiError("validation_failed",
        `bob eval script exceeds ${BOB_MAX_SCRIPT_BYTES} byte cap`, { bytes: inputStat.size });
    // Re-probe at run time: status alone never authorizes execution.
    const bob = await detectBob();
    if (!bob.verified || !bob.bin)
      throw new ApiError("tool_unavailable", status.detail, { conflict: "CNF-028", setup: status.setup });
    argv = bobArgv(bob.bin, input.path, output.path);
  } else if (action === "repair") {
    const params = validateRepairParams((body.params ?? {}) as RepairParams);
    argv = pymeshlab2Argv(process.env.PYMESHLAB2_PYTHON as string,
      path.join(deps.projectRoot, "tools", "ecosystem", "pymeshlab2_worker.py"), input.path, output.path, params);
  } else {
    const tool = String(body.params?.tool ?? "cmgen");
    const binDir = process.env.FILAMENT_BIN_DIR?.trim() || path.dirname((await onPath("cmgen")) as string);
    argv = filamentArgv(binDir, tool, input.path, output.path);
  }
  // Bob cwd = script dir so relative load() paths resolve beside the
  // script (bob resolves them against cwd, verified 2027-01-01).
  const result = action === "bob"
    ? await runArgv(argv, BOB_EVAL_TIMEOUT_MS, path.dirname(input.path))
    : await runArgv(argv);
  if (action === "bob") {
    const { rm } = await import("node:fs/promises");
    // Best-effort parse: a huge parts list can exceed the output cap and
    // truncate the JSON; exit 0 + a valid output file still succeeds.
    let report: { ok?: boolean; error?: string; elapsed_ms?: number;
      parts?: Record<string, { watertight?: boolean }>; warnings?: string[] } | null = null;
    try { report = JSON.parse(result.output.trim().split("\n").at(-1) ?? ""); } catch { report = null; }
    const outStat = await stat(output.path).catch(() => null);
    const fail = async (message: string): Promise<never> => {
      // Output did not exist before this run; never leave a partial GLB.
      await rm(output.path, { force: true }).catch(() => undefined);
      throw new ApiError("runner_error", message,
        { output: result.output.split(output.path).join(outRel).split(input.path).join(rel).slice(-2000) });
    };
    if (result.code !== 0 || report?.ok === false)
      return fail(`bob eval failed${report?.error ? `: ${report.error}` : ` (exit ${result.code})`}`);
    if (!outStat?.isFile() || outStat.size === 0)
      return fail("bob eval exited 0 but wrote no GLB output");
    if (outStat.size > BOB_MAX_OUTPUT_BYTES)
      return fail(`bob eval output exceeds ${BOB_MAX_OUTPUT_BYTES} byte cap`);
    const parts = report?.parts ? Object.entries(report.parts) : [];
    // Bob echoes absolute paths in "written"; keep them out of the log.
    const log = result.output.split(output.path).join(outRel)
      .split(input.path).join(rel).slice(-2000);
    return { action, input: rel, output: outRel, log,
      bob: { elapsed_ms: report?.elapsed_ms ?? null,
        parts: parts.map(([name, part]) => ({ name, watertight: part.watertight ?? null })),
        warnings: report?.warnings ?? [] } };
  }
  if (result.code !== 0) throw new ApiError("runner_error", `${action} exited ${result.code}`, { output: result.output.slice(-2000) });
  return { action, input: rel, output: outRel, log: result.output.slice(-2000) };
}

// --------------------------------------------------------------- Poly Haven
const PH_API_HOSTS = new Set(["api.polyhaven.com"]);
export function polyhavenDownloadHostAllowed(host: string): boolean {
  const h = host.toLowerCase();
  return h === "dl.polyhaven.org" || h === "polyhaven.com" || h.endsWith(".polyhaven.com") || h.endsWith(".polyhaven.org");
}
export function assertPolyhavenUrl(raw: string, kind: "api" | "download"): URL {
  const url = parseGuardedUrl(raw);
  if (url.protocol !== "https:") throw new ApiError("ssrf_blocked", "Poly Haven URLs must be https", { reason: "scheme" });
  const host = url.hostname.toLowerCase();
  const ok = kind === "api" ? PH_API_HOSTS.has(host) : polyhavenDownloadHostAllowed(host);
  if (!ok) throw new ApiError("ssrf_blocked", `host not on Poly Haven allowlist: ${host}`, { reason: "allowlist" });
  return url;
}
/** MapSynth reference-scan suffix mapping. */
export function mapsynthScanName(assetId: string, mapKey: string, ext: string): string | null {
  const k = mapKey.toLowerCase();
  if (/(nor_dx|normal_dx)/.test(k)) return null; // DirectX normals must not be mislabeled OpenGL
  const suffix = /(^|_)(diff|diffuse|albedo|basecolor)/.test(k) ? "_diff"
    : /(nor_gl|normal_gl|normal)/.test(k) ? "_nor_gl"
    : /rough/.test(k) ? "_rough"
    : /(disp|displacement|height)/.test(k) ? "_disp" : null;
  if (!suffix) return null;
  const cleanExt = ext.toLowerCase().replace(/[^.a-z0-9]/g, "");
  const variant = (k.match(/(\d+k|\d+x\d+)/)?.[1] ?? "").replace(/[^a-z0-9x]/g, "");
  return `${assetId.replace(/[^a-z0-9_-]/gi, "_")}${variant ? `_${variant}` : ""}${suffix}${cleanExt.startsWith(".") ? cleanExt : `.${cleanExt}`}`;
}

interface CacheEntry { body: Uint8Array; contentType: string | null; expires: number }
export class PolyhavenClient {
  private cache = new Map<string, CacheEntry>();
  private lastCall = 0;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private fetchImpl: typeof fetchGuarded = fetchGuarded,
    private now: () => number = Date.now, private minGapMs = 250) {}
  async getJson(url: string): Promise<unknown> {
    assertPolyhavenUrl(url, "api");
    const hit = this.cache.get(url);
    if (hit && hit.expires > this.now()) {
      try { return JSON.parse(new TextDecoder().decode(hit.body)); }
      catch { this.cache.delete(url); }
    }
    const turn = this.chain.then(async () => {
      const wait = this.lastCall + this.minGapMs - this.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.lastCall = this.now();
    });
    this.chain = turn.catch(() => undefined);
    await turn;
    const res = await this.fetchImpl(url, { timeoutMs: 15_000, maxBytes: 8 * 1024 * 1024,
      allowedContentTypes: ["application/json"], userAgent: process.env.POLYHAVEN_USER_AGENT?.trim() || POLYHAVEN_UA,
      validateHop: (u) => assertPolyhavenUrl(u.toString(), "api") });
    if (this.cache.size >= 20) this.cache.delete(this.cache.keys().next().value as string);
    this.cache.set(url, { body: res.body, contentType: res.contentType, expires: this.now() + 5 * 60_000 });
    try { return JSON.parse(new TextDecoder().decode(res.body)); }
    catch { throw new ApiError("bad_request", "Poly Haven API returned non-JSON"); }
  }
  async search(q: string, type: string): Promise<unknown> {
    const t = ["hdris", "textures", "models", "all"].includes(type) ? type : "all";
    const url = q.trim()
      ? `https://api.polyhaven.com/search?q=${encodeURIComponent(q.trim())}&t=${t}`
      : `https://api.polyhaven.com/assets?t=${t}`;
    return this.getJson(url);
  }
  async files(id: string): Promise<unknown> {
    if (!/^[a-z0-9_-]+$/i.test(id)) throw new ApiError("validation_failed", "invalid asset id");
    return this.getJson(`https://api.polyhaven.com/files/${encodeURIComponent(id)}`);
  }
  async download(url: string, maxBytes = 256 * 1024 * 1024): Promise<Uint8Array> {
    assertPolyhavenUrl(url, "download");
    const res = await this.fetchImpl(url, { timeoutMs: 120_000, maxBytes,
      userAgent: process.env.POLYHAVEN_USER_AGENT?.trim() || POLYHAVEN_UA,
      validateHop: (u) => assertPolyhavenUrl(u.toString(), "download") });
    return res.body;
  }
}

// --------------------------------------------------------------- AI Workers
export type Driver = "generic" | "gradio" | "runpod" | "mock";
export interface AiJob {
  id: string; model_id: string; driver: Driver; state: "queued" | "running" | "done" | "failed" | "cancelled";
  log: string[]; result: unknown; created_at: string; mock: boolean;
}
export function validateEndpointUrl(raw: string): URL {
  const url = parseGuardedUrl(raw);
  if (url.protocol !== "https:") throw new ApiError("ssrf_blocked", "AI Worker endpoints must be https", { reason: "scheme" });
  return url;
}
export function driverPayload(driver: Driver, modelId: string, input: unknown): unknown {
  if (driver === "runpod") return { input: { model: modelId, ...(typeof input === "object" && input ? input : { input }) } };
  if (driver === "gradio") return { data: [input] };
  return { model: modelId, input };
}
const SECRET_ENV_RE = /^[A-Z][A-Z0-9_]{2,63}$/;
/** Secret -> allowed endpoint host suffixes. A secret is NEVER sent to a
 * caller-chosen host outside its binding (review fix: exfiltration primitive). */
export const SECRET_HOST_BINDINGS: Record<string, string[]> = {
  RUNPOD_API_KEY: [".runpod.ai", "api.runpod.ai"],
  HF_TOKEN: [".huggingface.co", "huggingface.co", ".hf.space"],
  REPLICATE_API_TOKEN: ["api.replicate.com"],
  AI_WORKER_API_KEY: [], // intentionally unbound: rejected until a binding is added in code
  ATLAS_API_KEY: ["api.atlas.worldlabs.ai"], // CNF-027: Jerry's Atlas key may only ever go to Atlas
};
export function assertSecretHostBinding(secretEnv: string, url: URL): void {
  const suffixes = SECRET_HOST_BINDINGS[secretEnv];
  if (!suffixes || suffixes.length === 0)
    throw new ApiError("validation_failed",
      `secret ${secretEnv} has no endpoint host binding; refusing to send it anywhere. Add a binding in SECRET_HOST_BINDINGS.`);
  const host = url.hostname.toLowerCase();
  if (!suffixes.some((sfx) => host === sfx.replace(/^\./, "") || host.endsWith(sfx.startsWith(".") ? sfx : `.${sfx}`) || host === sfx))
    throw new ApiError("validation_failed", `secret ${secretEnv} may only be sent to ${suffixes.join(", ")}, not ${host}`);
}
function redactSecret(value: unknown, secret: string | null): unknown {
  if (!secret) return value;
  const text = JSON.stringify(value);
  return text.includes(secret) ? JSON.parse(text.split(secret).join("[redacted]")) : value;
}
export class AiWorkers {
  jobs = new Map<string, AiJob>();
  private seq = 0;
  private aborts = new Map<string, AbortController>();
  constructor(private secretResolver: (name: string) => string | null,
    private postImpl: (url: string, body: unknown, secret: string | null, signal?: AbortSignal) => Promise<unknown> = postGuardedJson,
    private getImpl: (url: string, secret: string | null, signal?: AbortSignal) => Promise<unknown> = getGuardedJson) {}
  async create(body: { model_id?: string; driver?: string; endpoint_url?: string; secret_env?: string; input?: unknown }): Promise<AiJob> {
    const model = AI_MODELS.find((m) => m.id === body.model_id);
    if (!model) throw new ApiError("validation_failed", `unknown model ${body.model_id}`, { allowed: AI_MODELS.map((m) => m.id) });
    const driver = (body.driver ?? "generic") as Driver;
    if (!["generic", "gradio", "runpod", "mock"].includes(driver))
      throw new ApiError("validation_failed", `unknown driver ${driver}`);
    if (driver === "gradio")
      throw new ApiError("tool_unavailable",
        "Not configured / Bypassed (see CONFLICTS.md#CNF-009): Gradio queue protocol not implemented; use generic/runpod or a Gradio Space's HTTP API via generic driver",
        { conflict: "CNF-009" });
    if (body.secret_env !== undefined && body.secret_env !== "" && !SECRET_ENV_RE.test(body.secret_env))
      throw new ApiError("validation_failed", "secret_env must be an env-var NAME (A-Z, 0-9, _), never the secret value");
    let url: URL | null = null; let secret: string | null = null;
    if (driver !== "mock") {
      if (!body.endpoint_url)
        throw new ApiError("tool_unavailable",
          `Not configured / Bypassed (see CONFLICTS.md#CNF-009): no endpoint_url for ${model.name}`,
          { conflict: "CNF-009" });
      url = validateEndpointUrl(body.endpoint_url);
      await assertHostAllowed(url.hostname.replace(/^\[|\]$/g, ""));
      if (body.secret_env) {
        assertSecretHostBinding(body.secret_env, url);
        secret = this.secretResolver(body.secret_env);
        if (!secret) throw new ApiError("secret_missing", `secret ${body.secret_env} is not set (env or Settings)`, { secret_env: body.secret_env });
      }
    }
    if (this.jobs.size >= 100) {
      for (const [id, j] of this.jobs) if (["done", "failed", "cancelled"].includes(j.state)) this.jobs.delete(id);
    }
    const job: AiJob = { id: `aiw-${++this.seq}`, model_id: model.id, driver, state: "queued",
      log: [`${model.name} (${model.task}) — Remote GPU Required. ${model.license_warning}`],
      result: null, created_at: new Date().toISOString(), mock: driver === "mock" };
    this.jobs.set(job.id, job);
    if (driver === "mock") {
      job.state = "done"; job.log.push("MOCK driver: no remote call was made, no GPU used, nothing spent.");
      job.result = { mock: true, note: "Configure a real endpoint to run this model." };
      return job;
    }
    const controller = new AbortController();
    this.aborts.set(job.id, controller);
    job.state = "running";
    job.log.push(`POST ${url!.origin}${url!.pathname} via ${driver} driver`);
    void this.run(job, url!, body.input ?? {}, secret, controller.signal);
    return job;
  }
  private async run(job: AiJob, url: URL, input: unknown, secret: string | null, signal: AbortSignal): Promise<void> {
    try {
      let result = await this.postImpl(url.toString(), driverPayload(job.driver, job.model_id, input), secret, signal);
      if (job.driver === "runpod") {
        const rec = result as { id?: string; status?: string };
        if (rec?.status === "FAILED" || rec?.status === "CANCELLED") throw new Error(`runpod job ${rec.status}`);
        if (rec?.id && rec.status && rec.status !== "COMPLETED") {
          const statusUrl = url.toString().replace(/\/(run|runsync)(\?.*)?$/, `/status/${encodeURIComponent(rec.id)}`);
          let completed = false;
          for (let i = 0; i < 120; i++) {
            if (signal.aborted) throw new Error("cancelled");
            await new Promise((r) => { const t = setTimeout(r, 5000);
              signal.addEventListener("abort", () => { clearTimeout(t); r(undefined); }, { once: true }); });
            if (signal.aborted) throw new Error("cancelled");
            result = await this.getImpl(statusUrl, secret, signal);
            const st = (result as { status?: string })?.status;
            job.log.push(`runpod status: ${st ?? "unknown"}`);
            if (st === "COMPLETED") { completed = true; break; }
            if (st === "FAILED" || st === "CANCELLED") throw new Error(`runpod job ${st}`);
          }
          if (!completed) throw new Error("runpod polling timed out after 10 minutes; job NOT marked done");
        }
      }
      if (job.state === "cancelled") return;
      job.result = redactSecret(result, secret);
      job.state = "done"; job.log.push("remote endpoint returned a result");
    } catch (e) {
      if (job.state === "cancelled") return;
      job.state = "failed";
      job.log.push(`remote call failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally { this.aborts.delete(job.id); }
  }
  get(id: string): AiJob {
    const job = this.jobs.get(id);
    if (!job) throw new ApiError("job_not_found", `unknown AI worker job ${id}`);
    return job;
  }
  cancel(id: string): AiJob {
    const job = this.get(id);
    if (job.state === "queued" || job.state === "running") {
      job.state = "cancelled";
      this.aborts.get(id)?.abort();
      job.log.push("cancelled; local request aborted. Remote job may still finish/bill — check provider.");
    }
    return job;
  }
}
export async function getGuardedJson(rawUrl: string, secret: string | null, signal?: AbortSignal): Promise<unknown> {
  // Authenticated pinned-IP HTTPS GET (RunPod status polls need the bound secret).
  const url = validateEndpointUrl(rawUrl);
  const addresses = await assertHostAllowed(url.hostname.replace(/^\[|\]$/g, ""));
  const pinned = addresses[0] as string;
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: pinned, family: net.isIPv6(pinned) ? 6 : 4,
      port: url.port === "" ? 443 : Number(url.port),
      path: `${url.pathname}${url.search}`, method: "GET",
      headers: { Host: url.host, Accept: "application/json", "User-Agent": POLYHAVEN_UA,
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
      servername: net.isIP(url.hostname) === 0 ? url.hostname : undefined, timeout: 30_000,
    }, (res) => {
      const chunks: Buffer[] = []; let size = 0;
      res.on("data", (d: Buffer) => { size += d.length; if (size > 16 * 1024 * 1024) { req.destroy(); reject(new ApiError("payload_too_large", "remote response exceeded cap")); } else chunks.push(d); });
      res.on("end", () => {
        if ((res.statusCode ?? 0) < 200 || (res.statusCode ?? 0) >= 300)
          return reject(new ApiError("bad_request", `remote endpoint HTTP ${res.statusCode}`));
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
        catch { reject(new ApiError("bad_request", "remote endpoint did not return JSON")); }
      });
    });
    const deadline = setTimeout(() => { req.destroy(); reject(new ApiError("timeout", "remote call exceeded total deadline")); }, 30_000);
    req.on("close", () => clearTimeout(deadline));
    signal?.addEventListener("abort", () => { req.destroy(); reject(new ApiError("cancelled", "remote call aborted")); }, { once: true });
    req.on("timeout", () => { req.destroy(); reject(new ApiError("timeout", "remote call timed out")); });
    req.on("error", (e) => reject(new ApiError("bad_request", `remote call failed: ${e.message}`)));
    req.end();
  });
}
/** SSRF-guarded HTTPS POST: pinned IP, no redirects, timeout, byte cap. */
export async function postGuardedJson(rawUrl: string, body: unknown, secret: string | null, signal?: AbortSignal): Promise<unknown> {
  const url = validateEndpointUrl(rawUrl);
  const addresses = await assertHostAllowed(url.hostname.replace(/^\[|\]$/g, ""));
  const pinned = addresses[0] as string;
  const payload = Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: pinned, family: net.isIPv6(pinned) ? 6 : 4,
      port: url.port === "" ? 443 : Number(url.port),
      path: `${url.pathname}${url.search}`, method: "POST",
      headers: { Host: url.host, "Content-Type": "application/json", "Content-Length": payload.length,
        "User-Agent": POLYHAVEN_UA, ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
      servername: net.isIP(url.hostname) === 0 ? url.hostname : undefined, timeout: 120_000,
    }, (res) => {
      const chunks: Buffer[] = []; let size = 0;
      res.on("data", (d: Buffer) => { size += d.length; if (size > 16 * 1024 * 1024) { req.destroy(); reject(new ApiError("payload_too_large", "remote response exceeded cap")); } else chunks.push(d); });
      res.on("end", () => {
        if ((res.statusCode ?? 0) < 200 || (res.statusCode ?? 0) >= 300)
          return reject(new ApiError("bad_request", `remote endpoint HTTP ${res.statusCode}`));
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
        catch { reject(new ApiError("bad_request", "remote endpoint did not return JSON")); }
      });
    });
    const deadline = setTimeout(() => { req.destroy(); reject(new ApiError("timeout", "remote call exceeded total deadline")); }, 120_000);
    req.on("close", () => clearTimeout(deadline));
    signal?.addEventListener("abort", () => { req.destroy(); reject(new ApiError("cancelled", "remote call aborted")); }, { once: true });
    req.on("timeout", () => { req.destroy(); reject(new ApiError("timeout", "remote call timed out")); });
    req.on("error", (e) => reject(new ApiError("bad_request", `remote call failed: ${e.message}`)));
    req.end(payload);
  });
}
const RESULT_EXTS = new Set([".glb", ".gltf", ".obj", ".stl", ".ply", ".spz", ".splat", ".ksplat", ".sog", ".rad", ".png", ".jpg", ".jpeg", ".webp", ".exr", ".hdr", ".bvh", ".json", ".zip"]);
export function resultUrls(result: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string" && /^https:\/\//.test(v)) out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(result); return out;
}
export async function downloadResult(deps: { roots: RootsStore; protectedSet: ProtectedSet },
  body: { url?: string; root_id?: string; rel?: string }, job?: AiJob) {
  const url = validateEndpointUrl(body.url ?? "");
  if (!job || !resultUrls(job.result).includes(url.toString()))
    throw new ApiError("validation_failed", "result URL is not part of this job's result; refusing generic fetch-to-disk");
  const ext = path.extname(url.pathname).toLowerCase();
  if (!RESULT_EXTS.has(ext)) throw new ApiError("validation_failed", `result extension not allowed: ${ext || "(none)"}`);
  const root = deps.roots.require(body.root_id ?? "");
  const rel = body.rel ?? path.basename(url.pathname);
  if (path.extname(rel).toLowerCase() !== ext) throw new ApiError("validation_failed", "rel extension must match result extension");
  const target = await resolveInRoot(deps.roots.toRef(root), rel, { mode: "write", protectedSet: deps.protectedSet });
  if (target.exists) throw new ApiError("conflict", `output already exists: ${rel}`);
  const res = await fetchGuarded(url.toString(), { timeoutMs: 120_000, maxBytes: 512 * 1024 * 1024,
    validateHop: (u) => { validateEndpointUrl(u.toString()); } });
  await mkdir(path.dirname(target.path), { recursive: true });
  await writeFile(target.path, res.body, { flag: "wx" });
  return { root_id: root.id, rel, bytes: res.body.byteLength };
}

// ------------------------------------------------------------------ registry
export async function duplicateSkills(projectRoot: string): Promise<Array<{ name: string; dirs: string[] }>> {
  const dirs: Array<[string, string]> = [
    ["project .agents/skills", path.join(projectRoot, ".agents", "skills")],
    ["project .opencode/skills", path.join(projectRoot, ".opencode", "skills")],
    ["project .claude/skills", path.join(projectRoot, ".claude", "skills")],
    ["~/.claude/skills", path.join(os.homedir(), ".claude", "skills")],
    ["~/.config/opencode/skills", path.join(os.homedir(), ".config", "opencode", "skills")],
  ];
  const seen = new Map<string, string[]>();
  for (const [label, dir] of dirs) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) if (entry.isDirectory()) seen.set(entry.name, [...(seen.get(entry.name) ?? []), label]);
  }
  return [...seen.entries()].filter(([, d]) => d.length > 1).map(([name, d]) => ({ name, dirs: d }));
}
export function registryExportPreview(opts: { disabled?: boolean; protocol?: string; permission?: string; blender_mcp?: string }) {
  const protocol = opts.protocol ?? "auto";
  if (!["auto", "legacy", "2026-07-28"].includes(protocol))
    throw new ApiError("validation_failed", `unknown protocol ${protocol}`);
  const permission = opts.permission ?? "ask";
  if (!["allow", "ask", "deny"].includes(permission))
    throw new ApiError("validation_failed", `unknown permission ${permission}`);
  const pick = opts.blender_mcp === "mcp-for-blender" ? "mcp-for-blender" : "rust-blender-mcp";
  const command = pick === "rust-blender-mcp"
    ? ["npx", "-y", "@el4cteo/rust-blender-mcp", "--exec", "off"]
    : ["uvx", "blender-mcp"];
  // Shape matches server/src/features/mcp.ts buildExportDocument/mergeJsonc.
  const document = {
    mcp: { servers: { [pick]: { type: "local", command, disabled: true, protocol } } },
    permissions: [{ action: "skill", resource: "*", effect: permission }],
    skills: [".agents/skills"],
  };
  const diff = JSON.stringify(document, null, 2).split("\n").map((l) => `+ ${l}`).join("\n");
  return { document, diff, note: `Diff preview only (disabled:true forced; exactly one Blender MCP: ${pick}). Global opencode.jsonc is never written silently; use the existing MCP export apply flow with acknowledgement.` };
}
