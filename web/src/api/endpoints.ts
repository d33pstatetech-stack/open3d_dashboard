/**
 * The complete set of API calls this client makes (specs/01 Â§8, Â§9).
 *
 * Every function is a thin wrapper: no flags, defaults or capability knowledge live here.
 * The header comment of each group names the spec table it mirrors so the call inventory
 * can be audited against the frozen contract.
 */
import type { CapabilitySection, PermissionRule, PreviewKind } from '@shared/contract';
import { apiBytes, apiJson, apiRaw, apiRequest, buildUrl, type ApiResponse, type QueryValue } from './client';
import {
  normalizeArtifact,
  normalizeDiagnostics,
  normalizeExportPreview,
  normalizeExportTarget,
  normalizeFileEntry,
  normalizeImage,
  normalizeJob,
  normalizeLlmConfig,
  normalizeMcpServer,
  normalizePermissionRules,
  normalizePreview,
  normalizeRoot,
  normalizeSecret,
  normalizeSession,
  normalizeSettings,
  normalizeSkill,
  normalizeSystem1Config,
  normalizeTool,
  normalizeToolEntry,
  normalizeToolHealth,
} from './normalize';
import { asArray, asRecord, asText } from '@/lib/guards';
import type { TechStackPayload } from '@/lib/tech-stack-model';
import type {
  ArgvPreview,
  CapabilitiesSectionResponse,
  DiagnosticsResponse,
  ExportApplyResponse,
  ExportPreview,
  ExportTargetView,
  FileListResponse,
  FileTextResponse,
  FileTreeResponse,
  FileView,
  HealthResponse,
  ImageView,
  JobRequest,
  LlmConfigView,
  LlmCritiqueRequest,
  LlmCritiqueResponse,
  LlmDiagnoseResponse,
  LlmDraftRequest,
  LlmDraftResponse,
  LlmSession,
  LlmSessionRequest,
  McpCallResponse,
  McpServerTestResult,
  McpServerView,
  McpSessionView,
  MetaResponse,
  PathRef,
  PermissionsResponse,
  PermissionsValidateResponse,
  PreviewView,
  RootView,
  SecretView,
  SettingsView,
  SkillView,
  SuggestParamsRequest,
  SuggestParamsResponse,
  System1ConfigView,
  SystemOneRequest,
  SystemOneResponse,
  ToolEntryView,
  ToolHealthResponse,
  ToolView,
} from './wire';
import type { Job, JobLogLine } from '@shared/contract';
interface JobLogPage { items: JobLogLine[]; next_after_seq: number | null }
import type { JobArtifact } from '@shared/contract';

type Query = Record<string, QueryValue>;
const list = <T>(payload: unknown, mapper: (raw: unknown) => T): T[] =>
  asArray(asRecord(payload)?.items).map(mapper);

// --- Â§8.1 meta and diagnostics --------------------------------------------------------
export const getHealth = (): Promise<HealthResponse> => apiJson<HealthResponse>('/health');
export const getMeta = (): Promise<MetaResponse> => apiJson<MetaResponse>('/meta');
export const getDiagnostics = async (): Promise<DiagnosticsResponse> =>
  normalizeDiagnostics(await apiJson('/diagnostics'));
export const runDiagnostics = async (): Promise<DiagnosticsResponse> =>
  normalizeDiagnostics(await apiJson('/diagnostics/run', { method: 'POST', body: {} }));

// --- Â§8.2 tools and capabilities -----------------------------------------------------
export const listTools = async (): Promise<ToolView[]> => list(await apiJson('/tools'), normalizeTool);
export const getTool = async (toolId: string): Promise<ToolView> =>
  normalizeTool(await apiJson(`/tools/${encodeURIComponent(toolId)}`));

export interface ToolManifestInput {
  id: string;
  displayName: string;
  summary?: string;
  capabilities: { kind: 'file'; path: string } | { kind: 'url'; url: string; sha256?: string } | { kind: 'inline'; json: unknown } | null;
  binary: { name?: string; path?: string; argsPrefix?: string[]; versionArgv?: string[] };
  health: { argv: string[]; expectExitCodes: number[]; timeoutMs: number; versionRegex?: string };
  outputRoots: Array<{ path: string; writable: boolean; label?: string }>;
  preview: PreviewKind[];
  imageRoutes: unknown[];
  mcp: unknown | null;
  timeouts: Record<string, number>;
  env: { passThrough: string[]; inject?: Record<string, string> };
}

export const registerTool = async (manifest: ToolManifestInput): Promise<ToolView> =>
  normalizeTool(await apiJson('/tools', { method: 'POST', body: manifest }));

export const patchTool = async (
  toolId: string,
  patch: { enabled?: boolean; binary?: Record<string, unknown>; outputRoots?: unknown[]; timeouts?: Record<string, number>; env?: Record<string, unknown>; imageRoutes?: unknown[] },
): Promise<ToolView> =>
  normalizeTool(await apiJson(`/tools/${encodeURIComponent(toolId)}`, { method: 'PATCH', body: patch }));

export const deleteTool = (toolId: string): Promise<unknown> =>
  apiJson(`/tools/${encodeURIComponent(toolId)}`, { method: 'DELETE' });

export const runToolHealth = async (toolId: string): Promise<ToolHealthResponse> =>
  normalizeToolHealth(await apiJson(`/tools/${encodeURIComponent(toolId)}/health`, { method: 'POST', body: {} }));

/** Sectioned capabilities fetch; `etag` yields a 304 that the caller resolves from cache. */
export const fetchCapabilities = (
  toolId: string,
  sections: CapabilitySection[],
  options: { etag?: string | null; command?: string; signal?: AbortSignal } = {},
): Promise<ApiResponse<CapabilitiesSectionResponse>> =>
  apiRequest<CapabilitiesSectionResponse>(`/tools/${encodeURIComponent(toolId)}/capabilities`, {
    query: {
      sections: sections.join(','),
      ...(options.command ? { command: options.command } : {}),
    },
    ...(options.etag ? { etag: options.etag } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });

// --- Â§8.3 jobs -----------------------------------------------------------------------
export const previewArgv = (toolId: string, request: JobRequest, signal?: AbortSignal): Promise<ArgvPreview> =>
  apiJson<ArgvPreview>(`/tools/${encodeURIComponent(toolId)}/argv-preview`, {
    method: 'POST',
    body: request,
    ...(signal ? { signal } : {}),
  });

export const createJob = async (toolId: string, request: JobRequest): Promise<Job> =>
  normalizeJob(await apiJson(`/tools/${encodeURIComponent(toolId)}/jobs`, { method: 'POST', body: request }));

export const listJobs = async (query: Query = {}): Promise<{ items: Job[]; nextCursor: string | null }> => {
  const payload = asRecord(await apiJson('/jobs', { query })) ?? {};
  return { items: asArray(payload.items).map(normalizeJob), nextCursor: asText(payload.next_cursor) ?? null };
};

export const getJob = async (jobId: string): Promise<Job> =>
  normalizeJob(await apiJson(`/jobs/${encodeURIComponent(jobId)}`));

export const getJobLog = async (jobId: string, query: Query = {}): Promise<JobLogPage> => {
  const payload = asRecord(await apiJson(`/jobs/${encodeURIComponent(jobId)}/log`, { query })) ?? {};
  return {
    items: asArray(payload.items).flatMap((entry) => {
      const bag = asRecord(entry);
      if (!bag) return [];
      return [
        {
          seq: Number(bag.seq ?? 0),
          stream: bag.stream === 'stderr' ? ('stderr' as const) : ('stdout' as const),
          t_ms: Number(bag.t_ms ?? 0),
          line: asText(bag.line) ?? '',
          truncated: Boolean(bag.truncated),
        },
      ];
    }),
    next_after_seq: typeof payload.next_after_seq === 'number' ? payload.next_after_seq : null,
  };
};

export const cancelJob = (jobId: string): Promise<unknown> =>
  apiJson(`/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST', body: {} });

export const deleteJob = (jobId: string): Promise<unknown> =>
  apiJson(`/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' });

export const getJobArtifacts = async (jobId: string): Promise<JobArtifact[]> =>
  list(await apiJson(`/jobs/${encodeURIComponent(jobId)}/artifacts`), normalizeArtifact);

export const jobEventsPath = (jobId: string): string => `/jobs/${encodeURIComponent(jobId)}/events`;

// --- Â§8.4 files ----------------------------------------------------------------------
export const listRoots = async (): Promise<RootView[]> => list(await apiJson('/files/roots'), normalizeRoot);

export const addRoot = async (body: { path: string; label?: string; tool_id?: string | null; writable?: boolean }): Promise<RootView> =>
  normalizeRoot(await apiJson('/files/roots', { method: 'POST', body }));

export const patchRoot = async (rootId: string, body: { label?: string; writable?: boolean }): Promise<RootView> =>
  normalizeRoot(await apiJson(`/files/roots/${encodeURIComponent(rootId)}`, { method: 'PATCH', body }));

export const deleteRoot = (rootId: string): Promise<unknown> =>
  apiJson(`/files/roots/${encodeURIComponent(rootId)}`, { method: 'DELETE' });

export interface FileQuery extends Query {
  root_id?: string;
  path?: string;
  tool_id?: string;
  ext?: string;
  kind?: string;
  q?: string;
  content?: boolean;
  since?: string;
  until?: string;
  min_bytes?: number;
  max_bytes?: number;
  job_id?: string;
  checks?: 'pass' | 'fail' | 'any';
  triangles_min?: number;
  triangles_max?: number;
  type?: 'file' | 'dir';
  include_ignored?: boolean;
  sort?: 'name' | 'mtime' | 'size' | 'triangles';
  order?: 'asc' | 'desc';
  limit?: number;
  cursor?: string;
}

export const listFiles = async (query: FileQuery = {}): Promise<FileListResponse> => {
  const payload = asRecord(await apiJson('/files', { query })) ?? {};
  return {
    items: asArray(payload.items).map(normalizeFileEntry),
    nextCursor: asText(payload.next_cursor) ?? null,
    roots: asArray(payload.roots).flatMap((entry) => {
      const value = asText(entry);
      return value ? [value] : [];
    }),
  };
};

export const getTree = async (query: { root_id: string; path?: string; depth?: number }): Promise<FileTreeResponse> => {
  const payload = asRecord(await apiJson('/files/tree', { query })) ?? {};
  return {
    rootId: asText(payload.root_id) ?? query.root_id,
    path: asText(payload.path) ?? query.path ?? '',
    children: asArray(payload.children).map(normalizeFileEntry),
  };
};

export const statFile = async (query: { root_id: string; rel: string }): Promise<FileView> =>
  normalizeFileEntry(await apiJson('/files/stat', { query }));

export const getPreview = async (query: { root_id: string; rel: string }): Promise<PreviewView> =>
  normalizePreview(await apiJson('/files/preview', { query }), { rootId: query.root_id, rel: query.rel });

/**
 * Documented raw endpoint. specs/03 Â§4 prefers the descriptor's own URL; the frozen
 * `PreviewDescriptor` has none, so this builder is the fallback (reported contract gap).
 */
export const rawFileUrl = (query: { root_id: string; rel: string; disposition?: 'inline' | 'attachment'; html_mode?: 'sandbox' | 'network' }): string =>
  buildUrl('/files/raw', query);

export const fetchRawBytes = (query: { root_id: string; rel: string; html_mode?: 'sandbox' | 'network' }): Promise<ArrayBuffer> =>
  apiBytes('/files/raw', { query });

export const fetchRawResponse = (query: { root_id: string; rel: string; disposition?: 'inline' | 'attachment'; html_mode?: 'sandbox' | 'network' }): Promise<Response> =>
  apiRaw('/files/raw', { query });

export const getFileText = (query: { root_id: string; rel: string; max_bytes?: number }): Promise<FileTextResponse> =>
  apiJson<FileTextResponse>('/files/text', { query });

export const writeFile = async (body: {
  root_id: string;
  rel: string;
  content: string;
  overwrite: boolean;
  confirm_untrusted?: boolean;
}): Promise<FileView> => normalizeFileEntry(await apiJson('/files/write', { method: 'POST', body }));

export const makeDirectory = (body: { root_id: string; rel: string }): Promise<unknown> =>
  apiJson('/files/mkdir', { method: 'POST', body });

export const uploadFile = async (form: FormData): Promise<FileView> =>
  normalizeFileEntry(await apiJson('/files/upload', { method: 'POST', form }));

export const deleteEntry = (query: { root_id: string; rel: string; recursive?: boolean }): Promise<unknown> =>
  apiJson('/files/entry', { method: 'DELETE', query });

// --- Â§8.5 images ---------------------------------------------------------------------
export const listImageRoutes = async (toolId?: string): Promise<unknown[]> => {
  const payload = asRecord(await apiJson('/images/routes', { query: toolId ? { tool_id: toolId } : {} })) ?? {};
  return asArray(payload.items);
};

export const uploadImage = async (file: File): Promise<ImageView> => {
  const form = new FormData();
  form.append('file', file, file.name);
  return normalizeImage(await apiJson('/images/upload', { method: 'POST', form }));
};

export const fetchImage = async (url: string): Promise<ImageView> =>
  normalizeImage(await apiJson('/images/fetch', { method: 'POST', body: { url } }));

export const getImage = async (imageId: string): Promise<ImageView> =>
  normalizeImage(await apiJson(`/images/${encodeURIComponent(imageId)}`));

export const imageRawUrl = (imageId: string): string => buildUrl(`/images/${encodeURIComponent(imageId)}/raw`);

export const deleteImage = (imageId: string): Promise<unknown> =>
  apiJson(`/images/${encodeURIComponent(imageId)}`, { method: 'DELETE' });

export const runImageRouteA = async (body: {
  image_id: string;
  pipeline: 'neural-lab' | 'sf3d-cpu';
  out_root_id?: string;
  confirm_untrusted: true;
}): Promise<Job> => normalizeJob(await apiJson('/images/routes/A/run', { method: 'POST', body }));

// --- Â§8.6 LLM harness ---------------------------------------------------------------
export const getLlmConfig = async (): Promise<LlmConfigView> =>
  normalizeLlmConfig(await apiJson('/llm/config'));

export const putLlmConfig = async (body: Record<string, unknown>): Promise<LlmConfigView> =>
  normalizeLlmConfig(await apiJson('/llm/config', { method: 'PUT', body }));

export const draftModel = (body: LlmDraftRequest): Promise<LlmDraftResponse> =>
  apiJson<LlmDraftResponse>('/llm/draft', { method: 'POST', body });

export const critiqueModels = (body: LlmCritiqueRequest): Promise<LlmCritiqueResponse> =>
  apiJson<LlmCritiqueResponse>('/llm/critique', { method: 'POST', body });

export const diagnoseJob = (jobId: string): Promise<LlmDiagnoseResponse> =>
  apiJson<LlmDiagnoseResponse>('/llm/diagnose', { method: 'POST', body: { job_id: jobId } });

export const createLlmSession = async (body: LlmSessionRequest): Promise<LlmSession> =>
  normalizeSession(await apiJson('/llm/sessions', { method: 'POST', body }));

export const getLlmSession = async (sessionId: string): Promise<LlmSession> =>
  normalizeSession(await apiJson(`/llm/sessions/${encodeURIComponent(sessionId)}`));

export const cancelLlmSession = (sessionId: string): Promise<unknown> =>
  apiJson(`/llm/sessions/${encodeURIComponent(sessionId)}/cancel`, { method: 'POST', body: {} });

export const llmSessionEventsPath = (sessionId: string): string =>
  `/llm/sessions/${encodeURIComponent(sessionId)}/events`;

// --- Â§8.7 System 1 ------------------------------------------------------------------
export const getSystem1Config = async (): Promise<System1ConfigView> =>
  normalizeSystem1Config(await apiJson('/system1/config'));

export const putSystem1Config = async (body: Record<string, unknown>): Promise<System1ConfigView> =>
  normalizeSystem1Config(await apiJson('/system1/config', { method: 'PUT', body }));

export const decide = (body: SystemOneRequest): Promise<SystemOneResponse> =>
  apiJson<SystemOneResponse>('/system1/decide', { method: 'POST', body });

export const suggestParams = async (body: SuggestParamsRequest): Promise<SuggestParamsResponse> => {
  const payload = asRecord(await apiJson('/system1/suggest-params', { method: 'POST', body: { ...body, params: body.current } })) ?? {};
  return { ...payload, suggestions: asArray(payload.suggestions ?? payload.items) as SuggestParamsResponse['suggestions'], rejected: asArray(payload.rejected) as SuggestParamsResponse['rejected'] };
};

// --- Â§8.8 MCP registry --------------------------------------------------------------
export const listMcpServers = async (): Promise<McpServerView[]> =>
  list(await apiJson('/mcp/servers'), normalizeMcpServer);

export const createMcpServer = async (body: Record<string, unknown>): Promise<McpServerView> =>
  normalizeMcpServer(await apiJson('/mcp/servers', { method: 'POST', body }));

export const patchMcpServer = async (serverId: string, body: Record<string, unknown>): Promise<McpServerView> =>
  normalizeMcpServer(await apiJson(`/mcp/servers/${encodeURIComponent(serverId)}`, { method: 'PATCH', body }));

export const deleteMcpServer = (serverId: string): Promise<unknown> =>
  apiJson(`/mcp/servers/${encodeURIComponent(serverId)}`, { method: 'DELETE' });

export const testMcpServer = async (serverId: string): Promise<McpServerTestResult> =>
  (await apiJson(`/mcp/servers/${encodeURIComponent(serverId)}/test`, { method: 'POST', body: {} })) as McpServerTestResult;

export const listSkills = async (): Promise<SkillView[]> => list(await apiJson('/mcp/skills'), normalizeSkill);

export const createSkill = async (body: Record<string, unknown>): Promise<SkillView> =>
  normalizeSkill(await apiJson('/mcp/skills', { method: 'POST', body }));

export const patchSkill = async (skillId: string, body: Record<string, unknown>): Promise<SkillView> =>
  normalizeSkill(await apiJson(`/mcp/skills/${encodeURIComponent(skillId)}`, { method: 'PATCH', body }));

export const deleteSkill = (skillId: string): Promise<unknown> =>
  apiJson(`/mcp/skills/${encodeURIComponent(skillId)}`, { method: 'DELETE' });

export const listMcpTools = async (): Promise<ToolEntryView[]> =>
  list(await apiJson('/mcp/tools'), normalizeToolEntry);

export const createMcpTool = async (body: Record<string, unknown>): Promise<ToolEntryView> =>
  normalizeToolEntry(await apiJson('/mcp/tools', { method: 'POST', body }));

export const patchMcpTool = async (toolEntryId: string, body: Record<string, unknown>): Promise<ToolEntryView> =>
  normalizeToolEntry(await apiJson(`/mcp/tools/${encodeURIComponent(toolEntryId)}`, { method: 'PATCH', body }));

export const deleteMcpTool = (toolEntryId: string): Promise<unknown> =>
  apiJson(`/mcp/tools/${encodeURIComponent(toolEntryId)}`, { method: 'DELETE' });

export const getPermissions = async (): Promise<PermissionsResponse> => {
  const payload = asRecord(await apiJson('/mcp/permissions')) ?? {};
  return {
    rules: normalizePermissionRules(payload.rules ?? payload.items),
    ...(Array.isArray(payload.base) ? { base: normalizePermissionRules(payload.base) } : {}),
    ...(Array.isArray(payload.policies) ? { policies: payload.policies } : {}),
  };
};

export const putPermissions = async (rules: PermissionRule[]): Promise<PermissionsResponse> => {
  const payload = asRecord(await apiJson('/mcp/permissions', { method: 'PUT', body: rules })) ?? {};
  return { rules: normalizePermissionRules(payload.rules ?? payload.items ?? rules) };
};

export const validatePermissions = (rules: PermissionRule[]): Promise<PermissionsValidateResponse> =>
  apiJson<PermissionsValidateResponse>('/mcp/permissions/validate', { method: 'POST', body: { rules } });

export const listExportTargets = async (): Promise<ExportTargetView[]> =>
  list(await apiJson('/mcp/export/targets'), normalizeExportTarget);

export const previewExport = async (target: 'project' | 'global', acknowledge?: boolean): Promise<ExportPreview> =>
  normalizeExportPreview(await apiJson('/mcp/export/preview', { query: { target, acknowledge_global_write: acknowledge } }));

export const applyExport = (body: {
  target: 'project' | 'global';
  confirm: true;
  expected_sha256: string;
  acknowledge_global_write?: true;
}): Promise<ExportApplyResponse> => apiJson<ExportApplyResponse & { file?: string; backup?: string }>('/mcp/export/apply', { method: 'POST', body }).then(result => ({ ...result, written_path: result.written_path ?? result.file ?? '', backup_path: result.backup_path ?? result.backup ?? null }));

// --- Â§8.10 MCP bridge ---------------------------------------------------------------
export const createMcpSession = async (serverId: string, body: { workspace_root_id: string; allow_build?: boolean }): Promise<McpSessionView> =>
  (await apiJson(`/mcp/servers/${encodeURIComponent(serverId)}/sessions`, { method: 'POST', body })) as McpSessionView;

export const getMcpSession = async (sessionId: string): Promise<McpSessionView> =>
  (await apiJson(`/mcp/sessions/${encodeURIComponent(sessionId)}`)) as McpSessionView;

export const callMcpTool = (sessionId: string, body: { name: string; arguments: unknown }): Promise<McpCallResponse> =>
  apiJson<McpCallResponse>(`/mcp/sessions/${encodeURIComponent(sessionId)}/call`, { method: 'POST', body });

export const cancelMcpSession = (sessionId: string): Promise<unknown> =>
  apiJson(`/mcp/sessions/${encodeURIComponent(sessionId)}/cancel`, { method: 'POST', body: {} });

export const deleteMcpSession = (sessionId: string): Promise<unknown> =>
  apiJson(`/mcp/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });

export const mcpSessionEventsPath = (sessionId: string): string =>
  `/mcp/sessions/${encodeURIComponent(sessionId)}/events`;

// --- Â§8.9 settings and secrets ------------------------------------------------------
export const getSettings = async (): Promise<SettingsView> =>
  normalizeSettings(await apiJson('/settings'));

export const patchSettings = async (body: Record<string, unknown>): Promise<SettingsView> =>
  normalizeSettings(await apiJson('/settings', { method: 'PATCH', body }));

export const listSecrets = async (): Promise<SecretView[]> =>
  list(await apiJson('/secrets'), normalizeSecret);

export const putSecret = async (name: string, value: string): Promise<SecretView> =>
  normalizeSecret(await apiJson(`/secrets/${encodeURIComponent(name)}`, { method: 'PUT', body: { value } }));

export const deleteSecret = (name: string): Promise<unknown> =>
  apiJson(`/secrets/${encodeURIComponent(name)}`, { method: 'DELETE' });

export interface SecretTestResult { name: string; ok: boolean; configured: boolean; detail: string }
export const testSecret = async (name: string): Promise<SecretTestResult> => {
  const raw = asRecord(await apiJson(`/secrets/${encodeURIComponent(name)}/test`, { method: 'POST' })) ?? {};
  return { name: asText(raw.name) ?? name, ok: raw.ok === true, configured: raw.configured === true, detail: asText(raw.detail) ?? '' };
};

export type { PathRef };

// --- ecosystem integrations (specs/eco-01..06) --------------------------------
export interface EcoRegistryEntry { id: string; kind: string; name: string; repo: string; scope: string; disabled: boolean; protocol: string; permission: string; notes: string }
export const ecoRegistry = (): Promise<{ items: EcoRegistryEntry[]; duplicates: Array<{ name: string; dirs: string[] }> }> =>
  apiJson('/ecosystem/registry');
export const ecoRegistryExportPreview = (body: Record<string, unknown>): Promise<{ diff: string; note: string }> =>
  apiJson('/ecosystem/registry/export-preview', { method: 'POST', body });
export interface EcoPreset { id: string; name: string; repo: string; disabled: boolean; notes: string; conflict: string }
export const ecoBlenderPresets = async (): Promise<EcoPreset[]> =>
  (await apiJson<{ items: EcoPreset[] }>('/ecosystem/blender/presets')).items;
export interface EcoActionStatus { id: string; configured: boolean; detected?: boolean; verified?: boolean; conflict: string | null; detail: string; setup: string }
export const ecoActionsStatus = async (): Promise<EcoActionStatus[]> =>
  (await apiJson<{ items: EcoActionStatus[] }>('/ecosystem/actions/status')).items;
export const ecoRunAction = (body: Record<string, unknown>): Promise<Record<string, unknown>> =>
  apiJson('/ecosystem/actions/run', { method: 'POST', body });
export const ecoPolyhavenSearch = (q: string, type: string): Promise<{ credit: string; items: unknown }> =>
  apiJson('/ecosystem/polyhaven/search', { query: { q, type } });
export const ecoPolyhavenFiles = (id: string): Promise<{ credit: string; files: unknown }> =>
  apiJson(`/ecosystem/polyhaven/files/${encodeURIComponent(id)}`);
export const ecoPolyhavenDownload = (body: Record<string, unknown>): Promise<Record<string, unknown>> =>
  apiJson('/ecosystem/polyhaven/download', { method: 'POST', body });
export interface EcoAiModel { id: string; name: string; task: string; repo: string; hardware: string; license_warning: string; remote_gpu_required: boolean }
export const ecoAiModels = async (): Promise<EcoAiModel[]> =>
  (await apiJson<{ items: EcoAiModel[] }>('/ecosystem/ai-workers/models')).items;
export interface EcoAiJob { id: string; model_id: string; driver: string; state: string; log: string[]; result: unknown; mock: boolean }
export const ecoAiCreateJob = (body: Record<string, unknown>): Promise<EcoAiJob> =>
  apiJson('/ecosystem/ai-workers/jobs', { method: 'POST', body });
export const ecoAiCancelJob = (id: string): Promise<EcoAiJob> =>
  apiJson(`/ecosystem/ai-workers/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: {} });
export const ecoAiDownload = (id: string, body: Record<string, unknown>): Promise<Record<string, unknown>> =>
  apiJson(`/ecosystem/ai-workers/jobs/${encodeURIComponent(id)}/download`, { method: 'POST', body });

export const ecoAiGetJob = (id: string): Promise<EcoAiJob> =>
  apiJson(`/ecosystem/ai-workers/jobs/${encodeURIComponent(id)}`);

export const ecoTechStack = (refresh = false): Promise<TechStackPayload> =>
  apiJson(`/ecosystem/tech-stack${refresh ? '?refresh=1' : ''}`);
