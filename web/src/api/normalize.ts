/**
 * Tolerant normalizers.
 *
 * specs/01 Â§8 shows snake_case wire examples while `shared/contract.ts` models the same
 * resources with camelCase fields and a couple of extra keys. The client must not break on
 * either, so every normalizer accepts both spellings and records the untouched payload in
 * `raw` for debugging. Nothing here invents a capability: a field that is absent stays
 * `null`/`undefined` and the UI shows "unknown" rather than a guess.
 */
import type { JobArtifact, JobState, PermissionRule, PreviewKind, SetupState } from '@shared/contract';
import { asArray, asBoolean, asNumber, asRecord, asText, asTextArray, isRecord } from '@/lib/guards';
import type { Job, JobPositional } from '@shared/contract';
import type {
  DiagnosticsItem,
  DiagnosticsResponse,
  ExportPreview,
  ExportTargetView,
  FileView,
  ImageView,
  LlmConfigView,
  LlmSession,
  McpServerTestResult,
  McpServerView,
  PreviewView,
  RootView,
  SecretView,
  SettingsView,
  SkillView,
  System1ConfigView,
  ToolEntryView,
  ToolHealthResponse,
  ToolView,
} from './wire';

type Bag = Record<string, unknown>;

const pick = (bag: Bag, ...keys: string[]): unknown => {
  for (const key of keys) {
    if (bag[key] !== undefined && bag[key] !== null) return bag[key];
  }
  return undefined;
};

const text = (bag: Bag, ...keys: string[]): string | undefined => asText(pick(bag, ...keys));
const num = (bag: Bag, ...keys: string[]): number | undefined => asNumber(pick(bag, ...keys));
const bool = (bag: Bag, ...keys: string[]): boolean | undefined => asBoolean(pick(bag, ...keys));
const rec = (bag: Bag, ...keys: string[]): Bag | undefined => asRecord(pick(bag, ...keys));

const PREVIEW_KINDS = new Set<string>(['glb', 'obj', 'stl', 'ply', 'spz', 'splat', 'ksplat', 'sog', 'rad', 'png', 'gif', 'html', 'json', 'geo', 'rhai']);

function asPreviewKind(value: unknown): PreviewKind | null {
  const raw = asText(value);
  return raw && PREVIEW_KINDS.has(raw) ? (raw as PreviewKind) : null;
}

const MODE_BY_KIND: Record<string, PreviewView['mode']> = {
  glb: 'mesh',
  obj: 'mesh',
  stl: 'mesh',
  mesh: 'mesh',
  ply: 'splat', spz: 'splat', splat: 'splat', ksplat: 'splat', sog: 'splat', rad: 'splat',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  gif: 'image',
  image: 'image',
  html: 'html',
  json: 'json',
  geo: 'script',
  rhai: 'script',
  script: 'script',
  txt: 'text',
  log: 'text',
  md: 'text',
  text: 'text',
  other: 'unsupported',
  unsupported: 'unsupported',
};

function normalizeSetupStates(value: unknown): SetupState[] {
  return asArray(value).flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const severity = text(entry, 'severity') ?? 'info';
    return [
      {
        id: text(entry, 'id') ?? 'unknown',
        ok: bool(entry, 'ok') ?? false,
        severity: (severity === 'warning' ? 'warn' : severity) as SetupState['severity'],
        message: text(entry, 'message') ?? '',
        remedy: text(entry, 'remedy') ?? '',
        ...(text(entry, 'docs_ref', 'docsRef') ? { docsRef: text(entry, 'docs_ref', 'docsRef') } : {}),
      },
    ];
  });
}

export function normalizeTool(raw: unknown): ToolView {
  const bag = asRecord(raw) ?? {};
  const binary = rec(bag, 'binary') ?? {};
  const health = rec(bag, 'health', 'last_health', 'lastHealth');
  const capabilities = rec(bag, 'capabilities');
  const mcp = rec(bag, 'mcp');
  const resolvedBinary = text(binary, 'resolved_path', 'resolvedPath') ?? text(bag, 'resolvedBinary', 'resolved_binary') ?? null;
  return {
    id: text(bag, 'id') ?? 'unknown',
    displayName: text(bag, 'displayName', 'display_name', 'name') ?? text(bag, 'id') ?? 'Tool',
    summary: text(bag, 'summary'),
    state: (text(bag, 'state') ?? 'unavailable') as ToolView['state'],
    enabled: bool(bag, 'enabled') ?? true,
    binary: {
      configured: text(binary, 'configured', 'name', 'path'),
      resolvedPath: resolvedBinary,
      resolvedFrom: text(binary, 'resolved_from', 'resolvedFrom'),
      version: text(binary, 'version') ?? null,
      argsPrefix: asTextArray(binary.argsPrefix),
    },
    health: health
      ? {
          ok: bool(health, 'ok') ?? false,
          exitCode: num(health, 'exit_code', 'exitCode') ?? null,
          version: text(health, 'version') ?? null,
          durationMs: num(health, 'duration_ms', 'durationMs') ?? 0,
          checkedAt: text(health, 'checked_at', 'checkedAt') ?? '',
          ...(text(health, 'message', 'detail') ? { message: text(health, 'message', 'detail') } : {}),
          ...(text(health, 'detail') ? { detail: text(health, 'detail') } : {}),
        }
      : null,
    capabilities: capabilities
      ? {
          kind: text(capabilities, 'kind'),
          path: text(capabilities, 'path'),
          url: text(capabilities, 'url'),
          etag: text(capabilities, 'etag'),
          schemaVersion: text(capabilities, 'schema_version', 'schemaVersion'),
        }
      : null,
    outputRoots: asArray(pick(bag, 'outputRoots', 'output_roots')).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      const path = text(entry, 'path');
      if (!path) return [];
      return [
        {
          rootId: text(entry, 'root_id', 'rootId', 'id'),
          path,
          writable: bool(entry, 'writable') ?? false,
          label: text(entry, 'label'),
        },
      ];
    }),
    preview: asTextArray(pick(bag, 'preview')).flatMap((kind) => {
      const parsed = asPreviewKind(kind);
      return parsed ? [parsed] : [];
    }),
    imageRoutes: asArray(pick(bag, 'imageRoutes', 'image_routes')).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      const id = text(entry, 'id');
      if (id !== 'A' && id !== 'B' && id !== 'C') return [];
      return [
        {
          id,
          label: text(entry, 'label') ?? id,
          description: text(entry, 'description') ?? '',
          availability: (rec(entry, 'availability') ?? { kind: 'always', available: false }) as never,
          available: bool(entry, 'available') ?? false,
          reason: text(entry, 'reason') ?? '',
          requirements: asTextArray(entry.requirements),
          ...(rec(entry, 'run') ? { run: rec(entry, 'run') as never } : {}),
        },
      ];
    }),
    mcp: mcp ? { serverId: text(mcp, 'server_id', 'serverId', 'id'), disabled: bool(mcp, 'disabled') } : null,
    timeouts: Object.fromEntries(
      Object.entries(asRecord(pick(bag, 'timeouts')) ?? {}).flatMap(([key, value]) =>
        typeof value === 'number' ? [[key, value] as const] : [],
      ),
    ),
    setupStates: normalizeSetupStates(pick(bag, 'setupStates', 'setup_states')),
    hasCapabilities: Boolean(capabilities && text(capabilities, 'kind')),
    raw,
  };
}

export function normalizeToolHealth(raw: unknown): ToolHealthResponse {
  const bag = asRecord(raw) ?? {};
  return {
    tool_id: text(bag, 'tool_id', 'toolId') ?? '',
    ok: bool(bag, 'ok') ?? false,
    checked_at: text(bag, 'checked_at', 'checkedAt') ?? new Date().toISOString(),
    duration_ms: num(bag, 'duration_ms', 'durationMs') ?? 0,
    exit_code: num(bag, 'exit_code', 'exitCode') ?? null,
    stdout: text(bag, 'stdout'),
    stderr: text(bag, 'stderr'),
    version: text(bag, 'version') ?? null,
    detail: text(bag, 'detail'),
  };
}

export function normalizeRoot(raw: unknown): RootView {
  const bag = asRecord(raw) ?? {};
  return {
    id: text(bag, 'root_id', 'rootId', 'id') ?? '',
    toolId: text(bag, 'tool_id', 'toolId') ?? null,
    path: text(bag, 'path') ?? '',
    realpath: text(bag, 'realpath') ?? null,
    label: text(bag, 'label') ?? text(bag, 'path') ?? '',
    writable: bool(bag, 'writable') ?? false,
    exists: bool(bag, 'exists') ?? !(bool(bag, 'missing') ?? false),
    addedAt: text(bag, 'added_at', 'addedAt') ?? null,
    protected: bool(bag, 'protected') ?? false,
    raw,
  };
}

export function normalizeFileEntry(raw: unknown): FileView {
  const bag = asRecord(raw) ?? {};
  const path = text(bag, 'path') ?? '';
  const rel = text(bag, 'rel') ?? path;
  const name = text(bag, 'name') ?? rel.split(/[\\/]/).filter(Boolean).pop() ?? rel;
  const isDir = bool(bag, 'is_dir', 'isDir') ?? text(bag, 'type', 'kind') === 'dir';
  return {
    rootId: text(bag, 'root_id', 'rootId') ?? '',
    toolId: text(bag, 'tool_id', 'toolId') ?? null,
    rel,
    path,
    name,
    isDir,
    kind: text(bag, 'kind', 'type') ?? 'other',
    bytes: num(bag, 'bytes', 'size') ?? 0,
    mtime: text(bag, 'mtime') ?? null,
    ext: text(bag, 'ext') ?? '',
    previewKind: asPreviewKind(pick(bag, 'preview_kind', 'previewKind', 'kind')),
    previewable: bool(bag, 'previewable') ?? asPreviewKind(pick(bag, 'preview_kind', 'previewKind', 'kind')) !== null,
    writable: bool(bag, 'writable') ?? false,
    jobId: text(bag, 'job_id', 'jobId') ?? null,
    metaError: text(bag, 'meta_error', 'metaError') ?? null,
    raw,
  };
}

export function normalizeArtifact(raw: unknown): JobArtifact {
  const bag = asRecord(raw) ?? {};
  return {
    path: text(bag, 'path') ?? '',
    root_id: text(bag, 'root_id', 'rootId') ?? '',
    rel: text(bag, 'rel') ?? '',
    kind: (text(bag, 'kind') ?? 'other') as JobArtifact['kind'],
    bytes: num(bag, 'bytes') ?? 0,
    mtime: text(bag, 'mtime') ?? '',
    sha256: text(bag, 'sha256') ?? '',
  };
}

export function normalizeJob(raw: unknown): Job {
  const bag = asRecord(raw) ?? {};
  return {
    id: text(bag, 'id') ?? '',
    tool_id: text(bag, 'tool_id', 'toolId') ?? '',
    command: text(bag, 'command') ?? '',
    argv: asTextArray(bag.argv),
    cwd: text(bag, 'cwd') ?? '',
    state: (text(bag, 'state') ?? 'queued') as JobState,
    failure_kind: (text(bag, 'failure_kind', 'failureKind') ?? null) as Job['failure_kind'],
    exit_code: num(bag, 'exit_code', 'exitCode') ?? null,
    signal: text(bag, 'signal') ?? null,
    pid: num(bag, 'pid') ?? null,
    created_at: text(bag, 'created_at', 'createdAt') ?? '',
    started_at: text(bag, 'started_at', 'startedAt') ?? null,
    ended_at: text(bag, 'ended_at', 'endedAt') ?? null,
    duration_ms: num(bag, 'duration_ms', 'durationMs') ?? null,
    out: text(bag, 'out', 'out_path') ?? text(rec(bag, 'out') ?? {}, 'path') ?? null,
    out_was_defaulted: bool(bag, 'out_was_defaulted', 'outWasDefaulted') ?? false,
    timeout_ms: num(bag, 'timeout_ms', 'timeoutMs') ?? 0,
    truncated: {
      stdout: bool(rec(bag, 'truncated') ?? {}, 'stdout') ?? false,
      stderr: bool(rec(bag, 'truncated') ?? {}, 'stderr') ?? false,
    },
    positionals: asArray(bag.positionals).flatMap((entry): JobPositional[] => {
      if (!isRecord(entry)) return [];
      const kind = text(entry, 'kind');
      return [{ kind: kind === 'dir' || kind === 'text' || kind === 'choice' ? kind : 'file', root_id: text(entry, 'root_id'), rel: text(entry, 'rel'), value: text(entry, 'value', 'text') }];
    }),
    params: rec(bag, 'params') ?? {},
    artifacts: asArray(bag.artifacts).map(normalizeArtifact),
    warnings: asTextArray(bag.warnings),
    confirmed_untrusted: bool(bag, 'confirmed_untrusted') ?? false,
    origin: (text(bag, 'origin') ?? null) as Job['origin'],
    stdout_bytes: num(bag, 'stdout_bytes') ?? 0,
    stderr_bytes: num(bag, 'stderr_bytes') ?? 0,
  };
}

export function normalizePreview(raw: unknown, fallback?: { rootId: string; rel: string }): PreviewView {
  const bag = asRecord(raw) ?? {};
  const rootId = text(bag, 'root_id', 'rootId') ?? fallback?.rootId ?? '';
  const rel = text(bag, 'rel') ?? fallback?.rel ?? '';
  const declaredKind = text(bag, 'kind') ?? '';
  const fileExt = rel.split('.').at(-1)?.toLowerCase() ?? '';
  const kindText = ['mesh', 'script'].includes(declaredKind) && MODE_BY_KIND[fileExt] === declaredKind ? fileExt : text(bag, 'preview_kind', 'kind') ?? '';
  const mode = MODE_BY_KIND[kindText] ?? 'unsupported';
  const hints = rec(bag, 'hint', 'meta');
  return {
    mode,
    kind: asPreviewKind(kindText),
    url: text(bag, 'url') ?? null,
    downloadUrl: text(bag, 'download_url', 'downloadUrl') ?? null,
    rel,
    rootId,
    path: text(bag, 'path') ?? null,
    bytes: num(bag, 'bytes') ?? null,
    mime: text(bag, 'mime', 'mime_type', 'content_type') ?? null,
    warnings: asArray(bag.warnings).flatMap((entry) => {
      if (isRecord(entry)) return [{ code: text(entry, 'code'), message: text(entry, 'message') ?? '' }];
      const message = asText(entry);
      return message ? [{ message }] : [];
    }),
    report: (rec(bag, 'report') as unknown as PreviewView['report']) ?? null,
    hint: hints ? { triangles: num(hints, 'triangles'), size_m: rec(hints, 'size_m') as never } : null,
    script: (rec(bag, 'script') as PreviewView['script']) ?? null,
    sandbox: (rec(bag, 'sandbox') as PreviewView['sandbox']) ?? null,
    compareCandidates: asArray(pick(bag, 'compare_candidates', 'compareCandidates')).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      const kind = asPreviewKind(entry.kind) ?? asPreviewKind((text(entry, 'rel') ?? '').split('.').at(-1)?.toLowerCase());
      const candidateRoot = text(entry, 'root_id', 'rootId');
      const candidateRel = text(entry, 'rel');
      if (!kind || !candidateRoot || !candidateRel) return [];
      return [{ rootId: candidateRoot, rel: candidateRel, kind, score: num(entry, 'score') }];
    }),
    raw,
  };
}

export function normalizeImage(raw: unknown): ImageView {
  const bag = asRecord(raw) ?? {};
  return {
    id: text(bag, 'id', 'image_id', 'imageId') ?? '',
    source: (text(bag, 'source') === 'fetch' ? 'fetch' : 'upload') as ImageView['source'],
    name: text(bag, 'original_name', 'originalName', 'name') ?? null,
    url: text(bag, 'url') ?? null,
    bytes: num(bag, 'bytes') ?? 0,
    contentType: text(bag, 'content_type', 'contentType', 'mime') ?? 'application/octet-stream',
    sha256: text(bag, 'sha256') ?? null,
    createdAt: text(bag, 'created_at', 'createdAt') ?? null,
    ...(num(bag, 'width') !== undefined ? { width: num(bag, 'width') } : {}),
    ...(num(bag, 'height') !== undefined ? { height: num(bag, 'height') } : {}),
  };
}

export function normalizeMcpServer(raw: unknown): McpServerView {
  const bag = asRecord(raw) ?? {};
  const lastTest = rec(bag, 'last_test', 'lastTest');
  return {
    id: text(bag, 'id', 'server_id', 'serverId') ?? '',
    name: text(bag, 'name') ?? '',
    type: (text(bag, 'type') === 'remote' ? 'remote' : 'local') as McpServerView['type'],
    command: asTextArray(bag.command),
    cwd: text(bag, 'cwd'),
    environment: rec(bag, 'environment') as Record<string, string> | undefined,
    url: text(bag, 'url'),
    headers: rec(bag, 'headers') as Record<string, string> | undefined,
    oauth: pick(bag, 'oauth') as McpServerView['oauth'],
    disabled: bool(bag, 'disabled') ?? false,
    codemode: bool(bag, 'codemode'),
    protocol: text(bag, 'protocol'),
    pool: bool(bag, 'pool'),
    timeout: rec(bag, 'timeout') as McpServerView['timeout'],
    notes: pick(bag, 'notes') as McpServerView['notes'],
    builtin: bool(bag, 'builtin'),
    placeholder: bool(bag, 'placeholder'),
    lastTest: lastTest ? (lastTest as unknown as McpServerTestResult) : null,
    raw,
  };
}

export function normalizeSkill(raw: unknown): SkillView {
  const bag = asRecord(raw) ?? {};
  const source = text(bag, 'source') ?? 'path';
  return {
    id: text(bag, 'id', 'skill_id', 'skillId') ?? '',
    name: text(bag, 'name') ?? '',
    description: text(bag, 'description') ?? '',
    source: (['path', 'url', 'project', 'global'].includes(source) ? source : 'path') as SkillView['source'],
    location: text(bag, 'location', 'path') ?? '',
    enabled: bool(bag, 'enabled') ?? true,
    tags: asTextArray(bag.tags),
    raw,
  };
}

export function normalizeToolEntry(raw: unknown): ToolEntryView {
  const bag = asRecord(raw) ?? {};
  const kind = text(bag, 'kind', 'origin') ?? 'builtin';
  return {
    id: text(bag, 'id', 'tool_entry_id', 'toolEntryId') ?? '',
    label: text(bag, 'label', 'name') ?? text(bag, 'action') ?? '',
    action: text(bag, 'action', 'name') ?? '',
    resourcePattern: text(bag, 'resource_pattern', 'resourcePattern', 'resource') ?? '*',
    kind: (['builtin', 'mcp', 'skill', 'custom'].includes(kind) ? kind : 'custom') as ToolEntryView['kind'],
    sourceRef: text(bag, 'source_ref', 'sourceRef') ?? null,
    enabled: bool(bag, 'enabled') ?? true,
    raw,
  };
}

export function normalizePermissionRules(value: unknown): PermissionRule[] {
  return asArray(value).flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const action = text(entry, 'action');
    const resource = text(entry, 'resource');
    const effect = text(entry, 'effect');
    if (!action || !resource || !effect) return [];
    if (effect !== 'allow' && effect !== 'ask' && effect !== 'deny') return [];
    return [{ action, resource, effect }];
  });
}

export function normalizeExportTarget(raw: unknown): ExportTargetView {
  const bag = asRecord(raw) ?? {};
  return {
    kind: (text(bag, 'kind', 'id', 'target') === 'global' ? 'global' : 'project') as ExportTargetView['kind'],
    path: text(bag, 'path') ?? '',
    exists: bool(bag, 'exists') ?? false,
    writable: bool(bag, 'writable') ?? false,
    requiresAck: bool(bag, 'requires_ack', 'requiresAck'),
    blockedReason: text(bag, 'blocked_reason', 'blockedReason', 'block_reason') ?? null,
  };
}

export function normalizeExportPreview(raw: unknown): ExportPreview {
  const bag = asRecord(raw) ?? {};
  const target = rec(bag, 'target') ?? {};
  const diff = pick(bag, 'diff', 'hunks');
  return {
    target: (text(bag, 'target') ?? text(target, 'kind')) === 'global' ? 'global' : 'project',
    path: text(bag, 'path') ?? text(target, 'path') ?? '',
    exists: bool(bag, 'exists') ?? bool(target, 'exists') ?? false,
    before: text(bag, 'before_jsonc', 'before') ?? '',
    after: text(bag, 'after_jsonc', 'after') ?? '',
    diff: typeof diff === 'string' ? diff : asArray(diff).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      return [{ op: text(entry, 'op') as 'add' | 'replace' | 'remove' | undefined,
        pointer: text(entry, 'pointer', 'header') ?? '', before: entry.before, after: entry.after,
        header: text(entry, 'header'), lines: asTextArray(entry.lines) }];
    }),
    warnings: asTextArray(bag.warnings),
    blocked: bool(bag, 'blocked') ?? bool(target, 'blocked') ?? false,
    blockReason: text(bag, 'block_reason', 'blockReason', 'blocked_reason') ?? text(target, 'block_reason') ?? null,
    sha256: text(bag, 'sha256', 'expected_sha256') ?? null,
    requiresConfirmation: bool(bag, 'requires_confirmation', 'requiresConfirmation'),
  };
}
export function normalizeSettings(raw: unknown): SettingsView {
  const bag = asRecord(raw) ?? {};
  return {
    host: text(bag, 'host'),
    port: num(bag, 'port'),
    data_dir: text(bag, 'data_dir', 'dataDir'),
    log_level: text(bag, 'log_level', 'logLevel'),
    geomeshy: rec(bag, 'geomeshy') as SettingsView['geomeshy'],
    features: rec(bag, 'features') as Record<string, boolean> | undefined,
    limits: rec(bag, 'limits') as Record<string, number> | undefined,
    roots: asArray(bag.roots),
    token_configured: bool(bag, 'token_configured', 'tokenConfigured', 'token_required'),
    raw,
  };
}

export function normalizeSecret(raw: unknown): SecretView {
  const bag = asRecord(raw) ?? {};
  const source = text(bag, 'source');
  return {
    name: text(bag, 'name') ?? '',
    present: bool(bag, 'present', 'configured') ?? false,
    source: (source === 'env' || source === 'file' ? source : bool(bag, 'configured') ? 'file' : 'none') as SecretView['source'],
    updated_at: text(bag, 'updated_at', 'updatedAt') ?? null,
    masked: text(bag, 'masked') ?? null,
    label: text(bag, 'label') ?? undefined,
    unlocks: text(bag, 'unlocks') ?? null,
    fallback: text(bag, 'fallback') ?? null,
    test: text(bag, 'test') === 'live' ? 'live' : 'presence',
    test_note: text(bag, 'test_note') ?? null,
  };
}

export function normalizeLlmConfig(raw: unknown): LlmConfigView {
  const bag = asRecord(raw) ?? {};
  const keySource = text(bag, 'key_source', 'keySource');
  return {
    provider: text(bag, 'provider') ?? 'none',
    model: text(bag, 'model'),
    base_url: text(bag, 'base_url', 'baseUrl'),
    timeout_ms: num(bag, 'timeout_ms', 'timeoutMs'),
    configured: bool(bag, 'configured') ?? false,
    key_present: bool(bag, 'key_present', 'keyPresent', 'has_key') ?? false,
    key_source: (keySource === 'env' || keySource === 'secret-file' || keySource === 'file' ? (keySource === 'file' ? 'secret-file' : keySource) : 'none') as LlmConfigView['key_source'],
    max_tokens: num(bag, 'max_tokens', 'maxTokens'),
  };
}

export function normalizeSystem1Config(raw: unknown): System1ConfigView {
  const bag = asRecord(raw) ?? {};
  return {
    provider: text(bag, 'provider') ?? 'heuristic',
    model: text(bag, 'model'),
    base_url: text(bag, 'base_url', 'baseUrl'),
    timeout_ms: num(bag, 'timeout_ms', 'timeoutMs'),
    configured: bool(bag, 'configured') ?? false,
    key_present: bool(bag, 'key_present', 'keyPresent') ?? false,
    fallback: text(bag, 'fallback'),
    fallback_enabled: bool(bag, 'fallback_enabled', 'fallbackEnabled'),
  };
}

export function normalizeDiagnostics(raw: unknown): DiagnosticsResponse {
  const bag = asRecord(raw) ?? {};
  return {
    checked_at: text(bag, 'checked_at', 'checkedAt'),
    items: asArray(pick(bag, 'checks', 'items')).flatMap((entry): DiagnosticsItem[] => {
      if (!isRecord(entry)) return [];
      const severity = text(entry, 'severity') ?? 'info';
      return [
        {
          id: text(entry, 'id') ?? 'unknown',
          ok: bool(entry, 'ok') ?? false,
          severity: (severity === 'warning' ? 'warn' : severity) as DiagnosticsItem['severity'],
          message: text(entry, 'message') ?? '',
          remedy: text(entry, 'remedy'),
          docs_ref: text(entry, 'docs_ref', 'docsRef'),
        },
      ];
    }),
  };
}

export function normalizeSession(raw: unknown): LlmSession {
  const bag = asRecord(raw) ?? {};
  return {
    id: text(bag, 'id', 'session_id', 'sessionId') ?? '',
    tool_id: text(bag, 'tool_id', 'toolId') ?? '',
    state: (text(bag, 'state') ?? 'drafting') as LlmSession['state'],
    iterations: asArray(bag.iterations).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      return [
        {
          n: num(entry, 'n') ?? 0,
          state: text(entry, 'state'),
          file: entry.file,
          job_id: text(entry, 'job_id', 'jobId') ?? null,
          report: entry.report,
          critique: (rec(entry, 'critique') as never) ?? null,
          compare_job_id: text(entry, 'compare_job_id', 'compareJobId') ?? null,
          verdict: entry.verdict,
        },
      ];
    }),
    created_at: text(bag, 'created_at', 'createdAt'),
    updated_at: text(bag, 'updated_at', 'updatedAt'),
    limits: rec(bag, 'limits') as LlmSession['limits'],
  };
}
