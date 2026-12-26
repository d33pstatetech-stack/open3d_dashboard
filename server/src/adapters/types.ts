/** Server-side adapter records and the frozen ToolSummary projection. */
import type {
  AdapterState,
  HealthResult,
  ImageRouteSpec,
  McpServerEntry,
  OutputRoot,
  PreviewKind,
  SetupState,
  ToolAdapter,
} from "../contract.js";

export type ToolManifest = Omit<ToolAdapter, "state" | "resolvedBinary" | "lastHealth" | "enabled">;

export interface BinaryResolution {
  configured: string | null;
  resolvedPath: string | null;
  resolvedFrom: "env" | "config" | "path" | "candidates" | "manifest" | null;
  probed: Array<{ source: string; path: string; exists: boolean }>;
}

export interface StoredAdapter {
  manifest: ToolManifest;
  builtin: boolean;
  enabled: boolean;
  placeholder: boolean;
  lastHealth: HealthResult | null;
  resolution: BinaryResolution | null;
  capabilitiesOk: boolean;
  capabilitiesEtag: string | null;
  capabilitiesSchemaVersion: string | null;
  capabilitiesError: string | null;
  setupStates: SetupState[];
  state: AdapterState;
}

export interface ToolSummaryBinary {
  configured: string | null;
  resolved_path: string | null;
  resolved_from: string | null;
  version: string | null;
  probed: Array<{ source: string; path: string; exists: boolean }>;
}

export interface ToolSummary {
  id: string;
  display_name: string;
  state: AdapterState;
  enabled: boolean;
  builtin: boolean;
  placeholder: boolean;
  summary: string | null;
  binary: ToolSummaryBinary;
  health: { ok: boolean; checked_at: string | null; duration_ms: number | null; detail: string | null; version: string | null };
  capabilities: {
    kind: "file" | "url" | "inline";
    path: string | null;
    url: string | null;
    etag: string | null;
    schema_version: string | null;
  } | null;
  output_roots: Array<{ root_id: string | null; path: string; writable: boolean; label: string | null }>;
  preview: PreviewKind[];
  image_routes: Array<Omit<ImageRouteSpec, "availability"> & { availability: ImageRouteSpec["availability"] }>;
  mcp: { server_id: string; disabled: boolean } | null;
  setup_states: Array<{ id: string; ok: boolean; severity: string; message: string; remedy: string; docs_ref: string | null; docsRef: string | null }>;
  timeouts: Record<string, number>;
  env: { pass_through: string[] };
}

export function setupState(
  id: string,
  ok: boolean,
  severity: "info" | "warning" | "error",
  message: string,
  remedy: string,
  docsRef?: string,
): SetupState {
  return { id, ok, severity, message, remedy, docsRef };
}

export function manifestOutputRoots(manifest: ToolManifest): OutputRoot[] {
  return manifest.outputRoots ?? [];
}

export function mcpEntryOf(manifest: ToolManifest): McpServerEntry | null {
  return manifest.mcp ?? null;
}