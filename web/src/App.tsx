import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { GlossaryEntry, Job } from '@shared/contract';
import { glossaryOverlay } from 'virtual:local-fixtures';
import { getDiagnostics, getJob, listTools, registerTool, runDiagnostics, runToolHealth, type ToolManifestInput } from '@/api/endpoints';
import type { ImageView, PathRef, ToolView } from '@/api/wire';
import { API_BASE } from '@/api/client';
import { MOCK_API_ENABLED } from '@/api/transport';
import { hasAuthToken } from '@/api/token';
import { Boundary, Notice, Panel, message, useRemote } from '@/ui/common';
import { CommandWorkspace, loadCapabilities } from '@/ui/Commands';
import { Glossary } from '@/ui/Term';
import { Jobs } from '@/ui/Jobs';
import { Files } from '@/ui/Files';
import { Registry } from '@/ui/Registry';
import { Settings } from '@/ui/Settings';
import { Harness, Images } from '@/ui/Harness';
import Pipeline from '@/ui/Pipeline';

const pages = { commands: 'Commands', files: 'Files', registry: 'MCP / Skills', harness: 'LLM harness', images: 'Image routes', pipeline: 'Asset pipeline', settings: 'Settings', assets: 'External assets', foreplay: 'Foreplay' } as const;
type Page = keyof typeof pages | 'docs' | 'kanban';
const labels = { ...pages, docs: 'Documentation', kanban: 'Kanban' };
const currentPage = (): Page => Object.keys(labels).includes(location.hash.slice(1)) ? location.hash.slice(1) as Page : 'commands';
const GEO = 'geomeshy';
export function App() {
  const [page, setPage] = useState(currentPage);
  const [tool, selectTool] = useState(GEO);
  const [revision, refresh] = useState(0);
  const [jobsOpen, showJobs] = useState(false);
  const [selectedJob, setJob] = useState<Job | null>(null);
  const [decision, setDecision] = useState<unknown[]>([]);
  const [file, setFile] = useState<PathRef | null>(null);
  const [images, setImages] = useState<ImageView[]>([]);
  const addModal = useRef<HTMLDialogElement>(null);
  useEffect(() => { const handle = () => setPage(currentPage()); window.addEventListener('hashchange', handle); return () => window.removeEventListener('hashchange', handle); }, []);
  const reconnect = useCallback(() => refresh(value => value + 1), []);
  const loadTools = useCallback(() => { void revision; return listTools(); }, [revision]);
  const load = useCallback(() => { void revision; return loadCapabilities(tool); }, [tool, revision]);
  const { data: tools, error: toolsError } = useRemote(loadTools);
  const { data: capabilities, error: capabilityError } = useRemote(load);
  const cap = capabilities?.tool.id === tool ? capabilities : undefined;
  const adapter = tools?.find(row => row.id === tool);
  const blender = tools?.find(row => row.id === 'blender-mcp');
  const showJob = (job: Job) => { setJob(job); showJobs(true); };
  const preview = (selected: PathRef) => { setFile(selected); location.hash = '#files'; };
  const overlay = glossaryOverlay as GlossaryEntry[];
  const glossary = [...(cap?.glossary ?? []), ...overlay];
  return <Glossary.Provider value={glossary}><a href="#main-content" className="sr-only focus:not-sr-only">Skip to content</a><div className="mx-auto max-w-[100rem] space-y-5 px-4 pb-12 pt-5 sm:px-7">
    <header className="space-y-4 border-b border-ink-700 pb-4"><div className="toolbar justify-between"><div className="toolbar gap-3"><span className="grid h-10 w-10 place-items-center rounded-lg border border-cyan-800 bg-cyan-950 font-mono text-xl text-cyan-200" aria-hidden="true">◇</span><div><p className="eyebrow">Local developer workspace</p><p className="text-xl font-semibold tracking-tight">3D Control Plane</p></div></div><button className="btn" aria-expanded={jobsOpen} onClick={() => showJobs(open => !open)}>Jobs & activity {selectedJob ? '•' : ''}</button></div>
    <nav aria-label="Tool tabs" className="toolbar"><button aria-pressed={tool === GEO} className={`btn ${tool === GEO ? 'btn-primary' : ''}`} onClick={() => selectTool(GEO)}>GeoMeshy</button><button disabled className="btn" title="See the Blender setup contract below">Blender / blender-mcp</button>{tools?.filter(row => row.id !== GEO && row.id !== 'blender-mcp').map(row => <button key={row.id} className={`btn ${tool === row.id ? 'btn-primary' : ''}`} aria-pressed={tool === row.id} onClick={() => selectTool(row.id)}>{row.displayName}</button>)}<button className="btn" onClick={() => addModal.current?.showModal()}>+ Add Tool</button></nav>
    <nav aria-label="Workspace navigation" className="toolbar">{Object.entries(pages).map(([id, label]) => <a className={`btn ${id === page ? 'border-cyan-600 text-cyan-100' : ''}`} key={id} href={`#${id}`} aria-current={id === page ? 'page' : undefined}>{label}</a>)}</nav></header>
    {MOCK_API_ENABLED && <Notice>Mock API enabled · local fixture responses only.</Notice>}{hasAuthToken() && <Notice>An API bearer token is stored in this browser. Clear it in <a className="underline" href="#settings">Settings</a> when no longer needed.</Notice>}
    <div className={jobsOpen ? 'grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(24rem,34rem)]' : ''}>
      <main id="main-content" tabIndex={-1} className="min-w-0 space-y-5"><div><p className="eyebrow">{adapter?.displayName ?? (tool === GEO ? 'GeoMeshy' : tool)}</p><h1 className="text-3xl font-semibold tracking-tight">{labels[page]}</h1></div><Boundary key={`${page}:${tool}`}>
        {page === 'commands' && <><AdapterStatus adapter={adapter} blender={blender} error={toolsError} tool={tool} refresh={reconnect} />{capabilityError && !cap && <Notice>Capabilities unavailable: {capabilityError}. Start the local API ({API_BASE}) or check the adapter in Settings. <button className="btn" onClick={reconnect}>Retry API connection</button></Notice>}{cap && <><p className="muted">Core accepts image input: <code>{String(cap.tool.core_accepts_image_input)}</code> · {cap.tool.image_boundary_note}</p><CommandWorkspace key={tool} adapter={adapter} cap={cap} onJob={showJob} onDecision={value => { setDecision(previous => [...previous.slice(-29), value]); showJobs(true); }} /></>}{!cap && !capabilityError && <p role="status">Loading capability sections…</p>}</>}
        {(page === 'docs' || page === 'kanban') && <Reference page={page} />}
        {page === 'files' && <Files tool={tool} selected={file} onFile={setFile} cap={cap} onJob={showJob} onJobId={id => { void getJob(id).then(showJob, e => { setDecision(previous => [...previous, { error: message(e) }]); showJobs(true); }); }} />}
        {page === 'registry' && <Registry />}
        {page === 'pipeline' && <Pipeline />}
        {page === 'settings' && <Settings onReconnect={reconnect} />}
        {page === 'harness' && <Harness tool={tool} images={images} preview={preview} />}
        {page === 'images' && <Images tool={tool} adapter={adapter} images={images} onImage={image => setImages(previous => [...previous.filter(row => row.id !== image.id), image])} remove={id => setImages(previous => previous.filter(row => row.id !== id))} onJob={showJob} />}
        {page === 'assets' && <ExternalAssets />}
        {page === 'foreplay' && <Foreplay />}
      </Boundary></main>
      {jobsOpen && <Boundary><Jobs selected={selectedJob} decision={decision} onSelect={setJob} onClose={() => showJobs(false)} onFile={preview} /></Boundary>}
    </div><AddTool modal={addModal} refresh={reconnect} />
  </div></Glossary.Provider>;
}
function AdapterStatus({ adapter, blender, error, tool, refresh }: { adapter?: ToolView; blender?: ToolView; error: string; tool: string; refresh: () => void }) {
  const [result, setResult] = useState(''); const [busy, setBusy] = useState(false);
  const [diagnostics, setDiagnostics] = useState<Awaited<ReturnType<typeof getDiagnostics>>>();
  async function diagnose(run: boolean) { setBusy(true); try { if (run) await runDiagnostics(); setDiagnostics(await getDiagnostics()); } catch (e) { setResult(message(e)); } finally { setBusy(false); } }
  async function probe() { setBusy(true); try { const health = await runToolHealth(tool); setResult(health.ok ? `Health check passed${health.version ? ` (${health.version})` : ''}.` : health.detail ?? `Health check failed: exit ${health.exit_code ?? 'not available'}`); refresh(); } catch (e) { setResult(message(e)); } finally { setBusy(false); } }
  return <Panel title="Adapter status"><div className="toolbar"><span className="chip">{adapter?.state ?? 'Not connected'}</span><span className="muted break-all">{adapter?.binary.resolvedPath ?? 'Binary path not resolved'}</span>{(adapter?.binary.version ?? adapter?.health?.version) && <span className="chip">{adapter?.binary.version ?? adapter?.health?.version}</span>}<button className="btn" disabled={!adapter || adapter.state === 'disabled' || busy} onClick={() => void probe()}>Check adapter health</button></div>{error && <Notice>{error}. Check that the API is running or <a href="#settings" className="underline">open Settings</a>.</Notice>}{result && <Notice>{result}</Notice>}
    {adapter?.setupStates.filter(row => !row.ok).map(row => <Notice key={row.id}><strong>{row.message}</strong><p>{row.remedy}</p>{row.docsRef && <p>Reference: {row.docsRef}</p>}</Notice>)}
    {adapter?.state === 'unavailable' && <Notice>Configure a runnable binary in <a className="underline" href="#settings">Settings</a>, then recheck health.</Notice>}
    <details><summary>Setup diagnostics</summary><div className="toolbar my-2"><button className="btn" disabled={busy} onClick={() => void diagnose(false)}>Load diagnostics</button><button className="btn" disabled={busy} onClick={() => void diagnose(true)}>Run setup checks</button></div>{diagnostics?.items.map((row, i) => <div className="my-2" key={`${row.id}-${i}`}><span className="chip">{row.severity}</span> {row.message} {row.remedy} {row.docs_ref && <a className="underline" href="#docs">Documentation: {row.docs_ref}</a>}</div>)}</details>
    <details><summary>Blender / blender-mcp setup contract</summary><p className="mt-2">Registered placeholder · {blender?.state ?? 'disabled'}. Configure Blender and its MCP integration, register the server and a workspace root, then test the connection explicitly. No Blender jobs are available from this placeholder.</p>{blender?.setupStates.map(row => <p key={row.id}>{row.message} {row.remedy}</p>)}</details>
  </Panel>;
}
function AddTool({ modal, refresh }: { modal: React.RefObject<HTMLDialogElement>; refresh: () => void }) {
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setError(''); const form = event.currentTarget; try { const fields = new FormData(form); const data = JSON.parse(String(fields.get('manifest'))) as ToolManifestInput; if (!data || typeof data.id !== 'string' || typeof data.displayName !== 'string') throw new Error('Manifest must provide an id and displayName.'); await registerTool(data); form.reset(); modal.current?.close(); refresh(); } catch (e) { setError(message(e)); } finally { setBusy(false); } }
  return <dialog ref={modal} aria-labelledby="add-tool-title" className="panel w-[min(90vw,40rem)] p-5 text-ink-100 backdrop:bg-ink-950/75"><form className="space-y-4" onSubmit={submit}><h2 id="add-tool-title" className="text-xl">Add Tool</h2><p className="muted">Paste an adapter manifest for the local server to validate. Do not include secrets; use Settings to store them.</p><label className="field">Tool manifest JSON<textarea className="input min-h-48 font-mono" name="manifest" required /></label>{error && <Notice>{error}</Notice>}<div className="toolbar"><button className="btn btn-primary" disabled={busy}>Register adapter</button><button className="btn" type="button" onClick={() => modal.current?.close()}>Close add tool</button></div></form></dialog>;
}

function ExternalAssets() {
  const links = [
    { label: 'Poly Haven', href: 'https://polyhaven.com', note: 'CC0 (public domain) photo PBR scans. MapSynth ab/fit/marks/oracle --refs compare against these; the repository stores no scan files - download the scans yourself and add the folder as a read-only root. Scans used by the README: bark_willow, forrest_ground_01, rock_face_04, brown_mud_leaves_01.' },
    { label: 'MatSynth dataset (HuggingFace)', href: 'https://huggingface.co/datasets/gvecchio/MatSynth', note: 'Unrelated to MapSynth. A well-known dataset of PBR materials that shares the project former name ("Matsynth"). The MapSynth README states the two "have nothing to do with each other" (README.md:5-6). This dashboard never presents MatSynth as a MapSynth feature or data source, and never fetches it.' },
    { label: 'MapSynth upstream', href: 'https://github.com/xirtus/mapsynth', note: 'Source of the read-only clone at C:\\Users\\noobdenial\\Documents\\AI_Tools\\OpenCode\\GeoMeshy\\Mapsynth (commit f214b8b). MPL-2.0.' },
    { label: 'Foreplay engine', href: 'https://github.com/xirtus/Foreplay', note: 'The game engine where MapSynth materials are used (Flora forests); FLORA_MATERIALS=mapsynth is a Foreplay-side variable, not read by the mapsynth CLI.' },
    { label: 'MapSynth illustrated report', href: '', note: 'Browse it through the Files page (the clone is a read-only root); it is HTML - served per the global HTML safety rules. Local path: docs/reports/matsynth/index.html' },
  ];
  return <Panel title="External assets"><p className="muted">Static references only. The control plane never fetches these URLs server-side and never downloads content from them.</p><div className="grid gap-3">{links.map(link => <article key={link.href} className="rounded-md border border-ink-700 bg-ink-850 p-3"><h2 className="text-lg font-semibold">{link.label}</h2>{link.href ? <a className="underline" href={link.href} target="_blank" rel="noopener noreferrer">{link.href}</a> : <code>docs/reports/matsynth/index.html</code>}<p className="mt-2">{link.note}</p></article>)}</div><p className="muted">Links open in a new tab. GeoMeshy and MapSynth clones are read-only; nothing on this page writes to them.</p></Panel>;
}
function Foreplay() {
  return <Panel title="Foreplay game engine"><p className="muted">Source: <a className="underline" href="https://github.com/xirtus/Foreplay" target="_blank" rel="noopener noreferrer">https://github.com/xirtus/Foreplay</a> (default branch <code>master</code>, Rust, MPL-2.0 runtime / GPL-3.0 studio).</p>
    <h2 className="text-lg font-semibold">What it is</h2>
    <ul className="list-disc space-y-1 pl-5">
      <li>Foreplay is an AI-native Rust and Three.js (`3JSE`) game engine with a Godot 4-compatible studio.</li>
      <li>It is described as 19 modular Rust crates, 98,000+ lines of code, 563+ passing tests, 52 adversarial proptest suites, and 10/10 verification gates.</li>
      <li>It targets macOS (Metal), Linux/SteamOS (Vulkan), Windows (DX12), WebGPU/Three.js, and SexOS.</li>
      <li>It includes Studio Obsidian & Chroma workspaces, GPU path tracing, meshlet culling, Polyamour zero-export modeling, GDScript 2.0, and an AI harness.</li>
    </ul>
    <h2 className="text-lg font-semibold">Relation to MapSynth</h2>
    <ul className="list-disc space-y-1 pl-5">
      <li>MapSynth is listed in Foreplay’s “whole stack” as the material generator for bark, soil, rock, and other materials grown from math.</li>
      <li>Foreplay uses MapSynth materials in Flora forests.</li>
      <li>`FLORA_MATERIALS=mapsynth` is a Foreplay-side variable; the `mapsynth` CLI does not read it.</li>
      <li>MapSynth remains a separate Rust crate and is not bundled into this control plane.</li>
    </ul>
    <h2 className="text-lg font-semibold">System requirements</h2>
    <ul className="list-disc space-y-1 pl-5">
      <li>Rust 2024 edition toolchain and Cargo.</li>
      <li>A GPU/backend supported by wgpu for the interactive studio: Metal, Vulkan, DX12, or WebGPU.</li>
      <li>For SexOS-specific features, a SexOS runtime and compatible hardware; these are optional for the normal desktop path.</li>
      <li>Platform packages or tooling may be needed for the documented macOS/Linux packaging scripts.</li>
    </ul>
    <h2 className="text-lg font-semibold">Installation and configuration (quick overview)</h2>
    <ul className="list-disc space-y-1 pl-5">
      <li>Clone: <code>git clone https://github.com/xirtus/Foreplay.git</code></li>
      <li>Enter the repository: <code>cd Foreplay</code></li>
      <li>Launch the studio: <code>cargo run -p foreplay-editor -- --gui</code></li>
      <li>Run all tests: <code>cargo test --workspace</code></li>
      <li>Run verification gates: <code>cargo run -p foreplay-harness -- verify-all-gates</code></li>
      <li>Headless smoke: <code>cargo run -p foreplay-editor -- --headless</code></li>
      <li>Standalone player self-test: <code>cargo run -p foreplay-player -- --self-test</code></li>
    </ul>
    <p className="muted">This page is informational only. The control plane does not fetch, build, or run Foreplay.</p>
  </Panel>;
}
function Reference({ page }: { page: 'docs' | 'kanban' }) {
  const load = useCallback(async () => page === 'docs' ? (await import('virtual:local-fixtures/guide')).default : (await import('virtual:local-fixtures/board')).default, [page]);
  const { data, error } = useRemote(load);
  return <Panel title={page === 'docs' ? 'GeoMeshy GUI guide' : 'Project board'}>{error && <Notice>{error}</Notice>}{data ? <pre className="payload max-h-[65vh]" tabIndex={0}>{data}</pre> : !error && <p>Loading reference…</p>}</Panel>;
}
