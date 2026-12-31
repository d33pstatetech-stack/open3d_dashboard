import { useCallback, useRef, useState, type FormEvent } from 'react';
import type { PermissionRule } from '@shared/contract';
import * as api from '@/api/endpoints';
import type { ExportPreview, McpServerView, SkillView, ToolEntryView } from '@/api/wire';
import { Json, Notice, Panel, message, useRemote } from './common';
import { EcosystemRegistry } from './Ecosystem';

export function Registry() {
  const [revision, refresh] = useState(0);
  const load = useCallback(async () => { void revision; return Promise.allSettled([api.listMcpServers(), api.listSkills(), api.listMcpTools()]); }, [revision]);
  const { data } = useRemote(load);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<McpServerView>();
  async function operate(action: () => Promise<unknown>, success: string) {
    setBusy(true); setStatus('');
    try { await action(); setStatus(success); refresh(n => n + 1); }
    catch (e) { setStatus(message(e)); } finally { setBusy(false); }
  }
  function test(row: McpServerView) {
    void operate(async () => {
      const result = await api.testMcpServer(row.name);
      if (!result.ok) throw new Error(typeof result.error === 'string' ? result.error : result.error?.message ?? result.detail ?? 'Connection test failed.');
    }, `${row.name}: connection test passed.`);
  }
  function submitServer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
    void operate(async () => {
      const type = String(fields.get('type'));
      const connection = String(fields.get('connection')).trim();
      const input = { name: String(fields.get('name')).trim(), type, protocol: fields.get('protocol'), disabled: !fields.has('enabled'), ...(type === 'local' ? { command: connection.split('\n').map(s => s.trim()).filter(Boolean) } : { url: connection }) };
      if (!input.name || !connection) throw new Error('Enter a server name and connection.');
      if (type === 'remote') { const url = new URL(connection); if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Enter an HTTP(S) URL without credentials.'); }
      if (editing) await api.patchMcpServer(editing.name, input); else await api.createMcpServer(input);
      form.reset(); setEditing(undefined);
    }, 'MCP server saved.');
  }
  function addEntry(event: FormEvent<HTMLFormElement>, kind: 'skill' | 'tool') {
    event.preventDefault(); const form = event.currentTarget; const fields = Object.fromEntries(new FormData(form));
    void operate(async () => { if (kind === 'skill') await api.createSkill(fields); else await api.createMcpTool(fields); form.reset(); }, `${kind === 'skill' ? 'Skill' : 'Tool entry'} added.`);
  }
  function updateEntry(row: SkillView | ToolEntryView, kind: 'skill' | 'tool', remove = false) {
    if (remove && !window.confirm(`Remove this ${kind} registry entry?`)) return;
    void operate(() => kind === 'skill' ? remove ? api.deleteSkill(row.id) : api.patchSkill(row.id, { enabled: !row.enabled }) : remove ? api.deleteMcpTool(row.id) : api.patchMcpTool(row.id, { enabled: !row.enabled }), remove ? 'Entry removed.' : 'Entry updated.');
  }
  return <div className="space-y-5"><EcosystemRegistry /><Panel title="MCP, skills & tools"><p className="muted">Inspect registered integrations and their status. Store credentials through Settings, not in registry entries.</p><button className="btn" onClick={() => refresh(n => n + 1)}>Refresh registry</button>
    {!data && <p>Loading registry…</p>}{data?.map((result, index) => <section className="space-y-2" key={index}><h3 className="eyebrow">{['MCP servers', 'Skills', 'Permission targets'][index]}</h3>{result.status === 'rejected' ? <Notice>{message(result.reason)}</Notice> : result.value.length === 0 ? <p>No entries registered.</p> : <ul className="space-y-2">{result.value.map(row => <li className="toolbar" key={row.id}><strong>{'name' in row ? row.name : row.label || row.action}</strong>{'disabled' in row && <><span className="chip">{row.disabled ? 'Disabled' : row.type}</span><button className="btn" disabled={busy || row.disabled} onClick={() => test(row)}>Test {row.name}</button><button className="btn" disabled={busy || row.builtin || row.placeholder} onClick={() => setEditing(row)}>Edit {row.name}</button><button className="btn" disabled={busy || row.builtin || row.placeholder} onClick={() => { if (window.confirm(`Remove ${row.name} from the registry?`)) void operate(() => api.deleteMcpServer(row.name), 'MCP server removed.'); }}>Remove {row.name}</button></>}{'enabled' in row && <><span className="chip">{row.enabled ? 'Enabled' : 'Disabled'}</span><button className="btn" disabled={busy} onClick={() => updateEntry(row, index === 1 ? 'skill' : 'tool')}>{row.enabled ? 'Disable' : 'Enable'}</button><button className="btn" disabled={busy} onClick={() => updateEntry(row, index === 1 ? 'skill' : 'tool', true)}>Remove entry</button></>}</li>)}</ul>}</section>)}
    <details open={editing ? true : undefined}><summary>{editing ? `Edit MCP server: ${editing.name}` : 'Add MCP server'}</summary><form key={editing?.id ?? 'add'} className="mt-3 space-y-3" onSubmit={submitServer}><div className="grid-fields"><label className="field">Server name<input className="input" name="name" defaultValue={editing?.name} readOnly={Boolean(editing)} required /></label><label className="field">Server type<select className="input" name="type" defaultValue={editing?.type ?? 'local'}><option>local</option><option>remote</option></select></label><label className="field">Server protocol<select className="input" name="protocol" defaultValue={editing?.protocol ?? 'auto'}><option>auto</option><option>legacy</option><option>2026-07-28</option></select></label><label className="field">Local argv (one token per line) or remote URL<textarea className="input" name="connection" defaultValue={editing?.type === 'remote' ? editing.url : editing?.command?.join('\n')} required /></label></div><label className="toolbar"><input type="checkbox" name="enabled" defaultChecked={editing ? !editing.disabled : false} />Enable server</label><div className="toolbar"><button className="btn" disabled={busy}>Save MCP server</button>{editing && <button type="button" className="btn" onClick={() => setEditing(undefined)}>Cancel server edit</button>}</div></form></details>
    <details><summary>Add skill</summary><form className="mt-3 space-y-3" onSubmit={e => addEntry(e, 'skill')}><div className="grid-fields"><label className="field">Skill name<input className="input" name="name" required /></label><label className="field">Skill description<input className="input" name="description" /></label><label className="field">Skill source<select className="input" name="source"><option>path</option><option>url</option></select></label><label className="field">Skill location<input className="input" name="location" required /></label></div><button className="btn" disabled={busy}>Register skill</button></form></details>
    <details><summary>Add permission target</summary><form className="mt-3 space-y-3" onSubmit={e => addEntry(e, 'tool')}><div className="grid-fields"><label className="field">Tool entry name<input className="input" name="name" required /></label><label className="field">Tool entry description<input className="input" name="description" /></label><label className="field">Permission action<input className="input" name="action" required /></label><label className="field">Resource pattern<input className="input" name="resource_pattern" defaultValue="*" required /></label></div><button className="btn" disabled={busy}>Register permission target</button></form></details>
    {status && <Notice>{status}</Notice>}
  </Panel><Permissions /><Export /></div>;
}
function matches(pattern: string, value: string) {
  // Only the documented wildcard syntax. Dynamic programming avoids regex backtracking.
  let previous = Array.from({ length: value.length + 1 }, (_, i) => i === 0);
  for (const token of pattern) {
    const next = [token === '*' && previous[0]];
    for (let index = 1; index <= value.length; index++) next[index] = token === '*' ? Boolean(previous[index] || next[index - 1]) : Boolean(previous[index - 1] && (token === '?' || token === value[index - 1]));
    previous = next;
  }
  return previous[value.length];
}
function Permissions() {
  const { data, error } = useRemote(api.getPermissions);
  const [edited, setEdited] = useState<PermissionRule[]>();
  const rules = edited ?? data?.rules ?? [];
  const [action, setAction] = useState(''); const [resource, setResource] = useState('');
  const [status, setStatus] = useState(''); const [busy, setBusy] = useState(false);
  function update(index: number, patch: Partial<PermissionRule>) { setEdited(rules.map((row, i) => index === i ? { ...row, ...patch } : row)); }
  function move(index: number, delta: number) { const next = [...rules]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; setEdited(next); }
  const chain = [...(data?.base ?? []), ...rules];
  const simulated = chain.reduce<{ rule: PermissionRule; index: number } | undefined>((winner, rule, index) => matches(rule.action, action) && matches(rule.resource, resource) ? { rule, index } : winner, undefined);
  async function save(apply: boolean) { setBusy(true); try { const invalid = rules.findIndex(rule => !rule.action.trim() || !rule.resource.trim()); if (invalid >= 0) setStatus(`Rule ${invalid + 1}: action and resource are required.`); else if (apply) { setEdited((await api.putPermissions(rules)).rules); setStatus('Permissions saved.'); } else setStatus('Local checks passed. The server validates again on save.'); } catch (e) { setStatus(message(e)); } finally { setBusy(false); } }
  return <Panel title="Ordered permissions"><p className="muted">Last matching rule wins. Simulate a request before saving; the simulator never executes an action.</p>{error && <Notice>{error}</Notice>}{data && <><ol className="space-y-3">{rules.map((rule, i) => <li key={i} className="panel p-3"><div className="grid-fields"><label className="field">Rule {i + 1} action<input className="input" maxLength={255} value={rule.action} onChange={e => update(i, { action: e.target.value })} /></label><label className="field">Rule {i + 1} resource<input className="input" maxLength={1024} value={rule.resource} onChange={e => update(i, { resource: e.target.value })} /></label><label className="field">Rule {i + 1} effect<select className="input" value={rule.effect} onChange={e => update(i, { effect: e.target.value as PermissionRule['effect'] })}><option>ask</option><option>deny</option><option>allow</option></select></label><div className="toolbar self-end"><button className="btn" aria-label={`Move rule ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button><button className="btn" aria-label={`Move rule ${i + 1} down`} disabled={i === rules.length - 1} onClick={() => move(i, 1)}>↓</button><button className="btn" aria-label={`Remove rule ${i + 1}`} onClick={() => setEdited(rules.filter((_, j) => i !== j))}>Remove</button></div></div></li>)}</ol>
    <div className="toolbar"><button className="btn" onClick={() => setEdited([...rules, { action: '*', resource: '*', effect: 'ask' }])}>Add permission rule</button><button className="btn" disabled={busy} onClick={() => void save(false)}>Validate rules</button><button className="btn btn-primary" disabled={busy || !edited} onClick={() => void save(true)}>Save permissions</button></div></>}
    <div className="grid-fields"><label className="field">Simulate action<input maxLength={255} className="input" value={action} onChange={e => setAction(e.target.value)} /></label><label className="field">Simulate resource<input maxLength={1024} className="input" value={resource} onChange={e => setResource(e.target.value)} /></label></div><output className="block" aria-live="polite">{!action ? 'Enter an action to simulate.' : simulated ? `${simulated.rule.effect.toUpperCase()} · matching rule ${simulated.index + 1}` : 'No matching rule; server defaults apply.'}</output>{data?.base?.length ? <details><summary>Read-only OpenCode base rules</summary><Json value={data.base} /></details> : null}{action && chain.length > 0 && <details><summary>Evaluated permission chain</summary><ul>{chain.map((row, index) => <li key={index}>{index + 1}. <code>{row.action} · {row.resource}</code> — {matches(row.action, action) && matches(row.resource, resource) ? `match (${row.effect})` : 'no match'}</li>)}</ul></details>}{status && <Notice><span className="whitespace-pre-line">{status}</span></Notice>}
  </Panel>;
}

function Export() {
  const { data, error } = useRemote(api.listExportTargets);
  const [target, setTarget] = useState<'project' | 'global'>('project');
  const [preview, setPreview] = useState<ExportPreview>(); const [previewGlobal, setPreviewGlobal] = useState(false);
  const [status, setStatus] = useState(''); const [ack, setAck] = useState(false); const [confirmed, setConfirmed] = useState(false); const [busy, setBusy] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  async function open() { setBusy(true); setStatus(''); try { const diff = await api.previewExport(target, target === 'global' && previewGlobal);
    setPreview(diff); setConfirmed(false); setAck(false); modal.current?.showModal(); } catch (e) { setStatus(message(e)); } finally { setBusy(false); } }
  async function apply(event: FormEvent) {
    event.preventDefault(); if (!preview?.sha256 || !confirmed || preview.blocked || target === 'global' && !ack) return;
    setBusy(true); setStatus(''); try { const result = await api.applyExport({ target, confirm: true, expected_sha256: preview.sha256, ...(ack && target === 'global' ? { acknowledge_global_write: true } : {}) }); setStatus(`Exported to ${result.written_path}${result.backup_path ? `; backup: ${result.backup_path}` : ''}.`); modal.current?.close(); } catch (e) { setStatus(message(e)); } finally { setBusy(false); }
  }
  return <Panel title="OpenCode export"><p className="muted">Review a configuration diff before writing to disk.</p>{error && <Notice>{error}</Notice>}<label className="field">Export target<select className="input" value={target} onChange={e => setTarget(e.target.value === 'global' ? 'global' : 'project')}><option value="project">Project</option><option value="global">Global</option></select></label>{data?.filter(row => row.kind === target).map(row => <p key={row.kind} className="break-all">{row.path} · {row.writable ? 'Writable' : row.blockedReason || 'Read-only'}</p>)}{target === 'global' && <label className="toolbar"><input type="checkbox" checked={previewGlobal} onChange={e => setPreviewGlobal(e.target.checked)} />Review global export</label>}<button className="btn" disabled={busy || target === 'global' && !previewGlobal} onClick={() => void open()}>Preview export diff</button>{status && <Notice>{status}</Notice>}
    <dialog ref={modal} aria-labelledby="export-title" className="panel w-[min(90vw,54rem)] p-5 text-ink-100 backdrop:bg-ink-950/75"><form className="space-y-4" onSubmit={apply}><div className="toolbar justify-between"><h3 id="export-title" className="text-lg">Export diff</h3><button type="button" className="btn" onClick={() => modal.current?.close()}>Close export diff</button></div>{preview && <><p className="break-all">{preview.path}</p>{preview.blocked && <Notice>{preview.blockReason ?? 'Export blocked.'}</Notice>}{!preview.sha256 && !preview.blocked && <Notice>The API did not return a preview fingerprint. Applying this diff is disabled.</Notice>}{preview.warnings.map((warning, i) => <Notice key={i}>{warning}</Notice>)}{typeof preview.diff === 'string' ? <pre className="payload">{preview.diff}</pre> : <Json value={preview.diff} />}<details><summary>Before / after configuration</summary><div className="grid-fields"><pre className="payload">{preview.before}</pre><pre className="payload">{preview.after}</pre></div></details></>}
    {status && <Notice>{status}</Notice>}<label className="toolbar"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />I reviewed this diff</label>{target === 'global' && <label className="toolbar"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} />Acknowledge global configuration write</label>}<button className="btn btn-primary" disabled={busy || !confirmed || !preview?.sha256 || preview.blocked || target === 'global' && !ack}>Apply export</button></form></dialog>
  </Panel>;
}


