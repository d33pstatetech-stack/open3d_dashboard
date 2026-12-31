/**
 * Frozen contract types shared by `server/` and `web/`.
 *
 * Rules (specs/01-architecture.md §4):
 *  - types and frozen enum data only: no runtime logic, no dependencies, no I/O;
 *  - authored by the orchestrator; a builder that needs a change must report it
 *    instead of editing this file;
 *  - everything here mirrors specs/01-architecture.md and
 *    docs/geomeshy-capabilities.json (`[CAP]`).
 */

// ---------------------------------------------------------------------------
// Identifiers and time
// ---------------------------------------------------------------------------

export type IdPrefix = "job" | "root" | "img" | "ses" | "srv" | "skl" | "tle" | "req";

/** ISO-8601 UTC instant, e.g. `2026-12-26T12:00:00.000Z`. */
export type IsoUtc = string;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export const ERROR_CODES = [
  "bad_request",
  "validation_failed",
  "unknown_command",
  "unknown_parameter",
  "invalid_value",
  "missing_positional",
  "too_many_positionals",
  "not_found",
  "conflict",
  "no_writable_root",
  "root_not_writable",
  "protected_path",
  "path_outside_root",
  "symlink_escape",
  "root_not_found",
  "unsupported_media_type",
  "payload_too_large",
  "tool_unavailable",
  "tool_disabled",
  "invalid_capabilities",
  "job_not_found",
  "job_terminal",
  "timeout",
  "cancelled",
  "spawn_failed",
  "runner_error",
  "ssrf_blocked",
  "untrusted_script_confirmation_required",
  "secret_missing",
  "llm_unconfigured",
  "system1_unconfigured",
  "export_blocked",
  "internal_error",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    details: Record<string, unknown>;
    request_id: string;
  };
}

export interface ListResponse<T> {
  items: T[];
  next_cursor: string | null;
}

// ---------------------------------------------------------------------------
// Capabilities (`docs/geomeshy-capabilities.json`, served read-only)
// ---------------------------------------------------------------------------

export type Tier = "fast" | "balanced" | "advanced";

export const TIER_RANK: Record<Tier, number> = { fast: 0, balanced: 1, advanced: 2 };

export interface Tooltip {
  short_definition: string;
  cad_jargon_explanation: string;
  impact_when_increased: string;
  impact_when_decreased: string;
  tradeoffs_or_notes: string;
}

export type TooltipQuality = "curated" | "doc-mined" | "registration-derived";

export type ParameterKind = "value" | "switch";

export type ParameterType =
  | "path"
  | "size"
  | "integer"
  | "number"
  | "boolean"
  | "string"
  | "enum"
  | "enum-or-pair"
  | "csv-enum"
  | "vec2"
  | "vec3"
  | "range-spec"
  | "function"
  | "map"
  | "list<string>"
  | "unknown (GeoMeshy does not print option types)";

/** One adjustable parameter. All twelve required fields are always present. */
export interface CapabilityParameter {
  id: string;
  command: string;
  flag_or_var: string;
  kind?: ParameterKind;
  repeatable?: boolean;
  type: string;
  default: string;
  allowed_values_or_range: string;
  required: boolean;
  category: string;
  accepts_image_input: boolean;
  source_md_files: string[];
  source_code?: string;
  mode_tier: Tier;
  tooltip: Tooltip;
  tooltip_quality?: TooltipQuality;
  /** Present on script-API entries. */
  options?: string[];
  notes?: string[];
  examples?: string[];
  purpose?: string;
}

export interface CommandPositionals {
  min: number;
  max: number | null;
  kind: string;
}

export interface CapabilityCommand {
  id: string;
  command: string;
  title: string;
  summary: string;
  positionals: CommandPositionals;
  mode_tier: Tier;
  accepts_image_input: boolean;
  image_input_note: string | null;
  outputs: string[];
  notes: string[];
  source_code: string;
  parameters: CapabilityParameter[];
}

export interface GlossaryEntry {
  id: string;
  term: string;
  aliases: string[];
  short_definition: string;
  plain_english: string;
  notes: string;
}

export interface CapabilitiesTool {
  id: string;
  name: string;
  binary: string;
  summary: string;
  invocation: string;
  core_accepts_image_input: false;
  image_boundary_note: string;
}

export interface CapabilitiesTiers {
  fast: { description: string; commands: string[]; parameters: string[] };
  balanced: { description: string; commands: string[]; parameters: string[] };
  advanced: { description: string; commands: string[]; parameter_count: number };
}

export interface CapabilitiesDocument {
  schema_version: string;
  generated_by: string;
  generated_from: Record<string, unknown>;
  tool: CapabilitiesTool;
  tiers: CapabilitiesTiers;
  commands: CapabilityCommand[];
  environment: CapabilityParameter[];
  model: {
    required_functions: CapabilityParameter[];
    optional_functions: CapabilityParameter[];
    constants: CapabilityParameter[];
    metadata_read_rule: string;
    import_rule: string;
    vary_rule: string;
  };
  geo_language: Record<string, unknown>;
  script_api: {
    preamble: string[];
    category_count: number;
    function_count: number;
    option_count: number;
    categories: Array<{
      id: string;
      purpose: string;
      docs: string;
      examples: string[];
      source: string;
      function_count: number;
      functions: string[];
    }>;
    note: string;
    functions: CapabilityParameter[];
    options: CapabilityParameter[];
  };
  glossary: GlossaryEntry[];
  gltf_html_safety: { geomeshy_html_viewer: string };
  limits: Record<string, string | number>;
  help_text_sha_hint: number;
}

/** Section names accepted by `GET /api/tools/:toolId/capabilities?sections=`. */
export const CAPABILITY_SECTIONS = [
  "schema_version",
  "generated_by",
  "generated_from",
  "tool",
  "tiers",
  "commands",
  "environment",
  "model",
  "geo_language",
  "script_api",
  "glossary",
  "gltf_html_safety",
  "limits",
  "help_text_sha_hint",
] as const;

export type CapabilitySection = (typeof CAPABILITY_SECTIONS)[number];

/** Counts the backend asserts at startup and QA asserts in tests (specs/01 §7.2). */
export const CAPABILITY_COUNTS = {
  commands: 18,
  cliParameters: 100,
  cliParametersFast: 15,
  cliParametersBalanced: 44,
  cliParametersAdvanced: 41,
  environment: 1,
  modelConstants: 9,
  modelFunctions: 7,
  scriptFunctions: 403,
  scriptOptions: 1723,
  glossaryTerms: 56,
  parameterLikeObjects: 2243,
  advancedParameterCount: 2167,
} as const;

export const MAPSYNTH_CAPABILITY_COUNTS = {
  commands: 9,
  cliParameters: 43,
  cliParametersFast: 7,
  cliParametersBalanced: 16,
  cliParametersAdvanced: 20,
  libraryItems: 10,
  glossaryTerms: 20,
  presets: 120,
  advancedParameterCount: 43,
  parameterLikeObjects: 53,
} as const;

// ---------------------------------------------------------------------------
// Tool adapters
// ---------------------------------------------------------------------------

export type AdapterState = "ready" | "degraded" | "unavailable" | "disabled";

/**
 * File kinds used by listings, artifacts and preview descriptors.
 * One vocabulary (review finding SP-23); `.jpg`/`.webp` map to `image`.
 */
export type FileKind =
  | "mesh"
  | "splat"
  | "image"
  | "gif"
  | "html"
  | "json"
  | "script"
  | "text"
  | "log"
  | "dir"
  | "other"
  | "unsupported";

/** Previewer families the UI can actually render. */
export type PreviewKind = "glb" | "obj" | "stl" | "ply" | "spz" | "splat" | "ksplat" | "sog" | "rad" | "png" | "gif" | "html" | "json" | "geo" | "rhai";

export interface OutputRoot {
  path: string;
  writable: boolean;
  label?: string;
}

export interface SetupState {
  id: string;
  ok: boolean;
  severity: "info" | "warn" | "error";
  message: string;
  remedy: string;
  docsRef?: string;
}

export interface ImageRouteSpec {
  id: "A" | "B" | "C";
  label: string;
  description: string;
  availability:
    | { kind: "env"; vars: string[] }
    | { kind: "probe"; argv: string[]; expectExitCodes: number[] }
    | { kind: "always"; available: false };
  available: boolean;
  reason: string;
  requirements: string[];
  run?: { pipeline: "neural-lab" | "sf3d-cpu"; argvTemplate: string[]; timeoutMs: number };
}

export interface ToolAdapter {
  id: string;
  displayName: string;
  summary?: string;
  capabilities:
    | { kind: "file"; path: string }
    | { kind: "url"; url: string; sha256?: string }
    | { kind: "inline"; json: unknown }
    | null;
  binary: { name?: string; path?: string; argsPrefix?: string[]; versionArgv?: string[] };
  health: { argv: string[]; expectExitCodes: number[]; timeoutMs: number; versionRegex?: string };
  outputRoots: OutputRoot[];
  preview: PreviewKind[];
  imageRoutes: ImageRouteSpec[];
  mcp: McpServerEntry | null;
  timeouts: Record<string, number>;
  env: { passThrough: string[]; inject?: Record<string, string> };
  setupStates: SetupState[];
  state: AdapterState;
  /** Present on GET responses. */
  resolvedBinary?: string | null;
  lastHealth?: HealthResult | null;
  enabled?: boolean;
}

export interface HealthResult {
  ok: boolean;
  exitCode: number | null;
  version: string | null;
  durationMs: number;
  checkedAt: IsoUtc;
  message?: string;
}

// ---------------------------------------------------------------------------
// Jobs and SSE
// ---------------------------------------------------------------------------

export const JOB_STATES = [
  "queued",
  "starting",
  "running",
  "cancelling",
  "succeeded",
  "failed",
  "cancelled",
  "timed_out",
  "interrupted",
] as const;

export type JobState = (typeof JOB_STATES)[number];

export const TERMINAL_JOB_STATES: readonly JobState[] = [
  "succeeded",
  "failed",
  "cancelled",
  "timed_out",
  "interrupted",
];

export type FailureKind =
  | "check_failed"
  | "model_error"
  | "usage_error"
  | "spawn_failed"
  | "timeout"
  | "cancelled"
  | "interrupted"
  | "unknown";

/** Where a file came from; drives the untrusted-script confirmation (specs/07 §4). */
export type FileOrigin = "app-written" | "uploaded" | "llm-drafted" | "pre-existing" | null;

/** A job positional: a file, a directory, free text or a fixed choice token. */
export interface JobPositional {
  kind: "file" | "dir" | "text" | "choice";
  root_id?: string;
  rel?: string;
  value?: string;
}

export interface Job {
  id: string;
  tool_id: string;
  command: string;
  argv: string[];
  cwd: string;
  state: JobState;
  failure_kind?: FailureKind | null;
  exit_code: number | null;
  signal: string | null;
  pid: number | null;
  positionals: JobPositional[];
  params: Record<string, unknown>;
  out: string | null;
  out_was_defaulted: boolean;
  stdout_bytes: number;
  stderr_bytes: number;
  artifacts: JobArtifact[];
  warnings: string[];
  confirmed_untrusted: boolean;
  origin: FileOrigin;
  created_at: IsoUtc;
  started_at: IsoUtc | null;
  ended_at: IsoUtc | null;
  duration_ms: number | null;
  timeout_ms: number;
  truncated: { stdout: boolean; stderr: boolean };
}

export const JOB_SSE_EVENTS = [
  "snapshot",
  "state",
  "stdout",
  "stderr",
  "artifact",
  "exit",
  "error",
  "done",
  "ping",
] as const;

export type JobSseEvent = (typeof JOB_SSE_EVENTS)[number];

export interface JobStatePayload {
  state: JobState;
  failure_kind: FailureKind | null;
  exit_code: number | null;
  signal: string | null;
  started_at: IsoUtc | null;
  ended_at: IsoUtc | null;
  duration_ms: number | null;
}

export interface JobLogLine {
  seq: number;
  stream: "stdout" | "stderr";
  t_ms: number;
  line: string;
  truncated: boolean;
}

export interface JobArtifact {
  path: string;
  root_id: string;
  rel: string;
  kind: PreviewKind | "other";
  bytes: number;
  mtime: IsoUtc;
  sha256: string;
}

export interface JobExitPayload {
  code: number | null;
  signal: string | null;
  duration_ms: number;
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export interface FileRoot {
  root_id: string;
  path: string;
  realpath: string;
  label: string;
  writable: boolean;
  tool_id: string | null;
  added_at: IsoUtc;
  protected?: boolean;
  exists: boolean;
}

export interface FileEntry {
  root_id: string;
  rel: string;
  path: string;
  name: string;
  kind: FileKind;
  sha256: string | null;
  previewable: boolean;
  preview_kind: PreviewKind | null;
  writable: boolean;
  bytes: number;
  mtime: IsoUtc;
  ext: string;
  tool_id: string | null;
  job_id?: string | null;
  symlink?: boolean;
  link_target?: string | null;
  meta_error?: string | null;
}

export interface PreviewDescriptor {
  kind: FileKind;
  preview_kind: PreviewKind | null;
  path: string;
  rel: string;
  root_id: string;
  bytes: number;
  url: string;
  mime: string;
  warnings: string[];
  meta: Record<string, unknown> | null;
  /** Only for meshes; the server never parses geometry itself. */
  hint?: { triangles?: number; size_m?: { width: number; height: number; depth: number } } | null;
  /** Only for HTML: which sandbox mode applies. */
  sandbox?: { mode: "sandboxed-cdn-warning"; cdnWarning: string } | null;
  /** Only for .json reports. */
  report?: ReportSummary | null;
  /** Only for .geo/.rhai. */
  script?: { language: "geo" | "rhai"; untrustedWarning: string } | null;
  /** Baseline/candidate pairs that can be compared side by side. */
  compare_candidates?: Array<{ path: string; rel: string; root_id: string; label: string }>;
}

export interface ReportSummary {
  kind: "build-report" | "bake-report" | "uv-report" | "compare-report" | "unknown-json";
  checks: Array<{ key: string; value: unknown; range: [number, number] | null; ok: boolean }>;
  metrics: Record<string, unknown>;
  warnings: string[];
  errors: string[];
  raw: unknown;
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

export interface ImageRef {
  id: string;
  source: "upload" | "fetch";
  path: string;
  original_name?: string;
  url?: string;
  bytes: number;
  content_type: string;
  width: number | null;
  height: number | null;
  sha256: string;
  created_at: IsoUtc;
}

// ---------------------------------------------------------------------------
// LLM harness
// ---------------------------------------------------------------------------

export type LlmProviderKind = "none" | "openai-compatible" | "openrouter" | "anthropic" | "llama-cpp";

export interface LlmConfig {
  provider: LlmProviderKind;
  base_url: string;
  model: string;
  configured: boolean;
  has_key: boolean;
  key_source: "env" | "secret-file" | "none";
  timeout_ms?: number;
  max_tokens?: number;
  temperature?: number;
}

export interface DraftRequest {
  tool_id: string;
  description: string;
  kind: "geo" | "rhai";
  style?: string;
  tier?: Tier;
  /** Route B visual references (image ids). */
  references?: string[];
  hints?: string[];
}

export interface DraftResult {
  file_name: string;
  language: "geo" | "rhai";
  content: string;
  notes: string[];
  /** Set when the model produced something the guard rejected. */
  rejected_reason?: string | null;
}

// ---------------------------------------------------------------------------
// System 1 decision adapter
// ---------------------------------------------------------------------------

export type System1ProviderKind =
  | "heuristic"
  | "typesafe-jev"
  | "span-02"
  | "cloudflare-clef"
  | "gemini-decision-2"
  | "local-encoder";

export interface System1Choice {
  id: string;
  label: string;
  score: number;
}

export interface System1Decision {
  provider: System1ProviderKind;
  verdict: "yes" | "no" | "choice";
  probability: number;
  score: number;
  choices: System1Choice[];
  reason: string;
  confidence: number;
  verified_contract: boolean;
  evaluated_at: IsoUtc;
}

export interface ParamSuggestion {
  param_id: string;
  value: unknown;
  confidence: number;
  reason: string;
}

// ---------------------------------------------------------------------------
// MCP registry and OpenCode V2 export
// ---------------------------------------------------------------------------

export type McpProtocol = "auto" | "legacy" | "2026-07-28";

export interface McpTimeout {
  startup?: number;
  catalog?: number;
  execution?: number;
}

export interface McpServerEntry {
  id: string;
  name: string;
  type: "local" | "remote";
  /** local only */
  command?: string[];
  cwd?: string;
  environment?: Record<string, string>;
  /** remote only */
  url?: string;
  headers?: Record<string, string>;
  oauth?: boolean | Record<string, unknown>;
  /** Remote only: names a top-level identities[] entry in OpenCode. */
  identity?: string;
  disabled: boolean;
  codemode?: boolean;
  protocol?: McpProtocol;
  pool?: boolean;
  timeout?: McpTimeout;
  builtin?: boolean;
  placeholder?: boolean;
  notes?: string[];
  last_test?: HealthResult | null;
  /** Registry-internal: imported from an existing OpenCode target, never exported. */
  foreign?: boolean;
}

export interface Skill {
  skill_id: string;
  name: string;
  description: string;
  location: string;
  source: "path" | "url";
  tags: string[];
  enabled: boolean;
  /** Registry-internal: imported from an existing OpenCode target. */
  foreign?: boolean;
}

export interface ToolEntry {
  tool_entry_id: string;
  name: string;
  description: string;
  kind: string;
  action: string;
  resource_pattern: string;
  enabled: boolean;
}

export type PermissionEffect = "allow" | "ask" | "deny";

export interface PermissionRule {
  action: string;
  resource: string;
  effect: PermissionEffect;
  /** Registry-internal: imported from an existing OpenCode target. */
  foreign?: boolean;
}

export type ExportTargetKind = "project" | "global";

export interface ExportTarget {
  kind: ExportTargetKind;
  path: string;
  exists: boolean;
  writable: boolean;
  blocked: boolean;
  block_reason: string | null;
}

export interface ExportDiff {
  target: ExportTarget;
  before_jsonc: string;
  after_jsonc: string;
  diff: string;
  warnings: string[];
  blocked: boolean;
  block_reason: string | null;
  requires_confirmation: boolean;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export interface AppSettings {
  host: string;
  port: number;
  max_jobs: number;
  upload_max_bytes: number;
  theme: "dark";
  telemetry: false;
}

// ---------------------------------------------------------------------------
// Endpoint inventory (specs/01 §8) — data only, used for docs and tests.
// ---------------------------------------------------------------------------

export const ENDPOINTS: ReadonlyArray<{ method: string; path: string }> = [
  { method: "GET", path: "/api/health" },
  { method: "GET", path: "/api/meta" },
  { method: "GET", path: "/api/diagnostics" },
  { method: "POST", path: "/api/diagnostics/run" },

  { method: "GET", path: "/api/tools" },
  { method: "GET", path: "/api/tools/:toolId" },
  { method: "POST", path: "/api/tools" },
  { method: "PATCH", path: "/api/tools/:toolId" },
  { method: "DELETE", path: "/api/tools/:toolId" },
  { method: "POST", path: "/api/tools/:toolId/health" },
  { method: "GET", path: "/api/tools/:toolId/capabilities" },

  { method: "POST", path: "/api/tools/:toolId/argv-preview" },
  { method: "POST", path: "/api/tools/:toolId/jobs" },
  { method: "GET", path: "/api/jobs" },
  { method: "GET", path: "/api/jobs/:jobId" },
  { method: "GET", path: "/api/jobs/:jobId/events" },
  { method: "GET", path: "/api/jobs/:jobId/log" },
  { method: "POST", path: "/api/jobs/:jobId/cancel" },
  { method: "DELETE", path: "/api/jobs/:jobId" },
  { method: "GET", path: "/api/jobs/:jobId/artifacts" },

  { method: "GET", path: "/api/files/roots" },
  { method: "POST", path: "/api/files/roots" },
  { method: "PATCH", path: "/api/files/roots/:rootId" },
  { method: "DELETE", path: "/api/files/roots/:rootId" },
  { method: "GET", path: "/api/files" },
  { method: "GET", path: "/api/files/tree" },
  { method: "GET", path: "/api/files/stat" },
  { method: "GET", path: "/api/files/preview" },
  { method: "GET", path: "/api/files/raw" },
  { method: "GET", path: "/api/files/text" },
  { method: "POST", path: "/api/files/write" },
  { method: "POST", path: "/api/files/mkdir" },
  { method: "POST", path: "/api/files/upload" },
  { method: "DELETE", path: "/api/files/entry" },

  { method: "GET", path: "/api/images/routes" },
  { method: "POST", path: "/api/images/upload" },
  { method: "POST", path: "/api/images/fetch" },
  { method: "GET", path: "/api/images/:imageId" },
  { method: "GET", path: "/api/images/:imageId/raw" },
  { method: "DELETE", path: "/api/images/:imageId" },
  { method: "POST", path: "/api/images/routes/A/run" },

  { method: "GET", path: "/api/llm/config" },
  { method: "PUT", path: "/api/llm/config" },
  { method: "POST", path: "/api/llm/draft" },
  { method: "POST", path: "/api/llm/critique" },
  { method: "POST", path: "/api/llm/diagnose" },
  { method: "POST", path: "/api/llm/sessions" },
  { method: "GET", path: "/api/llm/sessions/:sessionId" },
  { method: "GET", path: "/api/llm/sessions/:sessionId/events" },
  { method: "POST", path: "/api/llm/sessions/:sessionId/cancel" },

  { method: "GET", path: "/api/system1/config" },
  { method: "PUT", path: "/api/system1/config" },
  { method: "POST", path: "/api/system1/decide" },
  { method: "POST", path: "/api/system1/suggest-params" },

  { method: "GET", path: "/api/mcp/servers" },
  { method: "POST", path: "/api/mcp/servers" },
  { method: "PATCH", path: "/api/mcp/servers/:serverId" },
  { method: "DELETE", path: "/api/mcp/servers/:serverId" },
  { method: "POST", path: "/api/mcp/servers/:serverId/test" },
  { method: "GET", path: "/api/mcp/skills" },
  { method: "POST", path: "/api/mcp/skills" },
  { method: "PATCH", path: "/api/mcp/skills/:skillId" },
  { method: "DELETE", path: "/api/mcp/skills/:skillId" },
  { method: "GET", path: "/api/mcp/tools" },
  { method: "POST", path: "/api/mcp/tools" },
  { method: "PATCH", path: "/api/mcp/tools/:toolEntryId" },
  { method: "DELETE", path: "/api/mcp/tools/:toolEntryId" },
  { method: "GET", path: "/api/mcp/permissions" },
  { method: "PUT", path: "/api/mcp/permissions" },
  { method: "POST", path: "/api/mcp/permissions/validate" },
  { method: "GET", path: "/api/mcp/export/targets" },
  { method: "GET", path: "/api/mcp/export/preview" },
  { method: "POST", path: "/api/mcp/export/apply" },

  { method: "GET", path: "/api/settings" },
  { method: "PATCH", path: "/api/settings" },
  { method: "GET", path: "/api/secrets" },
  { method: "PUT", path: "/api/secrets/:name" },
  { method: "DELETE", path: "/api/secrets/:name" },
  { method: "POST", path: "/api/secrets/:name/test" },

  { method: "POST", path: "/api/mcp/servers/:serverId/sessions" },
  { method: "GET", path: "/api/mcp/sessions/:sessionId" },
  { method: "POST", path: "/api/mcp/sessions/:sessionId/call" },
  { method: "POST", path: "/api/mcp/sessions/:sessionId/cancel" },
  { method: "DELETE", path: "/api/mcp/sessions/:sessionId" },
  { method: "GET", path: "/api/mcp/sessions/:sessionId/events" },
];
