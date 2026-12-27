/** Built-in adapters (specs/01-architecture.md section 6.6). */
import type { ImageRouteSpec, PreviewKind } from "../contract.js";
import { CHILD_ENV_ALLOWLIST } from "../security/child.js";
import { timeoutFor } from "../validation/timeouts.js";
import type { ToolManifest } from "./types.js";

export const GEOMESHY_ID = "geomeshy";
export const MAPSYNTH_ID = "mapsynth";
export const BLENDER_MCP_ID = "blender-mcp";

const GEOMESHY_COMMANDS = [
  "build",
  "eval",
  "skin",
  "render",
  "beauty",
  "showcase",
  "run",
  "compare",
  "critic",
  "look",
  "photo",
  "turntable",
  "vary",
  "uv",
  "bake",
  "api",
  "tools",
  "mcp",
];

export const GEOMESHY_PREVIEW: PreviewKind[] = ["glb", "obj", "stl", "png", "gif", "html", "json", "geo", "rhai"];

export const MAPSYNTH_COMMANDS = [
  "gen",
  "ab",
  "preset",
  "cards",
  "oracle",
  "relief3d",
  "fit",
  "marks",
  "list",
];

export const MAPSYNTH_PREVIEW: PreviewKind[] = ["png"];

function geomeshyTimeouts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const command of GEOMESHY_COMMANDS) out[command] = timeoutFor(command).defaultMs;
  return out;
}

/**
 * Image routes A/B/C. Every description states that core GeoMeshy has no
 * image-to-3D path ([VF section 6]).
 *
 * UNVERIFIED: route A's argv template. `experiments/neural-lab` and
 * `experiments/sf3d-cpu` are absent on both hosts and their CLI surface is not in
 * [VF]; the template stays empty, so the route A runner refuses to spawn.
 * Verify: read the experiment entry points on a host that has them installed.
 */
export function geomeshyImageRoutes(): ImageRouteSpec[] {
  return [
    {
      id: "A",
      label: "Experimental Python pipeline (A)",
      description:
        "Experimental Python image-to-3D pipeline (experiments/neural-lab, experiments/sf3d-cpu). Core GeoMeshy has no image-to-3D path.",
      availability: { kind: "env", vars: ["NEURAL_LAB_PYTHON", "SF3D_PYTHON"] },
      available: false,
      reason: "no Python environment configured",
      requirements: [
        "Set NEURAL_LAB_PYTHON or SF3D_PYTHON to a Python interpreter with the pipeline dependencies",
        "Model weights and network access are required by the experiments",
        "Every run requires confirm_untrusted: true",
        "UNVERIFIED: the experiment argv template; the runner stays disabled until it is verified",
      ],
      run: { pipeline: "neural-lab", argvTemplate: [], timeoutMs: 960_000 },
    },
    {
      id: "B",
      label: "LLM visual reference (B)",
      description:
        "An LLM uses the image as a visual reference and drafts .geo/.rhai code. Core GeoMeshy has no image-to-3D path; no image ever reaches a geomeshy argv.",
      availability: { kind: "always", available: false },
      available: false,
      reason: "not implemented in this build: no LLM provider call is wired yet",
      requirements: [
        "An image-capable LLM provider implementation (not included in this build)",
        "Route B only produces code; a build job still has to run it",
      ],
    },
    {
      id: "C",
      label: "Future adapter (C)",
      description:
        "Placeholder for a future image-to-3D adapter. Core GeoMeshy has no image-to-3D path.",
      availability: { kind: "always", available: false },
      available: false,
      reason: "no adapter registered",
      requirements: ["Register an adapter that implements an image-to-3D path"],
    },
  ];
}

export function geomeshyManifest(outputRootPath: string): ToolManifest {
  return {
    id: GEOMESHY_ID,
    displayName: "GeoMeshy",
    summary:
      "Deterministic CPU geometry engine: .geo declarations and .rhai scripts become GLB, OBJ, STL, an HTML viewer, a PNG contact sheet and a JSON report.",
    capabilities: { kind: "file", path: "docs/geomeshy-capabilities.json" },
    binary: { name: "geomeshy", versionArgv: ["--version"] },
    health: {
      argv: ["--version"],
      expectExitCodes: [0],
      timeoutMs: 15_000,
      versionRegex: "^geomeshy \\d+\\.\\d+\\.\\d+",
    },
    outputRoots: [{ path: outputRootPath, writable: true, label: "App outputs" }],
    preview: [...GEOMESHY_PREVIEW],
    imageRoutes: geomeshyImageRoutes(),
    mcp: {
      id: "srv_geomeshy",
      name: "geomeshy",
      type: "local",
      command: ["geomeshy", "mcp", "--workspace", "<workspace root>"],
      cwd: undefined,
      disabled: true,
      codemode: true,
      protocol: "legacy",
      pool: false,
      timeout: { startup: 30_000, catalog: 30_000, execution: 960_000 },
      notes: [
        "Read-only by default: exactly four tools (discover_tools, api_reference, run_status, inspect_revision).",
        "--allow-build adds eight more; without the flag every one of them is refused.",
        "Protocol is 2025-06-18, so protocol is set to legacy to skip OpenCode's 2026-07-28 probe.",
        "The server is not a sandbox: builds run scripts with the server process's permissions.",
        "execution timeout 960000 ms matches GeoMeshy's 900 s model-load limit plus grace.",
      ],
    },
    timeouts: geomeshyTimeouts(),
    env: { passThrough: [...CHILD_ENV_ALLOWLIST] },
    setupStates: [],
  };
}

/**
 * Disabled placeholder (specs/01 section 6.6). Every field is UNVERIFIED until a
 * real Blender MCP bridge exists: Blender is not installed on either host and
 * there is no GPU.
 */
export function blenderMcpManifest(): ToolManifest {
  return {
    id: BLENDER_MCP_ID,
    displayName: "Blender MCP",
    summary: "Disabled placeholder: Blender is not installed on either host and there is no GPU.",
    capabilities: null,
    binary: { name: "blender-mcp" },
    health: { argv: ["--version"], expectExitCodes: [0], timeoutMs: 15_000 },
    outputRoots: [],
    preview: ["glb"],
    imageRoutes: [],
    mcp: {
      id: "srv_blender_mcp",
      name: "blender-mcp",
      type: "local",
      command: ["blender-mcp"],
      disabled: true,
      notes: [
        "Placeholder only. Blender is not installed on either host and there is no GPU.",
        "Every field is UNVERIFIED until a real Blender MCP bridge exists.",
        "Verify: install Blender plus a bridge, point the command at it, enable the entry, then run the server test.",
      ],
    },
    timeouts: {},
    env: {
      passThrough: ["PATH", "HOME", "USERPROFILE", "TMPDIR", "TEMP", "TMP", "LANG", "LC_ALL", "SYSTEMROOT", "COMSPEC"],
    },
    setupStates: [],
  };
}

function mapsynthTimeouts(): Record<string, number> {
  return {
    list: 30000,
    gen: 600000,
    preset: 600000,
    cards: 600000,
    oracle: 600000,
    ab: 900000,
    relief3d: 900000,
    marks: 300000,
    fit: 3600000,
  };
}

export function mapsynthManifest(outputRootPath: string, repoPath: string | null): ToolManifest {
  return {
    id: MAPSYNTH_ID,
    displayName: "MapSynth",
    summary:
      "Procedural material generator: grow bark, rock, ground and masonry PBR maps from math, with A/B comparison against Poly Haven scans.",
    capabilities: { kind: "file", path: "docs/mapsynth-capabilities.json" },
    binary: { name: "mapsynth" },
    health: {
      argv: ["list"],
      expectExitCodes: [0],
      timeoutMs: 15000,
      versionRegex: "^[a-z0-9_]+\\\\s+\\\\S+\\\\s+lum\\\\s+[\\\\d.]+\\\\s+slope\\\\s+[\\\\d.]+\\\\s+tilt\\\\s+[\\\\d.]+",
    },
    outputRoots: [
      { path: outputRootPath, writable: true, label: "MapSynth outputs" },
      ...(repoPath ? [{ path: repoPath, writable: false, label: "MapSynth clone (read-only)" }] : []),
    ],
    preview: [...MAPSYNTH_PREVIEW],
    imageRoutes: [],
    mcp: null,
    timeouts: mapsynthTimeouts(),
    env: { passThrough: ["PATH", "HOME", "USERPROFILE", "LANG", "LC_ALL"] },
    setupStates: [],
  };
}

export { GEOMESHY_COMMANDS };