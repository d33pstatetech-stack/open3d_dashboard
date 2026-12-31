/**
 * Tool adapter registry (specs/01-architecture.md sections 6.2, 6.3, 6.6).
 * Built-in adapters plus user manifests persisted in `.3dcp/registry/adapters.json`.
 * A corrupt registry file yields a setup state, never a crash.
 */
import { join, isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import type { AdapterState, HealthResult, ImageRouteSpec, SetupState } from "../contract.js";
import { CapabilitiesStore, StaticCapabilities, snapshotFromDocument, type CapabilitiesProvider } from "../capabilities/loader.js";
import type { DataPaths } from "../config/data.js";
import type { ServerEnv } from "../config/env.js";
import type { RootsStore, StoredRoot } from "../files/roots.js";
import { ApiError } from "../http/errors.js";
import type { Logger } from "../logging/logger.js";
import { assertInjectAllowed, buildChildEnv } from "../security/child.js";
import { pathExists, readJsonFile, writeJsonAtomic } from "../util/fsx.js";
import type { SettingsStore } from "../settings.js";
import { runHealthProbe } from "./health.js";
import { resolveBinary } from "./resolve.js";
import { blenderMcpManifest, geomeshyManifest, mapsynthManifest, BLENDER_MCP_ID, GEOMESHY_ID, MAPSYNTH_ID } from "./builtin.js";
import type { StoredAdapter, ToolManifest, ToolSummary } from "./types.js";
import { validateManifest } from "./register.js";

export interface RegistryDeps {
  env: ServerEnv;
  paths: DataPaths;
  logger: Logger;
  settings: SettingsStore;
  roots: RootsStore;
  hasEnvValue: (name: string) => boolean;
}

interface PersistedAdapter {
  manifest: ToolManifest;
  enabled: boolean;
  lastHealth: HealthResult | null;
}

interface PersistedFile {
  schema_version: number;
  adapters: PersistedAdapter[];
}

const DOCS_REF = "specs/01-architecture.md#13";

const SHELL_NAMES = new Set([
  "/bin/sh", "/bin/bash", "/bin/dash", "/bin/zsh", "/bin/csh", "/bin/ksh",
  "/usr/bin/sh", "/usr/bin/bash", "/usr/bin/dash", "/usr/bin/env",
  "/bin/cmd", "/bin/powershell", "/bin/pwsh", "/usr/bin/powershell", "/usr/bin/pwsh",
  "c:\\windows\\system32\\cmd.exe", "c:\\windows\\system32\\windowspowershell\\v1.0\\powershell.exe",
  "c:\\windows\\system32\\wscript.exe", "c:\\windows\\system32\\cscript.exe",
]);

const GEOMESHY_BINARY_REMEDY =
  "Set GEOMESHY_BIN or pick the binary in Settings -> GeoMeshy. On Linux the debug build is at /home/dev/projects/geomeshy-src/target/debug/geomeshy; Windows has no Rust toolchain, so point at a prebuilt binary or run the control plane on the Linux box.";

const MAPSYNTH_BINARY_REMEDY =
  "Set MAPSYNTH_BIN or pick the binary in Settings -> MapSynth. MapSynth is a Rust crate (rust-version 1.95); build it with cargo build --release in a writable checkout - there is no Rust toolchain on the Windows host, so point at a prebuilt binary or build on the Linux box.";

export class AdapterRegistry {
  private readonly deps: RegistryDeps;
  private readonly adapters = new Map<string, StoredAdapter>();
  private readonly providers = new Map<string, CapabilitiesProvider>();
  private readonly fileStores = new Map<string, CapabilitiesStore>();
  private registryIssue: string | null = null;

  constructor(deps: RegistryDeps) {
    this.deps = deps;
  }

  get loadIssue(): string | null {
    return this.registryIssue;
  }

  async load(): Promise<void> {
    this.adapters.clear();
    this.providers.clear();

    const outputs = join(this.deps.env.dataDir, "outputs");
    const geomeshy = geomeshyManifest(outputs);
    this.adapters.set(geomeshy.id, {
      manifest: geomeshy,
      builtin: true,
      enabled: true,
      placeholder: false,
      lastHealth: null,
      resolution: null,
      capabilitiesOk: false,
      capabilitiesEtag: null,
      capabilitiesSchemaVersion: null,
      capabilitiesError: null,
      setupStates: [],
      state: "unavailable",
    });
    const mapsynth = mapsynthManifest(join(this.deps.env.dataDir, "outputs", "mapsynth"), this.deps.env.mapsynthRepoPath);
    this.adapters.set(mapsynth.id, {
      manifest: mapsynth,
      builtin: true,
      enabled: true,
      placeholder: false,
      lastHealth: null,
      resolution: null,
      capabilitiesOk: false,
      capabilitiesEtag: null,
      capabilitiesSchemaVersion: null,
      capabilitiesError: null,
      setupStates: [],
      state: "unavailable",
    });
    const blender = blenderMcpManifest();
    this.adapters.set(blender.id, {
      manifest: blender,
      builtin: true,
      enabled: false,
      placeholder: true,
      lastHealth: null,
      resolution: null,
      capabilitiesOk: false,
      capabilitiesEtag: null,
      capabilitiesSchemaVersion: null,
      capabilitiesError: null,
      setupStates: [],
      state: "disabled",
    });

    const stored = await readJsonFile<PersistedFile>(this.deps.paths.adaptersFile);
    if (stored !== null && (!Array.isArray(stored.adapters) || typeof stored.schema_version !== "number")) {
      this.registryIssue = "registry file has an unexpected shape";
      this.deps.logger.warn("adapter registry file is not usable", { reason: "invalid_shape" });
    } else if (stored !== null) {
      for (const entry of stored.adapters) {
        if (entry === null || typeof entry !== "object" || typeof entry.manifest?.id !== "string") {
          this.registryIssue = "registry file contains an invalid adapter entry";
          continue;
        }
        const id = entry.manifest.id;
        const builtin = this.adapters.get(id);
        if (builtin) {
          if (id === GEOMESHY_ID) builtin.enabled = entry.enabled !== false;
          builtin.lastHealth = entry.lastHealth ?? null;
          continue;
        }
        if (this.adapters.has(id)) continue;
        this.adapters.set(id, {
          manifest: entry.manifest,
          builtin: false,
          enabled: entry.enabled === true,
          placeholder: entry.manifest.capabilities === null,
          lastHealth: entry.lastHealth ?? null,
          resolution: null,
          capabilitiesOk: false,
          capabilitiesEtag: null,
          capabilitiesSchemaVersion: null,
          capabilitiesError: null,
          setupStates: [],
          state: "disabled",
        });
      }
    }

    await this.reconcile({ probeHealth: true });
  }

  list(): StoredAdapter[] {
    return [...this.adapters.values()];
  }

  get(id: string): StoredAdapter | undefined {
    return this.adapters.get(id);
  }

  require(id: string): StoredAdapter {
    const adapter = this.adapters.get(id);
    if (!adapter) throw new ApiError("not_found", "unknown tool id", { tool_id: id });
    return adapter;
  }

  provider(id: string): CapabilitiesProvider | null {
    return this.providers.get(id) ?? null;
  }

  /** Throws the frozen codes when a job may not be created for this adapter. */
  assertUsable(id: string): StoredAdapter {
    const adapter = this.require(id);
    if (adapter.state === "disabled") {
      throw new ApiError("tool_disabled", "tool is disabled", { tool_id: id });
    }
    if (adapter.state === "unavailable") {
      throw new ApiError("tool_unavailable", "tool is unavailable", {
        tool_id: id,
        setup_states: adapter.setupStates.map((state) => state.id),
      });
    }
    return adapter;
  }

  async add(input: unknown): Promise<StoredAdapter> {
    const manifest = await validateManifest(input, {
      env: this.deps.env,
      paths: this.deps.paths,
      roots: this.deps.roots,
      knownIds: new Set(this.adapters.keys()),
      logger: this.deps.logger,
    });
    const adapter: StoredAdapter = {
      manifest,
      builtin: false,
      enabled: false,
      placeholder: manifest.capabilities === null,
      lastHealth: null,
      resolution: null,
      capabilitiesOk: false,
      capabilitiesEtag: null,
      capabilitiesSchemaVersion: null,
      capabilitiesError: null,
      setupStates: [],
      state: "disabled",
    };
    this.adapters.set(manifest.id, adapter);
    await this.persist();
    await this.refresh(adapter);
    return adapter;
  }

  async patch(id: string, input: unknown): Promise<StoredAdapter> {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new ApiError("bad_request", "patch must be an object");
    }
    const record = input as Record<string, unknown>;
    const allowed = ["enabled", "binary", "outputRoots", "timeouts", "env", "imageRoutes"];
    const unknown = Object.keys(record).filter((key) => !allowed.includes(key));
    if (unknown.length > 0) {
      throw new ApiError("bad_request", "unknown adapter field", { unknown, allowed });
    }
    const adapter = this.require(id);

    if ("enabled" in record) {
      if (typeof record.enabled !== "boolean") throw new ApiError("validation_failed", "enabled must be a boolean");
      if (record.enabled === true && !adapter.builtin && adapter.lastHealth?.ok !== true) {
        throw new ApiError("conflict", "a user adapter may only be enabled after a green health check", {
          reason: "health_required",
        });
      }
      if (record.enabled === true && adapter.placeholder) {
        throw new ApiError("conflict", "a placeholder adapter cannot be enabled", { reason: "placeholder" });
      }
      adapter.enabled = record.enabled;
    }
    if ("binary" in record) {
      const binary = record.binary;
      if (typeof binary !== "object" || binary === null || Array.isArray(binary)) {
        throw new ApiError("validation_failed", "binary must be an object");
      }
      const next = { ...adapter.manifest.binary, ...(binary as Record<string, unknown>) };
      const hasName = typeof next.name === "string" && next.name.trim() !== "";
      const hasPath = typeof next.path === "string" && next.path.trim() !== "";
      if (hasName === hasPath) {
        throw new ApiError("validation_failed", "binary needs exactly one of name or path", {
          violations: [{ param_id: "binary", code: "exactly_one", message: "binary needs exactly one of name or path" }],
        });
      }
      if (hasPath) {
        const binaryPath = String(next.path);
        if (!isAbsolute(binaryPath) || !(await pathExists(binaryPath))) {
          throw new ApiError("validation_failed", "binary.path must be an absolute path that exists", {
            violations: [{ param_id: "binary.path", code: "not_found", message: "binary.path must be absolute and exist" }],
          });
        }
        const lower = binaryPath.toLowerCase();
        if (SHELL_NAMES.has(lower)) {
          throw new ApiError("validation_failed", "binary.path must not be a shell or interpreter", {
            violations: [{ param_id: "binary.path", code: "not_executable", message: "shells and interpreters are not valid tool binaries" }],
          });
        }
      }
      if (hasPath && "name" in next) delete (next as Record<string, unknown>).name;
      if (hasName && "path" in next) delete (next as Record<string, unknown>).path;
      adapter.manifest = { ...adapter.manifest, binary: next as ToolManifest["binary"] };
    }
    if ("outputRoots" in record) {
      if (!Array.isArray(record.outputRoots)) throw new ApiError("validation_failed", "outputRoots must be an array");
      const roots = record.outputRoots as Array<Record<string, unknown>>;
      for (const root of roots) {
        if (typeof root?.path !== "string" || !isAbsolute(root.path)) {
          throw new ApiError("validation_failed", "outputRoots[].path must be an absolute path");
        }
      }
      adapter.manifest = {
        ...adapter.manifest,
        outputRoots: roots.map((root) => ({
          path: String(root.path),
          writable: root.writable === true,
          label: typeof root.label === "string" ? root.label : undefined,
        })),
      };
    }
    if ("timeouts" in record) {
      if (typeof record.timeouts !== "object" || record.timeouts === null || Array.isArray(record.timeouts)) {
        throw new ApiError("validation_failed", "timeouts must be an object");
      }
      const entries = Object.entries(record.timeouts as Record<string, unknown>);
      for (const [, value] of entries) {
        if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
          throw new ApiError("validation_failed", "timeouts values must be positive numbers");
        }
      }
      adapter.manifest = { ...adapter.manifest, timeouts: Object.fromEntries(entries) as Record<string, number> };
    }
    if ("env" in record) {
      const envPatch = record.env;
      if (typeof envPatch !== "object" || envPatch === null || Array.isArray(envPatch)) {
        throw new ApiError("validation_failed", "env must be an object");
      }
      const patch = envPatch as { passThrough?: unknown; inject?: unknown };
      let passThrough = adapter.manifest.env.passThrough;
      if ("passThrough" in patch) {
        if (!Array.isArray(patch.passThrough) || patch.passThrough.some((name) => typeof name !== "string")) {
          throw new ApiError("validation_failed", "env.passThrough must be an array of strings");
        }
        const { assertEnvNamesAllowed } = await import("../security/child.js");
        assertEnvNamesAllowed(patch.passThrough as string[]);
        passThrough = patch.passThrough as string[];
      }
      let inject = adapter.manifest.env.inject;
      if ("inject" in patch) {
        inject = patch.inject === undefined ? undefined : assertInjectAllowed(patch.inject);
      }
      adapter.manifest = {
        ...adapter.manifest,
        env: { passThrough: [...passThrough], ...(inject !== undefined ? { inject } : {}) },
      };
    }
    if ("imageRoutes" in record) {
      if (!Array.isArray(record.imageRoutes)) throw new ApiError("validation_failed", "imageRoutes must be an array");
      adapter.manifest = { ...adapter.manifest, imageRoutes: this.validateImageRoutes(record.imageRoutes) };
    }

    await this.persist();
    await this.refresh(adapter);
    return adapter;
  }

  async remove(id: string): Promise<void> {
    const adapter = this.require(id);
    if (adapter.builtin) {
      throw new ApiError("conflict", "built-in adapters cannot be deleted", { tool_id: id });
    }
    this.adapters.delete(id);
    this.providers.delete(id);
    await this.persist();
  }

  async probeHealth(id: string): Promise<{ adapter: StoredAdapter; probe: Awaited<ReturnType<typeof runHealthProbe>> | null }> {
    const adapter = this.require(id);
    await this.refresh(adapter);
    const resolution = adapter.resolution;
    if (resolution === null || resolution.resolvedPath === null) {
      const health: HealthResult = {
        ok: false,
        exitCode: null,
        version: null,
        durationMs: 0,
        checkedAt: new Date().toISOString(),
        message: "not_found",
      };
      adapter.lastHealth = health;
      await this.persist();
      await this.refresh(adapter);
      return { adapter, probe: null };
    }
    const probe = await runHealthProbe({
      manifest: adapter.manifest,
      binaryPath: resolution.resolvedPath,
      cwd: this.deps.paths.root,
      env: buildChildEnv({
        passThrough: adapter.manifest.env.passThrough,
        inject: adapter.manifest.env.inject,
        source: { ...process.env, GEOMESHY_BROWSER: this.deps.settings.geomeshyBrowserEnv ?? this.deps.env.geomeshyBrowser ?? "" },
      }),
    });
    adapter.lastHealth = {
      ok: probe.ok,
      exitCode: probe.exitCode,
      version: probe.version,
      durationMs: probe.durationMs,
      checkedAt: new Date().toISOString(),
      message: probe.detail,
    };
    if (probe.versionMismatch && probe.ok) {
      this.deps.logger.warn("tool version differs from the captured build", { tool_id: id });
    }
    await this.persist();
    await this.refresh(adapter);
    return { adapter, probe };
  }

  async reconcile(options: { probeHealth: boolean }): Promise<void> {
    for (const adapter of this.adapters.values()) {
      await this.refresh(adapter);
      if (
        options.probeHealth &&
        adapter.enabled &&
        !adapter.placeholder &&
        (adapter.resolution?.resolvedPath ?? null) !== null
      ) {
        try {
          await this.probeHealth(adapter.manifest.id);
        } catch (err) {
          this.deps.logger.warn("health probe failed during reconcile", {
            tool_id: adapter.manifest.id,
            reason: err instanceof Error ? err.name : "unknown",
          });
        }
      }
    }
  }

  private async refresh(adapter: StoredAdapter): Promise<StoredAdapter> {
    const id = adapter.manifest.id;
    adapter.resolution = await resolveBinary({
      manifest: adapter.manifest,
      env: this.deps.env,
      configuredBinary:
        adapter.manifest.id === "mapsynth" ? this.deps.settings.mapsynthBinary : this.deps.settings.geomeshyBinary,
    });

    const providerResult = await this.buildProvider(adapter.manifest);
    if (providerResult.provider) {
      this.providers.set(id, providerResult.provider);
      const snapshot = await providerResult.provider.snapshot();
      adapter.capabilitiesOk = snapshot.ok;
      adapter.capabilitiesEtag = snapshot.ok ? snapshot.etag : null;
      adapter.capabilitiesSchemaVersion = snapshot.schemaVersion;
      adapter.capabilitiesError = snapshot.ok ? null : (snapshot.violations[0] ?? "invalid capabilities document");
    } else {
      this.providers.delete(id);
      adapter.capabilitiesOk = false;
      adapter.capabilitiesEtag = null;
      adapter.capabilitiesSchemaVersion = null;
      adapter.capabilitiesError = providerResult.error;
    }

    if (adapter.manifest.capabilities === null && !adapter.placeholder) {
      adapter.capabilitiesError = "adapter declares no capabilities document";
    }

    adapter.setupStates = this.buildSetupStates(adapter);
    adapter.state = this.deriveState(adapter);
    return adapter;
  }

  private async buildProvider(manifest: ToolManifest): Promise<{ provider: CapabilitiesProvider | null; error: string | null }> {
    const source = manifest.capabilities;
    if (source === null) return { provider: null, error: null };
    if (source.kind === "inline") {
      return { provider: new StaticCapabilities(snapshotFromDocument(source.json, `inline:${manifest.id}`)), error: null };
    }
    if (source.kind === "file") {
      const absolute = isAbsolute(source.path) ? source.path : join(this.deps.env.projectRoot, source.path);
      if (!(await pathExists(absolute))) return { provider: null, error: `capabilities file not found: ${source.path}` };
      let store = this.fileStores.get(absolute);
      if (!store) {
        store = new CapabilitiesStore(absolute);
        this.fileStores.set(absolute, store);
      }
      return { provider: store, error: null };
    }
    const cachePath = join(this.deps.paths.cacheCapabilities, `${createHash("sha256").update(source.url).digest("hex")}.json`);
    if (!(await pathExists(cachePath))) {
      return { provider: null, error: "capabilities url is not cached; re-register the adapter" };
    }
    let store = this.fileStores.get(cachePath);
    if (!store) {
      store = new CapabilitiesStore(cachePath);
      this.fileStores.set(cachePath, store);
    }
    return { provider: store, error: null };
  }

  private buildSetupStates(adapter: StoredAdapter): SetupState[] {
    const id = adapter.manifest.id;
    const states: SetupState[] = [];
    const isGeomeshy = id === GEOMESHY_ID;
    const isMapSynth = id === MAPSYNTH_ID;

    if (adapter.placeholder) {
      states.push({
        id: `${id}-placeholder`,
        ok: false,
        severity: "info",
        message: "Placeholder adapter: it is never spawned and job creation returns 409 tool_disabled.",
        remedy: "Install the tool and register a real adapter through + Add Tool.",
        docsRef: "specs/01-architecture.md#66",
      });
      return states;
    }

    const resolved = adapter.resolution?.resolvedPath ?? null;
    if (resolved === null) {
      states.push({
        id: isGeomeshy ? "geomeshy-binary" : `${id}-binary`,
        ok: false,
        severity: "error",
        message: "The tool binary could not be resolved.",
        remedy: isGeomeshy
          ? GEOMESHY_BINARY_REMEDY
          : isMapSynth
            ? MAPSYNTH_BINARY_REMEDY
            : "Set the adapter binary path or put the binary on PATH.",
        docsRef: DOCS_REF,
      });
    }

    if (adapter.manifest.capabilities !== null && !adapter.capabilitiesOk) {
      states.push({
        id: isGeomeshy ? "geomeshy-capabilities" : `${id}-capabilities`,
        ok: false,
        severity: "error",
        message: `The capabilities document is not usable: ${adapter.capabilitiesError ?? "unknown reason"}.`,
        remedy: "Restore docs/geomeshy-capabilities.json or re-register the adapter with a valid document.",
        docsRef: "specs/01-architecture.md#7",
      });
    }

    if (resolved !== null && adapter.lastHealth !== null && !adapter.lastHealth.ok) {
      states.push({
        id: isGeomeshy ? "geomeshy-health" : `${id}-health`,
        ok: false,
        severity: "error",
        message: `The health probe failed (${adapter.lastHealth.message ?? "unknown"}).`,
        remedy: "Run the health check again after fixing the binary; see /api/diagnostics.",
        docsRef: DOCS_REF,
      });
    }

    if (isGeomeshy && adapter.lastHealth?.ok === true && adapter.lastHealth.version !== null) {
      const mismatch = adapter.lastHealth.version !== "geomeshy 0.1.0";
      states.push({
        id: "geomeshy-version",
        ok: !mismatch,
        severity: "warn",
        message: mismatch
          ? `Reported version '${adapter.lastHealth.version}' differs from the captured build.`
          : "Version matches the captured build (geomeshy 0.1.0).",
        remedy: mismatch
          ? "Capabilities were verified against commit e8dbc00. Flags may differ; re-run the capture step."
          : "No action needed.",
        docsRef: DOCS_REF,
      });
    }

    if (isGeomeshy) {
      const browserSet = this.deps.hasEnvValue("GEOMESHY_BROWSER") || this.deps.hasEnvValue("MESHCRAFT_BROWSER");
      states.push({
        id: "beauty-browser",
        ok: browserSet,
        severity: "warn",
        message: browserSet
          ? "A browser environment variable is set for `beauty`."
          : "No browser environment variable is set for `beauty`.",
        remedy: "`beauty` needs a headless Chromium browser. Install Chrome/Edge or set GEOMESHY_BROWSER.",
        docsRef: DOCS_REF,
      });

      const writableRoots = this.deps.roots.list().filter((root) => root.writable);
      states.push({
        id: "no-writable-root",
        ok: writableRoots.length > 0,
        severity: "error",
        message: writableRoots.length > 0 ? "At least one writable root is registered." : "No writable allowlisted root exists.",
        remedy: "Add a writable output root in Settings -> File roots.",
        docsRef: "specs/01-architecture.md#104",
      });
    }

    if (isMapSynth) {
      states.push({
        id: "mapsynth-crate-writes",
        ok: this.deps.env.mapsynthAllowCrateWrites,
        severity: "info",
        message: this.deps.env.mapsynthAllowCrateWrites
          ? "Crate writes are enabled for fit and ab --fit."
          : "Crate writes are disabled for fit and ab --fit.",
        remedy: "Set MAPSYNTH_ALLOW_CRATE_WRITES=1 and run from a writable checkout to enable fit and ab --fit.",
        docsRef: "specs/mapsynth-adapter.md#6",
      });
    }

    if (this.registryIssue !== null) {
      states.push({
        id: "registry-corrupt",
        ok: false,
        severity: "warn",
        message: `The adapter registry file is not fully usable: ${this.registryIssue}.`,
        remedy: "Delete .3dcp/registry/adapters.json to rebuild it from the built-in adapters.",
        docsRef: "specs/01-architecture.md#62",
      });
    }

    return states;
  }

  private deriveState(adapter: StoredAdapter): AdapterState {
    if (adapter.placeholder || !adapter.enabled) return "disabled";
    if (adapter.manifest.capabilities === null) return "unavailable";
    if (!adapter.capabilitiesOk) return "unavailable";
    if ((adapter.resolution?.resolvedPath ?? null) === null) return "unavailable";
    if (adapter.lastHealth === null || !adapter.lastHealth.ok) return "unavailable";
    const degraded = adapter.setupStates.some((state) => !state.ok && state.severity === "warn");
    return degraded ? "degraded" : "ready";
  }

  private deriveImageRoutes(routes: ImageRouteSpec[]): ImageRouteSpec[] {
    return routes.map((route) => {
      const availability = route.availability;
      if (availability.kind === "always") {
        return { ...route, available: false, reason: route.reason || "not available" };
      }
      if (availability.kind === "probe") {
        return { ...route, available: false, reason: route.reason || "probe not run" };
      }
      const present = availability.vars.filter((name) => this.deps.hasEnvValue(name));
      const templateMissing = route.run !== undefined && (route.run.argvTemplate?.length ?? 0) === 0;
      if (present.length === 0) {
        return { ...route, available: false, reason: route.reason || `missing ${availability.vars.join(" / ")}` };
      }
      if (templateMissing) {
        return {
          ...route,
          available: false,
          reason: "UNVERIFIED argv template: the route runner stays disabled until the pipeline argv is verified",
        };
      }
      return { ...route, available: true, reason: "" };
    });
  }

  /** Validate an `imageRoutes` PATCH body before it reaches the manifest. */
  private validateImageRoutes(input: unknown[]): ImageRouteSpec[] {
    const violations: Array<{ param_id: string; code: string; message: string }> = [];
    const out: ImageRouteSpec[] = [];
    const seen = new Set<string>();
    input.forEach((entry, index) => {
      const at = `imageRoutes[${index}]`;
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        violations.push({ param_id: at, code: "wrong_type", message: "route must be an object" });
        return;
      }
      const route = entry as Record<string, unknown>;
      if (route.id !== "A" && route.id !== "B" && route.id !== "C") {
        violations.push({ param_id: `${at}.id`, code: "invalid_enum", message: "id must be A, B or C" });
      } else if (seen.has(route.id)) {
        violations.push({ param_id: `${at}.id`, code: "duplicate", message: `duplicate route id ${route.id}` });
      } else {
        seen.add(route.id);
      }
      for (const key of ["label", "description", "reason"] as const) {
        if (typeof route[key] !== "string") {
          violations.push({ param_id: `${at}.${key}`, code: "wrong_type", message: `${key} must be a string` });
        }
      }
      if (!Array.isArray(route.requirements) || route.requirements.some((item) => typeof item !== "string")) {
        violations.push({ param_id: `${at}.requirements`, code: "wrong_type", message: "requirements must be an array of strings" });
      }
      const availability = route.availability;
      if (typeof availability !== "object" || availability === null || Array.isArray(availability)) {
        violations.push({ param_id: `${at}.availability`, code: "wrong_type", message: "availability must be an object" });
      } else {
        const kind = (availability as Record<string, unknown>).kind;
        if (kind === "env") {
          const vars = (availability as Record<string, unknown>).vars;
          if (!Array.isArray(vars) || vars.length === 0 || vars.some((name) => typeof name !== "string" || !/^[A-Z][A-Z0-9_]{0,63}$/.test(name))) {
            violations.push({ param_id: `${at}.availability.vars`, code: "invalid_value", message: "env availability needs a non-empty array of env var names" });
          }
        } else if (kind === "probe") {
          const probe = availability as Record<string, unknown>;
          if (!Array.isArray(probe.argv) || probe.argv.length === 0 || probe.argv.some((arg) => typeof arg !== "string")) {
            violations.push({ param_id: `${at}.availability.argv`, code: "invalid_value", message: "probe availability needs an argv array of strings" });
          }
          if (!Array.isArray(probe.expectExitCodes) || probe.expectExitCodes.some((code) => typeof code !== "number" || !Number.isInteger(code))) {
            violations.push({ param_id: `${at}.availability.expectExitCodes`, code: "invalid_value", message: "expectExitCodes must be an array of integers" });
          }
        } else if (kind !== "always") {
          violations.push({ param_id: `${at}.availability.kind`, code: "invalid_enum", message: "availability.kind must be env, probe or always" });
        }
      }
      if (route.run !== undefined) {
        if (typeof route.run !== "object" || route.run === null || Array.isArray(route.run)) {
          violations.push({ param_id: `${at}.run`, code: "wrong_type", message: "run must be an object" });
        } else {
          const run = route.run as Record<string, unknown>;
          if (run.pipeline !== "neural-lab" && run.pipeline !== "sf3d-cpu") {
            violations.push({ param_id: `${at}.run.pipeline`, code: "invalid_enum", message: "pipeline must be neural-lab or sf3d-cpu" });
          }
          if (!Array.isArray(run.argvTemplate) || run.argvTemplate.some((arg) => typeof arg !== "string")) {
            violations.push({ param_id: `${at}.run.argvTemplate`, code: "wrong_type", message: "argvTemplate must be an array of strings" });
          }
          if (typeof run.timeoutMs !== "number" || !Number.isFinite(run.timeoutMs) || run.timeoutMs <= 0) {
            violations.push({ param_id: `${at}.run.timeoutMs`, code: "invalid_value", message: "timeoutMs must be positive" });
          }
        }
      }
      out.push(route as unknown as ImageRouteSpec);
    });
    if (seen.size !== input.length && violations.length === 0) {
      violations.push({ param_id: "imageRoutes", code: "duplicate", message: "route ids must be unique" });
    }
    if (violations.length > 0) {
      throw new ApiError("validation_failed", "imageRoutes is invalid", { violations });
    }
    return out;
  }

  summaryOf(adapter: StoredAdapter): ToolSummary {
    const manifest = adapter.manifest;
    const resolution = adapter.resolution;
    const capabilities = manifest.capabilities;
    const outputRoots = manifest.outputRoots.map((entry) => {
      const registered: StoredRoot | undefined = this.deps.roots
        .list()
        .find((root) => root.realpath === entry.path || root.path === entry.path);
      return {
        root_id: registered?.id ?? null,
        path: entry.path,
        writable: entry.writable,
        label: entry.label ?? null,
      };
    });
    return {
      id: manifest.id,
      display_name: manifest.displayName,
      state: adapter.state,
      enabled: adapter.enabled,
      builtin: adapter.builtin,
      placeholder: adapter.placeholder,
      summary: manifest.summary ?? null,
      binary: {
        configured: resolution?.configured ?? null,
        resolved_path: resolution?.resolvedPath ?? null,
        resolved_from: resolution?.resolvedFrom ?? null,
        version: adapter.lastHealth?.version ?? null,
        probed: (resolution?.probed ?? []).slice(0, 12),
      },
      health: {
        ok: adapter.lastHealth?.ok ?? false,
        checked_at: adapter.lastHealth?.checkedAt ?? null,
        duration_ms: adapter.lastHealth?.durationMs ?? null,
        detail: adapter.lastHealth?.message ?? null,
        version: adapter.lastHealth?.version ?? null,
      },
      capabilities:
        capabilities === null
          ? null
          : {
              kind: capabilities.kind,
              path: capabilities.kind === "file" ? capabilities.path : null,
              url: capabilities.kind === "url" ? capabilities.url : null,
              etag: adapter.capabilitiesEtag,
              schema_version: adapter.capabilitiesSchemaVersion,
            },
      output_roots: outputRoots,
      preview: [...manifest.preview],
      image_routes: this.deriveImageRoutes(manifest.imageRoutes),
      mcp: manifest.mcp === null ? null : { server_id: manifest.mcp.id, disabled: manifest.mcp.disabled },
      setup_states: adapter.setupStates.map((state) => ({
        id: state.id,
        ok: state.ok,
        severity: state.severity,
        message: state.message,
        remedy: state.remedy,
        docs_ref: state.docsRef ?? null,
      })),
      timeouts: { ...manifest.timeouts },
      env: { pass_through: [...manifest.env.passThrough] },
    };
  }

  summaries(): ToolSummary[] {
    return this.list().map((adapter) => this.summaryOf(adapter));
  }

  private async persist(): Promise<void> {
    const file: PersistedFile = {
      schema_version: 1,
      adapters: this.list().map((adapter) => ({
        manifest: adapter.manifest,
        enabled: adapter.enabled,
        lastHealth: adapter.lastHealth,
      })),
    };
    await writeJsonAtomic(this.deps.paths.adaptersFile, file);
  }
}

export { BLENDER_MCP_ID, GEOMESHY_ID };