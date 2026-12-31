/**
 * Asset pipeline service: stages as jobs on the existing JobRunner spine.
 * Modal stages spawn `modal run <script>` as a local child process (token via
 * env inject from the secrets store / process env, never argv, no HTTP endpoint).
 * Assets live under <dataDir>/assets/<slug>/ with asset.json lineage.
 */
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ApiError } from "../http/errors.js";
import { newId } from "../http/ids.js";
import type { JobRunner } from "../jobs/runner.js";
import type { JobPlan } from "../jobs/plan.js";
import type { ServerEnv } from "../config/env.js";
import type { DataPaths } from "../config/data.js";

export type StageId = "trellis2" | "cleanup" | "texture" | "unirig" | "rename" | "clips" | "export";
export interface StageRecord {
  stage_id: StageId; job_id: string | null; status: string;
  started_at: string | null; finished_at: string | null;
  input: string | null; output: string | null; cost_usd_est: number; error: string | null;
}
export interface Asset {
  slug: string; name: string; brief: string; created_at: string;
  reference: string | null; stages: StageRecord[];
  /** Lineage (§2.6/§3.3): router picks, decision records, skill bundles. */
  lineage?: Array<Record<string, unknown>>;
}
export const STAGE_DEFS: Record<StageId, { label: string; kind: "modal" | "local"; cost: number; needs: StageId | "reference" }> = {
  trellis2: { label: "TRELLIS.2 image→3D (Modal)", kind: "modal", cost: 0.05, needs: "reference" },
  cleanup: { label: "glTF cleanup (local)", kind: "local", cost: 0, needs: "trellis2" },
  unirig: { label: "UniRig rigging (Modal)", kind: "modal", cost: 0.08, needs: "cleanup" },
  rename: { label: "Joint rename (local)", kind: "local", cost: 0, needs: "unirig" },
  clips: { label: "Animation clips retarget (local)", kind: "local", cost: 0, needs: "rename" },
  texture: { label: "MapSynth PBR texture (local)", kind: "local", cost: 0, needs: "cleanup" },
  export: { label: "Engine export (stub: writes assets.json contract)", kind: "local", cost: 0, needs: "cleanup" },
};

export class PipelineService {
  constructor(private deps: { env: ServerEnv; paths: DataPaths; runner: JobRunner }) {}
  private root() { return path.join(this.deps.paths.root, "assets"); }
  private dir(slug: string) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) throw new ApiError("bad_request", "invalid asset slug");
    return path.join(this.root(), slug);
  }
  async list(): Promise<Asset[]> {
    await mkdir(this.root(), { recursive: true });
    const out: Asset[] = [];
    for (const name of await readdir(this.root()).catch(() => [])) {
      const a = await this.get(name).catch(() => null);
      if (a) out.push(a);
    }
    return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async get(slug: string): Promise<Asset> {
    const raw = await readFile(path.join(this.dir(slug), "asset.json"), "utf8").catch(() => null);
    if (!raw) throw new ApiError("not_found", `no asset ${slug}`);
    const asset = JSON.parse(raw) as Asset;
    // Refresh stage status from runner (lineage stays in sync with jobs).
    let dirty = false;
    for (const s of asset.stages) {
      if (s.job_id && ["starting", "running", "queued"].includes(s.status)) {
        try {
          const job = this.deps.runner.get(s.job_id);
          if (job.state !== s.status) { s.status = job.state; dirty = true; }
          if (["succeeded", "failed", "cancelled", "timed_out"].includes(job.state) && !s.finished_at) {
            s.finished_at = job.ended_at ?? new Date().toISOString(); dirty = true;
          }
        } catch { /* job from previous server run */ }
      }
    }
    if (dirty) await this.save(asset);
    return asset;
  }
  private async save(asset: Asset) {
    await mkdir(this.dir(asset.slug), { recursive: true });
    await writeFile(path.join(this.dir(asset.slug), "asset.json"), JSON.stringify(asset, null, 2));
  }
  async create(name: string, brief: string): Promise<Asset> {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "asset-" + Date.now().toString(36);
    if (existsSync(path.join(this.dir(slug), "asset.json"))) throw new ApiError("conflict", `asset ${slug} exists`);
    const asset: Asset = { slug, name, brief, created_at: new Date().toISOString(), reference: null,
      stages: (Object.keys(STAGE_DEFS) as StageId[]).map((id) => ({
        stage_id: id, job_id: null, status: "pending", started_at: null, finished_at: null,
        input: null, output: null, cost_usd_est: STAGE_DEFS[id].cost, error: null })) };
    await mkdir(path.join(this.dir(slug), "ref"), { recursive: true });
    await writeFile(path.join(this.dir(slug), "brief.md"), `# ${name}\n\n${brief}\n`);
    await this.save(asset);
    return asset;
  }
  async saveReference(slug: string, filename: string, bytes: Buffer): Promise<Asset> {
    const asset = await this.get(slug);
    const ext = path.extname(filename).toLowerCase();
    if (![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) throw new ApiError("validation_failed", "reference must be png/jpg/webp");
    if (bytes.length > this.deps.env.imageMaxBytes) throw new ApiError("payload_too_large", "reference image too large");
    const rel = `ref/reference${ext}`;
    await mkdir(path.join(this.dir(slug), "ref"), { recursive: true });
    await writeFile(path.join(this.dir(slug), rel), bytes);
    asset.reference = rel;
    await this.save(asset);
    return asset;
  }
  private modalEnv(): Record<string, string> {
    const env: Record<string, string> = {};
    for (const name of ["MODAL_TOKEN_ID", "MODAL_TOKEN_SECRET"]) {
      const file = path.join(this.deps.paths.secrets, name);
      const value = existsSync(file) ? readFileSync(file, "utf8").trim() : (process.env[name] ?? "");
      if (value) env[name] = value;
    }
    return env;
  }
  async runStage(slug: string, stageId: StageId, opts: { confirmSpend?: boolean; seed?: number; preset?: string; engineTarget?: string } = {}) {
    const def = STAGE_DEFS[stageId];
    if (!def) throw new ApiError("bad_request", `unknown stage ${stageId}`);
    if (def.cost > 0 && opts.confirmSpend !== true) {
      throw new ApiError("bad_request", `stage ${stageId} spends ~$${def.cost} on Modal; pass confirm_spend:true`, { reason: "spend_confirmation", cost_usd_est: def.cost });
    }
    const asset = await this.get(slug);
    const dir = this.dir(slug);
    const stage = asset.stages.find((s) => s.stage_id === stageId)!;
    const tools = path.join(this.deps.env.projectRoot, "tools", "pipeline");
    const modal = process.env.MODAL_BIN || "modal";
    const python = process.env.PIPELINE_PYTHON || "python3";
    let argv: string[]; let input: string | null; let output: string; let timeoutMs = 30 * 60_000;
    const prevOut = (id: StageId) => asset.stages.find((s) => s.stage_id === id)?.output ?? null;
    switch (stageId) {
      case "trellis2": {
        if (!asset.reference) throw new ApiError("bad_request", "upload a reference image first");
        input = asset.reference; output = "raw/model_raw.glb";
        argv = [modal, "run", path.join(tools, "modal_trellis2.py"),
          "--image", path.join(dir, input), "--out", path.join(dir, output),
          "--workflow-path", path.join(tools, "workflow_api.json"),
          "--seed", String(opts.seed ?? 42)];
        break;
      }
      case "cleanup": {
        input = prevOut("trellis2"); if (!input) throw new ApiError("bad_request", "run trellis2 first");
        output = "clean/model_clean.glb";
        argv = [process.execPath, path.join(tools, "cleanup_glb.mjs"), path.join(dir, input), path.join(dir, output), path.join(dir, "clean/stats.json")];
        timeoutMs = 5 * 60_000; break;
      }
      case "unirig": {
        input = prevOut("cleanup"); if (!input) throw new ApiError("bad_request", "run cleanup first");
        output = "rigged/model_rigged.glb";
        argv = [modal, "run", path.join(tools, "modal_unirig.py"), "--image", path.join(dir, input), "--out", path.join(dir, output)];
        break;
      }
      case "rename": {
        input = prevOut("unirig"); if (!input) throw new ApiError("bad_request", "run unirig first");
        output = "rigged/model_renamed.glb";
        argv = [python, path.join(tools, "rename_joints.py"), path.join(dir, input), path.join(dir, output)];
        timeoutMs = 5 * 60_000; break;
      }
      case "clips": {
        input = prevOut("rename"); if (!input) throw new ApiError("bad_request", "run rename first");
        output = "final/model_animated.glb";
        const clipDir = path.join(tools, "clips");
        const bvh = existsSync(clipDir) ? (await readdir(clipDir)).filter((f) => f.endsWith(".bvh")) : [];
        if (!bvh.length) throw new ApiError("bad_request",
          "no BVH clips installed: put Mesh2Motion CC0 .bvh files in tools/pipeline/clips/ (idle.bvh, run.bvh, duck.bvh, death.bvh, drive.bvh)");
        // Chain retarget per clip via a small shell-free node driver is future work;
        // first clip proves the stage contract.
        argv = [python, path.join(tools, "retarget.py"), path.join(dir, input),
          path.join(clipDir, bvh[0]), path.join(dir, output), "--name", path.basename(bvh[0], ".bvh"), "--in-place"];
        timeoutMs = 10 * 60_000; break;
      }
      case "texture": {
        // MapSynth stage (slice 9b): local binary, preset+seed -> tileable
        // PBR set as typed artifacts. UV contract: GeoMeshy auto-UV ok;
        // Sculta needs triplanar/Blender unwrap; never over TRELLIS baked.
        input = prevOut("cleanup") ?? prevOut("trellis2");
        output = "texture/material.json";
        const bin = process.env.MAPSYNTH_BIN || "mapsynth";
        argv = [bin, "generate", "--preset", opts.preset ?? "rock-face",
          "--seed", String(opts.seed ?? 42), "--size", "1024",
          "--out", path.join(dir, "texture")];
        timeoutMs = 5 * 60_000; break;
      }
      case "export": {
        // Export stub (§5): writes the common assets.json contract; engine
        // wiring (threejs/OpenGame, Godot, Unity, Foreplay-spike) is the
        // agent-task slice. Foreplay stays experimental until slice 8b.
        input = prevOut("clips") ?? prevOut("cleanup") ?? prevOut("trellis2");
        if (!input) throw new ApiError("bad_request", "no model output to export yet");
        output = "export/assets.json";
        await mkdir(path.join(dir, "export"), { recursive: true });
        await writeFile(path.join(dir, output), JSON.stringify({
          slug, engine_target: opts.engineTarget ?? "threejs", model: input,
          texture: prevOut("texture"), clips: [], sockets: ["hand_r", "hand_l", "back"],
          collider: "capsule", scale_m: null,
          note: "contract only; engine wiring not implemented (Foreplay: slice 8b spike first)",
        }, null, 2));
        argv = [process.execPath, "-e", "console.log('export contract written')"];
        timeoutMs = 60_000; break;
      }
    }
    await mkdir(path.dirname(path.join(dir, output)), { recursive: true });
    const plan: JobPlan = {
      jobId: newId("job"), toolId: "pipeline", command: `pipeline:${stageId}`, argv,
      display: argv.join(" "), cwd: dir, cwdRootId: null, timeoutMs,
      positionals: [], params: {}, out: { path: path.join(dir, output), kind: "file", root_id: null, root_path: dir },
      outWasDefaulted: false, warnings: [], requiresUntrustedConfirmation: false, confirmedUntrusted: true,
      envInject: def.kind === "modal" ? this.modalEnv() : {}, untrusted: [], binaryResolved: true,
    };
    const job = await this.deps.runner.start(plan, "pipeline");
    Object.assign(stage, { job_id: job.id, status: job.state, started_at: new Date().toISOString(),
      finished_at: null, input, output, error: null });
    await this.save(asset);
    return { asset, job };
  }
  async appendLineage(slug: string, entry: Record<string, unknown>): Promise<Asset> {
    const asset = await this.get(slug);
    asset.lineage = [...(asset.lineage ?? []), { at: new Date().toISOString(), ...entry }];
    await this.save(asset);
    return asset;
  }
  assetFile(slug: string, rel: string): string {
    const full = path.resolve(this.dir(slug), rel);
    if (!full.startsWith(this.dir(slug) + path.sep)) throw new ApiError("bad_request", "path escapes asset dir");
    return full;
  }
}
