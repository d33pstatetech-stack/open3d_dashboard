import { describe, expect, it } from 'vitest';
import {
  groupByCategory, pillClass, resolveRefs, verifiedCount,
  type TechStackItem, type TechStackPayload,
} from './tech-stack-model';

const item = (id: string, category: string, verified = false): TechStackItem => ({
  id, name: id, category, keywords: ['kw'],
  status: { pill: 'slot', label: 'Slot', detail: '', conflict: null, paid: false, owned: null },
  installed: { verified, evidence: [], missing: [] },
  license: 'MIT', url: null, bullets: [],
  skills: [], integrates_with: [], mcp_servers: [], similar: [], sources: ['catalog'],
});
const payload: TechStackPayload = {
  generated_at: '', checked_at: '',
  categories: [
    { id: 'generate', label: 'Generate', description: '' },
    { id: 'view', label: 'View', description: '' },
  ],
  items: [item('a', 'generate', true), item('b', 'generate'), item('c', 'view')],
};

describe('tech-stack model', () => {
  it('groups by category in order and filters by search', () => {
    const groups = groupByCategory(payload);
    expect(groups.map((g) => g.category.id)).toEqual(['generate', 'view']);
    expect(groups[0]?.items.map((i) => i.id)).toEqual(['a', 'b']);
    expect(groupByCategory(payload, 'c').flatMap((g) => g.items.map((i) => i.id))).toEqual(['c']);
    expect(groupByCategory(payload, 'zzz')).toEqual([]);
  });
  it('resolves refs, dropping unknown and self', () => {
    expect(resolveRefs(payload.items, ['b', 'nope', 'a'], 'a').map((i) => i.id)).toEqual(['b']);
  });
  it('counts verified and maps pill tones', () => {
    expect(verifiedCount(payload.items)).toBe(1);
    expect(pillClass('ready')).toContain('text-ok');
    expect(pillClass('bypassed')).toContain('text-bad');
    expect(pillClass('degraded')).toContain('text-warn');
    expect(pillClass('slot')).toContain('text-ink-300');
  });
});
