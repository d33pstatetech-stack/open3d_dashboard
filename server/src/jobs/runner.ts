/**
 * Job execution: spawn, stream, cancel, collect artifacts, persist.
 *
 * Contract: specs/01-architecture.md sections 9 (lifecycle, SSE, cancel,
 * orphan reaping) and 10 (argv, timeouts, output paths). Every child is
 * spawned with an argv array and `shell: false` (security/child.ts).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { EventEmitter } from "node:events";

import type { Job, JobArtifact, JobLogLine, JobPositional, JobStatePayload, FailureKind, JobState } from "../contract.js";
import type { JobPlan } from "./plan.js";
import { newId } from "../http/ids.js";
import { ApiError } from "../http/errors.js";
import { buildChildEnv, spawnNoShell } from "../security/child.js";
import type { ServerEnv } from "../config/env.js";
import type { DataPaths } from "../config/data.js";
import type { Logger } from "../logging/logger.js";
import { ensureDir, writeFileAtomic } from "../util/fsx.js";

const MAX_LOG_BYTES = 8 * 1024 * 1024;
const MEMORY_LOG_BYTES = 256 * 1024;
const LINE_LIMIT = 8192;
const ARTIFACT_POLL_MS = 500;
const TRANSIENT = /^\.(write-|lock$)|\.tmp$|\.part$/;
const TERMINAL_STATES: readonly JobState[] = ["succeeded", "failed", "cancelled", "timed_out", "interrupted"];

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
  artifactsSeen: Map<string, { mtimeMs: number; size: number; sha256: string }>;
  logBytesWritten?: number;
  scanning?: boolean;
  details: Record<string, unknown> | null;
  outKind: "dir" | "file" | "none";
  outRootId: string | null;
  outRootPath: string | null;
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

  /** Load persisted job records from `.3dcp/jobs/<id>/job.json`. */
  async loadPersisted(): Promise<void> {
    let entries: Array<{ name: string; isDirectory(): boolean }> = [];
    try {
      entries = await readdir(this.deps.paths.jobs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const file = path.join(this.deps.paths.jobs, entry.name, "job.json");
      let record: Record<string, unknown>;
      try {
        const parsed = JSON.parse(await readFile(file, "utf8")) as unknown;
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) continue;
        record = parsed as Record<string, unknown>;
      } catch {
        continue;
      }
      if (typeof record.id !== "string" || typeof record.state !== "string") continue;
      if (!["queued", "starting", "running", "cancelling", "succeeded", "failed", "cancelled", "timed_out", "interrupted"].includes(record.state)) continue;
      const job = this.fromPersisted(record as unknown as Job);
      this.jobs.set(job.id, job);
    }
  }

  private fromPersisted(record: Job): InternalJob {
    const out = typeof record.out === "string" ? record.out : null;
    const artifacts = Array.isArray(record.artifacts) ? record.artifacts : [];
    return {
      ...record,
      out,
      state: record.state,
      failure_kind: record.failure_kind ?? null,
      exit_code: record.exit_code ?? null,
      signal: record.signal ?? null,
      pid: record.pid ?? null,
      positionals: Array.isArray(record.positionals) ? record.positionals : [],
      params: typeof record.params === "object" && record.params !== null ? record.params : {},
      artifacts,
      warnings: Array.isArray(record.warnings) ? record.warnings : [],
      confirmed_untrusted: record.confirmed_untrusted === true,
      origin: record.origin ?? null,
      truncated: record.truncated ?? { stdout: false, stderr: false },
      stdout_bytes: typeof record.stdout_bytes === "number" ? record.stdout_bytes : 0,
      stderr_bytes: typeof record.stderr_bytes === "number" ? record.stderr_bytes : 0,
      seq: 0,
      lines: [],
      child: null,
      killed: false,
      cancelRequested: false,
      timeout: null,
      artifactTimer: null,
      artifactsSeen: new Map(),
      details: typeof (record as unknown as { details?: unknown }).details === "object" && (record as unknown as { details?: unknown }).details !== null
        ? (record as unknown as { details: Record<string, unknown> }).details
        : null,
      outKind: (() => {
        const raw = (record as unknown as { _out_kind?: unknown })._out_kind;
        if (raw === "file" || raw === "dir" || raw === "none") return raw;
        return out === null ? "none" : "dir";
      })(),
      outRootId:
        typeof (record as unknown as { _out_root_id?: unknown })._out_root_id === "string"
          ? (record as unknown as { _out_root_id: string })._out_root_id
          : artifacts[0]?.root_id ?? null,
      outRootPath:
        typeof (record as unknown as { _out_root_path?: unknown })._out_root_path === "string"
          ? (record as unknown as { _out_root_path: string })._out_root_path
          : null,
    };
  }

  /** Mark jobs that were running when the process died. Never kills a foreign pid. */
  async markInterrupted(): Promise<void> {
    for (const job of this.jobs.values()) {
      if (!TERMINAL_STATES.includes(job.state)) {
        job.state = "interrupted";
        job.failure_kind = "interrupted";
        job.ended_at = new Date().toISOString();
        job.details = { ...(job.details ?? {}), reason: "server_restart" };
        this.emit(job, "state", this.statePayload(job));
        this.emit(job, "done", { state: job.state });
        await this.persist(job);
      }
    }
  }

  private toPublic(job: InternalJob): Job {
    const {
      seq: _seq,
      lines: _lines,
      child: _child,
      killed: _killed,
      cancelRequested: _cancelRequested,
      timeout: _timeout,
      artifactTimer: _artifactTimer,
      artifactsSeen: _seen,
      details: _details,
      outKind: _outKind,
      outRootId: _outRootId,
      outRootPath: _outRootPath,
      ...rest
    } = job;
    const result: Job & { details?: Record<string, unknown> } = { ...rest };
    if (job.details !== null) result.details = { ...job.details };
    return result;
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
    if (TERMINAL_STATES.includes(job.state)) {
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

  /** Delete a terminal job record and its logs. Artifacts are never touched. */
  async delete(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) throw new ApiError("job_not_found", `no job ${jobId}`);
    if (!TERMINAL_STATES.includes(job.state)) {
      throw new ApiError("conflict", `job ${jobId} is still ${job.state}`, { reason: "job_not_terminal", state: job.state });
    }
    this.jobs.delete(jobId);
    await rm(path.join(this.deps.paths.jobs, jobId), { recursive: true, force: true }).catch(() => undefined);
    await rm(path.join(this.deps.paths.root, "tmp", jobId), { recursive: true, force: true }).catch(() => undefined);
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
    const active = [...this.jobs.values()].filter((entry) => !TERMINAL_STATES.includes(entry.state)).length;
    if (active >= this.deps.env.maxJobs) {
      throw new ApiError("conflict", "too many jobs are already active", {
        reason: "max_jobs",
        max_jobs: this.deps.env.maxJobs,
        active,
      });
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
      positionals: plan.positionals.map(toJobPositional),
      params: jobParams(plan),
      out: plan.out.path,
      out_was_defaulted: plan.outWasDefaulted,
      stdout_bytes: 0,
      stderr_bytes: 0,
      artifacts: [],
      warnings: [...plan.warnings],
      confirmed_untrusted: plan.confirmedUntrusted,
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
      details: null,
      outKind: plan.out.kind,
      outRootId: plan.out.root_id,
      outRootPath: plan.out.root_path,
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
      inject: { ...plan.envInject, TMPDIR: tmpDir, TEMP: tmpDir, TMP: tmpDir },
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
    if ((plan.out.kind === "dir" || plan.out.kind === "file") && plan.out.path) this.watchArtifacts(job);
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
    job.logBytesWritten = (job.logBytesWritten ?? 0) + Buffer.byteLength(entry.line) + 1;
    if (job.logBytesWritten <= MAX_LOG_BYTES) file.write(`${entry.line}\n`);
    this.emit(job, name, entry);
  }

  private async settle(job: InternalJob, code: number | null, signal: string | null, started: number): Promise<void> {
    if (job.artifactTimer) clearInterval(job.artifactTimer);
    job.artifactTimer = null;
    // Final artifact scan after the process exited and the streams closed: short
    // builds finish before the polling interval fires, so this is the only chance
    // to record their outputs.
    await this.scanArtifacts(job);
    if (job.state === "cancelled" || job.state === "timed_out") {
      this.finish(job, job.state, code, signal, job.failure_kind ?? (job.state === "timed_out" ? "timeout" : "cancelled"));
      await this.persist(job);
      return;
    }
    const help = this.deps.helpText?.trim();
    const stdoutText = job.lines.filter((l) => l.stream === "stdout").map((l) => l.line).join("\n").trim();
    if (help && stdoutText === help && job.artifacts.length === 0) {
      job.warnings.push("the command printed its help text and exited 0 without producing artifacts");
    }
    if (code === 0) {
      this.finish(job, "succeeded", code, signal, null);
      await this.persist(job);
      return;
    }
    if (code === 2) {
      this.finish(job, "failed", code, signal, "usage_error");
      await this.persist(job);
      return;
    }
    const kind = await this.classifyFailure(job, code);
    this.finish(job, "failed", code, signal, kind);
    await this.persist(job);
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
    if (TERMINAL_STATES.includes(job.state)) return;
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
    // Per-job scratch space is only valid while the child is alive; remove it once
    // the child has exited or been terminated.
    void rm(path.join(this.deps.paths.root, "tmp", job.id), { recursive: true, force: true }).catch(() => undefined);
    void this.persist(job);
  }

  private watchArtifacts(job: InternalJob): void {
    job.artifactTimer = setInterval(() => void this.scanArtifacts(job), ARTIFACT_POLL_MS);
    void this.scanArtifacts(job);
  }

  /** Scan the job's output path (dir or single file) and record/refresh artifacts. */
  private async scanArtifacts(job: InternalJob): Promise<void> {
    if (job.scanning) return;
    job.scanning = true;
    try { await this.scanArtifactsInner(job); } finally { job.scanning = false; }
  }
  private async scanArtifactsInner(job: InternalJob): Promise<void> {
    const outPath = job.out;
    if (!outPath || job.outKind === "none") return;
    const files: string[] = [];
    if (job.outKind === "file") {
      try {
        const info = await stat(outPath);
        if (info.isFile()) files.push(outPath);
      } catch {
        return;
      }
    } else {
      await collectFiles(outPath, files, 0);
    }
    for (const full of files.slice(0, 500)) {
      const base = path.basename(full);
      if (TRANSIENT.test(base)) continue;
      const info = await stat(full).catch(() => null);
      if (!info || !info.isFile()) continue;
      const seen = job.artifactsSeen.get(full);
      if (seen && seen.mtimeMs === info.mtimeMs && seen.size === info.size && seen.sha256 !== "") continue;
      let sha256 = "";
      try {
        sha256 = info.size > 256 * 1024 * 1024 ? "" : createHash("sha256").update(await readFile(full)).digest("hex");
      } catch {
        continue;
      }
      job.artifactsSeen.set(full, { mtimeMs: info.mtimeMs, size: info.size, sha256 });
      const artifact: JobArtifact = {
        path: full,
        root_id: job.outRootId ?? "",
        rel: this.relativeRel(job, full),
        kind: artifactKind(base),
        bytes: info.size,
        mtime: info.mtime.toISOString(),
        sha256,
      };
      const index = job.artifacts.findIndex((entry) => entry.path === full);
      if (index >= 0) job.artifacts[index] = artifact;
      else job.artifacts.push(artifact);
      this.emit(job, "artifact", artifact);
    }
  }

  private relativeRel(job: InternalJob, full: string): string {
    if (job.outRootPath) {
      const relative = path.relative(job.outRootPath, full);
      if (relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative)) {
        return relative.split(path.sep).join("/");
      }
    }
    return path.basename(full);
  }

  /** Terminate the child (and its tree) and mark the job. */
  private async terminate(job: InternalJob, reason: "cancelled" | "timed_out" = "cancelled"): Promise<void> {
    const child = job.child;
    if (!child || child.killed) {
      await this.scanArtifacts(job);
      this.finish(job, reason === "timed_out" ? "timed_out" : "cancelled", job.exit_code, job.signal, reason === "timed_out" ? "timeout" : "cancelled");
      await this.persist(job);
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
    await this.scanArtifacts(job);
    if (reason === "timed_out") {
      this.finish(job, "timed_out", null, null, "timeout");
    } else {
      this.finish(job, "cancelled", null, null, "cancelled");
    }
    await this.persist(job);
  }

  private async persist(job: InternalJob): Promise<void> {
    try {
      const dir = path.join(this.deps.paths.jobs, job.id);
      await ensureDir(dir);
      const target = path.join(dir, "job.json");
      const persisted = {
        ...this.toPublic(job),
        _out_kind: job.outKind,
        _out_root_id: job.outRootId,
        _out_root_path: job.outRootPath,
      };
      await writeFileAtomic(target, `${JSON.stringify(persisted, null, 2)}\n`);
    } catch (err) {
      this.deps.logger.warn("job persistence failed", { job_id: job.id, reason: (err as Error).message });
    }
  }
}

function toJobPositional(positional: JobPlan["positionals"][number]): JobPositional {
  if (positional.text) {
    return { kind: positional.kind === "choice" ? "choice" : "text", value: positional.path };
  }
  return {
    kind: positional.kind === "dir" ? "dir" : "file",
    root_id: positional.root_id ?? undefined,
    rel: positional.rel ?? undefined,
  };
}

function jobParams(plan: JobPlan): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [id, param] of Object.entries(plan.params)) {
    out[id] = { value: param.value, source: param.source, locked: param.locked };
  }
  return out;
}

async function collectFiles(dir: string, out: string[], depth: number): Promise<void> {
  if (depth > 6) return;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await collectFiles(full, out, depth + 1);
    else if (entry.isFile()) out.push(full);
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
