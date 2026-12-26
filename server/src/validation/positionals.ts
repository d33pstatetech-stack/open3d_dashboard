/**
 * Positional policy per command.
 *
 * The frozen JobRequest models positionals as root-relative refs
 * (`{root_id, rel}`); text positionals (`eval` expression, `api` filter,
 * `run` subcommand/argument) additionally accept `{text}`.
 * CONTRACT GAP: reported to the orchestrator.
 */
import { RUN_SUBCOMMANDS } from "./values.js";

export type PositionalKind = "path" | "text" | "run-subcommand" | "run-arg";

export interface PositionalSpec {
  kind: PositionalKind;
  exts: readonly string[];
  mustExist: boolean;
  mustBeDir: boolean;
  maxLength: number;
}

const MODEL_EXTS = [".geo", ".rhai"];
const MODEL_OR_GLB = [".geo", ".rhai", ".glb"];

const PATH_MODEL: PositionalSpec = { kind: "path", exts: MODEL_EXTS, mustExist: true, mustBeDir: false, maxLength: 1024 };
const PATH_MODEL_OR_GLB: PositionalSpec = { kind: "path", exts: MODEL_OR_GLB, mustExist: true, mustBeDir: false, maxLength: 1024 };
const PATH_JSON: PositionalSpec = { kind: "path", exts: [".json"], mustExist: true, mustBeDir: false, maxLength: 1024 };
const PATH_PNG: PositionalSpec = { kind: "path", exts: [".png"], mustExist: true, mustBeDir: false, maxLength: 1024 };
const PATH_DIR: PositionalSpec = { kind: "path", exts: [], mustExist: true, mustBeDir: true, maxLength: 1024 };
const TEXT_EXPRESSION: PositionalSpec = { kind: "text", exts: [], mustExist: false, mustBeDir: false, maxLength: 4096 };
const TEXT_FILTER: PositionalSpec = { kind: "text", exts: [], mustExist: false, mustBeDir: false, maxLength: 512 };
const RUN_SUBCOMMAND: PositionalSpec = { kind: "run-subcommand", exts: [], mustExist: false, mustBeDir: false, maxLength: 32 };
const RUN_ARG: PositionalSpec = { kind: "run-arg", exts: [], mustExist: false, mustBeDir: false, maxLength: 128 };

const TABLE: Record<string, PositionalSpec[]> = {
  build: [PATH_MODEL],
  look: [PATH_MODEL],
  render: [PATH_MODEL],
  photo: [PATH_MODEL],
  turntable: [PATH_MODEL],
  vary: [PATH_MODEL],
  uv: [PATH_MODEL],
  bake: [PATH_MODEL],
  skin: [PATH_MODEL],
  beauty: [PATH_MODEL_OR_GLB],
  showcase: [PATH_MODEL, PATH_MODEL],
  compare: [PATH_JSON, PATH_JSON],
  critic: [PATH_PNG, PATH_PNG],
  run: [PATH_DIR, RUN_SUBCOMMAND, RUN_ARG],
  eval: [TEXT_EXPRESSION],
  api: [],
  tools: [],
  mcp: [],
};

/**
 * `api` accepts an optional filter with `max: null`; every extra positional is a
 * filter token. `TABLE.api` is empty so the fallback below applies.
 */
export function positionalSpecFor(commandId: string, index: number): PositionalSpec {
  const list = TABLE[commandId];
  if (list === undefined) return TEXT_FILTER;
  if (commandId === "api") return TEXT_FILTER;
  const spec = list[index];
  if (spec !== undefined) return spec;
  const last = list[list.length - 1];
  return last ?? TEXT_FILTER;
}

export function isRunSubcommand(value: string): boolean {
  return RUN_SUBCOMMANDS.includes(value);
}

/** Commands whose positionals are executed as script content by GeoMeshy. */
export const SCRIPT_EXECUTING_COMMANDS: readonly string[] = [
  "build",
  "look",
  "render",
  "photo",
  "turntable",
  "vary",
  "uv",
  "bake",
  "skin",
  "showcase",
  "beauty",
  "eval",
];

/** Parameter-only commands: no script execution, no confirmation required. */
export const PARAM_ONLY_COMMANDS: readonly string[] = ["compare", "critic", "tools", "api"];