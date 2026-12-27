/**
 * Job execution: spawn, stream, cancel, collect artifacts, persist.
 *
 * Contract: specs/01-architecture.md sections 9 (lifecycle, SSE, cancel,
 * orphan reaping) and 10 (argv, timeouts, output paths). Every child is
 * spawned with an argv array and `shell: false` (security/child.ts).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { EventEmitter } from "node:events";

import type { Job, JobArtifact, JobLogLine, JobStatePayload, FailureKind } from "../contract.js";
import type { JobPlan } from "./plan.js";
import { newId } from "../http/ids.js";
import { ApiError } from "../http/errors.js";
import { buildChildEnv, spawnNoShell } from "../security/child.js";
import type { ServerEnv } from "../config/env.js";
import type { DataPaths } from "../config/data.js";
import type { Logger } from "../logging/logger.js";
import { ensureDir } from "../util/fsx.js";

const MAX_LOG_BYTES = 8 * 1024 * 1024;
const MEMORY_LOG_BYTES = 256 * 1024;
const LINE_LIMIT = 8192;
const ARTIFACT_POLL_MS = 500;
const TRANSIENT = /^\.(write-|lock$)|\.tmp$|\.part$/;

export interface RunnerDeps {
  env: ServerEnv;
  paths: DataPaths;
  logger: Logger;
  /** pass-through env names declared by the adapter */
  envPassThrough?: string[];
  /** expected health/help text used to detect a "printed HELP and exited 0" run */
  helpText?: string;
}

interface InternalJob extends Job {
  seq: number;
  lines: JobLogLine[];
  stdout_bytes: number;
  stderr_bytes: number;
  child: ChildProcess | null;
  killed: boolean;
  cancelRequested: boolean;
  timeout: NodeJS.Timeout | null;
  artifactTimer: NodeJS.Timeout | null;
  artifactsSeen: Map<string, { mtimeMs: number; size: number }>;
}

export interface JobEvent {
  event: string;
  data: unknown;
}

export class JobRunner {
  private readonly jobs = new Map<string, InternalJob>();
  private readonly emitter = new EventEmitter();

  constructor(private readonly deps: RunnerDeps) {
    this.emitter.setMaxListeners(0);
  }

  list(): Job[] {
    return [...this.jobs.values()].map((job) => this.toPublic(job));
  }

  get(id: string): Job {
    const job = this.jobs.get(id);
    if (!job) throw new ApiError("job_not_found", `no job ${id}`);
    return this.toPublic(job);
  }

  internal(id: string): InternalJob | undefined {
    return this.jobs.get(id);
  }

  /** Mark jobs that were running when the process died. Never kills a foreign pid. */
  async markInterrupted(): Promise<void> {
    for (const job of this.jobs.values()) {
      if (job.state === "running" || job.state === "starting" || job.state === "queued" || job.state === "cancelling") {
        job.state = "interrupted";
        job.failure_kind = "interrupted";
        job.ended_at = new Date().toISOString();
        this.emit(job, "state", this.statePayload(job));
        this.emit(job, "done", { state: job.state });
      }
    }
  }

  private toPublic(job: InternalJob): Job {
    const { seq: _seq, lines: _lines, child: _child, killed: _killed, cancelRequested: _cancelRequested, timeout: _timeout, artifactTimer: _artifactTimer, artifactsSeen: _seen, ...rest } = job;
    return { ...rest };
  }

  private statePayload(job: InternalJob): JobStatePayload {
    return {
      state: job.state,
      failure_kind: job.failure_kind ?? null,
      exit_code: job.exit_code,
      signal: job.signal,
      started_at: job.started_at,
      ended_at: job.ended_at,
      duration_ms: job.duration_ms,
    };
  }

  private emit(job: InternalJob, event: string, data: unknown): void {
    this.emitter.emit(job.id, { event, data } satisfies JobEvent);
  }

  subscribe(jobId: string, listener: (e: JobEvent) => void): () => void {
    this.emitter.on(jobId, listener);
    return () => this.emitter.off(jobId, listener);
  }

  async log(jobId: string, afterSeq: number): Promise<JobLogLine[]> {
    const job = this.jobs.get(jobId);
    if (!job) throw new ApiError("job_not_found", `no job ${jobId}`);
    return job.lines.filter((line) => line.seq > afterSeq);
  }

  artifacts(jobId: string): JobArtifact[] {
    const job = this.jobs.get(jobId);
    if (!job) throw new ApiError("job_not_found", `no job ${jobId}`);
    return job.artifacts;
  }

  cancel(jobId: string): Job {
    const job = this.jobs.get(jobId);
    if (!job) throw new ApiError("job_not_found", `no job ${jobId}`);
    if (["succeeded", "failed", "cancelled", "timed_out", "interrupted"].includes(job.state)) {
      throw new ApiError("job_terminal", `job ${jobId} is ${job.state}`);
    }
    job.cancelRequested = true;
    if (job.state === "queued") {
      this.finish(job, "cancelled", null, null, "cancelled");
      return this.toPublic(job);
    }
    job.state = "cancelling";
    this.emit(job, "state", this.statePayload(job));
    void this.terminate(job);
    return this.toPublic(job);
  }

  async shutdown(): Promise<void> {
    for (const job of this.jobs.values()) {
      if (job.child && !job.child.killed) await this.terminate(job);
    }
  }

  /** Spawn a planned job. Returns the persisted record. */
  async start(plan: JobPlan, toolId: string): Promise<Job> {
    if (!plan.binaryResolved) {
      throw new ApiError("tool_unavailable", "the tool binary could not be resolved");
    }
    const id = plan.jobId || newId("job");
    const job: InternalJob = {
      id,
      tool_id: toolId,
      command: plan.command,
      argv: plan.argv,
      cwd: plan.cwd,
      state: "starting",
      failure_kind: null,
      exit_code: null,
      signal: null,
      pid: null,
      positionals: [],
      params: {},
      out: plan.out.path,
      out_was_defaulted: plan.outWasDefaulted,
      stdout_bytes: 0,
      stderr_bytes: 0,
      artifacts: [],
      warnings: [...plan.warnings],
      confirmed_untrusted: plan.requiresUntrustedConfirmation ? false : true,
      origin: null,
      created_at: new Date().toISOString(),
      started_at: null,
      ended_at: null,
      duration_ms: null,
      timeout_ms: plan.timeoutMs,
      truncated: { stdout: false, stderr: false },
      seq: 0,
      lines: [],
      child: null,
      killed: false,
      cancelRequested: false,
      timeout: null,
      artifactTimer: null,
      artifactsSeen: new Map(),
    };
    this.jobs.set(id, job);
    await ensureDir(path.join(this.deps.paths.jobs, id));

    const binary = plan.argv[0];
    const args = plan.argv.slice(1);
    const tmpDir = path.join(this.deps.paths.root, "tmp", id);
    await ensureDir(tmpDir);
    const env = buildChildEnv({
      source: process.env,
      passThrough: this.deps.envPassThrough,
      inject: { TMPDIR: tmpDir, TEMP: tmpDir, TMP: tmpDir },
    });
    const child = spawnNoShell(binary, args, {
      cwd: plan.cwd,
      env,
      detached: process.platform !== "win32",
    });
    job.child = child;
    job.pid = child.pid ?? null;
    job.state = "running";
    job.started_at = new Date().toISOString();
    this.emit(job, "state", this.statePayload(job));

    const started = Date.now();
    job.timeout = setTimeout(() => {
      job.killed = true;
      void this.terminate(job, "timed_out");
    }, plan.timeoutMs);

    this.pipe(job, child.stdout, "stdout");
    this.pipe(job, child.stderr, "stderr");
    child.on("error", (err) => {
      job.failure_kind = "spawn_failed";
      this.finish(job, "failed", null, null, "spawn_failed");
      this.deps.logger.error("job spawn failed", { job_id: id, reason: (err as Error).message });
    });
    child.on("close", (code, signal) => {
      if (job.timeout) clearTimeout(job.timeout);
      job.timeout = null;
      void this.settle(job, code, signal, started);
    });
    if (plan.out.kind === "dir" && plan.out.path) this.watchArtifacts(job, plan.out.path);
    await this.persist(job);
    return this.toPublic(job);
  }

  private pipe(job: InternalJob, stream: NodeJS.ReadableStream | null, name: "stdout" | "stderr"): void {
    if (!stream) return;
    let buffer = "";
    const file = createWriteStream(path.join(this.deps.paths.jobs, job.id, `${name}.log`), { flags: "a" });
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => {
      buffer += chunk;
      let index = buffer.indexOf("\n");
      while (index >= 0) {
        this.appendLine(job, name, buffer.slice(0, index), file);
        buffer = buffer.slice(index + 1);
        index = buffer.indexOf("\n");
      }
      if (buffer.length > LINE_LIMIT * 2) {
        this.appendLine(job, name, buffer, file);
        buffer = "";
      }
    });
    stream.on("end", () => {
      if (buffer.length) this.appendLine(job, name, buffer, file);
      file.end();
    });
  }

  private appendLine(job: InternalJob, name: "stdout" | "stderr", raw: string, file: ReturnType<typeof createWriteStream>): void {
    let line = raw.replace(/\r$/, "");
    let truncated = false;
    if (line.length > LINE_LIMIT) {
      line = line.slice(0, LINE_LIMIT);
      truncated = true;
    }
    job.seq += 1;
    const entry: JobLogLine = { seq: job.seq, stream: name, t_ms: Date.now(), line, truncated };
    job.lines.push(entry);
    if (name === "stdout") job.stdout_bytes += Buffer.byteLength(raw);
    else job.stderr_bytes += Buffer.byteLength(raw);
    if (job.lines.length > 4000) job.lines.splice(0, job.lines.length - 4000);
    file.write(`${entry.line}\n`);
    this.emit(job, name, entry);
  }

  private async settle(job: InternalJob, code: number | null, signal: string | null, started: number): Promise<void> {
    if (job.artifactTimer) clearInterval(job.artifactTimer);
    job.artifactTimer = null;
    if (job.state === "cancelled" || job.state === "timed_out") {
      this.finish(job, job.state, code, signal, job.failure_kind ?? (job.state === "timed_out" ? "timeout" : "cancelled"));
      return;
    }
    const help = this.deps.helpText?.trim();
    const stdoutText = job.lines.filter((l) => l.stream === "stdout").map((l) => l.line).join("\n").trim();
    if (help && stdoutText === help && job.artifacts.length === 0) {
      job.warnings.push("the command printed its help text and exited 0 without producing artifacts");
    }
    if (code === 0) {
      this.finish(job, "succeeded", code, signal, null);
      return;
    }
    if (code === 2) {
      this.finish(job, "failed", code, signal, "usage_error");
      return;
    }
    const kind = await this.classifyFailure(job, code);
    this.finish(job, "failed", code, signal, kind);
  }

  /**
   * Exit 1 is only a failed check when a report with failing checks exists;
   * otherwise the model failed to load or something else went wrong.
   */
  private async classifyFailure(job: InternalJob, code: number | null): Promise<FailureKind> {
    if (job.out) {
      const report = path.join(path.dirname(job.out), `${path.basename(job.out, path.extname(job.out))}.json`);
      try {
        if (existsSync(report)) {
          const parsed = JSON.parse(await readFile(report, "utf8")) as { checks?: Record<string, { ok?: boolean }> };
          const failing = Object.values(parsed.checks ?? {}).filter((c) => c.ok !== true);
          if (failing.length > 0) return "check_failed";
          return "model_error";
        }
      } catch {
        return "model_error";
      }
    }
    return code === 1 ? "model_error" : "unknown";
  }

  private finish(job: InternalJob, state: Job["state"], code: number | null, signal: string | null, kind: FailureKind | null): void {
    if (["succeeded", "failed", "cancelled", "timed_out", "interrupted"].includes(job.state)) return;
    job.state = state;
    job.failure_kind = kind;
    job.exit_code = code;
    job.signal = signal ?? null;
    job.ended_at = new Date().toISOString();
    job.duration_ms = job.started_at ? Date.parse(job.ended_at) - Date.parse(job.started_at) : null;
    if (job.timeout) clearTimeout(job.timeout);
    job.timeout = null;
    if (job.artifactTimer) clearInterval(job.artifactTimer);
    job.artifactTimer = null;
    this.emit(job, "state", this.statePayload(job));
    this.emit(job, "exit", { code, signal: signal ?? null, duration_ms: job.duration_ms ?? 0 });
    this.emit(job, "done", { state: job.state });
    void this.persist(job);
  }

  private watchArtifacts(job: InternalJob, outDir: string): void {
    const scan = async (): Promise<void> => {
      try {
        const entries = await readdir(outDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) continue;
          if (TRANSIENT.test(entry.name)) continue;
          const full = path.join(outDir, entry.name);
          const info = await stat(full).catch(() => null);
          if (!info) continue;
          const seen = job.artifactsSeen.get(full);
          if (seen && seen.mtimeMs === info.mtimeMs && seen.size === info.size) continue;
          job.artifactsSeen.set(full, { mtimeMs: info.mtimeMs, size: info.size });
          const artifact: JobArtifact = {
            path: full,
            root_id: job.id,
            rel: path.relative(outDir, full),
            kind: artifactKind(entry.name),
            bytes: info.size,
            mtime: info.mtime.toISOString(),
            sha256: "",
          };
          job.artifacts.push(artifact);
          this.emit(job, "artifact", artifact);
        }
      } catch {
        /* output directory not created yet */
      }
    };
    job.artifactTimer = setInterval(() => void scan(), ARTIFACT_POLL_MS);
    void scan();
  }

  /** Terminate the child (and its tree) and mark the job. */
  private async terminate(job: InternalJob, reason: "cancelled" | "timed_out" = "cancelled"): Promise<void> {
    const child = job.child;
    if (!child || child.killed) {
      this.finish(job, reason === "timed_out" ? "timed_out" : "cancelled", job.exit_code, job.signal, reason === "timed_out" ? "timeout" : "cancelled");
      return;
    }
    job.killed = true;
    if (process.platform === "win32") {
      await killTreeWindows(child.pid);
    } else if (child.pid) {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        try { child.kill("SIGTERM"); } catch { /* already gone */ }
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
      if (!child.killed) {
        try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch { /* gone */ } }
      }
    }
    if (reason === "timed_out") {
      this.finish(job, "timed_out", null, null, "timeout");
    } else {
      this.finish(job, "cancelled", null, null, "cancelled");
    }
  }

  private async persist(job: InternalJob): Promise<void> {
    try {
      const dir = path.join(this.deps.paths.jobs, job.id);
      await ensureDir(dir);
      const target = path.join(dir, "job.json");
      const tmp = `${target}.tmp`;
      await writeFile(tmp, `${JSON.stringify(this.toPublic(job), null, 2)}\n`, "utf8");
      await writeFile(target, await readFile(tmp, "utf8"), "utf8");
    } catch (err) {
      this.deps.logger.warn("job persistence failed", { job_id: job.id, reason: (err as Error).message });
    }
  }
}

function artifactKind(name: string): JobArtifact["kind"] {
  const ext = path.extname(name).toLowerCase();
  if (ext === ".glb") return "glb";
  if (ext === ".obj") return "obj";
  if (ext === ".stl") return "stl";
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".webp") return "png";
  if (ext === ".gif") return "gif";
  if (ext === ".html") return "html";
  if (ext === ".json") return "json";
  if (ext === ".geo") return "geo";
  if (ext === ".rhai") return "rhai";
  if (ext === ".log" || ext === ".txt") return "other";
  return "other";
}

async function killTreeWindows(pid: number | undefined): Promise<void> {
  if (!pid) return;
  const { execFile } = await import("node:child_process");
  const run = (args: string[]): Promise<void> =>
    new Promise((resolve) => {
      execFile("taskkill", args, () => resolve());
    });
  await run(["/PID", String(pid), "/T"]);
  await new Promise((resolve) => setTimeout(resolve, 5000));
  await run(["/PID", String(pid), "/T", "/F"]);
}
