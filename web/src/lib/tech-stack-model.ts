/** Pure helpers for the Tech Stack tab (unit-tested, no React/fetch). */
export interface TechStackItem {
  id: string; name: string; category: string; keywords: string[];
  status: { pill: string; label: string; detail: string; conflict: string | null; paid: boolean; owned: boolean | null };
  installed: { verified: boolean; evidence: string[]; missing: string[] };
  license: string; url: string | null; bullets: string[];
  skills: Array<{ id: string; label: string; present: boolean }>;
  integrates_with: string[];
  mcp_servers: Array<{ id: string | null; label: string }>;
  similar: string[]; sources: string[];
}
export interface TechStackCategory { id: string; label: string; description: string }
export interface TechStackPayload {
  generated_at: string; checked_at: string;
  categories: TechStackCategory[]; items: TechStackItem[];
}

export function groupByCategory(payload: TechStackPayload, query = ""):
  Array<{ category: TechStackCategory; items: TechStackItem[] }> {
  const q = query.trim().toLowerCase();
  const match = (item: TechStackItem) => !q
    || [item.name, item.id, item.license, ...item.keywords].join(" ").toLowerCase().includes(q);
  return payload.categories
    .map((category) => ({
      category,
      items: payload.items.filter((i) => i.category === category.id && match(i)),
    }))
    .filter((group) => group.items.length > 0);
}

/** Resolve relation ids to cards; unknown/self refs are dropped. */
export function resolveRefs(items: TechStackItem[], refs: string[], selfId?: string): TechStackItem[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return refs.flatMap((ref) => {
    const hit = ref === selfId ? undefined : byId.get(ref);
    return hit ? [hit] : [];
  });
}

export function verifiedCount(items: TechStackItem[]): number {
  return items.filter((i) => i.installed.verified).length;
}

/** Pill tone classes (dark ink palette; ok/warn/bad tokens exist). */
export function pillClass(pill: string): string {
  switch (pill) {
    case "ready": return "border-ok/50 bg-ok/10 text-ok";
    case "configured": case "degraded": case "detected":
      return "border-warn/50 bg-warn/10 text-warn";
    case "bypassed": return "border-bad/50 bg-bad/10 text-bad";
    case "remote": return "border-cyan-700 bg-cyan-950 text-cyan-200";
    default: return "border-ink-600 bg-ink-850 text-ink-300";
  }
}
