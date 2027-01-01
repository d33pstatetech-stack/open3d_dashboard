import { useCallback, useState, type FormEvent } from 'react';
import * as api from '@/api/endpoints';
import { setAuthToken } from '@/api/token';
import { Notice, Panel, message, useRemote } from './common';

const features = { image_fetch: 'Image URL fetching', llm: 'LLM harness', system1: 'System 1', mcp_export_global: 'Global OpenCode export', upload: 'File uploads' };
const secretNames = ['JEV_API_KEY', 'BIVIA_API_KEY', 'SCALEDOWN_API_KEY', 'MODAL_TOKEN_ID', 'MODAL_TOKEN_SECRET', 'ATLAS_API_KEY', 'LLM_API_KEY', 'SYSTEM1_API_KEY', 'MCP_REMOTE_TOKEN'];
export function Settings({ onReconnect }: { onReconnect: () => void }) {
  const [revision, revise] = useState(0);
  const load = useCallback(async () => { void revision; return Promise.allSettled([api.getSettings(), api.listRoots(), api.listSecrets()]); }, [revision]);
  const { data } = useRemote(load);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, string>>({});
  const testKey = async (name: string) => { setBusy(true); try { const r = await api.testSecret(name); setTestResults(prev => ({ ...prev, [name]: `${r.ok ? 'OK' : 'Not OK'} — ${r.detail}` })); } catch (e) { setTestResults(prev => ({ ...prev, [name]: message(e) })); } finally { setBusy(false); } };
  const operate = async (operation: () => Promise<unknown>, success: string) => { setBusy(true); setStatus(''); try { await operation(); setStatus(success); revise(i => i + 1); } catch (e) { setStatus(message(e)); } finally { setBusy(false); } };
  const [settingsResult, rootsResult, secretsResult] = data ?? [];
  const settings = settingsResult?.status === 'fulfilled' ? settingsResult.value : undefined;
  const roots = rootsResult?.status === 'fulfilled' ? rootsResult.value : [];
  const secrets = secretsResult?.status === 'fulfilled' ? secretsResult.value : [];
  function rootSubmit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const fields = new FormData(event.currentTarget); void operate(() => api.addRoot({ path: String(fields.get('path')), label: String(fields.get('label')) || undefined, writable: fields.has('writable') }), 'File root added.'); }
  return <div className="space-y-5">{status && <Notice>{status}</Notice>}<Panel title="Application settings">{settingsResult?.status === 'rejected' && <Notice>{message(settingsResult.reason)}</Notice>}{settings && <><p className="muted">{settings.host ?? 'Unknown host'}{settings.port ? `:${settings.port}` : ''} · Dark theme · Telemetry off</p><form key={revision} className="space-y-3" onSubmit={event => { event.preventDefault(); const fields = new FormData(event.currentTarget); void operate(() => api.patchSettings({ log_level: fields.get('level'), geomeshy: { binary: fields.get('binary') || null, browser_env: fields.get('browser_env') || null }, features: Object.fromEntries(Object.keys(features).flatMap(key => fields.get(key) ? [[key, fields.get(key) === 'on']] : [])) }), 'Settings saved.').then(onReconnect); }}><div className="grid-fields"><label className="field">Log level<select className="input" name="level" defaultValue={settings.log_level ?? 'info'}>{['debug', 'info', 'warn', 'error'].map(level => <option key={level}>{level}</option>)}</select></label><label className="field">GeoMeshy binary path<input className="input" name="binary" defaultValue={settings.geomeshy?.binary} /></label><label className="field">GeoMeshy browser environment<input className="input" name="browser_env" defaultValue={settings.geomeshy?.browser_env ?? ''} /></label>{Object.entries(features).map(([key, label]) => <label className="field" key={key}>{label}<select className="input" name={key} defaultValue={settings.features?.[key] === true ? 'on' : settings.features?.[key] === false ? 'off' : ''}><option value="">Keep current/default</option><option value="on">Enabled</option><option value="off">Disabled</option></select></label>)}</div>{settings.limits && <dl className="grid-fields">{Object.entries(settings.limits).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>}<button className="btn btn-primary" disabled={busy}>Save settings</button></form></>}
  <form className="space-y-2" onSubmit={e => { e.preventDefault(); const token = new FormData(e.currentTarget).get('token'); setAuthToken(typeof token === 'string' ? token.trim() : null); e.currentTarget.reset(); onReconnect(); }}><label className="field">API bearer token<input name="token" type="password" autoComplete="off" className="input" placeholder="Blank clears the stored token" /></label><button className="btn">Update API token</button></form></Panel>
  <Panel title="File roots">{rootsResult?.status === 'rejected' && <Notice>{message(rootsResult.reason)}</Notice>}
    <p className="muted">Register a directory on the server. Removing a root removes access, not files.</p><ul className="space-y-3">{roots.map(root => <li className="panel p-3 space-y-2" key={root.id}><p className="break-all">{root.label} · {root.path} · {root.exists ? root.writable ? 'Read / write' : 'Read-only' : 'Missing'}{root.protected && ' · Protected'}</p>{root.realpath && <p className="muted break-all">Canonical path: {root.realpath}</p>}<div className="toolbar"><form className="toolbar" onSubmit={event => { event.preventDefault(); const fields = new FormData(event.currentTarget); void operate(() => api.patchRoot(root.id, { label: String(fields.get('label')), writable: !root.protected && fields.has('writable') }), 'Root updated.'); }}><label className="field">Root label<input className="input" name="label" defaultValue={root.label} required /></label><label className="toolbar"><input name="writable" type="checkbox" defaultChecked={root.writable} disabled={root.protected} /> Writable</label><button className="btn" disabled={busy}>Update root</button></form><button className="btn btn-danger" disabled={busy} onClick={() => { if (window.confirm(`Remove access to ${root.label}? No files will be deleted.`)) void operate(() => api.deleteRoot(root.id), 'Root removed.'); }}>Remove root</button></div></li>)}</ul>
    <form className="space-y-3" onSubmit={rootSubmit}><div className="grid-fields"><label className="field">New root path<input className="input" name="path" required /></label><label className="field">New root label<input className="input" name="label" /></label></div><label className="toolbar"><input type="checkbox" name="writable" />Allow writes to this root</label><button className="btn btn-primary" disabled={busy}>Add file root</button></form>
  </Panel><Panel title="API keys & tokens">{secretsResult?.status === 'rejected' && <Notice>{message(secretsResult.reason)}</Notice>}
  <p className="muted">Write-only: stored on the server in <code>.3dcp/secrets</code> (mode 0600), never shown back (last-4 mask only), never in this browser, job argv, logs, or asset lineage. Environment variables with the same name also work and take precedence in status. Saving replaces the stored value.</p>
  <ul className="space-y-3">{secretNames.map(name => { const secret = secrets.find(row => row.name === name); return <li className="panel p-3 space-y-2" key={name}>
    <div className="toolbar"><strong>{secret?.label ?? name}</strong><code>{name}</code><span className="chip">{secret?.present ? `${secret.source === 'env' ? 'set via env' : 'stored'} ${secret.masked ?? ''}` : 'not set'}</span></div>
    {secret?.unlocks && <p className="muted">{secret.unlocks}</p>}
    {secret?.fallback && <p className="muted">{secret.fallback}</p>}
    <form className="toolbar" onSubmit={event => { event.preventDefault(); const value = String(new FormData(event.currentTarget).get('value') ?? ''); event.currentTarget.reset(); void operate(() => api.putSecret(name, value), `${name} saved on the server.`); }}>
      <label className="field">New value<input className="input" name="value" type="password" autoComplete="new-password" required placeholder={secret?.present ? 'Replace stored value' : 'Paste key/token'} /></label>
      <button className="btn btn-primary" disabled={busy}>Save {name}</button>
      <button className="btn" type="button" disabled={busy || !secret?.present} title={secret?.test_note ?? ''} onClick={() => void testKey(name)}>Test</button>
      <button className="btn btn-danger" type="button" disabled={busy || secret?.source !== 'file'} onClick={() => { if (window.confirm(`Delete stored ${name}?`)) void operate(() => api.deleteSecret(name), `${name} deleted.`); }}>Delete</button>
    </form>
    {secret?.test_note && <p className="muted">Test: {secret.test_note}</p>}
    {testResults[name] && <Notice>{testResults[name]}</Notice>}
  </li>; })}</ul></Panel><Providers /></div>;
}

function Providers() {
  const { data: llm, error: llmError } = useRemote(api.getLlmConfig);
  const { data: system, error: systemError } = useRemote(api.getSystem1Config);
  const [status, setStatus] = useState('');
  async function configure(event: FormEvent<HTMLFormElement>, isLlm: boolean) {
    event.preventDefault(); const fields = Object.fromEntries(new FormData(event.currentTarget));
    try { const result = await (isLlm ? api.putLlmConfig(fields) : api.putSystem1Config(fields)); setStatus(`${isLlm ? 'LLM' : 'System 1'} configuration saved${result.configured ? '.' : '; provider still needs setup.'}`); } catch (e) { setStatus(message(e)); }
  }
  return <Panel title="Provider setup">{status && <Notice>{status}</Notice>}{llmError && <Notice>LLM: {llmError}</Notice>}{systemError && <Notice>System 1: {systemError}</Notice>}
    {llm && <form className="space-y-3" onSubmit={e => void configure(e, true)}><h3 className="eyebrow">LLM</h3>{!llm.configured && <Notice>Configure a provider and add LLM_API_KEY when the provider requires a key.</Notice>}<div className="grid-fields"><label className="field">LLM provider<select className="input" name="provider" defaultValue={llm.provider}>{['none', 'openai-compatible', 'openrouter', 'anthropic', 'llama-cpp'].map(id => <option key={id}>{id}</option>)}</select></label><label className="field">LLM model<input className="input" name="model" defaultValue={llm.model} /></label><label className="field">LLM base URL<input type="url" className="input" name="base_url" defaultValue={llm.base_url} /></label></div><button className="btn">Save LLM provider</button></form>}
    {system && <form className="space-y-3" onSubmit={e => void configure(e, false)}><h3 className="eyebrow">System 1</h3>{!system.configured && <Notice>Choose the local heuristic or configure a supported provider and add SYSTEM1_API_KEY.</Notice>}<div className="grid-fields"><label className="field">System 1 provider<select className="input" name="provider" defaultValue={system.provider}>{['heuristic', 'typesafe-jev', 'span-02', 'cloudflare-clef', 'gemini-decision-2', 'local-encoder'].map(id => <option key={id}>{id}</option>)}</select></label><label className="field">System 1 model<input className="input" name="model" defaultValue={system.model} /></label><label className="field">System 1 base URL<input type="url" className="input" name="base_url" defaultValue={system.base_url} /></label></div><button className="btn">Save System 1 provider</button></form>}
  </Panel>;
}

