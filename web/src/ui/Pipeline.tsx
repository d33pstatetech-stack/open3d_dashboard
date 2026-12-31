import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api/client';
import { Notice, Panel, message } from './common';
import { lazy, Suspense } from 'react';
const Mesh = lazy(() => import('./Mesh'));

type Stage = { stage_id: string; job_id: string | null; status: string; output: string | null; cost_usd_est: number };
type Asset = { slug: string; name: string; brief: string; reference: string | null; stages: Stage[] };

export default function Pipeline() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [selected, setSelected] = useState<Asset | null>(null);
  const [name, setName] = useState('');
  const [brief, setBrief] = useState('');
  const [error, setError] = useState('');
  const [glb, setGlb] = useState<ArrayBuffer | null>(null);
  const [route, setRoute] = useState<any>(null);
  const [decisions, setDecisions] = useState<any>(null);
  const [assetType, setAssetType] = useState('character');
  const [world, setWorld] = useState<any>(null);
  const [worldError, setWorldError] = useState('');
  useEffect(() => { void apiRequest('/pipeline/world/workflow')
    .then(r => setWorld(r.data))
    .catch(e => setWorldError(message(e))); }, []);
  useEffect(() => { void apiRequest('/pipeline/decisions/status').then(r => setDecisions(r.data)).catch(() => {}); }, []);
  const runRoute = async () => {
    try {
      const { data } = await apiRequest('/pipeline/route', { method: 'POST', body: {
        brief: selected?.brief ?? brief, asset_slug: selected?.slug,
        constraints: { asset_type: assetType, quality_target: 'standard', interaction: 'gates' } } });
      setRoute(data);
    } catch (e) { setError(message(e)); }
  };
  const timer = useRef<number>();

  const refresh = useCallback(async (slug?: string) => {
    try {
      const { data } = await apiRequest<{ items: Asset[] }>('/pipeline/assets');
      setAssets(data?.items ?? []);
      const target = slug ?? selected?.slug;
      if (target) {
        const one = await apiRequest<Asset>(`/pipeline/assets/${target}`);
        setSelected(one.data);
      }
    } catch (e) { setError(message(e)); }
  }, [selected?.slug]);

  useEffect(() => { void refresh(); }, []); // eslint-disable-line
  useEffect(() => {
    const running = selected?.stages.some(s => ['starting', 'running', 'queued'].includes(s.status));
    if (!running) return;
    timer.current = window.setInterval(() => void refresh(selected?.slug), 3000);
    return () => window.clearInterval(timer.current);
  }, [selected, refresh]);

  const create = async () => {
    try {
      const { data } = await apiRequest<Asset>('/pipeline/assets', { method: 'POST', body: { name, brief } });
      setName(''); setBrief(''); await refresh(data?.slug);
    } catch (e) { setError(message(e)); }
  };
  const uploadRef = async (file: File) => {
    if (!selected) return;
    const form = new FormData(); form.append('file', file);
    try { await apiRequest(`/pipeline/assets/${selected.slug}/reference`, { method: 'POST', form }); await refresh(selected.slug); }
    catch (e) { setError(message(e)); }
  };
  const run = async (stage: Stage) => {
    if (!selected) return;
    if (stage.cost_usd_est > 0 && !window.confirm(`Run ${stage.stage_id}? Estimated Modal cost ~$${stage.cost_usd_est}.`)) return;
    try {
      await apiRequest(`/pipeline/assets/${selected.slug}/stages/${stage.stage_id}/run`,
        { method: 'POST', body: { confirm_spend: stage.cost_usd_est > 0 } });
      await refresh(selected.slug);
    } catch (e) { setError(message(e)); }
  };
  const view = async (stage: Stage) => {
    if (!selected || !stage.output) return;
    try {
      const res = await fetch(`/api/pipeline/assets/${selected.slug}/file?rel=${encodeURIComponent(stage.output)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setGlb(await res.arrayBuffer());
    } catch (e) { setError(message(e)); }
  };

  return <div className="space-y-5">
    {error && <Notice>{error}</Notice>}
    <Panel title="New asset">
      <div className="toolbar">
        <input aria-label="Asset name" placeholder="Name (e.g. trench mouse)" value={name} onChange={e => setName(e.target.value)} />
        <input aria-label="Brief" placeholder="Brief / spec" value={brief} onChange={e => setBrief(e.target.value)} />
        <button className="btn btn-primary" disabled={!name} onClick={() => void create()}>Create</button>
      </div>
    </Panel>
    <Panel title="Assets">
      <div className="toolbar">{assets.map(a =>
        <button key={a.slug} className={`btn ${selected?.slug === a.slug ? 'btn-primary' : ''}`}
          onClick={() => void refresh(a.slug)}>{a.name}</button>)}
        {!assets.length && <span className="muted">No assets yet.</span>}</div>
    </Panel>
    <Panel title="Tool router + decision layer">
      <div className="toolbar">
        <select aria-label="Asset type" value={assetType} onChange={e => setAssetType(e.target.value)}>
          {['character','creature','prop','weapon','vehicle','building','environment','mechanical','world'].map(t =>
            <option key={t} value={t}>{t}</option>)}
        </select>
        <button className="btn" onClick={() => void runRoute()}>Route phases (auto)</button>
        {decisions && <span className="muted">providers: {Object.entries(decisions.configured)
          .map(([k, v]) => `${k}=${v ? 'key' : 'fallback'}`).join(' · ')}</span>}
      </div>
      {route?.picks?.map((pick: any) => <div key={pick.phase}>
        <p className="muted">
          <strong>{pick.phase}</strong>: {pick.tool_id ?? 'none'}{' '}
          {pick.status && <span className="chip">{pick.status}</span>}{' '}
          {pick.conflict && <span className="chip">{pick.conflict}</span>} — {pick.why}
          {pick.runner_up ? ` (fallback ${pick.runner_up}${pick.runner_up_status ? `, ${pick.runner_up_status}` : ''})` : ''}</p>
        {pick.warnings?.map((w: string) => <Notice key={w}>{w}</Notice>)}
      </div>)}
      {route?.decision && <p className="muted">decision: {route.decision.decider} / {route.decision.outcome}</p>}
    </Panel>
    <Panel title="World workflow (SDF scene graph)">
      {worldError
        ? <Notice>World workflow failed to load: {worldError}</Notice>
        : <p className="muted">{world?.principle ?? 'Loading world workflow…'}</p>}
      <ol className="grid gap-2">{world?.stages?.map((stage: any) =>
        <li key={stage.id} className="rounded-lg border border-ink-700 p-3">
          <strong>{stage.label}</strong>{' '}
          <span className="chip">{stage.status}</span>{' '}
          <span className="chip">{stage.tool_id}</span>
          {stage.conflict && <> <span className="chip">{stage.conflict}</span></>}
          <p className="muted" style={{ marginTop: 6 }}>{stage.notes}</p>
          <p className="muted" style={{ marginTop: 6 }}>
            in: {stage.inputs.join(', ')} · out: {stage.outputs.join(', ')}</p>
        </li>)}</ol>
    </Panel>
    {selected && <Panel title={selected.name}>
      <p className="muted">{selected.brief} · reference: {selected.reference ?? 'none'}</p>
      <div className="toolbar">
        <label className="btn">Upload reference image
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden
            onChange={e => { const f = e.target.files?.[0]; if (f) void uploadRef(f); }} /></label>
      </div>
      <ol className="space-y-2">{selected.stages.map(stage =>
        <li key={stage.stage_id} className="toolbar">
          <strong>{stage.stage_id}</strong><span>{stage.status}</span>
          {stage.cost_usd_est > 0 && <span className="muted">~${stage.cost_usd_est}</span>}
          <button className="btn" onClick={() => void run(stage)}>Run</button>
          {stage.output && stage.status === 'succeeded' &&
            <button className="btn" onClick={() => void view(stage)}>View GLB</button>}
          {stage.job_id && <span className="muted">job {stage.job_id} (logs in Jobs drawer)</span>}
        </li>)}</ol>
      {glb && <Suspense fallback={<p>Loading viewer…</p>}><Mesh bytes={glb} kind="glb" /></Suspense>}
    </Panel>}
  </div>;
}
