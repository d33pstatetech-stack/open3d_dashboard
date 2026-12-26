/**
 * Structured logger: console + `.3dcp/logs/server.log` with 10 MiB rotation and
 * 3 files kept (specs/07 section 9). Never logs parameter values, file contents,
 * request bodies, prompts or keys; blocked security events log reason codes only.
 */
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type { LogLevel } from "../config/env.js";
import type { Redactor } from "../security/redact.js";

const LEVEL_RANK: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const MAX_BYTES = 10 * 1024 * 1024;
const KEEP = 3;

export interface LogFields {
  [key: string]: string | number | boolean | null | undefined;
}

export class Logger {
  private readonly level: LogLevel;
  private readonly file: string;
  private readonly redactor: Redactor;
  private readonly echo: boolean;

  constructor(options: { level: LogLevel; logsDir: string; redactor: Redactor; echo?: boolean }) {
    this.level = options.level;
    this.file = join(options.logsDir, "server.log");
    this.redactor = options.redactor;
    this.echo = options.echo ?? true;
    try {
      mkdirSync(options.logsDir, { recursive: true });
    } catch {
      /* logging must never crash the server */
    }
  }

  debug(message: string, fields?: LogFields): void {
    this.write("debug", message, fields);
  }

  info(message: string, fields?: LogFields): void {
    this.write("info", message, fields);
  }

  warn(message: string, fields?: LogFields): void {
    this.write("warn", message, fields);
  }

  error(message: string, fields?: LogFields): void {
    this.write("error", message, fields);
  }

  /** Security events: reason code and ids only, never the attempted path. */
  security(event: string, reasonCode: string, fields: LogFields = {}): void {
    this.write("warn", `security:${event}`, { reason_code: reasonCode, ...fields });
  }

  private write(level: LogLevel, message: string, fields?: LogFields): void {
    if (LEVEL_RANK[level] < LEVEL_RANK[this.level]) return;
    const line = this.redactor.redact(
      JSON.stringify({ ts: new Date().toISOString(), level, message, ...(fields ?? {}) }),
    );
    if (this.echo) {
      const stream = level === "error" || level === "warn" ? process.stderr : process.stdout;
      stream.write(`${line}\n`);
    }
    try {
      this.rotateIfNeeded();
      appendFileSync(this.file, `${line}\n`, "utf8");
    } catch {
      /* logging must never crash the server */
    }
  }

  private rotateIfNeeded(): void {
    if (!existsSync(this.file)) return;
    const size = statSync(this.file).size;
    if (size < MAX_BYTES) return;
    for (let i = KEEP - 1; i >= 1; i -= 1) {
      const from = `${this.file}.${i}`;
      const to = `${this.file}.${i + 1}`;
      if (existsSync(from)) {
        try {
          renameSync(from, to);
        } catch {
          /* ignore */
        }
      }
    }
    try {
      renameSync(this.file, `${this.file}.1`);
    } catch {
      /* ignore */
    }
    const oldest = `${this.file}.${KEEP + 1}`;
    if (existsSync(oldest)) {
      try {
        unlinkSync(oldest);
      } catch {
        /* ignore */
      }
    }
  }
}