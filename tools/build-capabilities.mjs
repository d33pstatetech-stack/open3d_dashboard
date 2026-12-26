#!/usr/bin/env node
// Generates docs/geomeshy-capabilities.json from VERIFIED inputs only:
//   - docs/cli-captures/cli/api-all.txt      (captured `geomeshy api`)
//   - docs/cli-captures/cli/tools-all.json   (captured `geomeshy tools`)
//   - docs/cli-captures/cli/help.txt         (captured `geomeshy --help`)
//   - tools/data/cli-spec.mjs                (curated, source-cited CLI contract)
//   - tools/data/glossary.mjs                (centralized CAD/3D glossary)
//   - optional: GeoMeshy repo docs for option snippets (--repo <path>)
//
// Usage:
//   node tools/build-capabilities.mjs [--repo <geomeshy clone>] [--out <file>]
//
// Exits non-zero if any parameter is missing a required field or tooltip part.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SOURCE,
  FLAGS,
  COMMANDS,
  ENVIRONMENT,
  MODEL_CONSTANTS,
  REQUIRED_MODEL_FUNCTIONS,
  OPTIONAL_MODEL_FUNCTIONS,
} from "./data/cli-spec.mjs";
import { GLOSSARY, REQUIRED_TERM_IDS } from "./data/glossary.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const capturesDir = path.join(root, "docs", "cli-captures", "cli");
const outFile = path.resolve(root, argValue("--out", "docs/geomeshy-capabilities.json"));
const repoArg = argValue("--repo", process.env.GEOMESHY_REPO || "");
const repo = repoArg && fs.existsSync(repoArg) ? repoArg : null;

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const problems = [];
const fail = (msg) => problems.push(msg);

function readText(file) {
  const p = path.join(capturesDir, file);
  if (!fs.existsSync(p)) {
    fail(`missing capture: ${p} (run the Linux capture step first)`);
    return "";
  }
  return fs.readFileSync(p, "utf8");
}

function readJson(file) {
  const p = path.join(capturesDir, file);
  if (!fs.existsSync(p)) {
    fail(`missing capture: ${p}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) {
    fail(`unparsable capture ${p}: ${e.message}`);
    return null;
  }
}

function splitTopLevel(text) {
  const out = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    if (ch === ")" || ch === "]" || ch === "}") depth--;
    if (ch === "," && depth === 0) {
      out.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out.filter(Boolean);
}

// ---------------------------------------------------------------------------
// 1. parse `geomeshy api` output
// ---------------------------------------------------------------------------

const apiText = readText("api-all.txt");
const preamble = [];
const apiEntries = [];
let currentCategory = null;

for (const rawLine of apiText.split(/\r?\n/)) {
  const line = rawLine.replace(/\s+$/, "");
  if (!line.trim()) continue;
  const header = line.match(/^\[([a-z_]+)\]$/);
  if (header) {
    currentCategory = header[1];
    continue;
  }
  if (!currentCategory) {
    preamble.push(line.trim());
    continue;
  }
  const noteMatch = line.match(/\s{2}\/\/\s*(.*)$/);
  const note = noteMatch ? noteMatch[1].trim() : "";
  const withoutNote = noteMatch ? line.slice(0, noteMatch.index) : line;
  const optMatch = withoutNote.match(/\s{2}options:\s*(.*)$/);
  const options = optMatch
    ? optMatch[1].split(",").map((s) => s.trim()).filter(Boolean)
    : [];
  const head = (optMatch ? withoutNote.slice(0, optMatch.index) : withoutNote).trim();
  const sig = head.match(/^([^(]+)\((.*)\)$/);
  if (!sig) {
    fail(`unparsed api line in [${currentCategory}]: ${line}`);
    continue;
  }
  const fnPath = sig[1].trim();
  const params = splitTopLevel(sig[2]);
  apiEntries.push({
    category: currentCategory,
    path: fnPath,
    module: fnPath.includes("::") ? fnPath.split("::")[0] : null,
    receiver: fnPath.includes(".") ? fnPath.split(".").slice(0, -1).join(".") : null,
    name: fnPath.includes("::")
      ? fnPath.split("::").slice(1).join("::")
      : fnPath.split(".").slice(-1)[0],
    params,
    options,
    note,
    signature: head,
  });
}

// ---------------------------------------------------------------------------
// 2. parse `geomeshy tools` category index
// ---------------------------------------------------------------------------

const toolsAll = readJson("tools-all.json") || { categories: [] };
const categoryInfo = new Map();
for (const c of toolsAll.categories ?? []) {
  categoryInfo.set(c.id, {
    id: c.id,
    purpose: c.purpose,
    docs: c.docs,
    examples: c.examples ?? [],
    source: c.source,
    function_count: c.function_count,
    functions: c.functions ?? [],
  });
}

// ---------------------------------------------------------------------------
// 3. optional doc mining for script option snippets
// ---------------------------------------------------------------------------

const docFiles = [];
if (repo) {
  const candidates = [
    "docs/mesh-modifiers.md",
    "docs/tool-discovery.md",
    "docs/agent-tools.md",
    "docs/skeleton-graph.md",
    "docs/texture-baking.md",
    "docs/game-assets.md",
    "docs/scene.md",
    "docs/geo-language.md",
    "docs/toon-advanced.md",
    "docs/dark-fantasy-rpg.md",
    "docs/agent-pipeline.md",
    "SKILL.md",
    "METHOD.md",
    "README.md",
  ];
  for (const rel of candidates) {
    const abs = path.join(repo, rel);
    if (fs.existsSync(abs)) docFiles.push({ rel, text: fs.readFileSync(abs, "utf8") });
  }
}

const snippetCache = new Map();
function docSnippet(token) {
  if (!docFiles.length || !token) return null;
  if (snippetCache.has(token)) return snippetCache.get(token);
  const needle = `\`${token}\``;
  for (const doc of docFiles) {
    const idx = doc.text.indexOf(needle);
    if (idx === -1) continue;
    const start = doc.text.lastIndexOf("\n", idx) + 1;
    const end = doc.text.indexOf("\n", idx);
    let line = doc.text.slice(start, end === -1 ? doc.text.length : end).trim();
    if (line.length > 320) line = `${line.slice(0, 317)}...`;
    const result = { file: doc.rel, text: line };
    snippetCache.set(token, result);
    return result;
  }
  snippetCache.set(token, null);
  return null;
}

const DIRECTIONAL_UP = /(increas|higher|larger|more |raises?|bigger|stronger|finer|slower)/i;
const DIRECTIONAL_DOWN = /(decreas|lower|smaller|fewer|less |reduces?|weaker|coarser|faster)/i;

const glossaryByAlias = new Map();
for (const g of GLOSSARY) {
  glossaryByAlias.set(g.id, g);
  glossaryByAlias.set(g.term.toLowerCase(), g);
  for (const a of g.aliases ?? []) glossaryByAlias.set(a.toLowerCase(), g);
}

function glossaryFor(text) {
  const lower = text.toLowerCase();
  for (const [alias, entry] of glossaryByAlias) {
    if (alias.length < 3) continue;
    if (lower.includes(alias)) return entry;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 4. tiering
// ---------------------------------------------------------------------------

const FAST_FLAGS = new Set(["out", "query", "workspace"]);
const BALANCED_FLAGS = new Set([
  "view", "views", "angle", "size", "style", "focus", "yaw", "pitch",
  "preset", "pixel-scale", "ss", "samples", "frames", "seconds", "device",
  "min-triangle-ratio", "allow-change", "allow-removal", "change", "remove",
  "maps", "remove-hidden", "png",
]);

function tierForFlag(flag) {
  if (FAST_FLAGS.has(flag)) return "fast";
  if (BALANCED_FLAGS.has(flag)) return "balanced";
  return "advanced";
}

// ---------------------------------------------------------------------------
// 5. build command parameters
// ---------------------------------------------------------------------------

const commands = COMMANDS.map((cmd) => {
  const parameters = cmd.flags.map((flagName) => {
    const def = FLAGS[flagName];
    if (!def) {
      fail(`command ${cmd.command}: flag ${flagName} has no definition in cli-spec.mjs`);
      return null;
    }
    return {
      id: `${cmd.id}.${flagName}`,
      command: cmd.command,
      flag_or_var: `--${flagName}`,
      kind: def.kind,
      repeatable: Boolean(def.repeatable),
      type: def.type,
      default: def.default,
      allowed_values_or_range: def.allowed_values_or_range,
      required: Boolean(def.required),
      category: `cli:${cmd.command}`,
      accepts_image_input: false,
      source_md_files: ["docs/verified-geomeshy-facts.md", "docs/cli-captures/cli/help.txt"],
      source_code: def.src,
      mode_tier: tierForFlag(flagName),
      tooltip: {
        short_definition: def.tooltip.short_definition,
        cad_jargon_explanation: def.tooltip.cad_jargon_explanation,
        impact_when_increased: def.tooltip.impact_when_increased,
        impact_when_decreased: def.tooltip.impact_when_decreased,
        tradeoffs_or_notes: def.tooltip.tradeoffs_or_notes,
      },
      tooltip_quality: "curated",
    };
  }).filter(Boolean);

  return {
    id: cmd.id,
    command: cmd.command,
    title: cmd.title,
    summary: cmd.summary,
    positionals: cmd.positionals,
    mode_tier: cmd.mode_tier,
    accepts_image_input: Boolean(cmd.accepts_image_input),
    image_input_note: cmd.image_input_note ?? null,
    outputs: cmd.outputs,
    notes: cmd.notes,
    source_code: cmd.src,
    parameters,
  };
});

// ---------------------------------------------------------------------------
// 6. script API: functions and options
// ---------------------------------------------------------------------------

const functionMap = new Map();
for (const e of apiEntries) {
  const key = `${e.category}:${e.path}`;
  if (!functionMap.has(key)) {
    const info = categoryInfo.get(e.category);
    functionMap.set(key, {
      key,
      category: e.category,
      category_purpose: info?.purpose ?? null,
      path: e.path,
      module: e.module,
      receiver: e.receiver,
      name: e.name,
      signatures: [],
      params: new Set(),
      options: new Set(),
      notes: [],
      docs: info?.docs ?? null,
      examples: info?.examples ?? [],
      source: info?.source ?? "crates/geomeshy-lang/src/api.rs",
    });
  }
  const f = functionMap.get(key);
  f.signatures.push(e.signature);
  for (const p of e.params) f.params.add(p);
  for (const o of e.options) f.options.add(o);
  if (e.note && !f.notes.includes(e.note)) f.notes.push(e.note);
}

const scriptFunctions = [];
const scriptOptions = [];

for (const f of functionMap.values()) {
  const note = f.notes[0] ?? "";
  const term = glossaryFor(`${f.path} ${f.category_purpose ?? ""} ${note}`);
  const sourceMd = ["docs/cli-captures/cli/api-all.txt"];
  if (f.docs) sourceMd.push(f.docs);

  scriptFunctions.push({
    id: `script.fn.${f.key.replace(/[^a-zA-Z0-9]+/g, "_")}`,
    command: "rhai-script",
    flag_or_var: f.path,
    type: "function",
    default: "n/a (called from script code)",
    allowed_values_or_range: `signatures: ${f.signatures.join(" | ")}`,
    required: false,
    category: `script:${f.category}`,
    accepts_image_input: false,
    source_md_files: sourceMd,
    source_code: f.source,
    mode_tier: "advanced",
    options: [...f.options],
    notes: f.notes,
    examples: f.examples,
    tooltip: {
      short_definition: note
        ? `${f.path} — ${note} (${f.category_purpose ?? f.category}).`
        : `${f.path} — a ${f.category_purpose ?? f.category} function in the .rhai script API. GeoMeshy prints no doc note for this registration.`,
      cad_jargon_explanation: term
        ? `${term.term}: ${term.plain_english}`
        : "This is a modelling function in the .rhai script API; scripts call it with arguments or an option map written as #{ key: value }.",
      impact_when_increased:
        "Not a slider. Calling it more often, or with larger option values where the note mentions sizes, generally adds geometry or resolution; read the linked docs and example before changing it.",
      impact_when_decreased:
        "Calling it less often, or with smaller option values, generally removes detail; the exact effect depends on the function.",
      tradeoffs_or_notes:
        "Signatures and option keys are parsed from the registration source at compile time. Defaults and numeric ranges are not printed by `geomeshy api`; treat any value you choose as unverified until you build and inspect the report.",
    },
    tooltip_quality: "registration-derived",
  });

  for (const opt of f.options) {
    const snippet = docSnippet(opt);
    const optTerm = glossaryFor(`${opt} ${note}`);
    const up = snippet && DIRECTIONAL_UP.test(snippet.text);
    const down = snippet && DIRECTIONAL_DOWN.test(snippet.text);
    const md = [...sourceMd];
    if (snippet && !md.includes(snippet.file)) md.push(snippet.file);

    scriptOptions.push({
      id: `script.opt.${f.key.replace(/[^a-zA-Z0-9]+/g, "_")}.${opt}`,
      command: "rhai-script",
      flag_or_var: `${f.path} → #{ ${opt} }`,
      type: "unknown (GeoMeshy does not print option types)",
      default: "not stated by GeoMeshy",
      allowed_values_or_range: "not stated by GeoMeshy; see the linked docs and example",
      required: false,
      category: `script:${f.category}`,
      accepts_image_input: false,
      source_md_files: md,
      source_code: f.source,
      mode_tier: "advanced",
      tooltip: {
        short_definition: snippet
          ? `Option \`${opt}\` of \`${f.path}\`. Documented in ${snippet.file}: ${snippet.text}`
          : `Option \`${opt}\` of \`${f.path}\` (${f.category_purpose ?? f.category}). ${note ? `Registration note: ${note}` : "GeoMeshy prints no doc note for this registration."}`,
        cad_jargon_explanation: optTerm
          ? `${optTerm.term}: ${optTerm.plain_english}`
          : "An option key inside a #{ ... } map passed to a GeoMeshy modelling function.",
        impact_when_increased: up
          ? `GeoMeshy documents this option as: ${snippet.text}`
          : "GeoMeshy's signature dump does not state the direction of this option. Read the linked documentation and example, build, and compare the report before keeping a change.",
        impact_when_decreased: down
          ? `GeoMeshy documents this option as: ${snippet.text}`
          : "GeoMeshy's signature dump does not state the direction of this option. Read the linked documentation and example, build, and compare the report before keeping a change.",
        tradeoffs_or_notes:
          "Generated from the compiled registration source. Type, default and range are unknown unless the linked docs state them; the control plane never invents them.",
      },
      tooltip_quality: snippet ? "doc-mined" : "registration-derived",
    });
  }
}

// ---------------------------------------------------------------------------
// 7. assemble document
// ---------------------------------------------------------------------------

const helpText = readText("help.txt");
const versionText = readText("version.txt").trim();

const doc = {
  schema_version: "1.0.0",
  generated_by: "tools/build-capabilities.mjs",
  generated_from: {
    geomeshy_commit: SOURCE.commit,
    geomeshy_version: versionText || SOURCE.binary_version,
    msrv: SOURCE.msrv,
    captures: {
      help: "docs/cli-captures/cli/help.txt",
      api: "docs/cli-captures/cli/api-all.txt",
      tools: "docs/cli-captures/cli/tools-all.json",
      probes: "docs/cli-captures/cli/probes.txt",
    },
    facts: SOURCE.facts_doc,
    repo_docs_used_for_snippets: repo ? docFiles.map((d) => d.rel) : [],
  },
  tool: {
    id: "geomeshy",
    name: "GeoMeshy",
    binary: "geomeshy",
    summary:
      "Rust geometry engine that turns .geo declarations and .rhai scripts into 3D assets on the CPU (GLB, OBJ, STL, HTML viewer, PNG contact sheet, JSON report).",
    invocation: "geomeshy <command> [args]",
    core_accepts_image_input: false,
    image_boundary_note:
      "The core CLI has no image-to-3D path. Images are accepted only for comparison (`critic`) and for rendering an existing GLB (`beauty`). Facial fitting helpers consume landmark/contour data, not image files.",
  },
  tiers: {
    fast: {
      description: "Minimum inputs with versatile defaults: pick what to build and where it goes.",
      commands: commands.filter((c) => c.mode_tier === "fast").map((c) => c.command),
      parameters: commands
        .flatMap((c) => c.parameters)
        .filter((p) => p.mode_tier === "fast")
        .map((p) => p.id),
    },
    balanced: {
      description:
        "Fast plus the presentation and comparison controls that change what you actually look at (views, size, style, samples, gated comparison).",
      commands: commands.filter((c) => c.mode_tier === "balanced").map((c) => c.command),
      parameters: commands
        .flatMap((c) => c.parameters)
        .filter((p) => p.mode_tier === "balanced")
        .map((p) => p.id),
    },
    advanced: {
      description:
        "Everything verified: all commands, all CLI flags, model constants, environment variables and the full script option surface.",
      commands: commands.filter((c) => c.mode_tier === "advanced").map((c) => c.command),
      parameter_count:
        commands.flatMap((c) => c.parameters).filter((p) => p.mode_tier === "advanced").length +
        scriptOptions.length +
        scriptFunctions.length,
    },
  },
  commands,
  environment: ENVIRONMENT.map((e) => ({
    ...e,
    command: "(environment)",
    source_md_files: ["docs/verified-geomeshy-facts.md"],
    source_code: e.src,
    tooltip_quality: "curated",
  })),
  model: {
    required_functions: REQUIRED_MODEL_FUNCTIONS.map((f) => ({
      ...f,
      command: "rhai-script",
      source_md_files: ["docs/verified-geomeshy-facts.md"],
      source_code: f.src,
      tooltip_quality: "curated",
    })),
    optional_functions: OPTIONAL_MODEL_FUNCTIONS.map((f) => ({
      id: `fn-${f.name.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`,
      command: "rhai-script",
      flag_or_var: f.name,
      type: "function",
      default: "not defined",
      allowed_values_or_range: "optional; detected by name and arity",
      required: false,
      category: "model-contract",
      accepts_image_input: false,
      source_md_files: ["docs/verified-geomeshy-facts.md"],
      source_code: `crates/geomeshy-lang/src/${f.src}`,
      mode_tier: "advanced",
      purpose: f.purpose,
      tooltip: {
        short_definition: `${f.name}: ${f.purpose}.`,
        cad_jargon_explanation: "Optional hook discovered by name and argument count in the model script.",
        impact_when_increased: "Not numeric; defining it adds the corresponding output or behaviour.",
        impact_when_decreased: "Omitting it removes that output and the build stays valid.",
        tradeoffs_or_notes: "GeoMeshy only calls the hook if the function exists with the exact name and arity.",
      },
      tooltip_quality: "curated",
    })),
    constants: MODEL_CONSTANTS.map((c) => ({
      ...c,
      command: "rhai-script",
      source_md_files: ["docs/verified-geomeshy-facts.md"],
      source_code: c.src,
      tooltip_quality: "curated",
    })),
    metadata_read_rule: "Constants are read from the top level of the script; inside functions use global::NAME.",
    import_rule: "import \"name\" as alias; resolves from the importing file's own directory; imported constants must be export const.",
    vary_rule: "vary(\"name\", default) marks a knob for `geomeshy vary --set name=...`; naming a knob the script never calls is an error.",
  },
  geo_language: {
    statements: ["model \"Title\"", "style studio|toon|toon-advanced", "expect height min..max", "mirror <source> <new_name> x"],
    shapes: {
      box: "width height depth",
      roundbox: "width height depth radius",
      sphere: "radius segments rings",
      cylinder: "radius height segments",
      cone: "radius height segments",
      capsule: "radius total_height segments rings",
      torus: "major_radius tube_radius segments sides",
    },
    part_line: "<shape> <name> <dimensions> <#RRGGBB> <x> <y> <z> [rx ry rz] [metal|smooth|glow]",
    limits: {
      tessellation_counts: "3..512",
      names: "unique; letters, digits, _ and -",
      min_parts: 1,
      expect_metric: "height only",
    },
    source_md_files: ["docs/verified-geomeshy-facts.md", "docs/geo-language.md"],
    source_code: "crates/geomeshy-lang/src/declarative.rs:51-318",
  },
  script_api: {
    preamble,
    category_count: categoryInfo.size || new Set(apiEntries.map((e) => e.category)).size,
    function_count: scriptFunctions.length,
    option_count: scriptOptions.length,
    categories: [...categoryInfo.values()],
    note:
      "Functions and option keys are parsed from the registration source at compile time (`geomeshy api`). Option types, defaults and ranges are not printed by GeoMeshy and are therefore recorded as unknown rather than guessed.",
    functions: scriptFunctions,
    options: scriptOptions,
  },
  glossary: GLOSSARY,
  gltf_html_safety: {
    geomeshy_html_viewer: "Every build writes an HTML orbit viewer that loads Three.js from a CDN.",
  },
  limits: {
    model_load_time_limit_seconds: 900,
    model_load_time_limit_applies_to:
      "every command that loads a model: build, bake, uv, render, look, photo, turntable, vary, showcase, beauty, run candidate",
    eval_skin_time_limit_seconds: 300,
    mcp_preview_time_limit_seconds: 180,
    rhai_max_call_levels: 256,
    uv_max_triangles: 500000,
    uv_texture_size: "64..8192",
    bake_texture_size: "at most 4096",
    bake_rays: "1..1024 (default 64)",
    bake_samples: "1..4 (default 2)",
    render_size: "16..8192 per side",
    vary_max_variants: 48,
    compare_min_triangle_ratio: "default 0.6, must be within 0..1",
    compare_report_schema: 2,
    mcp_protocol: "2025-06-18",
    stack_megabytes: 256,
  },
  help_text_sha_hint: helpText.length,
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, `${JSON.stringify(doc, null, 2)}\n`, "utf8");

// ---------------------------------------------------------------------------
// 8. validation
// ---------------------------------------------------------------------------

const REQUIRED_PARAM_FIELDS = [
  "id", "command", "flag_or_var", "type", "default", "allowed_values_or_range",
  "required", "category", "accepts_image_input", "source_md_files", "mode_tier",
];
const REQUIRED_TOOLTIP_FIELDS = [
  "short_definition", "cad_jargon_explanation", "impact_when_increased",
  "impact_when_decreased", "tradeoffs_or_notes",
];

const allParams = [
  ...commands.flatMap((c) => c.parameters),
  ...doc.environment,
  ...doc.model.constants,
  ...doc.model.required_functions,
  ...doc.model.optional_functions,
  ...scriptFunctions,
  ...scriptOptions,
];

for (const p of allParams) {
  for (const field of REQUIRED_PARAM_FIELDS) {
    if (p[field] === undefined || p[field] === null || p[field] === "") {
      fail(`parameter ${p.id}: missing required field ${field}`);
    }
  }
  if (!["fast", "balanced", "advanced"].includes(p.mode_tier)) {
    fail(`parameter ${p.id}: invalid mode_tier ${p.mode_tier}`);
  }
  if (!Array.isArray(p.source_md_files) || p.source_md_files.length === 0) {
    fail(`parameter ${p.id}: source_md_files must be a non-empty array`);
  }
  if (typeof p.accepts_image_input !== "boolean") {
    fail(`parameter ${p.id}: accepts_image_input must be a boolean`);
  }
  for (const field of REQUIRED_TOOLTIP_FIELDS) {
    const v = p.tooltip?.[field];
    if (typeof v !== "string" || v.trim().length < 15) {
      fail(`parameter ${p.id}: tooltip.${field} missing or too short`);
    }
  }
}

const ids = new Set();
for (const p of allParams) {
  if (ids.has(p.id)) fail(`duplicate parameter id ${p.id}`);
  ids.add(p.id);
}

const glossaryIds = new Set(GLOSSARY.map((g) => g.id));
for (const id of REQUIRED_TERM_IDS) {
  if (!glossaryIds.has(id)) fail(`glossary missing required term ${id}`);
}
for (const g of GLOSSARY) {
  if (!g.term || String(g.term).trim().length < 2) fail(`glossary ${g.id}: field term missing`);
  for (const f of ["short_definition", "plain_english", "notes"]) {
    if (!g[f] || String(g[f]).trim().length < 15) fail(`glossary ${g.id}: field ${f} missing or too short`);
  }
}

if (!commands.some((c) => c.command === "build")) fail("build command missing");
if (doc.tool.core_accepts_image_input !== false) fail("core image-input boundary must stay false");
if (scriptFunctions.length === 0) fail("no script functions parsed from api-all.txt");

// ---------------------------------------------------------------------------
// 9. report
// ---------------------------------------------------------------------------

const counts = {
  commands: commands.length,
  cli_parameters: commands.reduce((n, c) => n + c.parameters.length, 0),
  environment: doc.environment.length,
  model_constants: doc.model.constants.length,
  model_functions: doc.model.required_functions.length + doc.model.optional_functions.length,
  script_functions: scriptFunctions.length,
  script_options: scriptOptions.length,
  glossary_terms: GLOSSARY.length,
  total_parameters: allParams.length,
};

console.log("capabilities written:", path.relative(root, outFile));
console.log("counts:", JSON.stringify(counts, null, 2));
console.log("tiers:", JSON.stringify({
  fast: doc.tiers.fast.parameters.length,
  balanced: doc.tiers.balanced.parameters.length,
  advanced: doc.tiers.advanced.parameter_count,
}, null, 2));

if (problems.length) {
  console.error(`\n${problems.length} validation problem(s):`);
  for (const p of problems.slice(0, 60)) console.error(" -", p);
  if (problems.length > 60) console.error(` ... and ${problems.length - 60} more`);
  process.exitCode = 1;
} else {
  console.log("validation: OK (all parameters have required fields and complete tooltips)");
}
