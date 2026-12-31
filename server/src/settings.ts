/**
 * Settings store (specs/01 section 8.9). Only the documented mutable subset is
 * persisted; a secret value is never accepted or stored here.
 */
import type { ServerEnv, LogLevel } from "./config/env.js";
import type { DataPaths } from "./config/data.js";
import { readJsonFile, writeJsonAtomic } from "./util/fsx.js";
import { ApiError } from "./http/errors.js";

export interface PersistedSettings {
  log_level?: LogLevel;
  geomeshy?: { binary?: string; browser_env?: string };
  mapsynth?: { binary?: string };
  features?: {
    image_fetch?: boolean;
    llm?: boolean;
    system1?: boolean;
    mcp_export_global?: boolean;
    upload?: boolean;
  };
}

const LOG_LEVELS: LogLevel[] = ["debug", "info", "warn", "error"];

export class SettingsStore {
  private readonly env: ServerEnv;
  private readonly paths: DataPaths;
  private settings: PersistedSettings = {};

  constructor(env: ServerEnv, paths: DataPaths) {
    this.env = env;
    this.paths = paths;
  }

  async load(): Promise<void> {
    const stored = await readJsonFile<PersistedSettings>(this.paths.settingsFile);
    this.settings = stored && typeof stored === "object" ? stored : {};
  }

  get persisted(): PersistedSettings {
    return this.settings;
  }

  get logLevel(): LogLevel {
    return this.settings.log_level ?? this.env.logLevel;
  }

  get geomeshyBinary(): string | null {
    const value = this.settings.geomeshy?.binary;
    return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
  }

  get geomeshyBrowserEnv(): string | null {
    const value = this.settings.geomeshy?.browser_env;
    return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
  }

  get mapsynthBinary(): string | null {
    const value = this.settings.mapsynth?.binary;
    return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
  }

  feature(name: keyof NonNullable<PersistedSettings["features"]>): boolean {
    const stored = this.settings.features?.[name];
    if (typeof stored === "boolean") return stored;
    if (name === "image_fetch") return this.env.imageFetchEnabled;
    return true;
  }

  async patch(patch: unknown): Promise<PersistedSettings> {
    if (typeof patch !== "object" || patch === null || Array.isArray(patch)) {
      throw new ApiError("bad_request", "settings patch must be an object");
    }
    const input = patch as Record<string, unknown>;
    const allowedKeys = ["log_level", "geomeshy", "mapsynth", "features"];
    const unknown = Object.keys(input).filter((key) => !allowedKeys.includes(key));
    if (unknown.length > 0) {
      throw new ApiError("bad_request", "unknown settings field", { unknown, allowed: allowedKeys });
    }
    const next: PersistedSettings = { ...this.settings };

    if ("log_level" in input) {
      const level = input.log_level;
      if (typeof level !== "string" || !LOG_LEVELS.includes(level as LogLevel)) {
        throw new ApiError("validation_failed", "log_level must be debug|info|warn|error", {
          violations: [{ param_id: "log_level", code: "not_in_enum", message: "log_level must be debug|info|warn|error" }],
        });
      }
      next.log_level = level as LogLevel;
    }

    if ("geomeshy" in input) {
      const geomeshy = input.geomeshy;
      if (typeof geomeshy !== "object" || geomeshy === null || Array.isArray(geomeshy)) {
        throw new ApiError("bad_request", "geomeshy must be an object");
      }
      const record = geomeshy as Record<string, unknown>;
      const unknownGeomeshy = Object.keys(record).filter((key) => !["binary", "browser_env"].includes(key));
      if (unknownGeomeshy.length > 0) {
        throw new ApiError("bad_request", "unknown geomeshy settings field", { unknown: unknownGeomeshy });
      }
      const current = { ...(next.geomeshy ?? {}) };
      if ("binary" in record) {
        if (record.binary !== null && typeof record.binary !== "string") {
          throw new ApiError("validation_failed", "geomeshy.binary must be a string or null");
        }
        current.binary = record.binary === null ? undefined : (record.binary as string).trim();
        if (current.binary === "") current.binary = undefined;
      }
      if ("browser_env" in record) {
        if (record.browser_env !== null && typeof record.browser_env !== "string") {
          throw new ApiError("validation_failed", "geomeshy.browser_env must be a string or null");
        }
        current.browser_env = record.browser_env === null ? undefined : (record.browser_env as string).trim();
        if (current.browser_env === "") current.browser_env = undefined;
      }
      next.geomeshy = current;
    }

    if ("mapsynth" in input) {
      const mapsynth = input.mapsynth;
      if (typeof mapsynth !== "object" || mapsynth === null || Array.isArray(mapsynth)) {
        throw new ApiError("bad_request", "mapsynth must be an object");
      }
      const record = mapsynth as Record<string, unknown>;
      const unknownMapsynth = Object.keys(record).filter((key) => !["binary"].includes(key));
      if (unknownMapsynth.length > 0) {
        throw new ApiError("bad_request", "unknown mapsynth settings field", { unknown: unknownMapsynth });
      }
      const current = { ...(next.mapsynth ?? {}) };
      if ("binary" in record) {
        if (record.binary !== null && typeof record.binary !== "string") {
          throw new ApiError("validation_failed", "mapsynth.binary must be a string or null");
        }
        current.binary = record.binary === null ? undefined : (record.binary as string).trim();
        if (current.binary === "") current.binary = undefined;
      }
      next.mapsynth = current;
    }

    if ("features" in input) {
      const features = input.features;
      if (typeof features !== "object" || features === null || Array.isArray(features)) {
        throw new ApiError("bad_request", "features must be an object");
      }
      const record = features as Record<string, unknown>;
      const allowed = ["image_fetch", "llm", "system1", "mcp_export_global", "upload"];
      const unknownFeatures = Object.keys(record).filter((key) => !allowed.includes(key));
      if (unknownFeatures.length > 0) {
        throw new ApiError("bad_request", "unknown feature flag", { unknown: unknownFeatures, allowed });
      }
      const current = { ...(next.features ?? {}) };
      for (const key of allowed) {
        if (!(key in record)) continue;
        if (typeof record[key] !== "boolean") {
          throw new ApiError("validation_failed", `features.${key} must be a boolean`);
        }
        (current as Record<string, boolean>)[key] = record[key] as boolean;
      }
      next.features = current;
    }

    this.settings = next;
    await writeJsonAtomic(this.paths.settingsFile, next);
    return next;
  }
}