/**
 * Types the frozen `shared/contract.ts` does not define.
 *
 * `shared/contract.ts` is frozen and must not be edited, so every shape below is local
 * to `web/`. Each one mirrors `specs/01-architecture.md` Â§8 / Â§9; the comment above each
 * group names its source. Where a shape is an assumption rather than a spec sentence, the
 * comment says so â€” those are the contract gaps reported to the orchestrator.
 */
import type {
  AdapterState,
  CapabilityCommand,
  CapabilityParameter,
  GlossaryEntry,
  HealthResult,
  ImageRouteSpec,
  Job,
  JobArtifact,
  JobState,
  McpServerEntry,
  PermissionRule,
  PreviewKind,
  ReportSummary,
  SetupState,
  System1Decision,
  Tier,
} from '@shared/contract';

// --- Â§8.3 JobRequest / argv preview ---------------------------------------------------
// specs/01 Â§8.3 shows positionals as root-relative refs. The request shape for a
// *literal text* positional (an expression, a filter, a sub-command word) is not specified
// anywhere; this client sends `{ text }` for those and `{ root_id, rel }` for file refs.
export interface PathRef {
  root_id: string;
  rel: string;
}

export type PositionalValue = PathRef | { text: string };

export type ParamSource = 'user' | 'default' | 'system1';

export interface ParamSubmission {
  value: unknown;
}

export interface JobRequest {
  command: string;
  positionals: PositionalValue[];
  params: Record<string, ParamSubmission>;
  timeout_ms?: number;
  cwd_root_id?: string | null;
  confirm_untrusted?: boolean;
  origin?: { kind: 'user' | 'llm' | 'system1' | 'route-a'; ref?: string | null };
}

export interface ResolvedPositional extends PathRef {
  path: string;
}

export interface ArgvPreview {
  argv: string[];
  display: string;
  cwd?: string;
  out?: { path: string | null };
  out_was_defaulted?: boolean;
  requires_untrusted_confirmation?: boolean;
  untrusted?: Array<{ root_id: string | null; rel: string | null; origin: string }>;
  warnings: string[];
  resolved: {
    positionals: ResolvedPositional[];
    out: { path: string | null; kind: 'dir' | 'file' | 'none' };
    params: Record<string, { value: unknown; source: ParamSource | string }>;
  };
  rejected?: { code: string; message: string; details?: Record<string, unknown> } | null;
}

export interface ValidationViolation {
  param_id?: string;
  code: string;
  message: string;
  [key: string]: unknown;
}

// --- Â§7 capabilities serving ----------------------------------------------------------
export interface CapabilitiesMeta {
  schema_version?: string;
  etag?: string;
  omitted?: string[];
  [key: string]: unknown;
}

export type CapabilitiesSectionResponse = Partial<Record<string, unknown>> & { meta?: CapabilitiesMeta };

// --- Â§8.1 meta / diagnostics ----------------------------------------------------------
export interface HealthResponse {
  ok: boolean;
  app_version?: string;
  uptime_ms?: number;
  tools?: Array<{ id: string; state: AdapterState }>;
}

export interface MetaResponse {
  app_version?: string;
  api_version?: string;
  platform?: { os?: string; node?: string };
  capabilities?: { tool_id?: string; schema_version?: string; etag?: string; sha256?: string; bytes?: number };
  token_required?: boolean;
  [key: string]: unknown;
}

export interface DiagnosticsItem {
  id: string;
  ok: boolean;
  severity: 'error' | 'warn' | 'info' | 'warning';
  message: string;
  remedy?: string;
  docs_ref?: string;
  [key: string]: unknown;
}

export interface DiagnosticsResponse {
  checked_at?: string;
  items: DiagnosticsItem[];
}

// --- Â§8.2 tools -----------------------------------------------------------------------
/**
 * Normalized tool summary. The frozen contract models `GET /api/tools` items as
 * `ToolAdapter` (camelCase) while specs/01 Â§8.2 shows a snake_case `ToolSummary`; the
 * client accepts both and normalizes into this view.
 */
export interface ToolView {
  id: string;
  displayName: string;
  summary?: string;
  state: AdapterState;
  enabled: boolean;
  binary: {
    configured?: string;
    resolvedPath: string | null;
    resolvedFrom?: string;
    version: string | null;
    argsPrefix?: string[];
  };
  health: (HealthResult & { detail?: string }) | null;
  capabilities: { kind?: string; path?: string; url?: string; etag?: string; schemaVersion?: string } | null;
  outputRoots: Array<{ rootId?: string; path: string; writable: boolean; label?: string }>;
  preview: PreviewKind[];
  imageRoutes: ImageRouteSpec[];
  mcp: { serverId?: string; disabled?: boolean } | null;
  timeouts: Record<string, number>;
  setupStates: SetupState[];
  hasCapabilities: boolean;
  raw: unknown;
}

export interface ToolHealthResponse {
  tool_id: string;
  ok: boolean;
  checked_at: string;
  duration_ms: number;
  exit_code: number | null;
  stdout?: string;
  stderr?: string;
  version?: string | null;
  detail?: string;
}

// --- Â§8.4 files -----------------------------------------------------------------------
export interface RootView {
  id: string;
  toolId: string | null;
  path: string;
  realpath: string | null;
  label: string;
  writable: boolean;
  exists: boolean;
  addedAt: string | null;
  protected: boolean;
  raw: unknown;
}

export interface FileView {
  rootId: string;
  toolId: string | null;
  rel: string;
  path: string;
  name: string;
  isDir: boolean;
  kind: string;
  bytes: number;
  mtime: string | null;
  ext: string;
  previewKind: PreviewKind | null;
  previewable: boolean;
  writable: boolean;
  jobId: string | null;
  metaError: string | null;
  raw: unknown;
}

export interface PreviewWarning {
  code?: string;
  message: string;
}

/**
 * Normalized preview descriptor. specs/03 Â§4 says the descriptor is the only source of the
 * preview URL, warnings and parsed meta, but the frozen `PreviewDescriptor` carries none of
 * those fields; when `url` is absent the client builds the documented raw endpoint URL.
 */
export interface PreviewView {
  mode: 'mesh' | 'splat' | 'image' | 'html' | 'json' | 'script' | 'text' | 'unsupported';
  kind: PreviewKind | null;
  url: string | null;
  downloadUrl: string | null;
  rel: string;
  rootId: string;
  path: string | null;
  bytes: number | null;
  mime: string | null;
  warnings: PreviewWarning[];
  report: ReportSummary | null;
  hint: { triangles?: number; size_m?: { width: number; height: number; depth: number } } | null;
  script: { language: 'geo' | 'rhai'; untrustedWarning: string } | null;
  sandbox: { mode: 'sandboxed-cdn-warning'; cdnWarning: string } | null;
  compareCandidates: Array<{ rootId: string; rel: string; kind: PreviewKind; score?: number }>;
  raw: unknown;
}

export interface FileListResponse {
  items: FileView[];
  nextCursor: string | null;
  roots: string[];
}

export interface FileTreeResponse {
  rootId: string;
  path: string;
  children: FileView[];
}

export interface FileTextResponse {
  text: string;
  truncated: boolean;
  bytes: number;
  encoding: string;
}

// --- Â§8.5 images ----------------------------------------------------------------------
export interface ImageView {
  id: string;
  source: 'upload' | 'fetch';
  name: string | null;
  url: string | null;
  bytes: number;
  contentType: string;
  sha256: string | null;
  createdAt: string | null;
  width?: number;
  height?: number;
}

// --- Â§8.6 LLM harness -----------------------------------------------------------------
export interface LlmConfigView {
  provider: string;
  model?: string;
  base_url?: string;
  timeout_ms?: number;
  configured: boolean;
  key_present: boolean;
  key_source?: 'env' | 'secret-file' | 'none';
  max_tokens?: number;
}

export interface LlmDraftRequest {
  tool_id: string;
  kind: 'geo' | 'rhai';
  description: string;
  target: PathRef;
  references?: Array<{ image_id: string }>;
  hints?: string;
}

export interface LlmDraftResponse {
  file?: unknown;
  content: string;
  rationale?: string;
  warnings: string[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface LlmFinding {
  severity: 'blocker' | 'major' | 'minor' | 'nit';
  area?: string;
  message: string;
  proposal?: string;
}

export interface LlmCritiqueRequest {
  tool_id: string;
  baseline: PathRef;
  candidate: PathRef;
  reports?: PathRef[];
  images?: Array<{ image_id: string }>;
  intent?: string;
}

export interface LlmCritiqueResponse {
  findings: LlmFinding[];
  next_prompt?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface LlmProposal {
  title: string;
  detail: string;
  patch?: { root_id: string; rel: string; content: string };
  argv_hint?: string[];
}

export interface LlmDiagnoseResponse {
  diagnosis: {
    failure_kind: string;
    summary: string;
    likely_causes: Array<{ cause: string; evidence?: string }>;
    proposals: LlmProposal[];
  };
  confidence: number;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export type LlmSessionState =
  | 'drafting'
  | 'building'
  | 'critiquing'
  | 'writing'
  | 'comparing'
  | 'done'
  | 'failed'
  | 'cancelled';

export interface LlmSessionIteration {
  n: number;
  state?: string;
  file?: unknown;
  job_id?: string | null;
  report?: unknown;
  critique?: { findings?: LlmFinding[] } | null;
  compare_job_id?: string | null;
  verdict?: unknown;
}

export interface LlmSession {
  id: string;
  tool_id: string;
  state: LlmSessionState;
  iterations: LlmSessionIteration[];
  created_at?: string;
  updated_at?: string;
  limits?: { max_iterations?: number; max_wall_ms?: number; max_tokens?: number };
}

export interface LlmSessionRequest {
  tool_id: string;
  workspace_root_id: string;
  base_model: PathRef;
  iterations: number;
  references?: Array<{ image_id: string }>;
  criteria?: string;
}

export interface LlmSessionEvent {
  event: string;
  data: unknown;
  id?: string;
}

// --- Â§8.7 System 1 --------------------------------------------------------------------
export interface System1ConfigView {
  provider: string;
  model?: string;
  base_url?: string;
  timeout_ms?: number;
  configured: boolean;
  key_present: boolean;
  fallback?: string;
  fallback_enabled?: boolean;
}

export interface SystemOneRequest {
  kind: 'choice' | 'score' | 'yesno';
  question: string;
  context?: Record<string, unknown>;
  options?: Array<{ id: string; label: string; description?: string }>;
  subject?: { kind: 'param'; param_id: string };
  scale?: { min: number; max: number };
  timeout_ms?: number;
  request_id?: string;
}

export interface SystemOneResponse {
  provider: string;
  model?: string;
  fallback_used: boolean;
  latency_ms?: number;
  results: Array<
    | { type: 'choice'; choice: { option_id: string; confidence: number } }
    | { type: 'score'; score: { value: number; scale?: { min: number; max: number } } }
    | { type: 'yesno'; probability: { yes: number; no: number } }
  >;
  reason?: string;
  warnings?: string[];
}

export interface SuggestParamsRequest {
  tool_id: string;
  command: string;
  model?: PathRef;
  intent: string;
  tier: Tier;
  locked: string[];
  current: Record<string, unknown>;
}

export interface ParamSuggestion {
  param_id: string;
  value: unknown;
  confidence: number;
  reason: string;
  provider?: string;
  fallback_used?: boolean;
}

export interface SuggestParamsResponse {
  decision?: System1Decision;
  suggestions: ParamSuggestion[];
  rejected: Array<{ param_id: string; reason: string }>;
  provider?: string;
  fallback_used?: boolean;
}

// --- Â§8.8 MCP registry ----------------------------------------------------------------
export interface McpServerView {
  id: string;
  name: string;
  type: 'local' | 'remote';
  command?: string[];
  cwd?: string;
  environment?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  oauth?: boolean | Record<string, unknown>;
  disabled: boolean;
  codemode?: boolean;
  protocol?: string;
  pool?: boolean;
  timeout?: { startup?: number; catalog?: number; execution?: number };
  notes?: string | string[];
  builtin?: boolean;
  placeholder?: boolean;
  lastTest?: McpServerTestResult | null;
  raw: unknown;
}

export interface McpServerTestResult {
  detail?: string;
  ok: boolean;
  protocol?: string;
  tools?: Array<{ name: string; description?: string }>;
  duration_ms?: number;
  error?: { code?: string; message?: string } | string;
}

export interface SkillView {
  id: string;
  name: string;
  description: string;
  source: 'path' | 'url' | 'project' | 'global';
  location: string;
  enabled: boolean;
  tags: string[];
  raw: unknown;
}

export interface ToolEntryView {
  id: string;
  label: string;
  action: string;
  resourcePattern: string;
  kind: 'builtin' | 'mcp' | 'skill' | 'custom';
  sourceRef: string | null;
  enabled: boolean;
  raw: unknown;
}

export interface PermissionsResponse {
  rules: PermissionRule[];
  base?: PermissionRule[];
  policies?: unknown[];
}

export interface PermissionsValidateResponse {
  ok: boolean;
  violations: Array<{ index: number; code: string; message: string }>;
  warnings?: Array<{ index?: number; code: string; message: string }>;
}

export interface ExportTargetView {
  kind: 'project' | 'global';
  path: string;
  exists: boolean;
  writable: boolean;
  requiresAck?: boolean;
  blockedReason: string | null;
}

export interface ExportDiffOp {
  op?: 'add' | 'replace' | 'remove';
  pointer: string;
  before?: unknown;
  after?: unknown;
  header?: string;
  lines?: string[];
}

export interface ExportPreview {
  target: 'project' | 'global';
  path: string;
  exists: boolean;
  before: string;
  after: string;
  diff: ExportDiffOp[] | string;
  warnings: string[];
  blocked: boolean;
  blockReason: string | null;
  sha256?: string | null;
  requiresConfirmation?: boolean;
}

export interface ExportApplyResponse {
  written_path: string;
  backup_path: string | null;
  sha256: string;
  applied_ops: number | ExportDiffOp[];
}

// --- Â§8.9 settings and secrets --------------------------------------------------------
export interface SettingsView {
  host?: string;
  port?: number;
  data_dir?: string;
  log_level?: string;
  geomeshy?: { binary?: string; resolved_path?: string | null; version?: string | null; browser_env?: string | null };
  features?: Record<string, boolean>;
  limits?: Record<string, number>;
  roots?: unknown[];
  token_configured?: boolean;
  raw: unknown;
}

export interface SecretView {
  name: string;
  present: boolean;
  source: 'env' | 'file' | 'none';
  updated_at?: string | null;
  masked?: string | null;
  label?: string;
  unlocks?: string | null;
  fallback?: string | null;
  test?: 'live' | 'presence';
  test_note?: string | null;
}

// --- Â§8.10 MCP bridge -----------------------------------------------------------------
export interface McpSessionView {
  session_id: string;
  server_id: string;
  protocol?: string;
  state: string;
  tools: Array<{ name: string; description?: string; input_schema?: unknown }>;
  calls?: unknown[];
  created_at?: string;
}

export interface McpCallResponse {
  ok: boolean;
  duration_ms?: number;
  result?: {
    content?: Array<
      { type: 'text'; text: string } | { type: 'image'; mime_type: string; image_id: string }
    >;
    is_error?: boolean;
  };
}

// --- shared re-exports ----------------------------------------------------------------
export type { CapabilityCommand, CapabilityParameter, GlossaryEntry, Job, JobArtifact, JobState, McpServerEntry };



