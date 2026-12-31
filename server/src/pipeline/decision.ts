/**
 * Decision + context layer (PIPELINE-ARCHITECTURE §2.6, slice 9).
 * Three providers behind one interface: Jev (text judgment), Bivia
 * (visual QA, abstention), ScaleDown (bulk classify/extract/toolcall/
 * summarize/compress). Keys come from secrets dir / env only, never code.
 * No key / provider down -> BM25+rules fallback, logged as such.
 * Thresholds are owned by code, not the model.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type ProviderId = "jev" | "bivia" | "scaledown";
export type Decider = ProviderId | "bm25-fallback" | "user-pin";
export interface Thresholds { accept: number; ask: number; noul_fit: number; extract_confidence: number; }
export const DEFAULT_THRESHOLDS: Thresholds = { accept: 0.70, ask: 0.45, noul_fit: 0.60, extract_confidence: 0.60 };
/** List price $/M input tokens; output free for all three. */
export const LIST_PRICE_PER_M: Record<ProviderId, number> = { jev: 0.042, bivia: 0.042, scaledown: 0.05 };

export interface DecisionRecord {
  at: string; kind: string; decider: Decider; state_hash: string;
  distribution: Record<string, number>; noul_fit: number | null;
  outcome: "accept" | "ask" | "escalate" | "abstain"; pick: string | null;
  thresholds: Thresholds; input_tokens_est: number; cost_usd_list: number;
  abstain_reason?: string;
}
export interface CreditLedger {
  providers: Record<ProviderId, { requests: number; input_tokens: number; cost_usd_list: number }>;
  note: string;
}
const emptyLedger = (): CreditLedger => ({
  providers: { jev: { requests: 0, input_tokens: 0, cost_usd_list: 0 },
    bivia: { requests: 0, input_tokens: 0, cost_usd_list: 0 },
    scaledown: { requests: 0, input_tokens: 0, cost_usd_list: 0 } },
  note: "ScaleDown free-unlimited ended 2026-12-31; burn is credits after that.",
});

export interface ProviderConfig { baseUrl: string; model: string; keyEnv: string; }
export const PROVIDERS: Record<ProviderId, ProviderConfig> = {
  jev: { baseUrl: process.env.JEV_BASE_URL ?? "https://api.typesafe.ai", model: process.env.JEV_MODEL ?? "jev-1.16.0", keyEnv: "JEV_API_KEY" },
  bivia: { baseUrl: process.env.BIVIA_BASE_URL ?? "https://api.articul8.ai/bivia", model: process.env.BIVIA_MODEL ?? "bivia", keyEnv: "BIVIA_API_KEY" },
  scaledown: { baseUrl: process.env.SCALEDOWN_BASE_URL ?? "https://api.scaledown.xyz", model: process.env.SCALEDOWN_MODEL ?? "classify-1", keyEnv: "SCALEDOWN_API_KEY" },
};
/** Primary -> failover per task type (§2.6 provider routing table). */
export const TASK_PROVIDERS: Record<string, ProviderId[]> = {
  tool_selection: ["jev", "bivia"], skill_bundle: ["jev", "bivia"],
  quality_target: ["jev", "bivia"], failure_routing: ["jev", "bivia"],
  batch_priority: ["jev", "bivia"], visual_qa: ["bivia"],
  argument_filling: ["scaledown"], bulk_tagging: ["scaledown", "jev"],
  extraction: ["scaledown"], context: ["scaledown"],
};

export type FetchFn = typeof fetch;
export class DecisionLayer {
  constructor(private deps: { secretsDir: string; dataRoot: string; fetchFn?: FetchFn;
    thresholds?: Thresholds }) {}
  private key(provider: ProviderId): string | null {
    const name = PROVIDERS[provider].keyEnv;
    const file = path.join(this.deps.secretsDir, name);
    const v = existsSync(file) ? readFileSync(file, "utf8").trim() : (process.env[name] ?? "");
    return v || null;
  }
  configured(): Record<ProviderId, boolean> {
    return { jev: !!this.key("jev"), bivia: !!this.key("bivia"), scaledown: !!this.key("scaledown") };
  }
  private ledgerPath() { return path.join(this.deps.dataRoot, "decisions", "credit-ledger.json"); }
  async ledger(): Promise<CreditLedger> {
    try { return JSON.parse(await readFile(this.ledgerPath(), "utf8")) as CreditLedger; }
    catch { return emptyLedger(); }
  }
  private async record(rec: DecisionRecord, provider: ProviderId | null) {
    const dir = path.join(this.deps.dataRoot, "decisions");
    await mkdir(dir, { recursive: true });
    const logPath = path.join(dir, "decision-log.jsonl");
    const prev = await readFile(logPath, "utf8").catch(() => "");
    await writeFile(logPath, prev + JSON.stringify(rec) + "\n");
    if (provider) {
      const ledger = await this.ledger();
      const slot = ledger.providers[provider];
      slot.requests += 1; slot.input_tokens += rec.input_tokens_est;
      slot.cost_usd_list = Math.round((slot.cost_usd_list + rec.cost_usd_list) * 1e6) / 1e6;
      await writeFile(this.ledgerPath(), JSON.stringify(ledger, null, 2));
    }
  }
  /**
   * Choice + Noul gate over a shortlist. `fallback` is the BM25/rules pick
   * used when no provider is configured/reachable. Criteria text comes from
   * registry when_to_use/boundary_cases.
   */
  async choose(kind: string, state: unknown,
    options: Array<{ id: string; criteria: string }>, fallback: string | null,
    opts: { pin?: string | null; imageBase64?: string } = {}): Promise<DecisionRecord> {
    const thresholds = this.deps.thresholds ?? DEFAULT_THRESHOLDS;
    const stateHash = createHash("sha256").update(JSON.stringify(state)).digest("hex").slice(0, 16);
    const tokens = Math.ceil(JSON.stringify(state).length / 4) + options.reduce((a, o) => a + Math.ceil(o.criteria.length / 4), 0);
    if (opts.pin) {
      const rec: DecisionRecord = { at: new Date().toISOString(), kind, decider: "user-pin", state_hash: stateHash,
        distribution: { [opts.pin]: 1 }, noul_fit: null, outcome: "accept", pick: opts.pin,
        thresholds, input_tokens_est: 0, cost_usd_list: 0 };
      await this.record(rec, null); return rec;
    }
    const order = TASK_PROVIDERS[kind] ?? ["jev", "bivia"];
    for (const provider of order) {
      const key = this.key(provider);
      if (!key) continue;
      try {
        const answer = await this.systemOne(provider, key, state, options, opts.imageBase64);
        const dist = answer.distribution;
        const top = Object.entries(dist).sort((a, b) => b[1] - a[1])[0];
        const abstain = answer.abstain_reason;
        const outcome: DecisionRecord["outcome"] = abstain ? "abstain"
          : top && top[0] !== "none_fits" && top[1] >= thresholds.accept && (answer.noul_fit ?? 1) >= thresholds.noul_fit ? "accept"
          : top && top[1] >= thresholds.ask ? "ask" : "escalate";
        const rec: DecisionRecord = { at: new Date().toISOString(), kind, decider: provider, state_hash: stateHash,
          distribution: dist, noul_fit: answer.noul_fit, outcome,
          pick: outcome === "accept" || outcome === "ask" ? (top?.[0] ?? null) : null,
          thresholds, input_tokens_est: tokens,
          cost_usd_list: Math.round(tokens / 1e6 * LIST_PRICE_PER_M[provider] * 1e6) / 1e6,
          ...(abstain ? { abstain_reason: abstain } : {}) };
        await this.record(rec, provider); return rec;
      } catch { /* failover to next provider, then BM25 */ }
    }
    const rec: DecisionRecord = { at: new Date().toISOString(), kind, decider: "bm25-fallback", state_hash: stateHash,
      distribution: fallback ? { [fallback]: 1 } : {}, noul_fit: null,
      outcome: fallback ? "accept" : "escalate", pick: fallback,
      thresholds, input_tokens_est: 0, cost_usd_list: 0 };
    await this.record(rec, null); return rec;
  }
  /** POST /v1/systemone — same wire format Jev/Bivia. */
  private async systemOne(provider: ProviderId, key: string, state: unknown,
    options: Array<{ id: string; criteria: string }>, imageBase64?: string)
    : Promise<{ distribution: Record<string, number>; noul_fit: number | null; abstain_reason?: string }> {
    const cfg = PROVIDERS[provider];
    const criteria: Record<string, string> = {};
    for (const o of options) criteria[o.id] = o.criteria;
    criteria["none_fits"] = "No listed option fits this state; escalate instead of forcing a pick.";
    const fetchFn = this.deps.fetchFn ?? fetch;
    const res = await fetchFn(`${cfg.baseUrl}/v1/systemone`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: cfg.model,
        state: imageBase64 ? { brief: state, image_b64: imageBase64 } : state,
        questions: {
          pick: { type: "choice", instructions: "Which option best fits the state? Use when-to-use and boundary cases in criteria.", criteria },
          fits: { type: "noul", instructions: "Does at least one listed option genuinely fit the state?" },
        } }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`${provider} HTTP ${res.status}`);
    const body = await res.json() as Record<string, any>;
    const answers = body.answers ?? body;
    const pick = answers.pick ?? {};
    const distribution: Record<string, number> = pick.probabilities ?? pick.distribution ?? {};
    if (!Object.keys(distribution).length && typeof pick.value === "string")
      distribution[pick.value] = pick.probability ?? 1;
    const fits = answers.fits ?? {};
    const noul = typeof fits.probability === "number" ? fits.probability
      : typeof fits.value === "number" ? fits.value : null;
    const abstain = pick.abstain_reason ?? body.abstain_reason ?? undefined;
    return { distribution, noul_fit: noul, abstain_reason: abstain };
  }
  /** ScaleDown bulk/context tasks; null when unconfigured (caller falls back). */
  async scaledown(task: "classify" | "extract" | "toolcall" | "summarize" | "compress",
    payload: Record<string, unknown>): Promise<unknown | null> {
    const key = this.key("scaledown");
    if (!key) return null;
    const fetchFn = this.deps.fetchFn ?? fetch;
    const res = await fetchFn(`${PROVIDERS.scaledown.baseUrl}/${task}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`scaledown ${task} HTTP ${res.status}`);
    const tokens = Math.ceil(JSON.stringify(payload).length / 4);
    await this.record({ at: new Date().toISOString(), kind: `scaledown:${task}`, decider: "scaledown",
      state_hash: createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 16),
      distribution: {}, noul_fit: null, outcome: "accept", pick: null,
      thresholds: this.deps.thresholds ?? DEFAULT_THRESHOLDS, input_tokens_est: tokens,
      cost_usd_list: Math.round(tokens / 1e6 * LIST_PRICE_PER_M.scaledown * 1e6) / 1e6 }, "scaledown");
    return res.json();
  }
}
