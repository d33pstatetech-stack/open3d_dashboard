/**
 * Tech Stack aggregation: curated catalog (tech-stack-catalog.ts) merged
 * with live source registries. Source registries win over curation for
 * license/status/conflict/paid/disabled so warnings cannot drift.
 *
 * Green-check honesty: `installed.verified` is true only when the item's
 * own probe verifies AND every depends_on item verifies (recursive,
 * cycle-guarded). URL/env presence alone is "configured", never verified.
 * Disabled registry entries, slot/watchlist/bypassed/reference tools, and
 * detected-but-bypassed tools (Filament CNF-007, symplect3d CNF-014,
 * Blender without a recorded version CNF-005) never verify. Action
 * "configured" is presence only and never verifies either — pymeshlab2
 * (CNF-006) included: an executable PYMESHLAB2_PYTHON does not prove the
 * library imports, so it is configured/detected only, no green check.
 * Sole exception: an action whose configured state is itself a passed
 * version probe (bob, CNF-028; catalog verifiedAction + action.verified)
 * verifies — presence alone still never does.
 *
 * Probes here are fs-access only: no exec, no network, no client input.
 * (The bob version spawn lives in ecosystem.ts actionsStatus.)
 * Evidence strings name the mechanism, never env values or absolute paths.
 */
import { access as fsAccess, constants, stat as fsStat } from "node:fs/promises";
import path from "node:path";
import { AI_MODELS, BLENDER_PRESETS, REGISTRY_ENTRIES, actionsStatus, type ActionStatus } from "../ecosystem.js";
import { TOOL_REGISTRY, toolStatus } from "../pipeline/registry.js";
import { scanSkills } from "../pipeline/skills.js";
import { pathCandidates } from "../adapters/resolve.js";
import type { ToolSummary } from "../adapters/types.js";
import {
  TECH_STACK_CATALOG, TECH_STACK_CATEGORIES,
  type TechStackCatalogEntry, type TechStackStatusKind,
} from "./tech-stack-catalog.js";

export type ProbeLevel = "verified" | "configured" | "detected" | "missing" | "none";

export interface TechStackDeps {
  projectRoot: string;
  env?: NodeJS.ProcessEnv;
  adapters?: Array<Pick<ToolSummary, "id" | "state" | "health" | "setup_states">>;
  actions?: ActionStatus[];
  skillIds?: string[];
  /** Presence only; values never enter the payload. */
  hasSecret?: (name: string) => boolean;
  access?: (target: string, mode: number) => Promise<void>;
  stat?: (target: string) => Promise<{ isFile: () => boolean }>;
  catalog?: TechStackCatalogEntry[];
  now?: () => Date;
}

interface ProbeResult {
  level: ProbeLevel;
  evidence: string[];
  missing: string[];
  pillOverride?: { pill: string; label: string };
  /** Live detail/conflict replacing curated statusLabel/conflict, so a
   * configured/detected card never shows a stale "bypassed" detail.
   * conflictOverride undefined = keep merged conflict; null = clear. */
  detailOverride?: string;
  conflictOverride?: string | null;
}

const VERIFY_ELIGIBLE: ReadonlySet<TechStackStatusKind> = new Set(["ready"]);

export async function buildTechStack(deps: TechStackDeps) {
  const env = deps.env ?? process.env;
  const access = deps.access ?? fsAccess;
  const stat = deps.stat ?? fsStat;
  const catalog = deps.catalog ?? TECH_STACK_CATALOG;
  const actions = deps.actions ?? await actionsStatus(deps.projectRoot);
  const skillIds = new Set(deps.skillIds ?? scanSkills(deps.projectRoot).map((s) => s.id));
  const adapters = new Map((deps.adapters ?? []).map((a) => [a.id, a]));
  const actionById = new Map(actions.map((a) => [a.id, a]));
  const hasSecret = deps.hasSecret ?? ((name: string) => Boolean(env[name]?.trim()));

  // access() alone accepts directories (X_OK/F_OK pass on dirs), so every
  // probe also requires a regular file (stat follows symlinks: a venv
  // python symlink to a real interpreter still counts).
  const exists = async (target: string, mode: number) => {
    try {
      if (!(await stat(target)).isFile()) return false;
      await access(target, mode); return true;
    } catch { return false; }
  };
  const executableAt = (target: string) => exists(target, constants.X_OK);
  const onPath = async (names: string[]) => {
    for (const name of names)
      for (const candidate of pathCandidates(name, env))
        if (await executableAt(candidate)) return name;
    return null;
  };

  async function probe(entry: TechStackCatalogEntry): Promise<ProbeResult> {
    const p = entry.probe;
    switch (p.kind) {
      case "adapter": {
        const adapter = adapters.get(p.adapterId);
        if (!adapter) return { level: "missing", evidence: [], missing: [`adapter ${p.adapterId} not registered`] };
        if (adapter.state === "ready" && adapter.health.ok)
          return { level: "verified", evidence: [`adapter ${p.adapterId} ready, health check ok${adapter.health.version ? ` (${adapter.health.version})` : ""}`], missing: [] };
        if (adapter.state === "degraded") {
          const warn = adapter.setup_states.filter((s) => !s.ok && s.severity === "warn").map((s) => s.id);
          return { level: "detected", evidence: [`adapter ${p.adapterId} present but degraded`],
            missing: [`adapter degraded: warn setup states ${warn.join(", ") || "unknown"}`],
            pillOverride: { pill: "degraded", label: "Degraded" } };
        }
        if (adapter.state === "disabled")
          return { level: "missing", evidence: [], missing: [`adapter ${p.adapterId} disabled`],
            pillOverride: { pill: "disabled", label: "Disabled" } };
        return { level: "missing", evidence: [],
          missing: [`adapter ${p.adapterId} ${adapter.state}, health ${adapter.health.ok ? "ok" : "not ok"}`],
          pillOverride: { pill: "missing", label: "Not available on this host" } };
      }
      case "action": {
        const action = actionById.get(p.actionId);
        if (!action) return { level: "missing", evidence: [], missing: [`action ${p.actionId} not registered`] };
        // Structural, never free-text: the catalog's detectedOnly flag and
        // the action's detected/configured booleans decide the pill. Even
        // if a detectedOnly action somehow reports configured, it stays
        // Detected — Bypassed and never verifies (Filament CNF-007,
        // symplect3d CNF-014).
        const detected = action.detected ?? action.configured;
        if (p.detectedOnly) {
          if (detected || action.configured)
            return { level: "detected", evidence: [action.detail],
              missing: [`detected but Bypassed${action.conflict ? ` (see CONFLICTS.md#${action.conflict})` : ""} — never counts as verified`],
              pillOverride: { pill: "bypassed", label: "Detected — Bypassed" },
              detailOverride: action.detail,
              conflictOverride: action.conflict ?? undefined };
          return { level: "missing", evidence: [], missing: [action.detail] };
        }
        if (p.verifiedAction && action.configured && action.verified)
          // Configured here is a passed `bob version` probe, not
          // presence (CNF-028): the one action that may verify.
          return { level: "verified", evidence: [action.detail], missing: [],
            detailOverride: action.detail,
            conflictOverride: action.conflict ?? undefined };
        if (action.configured)
          // Configured is presence only, NEVER verified (pymeshlab2
          // CNF-006: executable python != importable library). Detail and
          // conflict merge from the live action / catalog configuredDetail
          // so the card cannot show a configured pill over a stale
          // "bypassed (not installed)" detail.
          return { level: "configured",
            evidence: [`action ${p.actionId} configured (${p.remoteOnly ? "URL presence only, reachability not probed" : "presence only"})`],
            missing: p.configuredDetail ? [p.configuredDetail] : [],
            detailOverride: p.configuredDetail ?? action.detail,
            ...(p.configuredDetail ? {} : { conflictOverride: action.conflict }) };
        if (p.verifiedAction && detected)
          // Binary present but its version probe failed: detected,
          // never verified, and the detail says why.
          return { level: "detected", evidence: [action.detail],
            missing: ["version probe failed — presence does not count as verified"],
            pillOverride: { pill: "detected", label: "Detected — version probe failed" },
            detailOverride: action.detail,
            conflictOverride: action.conflict ?? undefined };
        return { level: "missing", evidence: [], missing: [action.detail] };
      }
      case "env_executable": {
        const fromEnv = env[p.env]?.trim();
        const via = fromEnv && await executableAt(fromEnv) ? p.env : await onPath(p.names) ? "PATH" : null;
        if (via) return { level: p.detectedOnly ? "detected" : "verified",
          evidence: [`executable found via ${via}`],
          missing: p.detectedOnly ? [p.detectedLabel ?? "detected only — does not count as verified"] : [],
          ...(p.detectedOnly ? { pillOverride: { pill: "detected", label: p.detectedLabel ?? "Detected" } } : {}) };
        return { level: "missing", evidence: [], missing: [`no executable via ${p.env} or PATH (${p.names.join("/")})`] };
      }
      case "path_executable": {
        const name = await onPath(p.names);
        if (name) return { level: "verified", evidence: [`executable ${name} found on PATH`], missing: [] };
        return { level: "missing", evidence: [], missing: [`no executable on PATH (${p.names.join("/")})`] };
      }
      case "skill_dir":
        return skillIds.has(p.skillId)
          ? { level: "detected", evidence: [`skill directory .agents/skills/${p.skillId} present`],
              missing: ["registry entry disabled — presence does not count as verified"] }
          : { level: "missing", evidence: [], missing: [`skill .agents/skills/${p.skillId} not installed`] };
      case "node_module": {
        for (const base of ["node_modules", path.join("web", "node_modules")])
          if (await exists(path.join(deps.projectRoot, base, p.pkg, "package.json"), constants.F_OK))
            return { level: "verified", evidence: [`node module ${p.pkg} present in bundled dependencies`], missing: [] };
        return { level: "missing", evidence: [], missing: [`node module ${p.pkg} not installed`] };
      }
      case "file":
        return await exists(path.join(deps.projectRoot, p.rel), constants.F_OK)
          ? { level: "verified", evidence: [p.label], missing: [] }
          : { level: "missing", evidence: [], missing: [`bundled file missing: ${p.label}`] };
      case "env_presence": {
        const absent = p.envs.filter((name) => !hasSecret(name) && !env[name]?.trim());
        return absent.length === 0
          ? { level: "configured", evidence: [`${p.envs.join(" + ")} present (presence only, value never read into this payload)`], missing: [] }
          : { level: "missing", evidence: [], missing: [`not configured: ${absent.join(", ")} absent`] };
      }
      case "none":
        return { level: "none", evidence: [], missing: [p.label] };
    }
  }

  // Merge live source registries over curation (source wins), dedup by id:
  // one card per tool no matter how many registries mention it.
  const toolById = new Map(TOOL_REGISTRY.map((t) => [t.id, t]));
  const registryById = new Map<string, (typeof REGISTRY_ENTRIES)[number]>(REGISTRY_ENTRIES.map((e) => [e.id, e]));
  const aiById = new Map(AI_MODELS.map((m) => [m.id, m]));
  const presetById = new Map<string, (typeof BLENDER_PRESETS)[number]>(BLENDER_PRESETS.map((e) => [e.id, e]));
  const ids = new Set(catalog.map((e) => e.id));

  const merged = catalog.map((entry) => {
    const tool = toolById.get(entry.id);
    const registry = registryById.get(entry.id);
    const ai = aiById.get(entry.id);
    const preset = presetById.get(entry.id);
    const sources = ["catalog"];
    if (tool) sources.push("pipeline-registry");
    if (registry) sources.push("ecosystem-registry");
    if (ai) sources.push("ai-models");
    if (preset) sources.push("blender-presets");
    if (entry.probe.kind === "adapter") sources.push("adapter");
    if (entry.probe.kind === "action") sources.push("actions");
    let statusKind = entry.statusKind;
    // A disabled registry entry wins, except a bypassed tool keeps its
    // bypassed identity (symplect3d: registry skill disabled + CNF-014)
    // and a ready tool keeps its ready identity: a disabled
    // registry/preset entry is one surface (bob's MCP, CNF-028), not
    // the tool, and the tool's own probe governs the green check.
    if ((registry?.disabled || preset?.disabled) && statusKind !== "bypassed" && statusKind !== "ready")
      statusKind = "disabled";
    else if (tool && (toolStatus(tool) === "watchlist" || toolStatus(tool) === "bypassed"))
      statusKind = toolStatus(tool) as TechStackStatusKind;
    return {
      entry, sources, statusKind,
      license: ai?.license_warning ?? tool?.license ?? entry.license,
      conflict: tool?.conflict ?? preset?.conflict ?? entry.conflict,
      paid: tool?.paid ?? entry.paid,
      owned: tool?.owned ?? entry.owned ?? null,
      url: tool?.url ?? entry.url,
    };
  });

  const probes = new Map<string, ProbeResult>();
  await Promise.all(merged.map(async (m) => {
    const result = await probe(m.entry);
    if (result.level === "verified" && !VERIFY_ELIGIBLE.has(m.statusKind)) {
      result.level = "detected";
      result.missing.push(m.statusKind === "remote"
        ? "remote tool: bundled code alone does not verify; its service dependency must verify"
        : `status ${m.statusKind}: detection does not count as installed/verified`);
    }
    probes.set(m.entry.id, result);
  }));

  const byId = new Map(merged.map((m) => [m.entry.id, m]));
  const verifiedCache = new Map<string, boolean>();
  function isVerified(id: string, visiting: Set<string>): boolean {
    const cached = verifiedCache.get(id);
    if (cached !== undefined) return cached;
    if (visiting.has(id)) return false; // cycle guard: never verify through a cycle
    const m = byId.get(id);
    if (!m) return false;
    visiting.add(id);
    const ok = probes.get(id)?.level === "verified"
      && m.entry.dependsOn.every((dep) => isVerified(dep, visiting));
    visiting.delete(id);
    verifiedCache.set(id, ok);
    return ok;
  }

  const items = merged.map((m) => {
    const { entry } = m;
    const result = probes.get(entry.id) as ProbeResult;
    const verified = isVerified(entry.id, new Set());
    const evidence = [...result.evidence];
    const missing = [...result.missing];
    for (const dep of entry.dependsOn) {
      const depEntry = byId.get(dep)?.entry;
      if (!depEntry) { missing.push(`depends_on ${dep}: unknown tool`); continue; }
      if (isVerified(dep, new Set())) evidence.push(`dependency ${depEntry.name} verified`);
      else missing.push(`dependency ${depEntry.name} not verified (${probes.get(dep)?.level ?? "unknown"})`);
    }
    const pill = verified
      ? { pill: "ready", label: "Verified installed on this host" }
      : result.pillOverride ?? pillFor(m.statusKind, result.level);
    const resolve = (refs: string[]) => refs.filter((r) => ids.has(r) && r !== entry.id);
    return {
      id: entry.id, name: entry.name, category: entry.category,
      keywords: entry.keywords,
      status: { pill: pill.pill, label: pill.label,
        detail: result.detailOverride ?? entry.statusLabel,
        conflict: result.conflictOverride !== undefined ? result.conflictOverride : m.conflict,
        paid: m.paid, owned: m.owned },
      installed: { verified, evidence, missing },
      license: m.license, url: m.url, bullets: entry.bullets,
      skills: entry.skills.map((s) => ({ ...s, present: skillIds.has(s.id) })),
      integrates_with: resolve(entry.integratesWith),
      mcp_servers: entry.mcpServers
        .filter((s) => s.id === null || (ids.has(s.id) && s.id !== entry.id)),
      similar: resolve(entry.similar),
      sources: m.sources,
    };
  });

  const now = (deps.now ?? (() => new Date()))().toISOString();
  return {
    generated_at: now, checked_at: now,
    categories: TECH_STACK_CATEGORIES.map((c) => ({ ...c })),
    items,
  };
}

function pillFor(kind: TechStackStatusKind, level: ProbeLevel): { pill: string; label: string } {
  if (level === "configured") return { pill: "configured", label: "Configured (presence only, not probed)" };
  if (level === "detected" && kind === "disabled")
    return { pill: "disabled", label: "Disabled — detected, not verified" };
  if (level === "detected" && kind === "remote")
    return { pill: "remote", label: "Remote — unconfigured" };
  if (level === "detected") return { pill: "detected", label: "Detected — not verified" };
  switch (kind) {
    case "ready": return { pill: "missing", label: "Not available on this host" };
    case "configured": return { pill: "missing", label: "Not configured" };
    case "remote": return { pill: "remote", label: "Remote — unconfigured" };
    case "slot": return { pill: "slot", label: "Slot — cataloged, not wired" };
    case "watchlist": return { pill: "watchlist", label: "Watchlist" };
    case "bypassed": return { pill: "bypassed", label: "Bypassed" };
    case "disabled": return { pill: "disabled", label: "Disabled" };
    case "reference": return { pill: "reference", label: "Reference only" };
  }
}

let cache: { key: string; at: number; value: Awaited<ReturnType<typeof buildTechStack>> } | null = null;
/** 30s cache for the endpoint; `refresh` busts it. Probes take no client input. */
export async function getTechStack(deps: TechStackDeps, refresh = false) {
  const key = deps.projectRoot;
  if (!refresh && cache && cache.key === key && Date.now() - cache.at < 30_000)
    return cache.value;
  const value = await buildTechStack(deps);
  cache = { key, at: Date.now(), value };
  return value;
}
