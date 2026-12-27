import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { GlossaryEntry, Tooltip } from '@shared/contract';

export const Glossary = createContext<GlossaryEntry[]>([]);
export const tooltipFields = {
  short_definition: 'Definition', cad_jargon_explanation: 'In plain English',
  impact_when_increased: 'If you increase it', impact_when_decreased: 'If you decrease it', tradeoffs_or_notes: 'Trade-offs & notes',
} satisfies Record<keyof Tooltip, string>;

export function Term({ id, tip, label, children, tipId, notesFirst, source }: {
  id?: string; tip?: Tooltip; label?: string; children?: ReactNode; tipId?: string; notesFirst?: boolean; source?: string;
}) {
  const entry = useContext(Glossary).find(row => row.id === id);
  const uid = useId();
  const description = tipId ?? uid;
  const [open, setOpen] = useState(false);
  const [below, setBelow] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const trigger = useRef<HTMLButtonElement>(null);
  const suppressFocus = useRef(false);
  const show = useCallback(() => { setBelow((trigger.current?.getBoundingClientRect().top ?? 0) < innerHeight / 2); setOpen(true); }, []);
  useEffect(() => {
    const row = trigger.current?.closest('[data-param-id]');
    const linkedField = (target: EventTarget | null) => target instanceof Element && target !== trigger.current && target.getAttribute('aria-describedby') === description;
    function focus(event: FocusEvent) { if (linkedField(event.target)) show(); }
    function blur(event: FocusEvent) { if (linkedField(event.target)) setOpen(false); }
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !linkedField(event.target)) return;
      event.stopPropagation();
      clearTimeout(timer.current);
      suppressFocus.current = true;
      trigger.current?.focus();
      suppressFocus.current = false;
      setOpen(false);
    }
    row?.addEventListener('focusin', focus as EventListener);
    row?.addEventListener('focusout', blur as EventListener);
    row?.addEventListener('keydown', dismiss as EventListener);
    return () => {
      row?.removeEventListener('focusin', focus as EventListener);
      row?.removeEventListener('focusout', blur as EventListener);
      row?.removeEventListener('keydown', dismiss as EventListener);
    };
  }, [description, show]);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!tip && !entry) return <>{children ?? label}</>;
  const content = tip ?? {
    short_definition: entry!.short_definition, cad_jargon_explanation: entry!.plain_english,
    impact_when_increased: 'Not an adjustable value; see the relevant parameter.',
    impact_when_decreased: 'Not an adjustable value; see the relevant parameter.', tradeoffs_or_notes: entry!.notes,
  };
  function schedule(next: boolean) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => next ? show() : setOpen(false), next ? 150 : 300);
  }
  const keys = Object.keys(tooltipFields) as Array<keyof Tooltip>;
  if (notesFirst) keys.unshift(keys.pop()!);
  return <span className="inline-flex items-baseline gap-1" onMouseEnter={() => schedule(true)} onMouseLeave={() => schedule(false)}
    onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); clearTimeout(timer.current); setOpen(false); trigger.current?.focus(); } }}>
    {children}<button ref={trigger} type="button" className="term-trigger" aria-label={`Explain ${label ?? entry?.term ?? 'parameter'}`} aria-describedby={description}
      onFocus={() => { clearTimeout(timer.current); if (!suppressFocus.current) show(); }} onBlur={() => { clearTimeout(timer.current); setOpen(false); }} onClick={show}>{id && !children ? entry?.term : '?'}</button>
    <span id={description} role="tooltip" className={open ? `term-popup ${below ? 'top-[12vh]' : 'bottom-[12vh]'}` : 'sr-only'}>
      {open ? <>{source && <span className="chip">{source}</span>}{keys.map(key => <span className="block" key={key}><strong className="text-cyan-200">{tooltipFields[key]}</strong><span className="block">{content[key]}</span></span>)}</> : content.short_definition}
    </span>
  </span>;
}

export function Glossed({ text }: { text: string }) {
  const entries = useContext(Glossary);
  const aliases = entries.flatMap(entry => [entry.term, entry.id, ...entry.aliases].filter(alias => alias.length >= 3).map(alias => ({ alias, id: entry.id })));
  if (!aliases.length) return <>{text}</>;
  const lookup = new Map(aliases.map(({ alias, id }) => [alias.toLowerCase(), id]));
  const pattern = new RegExp(`(${[...lookup.keys()].sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return <>{text.split(pattern).map((part, index) => index % 2 ? <Term key={index} id={lookup.get(part.toLowerCase())}>{part}</Term> : part)}</>;
}

