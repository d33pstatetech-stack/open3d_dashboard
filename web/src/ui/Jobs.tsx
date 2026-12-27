import { useEffect, useState } from 'react';
import { TERMINAL_JOB_STATES, type Job, type JobExitPayload, type JobLogLine, type JobStatePayload } from '@shared/contract';
import { cancelJob, getJob, jobEventsPath, listJobs } from '@/api/endpoints';
import { normalizeArtifact, normalizeJob } from '@/api/normalize';
import { openSse } from '@/api/sse';
import type { PathRef } from '@/api/wire';
import { Json, Notice, message } from './common';

const failureLabels = { check_failed: 'Checks failed', model_error: 'Model error', usage_error: 'Usage error', spawn_failed: 'Could not start', timeout: 'Timed out', cancelled: 'Cancelled', interrupted: 'Interrupted', unknown: 'Unknown failure' };
export function Jobs({ selected, decision, onSelect, onClose, onFile }: { selected: Job | null; decision: unknown[]; onSelect: (job: Job) => void; onClose: () => void; onFile: (file: PathRef) => void }) {
  const [history, setHistory] = useState<Job[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { let active = true; listJobs({ limit: 30 }).then(result => { if (active) setHistory(result.items); }, e => { if (active) setError(message(e)); }); return () => { active = false; }; }, [selected?.id]);
  return <aside className="panel p-5 space-y-4" aria-label="Jobs drawer"><div className="toolbar justify-between"><h2 className="text-lg font-semibold">Jobs & activity</h2><button className="btn" onClick={onClose}>Close jobs drawer</button></div>
    <div className="toolbar"><a className="btn" href="#docs">Docs</a><a className="btn" href="#kanban">Kanban</a></div>
    {error && <Notice>{error}</Notice>}
    <label className="field">Recent jobs<select className="input" value={selected?.id ?? ''} onChange={event => { const id = event.target.value; if (id) void getJob(id).then(onSelect, e => setError(message(e))); }}><option value="">Select a job</option>{selected && !history.some(job => job.id === selected.id) && <option value={selected.id}>{selected.command} · {selected.id}</option>}{history.map(job => <option key={job.id} value={job.id}>{job.command} · {job.id}</option>)}</select></label>
    {selected ? <JobDetails key={selected.id} initial={selected} onFile={onFile} /> : <p className="muted">Run a command or choose a recent job to see output.</p>}
    <details><summary>System 1 decision log</summary>{decision.length > 0 ? <Json value={decision} /> : <p>No suggestions requested.</p>}</details>
  </aside>;
}
function JobDetails({ initial, onFile }: { initial: Job; onFile: (file: PathRef) => void }) {
  const [job, setJob] = useState(initial);
  const [lines, setLines] = useState<JobLogLine[]>([]);
  const [status, setStatus] = useState('Connecting…');
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  useEffect(() => {
    let active = true;
    const stream = openSse({ path: jobEventsPath(initial.id), onOpen: () => setStatus('Connected'), onClose: reason => { if (active) setStatus(reason === 'done' ? 'Complete' : 'Stream closed'); }, onError: (e, retry) => { if (active) setStatus(retry ? `Reconnecting: ${message(e)}` : message(e)); }, onEvent(event, data, id) {
      if (!active) return;
      if (event === 'snapshot') {
        const raw = data as { job?: unknown; id?: string } | null;
        if (raw?.job || raw?.id) setJob(normalizeJob(raw.job ?? raw));
      } else if (event === 'state' && data && typeof data === 'object') {
        const payload = data as JobStatePayload;
        setJob(prev => ({ ...prev, ...payload }));
      } else if (event === 'stdout' || event === 'stderr') {
        const payload = data as Partial<JobLogLine> | null;
        setLines(prev => [...prev.slice(-1999), { ...payload, seq: payload?.seq ?? Number(id ?? prev.length), stream: event, line: payload?.line ?? String(data ?? ''), t_ms: payload?.t_ms ?? 0, truncated: payload?.truncated ?? false }]);
      } else if (event === 'artifact') {
        const artifact = normalizeArtifact((data as { artifact?: unknown } | null)?.artifact ?? data);
        if (artifact.rel) setJob(prev => ({ ...prev, artifacts: [...prev.artifacts.filter(row => row.rel !== artifact.rel || row.root_id !== artifact.root_id), artifact] }));
      } else if (event === 'exit' && data && typeof data === 'object') {
        const payload = data as JobExitPayload;
        setJob(prev => ({ ...prev, exit_code: payload.code ?? prev.exit_code, signal: payload.signal ?? prev.signal, duration_ms: payload.duration_ms ?? prev.duration_ms }));
      } else if (event === 'error') {
        setError(typeof data === 'string' ? data : 'The server reported a job stream error.');
      } else if (event === 'done') {
        void getJob(initial.id).then(value => { if (active) setJob(value); }, e => { if (active) setError(message(e)); });
      }
    } });
    return () => { active = false; stream.close(); };
  }, [initial.id]);
  const terminal = TERMINAL_JOB_STATES.includes(job.state);
  let structured: unknown;
  if (terminal && !job.truncated.stdout) {
    const stdout = lines.filter(line => line.stream === 'stdout').map(line => line.line).join('\n').trim();
    if (stdout.startsWith('{') || stdout.startsWith('[')) {
      try { structured = JSON.parse(stdout); } catch { /* Non-JSON logs remain visible above. */ }
    }
  }
  async function cancel() { setCancelling(true); try { await cancelJob(job.id); setJob(await getJob(job.id)); } catch (e) { setError(message(e)); } finally { setCancelling(false); } }
  return <div className="space-y-3"><div className="toolbar" aria-live="polite"><span className="chip">{job.state}</span><span>{job.failure_kind ? failureLabels[job.failure_kind] : ''}</span>{job.exit_code !== null && <span>Exit {job.exit_code}</span>}<span className="muted">{status}</span></div>
    <button className="btn btn-danger" disabled={terminal || cancelling || job.state === 'cancelling'} onClick={() => void cancel()}>Cancel job</button>{error && <Notice>{error}</Notice>}
    <details open><summary>Spawned command array</summary><Json value={job.argv} /></details>
    <h3 className="eyebrow">Live job logs</h3><pre className="payload" role="log" aria-label="Live job logs" tabIndex={0}>{lines.length ? lines.map((line, i) => <span className={`block ${line.stream === 'stderr' ? 'text-red-300' : ''}`} key={`${line.seq}-${i}`}>{line.stream} │ {line.line}{line.truncated ? ' [truncated]' : ''}</span>) : 'No log output yet.'}</pre>
    {structured !== undefined && <details><summary>Structured job output</summary><Json value={structured} /></details>}<h3 className="eyebrow">Artifacts</h3>{job.artifacts.length ? <ul className="space-y-2">{job.artifacts.map(file => <li key={`${file.root_id}/${file.rel}`}><button className="btn max-w-full break-all" onClick={() => onFile({ root_id: file.root_id, rel: file.rel })}>{file.rel}</button></li>)}</ul> : <p className="muted">No artifacts recorded.</p>}
  </div>;
}



