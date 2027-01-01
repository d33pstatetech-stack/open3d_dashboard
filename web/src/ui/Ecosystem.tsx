import { useCallback, useState } from 'react';
import {
  ecoActionsStatus, ecoAiCancelJob, ecoAiCreateJob, ecoAiDownload, ecoAiGetJob, ecoAiModels,
  ecoPolyhavenDownload, ecoPolyhavenFiles, ecoPolyhavenSearch,
  ecoRegistry, ecoRegistryExportPreview, ecoRunAction, listRoots,
  type EcoAiJob,
} from '@/api/endpoints';
import type { PathRef } from '@/api/wire';
import { Json, Notice, Panel, message, useRemote } from './common';
import { Glossed, Term } from './Term';
import { numericImpact } from './ecosystem-glossary';

const ext = (rel: string) => rel.split('.').at(-1)?.toLowerCase() ?? '';

/** Actual Blender MCPs only — every other MCP registry entry renders
 * under its own heading, never as a Blender option. */
const BLENDER_MCP_IDS = ['mcp-for-blender', 'rust-blender-mcp'];

// ------------------------------------------------------------ Actions drawer
export function ActionsDrawer({ selected }: { selected: PathRef }) {
  const load = useCallback(() => ecoActionsStatus(), []);
  const { data: statuses, error } = useRemote(load);
  const [ratio, setRatio] = useState(0.5);
  const [holeFill, setHoleFill] = useState(true);
  const [tool, setTool] = useState('cmgen');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const e = ext(selected.rel);
  const meshLike = ['glb', 'gltf', 'obj', 'stl', 'ply'].includes(e);
  const pipeLike = e === 'pipe';
  const m2mOk = ['glb', 'gltf'].includes(e);
  async function run(action: string, params: Record<string, unknown> = {}) {
    setBusy(true); setResult('');
    try {
      const r = await ecoRunAction({ action, root_id: selected.root_id, rel: selected.rel, params });
      setResult(JSON.stringify(r, null, 2));
      if (typeof r.launch_url === 'string') window.open(r.launch_url, '_blank', 'noopener,noreferrer');
    } catch (err) { setResult(message(err)); } finally { setBusy(false); }
  }
  const status = (id: string) => statuses?.find(s => s.id === id);
  const bypass = (id: string) => {
    const s = status(id);
    return s && !s.configured
      ? <Notice>{s.detail}. {s.setup}</Notice> : null;
  };
  return <Panel title="Actions">
    <p className="muted">Originals are never overwritten — outputs are deterministic siblings
      (<code>&lt;name&gt;_fixed.glb</code>) in the same allowlisted root.</p>
    {error && <Notice>{error}</Notice>}
    <h3 className="font-semibold">Repair / Decimate (pymeshlab2, GPL)</h3>
    {bypass('repair')}
    <div className="grid-fields">
      <label className="toolbar"><input type="checkbox" checked={holeFill} onChange={ev => setHoleFill(ev.target.checked)} />
        <Glossed text="Hole fill" /> + non-manifold repair</label>
      <label className="field"><Term label="decimate_ratio" tip={{
        short_definition: 'Fraction of triangles to keep after quadric decimation.',
        cad_jargon_explanation: '1 = keep everything, 0.5 = keep half.',
        impact_when_increased: numericImpact.decimate_ratio.increase,
        impact_when_decreased: numericImpact.decimate_ratio.decrease,
        tradeoffs_or_notes: 'Quadric error minimization preserves silhouette better than naive collapse.',
      }}>Decimate ratio (0–1)</Term>
        <input className="input" type="number" min="0.01" max="1" step="0.05" value={ratio}
          onChange={ev => setRatio(Number(ev.target.value))} /></label>
    </div>
    <button className="btn" disabled={busy || !meshLike || !status('repair')?.configured}
      onClick={() => void run('repair', { hole_fill: holeFill, repair_nonmanifold: true, decimate_ratio: ratio })}>
      Repair / decimate{meshLike ? '' : ' (mesh files only)'}</button>
    <h3 className="font-semibold">Bob eval (.pipe hard-surface, MIT)</h3>
    {bypass('bob')}
    <p className="muted">Runs the selected <code>.pipe</code> script to a sibling <code>_bob.glb</code>
      (all parts, per-part watertight checks in the result). A <code>.pipe</code> is code —
      only run scripts you trust (CNF-028).</p>
    <button className="btn" disabled={busy || !pipeLike || !status('bob')?.configured}
      onClick={() => void run('bob')}>
      Eval .pipe → _bob.glb{pipeLike ? '' : ' (.pipe files only)'}</button>
    <h3 className="font-semibold">Optimize Maps / Bake IBL (Filament, Apache-2.0)</h3>
    {bypass('filament')}
    <div className="toolbar">
      <label className="field"><Glossed text="IBL / cmgen" /> tool
        <select className="input" value={tool} onChange={ev => setTool(ev.target.value)}>
          {['cmgen', 'roughness-prefilter', 'normal-blending', 'filamesh'].map(t => <option key={t}>{t}</option>)}
        </select></label>
      <button className="btn" disabled={busy || !status('filament')?.configured}
        onClick={() => void run('filament', { tool })}>Run {tool}</button>
    </div>
    <h3 className="font-semibold">Rig &amp; Animate (Mesh2Motion, MIT code / CC0 art)</h3>
    {bypass('mesh2motion')}
    <button className="btn" disabled={busy || !m2mOk || !status('mesh2motion')?.configured}
      onClick={() => void run('mesh2motion')}>
      Open in Mesh2Motion{m2mOk ? '' : ' (GLB/GLTF only)'}</button>
    {result && <pre className="payload" tabIndex={0}>{result}</pre>}
  </Panel>;
}

// ------------------------------------------------------------- External Assets
export function ExternalAssets() {
  const links = [
    { label: 'Poly Haven', href: 'https://polyhaven.com', note: 'CC0 (public domain) photo PBR scans. MapSynth ab/fit/marks/oracle --refs compare against these; download scans below into a MapSynth reference-scan directory. Scans used by the README: bark_willow, forrest_ground_01, rock_face_04, brown_mud_leaves_01.' },
    { label: 'MapSynth illustrated report', href: '', note: 'Browse it through the Files page (the clone is a read-only root); it is HTML - served per the global HTML safety rules. Local path: docs/reports/matsynth/index.html' },
    { label: 'MatSynth dataset (HuggingFace)', href: 'https://huggingface.co/datasets/gvecchio/MatSynth', note: 'Unrelated to MapSynth. A well-known dataset of PBR materials that shares the project former name ("Matsynth"). The MapSynth README states the two "have nothing to do with each other" (README.md:5-6). This dashboard never presents MatSynth as a MapSynth feature or data source, and never fetches it.' },
    { label: 'NVIDIA SimReady', href: 'https://www.nvidia.com/en-us/omniverse/solutions/simready-assets/', note: 'SimReady asset references. Link only; nothing is fetched server-side. Check NVIDIA terms per asset.' },
    { label: 'MapSynth upstream', href: 'https://github.com/xirtus/mapsynth', note: 'MPL-2.0. MapSynth ab/fit/oracle --refs compare against Poly Haven CC0 scans; download scans below into a MapSynth reference-scan directory (_diff/_nor_gl/_rough/_disp).' },
    { label: 'Foreplay engine', href: 'https://github.com/xirtus/Foreplay', note: 'Game engine where MapSynth materials are used. See Foreplay page.' },
  ];
  return <div className="space-y-5">
    <Panel title="External assets">
      <div className="grid gap-3">{links.map(link => <article key={link.label} className="rounded-md border border-ink-700 bg-ink-850 p-3">
        <h2 className="text-lg font-semibold">{link.label}</h2>
        {link.href ? <a className="underline" href={link.href} target="_blank" rel="noopener noreferrer">{link.href}</a> : <code>docs/reports/matsynth/index.html</code>}
        <p className="mt-2">{link.note}</p></article>)}</div>
    </Panel>
    <PolyHaven />
  </div>;
}

function PolyHaven() {
  const [q, setQ] = useState(''); const [type, setType] = useState('textures');
  const [items, setItems] = useState<Array<[string, Record<string, unknown>]>>([]);
  const [files, setFiles] = useState<unknown>(null);
  const [assetId, setAssetId] = useState('');
  const [busy, setBusy] = useState(false); const [result, setResult] = useState('');
  const { data: roots = [] } = useRemote(useCallback(() => listRoots(), []));
  const [rootId, setRootId] = useState('');
  const [scanDir, setScanDir] = useState('mapsynth-refs');
  const [scan, setScan] = useState(true);
  async function search() {
    setBusy(true); setResult('');
    try {
      const r = await ecoPolyhavenSearch(q, type);
      const obj = (r.items ?? {}) as Record<string, unknown>;
      const rows = Array.isArray(obj)
        ? obj.map((v, i) => [String((v as Record<string, unknown>)?.id ?? i), v as Record<string, unknown>] as [string, Record<string, unknown>])
        : Object.entries(obj).map(([k, v]) => [k, (v ?? {}) as Record<string, unknown>] as [string, Record<string, unknown>]);
      setItems(rows.slice(0, 60));
      if (!rows.length) setResult('No results.');
    } catch (e) { setResult(message(e)); } finally { setBusy(false); }
  }
  async function showFiles(id: string) {
    setBusy(true); setAssetId(id);
    try { setFiles((await ecoPolyhavenFiles(id)).files); }
    catch (e) { setResult(message(e)); } finally { setBusy(false); }
  }
  async function download(url: string, mapKey: string) {
    if (!rootId) { setResult('Pick a writable root first.'); return; }
    setBusy(true);
    try {
      const r = await ecoPolyhavenDownload(scan
        ? { url, asset_id: assetId, map_key: mapKey, root_id: rootId, rel_dir: scanDir, mapsynth_scan: true }
        : { url, asset_id: assetId, map_key: mapKey, root_id: rootId, rel: `${scanDir}/${assetId}_${mapKey}${url.split('.').at(-1)?.split('?')[0] ? '.' + url.split('.').at(-1)?.split('?')[0] : ''}` });
      setResult(`Downloaded ${String(r.rel)} (${String(r.bytes)} bytes). Ready for MapSynth ab/fit/oracle --refs.`);
    } catch (e) { setResult(message(e)); } finally { setBusy(false); }
  }
  const fileRows: Array<{ mapKey: string; url: string }> = [];
  if (files && typeof files === 'object') {
    const walk = (node: unknown, key: string) => {
      if (!node || typeof node !== 'object') return;
      const rec = node as Record<string, unknown>;
      if (typeof rec.url === 'string') fileRows.push({ mapKey: key, url: rec.url });
      for (const [k, v] of Object.entries(rec)) walk(v, key ? `${key}_${k}` : k);
    };
    walk(files, '');
  }
  return <Panel title="Poly Haven CC0 search">
    <p className="muted"><strong>Powered by Poly Haven</strong> — CC0 (public domain) HDRIs, textures and models via the
      Public API (no key). Downloads go into an allowlisted writable root, or a MapSynth reference-scan
      directory with <code>_diff/_nor_gl/_rough/_disp</code> suffixes.</p>
    <div className="toolbar">
      <label className="field">Search<input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="bark, rock, mud…" /></label>
      <label className="field">Type<select className="input" value={type} onChange={e => setType(e.target.value)}>
        {['textures', 'hdris', 'models', 'all'].map(t => <option key={t}>{t}</option>)}</select></label>
      <button className="btn btn-primary" disabled={busy} onClick={() => void search()}>Search Poly Haven</button>
    </div>
    <div className="toolbar">
      <label className="field">Download root<select className="input" value={rootId} onChange={e => setRootId(e.target.value)}>
        <option value="">Pick writable root…</option>
        {roots.filter(r => r.writable).map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
      <label className="field">Download dir<input className="input" value={scanDir} onChange={e => setScanDir(e.target.value)} /></label>
      <label className="toolbar"><input type="checkbox" checked={scan} onChange={e => setScan(e.target.checked)} />MapSynth scan naming (_diff/_nor_gl/_rough/_disp; texture maps only — uncheck for HDRIs/models)</label>
    </div>
    {result && <Notice>{result}</Notice>}
    <div className="grid gap-2">{items.map(([id, meta]) => <div key={id} className="toolbar justify-between rounded-md border border-ink-700 p-2">
      <span><strong>{id}</strong> <span className="muted">{String(meta.name ?? '')} {String(meta.type ?? '')}</span></span>
      <button className="btn" disabled={busy} onClick={() => void showFiles(id)}>Files</button></div>)}</div>
    {fileRows.length > 0 && <div className="space-y-2"><h3 className="font-semibold">{assetId} files</h3>
      {fileRows.slice(0, 40).map((f, i) => <div key={i} className="toolbar justify-between">
        <code className="break-all">{f.mapKey}</code>
        <button className="btn" disabled={busy} onClick={() => void download(f.url, f.mapKey)}>Download</button></div>)}
    </div>}
  </Panel>;
}

// ------------------------------------------------------------------- Blender
export function Blender() {
  const { data: presetData, error } = useRemote(useCallback(async () => { const r = await fetch('/api/ecosystem/blender/presets'); return r.json() as Promise<{ items: Array<{id:string;name:string;repo:string;disabled:boolean;notes:string;conflict:string}>; blender_detected: boolean }>; }, []));
  const presets = presetData?.items;
  const { data: registry } = useRemote(useCallback(() => ecoRegistry(), []));
  return <div className="space-y-5">
    <Panel title="Blender">
      <p className="muted">Preset templates inside the Blender tab. {presetData?.blender_detected
        ? 'Blender binary detected on PATH/BLENDER_BIN — presets remain disabled until version is recorded (blender-skills needs 5.2 LTS+, native splats 5.3; CNF-005).'
        : 'Blender is not detected on this machine — Not configured / Bypassed (see CONFLICTS.md#CNF-005).'}</p>
      {error && <Notice>{error}</Notice>}
      {presets?.map(p => <article key={p.id} className="rounded-md border border-ink-700 p-3">
        <h3 className="font-semibold">{p.name} <span className="chip">disabled</span> <span className="chip">{p.conflict}</span></h3>
        <p>{p.notes}</p>
        <a className="underline" href={p.repo.includes('/') ? `https://github.com/${p.repo}` : `https://${p.repo}`}
          target="_blank" rel="noopener noreferrer">{p.repo}</a>
      </article>)}
    </Panel>
    <Panel title="Blender MCP options (pick one)">
      {registry?.items.filter(i => i.kind === 'mcp' && BLENDER_MCP_IDS.includes(i.id)).map(i => <article key={i.id} className="rounded-md border border-ink-700 p-3">
        <h3 className="font-semibold">{i.name} <span className="chip">disabled by default</span></h3>
        <p>{i.notes}</p></article>)}
    </Panel>
    <Panel title="Other MCP options (SDF/world & tools, not Blender)">
      {registry?.items.filter(i => i.kind === 'mcp' && !BLENDER_MCP_IDS.includes(i.id)).map(i => <article key={i.id} className="rounded-md border border-ink-700 p-3">
        <h3 className="font-semibold">{i.name} <span className="chip">disabled by default</span></h3>
        <p>{i.notes}</p></article>)}
    </Panel>
  </div>;
}

// ---------------------------------------------------------------- AI Workers
export function AiWorkers() {
  const { data: models, error } = useRemote(useCallback(() => ecoAiModels(), []));
  const [modelId, setModelId] = useState('trellis2');
  const [driver, setDriver] = useState('generic');
  const [endpoint, setEndpoint] = useState('');
  const [secretEnv, setSecretEnv] = useState('');
  const [input, setInput] = useState('{}');
  const [job, setJob] = useState<EcoAiJob | null>(null);
  const [result, setResult] = useState(''); const [busy, setBusy] = useState(false);
  const { data: roots = [] } = useRemote(useCallback(() => listRoots(), []));
  const [rootId, setRootId] = useState(''); const [resultUrl, setResultUrl] = useState('');
  async function run() {
    setBusy(true); setResult('');
    try {
      const parsed = JSON.parse(input) as unknown;
      let current = await ecoAiCreateJob({ model_id: modelId, driver, endpoint_url: endpoint || undefined, secret_env: secretEnv || undefined, input: parsed });
      setJob(current);
      while (!['done', 'failed', 'cancelled'].includes(current.state)) {
        await new Promise(r => setTimeout(r, 2000));
        current = await ecoAiGetJob(current.id);
        setJob(current);
      }
    } catch (e) { setResult(message(e)); } finally { setBusy(false); }
  }
  return <Panel title="AI Workers (remote GPU only)">
    <p className="muted">One tab for remote/cloud CUDA workloads. <span className="chip">Remote GPU Required</span>
      Zero local CUDA execution (A770). Models use rectified flow / O-Voxel (TRELLIS.2), COLMAP-style multi-view (VGGT), BVH motion retargeting (Kimodo). Secrets are referenced by env-var name only and never reach the browser.
      Unconfigured endpoints fail cleanly — Not configured / Bypassed (see CONFLICTS.md#CNF-009).</p>
    {error && <Notice>{error}</Notice>}
    <div className="grid gap-3">{models?.map(m => <article key={m.id} className="rounded-md border border-ink-700 p-3">
      <h3 className="font-semibold">{m.name} <span className="chip">{m.task}</span> <span className="chip">Remote GPU Required</span></h3>
      <p className="muted">{m.hardware}</p>
      <p><strong>License / gating:</strong> <Glossed text={m.license_warning} /></p>
      <a className="underline" href={`https://github.com/${m.repo}`} target="_blank" rel="noopener noreferrer">{m.repo}</a>
    </article>)}</div>
    <div className="grid-fields">
      <label className="field">Model<select className="input" value={modelId} onChange={e => setModelId(e.target.value)}>
        {models?.map(m => <option key={m.id} value={m.id}>{m.name} — {m.task}</option>)}</select></label>
      <label className="field">Driver<select className="input" value={driver} onChange={e => setDriver(e.target.value)}>
        <option value="generic">Generic HTTP JSON</option><option value="gradio">Hugging Face Space / Gradio (bypassed, CNF-009)</option>
        <option value="runpod">RunPod Serverless</option><option value="mock">Mock (no remote call)</option></select></label>
      <label className="field">Endpoint URL (https)<input className="input" value={endpoint} onChange={e => setEndpoint(e.target.value)} placeholder="https://…" /></label>
      <label className="field">Secret env-var name<input className="input" value={secretEnv} onChange={e => setSecretEnv(e.target.value)} placeholder="RUNPOD_API_KEY" /></label>
      <label className="field">Input JSON<textarea className="input font-mono" value={input} onChange={e => setInput(e.target.value)} /></label>
    </div>
    <div className="toolbar">
      <button className="btn btn-primary" disabled={busy} onClick={() => void run()}>Run remote job</button>
      {job && <button className="btn" onClick={() => void ecoAiCancelJob(job.id).then(setJob, e => setResult(message(e)))}>Cancel</button>}
    </div>
    {result && <Notice>{result}</Notice>}
    {job && <div className="space-y-2"><p>Job {job.id} · {job.state}{job.mock ? ' · MOCK' : ''}</p>
      <pre className="payload" tabIndex={0}>{job.log.join('\n')}</pre>
      {job.result != null && <Json value={job.result} />}
      <div className="toolbar">
        <label className="field">Result URL<input className="input" value={resultUrl} onChange={e => setResultUrl(e.target.value)} placeholder="https://…/model.glb" /></label>
        <label className="field">Download root<select className="input" value={rootId} onChange={e => setRootId(e.target.value)}>
          <option value="">Pick writable root…</option>{roots.filter(r => r.writable).map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
        <button className="btn" disabled={!resultUrl || !rootId} onClick={() => void ecoAiDownload(job.id, { url: resultUrl, root_id: rootId })
          .then(r => setResult(`Downloaded ${String(r.rel)}`), e => setResult(message(e)))}>Download result</button>
      </div></div>}
  </Panel>;
}

// ------------------------------------------------------- Registry additions
export function EcosystemRegistry() {
  const { data, error } = useRemote(useCallback(() => ecoRegistry(), []));
  const [diff, setDiff] = useState(''); const [note, setNote] = useState('');
  const [protocol, setProtocol] = useState('auto'); const [permission, setPermission] = useState('ask');
  async function preview() {
    try {
      const r = await ecoRegistryExportPreview({ disabled: true, protocol, permission });
      setDiff(r.diff); setNote(r.note);
    } catch (e) { setNote(message(e)); }
  }
  return <Panel title="Ecosystem skills & MCP (project-local)">
    {error && <Notice>{error}</Notice>}
    {data?.duplicates.map(d => <Notice key={d.name}>Duplicate skill “{d.name}” in {d.dirs.join(', ')} — keep one canonical copy (CNF-011).</Notice>)}
    {data?.items.map(i => <article key={i.id} className="rounded-md border border-ink-700 p-3">
      <h3 className="font-semibold">{i.name} <span className="chip">{i.kind}</span> <span className="chip">{i.scope}</span>
        <span className="chip">{i.disabled ? 'disabled' : 'enabled'}</span></h3>
      <p>{i.notes}</p>
      <a className="underline" href={`https://github.com/${i.repo}`} target="_blank" rel="noopener noreferrer">{i.repo}</a>
    </article>)}
    <div className="toolbar">
      <label className="field">Protocol<select className="input" value={protocol} onChange={e => setProtocol(e.target.value)}>
        {['auto', 'legacy', '2026-07-28'].map(p => <option key={p}>{p}</option>)}</select></label>
      <label className="field">Skill permission<select className="input" value={permission} onChange={e => setPermission(e.target.value)}>
        {['allow', 'ask', 'deny'].map(p => <option key={p}>{p}</option>)}</select></label>
      <button className="btn" onClick={() => void preview()}>Preview opencode.jsonc export diff</button>
    </div>
    {note && <Notice>{note}</Notice>}
    {diff && <pre className="payload" tabIndex={0}>{diff}</pre>}
  </Panel>;
}
