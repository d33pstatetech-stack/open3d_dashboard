/** Opt-in fixture transport. No request falls back to the network. Jobs never spawn a process. */
import { artifacts, capabilities, capabilitiesEtag } from 'virtual:local-fixtures';
import type { CapabilityCommand, Job, JobArtifact, PermissionRule } from '@shared/contract';
import { asRecord } from '@/lib/guards';
import type { JobRequest } from './wire';
import type { Transport } from './transport';

const json = (value: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const error = (status: number, code: string, message: string) => json({ error: { code, message, details: {}, request_id: 'req_mock' } }, status);
const fixtureRoot = { root_id: 'root_fixture', path: 'fixtures', realpath: 'fixtures', label: 'Captured artifacts', writable: false, exists: true, tool_id: 'geomeshy' };
const imageRoutes = [{ id: 'A', available: false, reason: 'Python pipelines are not detected in fixture mode.', requirements: ['Configure the Python environment on the local server.'] }, { id: 'B', available: false, reason: 'LLM not configured.' }, { id: 'C', available: false, reason: 'Not implemented.' }];
const adapter = { id: 'geomeshy', displayName: 'GeoMeshy', state: 'ready', resolvedBinary: null, capabilities: { kind: 'file' }, imageRoutes, setupStates: [{ id: 'binary', ok: false, severity: 'info', message: 'Fixture mode: no binary is spawned.', remedy: 'Unset VITE_API_MOCK and start the API to run real jobs.' }] };
const previewModes: Record<string, string> = { glb: 'mesh', obj: 'mesh', stl: 'mesh', png: 'image', gif: 'gif', html: 'html', json: 'json', rhai: 'script', geo: 'script', txt: 'text' };
const now = new Date(0).toISOString();
const files = Object.values(artifacts ?? {}).map(row => {
  const kind = row.rel.split('.').at(-1) ?? '';
  return { root_id: fixtureRoot.root_id, tool_id: adapter.id, path: `fixtures/${row.rel}`, rel: row.rel, name: row.rel.split('/').at(-1) ?? row.rel, kind: previewModes[kind] ?? 'other', preview_kind: kind, previewable: kind in previewModes, writable: false, bytes: row.size, mtime: now, ext: `.${kind}` };
});
function bytes(base64: string) { return Uint8Array.from(atob(base64), char => char.charCodeAt(0)); }
function decode(base64: string) { return new TextDecoder().decode(bytes(base64)); }
function mockArgv(body: JobRequest) {
  const command = (capabilities?.commands as CapabilityCommand[] | undefined)?.find(row => row.command === body.command);
  if (!command || !Array.isArray(body.positionals)) return null;
  if (body.positionals.length < command.positionals.min || (command.positionals.max !== null && body.positionals.length > command.positionals.max)) return null;
  const argv = ['geomeshy', command.command];
  for (const pos of body.positionals) argv.push('text' in pos ? pos.text : `${fixtureRoot.path}/${pos.rel}`);
  for (const param of command.parameters) {
    const field = body.params?.[param.id];
    if (!field) continue;
    if (param.kind === 'switch') { if (field.value === true) argv.push(param.flag_or_var); }
    else for (const value of Array.isArray(field.value) ? field.value : [field.value]) argv.push(param.flag_or_var, String(value));
  }
  return argv;
}
export function createMockTransport(): Transport {
  const jobs: Job[] = [];
  let rules: PermissionRule[] = [];
  return async (input, init) => {
    const { pathname, searchParams: q } = new URL(input, location.href);
    const p = pathname.replace(/^.*?\/api(?=\/)/, '');
    const method = init?.method ?? 'GET';
    const parsed: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const body = asRecord(parsed);
    if (p === '/diagnostics' && method === 'GET') return json({ checks: adapter.setupStates });
    if (p === '/diagnostics/run' && method === 'POST') return json({ items: [adapter] });
    if (p === '/tools' && method === 'GET') return json({ items: [adapter, { id: 'blender-mcp', displayName: 'Blender', state: 'disabled' }] });
    if (p === '/tools/geomeshy/capabilities' && method === 'GET') {
      const sections = q.get('sections')?.split(',') ?? [];
      if (!sections.length) return error(400, 'bad_request', 'Fixture mode requires explicit capability sections.');
      const entries = await Promise.all(sections.map(async key => [key, key === 'script_api' ? (await import('virtual:local-fixtures/script-api')).scriptApi : capabilities?.[key]]));
      return json(Object.fromEntries(entries), 200, { ETag: capabilitiesEtag ?? '' });
    }
    if (p === '/tools/geomeshy/health' && method === 'POST') return json({ ok: false, detail: 'Fixture mode cannot probe a real binary.' });
    if ((p === '/tools/geomeshy/argv-preview' || p === '/tools/geomeshy/jobs') && method === 'POST') {
      const request = body as unknown as JobRequest;
      const argv = request && mockArgv(request);
      if (!argv) return error(422, 'validation_failed', 'Invalid fixture command inputs.');
      if (p.endsWith('/argv-preview')) return json({ argv, warnings: ['Simulated argv; no binary will be spawned. Defaults are not resolved in fixture mode.'] });
      if (!request.confirm_untrusted && request.positionals.some(pos => 'rel' in pos && /\.(geo|rhai)$/i.test(pos.rel))) return error(403, 'untrusted_script_confirmation_required', 'Review the source before submitting.');
      const job: Job = { id: `job_fixture_${jobs.length + 1}`, tool_id: adapter.id, command: request.command, argv, cwd: fixtureRoot.path, state: 'succeeded', exit_code: 0, signal: null, pid: null, positionals: [], params: request.params, out: null, out_was_defaulted: false, stdout_bytes: 21, stderr_bytes: 0, warnings: ['Fixture mode; did not spawn.'], confirmed_untrusted: Boolean(request.confirm_untrusted), origin: null, created_at: now, started_at: now, ended_at: now, duration_ms: 0, timeout_ms: 0, truncated: { stdout: false, stderr: false }, artifacts: files.filter(row => row.rel.startsWith('smoke/') && row.previewable).map(row => ({ ...row, kind: row.preview_kind, sha256: '' }) as JobArtifact) };
      jobs.unshift(job); return json(job, 201);
    }
    if (p === '/jobs' && method === 'GET') return json({ items: jobs, next_cursor: null });
    const jobPath = /^\/jobs\/([^/]+)(\/events)?$/.exec(p);
    if (jobPath && method === 'GET') {
      const job = jobs.find(row => row.id === jobPath[1]);
      if (!job) return error(404, 'job_not_found', 'Mock job not found.');
      if (!jobPath[2]) return json(job);
      return new Response(`event: snapshot\ndata: ${JSON.stringify(job)}\n\nid: 1\nevent: stdout\ndata: ${JSON.stringify({ seq: 1, line: 'Fixture job completed; no process spawned.' })}\n\nevent: done\ndata: {}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
    }
    if (p === '/files/roots' && method === 'GET') return json({ items: [fixtureRoot] });
    if (p === '/files' && method === 'GET') {
      const items = files.filter(row => (!q.get('root_id') || q.get('root_id') === row.root_id) && (!q.get('tool_id') || q.get('tool_id') === row.tool_id) && (!q.get('ext') || q.get('ext')?.split(',').includes(row.ext)) && (!q.get('path') || row.rel.startsWith(`${q.get('path')}/`)) && (!q.get('kind') || row.kind === q.get('kind')) && (!q.get('q') || row.name.toLowerCase().includes(q.get('q')!.toLowerCase())) && q.get('type') !== 'dir');
      return json({ items, next_cursor: null, roots: [fixtureRoot.root_id] });
    }
    if (['/files/preview', '/files/raw', '/files/text'].includes(p) && method === 'GET') {
      const file = files.find(row => row.root_id === q.get('root_id') && row.rel === q.get('rel'));
      const artifact = file && artifacts?.[file.rel];
      if (!file || !artifact) return error(404, 'not_found', 'Fixture file not found.');
      if (p === '/files/preview') return json({ ...file, mime: artifact.mime });
      if (p === '/files/text') return json({ text: decode(artifact.base64), bytes: artifact.size, truncated: false, encoding: 'utf-8' });
      return new Response(bytes(artifact.base64), { headers: { 'Content-Type': artifact.mime } });
    }
    if (method === 'GET' && ['/mcp/servers', '/mcp/skills', '/mcp/tools', '/secrets'].includes(p)) return json({ items: [] });
    if (method === 'GET' && p === '/mcp/permissions') return json({ rules });
    if (method === 'PUT' && p === '/mcp/permissions' && Array.isArray(parsed)) {
      rules = parsed as PermissionRule[];
      return json({ rules });
    }
    if (method === 'GET' && p === '/mcp/export/targets') return json({ items: [{ kind: 'project', path: 'fixture/opencode.jsonc', exists: false, writable: false }, { kind: 'global', path: 'fixture/global/opencode.jsonc', exists: false, writable: false }] });
    if (method === 'GET' && p === '/mcp/export/preview') return json({ target: q.get('target'), path: 'fixture/opencode.jsonc', before_jsonc: '', after_jsonc: '{}', diff: '+ {}', warnings: [], blocked: true, block_reason: 'Fixture mode cannot write OpenCode configuration.' });
    if (method === 'POST' && p === '/system1/suggest-params') {
      const cmd = (capabilities?.commands as CapabilityCommand[] | undefined)?.find(row => row.id === body?.command);
      const available = asRecord(body?.current) ?? {};
      const param = cmd?.parameters.find(row => row.id in available && /^(number|integer)$/.test(row.type) && Number.isFinite(Number(row.default)));
      return json({ suggestions: param ? [{ param_id: param.id, value: Number(param.default), confidence: 1, reason: 'Demonstration only: selects the verified schema default.' }] : [], rejected: [], provider: 'fixture' });
    }
    if (method === 'GET' && p === '/settings') return json({ host: '127.0.0.1', log_level: 'info' });
    if (method === 'GET' && p === '/llm/config') return json({ provider: 'none', configured: false });
    if (method === 'GET' && p === '/system1/config') return json({ provider: 'heuristic', configured: false });
    if (method === 'GET' && p === '/images/routes') return json({ items: imageRoutes });
    return error(501, 'tool_unavailable', `Not implemented in fixture mode: ${method} ${p}`);
  };
}



