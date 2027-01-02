import { useCallback, useEffect, useRef, useState } from 'react';
import { ecoTechStack } from '@/api/endpoints';
import { Notice, message, useRemote } from '@/ui/common';
import {
  groupByCategory, pillClass, resolveRefs, verifiedCount,
  type TechStackItem, type TechStackPayload,
} from '@/lib/tech-stack-model';

/** Green check: inline SVG, currentColor, 16px, stroke 2 non-scaling. */
function VerifiedCheck() {
  return <>
    <svg className="h-4 w-4 shrink-0 text-ok" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true">
      <path d="M20 6 9 17l-5-5" vectorEffect="non-scaling-stroke" />
    </svg>
    <span className="sr-only">Verified installed on this host.</span>
  </>;
}

function StatusPill({ item }: { item: TechStackItem }) {
  return <span className="flex flex-wrap items-center gap-1.5">
    <span className={`chip ${pillClass(item.status.pill)}`}>{item.status.label}</span>
    {item.status.conflict && <span className="chip border-warn/50 text-warn">{item.status.conflict}</span>}
    {item.status.paid && <span className="chip">Paid</span>}
    {item.status.owned === false && <span className="chip border-warn/50 text-warn">Not owned</span>}
  </span>;
}

function TechCard({ item, onOpen }: { item: TechStackItem; onOpen: (item: TechStackItem) => void }) {
  return <button type="button" onClick={() => onOpen(item)}
    className="tech-card flex h-full w-full flex-col gap-2 rounded-xl border border-ink-700 bg-ink-900 p-4 text-left">
    <span className="flex items-center gap-2">
      <span className="font-semibold">{item.name}</span>
      {item.installed.verified && <VerifiedCheck />}
    </span>
    <span className="muted text-xs">{item.keywords.join(' · ')}</span>
    <span className="mt-auto pt-1"><StatusPill item={item} /></span>
  </button>;
}

interface RelationEntry { key: string; label: string; note?: string; target?: TechStackItem }

function RelationGrid({ title, entries, onSwap }:
  { title: string; entries: RelationEntry[]; onSwap: (item: TechStackItem) => void }) {
  return <section className="space-y-2">
    <h3 className="eyebrow">{title}</h3>
    {entries.length === 0
      ? <p className="muted text-xs">None registered.</p>
      : <div className="rounded-2xl border border-ink-700 bg-ink-850 p-2">
          <div className="grid gap-2 sm:grid-cols-2">
            {entries.map((entry) => entry.target
              ? <button key={entry.key} type="button" onClick={() => onSwap(entry.target as TechStackItem)}
                  className="tech-card flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-left">
                  <span className="font-medium">{entry.label}</span>
                  {entry.target.installed.verified && <VerifiedCheck />}
                  {entry.note && <span className="muted ml-auto text-xs">{entry.note}</span>}
                </button>
              : <div key={entry.key}
                  className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2">
                  <span>{entry.label}</span>
                  {entry.note && <span className="muted ml-auto text-xs">{entry.note}</span>}
                </div>)}
          </div>
        </div>}
  </section>;
}

function TechModal({ payload, selected, onSwap, onClose }:
  { payload: TechStackPayload; selected: TechStackItem | null;
    onSwap: (item: TechStackItem) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (selected && !el.open) el.showModal();
    if (!selected && el.open) el.close();
  }, [selected]);
  useEffect(() => {
    // Swap selection without reopening: reset scroll, focus the heading.
    if (selected && dialog.current?.open) {
      dialog.current.scrollTop = 0;
      heading.current?.focus();
    }
  }, [selected]);
  const item = selected;
  return <dialog ref={dialog} aria-labelledby="tech-stack-title"
    onClose={onClose}
    onClick={(event) => { if (event.target === dialog.current) dialog.current?.close(); }}
    className="tech-modal max-h-[90dvh] w-[min(94vw,72rem)] overflow-auto overscroll-contain rounded-2xl border border-ink-700 bg-ink-900 p-5 text-ink-100 backdrop:bg-ink-950/75 sm:p-6">
    {item && <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h2 id="tech-stack-title" ref={heading} tabIndex={-1}
            className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            {item.name}{item.installed.verified && <VerifiedCheck />}
          </h2>
          <p className="muted text-xs">{item.license}</p>
          {item.url && <a className="text-xs text-cyan-200 underline" href={item.url}
            target="_blank" rel="noopener noreferrer">{item.url}</a>}
        </div>
        <button type="button" className="btn" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {item.keywords.map((keyword) => <span key={keyword} className="chip">{keyword}</span>)}
      </div>
      <div className="space-y-2">
        <StatusPill item={item} />
        <p className="muted text-xs">{item.status.detail}</p>
        {item.installed.evidence.map((line) =>
          <p key={line} className="text-xs text-ok">Evidence: {line}</p>)}
        {item.installed.missing.map((line) =>
          <p key={line} className="text-xs text-warn">Missing: {line}</p>)}
      </div>
      <ul className="list-disc space-y-1.5 pl-5">
        {item.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
      </ul>
      <RelationGrid title="Agent skills" onSwap={onSwap}
        entries={item.skills.map((skill) => ({
          key: skill.id, label: skill.label,
          note: skill.present ? 'present' : undefined,
          target: resolveRefs(payload.items, [skill.id], item.id)[0],
        }))} />
      <RelationGrid title="Integrates with" onSwap={onSwap}
        entries={resolveRefs(payload.items, item.integrates_with, item.id)
          .map((target) => ({ key: target.id, label: target.name, target }))} />
      <RelationGrid title="MCP servers" onSwap={onSwap}
        entries={item.mcp_servers.map((server) => ({
          key: server.label, label: server.label,
          target: server.id ? resolveRefs(payload.items, [server.id], item.id)[0] : undefined,
        }))} />
      <RelationGrid title="Similar tools" onSwap={onSwap}
        entries={resolveRefs(payload.items, item.similar, item.id)
          .map((target) => ({ key: target.id, label: target.name, target }))} />
      <p className="muted text-xs">Sources: {item.sources.join(', ')}</p>
    </div>}
  </dialog>;
}

export default function TechStack() {
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<TechStackItem | null>(null);
  const load = useCallback(() => ecoTechStack(revision > 0), [revision]);
  const { data, error } = useRemote(load);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-3">
      <p className="muted">
        {data
          ? `${verifiedCount(data.items)} verified / ${data.items.length} total — detected on this host, checked ${new Date(data.checked_at).toLocaleTimeString()}`
          : 'Loading tech stack…'}
      </p>
      <label className="ml-auto flex items-center gap-2 text-xs">
        <span className="sr-only">Search tools</span>
        <input className="input w-48" type="search" placeholder="Search tools…"
          value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <button type="button" className="btn" onClick={() => setRevision((v) => v + 1)}>Refresh</button>
    </div>
    {error && <Notice>Tech stack unavailable: {message(error)}</Notice>}
    {data && groupByCategory(data, query).map(({ category, items }) =>
      <section key={category.id} className="space-y-3">
        <div>
          <h2 className="eyebrow">{category.label}</h2>
          <p className="muted text-xs">{category.description}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => <TechCard key={item.id} item={item} onOpen={setSelected} />)}
        </div>
      </section>)}
    {data && groupByCategory(data, query).length === 0 && <p className="muted">No tools match “{query}”.</p>}
    {data && <TechModal payload={data} selected={selected}
      onSwap={setSelected} onClose={() => setSelected(null)} />}
  </div>;
}
