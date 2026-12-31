/**
 * SDF world-building core (docs/WORLD-WORKFLOW.md).
 * One field, four consumers: the world is authored once as a JSON SDF
 * scene graph and compiled to (1) a WGSL raymarch snippet for realtime
 * preview, (2) this pure-TS evaluator for collision/placement probes
 * (groundHeight probes only — there is no heightfield grid endpoint),
 * (3) a mesh bake input (libfive/Chisel dual contouring), (4) a splat
 * bake input. Generated WGSL is a string artifact only — it is
 * never executed server-side. All numbers are validated finite and
 * identifiers are pattern-checked before codegen, so graph content
 * cannot inject shader code.
 */

export type Vec3 = [number, number, number];
export type PrimitiveShape = "sphere" | "box" | "torus" | "plane" | "capsule";
export type SdfOp = "union" | "subtract" | "intersect" | "smin";

export interface SdfMaterial { id: string; albedo?: Vec3; roughness?: number }
export interface SdfTransform { translate?: Vec3; scale?: number }
export type SdfNode =
  | { kind: "primitive"; shape: PrimitiveShape; params: Record<string, number | Vec3>;
      transform?: SdfTransform; material?: string }
  | { kind: "op"; op: SdfOp; k?: number; children: SdfNode[] }
  | { kind: "repeat"; spacing: Vec3; child: SdfNode };
export interface SdfGraph { version: 1; name?: string; materials?: SdfMaterial[]; root: SdfNode }

export const MAX_NODES = 512;
export const MAX_DEPTH = 32;
/** Absolute cap for every graph number and for probe coordinates. */
export const MAX_ABS = 1e6;
/** Numeric floor: nonzero magnitudes below this are rejected. Tiny
 * radii/scales/spacings underflow WGSL f32 codegen and make the
 * evaluator's distance guarantee meaningless at world scale. */
export const MIN_ABS = 1e-6;
/** Collected validation errors are capped; see errors_truncated. */
export const MAX_VALIDATION_ERRORS = 50;
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const SHAPES: PrimitiveShape[] = ["sphere", "box", "torus", "plane", "capsule"];
const OPS: SdfOp[] = ["union", "subtract", "intersect", "smin"];

// --------------------------------------------------------------- validator
export interface ValidationResult {
  ok: boolean; errors: string[]; graph?: SdfGraph; node_count: number;
  /** True when more than MAX_VALIDATION_ERRORS errors were found; the
   * errors list then holds the first 50 plus one truncation note. */
  errors_truncated: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
function num(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= MAX_ABS
    && (v === 0 || Math.abs(v) >= MIN_ABS);
}
function vec3(v: unknown): v is Vec3 {
  return Array.isArray(v) && v.length === 3 && v.every(num);
}

export function validateSdfGraph(input: unknown): ValidationResult {
  // Bounded error collection: a hostile graph (thousands of bad nodes or
  // params keys) must not produce an unbounded errors array/response.
  const errors: string[] = [];
  let suppressedErrors = 0;
  const push = (message: string) => {
    if (errors.length < MAX_VALIDATION_ERRORS) errors.push(message);
    else suppressedErrors++;
  };
  const finish = (nodeCount: number, graph?: SdfGraph): ValidationResult => ({
    ok: errors.length === 0 && suppressedErrors === 0,
    errors: suppressedErrors
      ? [...errors, `errors truncated: ${suppressedErrors} more validation error(s) not shown (cap ${MAX_VALIDATION_ERRORS})`]
      : errors,
    errors_truncated: suppressedErrors > 0,
    node_count: nodeCount,
    ...(graph && errors.length === 0 && suppressedErrors === 0 ? { graph } : {}),
  });
  /** Allowlist check with a single summarized error, however many
   * unknown keys the object carries (key names truncated too). */
  const unknownKeys = (obj: Record<string, unknown>, allowed: string[], at: string) => {
    let count = 0; const examples: string[] = [];
    for (const key of Object.keys(obj)) {
      if (allowed.includes(key)) continue;
      count++;
      if (examples.length < 3) examples.push(key.slice(0, 64));
    }
    if (count) push(`${at}: ${count} unknown key(s) (${examples.join(", ")}${count > examples.length ? ", …" : ""}); allowed: ${allowed.join("|")}`);
  };

  let nodeCount = 0;
  if (!isRecord(input)) { push("graph: required object"); return finish(0); }
  unknownKeys(input, ["version", "name", "materials", "root"], "graph");
  if (input.version !== 1) push("version: must be 1");
  if (input.name !== undefined && (typeof input.name !== "string" || input.name.length > 128))
    push("name: optional string, max 128 chars");

  const materialIds = new Set<string>();
  if (input.materials !== undefined) {
    if (!Array.isArray(input.materials) || input.materials.length > 64)
      push("materials: optional array, max 64 entries");
    else for (const [i, m] of input.materials.entries()) {
      const at = `materials[${i}]`;
      if (!isRecord(m)) { push(`${at}: object required`); continue; }
      unknownKeys(m, ["id", "albedo", "roughness"], at);
      if (typeof m.id !== "string" || !ID_RE.test(m.id)) { push(`${at}.id: invalid identifier`); continue; }
      if (materialIds.has(m.id)) push(`${at}.id: duplicate ${m.id}`);
      materialIds.add(m.id);
      if (m.albedo !== undefined && !(vec3(m.albedo) && m.albedo.every((x) => x >= 0 && x <= 1)))
        push(`${at}.albedo: [r,g,b] each in [0,1]`);
      if (m.roughness !== undefined && !(num(m.roughness) && m.roughness >= 0 && m.roughness <= 1))
        push(`${at}.roughness: number in [0,1]`);
    }
  }

  const checkParams = (shape: PrimitiveShape, params: unknown, at: string) => {
    if (!isRecord(params)) { push(`${at}.params: required object`); return; }
    const pos = (key: string) => { if (!(num(params[key]) && (params[key] as number) > 0)) push(`${at}.params.${key}: positive finite number required (|x| in [${MIN_ABS}, ${MAX_ABS}])`); };
    const vec = (key: string, positive: boolean) => {
      if (!vec3(params[key]) || (positive && !(params[key] as Vec3).every((x) => x > 0)))
        push(`${at}.params.${key}: ${positive ? "positive " : ""}[x,y,z] required`);
    };
    if (shape === "sphere") pos("radius");
    else if (shape === "box") vec("half_extents", true);
    else if (shape === "torus") { pos("major_radius"); pos("minor_radius"); }
    else if (shape === "plane") {
      vec("normal", false);
      if (vec3(params.normal) && Math.hypot(...params.normal) === 0) push(`${at}.params.normal: must be non-zero`);
      if (!num(params.offset)) push(`${at}.params.offset: finite number required`);
    } else if (shape === "capsule") { vec("a", false); vec("b", false); pos("radius"); }
    const allowed: Record<PrimitiveShape, string[]> = {
      sphere: ["radius"], box: ["half_extents"], torus: ["major_radius", "minor_radius"],
      plane: ["normal", "offset"], capsule: ["a", "b", "radius"] };
    // Summarized: unbounded params keys -> one error, never one per key.
    unknownKeys(params, allowed[shape], `${at}.params`);
  };

  const walk = (node: unknown, at: string, depth: number): void => {
    nodeCount++;
    if (nodeCount > MAX_NODES) { if (nodeCount === MAX_NODES + 1) push(`graph: node count exceeds cap ${MAX_NODES}`); return; }
    if (depth > MAX_DEPTH) { push(`${at}: depth exceeds cap ${MAX_DEPTH}`); return; }
    if (!isRecord(node)) { push(`${at}: node must be an object`); return; }
    if (node.kind === "primitive") {
      unknownKeys(node, ["kind", "shape", "params", "transform", "material"], at);
      if (!SHAPES.includes(node.shape as PrimitiveShape)) { push(`${at}.shape: must be one of ${SHAPES.join("|")}`); return; }
      checkParams(node.shape as PrimitiveShape, node.params, at);
      if (node.transform !== undefined) {
        if (!isRecord(node.transform)) push(`${at}.transform: object required`);
        else {
          unknownKeys(node.transform, ["translate", "scale"], `${at}.transform`);
          if (node.transform.translate !== undefined && !vec3(node.transform.translate))
            push(`${at}.transform.translate: [x,y,z] finite required`);
          if (node.transform.scale !== undefined && !(num(node.transform.scale) && node.transform.scale > 0))
            push(`${at}.transform.scale: positive finite number required (uniform scale only)`);
        }
      }
      if (node.material !== undefined) {
        if (typeof node.material !== "string" || !ID_RE.test(node.material))
          push(`${at}.material: invalid identifier`);
        // Always checked: a material reference with materials omitted
        // (or empty) is an unknown material, not silently accepted.
        else if (!materialIds.has(node.material))
          push(`${at}.material: unknown material ${node.material}`);
      }
    } else if (node.kind === "op") {
      unknownKeys(node, ["kind", "op", "k", "children"], at);
      if (!OPS.includes(node.op as SdfOp)) { push(`${at}.op: must be one of ${OPS.join("|")}`); return; }
      if (node.op === "smin" && !(num(node.k) && (node.k as number) > 0))
        push(`${at}.k: smin requires positive finite blend radius k`);
      if (node.op !== "smin" && node.k !== undefined) push(`${at}.k: only smin takes k`);
      if (!Array.isArray(node.children) || node.children.length < 1 || node.children.length > 64) {
        push(`${at}.children: array of 1..64 nodes required`); return;
      }
      if ((node.op === "subtract" || node.op === "intersect") && node.children.length < 2)
        push(`${at}.children: ${node.op} requires at least 2 children`);
      node.children.forEach((child, i) => walk(child, `${at}.children[${i}]`, depth + 1));
    } else if (node.kind === "repeat") {
      unknownKeys(node, ["kind", "spacing", "child"], at);
      if (!vec3(node.spacing) || node.spacing.some((x) => x < 0) || node.spacing.every((x) => x === 0))
        push(`${at}.spacing: [x,y,z] non-negative, at least one axis > 0 (0 = no repeat on that axis)`);
      walk(node.child, `${at}.child`, depth + 1);
    } else {
      push(`${at}.kind: must be primitive|op|repeat`);
    }
  };
  walk(input.root, "root", 0);
  return finish(nodeCount, input as unknown as SdfGraph);
}

// --------------------------------------------------------------- evaluator
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Polynomial smooth-min (Inigo Quilez). */
export function smin(a: number, b: number, k: number): number {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return b + (a - b) * h - k * h * (1 - h);
}

function evalPrimitive(node: Extract<SdfNode, { kind: "primitive" }>, p: Vec3): number {
  const t = node.transform?.translate ?? [0, 0, 0];
  const s = node.transform?.scale ?? 1;
  const q: Vec3 = [(p[0] - t[0]) / s, (p[1] - t[1]) / s, (p[2] - t[2]) / s];
  const params = node.params;
  let d: number;
  switch (node.shape) {
    case "sphere": d = length(q) - (params.radius as number); break;
    case "box": {
      const b = params.half_extents as Vec3;
      const dvec: Vec3 = [Math.abs(q[0]) - b[0], Math.abs(q[1]) - b[1], Math.abs(q[2]) - b[2]];
      d = length([Math.max(dvec[0], 0), Math.max(dvec[1], 0), Math.max(dvec[2], 0)])
        + Math.min(Math.max(dvec[0], Math.max(dvec[1], dvec[2])), 0);
      break;
    }
    case "torus": {
      const ring = Math.hypot(q[0], q[2]) - (params.major_radius as number);
      d = Math.hypot(ring, q[1]) - (params.minor_radius as number);
      break;
    }
    case "plane": {
      const n = params.normal as Vec3;
      const inv = 1 / length(n);
      d = (q[0] * n[0] + q[1] * n[1] + q[2] * n[2]) * inv + (params.offset as number);
      break;
    }
    case "capsule": {
      const a = params.a as Vec3, b = params.b as Vec3;
      const pa = sub(q, a), ba = sub(b, a);
      const h = clamp01(dot(pa, ba) / Math.max(dot(ba, ba), 1e-12));
      d = length([pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h]) - (params.radius as number);
      break;
    }
  }
  return d * s;
}

function evalNode(node: SdfNode, p: Vec3): number {
  if (node.kind === "primitive") return evalPrimitive(node, p);
  if (node.kind === "repeat") {
    const q = p.map((v, i) => {
      const spacing = node.spacing[i] as number;
      return spacing > 0 ? v - spacing * Math.round(v / spacing) : v;
    }) as Vec3;
    return evalNode(node.child, q);
  }
  const values = node.children.map((child) => evalNode(child, p));
  switch (node.op) {
    case "union": return Math.min(...values);
    case "intersect": return Math.max(...values);
    case "subtract": return values.slice(1).reduce((acc, v) => Math.max(acc, -v), values[0] as number);
    case "smin": return values.slice(1).reduce((acc, v) => smin(acc, v, node.k as number), values[0] as number);
  }
}

/** Signed distance at p: + outside, - inside, 0 on the surface. */
export function evalSdf(graph: SdfGraph, p: Vec3): number {
  return evalNode(graph.root, p);
}

/**
 * Highest surface crossing along the vertical line x,z between top and
 * bottom (collision/placement probe). Scans downward for the first
 * outside->inside crossing, then bisects. Null when no surface is hit.
 *
 * Range/resolution (defaults): scans y in [-100, 100] in 400 steps, so
 * the scan resolution is 0.5 world units — a surface feature thinner
 * than ~0.5 units vertically (or a crossing pair inside one scan step)
 * can be missed; the bisection then refines a found crossing to ~1e-18.
 * Surfaces above top=100 or below bottom=-100 are never reported, and
 * starting inside geometry at y=top returns null (no clean ground).
 * This is a per-point probe, not a heightfield grid/endpoint.
 */
export function groundHeight(graph: SdfGraph, x: number, z: number,
  opts: { top?: number; bottom?: number; steps?: number } = {}): number | null {
  const top = opts.top ?? 100, bottom = opts.bottom ?? -100, steps = opts.steps ?? 400;
  let prevY = top, prevD = evalSdf(graph, [x, top, z]);
  if (prevD <= 0) return null; // starting inside geometry: no clean ground
  for (let i = 1; i <= steps; i++) {
    const y = top + ((bottom - top) * i) / steps;
    const d = evalSdf(graph, [x, y, z]);
    if (d <= 0) {
      let hi = prevY, lo = y; // invariant: eval(hi) > 0 >= eval(lo)
      for (let iter = 0; iter < 60; iter++) {
        const mid = (hi + lo) / 2;
        if (evalSdf(graph, [x, mid, z]) > 0) hi = mid; else lo = mid;
      }
      return (hi + lo) / 2;
    }
    prevY = y; prevD = d;
  }
  void prevD;
  return null;
}

// --------------------------------------------------------------- WGSL codegen
/** Format a validated finite number as a WGSL f32 literal. The
 * validator's MIN_ABS floor keeps graph numbers f32-representable;
 * this guard also catches derived values (e.g. a normalized plane
 * normal component) that would underflow f32 to zero. */
function fmt(n: number): string {
  if (!Number.isFinite(n)) throw new Error("non-finite number reached WGSL codegen");
  if (n !== 0 && Math.fround(n) === 0) throw new Error("number underflows WGSL f32 in codegen");
  const s = Object.is(n, -0) ? "0" : String(n);
  return /[.eE]/.test(s) ? s : `${s}.0`;
}
const vec = (v: Vec3) => `vec3<f32>(${fmt(v[0])}, ${fmt(v[1])}, ${fmt(v[2])})`;

function wgslExpr(node: SdfNode, p: string): string {
  if (node.kind === "repeat")
    return wgslExpr(node.child, `opRepeat(${p}, ${vec(node.spacing)})`);
  if (node.kind === "op") {
    const parts = node.children.map((child) => wgslExpr(child, p));
    return parts.slice(1).reduce((acc, part) => {
      switch (node.op) {
        case "union": return `min(${acc}, ${part})`;
        case "intersect": return `max(${acc}, ${part})`;
        case "subtract": return `max(${acc}, -(${part}))`;
        case "smin": return `opSmin(${acc}, ${part}, ${fmt(node.k as number)})`;
      }
    }, parts[0] as string);
  }
  const t = node.transform?.translate;
  const s = node.transform?.scale ?? 1;
  let q = p;
  if (t && (t[0] !== 0 || t[1] !== 0 || t[2] !== 0)) q = `(${q} - ${vec(t)})`;
  if (s !== 1) q = `(${q} / ${fmt(s)})`;
  const params = node.params;
  let expr: string;
  switch (node.shape) {
    case "sphere": expr = `sdSphere(${q}, ${fmt(params.radius as number)})`; break;
    case "box": expr = `sdBox(${q}, ${vec(params.half_extents as Vec3)})`; break;
    case "torus": expr = `sdTorus(${q}, ${fmt(params.major_radius as number)}, ${fmt(params.minor_radius as number)})`; break;
    case "plane": {
      const n = params.normal as Vec3;
      const inv = 1 / length(n);
      expr = `sdPlane(${q}, ${vec([n[0] * inv, n[1] * inv, n[2] * inv])}, ${fmt(params.offset as number)})`;
      break;
    }
    case "capsule":
      expr = `sdCapsule(${q}, ${vec(params.a as Vec3)}, ${vec(params.b as Vec3)}, ${fmt(params.radius as number)})`;
      break;
  }
  return s !== 1 ? `(${expr} * ${fmt(s)})` : expr;
}

/**
 * Emit a self-contained WGSL raymarch snippet for a validated graph.
 * Generated code only: the server never compiles or runs it. Preview
 * wiring (three.js TSL / WebGPU) is a desktop verification step
 * (CNF-020) — this string is the contract.
 */
export function generateWgsl(graph: SdfGraph): string {
  const check = validateSdfGraph(graph);
  if (!check.ok) throw new Error(`invalid SDF graph: ${check.errors.join("; ")}`);
  return `// Generated by open3d_dashboard world.ts — SDF scene graph -> WGSL.
// Sphere-tracing raymarcher. Step damping: smin/repeat fields can
// overestimate distance; keep the 0.9 factor unless the graph is
// pure CSG of exact primitives.
fn sdSphere(p: vec3<f32>, r: f32) -> f32 { return length(p) - r; }
fn sdBox(p: vec3<f32>, b: vec3<f32>) -> f32 {
  let d = abs(p) - b;
  return length(max(d, vec3<f32>(0.0))) + min(max(d.x, max(d.y, d.z)), 0.0);
}
fn sdTorus(p: vec3<f32>, major: f32, minor: f32) -> f32 {
  let ring = length(p.xz) - major;
  return length(vec2<f32>(ring, p.y)) - minor;
}
fn sdPlane(p: vec3<f32>, n: vec3<f32>, offset: f32) -> f32 { return dot(p, n) + offset; }
fn sdCapsule(p: vec3<f32>, a: vec3<f32>, b: vec3<f32>, r: f32) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-12), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
fn opSmin(a: f32, b: f32, k: f32) -> f32 {
  let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
fn opRepeat(p: vec3<f32>, spacing: vec3<f32>) -> vec3<f32> {
  var q = p;
  if (spacing.x > 0.0) { q.x = p.x - spacing.x * round(p.x / spacing.x); }
  if (spacing.y > 0.0) { q.y = p.y - spacing.y * round(p.y / spacing.y); }
  if (spacing.z > 0.0) { q.z = p.z - spacing.z * round(p.z / spacing.z); }
  return q;
}
fn sdfWorld(p: vec3<f32>) -> f32 {
  return ${wgslExpr(graph.root, "p")};
}
fn sdfNormal(p: vec3<f32>) -> vec3<f32> {
  let e = 0.001;
  let dx = sdfWorld(p + vec3<f32>(e, 0.0, 0.0)) - sdfWorld(p - vec3<f32>(e, 0.0, 0.0));
  let dy = sdfWorld(p + vec3<f32>(0.0, e, 0.0)) - sdfWorld(p - vec3<f32>(0.0, e, 0.0));
  let dz = sdfWorld(p + vec3<f32>(0.0, 0.0, e)) - sdfWorld(p - vec3<f32>(0.0, 0.0, e));
  return normalize(vec3<f32>(dx, dy, dz));
}
// Returns hit distance along rd, or -1.0 on miss.
fn raymarchWorld(ro: vec3<f32>, rd: vec3<f32>, maxDist: f32) -> f32 {
  var t = 0.0;
  for (var i = 0; i < 128; i++) {
    let d = sdfWorld(ro + rd * t);
    if (d < 0.001) { return t; }
    t += d * 0.9;
    if (t > maxDist) { break; }
  }
  return -1.0;
}
`;
}

// --------------------------------------------------------------- workflow plan
export type WorldStageStatus = "ready" | "slot" | "bypassed" | "watchlist";
export interface WorldStage {
  id: string; label: string; tool_id: string; status: WorldStageStatus;
  conflict: string | null; inputs: string[]; outputs: string[]; notes: string;
  skill_bundle?: string[];
}

/**
 * Ordered SDF world workflow. Statuses are honest about this machine:
 * only the graph/evaluator/codegen stages run on the VM today; preview,
 * bakes, QA renders and engine export are slots/bypasses with CONFLICTS
 * references until verified on Jerry's desktop.
 */
export function worldWorkflowPlan(): { stages: WorldStage[]; principle: string } {
  return {
    principle: "One SDF scene graph, four consumers: WGSL preview, JS collision probes, mesh bake, splat bake. Hero characters/props stay meshes (TRELLIS.2); SDF is the world layer.",
    stages: [
      { id: "brief", label: "Brief -> SDF scene graph (agent)", tool_id: "sdf-world", status: "slot",
        conflict: "CNF-022", inputs: ["world brief (text)", "reference images"], outputs: ["world-graph.json"],
        notes: "Skill bundle NOT installed in .agents/skills (phase-world-sdf, domain-world, symplect3d, shader-skills all missing there; registry entries are disabled), so agent authoring is not wired as a bundle yet (CNF-022). Separately ready today: the graph validator + evaluator + WGSL codegen (collision stage, POST /api/pipeline/world/plan) — hand/agent-authored graphs validate and probe now.",
        skill_bundle: ["phase-world-sdf", "domain-world", "symplect3d", "shader-skills"] },
      { id: "preview", label: "Realtime preview (three.js TSL raymarch)", tool_id: "three-blocks-sdf", status: "slot",
        conflict: "CNF-020", inputs: ["world-graph.json"], outputs: ["WGSL raymarch snippet", "browser preview"],
        notes: "generateWgsl() output is ready; wiring it into the viewer (TSL: WGSL on WebGPU, GLSL fallback) is not browser-verified on the VM. three-blocks license is PolyForm Noncommercial (CNF-021) — prefer own TSL snippet." },
      { id: "collision", label: "Collision / placement probes (JS evaluator)", tool_id: "sdf-world", status: "ready",
        conflict: null, inputs: ["world-graph.json", "probe points"], outputs: ["signed distances", "ground heights"],
        notes: "evalSdf + groundHeight run server-side today (POST /api/pipeline/world/plan). groundHeight scans y in [-100, 100] at 0.5-unit resolution (thinner features can be missed); per-point probes only, no heightfield endpoint. Same math as the render field: no separate collision mesh to drift." },
      { id: "bake-mesh", label: "Mesh bake (dual contouring -> glTF)", tool_id: "libfive-fidget", status: "slot",
        conflict: "CNF-023", inputs: ["world-graph.json"], outputs: ["world.glb", "Rapier colliders", "Recast navmesh seed"],
        notes: "libfive/Fidget (MPL) manifold dual contouring — cataloged, not installed/wired (CNF-023); Chisel inside Blender is the paid alternative (CNF-018). Graph is the bake input contract." },
      { id: "bake-splat", label: "Splat bake", tool_id: "mote", status: "slot",
        conflict: "CNF-016", inputs: ["world-graph.json"], outputs: ["Gaussian splat bricks (Spark viewer)"],
        notes: "mote-style density-field bricks for huge/organic vistas; needs Chrome/Edge 157+ desktop and ~4.18GB VRAM. No heightfield bake/endpoint exists — groundHeight is a per-point probe only (collision stage)." },
      { id: "dressing", label: "Hybrid dressing (hero props + PBR + scans)", tool_id: "trellis2", status: "slot",
        conflict: "CNF-009", inputs: ["world.glb / preview", "prop briefs"], outputs: ["dressed scene"],
        notes: "TRELLIS.2 hero props/characters placed via groundHeight, MapSynth tileable PBR on baked meshes, Poly Haven CC0 set dressing. Remote GPU endpoints unconfigured (CNF-009)." },
      { id: "qa", label: "QA pair + physics shot (symplect3d)", tool_id: "symplect3d", status: "slot",
        conflict: "CNF-014", inputs: ["Rust scene example mirroring the graph"], outputs: ["Beauty/Clay QA pair", "cloth/whitewater/impact shot"],
        notes: "Deterministic offline renders; CPU minutes/frame. Status-only in Actions until the binary is built on the desktop and a scene contract exists — no file-in/file-out execution wired." },
      { id: "export", label: "Engine export (three.js/OpenGame, Cesium tiles)", tool_id: "cesium-3dtiles", status: "slot",
        conflict: "CNF-019", inputs: ["world.glb", "splat bricks", "world-graph.json"], outputs: ["playable scene", "3D Tiles stream"],
        notes: "Stub: three.js/OpenGame consume world.glb + WGSL snippet; Cesium 3D Tiles splat LOD for geospatial scale (ion token, 3D Tiles 2.0 not ratified). Pocket Factory stays watchlist (CNF-015)." },
    ],
  };
}
