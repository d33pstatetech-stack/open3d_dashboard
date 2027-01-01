/**
 * Catalog of every API key/token the dashboard can use. Drives the
 * Settings -> API keys & tokens panel: what each key unlocks, what
 * happens without it, and how "Test" verifies it. Values themselves
 * live only in .3dcp/secrets (mode 0600, reads-forbidden) or process
 * env; the API returns set/unset + last-4 mask at most, never values.
 */
export interface SecretCatalogEntry {
  name: string;
  label: string;
  unlocks: string;
  fallback: string;
  /** live = tiny authenticated request; presence = no safe no-spend probe. */
  test: "live" | "presence";
  testNote: string;
}

export const SECRET_CATALOG: SecretCatalogEntry[] = [
  { name: "JEV_API_KEY", label: "Jev (TypeSafe System One)",
    unlocks: "Text decision routing: tool/skill selection, quality scoring, failure routing with calibrated probabilities.",
    fallback: "Without it (and Bivia): BM25 + deterministic rules routing, logged as bm25-fallback.",
    test: "live", testNote: "One minimal Choice request (~$0.000001 of credits)." },
  { name: "BIVIA_API_KEY", label: "Bivia (Articul8)",
    unlocks: "Visual QA gates on renders/screenshots/contact sheets, grounding, abstention; failover for Jev text decisions.",
    fallback: "Without it: visual QA is skipped/escalated to you; text decisions use Jev or BM25.",
    test: "live", testNote: "One minimal Choice request (~$0.000001 of credits)." },
  { name: "SCALEDOWN_API_KEY", label: "ScaleDown",
    unlocks: "Bulk classify, structured extract (Q&A -> manifest), toolcall argument filling, summarize/compress for agent context.",
    fallback: "Without it: those stages use the LLM harness if configured, else are skipped/manual.",
    test: "live", testNote: "One minimal classify request (~$0.000001 of credits)." },
  { name: "MODAL_TOKEN_ID", label: "Modal token ID",
    unlocks: "GPU pipeline stages on Modal (TRELLIS.2 image->3D, UniRig auto-rig), paired with MODAL_TOKEN_SECRET.",
    fallback: "Without both Modal tokens: GPU stages cannot run; local stages (cleanup/rename/clips/texture) still work.",
    test: "presence", testNote: "Presence/pairing check only; a real check would start a Modal run." },
  { name: "MODAL_TOKEN_SECRET", label: "Modal token secret",
    unlocks: "Pairs with MODAL_TOKEN_ID for Modal GPU stages. Injected into the modal child process env only, never argv.",
    fallback: "Without both Modal tokens: GPU stages cannot run; local stages still work.",
    test: "presence", testNote: "Presence/pairing check only; a real check would start a Modal run." },
  { name: "LLM_API_KEY", label: "LLM provider key",
    unlocks: "LLM harness drafting/iteration with the provider configured below (OpenAI-compatible/OpenRouter/Anthropic).",
    fallback: "Without it: drafting endpoints answer llm_unconfigured unless the provider needs no key (local llama.cpp).",
    test: "presence", testNote: "Presence only; provider/model are configured in Provider setup below." },
  { name: "SYSTEM1_API_KEY", label: "System 1 provider key",
    unlocks: "Provider-backed System 1 decisions in the harness (e.g. typesafe-jev) with the provider configured below.",
    fallback: "Without it: the local heuristic System 1 is used; pipeline routing still uses Jev/Bivia/BM25.",
    test: "presence", testNote: "Presence only; provider/model are configured in Provider setup below." },
  { name: "ATLAS_API_KEY", label: "World Labs Atlas API key",
    unlocks: "Atlas world generation (posedImages2Splats draft/refined splats, splats2Mesh GLB+colliders) once execution is wired; every run still needs explicit per-run spend confirmation (CNF-027). Project-scoped key from atlas.worldlabs.ai; host-bound to api.atlas.worldlabs.ai in code.",
    fallback: "Without it: Atlas stays a cataloged slot — router never picks it ready, zero-spend jobs hard-filter it, SDF graph path is unaffected. No key is stored by default; Jerry adds his own.",
    test: "presence", testNote: "Presence only; no live probe — a real check would call the Atlas API on Jerry's account/credits." },
  { name: "MCP_REMOTE_TOKEN", label: "MCP remote token",
    unlocks: "Authenticated remote MCP servers that reference {env:MCP_REMOTE_TOKEN}.",
    fallback: "Without it: remote MCP servers requiring auth stay unavailable; local MCP is unaffected.",
    test: "presence", testNote: "Presence only; the target server decides validity." },
];

export const SECRET_CATALOG_NAMES = SECRET_CATALOG.map((e) => e.name);
export const catalogEntry = (name: string) => SECRET_CATALOG.find((e) => e.name === name);

/** Last-4 mask; short values are fully masked. Never returns more. */
export function maskSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  if (!v) return null;
  return v.length > 8 ? `••••${v.slice(-4)}` : "••••";
}
