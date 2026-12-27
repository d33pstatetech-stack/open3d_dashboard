import { useCallback, useEffect, useMemo, useState } from 'react';
import { TIER_RANK, type CapabilitiesDocument, type CapabilityCommand, type CapabilityParameter, type Job, type ParamSuggestion, type Tier } from '@shared/contract';
import { createJob, fetchCapabilities, listFiles, listRoots, previewArgv, suggestParams } from '@/api/endpoints';
import { summarizeError, violationsFrom, type ErrorSummary } from '@/api/errors';
import type { ArgvPreview, JobRequest, PathRef, PositionalValue, RootView, ToolView } from '@/api/wire';
import { Json, Notice, Panel, message, useRemote, useStored } from './common';
import { Glossed, Term } from './Term';

export type BootCapabilities = Pick<CapabilitiesDocument, 'tiers' | 'commands' | 'tool' | 'glossary' | 'limits'>;
export const BOOT_SECTIONS = ['tiers', 'tool', 'commands', 'glossary', 'limits'] as const;
export async function loadCapabilities(tool: string): Promise<BootCapabilities> {
  const { data } = await fetchCapabilities(tool, [...BOOT_SECTIONS]);
  if (!Array.isArray(data?.commands) || !Array.isArray(data.glossary) || !data.tool || !data.tiers || !data.limits) throw new Error('The selected capability sections are missing from the API response.');
  return data as unknown as BootCapabilities;
}
export const atTier = (row: { mode_tier: Tier }, tier: Tier) => TIER_RANK[row.mode_tier] <= TIER_RANK[tier];
export const visibleCommands = (commands: CapabilityCommand[], tier: Tier) => commands.filter(row => atTier(row, tier));
export const visibleParameters = (command: CapabilityCommand, tier: Tier) => atTier(command, tier) ? command.parameters.filter(row => atTier(row, tier)) : [];
const tierNames = { fast: 'Fast / Easy', balanced: 'Balanced', advanced: 'Advanced' } as const;

type Field = { value: unknown; edited?: boolean; locked?: boolean; suggestion?: ParamSuggestion };
type FormState = { fields: Record<string, Field>; positions: Array<PositionalValue | null>; last?: JobRequest };
const initial: FormState = { fields: {}, positions: [] };
export const scriptWarning = 'Review the model and its dependencies before running. Rhai import checks are not a sandbox: only run scripts you trust. The browser does not execute model files.';

export function PathPicker({ label, roots, value, onChange, ext, directory, writable, describedBy }: {
  label: string; roots: RootView[]; value?: PathRef; onChange: (next: PathRef | undefined) => void;
  ext?: string; directory?: boolean; writable?: boolean; describedBy?: string;
}) {
  const id = value?.root_id ?? '';
  const load = useCallback(() => id && !writable ? listFiles({ root_id: id, ext, type: directory ? 'dir' : 'file', sort: 'name', order: 'asc', limit: 1000 }) : Promise.resolve(null), [id, ext, directory, writable]);
  const { data, error } = useRemote(load);
  return <div className="grid-fields">
    <label className="field">{label} root<select aria-describedby={describedBy} className="input" value={id} onChange={e => onChange(e.target.value ? { root_id: e.target.value, rel: '' } : undefined)}><option value="">Select a root</option>{roots.filter(root => root.exists && (!writable || root.writable && !root.protected)).map(root => <option key={root.id} value={root.id}>{root.label}</option>)}</select></label>
    {writable ? <label className="field">{label} relative destination<input aria-describedby={describedBy} className="input" value={value?.rel ?? ''} disabled={!id} onChange={e => onChange({ root_id: id, rel: e.target.value })} /></label> : <label className="field">{label}<select aria-describedby={describedBy} className="input" value={value?.rel ?? ''} disabled={!id} onChange={e => onChange({ root_id: id, rel: e.target.value })}><option value="">Select {directory ? 'directory' : 'file'}</option>{directory && <option value=".">Root directory</option>}{data?.items.filter(file => file.rootId === id).map(file => <option value={file.rel} key={file.rel}>{file.rel}</option>)}</select></label>}
    {error && id && <Notice>{error}</Notice>}
  </div>;
}

function Parameter({ param, field, roots, update, lock, errors }: { param: CapabilityParameter; field?: Field; roots: RootView[]; update: (value: unknown) => void; lock: () => void; errors: string[] }) {
  const label = param.flag_or_var;
  const id = `tip-${param.id}`;
  const value = field?.value;
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const opts = param.allowed_values_or_range.includes(' | ') ? param.allowed_values_or_range.split(' | ').map(x => x.trim()).filter(x => !x.includes('"')) : [];
  const csv = /^comma list of ([\w ,]+)$/i.exec(param.allowed_values_or_range)?.[1]?.split(',').map(x => x.trim());
  const attrs = { 'aria-label': label, 'aria-describedby': id, className: 'input' };
  const pathValue = value && typeof value === 'object' && 'root_id' in value ? value as PathRef : undefined;
  let control;
  if (param.type.startsWith('unknown')) control = <p>Documented option; no verified input type.</p>;
  else if (param.type === 'path') control = <PathPicker label={label} roots={roots} value={pathValue} describedBy={id} onChange={update} writable={/writable/i.test(param.allowed_values_or_range)} directory={/^a directory/i.test(param.allowed_values_or_range)} ext={/^PNG/i.test(param.allowed_values_or_range) ? '.png' : /^JSON/i.test(param.allowed_values_or_range) ? '.json' : undefined} />;
  else if (param.kind === 'switch' || param.type === 'boolean') control = <input type="checkbox" aria-label={label} aria-describedby={id} checked={value === true} onChange={e => update(e.target.checked)} />;
  else if (param.type === 'enum' && opts.length) control = <select {...attrs} value={text} onChange={e => update(e.target.value || undefined)}><option value="">Use default</option>{opts.map(opt => <option key={opt}>{opt}</option>)}</select>;
  else if (param.type === 'enum-or-pair' && opts.length) control = <div className="grid-fields"><select {...attrs} value={opts.includes(text) ? text : text ? '__custom' : ''} onChange={e => update(e.target.value === '__custom' ? ',' : e.target.value || undefined)}><option value="">Use default</option>{opts.map(opt => <option key={opt}>{opt}</option>)}<option value="__custom">Custom pair</option></select>{text && !opts.includes(text) && <input {...attrs} aria-label={`${label} custom pair`} value={text} onChange={e => update(e.target.value)} />}</div>;
  else if (param.type === 'csv-enum' && csv?.length) control = <div className="toolbar" role="group" aria-label={label} aria-describedby={id}>{csv.map(opt => <label key={opt} className="chip"><input type="checkbox" aria-describedby={id} checked={text.split(',').includes(opt)} onChange={e => update(csv.filter(item => item === opt ? e.target.checked : text.split(',').includes(item)).join(',') || undefined)} />{opt}</label>)}</div>;
  else if (param.type === 'vec2' || param.type === 'vec3' || param.type === 'size') {
    const size = param.type === 'size';
    const parts = text.split(size ? /x/i : ',');
    const count = size ? 2 : Number(param.type.at(-1));
    control = <div className="toolbar">{Array.from({ length: count }, (_, i) => <input key={i} {...attrs} className="input max-w-28" aria-label={`${label} ${size ? ['width', 'height'][i] : ['X', 'Y', 'Z'][i]}`} type="number" step={size ? 1 : 'any'} value={parts[i] ?? ''} onChange={e => { const next = Array.from({ length: count }, (_, j) => i === j ? e.target.value : parts[j] ?? ''); update(next.every(x => !x) ? undefined : size && !next[1] ? next[0] : next.join(size ? 'x' : ',')); }} />)}{size && <button type="button" className="btn" onClick={() => update(parts[0] || undefined)}>Square</button>}</div>;
  } else if (param.repeatable) control = <textarea {...attrs} value={Array.isArray(value) ? value.join('\n') : text} placeholder="One value per line" onChange={e => update(e.target.value.split('\n'))} />;
  else control = <input {...attrs} type={param.type === 'integer' || param.type === 'number' ? 'number' : 'text'} step={param.type === 'integer' ? 1 : 'any'} value={text} onChange={e => update(e.target.value === '' ? undefined : e.target.value)} />;
  return <div data-param-id={param.id} className="space-y-2 rounded-md border border-ink-700 bg-ink-850 p-3">
    <div className="toolbar"><Term label={label} tipId={id} tip={param.tooltip}><code>{label}</code></Term>{param.required && <span className="chip">Required</span>}{field?.edited && <span className="chip">Edited</span>}</div>
    {control}<p className="text-xs muted">Default: {param.default}. {param.allowed_values_or_range}</p>
    {field?.suggestion && <p className="text-sm text-cyan-200">System 1 · {Math.round(field.suggestion.confidence * 100)}% confidence — {field.suggestion.reason}</p>}
    <div className="toolbar"><label className="toolbar text-xs"><input type="checkbox" aria-label={`Lock ${label}`} aria-describedby={id} checked={Boolean(field?.locked)} onChange={lock} />Lock / override</label>{value !== undefined && <button type="button" className="btn" aria-label={`Reset ${label}`} aria-describedby={id} onClick={() => update(undefined)}>Reset</button>}</div>
    {errors.map((error, index) => <p key={index} className="text-red-300">{error}</p>)}
  </div>;
}

export function CommandWorkspace({ cap, adapter, onJob, onDecision }: { cap: BootCapabilities; adapter?: ToolView; onJob: (job: Job) => void; onDecision: (decision: unknown) => void }) {
  const [tier, setTier] = useStored<Tier>(`${cap.tool.id}:tier`, 'fast');
  const commands = visibleCommands(cap.commands, tier);
  const [selected, setSelected] = useState('');
  const command = commands.find(row => row.id === selected) ?? commands[0];
  return <div className="space-y-5"><Panel title="Command workbench">
    <div className="toolbar" role="group" aria-label="Command tier">{(Object.keys(tierNames) as Tier[]).map(key => <button className={`btn ${tier === key ? 'btn-primary' : ''}`} aria-pressed={tier === key} key={key} onClick={() => setTier(key)}>{tierNames[key]}</button>)}</div>
    <p className="muted">{cap.tiers[tier]?.description}</p><p className="eyebrow" data-testid="tier-counts">{commands.length} commands / {commands.reduce((count, row) => count + visibleParameters(row, tier).length, 0)} controls</p>
    <label className="field">Command<select className="input" value={command?.id ?? ''} onChange={event => setSelected(event.target.value)}>{commands.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
  </Panel>{command && <CommandForm key={`${cap.tool.id}:${command.id}`} tool={cap.tool.id} command={command} tier={tier} adapter={adapter} onJob={onJob} onDecision={onDecision} />}{tier === 'advanced' && <ScriptReference tool={cap.tool.id} limits={cap.limits} />}</div>;
}

const isPath = (value: PositionalValue | null): value is PathRef => Boolean(value && 'root_id' in value);
const scriptPaths = (positions: PositionalValue[]) => positions.filter((value): value is PathRef => isPath(value) && /\.(geo|rhai)$/i.test(value.rel));
function CommandForm({ tool, command, tier, adapter, onJob, onDecision }: { tool: string; command: CapabilityCommand; tier: Tier; adapter?: ToolView; onJob: (job: Job) => void; onDecision: (decision: unknown) => void }) {
  const { data: roots = [], error: rootError } = useRemote(listRoots);
  const [form, setForm] = useStored(`${tool}:${command.id}`, initial);
  const [intent, setIntent] = useState('');
  const [actionError, setActionError] = useState<ErrorSummary>();
  const [result, setResult] = useState<{ key: string; preview?: ArgvPreview; error?: ErrorSummary }>();
  const [busy, setBusy] = useState(false);
  const [assisting, setAssisting] = useState(false);
  const [assistNote, setAssistNote] = useState('');
  const [acceptedKey, accept] = useState('');
  const parameters = useMemo(() => visibleParameters(command, tier), [command, tier]);
  const request = useMemo<JobRequest>(() => ({ command: command.command, positionals: form.positions.flatMap(value => value && (isPath(value) ? value.rel && value.root_id : value.text.trim()) ? [value] : []), params: Object.fromEntries(parameters.flatMap(param => {
    const field = form.fields[param.id];
    const value = field?.value;
    if (value === undefined || value === '' || value === false && param.kind === 'switch') return [];
    const metadata = { source: field.suggestion ? 'system1' : 'user', locked: field.locked };
    if (value && typeof value === 'object' && 'root_id' in value) { const ref = value as PathRef; return ref.rel ? [[param.id, { value: ref.rel, root_id: ref.root_id, ...metadata }]] : []; }
    return [[param.id, { value: Array.isArray(value) ? value.filter(Boolean) : value, ...metadata }]];
  })) }), [command.command, form.fields, form.positions, parameters]);
  const requestKey = JSON.stringify(request);
  const wireRequest = useMemo(() => ({ ...request, ...(acceptedKey === requestKey && { confirm_untrusted: true }) }), [request, requestKey, acceptedKey]);
  const key = JSON.stringify(wireRequest);
  const incomplete = request.positionals.length < command.positionals.min;
  useEffect(() => {
    if (incomplete) return;
    const abort = new AbortController();
    const timeout = setTimeout(() => {
      previewArgv(tool, wireRequest, abort.signal).then(preview => { if (!abort.signal.aborted) setResult({ key, preview }); }, e => { if (!abort.signal.aborted) setResult({ key, error: summarizeError(e) }); });
    }, 150);
    return () => { clearTimeout(timeout); abort.abort(); };
  }, [tool, wireRequest, key, incomplete]);
  const current = !incomplete && result?.key === key ? result : undefined;
  const failure = current?.error ?? (current?.preview?.rejected ? { ...current.preview.rejected, details: current.preview.rejected.details ?? {} } : undefined);
  const validation = violationsFrom(failure?.details);
  const warnings = scriptPaths(request.positionals);
  const blockedByTrust = acceptedKey !== requestKey && (warnings.length > 0 || current?.preview?.requires_untrusted_confirmation || failure?.code === 'untrusted_script_confirmation_required');
  const setField = (id: string, field: (previous?: Field) => Field) => setForm(prev => ({ ...prev, fields: { ...prev.fields, [id]: field(prev.fields[id]) } }));
  function setPos(index: number, value: PositionalValue | null) { setForm(prev => { const positions = [...prev.positions]; positions[index] = value; return { ...prev, positions }; }); }
  async function run() {
    if (!current?.preview?.argv || blockedByTrust || failure) return;
    setBusy(true); setActionError(undefined);
    try { const job = await createJob(tool, wireRequest); setForm(prev => ({ ...prev, last: request })); onJob(job); }
    catch (e) { setActionError(summarizeError(e)); } finally { setBusy(false); }
  }
  async function assist() {
    setAssisting(true); setActionError(undefined);
    try {
      const suggestions = await suggestParams({ tool_id: tool, command: command.command, tier, intent, locked: Object.keys(form.fields).filter(id => form.fields[id].locked || form.fields[id].edited), current: Object.fromEntries(parameters.filter(param => !form.fields[param.id]?.locked && !form.fields[param.id]?.edited).map(param => [param.id, form.fields[param.id]?.value ?? null])), model: request.positionals.find(isPath) });
      onDecision(suggestions);
      setAssistNote((suggestions.provider || suggestions.decision?.provider ? `Provider: ${suggestions.provider ?? suggestions.decision?.provider}${suggestions.fallback_used ? ' (fallback)' : ''}. ` : '') + (suggestions.rejected.length ? suggestions.rejected.map(row => `${row.param_id}: ${row.reason}`).join('; ') : suggestions.suggestions.length ? 'Suggestions received. Locked and edited fields are unchanged.' : 'No suggestions returned for this request.'));
      setForm(prev => {
        const fields = { ...prev.fields };
        for (const suggestion of suggestions.suggestions) {
          const param = parameters.find(row => row.id === suggestion.param_id);
          if (!param || param.type === 'path' || fields[param.id]?.edited || fields[param.id]?.locked) continue;
          fields[param.id] = { value: param.type === 'csv-enum' && Array.isArray(suggestion.value) ? suggestion.value.join(',') : suggestion.value, suggestion };
        }
        return { ...prev, fields };
      });
    } catch (e) { setActionError(summarizeError(e)); } finally { setAssisting(false); }
  }
  const positionalKind = command.positionals.kind;
  const choices = /<([^>]*\|[^>]*)>/.exec(positionalKind)?.[1].split('|');
  const ext = /\.json/i.test(positionalKind) ? '.json' : /\.png/i.test(positionalKind) ? '.png' : /model/i.test(positionalKind) ? `.geo,.rhai${positionalKind.includes('.glb') ? ',.glb' : ''}` : undefined;
  const positionalCount = Math.max(command.positionals.min, form.positions.length);
  return <Panel title={command.title}>
    <p><Glossed text={command.summary} /></p>
    {command.accepts_image_input && <Notice>Comparison or rendering input only. GeoMeshy never builds geometry from an image.</Notice>}
    {rootError && <Notice>File roots: {rootError}. <a href="#settings" className="underline">Open Settings</a>.</Notice>}
    {command.positionals.max !== 0 && <fieldset className="space-y-3"><legend className="eyebrow">Command inputs</legend><p className="muted">{positionalKind}</p>
      {Array.from({ length: positionalCount }, (_, index) => {
        const value = form.positions[index] ?? null;
        const label = `Input ${index + 1}`;
        const text = value && 'text' in value ? value.text : '';
        const directory = positionalKind.startsWith('<dir>') && index === 0;
        const isText = /expression|filter text/i.test(positionalKind) || choices && index > 0;
        return <div className="space-y-2" key={index}>{choices && index === 1 ? <label className="field">{label}<select className="input" value={text} onChange={e => setPos(index, { text: e.target.value })}><option value="">Choose an action</option>{choices.map(choice => <option key={choice}>{choice}</option>)}</select></label> : isText ? <label className="field">{label}<input className="input" value={text} onChange={e => setPos(index, { text: e.target.value })} /></label> : <PathPicker label={label} roots={roots} value={isPath(value) ? value : undefined} onChange={next => setPos(index, next ?? null)} directory={directory} ext={ext} />}{index >= command.positionals.min && <button className="btn" onClick={() => setForm(prev => ({ ...prev, positions: prev.positions.filter((_, i) => i !== index) }))}>Remove {label.toLowerCase()}</button>}</div>;
      })}
      {(command.positionals.max === null || positionalCount < command.positionals.max) && <button className="btn" onClick={() => setPos(positionalCount, null)}>Add input</button>}
    </fieldset>}
    {parameters.length > 0 && <><div className="toolbar justify-between"><h3 className="eyebrow">Parameters</h3><button className="btn" onClick={() => setForm(prev => ({ ...prev, fields: Object.fromEntries(Object.entries(prev.fields).filter(([, field]) => field.locked)) }))}>Reset to defaults</button></div><div className="grid-fields">{parameters.map(param => <Parameter key={param.id} param={param} roots={roots} field={form.fields[param.id]} update={value => setField(param.id, field => ({ value, locked: field?.locked, edited: true }))} lock={() => setField(param.id, field => ({ ...field, value: field?.value, locked: !field?.locked }))} errors={validation.filter(row => row.param_id === param.id).map(row => row.message)} />)}</div>
    <details><summary>System 1 suggestions</summary><label className="field mt-2">Design intent<input className="input" value={intent} onChange={e => setIntent(e.target.value)} /></label><button className="btn mt-2" disabled={!intent.trim() || assisting} onClick={() => void assist()}>Suggest parameters</button> <a href="#settings" className="underline">Configure System 1</a>{assistNote && <Notice>{assistNote}</Notice>}</details></>}
    <div aria-live="polite" aria-label="Command array preview" className="space-y-2"><h3 className="eyebrow">Command array preview</h3><p className="muted">Server-resolved argv · preview spawns nothing.</p>
      {incomplete ? <p>Choose the required inputs.</p> : !current ? <p>Resolving preview…</p> : failure ? <Notice>{failure.message}{validation.length > 0 && <ul>{validation.map((row, i) => <li key={i}>{row.message}</li>)}</ul>}{failure.code === 'no_writable_root' && <a className="underline" href="#settings">Configure file roots</a>}</Notice> : current.preview && <><Json value={current.preview.argv} />{current.preview.cwd && <p>Working directory: <code>{current.preview.cwd}</code></p>}{current.preview.resolved?.positionals?.length > 0 && <ul>{current.preview.resolved.positionals.map((row, i) => <li key={i} className="break-all">{row.path}</li>)}</ul>}{(current.preview.resolved?.out?.path ?? current.preview.out?.path) && <p>Resolved output: <code>{current.preview.resolved?.out?.path ?? current.preview.out?.path}</code></p>}{current.preview.out_was_defaulted && <Notice>The server generates a new output path for each job. This preview shows an illustrative path; set an explicit destination where available to keep argv identical.</Notice>}<button className="btn" onClick={() => void navigator.clipboard.writeText(JSON.stringify(current.preview?.argv))}>Copy argv</button>{current.preview.warnings?.map((warning, index) => <Notice key={index}>{warning}</Notice>)}</>}
    </div>
    {blockedByTrust && <Notice>{scriptWarning}<ul>{warnings.map((file, index) => <li key={index}>{roots.find(root => root.id === file.root_id)?.label ?? file.root_id} / {file.rel} (pre-existing or imported)</li>)}{current?.preview?.untrusted?.filter(row => !warnings.some(file => file.root_id === row.root_id && file.rel === row.rel)).map((row, i) => <li key={`server-${i}`}>{row.root_id ?? '} {row.rel ?? '} ({row.origin})</li>)}</ul><label className="toolbar mt-2"><input type="checkbox" checked={false} onChange={() => accept(requestKey)} />I reviewed and trust this input</label></Notice>}
    {acceptedKey === requestKey && <button className="btn" onClick={() => accept('')}>Revoke script confirmation</button>}
    {actionError && <Notice>{actionError.message}</Notice>}
    <div className="toolbar"><button className="btn btn-primary" disabled={busy || !current?.preview?.argv || Boolean(failure) || blockedByTrust || !adapter || adapter.state === 'disabled' || adapter.state === 'unavailable'} onClick={() => void run()}>Run {command.command}</button><span className="muted">{form.last && JSON.stringify(form.last) === requestKey ? 'Matches last run' : form.last || Object.values(form.fields).some(field => field.edited) ? 'Modified · not submitted' : 'Not submitted'}</span></div>
  </Panel>;
}

function ScriptReference({ tool, limits }: { tool: string; limits: BootCapabilities['limits'] }) {
  const [data, setData] = useState<CapabilitiesDocument['script_api']>();
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  async function load() { setLoading(true); setError(''); try { const result = await fetchCapabilities(tool, ['script_api']); const api = result.data?.script_api; if (!api) throw new Error('Script API section unavailable.'); setData(api as CapabilitiesDocument['script_api']); } catch (e) { setError(message(e)); } finally { setLoading(false); } }
  const items = data ? [...data.functions, ...data.options].filter(row => row.flag_or_var.toLowerCase().includes(filter.toLowerCase())) : [];
  return <Panel title="Advanced reference"><details><summary>Runtime limits</summary><Json value={limits} /></details>{!data && <button className="btn" disabled={loading} onClick={() => void load()}>Load Script API reference</button>}{error && <Notice>{error}</Notice>}{data && <><p>{data.note}</p><label className="field">Search Script API<input className="input" value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }} /></label><div className="grid gap-2 sm:grid-cols-2">{items.slice(page * 40, page * 40 + 40).map(row => <div className="chip" key={row.id}><Term label={row.flag_or_var} tip={row.tooltip} notesFirst={row.tooltip_quality === 'registration-derived'} source={row.tooltip_quality === 'doc-mined' ? `Documented in ${row.source_md_files.join(', ')}` : undefined}><code className="break-all">{row.flag_or_var}</code></Term></div>)}</div><div className="toolbar"><button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous entries</button><span>{items.length} matches</span><button className="btn" disabled={(page + 1) * 40 >= items.length} onClick={() => setPage(page + 1)}>Next entries</button></div></>}</Panel>;
}




