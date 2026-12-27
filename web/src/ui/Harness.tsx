import { useEffect, useState, type FormEvent } from 'react';
import type { ImageRouteSpec, Job } from '@shared/contract';
import * as api from '@/api/endpoints';
import { openSse } from '@/api/sse';
import type { ImageView, LlmSession, PathRef, ToolView } from '@/api/wire';
import { Json, Notice, Panel, message, useRemote } from './common';
import { PathPicker, scriptWarning } from './Commands';

export const routeBNote = 'Visual reference for the model that writes `.geo`/`.rhai` code. GeoMeshy itself never reads the image.';
export function Images({ tool, adapter, images, onImage, remove, onJob }: { tool: string; adapter?: ToolView; images: ImageView[]; onImage: (image: ImageView) => void; remove: (id: string) => void; onJob: (job: Job) => void }) {
  const [routes, setRoutes] = useState<ImageRouteSpec[]>();
  const [diagnostic, setDiagnostic] = useState('');
  const [status, setStatus] = useState(''); const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(''); const [upload, setUpload] = useState<File>(); const [reference, setReference] = useState(''); const [confirmed, setConfirmed] = useState(false);
  useEffect(() => { let active = true; api.listImageRoutes(tool).then(rows => { if (active) setRoutes(rows as ImageRouteSpec[]); }, e => { if (active) setDiagnostic(message(e)); }); return () => { active = false; }; }, [tool]);
  const route = (routes ?? adapter?.imageRoutes)?.find(row => row.id === 'A');
  async function operate(action: () => Promise<void>) { setBusy(true); setStatus(''); try { await action(); } catch (e) { setStatus(message(e)); } finally { setBusy(false); } }
  return <div className="space-y-5"><Panel title="A · Experimental Python"><Notice>Experimental Python pipeline — not part of GeoMeshy, unavailable unless a preconfigured environment is detected.</Notice><p>{route?.reason || 'No experimental Python pipeline detected. Configure an environment on the server and check adapter health.'}</p>{route?.requirements?.length ? <ul className="list-disc pl-5">{route.requirements.map(text => <li key={text}>{text}</li>)}</ul> : null}{diagnostic && <p className="muted">Route status: {diagnostic}</p>}
    {route?.available && route.run && <><label className="field">Experimental pipeline image<select className="input" value={reference} onChange={e => setReference(e.target.value)}><option value="">Select previously added image</option>{images.map(image => <option key={image.id} value={image.id}>{image.name ?? image.id}</option>)}</select></label><label className="toolbar"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />I approve running this experimental pipeline</label></>}
    <button className="btn" disabled={!route?.available || !route.run || !reference || !confirmed || busy} onClick={() => { if (route?.run && confirmed) void operate(async () => { if (route.run) onJob(await api.runImageRouteA({ image_id: reference, pipeline: route.run.pipeline, confirm_untrusted: true })); }); }}>Run experimental pipeline</button>
  </Panel><Panel title="B · LLM visual reference"><p>{routeBNote}</p><div className="grid-fields"><form className="space-y-2" onSubmit={e => { e.preventDefault(); if (upload) void operate(async () => onImage(await api.uploadImage(upload))); }}><label className="field">Reference image file<input className="input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => setUpload(e.target.files?.[0])} /></label><button className="btn" disabled={!upload || busy}>Upload reference</button></form><form className="space-y-2" onSubmit={e => { e.preventDefault(); if (url.trim()) void operate(async () => onImage(await api.fetchImage(url.trim()))); }}><label className="field">Reference image URL<input className="input" type="url" value={url} onChange={e => setUrl(e.target.value)} required /></label><button className="btn" disabled={!url || busy}>Fetch reference URL</button></form></div>
  {status && <Notice>{status}</Notice>}<ul>{images.map(image => <li className="toolbar my-2" key={image.id}>{image.name ?? image.id} <span className="chip">{image.bytes} bytes</span><button className="btn" disabled={busy} onClick={() => void operate(async () => { await api.deleteImage(image.id); remove(image.id); })}>Remove reference</button></li>)}</ul><a className="underline" href="#harness">Open LLM harness</a></Panel><Panel title="C · Future adapters"><p>Future adapter — not implemented.</p></Panel></div>;
}

export function Harness({ tool, images, preview }: { tool: string; images: ImageView[]; preview: (file: PathRef) => void }) {
  const { data: config, error: configError } = useRemote(api.getLlmConfig);
  const { data: roots = [], error: rootsError } = useRemote(api.listRoots);
  const [mode, setMode] = useState('draft');
  const [target, setTarget] = useState<PathRef>(); const [baseline, setBaseline] = useState<PathRef>(); const [candidate, setCandidate] = useState<PathRef>();
  const [refs, setRefs] = useState<string[]>([]);
  const [jobId, setJobId] = useState('');
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState<{ content: string; destination: PathRef }>();
  const [result, setResult] = useState<unknown>(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<LlmSession>(); const [events, setEvents] = useState<unknown[]>([]);
  useEffect(() => {
    if (!session?.id) return;
    const id = session.id;
    let active = true;
    const stream = openSse({ path: api.llmSessionEventsPath(id), onEvent(event, data) { if (active && event !== 'ping') setEvents(previous => [...previous.slice(-39), { event, data }]); }, onClose(reason) { if (active && reason === 'done') void api.getLlmSession(id).then(value => { if (active) setSession(value); }, e => { if (active) setError(message(e)); }); } });
    return () => { active = false; stream.close(); };
  }, [session?.id]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setResult(undefined); setDraft(undefined); setBusy(true);
    const fields = new FormData(event.currentTarget);
    const references = refs.filter(id => images.some(image => image.id === id)).map(image_id => ({ image_id }));
    try {
      if (mode === 'draft' && target?.rel) {
        const response = await api.draftModel({ tool_id: tool, description: String(fields.get('description')), kind: fields.get('kind') === 'rhai' ? 'rhai' : 'geo', target, references });
        if (!response.content?.trim()) throw new Error('The API returned no generated code. Check whether the configured server supports provider-backed drafting.');
        setDraft({ content: response.content, destination: target }); setResult({ rationale: response.rationale, warnings: response.warnings });
      } else if (mode === 'critique' && baseline?.rel && candidate?.rel) setResult(await api.critiqueModels({ tool_id: tool, baseline, candidate, images: references }));
      else if (mode === 'diagnose' && jobId.trim()) setResult(await api.diagnoseJob(jobId.trim()));
      else if (mode === 'session' && target?.root_id && baseline?.rel && consent) { setEvents([]); setSession(await api.createLlmSession({ tool_id: tool, workspace_root_id: target.root_id, base_model: baseline, iterations: Number(fields.get('iterations')), references })); }
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  const ready = mode === 'draft' ? target?.rel : mode === 'critique' ? baseline?.rel && candidate?.rel : mode === 'diagnose' ? jobId.trim() : target?.root_id && baseline?.rel && consent;
  return <Panel title="LLM harness">{(configError || !config?.configured) && <Notice>{configError || 'No LLM provider configured. Choose a provider and add its key if required.'} <a className="underline" href="#settings">Open provider settings</a></Notice>}{rootsError && <Notice>{rootsError}</Notice>}
  <div className="toolbar" role="group" aria-label="LLM workflow">{['Draft', 'Critique', 'Diagnose', 'Session'].map(name => <button className={`btn ${mode === name.toLowerCase() ? 'btn-primary' : ''}`} aria-pressed={mode === name.toLowerCase()} key={name} onClick={() => { setMode(name.toLowerCase()); setResult(undefined); setDraft(undefined); setConsent(false); }}>{name}</button>)}</div>
  <form className="space-y-3" onSubmit={submit}>
    {(mode === 'draft' || mode === 'session') && <PathPicker label="Draft destination" roots={roots} value={target} onChange={setTarget} writable />}
    {mode === 'draft' && <><label className="field">Model description<textarea className="input min-h-24" name="description" required /></label><label className="field">Draft language<select name="kind" className="input"><option value="geo">Geo</option><option value="rhai">Rhai</option></select></label></>}
    {(mode === 'critique' || mode === 'session') && <PathPicker label="Baseline model" roots={roots} value={baseline} onChange={setBaseline} ext=".geo,.rhai,.glb,.json" />}
    {mode === 'critique' && <PathPicker label="Candidate model" roots={roots} value={candidate} onChange={setCandidate} ext=".geo,.rhai,.glb,.json" />}
    {mode === 'diagnose' && <label className="field">Job ID<input className="input" value={jobId} onChange={e => setJobId(e.target.value)} required /></label>}
    {mode !== 'diagnose' && <fieldset><legend>Route B references</legend><p className="muted">{routeBNote} <a className="underline" href="#images">Add an image</a>.</p>{images.map(image => <label className="toolbar" key={image.id}><input type="checkbox" checked={refs.includes(image.id)} onChange={e => setRefs(previous => e.target.checked ? [...previous, image.id] : previous.filter(id => image.id !== id))} />{image.name ?? image.id}</label>)}</fieldset>}
    {mode === 'session' && <><label className="field">Maximum iterations<input name="iterations" className="input" type="number" min="1" defaultValue="1" required /></label><Notice>{scriptWarning} {baseline?.rel}</Notice><label className="toolbar"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />I reviewed the baseline and approve starting the session</label></>}
    <button className="btn btn-primary" disabled={busy || !config?.configured || !ready}>{mode === 'draft' ? 'Draft model code' : mode === 'critique' ? 'Critique models' : mode === 'diagnose' ? 'Diagnose job' : 'Start LLM session'}</button>
  </form>{error && <Notice>{error}</Notice>}{result !== undefined && <Json value={result} />}{draft && <><Notice>{scriptWarning}</Notice><pre className="payload" aria-label="Read-only drafted source">{draft.content}</pre><button className="btn" onClick={() => preview(draft.destination)}>Preview draft file</button></>}
  {session && <><p>Session {session.id} · {session.state}</p><button className="btn btn-danger" disabled={['done', 'cancelled', 'failed'].includes(session.state)} onClick={() => void api.cancelLlmSession(session.id).then(() => api.getLlmSession(session.id)).then(setSession, e => setError(message(e)))}>Cancel LLM session</button><Json value={events} /></>}
  </Panel>;
}

