import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from 'react';
import type { FileKind, Job, ReportSummary } from '@shared/contract';
import { createJob, fetchRawResponse, getFileText, getPreview, listFiles, listRoots, type FileQuery } from '@/api/endpoints';
import { asRecord } from '@/lib/guards';
import type { PathRef, PreviewView } from '@/api/wire';
import { Json, Notice, Panel, message, useRemote } from './common';
import { type BootCapabilities, PathPicker, scriptWarning } from './Commands';
import { Glossed, Term } from './Term';
import { ActionsDrawer } from './Ecosystem';

const Mesh = lazy(() => import('./Mesh'));
const PbrPreview = lazy(() => import('./PbrPreview'));
const size = (count: number) => count < 1024 ? `${count} B` : `${(count / 1024).toFixed(1)} KiB`;
const kinds: FileKind[] = ['mesh', 'splat', 'image', 'gif', 'html', 'json', 'script', 'text', 'log', 'other'];
const initialQuery: FileQuery = { sort: 'mtime', order: 'desc' };
export function Files({ tool, selected, onFile, cap, onJob, onJobId }: { tool: string; selected: PathRef | null; onFile: (ref: PathRef | null) => void; cap?: BootCapabilities; onJob: (job: Job) => void; onJobId: (id: string) => void }) {
  const { data: roots = [], error: rootError } = useRemote(listRoots);
  const [scope, setScope] = useState('tool');
  const [query, setQuery] = useState(initialQuery);
  const [draft, setDraft] = useState(initialQuery);
  const [page, setPage] = useState<string>();
  const load = useCallback(() => listFiles({ ...query, tool_id: scope === 'tool' ? tool : query.tool_id, cursor: page }), [query, scope, tool, page]);
  const { data, error } = useRemote(load);
  function filter(event: FormEvent) { event.preventDefault(); setPage(undefined); setQuery({ ...draft }); }
  const selectedRoot = roots.find(root => root.id === query.root_id);
  const availableRoots = roots.filter(root => root.exists && (scope !== 'tool' || !root.toolId || root.toolId === tool));
  return <div className="space-y-5"><Panel title="File browser"><div className="toolbar" role="group" aria-label="File browser scope"><button className={`btn ${scope === 'tool' ? 'btn-primary' : ''}`} aria-pressed={scope === 'tool'} onClick={() => { setScope('tool'); setPage(undefined); }}>Per-tool files</button><button className={`btn ${scope === 'all' ? 'btn-primary' : ''}`} aria-pressed={scope === 'all'} onClick={() => { setScope('all'); setPage(undefined); }}>Consolidated files</button></div>
    <form className="space-y-3" onSubmit={filter}><div className="grid-fields">
      <label className="field">File root<select className="input" value={draft.root_id ?? ''} onChange={e => setDraft({ ...draft, root_id: e.target.value || undefined })}><option value="">All allowlisted roots</option>{availableRoots.map(root => <option key={root.id} value={root.id}>{root.label}</option>)}</select></label>
      <label className="field">Search files<input className="input" value={draft.q ?? ''} onChange={e => setDraft({ ...draft, q: e.target.value })} /></label>
      <label className="field">Relative directory<input className="input" value={draft.path ?? ''} onChange={e => setDraft({ ...draft, path: e.target.value })} /></label>
      <label className="field">File extensions<input className="input" value={draft.ext ?? ''} onChange={e => setDraft({ ...draft, ext: e.target.value })} /></label>
    </div><details><summary>More filters</summary><div className="grid-fields mt-3">
      {scope === 'all' && <label className="field">Adapter filter<input className="input" value={draft.tool_id ?? ''} onChange={e => setDraft({ ...draft, tool_id: e.target.value })} /></label>}<label className="field">Page limit<input className="input" type="number" min="1" max="1000" value={draft.limit ?? ''} onChange={e => setDraft({ ...draft, limit: e.target.value ? Number(e.target.value) : undefined })} /></label><label className="field">Artifact kind<select className="input" value={draft.kind ?? ''} onChange={e => setDraft({ ...draft, kind: e.target.value })}><option value="">Any kind</option>{kinds.map(kind => <option key={kind}>{kind}</option>)}</select></label>
      <label className="field">Report checks<select className="input" value={draft.checks ?? 'any'} onChange={e => setDraft({ ...draft, checks: e.target.value as FileQuery['checks'] })}><option value="any">Any</option><option value="pass">Pass</option><option value="fail">Fail</option></select></label>
      <label className="field">Producing job<input className="input" value={draft.job_id ?? ''} onChange={e => setDraft({ ...draft, job_id: e.target.value })} /></label>
      {(['since', 'until'] as const).map(key => <label key={key} className="field">{key === 'since' ? 'Modified since' : 'Modified until'}<input type="datetime-local" className="input" onChange={e => setDraft({ ...draft, [key]: e.target.value ? new Date(e.target.value).toISOString() : undefined })} /></label>)}
      {Object.entries({ min_bytes: 'Minimum bytes', max_bytes: 'Maximum bytes', triangles_min: 'Minimum triangles', triangles_max: 'Maximum triangles' }).map(([key, label]) => <label className="field" key={key}><Glossed text={label} /><input type="number" min={0} className="input" value={String(draft[key] ?? '')} onChange={e => setDraft({ ...draft, [key]: e.target.value ? Number(e.target.value) : undefined })} /></label>)}
      <label className="field">Sort by<select className="input" value={draft.sort} onChange={e => setDraft({ ...draft, sort: e.target.value as FileQuery['sort'] })}>{['mtime', 'name', 'size', 'triangles'].map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="field">Sort direction<select className="input" value={draft.order} onChange={e => setDraft({ ...draft, order: e.target.value === 'asc' ? 'asc' : 'desc' })}><option value="desc">Descending</option><option value="asc">Ascending</option></select></label>
      <label className="toolbar"><input type="checkbox" checked={Boolean(draft.content)} onChange={e => setDraft({ ...draft, content: e.target.checked })} />Search file content</label>
      <label className="toolbar"><input type="checkbox" checked={draft.type === 'dir'} onChange={e => setDraft({ ...draft, type: e.target.checked ? 'dir' : undefined })} />List directories</label>
      <label className="toolbar"><input type="checkbox" checked={Boolean(draft.include_ignored)} onChange={e => setDraft({ ...draft, include_ignored: e.target.checked })} />Include ignored entries</label>
    </div></details><button className="btn btn-primary">Apply file filters</button></form>
    {(error || rootError) && <Notice>{error || rootError}</Notice>}
    <p className="muted">{selectedRoot?.label ?? 'All roots'} / {query.path ?? ''} {data?.roots.length ? `· ${data.roots.length} contributing roots` : ''}</p>
    <div className="overflow-auto"><table className="w-full text-left"><thead><tr className="eyebrow"><th scope="col">File</th><th scope="col">Root / tool</th><th scope="col">Kind / access</th><th scope="col">Size</th><th scope="col">Modified</th></tr></thead><tbody>{data?.items.map(file => <tr className="border-t border-ink-700" key={`${file.rootId}:${file.rel}`}><td className="py-2"><button className="btn" onClick={() => { if (file.isDir) { const next = { ...query, root_id: file.rootId, path: file.rel, type: undefined }; setQuery(next); setDraft(next); setPage(undefined); } else onFile({ root_id: file.rootId, rel: file.rel }); }}>{file.name}</button>{file.metaError && <span className="text-amber-200"> {file.metaError}</span>}</td><td>{roots.find(root => root.id === file.rootId)?.label ?? file.rootId} · {file.toolId ?? 'Shared'}</td><td>{file.kind} · {file.writable ? 'Writable' : 'Read-only'}{file.previewable && ' · Previewable'}{file.jobId && <button className="btn" onClick={() => { if (file.jobId) onJobId(file.jobId); }}>Job {file.jobId}</button>}</td><td>{size(file.bytes)}</td><td>{file.mtime ? new Date(file.mtime).toLocaleString() : '—'}</td></tr>)}</tbody></table></div>
    {data?.items.length === 0 && <p>No files match. <a className="underline" href="#settings">Manage file roots</a>.</p>}{!data && !error && <p>Loading files…</p>}
    <div className="toolbar">{page && <button className="btn" onClick={() => setPage(undefined)}>First page</button>}{data?.nextCursor && <button className="btn" onClick={() => setPage(data.nextCursor ?? undefined)}>Next page</button>}</div>
  </Panel>{selected && <FilePreview key={`${selected.root_id}/${selected.rel}`} selected={selected} clear={() => onFile(null)} cap={cap} onJob={onJob} />}</div>;
}

function HtmlPreview({ selected }: { selected: PathRef }) {
  const load = useCallback(() => getFileText(selected), [selected]);
  const { data, error } = useRemote(load);
  return <div className="space-y-3">
    <Notice>HTML is shown as source, not rendered. Use the mesh preview for interactive viewing.</Notice>
    {error && <Notice>{error}</Notice>}
    {data && <pre className="payload" aria-label="Read-only HTML source" tabIndex={0}>{data.text}</pre>}
  </div>;
}
function FilePreview({ selected, clear, cap, onJob }: { selected: PathRef; clear: () => void; cap?: BootCapabilities; onJob: (job: Job) => void }) {
  const load = useCallback(() => getPreview(selected), [selected]);
  const { data, error } = useRemote(load);
  const [downloadError, setDownloadError] = useState('');
  async function download() {
    try { const result = await fetchRawResponse({ ...selected, disposition: 'attachment' }); const url = URL.createObjectURL(new Blob([await result.arrayBuffer()], { type: 'application/octet-stream' })); const link = document.createElement('a'); link.href = url; link.download = selected.rel.split(/[\\/]/).at(-1) ?? 'artifact'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1500); }
    catch (e) { setDownloadError(message(e)); }
  }
  const capByMode = { html: 8, mesh: 64, splat: 64, image: 32, json: 8, script: 1, text: 1, unsupported: 0 };
  const exceeds = data?.bytes != null && data.mode !== 'unsupported' && data.bytes > capByMode[data.mode] * 1024 * 1024;
  return <Panel title="Artifact preview"><div className="toolbar"><strong className="break-all">{selected.rel}</strong><button className="btn" onClick={() => void download()}>Download artifact</button><button className="btn" onClick={clear}>Close preview</button></div>
    {(error || downloadError) && <Notice>{error || downloadError}</Notice>}{!data && !error && <p>Loading preview…</p>}
    {data?.warnings.map((warning, i) => <Notice key={i}>{warning.message}</Notice>)}
    {exceeds && <Notice>File exceeds the inline preview limit. Download it to view locally.</Notice>}
    {!exceeds && data?.mode === 'html' && <HtmlPreview selected={selected} />}
    {!exceeds && data?.mode === 'mesh' && (data.kind === 'glb' || data.kind === 'obj' || data.kind === 'stl') && <MeshBytes file={selected} kind={data.kind} />}
    {!exceeds && data?.mode === 'splat' && data.kind && ['ply','spz','splat','ksplat','sog','rad'].includes(data.kind) && <MeshBytes file={selected} kind={data.kind as 'ply'} />}
    {(data?.mode === 'mesh' || data?.mode === 'splat' || data?.mode === 'image') && <ActionsDrawer selected={selected} />}
    {!exceeds && data?.mode === 'image' && /_(diff|nor_gl|rough|disp)\./i.test(selected.rel) && <Suspense fallback={<p>Loading PBR preview.</p>}><PbrPreview file={selected} /></Suspense>}
    {!exceeds && data?.mode === 'image' && <ImageCompare info={data} file={selected} cap={cap} onJob={onJob} />}
    {!exceeds && data?.mode === 'json' && <Report file={selected} parsed={data.report} />}
    {!exceeds && (data?.mode === 'script' || data?.mode === 'text') && <TextPreview file={selected} script={data.mode === 'script'} warning={data.script?.untrustedWarning} />}
    {data?.mode === 'unsupported' && <p>Download this file to open it locally.</p>}
  </Panel>;
}

function MeshBytes({ file, kind }: { file: PathRef; kind: 'glb' | 'obj' | 'stl' | 'ply' | 'spz' | 'splat' | 'ksplat' | 'sog' | 'rad' }) {
  const load = useCallback(async () => (await fetchRawResponse(file)).arrayBuffer(), [file]);
  const { data, error } = useRemote(load);
  if (error) return <Notice>{error}</Notice>;
  return data ? <Suspense fallback={<p>Loading viewer…</p>}><Mesh bytes={data} kind={kind} /></Suspense> : <p>Loading geometry…</p>;
}
function useImage(file?: PathRef) {
  const [view, setView] = useState<{ src?: string; bytes?: number; error?: string }>({});
  const root = file?.root_id;
  const rel = file?.rel;
  useEffect(() => {
    let active = true; let url: string | undefined;
    setView({});
    if (root && rel) void fetchRawResponse({ root_id: root, rel }).then(async res => {
      const blob = await res.blob();
      if (blob.size > 32 * 1024 * 1024) throw new Error('Image exceeds the inline preview limit.');
      if (!/^image\/(png|jpeg|webp|gif)(?:$|;)/i.test(blob.type)) throw new Error('Unsupported image format.');
      if (active) { url = URL.createObjectURL(blob); setView({ src: url, bytes: blob.size }); }
    }).catch(error => { if (active) setView({ error: message(error) }); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [root, rel]);
  return view;
}
function ImageFigure({ label, view, zoom }: { label: string; view: ReturnType<typeof useImage>; zoom: boolean }) {
  const [dimensions, setDimensions] = useState('');
  return <figure className="space-y-2"><figcaption>{label} {dimensions && `· ${dimensions}`} {view.bytes !== undefined && `· ${size(view.bytes)}`}</figcaption>{view.error ? <Notice>{view.error}</Notice> : view.src ? <div className="checker max-h-96 overflow-auto rounded"><img className={zoom ? 'max-w-none' : 'h-auto w-full'} alt={label} src={view.src} onLoad={e => setDimensions(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} px`)} /></div> : <p className="muted">No image loaded.</p>}</figure>;
}
function ImageCompare({ info, file, cap, onJob }: { info: PreviewView; file: PathRef; cap?: BootCapabilities; onJob: (job: Job) => void }) {
  const { data: roots = [] } = useRemote(listRoots);
  const paired = info.compareCandidates[0];
  const [candidate, setCandidate] = useState<PathRef | undefined>(paired && { root_id: paired.rootId, rel: paired.rel });
  const [manualCandidate, setManualCandidate] = useState(false);
  const pairing = useCallback(async () => {
    const name = file.rel.split('/').at(-1) ?? file.rel;
    const stem = name.replace(/\.[^.]+$/, '');
    const peers = (await listFiles({ q: stem, ext: '.png,.gif,.jpg,.jpeg,.webp', limit: 150 })).items;
    const match = peers.find(row => row.rootId !== file.root_id && row.name.toLowerCase() === name.toLowerCase()) ?? peers.find(row => row.rootId === file.root_id && row.rel !== file.rel && row.rel.replace(/\.[^.]+$/, '').toLowerCase() === file.rel.replace(/\.[^.]+$/, '').toLowerCase());
    return match ? { root_id: match.rootId, rel: match.rel } : undefined;
  }, [file]);
  const { data: automatic } = useRemote(pairing);
  const chosen = manualCandidate ? candidate : candidate ?? automatic;
  const shown = chosen?.rel ? chosen : undefined;
  const base = useImage(file); const other = useImage(shown);
  const [mode, setMode] = useState('side'); const [zoom, setZoom] = useState(false); const [active, setActive] = useState(false);
  const [result, setResult] = useState(''); const [busy, setBusy] = useState(false);
  const [blink, setBlink] = useState(false); const [opacity, setOpacity] = useState(.5);
  useEffect(() => { if (!blink || mode !== 'flip' || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const tick = setInterval(() => setActive(v => !v), 850); return () => clearInterval(tick); }, [blink, mode]);
  const comparison = cap?.commands.find(command => command.accepts_image_input && command.positionals.min === 2);
  const viewParam = comparison?.parameters.find(param => param.type === 'enum-or-pair' || param.type === 'enum');
  const names = viewParam?.allowed_values_or_range.split(' | ').map(name => name.trim()).filter(name => !name.includes('"')) ?? [];
  const [view, setView] = useState('');
  const [landmarks, setLandmarks] = useState<PathRef>();
  const landmarkParam = comparison?.parameters.find(param => param.type === 'path' && /^JSON file/i.test(param.allowed_values_or_range));
  async function runCritic() {
    if (!shown || !comparison || !cap) return;
    setBusy(true); setResult('');
    const params = Object.fromEntries([
      ...(view && viewParam ? [[viewParam.id, { value: view }]] : []),
      ...(landmarks?.rel && landmarkParam ? [[landmarkParam.id, { value: landmarks.rel, root_id: landmarks.root_id }]] : []),
    ]);
    try { onJob(await createJob(cap.tool.id, { command: comparison.command, positionals: [file, shown], params })); }
    catch (e) { setResult(message(e)); } finally { setBusy(false); }
  }
  return <div className="space-y-3"><PathPicker label="Candidate image" roots={roots} value={chosen} onChange={value => { setManualCandidate(true); setCandidate(value); }} ext=".png,.gif,.jpg,.jpeg,.webp" />
    <div className="toolbar"><label>Comparison mode <select className="input w-auto" value={mode} onChange={e => setMode(e.target.value)}><option value="side">Side by side</option><option value="flip">Flip / blink</option><option value="overlay">Overlay</option></select></label><button className="btn" aria-pressed={zoom} onClick={() => setZoom(v => !v)}>{zoom ? 'Fit image' : 'Actual pixels'}</button>
    {mode === 'flip' && <><button className="btn" onClick={() => setActive(v => !v)}>Flip image</button><button className="btn motion-reduce:hidden" onClick={() => setBlink(v => !v)}>{blink ? 'Pause blink' : 'Start blink'}</button></>}{mode === 'overlay' && <label>Candidate opacity <input type="range" min="0" max="1" step="0.05" value={opacity} onChange={e => setOpacity(Number(e.target.value))} /></label>}</div>
    {mode === 'side' ? <div className="grid-fields"><ImageFigure label="Baseline" view={base} zoom={zoom} /><ImageFigure label="Candidate" view={other} zoom={zoom} /></div> : mode === 'overlay' ? <div className="grid [&>div]:col-start-1 [&>div]:row-start-1"><div><ImageFigure label="Baseline" view={base} zoom={zoom} /></div>{shown && <div style={{ opacity }}><ImageFigure label="Candidate" view={other} zoom={zoom} /></div>}</div> : <ImageFigure key={String(active)} label={active ? 'Candidate' : 'Baseline'} view={active ? other : base} zoom={zoom} />}
    {comparison && <><p>Comparison or rendering input only. GeoMeshy never builds geometry from an image.</p>{viewParam && names.length > 0 && <div className="toolbar"><Term label={viewParam.flag_or_var} tip={viewParam.tooltip} tipId={`compare-tip-${viewParam.id}`}>Comparison view</Term><select aria-label="Comparison view" aria-describedby={`compare-tip-${viewParam.id}`} className="input w-auto" value={view} onChange={e => setView(e.target.value)}><option value="">Default: {viewParam.default}</option>{names.map(name => <option key={name}>{name}</option>)}</select></div>}{landmarkParam && <details><summary>Optional reference data</summary><Term label={landmarkParam.flag_or_var} tip={landmarkParam.tooltip} tipId={`compare-tip-${landmarkParam.id}`} /><PathPicker label="Reference data JSON" roots={roots} value={landmarks} onChange={setLandmarks} describedBy={`compare-tip-${landmarkParam.id}`} ext=".json" /></details>}<button className="btn" disabled={busy || !shown || !/\.png$/i.test(file.rel) || !/\.png$/i.test(shown.rel)} onClick={() => void runCritic()}>Run {comparison.command}</button></>}{result && <Notice>{result}</Notice>}
  </div>;
}

function Report({ file, parsed }: { file: PathRef; parsed: ReportSummary | null }) {
  const load = useCallback(async () => parsed?.raw ?? JSON.parse(await (await fetchRawResponse(file)).text()) as unknown, [parsed, file]);
  const { data, error } = useRemote(load);
  const raw = asRecord(data);
  const checks = parsed?.checks ?? Object.entries(asRecord(raw?.checks) ?? {}).flatMap(([key, val]) => { const row = asRecord(val); return typeof row?.ok === 'boolean' ? [{ key, value: row.value, range: row.range, ok: row.ok }] : []; });
  const quality = asRecord(raw?.quality);
  return <div className="space-y-3" aria-label="JSON report">{error && <Notice>{error}</Notice>}{raw?.ok === true && <span className="chip text-green-300">Pass</span>}{raw?.ok === false && <span className="chip text-red-300">Fail</span>}{quality?.schema !== undefined && quality.schema !== 2 && <Notice>Unexpected quality schema version; comparison requires version 2.</Notice>}
    <ul>{[...checks].sort((a, b) => Number(a.ok) - Number(b.ok)).map(row => <li className="toolbar mb-2" key={row.key}><strong>{row.key}</strong><span className={`chip ${row.ok ? 'text-green-300' : 'text-red-300'}`}>{row.ok ? 'Pass' : 'Fail'}</span><code>{JSON.stringify(row.value)} {row.range != null && `· range ${JSON.stringify(row.range)}`}</code></li>)}</ul>
    {raw && <ReportDetails raw={raw} />}{parsed?.warnings?.map((warning, i) => <Notice key={`w${i}`}>{warning}</Notice>)}{parsed?.errors?.map((warning, i) => <Notice key={`e${i}`}>{warning}</Notice>)}
    {data !== undefined && <details><summary>Raw JSON</summary><Json value={data} /></details>}
  </div>;
}
const selectKeys = (source: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter(key => source[key] !== undefined && source[key] !== null).map(key => [key, source[key]]));
function ReportDetails({ raw }: { raw: Record<string, unknown> }) {
  const measured = selectKeys(raw, ['triangles', 'size_m', 'ground_y', 'parts', 'colors', 'open_edges', 'nonmanifold_edges', 'degenerate_tris', 'coverage', 'texels_per_meter', 'stretch', 'gutter_texels', 'faces_below_a_texel', 'charts', 'texels_without_detail', 'hidden_removed']);
  const extras = selectKeys(raw, ['asset_exports', 'build_seconds', 'extra', 'objects']);
  const components = asRecord(asRecord(raw.quality)?.components);
  return <>{Object.keys(measured).length > 0 && <details open><summary>Measurements</summary><dl className="grid-fields mt-2">{Object.entries(measured).map(([key, value]) => <div key={key}><dt><Glossed text={key.replaceAll('_', ' ')} /></dt><dd><code>{JSON.stringify(value)}</code></dd></div>)}</dl></details>}
    {components && <details><summary>Quality components</summary>{Object.entries(components).map(([name, value]) => <div key={name}><h3>{name}</h3><Json value={selectKeys(asRecord(value) ?? {}, ['triangles', 'bounds_m', 'size_m', 'connected_components', 'open_edges', 'nonmanifold_edges', 'degenerate_tris', 'fingerprint', 'smooth', 'metal', 'glow'])} /></div>)}</details>}
    {Object.keys(extras).length > 0 && <details><summary>Extras</summary><Json value={extras} /></details>}
  </>;
}function TextPreview({ file, script, warning }: { file: PathRef; script: boolean; warning?: string }) {
  const load = useCallback(() => getFileText({ ...file, max_bytes: 1024 * 1024 }), [file]);
  const { data, error } = useRemote(load);
  return <div className="space-y-3">{script && <Notice>{warning || scriptWarning}</Notice>}{error && <Notice>{error}</Notice>}{data && <><button className="btn" onClick={() => void navigator.clipboard.writeText(data.text)}>Copy source</button>{data.truncated && <Notice>Preview truncated. Download to see the full source.</Notice>}<pre className="payload" aria-label="Read-only source" tabIndex={0}>{data.text.split('\n').map((line, i) => <span className="block" key={i}><span className="mr-3 inline-block w-8 text-right text-ink-400" aria-hidden="true">{i + 1}</span>{script ? line.split(/(\/\/.*$|#.*$|"(?:[^"\\]|\\.)*"|\b(?:fn|let|const|if|else|for|import|export|return|true|false)\b|\b\d+(?:\.\d+)?\b)/g).map((token, j) => <span key={j} className={j % 2 ? 'text-cyan-300' : undefined}>{token}</span>) : line}</span>)}</pre></>}</div>;
}






