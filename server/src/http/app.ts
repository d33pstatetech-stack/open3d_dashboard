/**
 * HTTP surface: every endpoint in the frozen inventory
 * (`shared/contract.ts` ENDPOINTS), with the error envelope, the Origin rule
 * and the SSE job stream (specs/01-architecture.md sections 5, 8 and 9).
 */
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { serveStatic } from "@hono/node-server/serve-static";
import { constants, existsSync, readFileSync, type Stats } from "node:fs";
import { access, mkdir, readFile, readdir, rm, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { timingSafeEqual } from "node:crypto";
import path from "node:path";

import type { CapabilitiesDocument, PermissionRule } from "../contract.js";
import { ApiError, errorResponse, requestIdHeader, toApiError } from "./errors.js";
import { newId } from "./ids.js";
import type { AdapterRegistry } from "../adapters/registry.js";
import type { StoredAdapter } from "../adapters/types.js";
import type { CapabilitiesStore } from "../capabilities/loader.js";
import type { RootsStore, StoredRoot } from "../files/roots.js";
import type { SettingsStore } from "../settings.js";
import { isProtectedPath, type ProtectedSet } from "../security/protected.js";
import { canonicalizePath, containsPath, resolveInRoot, validateEntryName, validateRelEntryNames } from "../security/paths.js";
import type { SessionTrust } from "../security/trust.js";
import type { JobRunner } from "../jobs/runner.js";
import { planJob } from "../jobs/plan.js";
import type { ServerEnv } from "../config/env.js";
import type { DataPaths } from "../config/data.js";
import type { Logger } from "../logging/logger.js";
import { listFiles, listTree, previewDescriptor, readTextFile, statEntry, type ListFilters } from "../features/files.js";
import { fetchImage, imageRoutes, imageStore, makeImageRef, requireImageMime, type ImageStore } from "../features/images.js";
import { McpRegistry, applyExport, prepareExport, recordExportState, type RegistryState } from "../features/mcp.js";
import { DEFAULT_SYSTEM1_CONFIG, heuristicDecision, providerFor, suggestParams, type System1Config } from "../features/system1.js";
import { isSecretName, llmStore, type LlmSettings } from "../features/llm.js";
import { asRecord, asBoolean, asNumber, asString } from "../util/objects.js";
import { PipelineService, STAGE_DEFS, type StageId } from "../pipeline/service.js";
import { TOOL_REGISTRY, bm25Shortlist, routeJob, type JobConstraints, type Phase } from "../pipeline/registry.js";
import { DecisionLayer, PROVIDERS, type DecisionRecord, type ProviderId } from "../pipeline/decision.js";
import { SECRET_CATALOG, SECRET_CATALOG_NAMES, catalogEntry, maskSecret } from "../secrets-catalog.js";
import { resolveBundle, scanSkills } from "../pipeline/skills.js";
import { QA_QUESTIONS, opencodeAdapter, planBatch, validateManifest } from "../pipeline/manifest.js";
import { MAX_ABS, evalSdf, generateWgsl, groundHeight, validateSdfGraph, worldWorkflowPlan, type Vec3 } from "../pipeline/world.js";
import { AI_MODELS, AiWorkers, BLENDER_PRESETS, PolyhavenClient, REGISTRY_ENTRIES,
  actionsStatus, detectBlender, downloadResult, duplicateSkills, mapsynthScanName,
  registryExportPreview, runFileAction } from "../ecosystem.js";
import { getTechStack } from "../features/tech-stack.js";

export interface AppDeps {
  env: ServerEnv;
  paths: DataPaths;
  logger: Logger;
  registry: AdapterRegistry;
  capabilities: CapabilitiesStore;
  roots: RootsStore;
  settings: SettingsStore;
  protectedSet: ProtectedSet;
  trust: SessionTrust;
  runner: JobRunner;
  images: ImageStore;
  mcp: McpRegistry;
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function createApp(deps: AppDeps): Hono<{ Variables: { requestId: string } }> {
  const app = new Hono<{ Variables: { requestId: string } }>();
  const envLlmDefaults: Partial<LlmSettings> = {
    provider: (deps.env.llm.provider as LlmSettings["provider"]) ?? "none",
    base_url: deps.env.llm.baseUrl,
    model: deps.env.llm.model,
    timeout_ms: deps.env.llm.timeoutMs,
  };
  const llm = llmStore(
    deps.paths.llmConfigFile,
    (name) => readSecret(deps.paths.secrets, name),
    envLlmDefaults,
  );
  const system1 = { ...DEFAULT_SYSTEM1_CONFIG };
  const llmConfig = async () => {
    const settings = await llm.read();
    const envKey = Boolean(deps.env.llm.apiKey);
    const fileKey = Boolean(settings.key_name ? readSecret(deps.paths.secrets, settings.key_name) : readSecret(deps.paths.secrets, "LLM_API_KEY"));
    const source: "env" | "secret-file" | "none" = envKey ? "env" : fileKey ? "secret-file" : "none";
    return llm.public(settings, envKey || fileKey, source);
  };

  app.use("*", async (c, next) => {
    const requestId = newId("req");
    c.set("requestId", requestId);
    await next();
    c.header("X-Request-Id", requestId);
  });

  app.use("*", async (c, next) => {
    // H2: Host allowlist on every request (DNS-rebinding defense).
    const hostHeader = (c.req.header("host") ?? "").toLowerCase();
    const allowedHosts = new Set([
      `127.0.0.1:${deps.env.port}`, `localhost:${deps.env.port}`, `[::1]:${deps.env.port}`,
      `${deps.env.host}:${deps.env.port}`.toLowerCase(),
    ]);
    if (process.env.CONTROL_PLANE_DEV === "1") { allowedHosts.add("localhost:5173"); allowedHosts.add("127.0.0.1:5173"); }
    if (hostHeader && !allowedHosts.has(hostHeader)) {
      throw new ApiError("bad_request", "foreign Host header", { reason: "host" });
    }
    const clen = Number(c.req.header("content-length") ?? 0);
    // world/plan is pure JSON computation, not an upload: it stays on
    // the small json body cap even though other /api/pipeline/ paths
    // (reference uploads) get the upload cap.
    const isUploadPath = c.req.path === "/api/files/upload" || c.req.path === "/api/images/upload"
      || (c.req.path.startsWith("/api/pipeline/") && c.req.path !== "/api/pipeline/world/plan");
    if (Number.isFinite(clen) && clen > (isUploadPath ? deps.env.uploadMaxBytes : deps.env.jsonMaxBytes)) {
      throw new ApiError("payload_too_large", "request body too large");
    }
    if (MUTATING.has(c.req.method)) {
      const origin = c.req.header("origin");
      const allowed = new Set([
        `http://${deps.env.host}:${deps.env.port}`,
        `http://127.0.0.1:${deps.env.port}`,
        `http://localhost:${deps.env.port}`,
      ]);
      if (deps.env.host === "127.0.0.1" && process.env.CONTROL_PLANE_DEV === "1") {
        allowed.add("http://localhost:5173");
        allowed.add("http://127.0.0.1:5173");
      }
      if (!origin || !allowed.has(origin)) {
        throw new ApiError("bad_request", "missing or foreign Origin header", { reason: "origin" });
      }
      const contentType = (c.req.header("content-type") ?? "").toLowerCase();
      const isUpload = c.req.path === "/api/files/upload" || c.req.path === "/api/images/upload" || /^\/api\/pipeline\/assets\/[^/]+\/reference$/.test(c.req.path);
      if (isUpload) {
        if (!contentType.includes("multipart/form-data")) {
          throw new ApiError("unsupported_media_type", "uploads must use multipart/form-data");
        }
      } else if (c.req.method !== "DELETE") {
        if (!contentType.includes("application/json")) {
          throw new ApiError("unsupported_media_type", "mutating requests must use application/json");
        }
      } else if (contentType && !contentType.includes("application/json")) {
        throw new ApiError("unsupported_media_type", "mutating requests must use application/json");
      }
    }
    if (deps.env.token && c.req.path.startsWith("/api/")) {
      const header = c.req.header("authorization") ?? "";
      const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
      const a = Buffer.from(provided); const b = Buffer.from(deps.env.token);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new ApiError("bad_request", "missing or invalid token", { reason: "auth" });
      }
    }
    await next();
  });

  app.onError((err, c) => {
    const requestId = (c.get("requestId") as string | undefined) ?? newId("req");
    const api = toApiError(err);
    if (api.status >= 500) deps.logger.error("request failed", { code: api.code, reason: api.message });
    return errorResponse(api, requestId);
  });

  app.notFound((c) => errorResponse(new ApiError("not_found", "no such route", { path: c.req.path }), c.get("requestId") as string));

  // ---------------------------------------------------------------- meta
  app.get("/api/health", (c) =>
    c.json({ status: "ok", version: "0.1.0", uptime_s: Math.round(process.uptime()) }));

  app.get("/api/meta", (c) =>
    c.json({
      name: "3d-control-plane",
      version: "0.1.0",
      host: deps.env.host,
      port: deps.env.port,
      data_dir: deps.env.dataDir,
      capabilities_path: deps.env.capabilitiesPath,
      tools: deps.registry.summaries().map((s) => ({ id: s.id, state: s.state, enabled: s.enabled })),
      limits: {
        upload_max_bytes: deps.env.uploadMaxBytes,
        json_max_bytes: deps.env.jsonMaxBytes,
        text_max_bytes: deps.env.textMaxBytes,
        image_max_bytes: deps.env.imageMaxBytes,
        max_jobs: deps.env.maxJobs,
      },
    }));

  app.get("/api/diagnostics", async (c) => {
    const adapters = deps.registry.summaries();
    return c.json({
      items: adapters,
      roots: await Promise.all(deps.roots.list().map((r) => deps.roots.toApi(r))),
      env: {
        geomeshy_bin: deps.env.geomeshyBin,
        geomeshy_repo: deps.env.geomeshyRepo,
        llm_provider: (await llm.read()).provider,
        system1_provider: system1.provider,
      },
      checks: adapters.flatMap((a) => (a.setup_states ?? []).map((s) => ({ tool_id: a.id, ...s }))),
    });
  });

  app.post("/api/diagnostics/run", async (c) => {
    await deps.registry.reconcile({ probeHealth: true });
    return c.json({ items: deps.registry.summaries() });
  });

  // --------------------------------------------------------------- tools
  app.get("/api/tools", (c) => c.json({ items: deps.registry.summaries(), next_cursor: null }));

  app.get("/api/tools/:toolId", (c) => {
    const adapter = deps.registry.require(c.req.param("toolId"));
    return c.json(deps.registry.summaryOf(adapter));
  });

  app.post("/api/tools", async (c) => {
    const adapter = await deps.registry.add(await c.req.json().catch(() => ({})));
    return c.json(deps.registry.summaryOf(adapter), 201);
  });

  app.patch("/api/tools/:toolId", async (c) => {
    const adapter = await deps.registry.patch(c.req.param("toolId"), await c.req.json().catch(() => ({})));
    return c.json(deps.registry.summaryOf(adapter));
  });

  app.delete("/api/tools/:toolId", async (c) => {
    await deps.registry.remove(c.req.param("toolId"));
    return c.json({ ok: true });
  });

  app.post("/api/tools/:toolId/health", async (c) => {
    const result = await deps.registry.probeHealth(c.req.param("toolId"));
    return c.json(result);
  });

  app.get("/api/tools/:toolId/capabilities", async (c) => {
    const adapter = deps.registry.require(c.req.param("toolId"));
    const provider = deps.registry.provider(adapter.manifest.id);
    if (!provider) throw new ApiError("invalid_capabilities", `no capabilities for ${adapter.manifest.id}`);
    const response = await provider.buildResponse({
      sectionsParam: c.req.query("sections") ?? null,
      commandParam: c.req.query("command") ?? null,
      acceptEncoding: c.req.header("accept-encoding") ?? null,
      ifNoneMatch: c.req.header("if-none-match") ?? null,
    });
    for (const [key, value] of Object.entries(response.headers)) c.header(key, value);
    return c.body(response.body as unknown as ArrayBuffer, response.status as 200);
  });

  // ---------------------------------------------------------------- jobs
  app.post("/api/tools/:toolId/argv-preview", async (c) => {
    // Preview is planning only (no spawn); job creation is the gated path.
    const adapter = deps.registry.require(c.req.param("toolId"));
    const plan = await planJob(await c.req.json().catch(() => ({})), await planContext(deps, adapter, true));
    return c.json({
      argv: plan.argv,
      display: plan.display,
      cwd: plan.cwd,
      out: plan.out,
      out_was_defaulted: plan.outWasDefaulted,
      warnings: plan.warnings,
      requires_untrusted_confirmation: plan.requiresUntrustedConfirmation,
      untrusted: plan.untrusted,
      binary_resolved: plan.binaryResolved,
    });
  });

  app.post("/api/tools/:toolId/jobs", async (c) => {
    const adapter = deps.registry.assertUsable(c.req.param("toolId"));
    const body = await c.req.json().catch(() => ({}));
    const plan = await planJob(body, await planContext(deps, adapter, false));
    if (plan.requiresUntrustedConfirmation && (asBoolean(asRecord(body)?.confirm_untrusted) ?? false) !== true) {
      throw new ApiError("untrusted_script_confirmation_required", "this script is untrusted and needs confirmation", {
        untrusted: plan.untrusted,
      });
    }
    const job = await deps.runner.start(plan, adapter.manifest.id);
    return c.json(job, 201);
  });

  app.get("/api/jobs", (c) => c.json({ items: deps.runner.list(), next_cursor: null }));

  app.get("/api/jobs/:jobId", (c) => c.json(deps.runner.get(c.req.param("jobId"))));

  app.get("/api/jobs/:jobId/events", (c) => {
    const jobId = c.req.param("jobId");
    const job = deps.runner.get(jobId);
    const after = Number(c.req.query("after_seq") ?? 0);
    return streamSSE(c, async (stream) => {
      let lastSeq = after;
      const write = async (event: string, data: unknown): Promise<void> => {
        await stream.writeSSE({ event, data: JSON.stringify(data) });
      };
      await write("snapshot", job);
      for (const line of await deps.runner.log(jobId, after)) {
        lastSeq = line.seq;
        await write(line.stream, line);
      }
      const unsubscribe = deps.runner.subscribe(jobId, (e) => {
        void write(e.event, e.data);
      });
      const ping = setInterval(() => void write("ping", { t: Date.now() }), 15_000);
      try {
        while (true) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          const current = deps.runner.internal(jobId);
          if (!current) break;
          if (["succeeded", "failed", "cancelled", "timed_out", "interrupted"].includes(current.state)) {
            await write("done", { state: current.state });
            break;
          }
        }
      } finally {
        clearInterval(ping);
        unsubscribe();
      }
    });
  });

  app.get("/api/jobs/:jobId/log", async (c) => {
    const after = Number(c.req.query("after_seq") ?? 0);
    return c.json({ items: await deps.runner.log(c.req.param("jobId"), after), next_cursor: null });
  });

  app.post("/api/jobs/:jobId/cancel", (c) => c.json(deps.runner.cancel(c.req.param("jobId"))));

  app.delete("/api/jobs/:jobId", async (c) => {
    await deps.runner.delete(c.req.param("jobId"));
    return c.body(null, 204);
  });

  app.get("/api/jobs/:jobId/artifacts", (c) =>
    c.json({ items: deps.runner.artifacts(c.req.param("jobId")), next_cursor: null }));

  // --------------------------------------------------------------- files
  app.get("/api/files/roots", async (c) =>
    c.json({ items: await Promise.all(deps.roots.list().map((r) => deps.roots.toApi(r))), next_cursor: null }));

  app.post("/api/files/roots", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const root = await deps.roots.add({
      path: asString(body?.path) ?? "",
      label: asString(body?.label) ?? undefined,
      tool_id: asString(body?.tool_id) ?? null,
      writable: asBoolean(body?.writable) ?? false,
    });
    return c.json(await deps.roots.toApi(root), 201);
  });

  app.patch("/api/files/roots/:rootId", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const root = await deps.roots.patch(c.req.param("rootId"), {
      label: asString(body?.label) ?? undefined,
      writable: asBoolean(body?.writable) ?? undefined,
    });
    return c.json(await deps.roots.toApi(root));
  });

  app.delete("/api/files/roots/:rootId", async (c) => {
    await deps.roots.remove(c.req.param("rootId"));
    return c.json({ ok: true });
  });

  app.get("/api/files", async (c) => {
    const filters: ListFilters = {
      root_id: c.req.query("root_id") ?? null,
      tool_id: c.req.query("tool_id") ?? null,
      ext: c.req.query("ext") ?? null,
      since: c.req.query("since") ?? null,
      until: c.req.query("until") ?? null,
      search: c.req.query("q") ?? c.req.query("search") ?? null,
      kind: c.req.query("kind") ?? null,
      path: c.req.query("path") ?? null,
      type: c.req.query("type") ?? null,
      limit: Number(c.req.query("limit") ?? 500),
    };
    const items = await listFiles({ roots: deps.roots, protectedSet: deps.protectedSet }, filters);
    return c.json({ items, next_cursor: null });
  });

  app.get("/api/files/tree", async (c) => {
    const root = deps.roots.require(c.req.query("root_id") ?? "");
    const rel = c.req.query("path") ?? "";
    const depth = Number(c.req.query("depth") ?? 1);
    const children = await listTree({ roots: deps.roots, protectedSet: deps.protectedSet }, root, rel, Number.isFinite(depth) ? depth : 1);
    return c.json({ root_id: root.id, path: rel, children, next_cursor: null, items: children });
  });

  app.get("/api/files/stat", async (c) => {
    const root = deps.roots.require(c.req.query("root_id") ?? "");
    const entry = await statEntry({ roots: deps.roots, protectedSet: deps.protectedSet }, root, c.req.query("rel") ?? "");
    return c.json(entry);
  });

  app.get("/api/files/preview", async (c) => {
    const root = deps.roots.require(c.req.query("root_id") ?? "");
    const descriptor = await previewDescriptor({
      root,
      rel: c.req.query("rel") ?? "",
      roots: deps.roots,
      protectedSet: deps.protectedSet,
      baseUrl: `http://${deps.env.host}:${deps.env.port}`,
    });
    return c.json(descriptor);
  });

  app.get("/api/files/raw", async (c) => {
    const root = deps.roots.require(c.req.query("root_id") ?? "");
    const rel = c.req.query("rel") ?? "";
    const descriptor = await previewDescriptor({
      root,
      rel,
      roots: deps.roots,
      protectedSet: deps.protectedSet,
      baseUrl: `http://${deps.env.host}:${deps.env.port}`,
    });
    const bytes = await readFile(descriptor.path);
    const isDocument = c.req.header("sec-fetch-dest") === "document";
    const inline = descriptor.kind === "html" ? false : ["image", "gif", "json", "mesh"].includes(descriptor.kind);
    c.header("Content-Type", descriptor.mime);
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Cache-Control", "no-store");
    if (descriptor.kind === "html") {
      c.header("Content-Security-Policy", "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'");
    }
    if (!inline || isDocument) c.header("Content-Disposition", contentDisposition("attachment", path.basename(descriptor.path)));
    return c.body(bytes as unknown as ArrayBuffer);
  });

  app.get("/api/files/text", async (c) => {
    const root = deps.roots.require(c.req.query("root_id") ?? "");
    const rel = c.req.query("rel") ?? "";
    const descriptor = await previewDescriptor({
      root,
      rel,
      roots: deps.roots,
      protectedSet: deps.protectedSet,
      baseUrl: `http://${deps.env.host}:${deps.env.port}`,
    });
    const text = await readTextFile(descriptor.path, deps.env.textMaxBytes);
    return c.json({ path: descriptor.path, rel: descriptor.rel, text, kind: descriptor.kind });
  });

  app.post("/api/files/write", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const root = deps.roots.require(asString(body?.root_id) ?? "");
    const rel = asString(body?.rel) ?? "";
    const content = asString(body?.content) ?? "";
    if (Buffer.byteLength(content, "utf8") > deps.env.textMaxBytes) {
      throw new ApiError("payload_too_large", `text content larger than ${deps.env.textMaxBytes} bytes`);
    }
    const nameProblem = validateRelEntryNames(rel);
    if (nameProblem) throw new ApiError("bad_request", `invalid rel: ${nameProblem}`, { rel });
    const overwrite = asBoolean(body?.overwrite) === true;
    const confirmOverwrite = asBoolean(body?.confirm_overwrite) === true;
    const resolved = await resolveForWrite(deps, root, rel);
    const existing = await statOrNull(resolved.path);
    if (existing !== null && (!overwrite || !confirmOverwrite)) {
      throw new ApiError("conflict", "the file already exists; set overwrite:true and confirm_overwrite:true to replace it", {
        reason: "confirm_overwrite_required",
        root_id: root.id,
        rel: resolved.rel,
        overwrite_requested: overwrite,
      });
    }
    await mkdir(path.dirname(resolved.path), { recursive: true });
    await writeFile(resolved.path, content, "utf8");
    const entry = await statEntry({ roots: deps.roots, protectedSet: deps.protectedSet }, root, resolved.rel);
    return c.json(entry, 201);
  });

  app.post("/api/files/mkdir", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const root = deps.roots.require(asString(body?.root_id) ?? "");
    const rel = asString(body?.rel) ?? "";
    const nameProblem = validateRelEntryNames(rel);
    if (nameProblem) throw new ApiError("bad_request", `invalid rel: ${nameProblem}`, { rel });
    const target = await resolveForWrite(deps, root, rel);
    await mkdir(target.path, { recursive: true });
    return c.json({ root_id: root.id, rel: target.rel, path: target.path }, 201);
  });

  app.post("/api/files/upload", async (c) => {
    const form = await c.req.parseBody().catch(() => null);
    const fields = form && typeof form === "object" ? (form as Record<string, unknown>) : {};
    const file = fields.file;
    if (!(file instanceof File)) throw new ApiError("bad_request", "a file part named `file` is required");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > deps.env.uploadMaxBytes) throw new ApiError("payload_too_large", "upload too large");
    const root = deps.roots.require(asString(fields.root_id) ?? c.req.query("root_id") ?? "");
    const rawName = file.name;
    const nameProblem = validateEntryName(rawName);
    if (nameProblem) throw new ApiError("bad_request", `invalid file name: ${nameProblem}`, { name: rawName });
    const relDirRaw = asString(fields.rel_dir) ?? c.req.query("rel_dir") ?? c.req.query("rel") ?? "";
    const relDirProblem = relDirRaw === "" ? null : validateRelEntryNames(relDirRaw);
    if (relDirProblem !== null) throw new ApiError("bad_request", `invalid rel_dir: ${relDirProblem}`, { rel_dir: relDirRaw });
    const rel = relDirRaw === "" ? rawName : `${relDirRaw.replace(/\\/g, "/").replace(/\/+$/, "")}/${rawName}`;
    const overwriteRaw = fields.overwrite ?? c.req.query("overwrite");
    const overwrite = overwriteRaw === true || overwriteRaw === "true" || overwriteRaw === "1" || overwriteRaw === "on";
    const resolved = await resolveForWrite(deps, root, rel);
    const existing = await statOrNull(resolved.path);
    if (existing !== null && !overwrite) {
      throw new ApiError("conflict", "the file already exists; set overwrite true to replace it", {
        reason: "confirm_overwrite_required",
        root_id: root.id,
        rel: resolved.rel,
      });
    }
    await mkdir(path.dirname(resolved.path), { recursive: true });
    await writeFile(resolved.path, Buffer.from(bytes));
    const entry = await statEntry({ roots: deps.roots, protectedSet: deps.protectedSet }, root, resolved.rel);
    return c.json(entry, 201);
  });

  app.delete("/api/files/entry", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const root = deps.roots.require(asString(body?.root_id) ?? c.req.query("root_id") ?? "");
    const rel = asString(body?.rel) ?? c.req.query("rel") ?? "";
    const recursive = asBoolean(body?.recursive) === true || c.req.query("recursive") === "true";
    const nameProblem = validateRelEntryNames(rel);
    if (nameProblem) throw new ApiError("bad_request", `invalid rel: ${nameProblem}`, { rel });
    const { resolveInRoot } = await import("../security/paths.js");
    const target = await resolveInRoot(deps.roots.toRef(root), rel, {
      mode: "write",
      protectedSet: deps.protectedSet,
      mustExist: true,
    });
    if (target.isDir) {
      const children = await readdir(target.path).catch(() => []);
      if (children.length > 0 && !recursive) {
        throw new ApiError("conflict", "the directory is not empty; pass recursive=true to delete it", {
          reason: "recursive_required",
          root_id: root.id,
          rel: target.rel,
        });
      }
      if (recursive) await rm(target.path, { recursive: true, force: true });
      else await rm(target.path, { recursive: false });
    } else {
      await unlink(target.path);
    }
    return c.body(null, 204);
  });

  // -------------------------------------------------------------- images
  app.get("/api/images/routes", (c) => {
    const toolId = c.req.query("tool_id");
    let items = imageRoutes({ neuralLabPython: deps.env.neuralLabPython, sf3dPython: deps.env.sf3dPython });
    if (toolId) {
      const adapter = deps.registry.require(toolId);
      items = toolId === "geomeshy" ? items : deps.registry.summaryOf(adapter).image_routes;
    }
    return c.json({ items, next_cursor: null });
  });

  app.post("/api/images/upload", async (c) => {
    const form = await c.req.parseBody().catch(() => null);
    const file = form && typeof form === "object" ? (form as Record<string, unknown>).file : null;
    if (!(file instanceof File)) throw new ApiError("bad_request", "a file part named `file` is required");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > deps.env.imageUploadMaxBytes) throw new ApiError("payload_too_large", "image too large");
    const ref = makeImageRef({ name: file.name, bytes, contentType: file.type || "application/octet-stream" }, "upload", newId("img"));
    const stored = { ...ref, path: deps.images.pathFor(ref) };
    await deps.images.write(stored, bytes);
    await deps.images.add(stored);
    return c.json(stored, 201);
  });

  app.post("/api/images/fetch", async (c) => {
    if (!deps.env.imageFetchEnabled || !deps.settings.feature("image_fetch")) {
      throw new ApiError("bad_request", "image fetching is disabled", { reason: "image_fetch_disabled" }, 403);
    }
    const body = asRecord(await c.req.json().catch(() => ({})));
    const url = asString(body?.url) ?? "";
    const uploaded = await fetchImage(url, { timeoutMs: 10_000, maxBytes: deps.env.imageMaxBytes });
    const ref = makeImageRef(uploaded, "fetch", newId("img"), url);
    const stored = { ...ref, path: deps.images.pathFor(ref) };
    await deps.images.write(stored, uploaded.bytes);
    await deps.images.add(stored);
    return c.json(stored, 201);
  });

  app.get("/api/images/:imageId", async (c) => {
    const ref = await deps.images.get(c.req.param("imageId"));
    if (!ref) throw new ApiError("not_found", "no such image");
    return c.json(ref);
  });

  app.get("/api/images/:imageId/raw", async (c) => {
    const ref = await deps.images.get(c.req.param("imageId"));
    if (!ref) throw new ApiError("not_found", "no such image");
    const bytes = await readFile(deps.images.pathFor(ref));
    c.header("Content-Type", requireImageMime(bytes, ref.content_type));
    c.header("Content-Security-Policy", "sandbox; default-src 'none'");
    c.header("X-Content-Type-Options", "nosniff");
    return c.body(bytes as unknown as ArrayBuffer);
  });

  app.delete("/api/images/:imageId", async (c) => {
    const removed = await deps.images.remove(c.req.param("imageId"));
    if (!removed) throw new ApiError("not_found", "no such image");
    return c.json({ ok: true });
  });

  app.post("/api/images/routes/A/run", async (c) => {
    const routes = imageRoutes({ neuralLabPython: deps.env.neuralLabPython, sf3dPython: deps.env.sf3dPython });
    const route = routes.find((r) => r.id === "A");
    if (!route?.available) {
      throw new ApiError("tool_disabled", "image route A is disabled", { reason: route?.reason ?? "unavailable" });
    }
    throw new ApiError("untrusted_script_confirmation_required", "route A runs an external Python pipeline", {
      remedy: "confirm_untrusted is required and the argv template is still unverified",
    });
  });

  // ----------------------------------------------------------------- llm
  app.get("/api/llm/config", async (c) => c.json(await llmConfig()));

  app.put("/api/llm/config", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    if (!body) throw new ApiError("bad_request", "body must be an object");
    const patch: Record<string, unknown> = { ...body };
    const apiKey = asString(body.api_key);
    if (apiKey !== null && apiKey !== "") {
      if (apiKey.length > 8192 || apiKey.includes("\u0000")) {
        throw new ApiError("validation_failed", "api_key is invalid");
      }
      await mkdir(deps.paths.secrets, { recursive: true });
      await writeFile(path.join(deps.paths.secrets, "LLM_API_KEY"), apiKey, { encoding: "utf8", mode: 0o600 });
      patch.key_name = "LLM_API_KEY";
    }
    delete patch.api_key;
    await llm.write(patch);
    return c.json(await llmConfig());
  });

  const llmNotImplemented = () =>
    new ApiError("tool_disabled", "LLM provider calls are not implemented in this build", {
      reason: "not_implemented",
      remedy: "No outbound LLM request is made. Use deterministic model templates or run GeoMeshy directly.",
    });

  // No provider HTTP client exists in this build. These routes deliberately answer
  // `409 tool_disabled` with reason `not_implemented` regardless of configuration so
  // clients never mistake a stored provider/key for a working integration.
  app.post("/api/llm/draft", () => {
    throw llmNotImplemented();
  });

  app.post("/api/llm/critique", () => {
    throw llmNotImplemented();
  });

  app.post("/api/llm/diagnose", () => {
    throw llmNotImplemented();
  });

  app.post("/api/llm/sessions", () => {
    throw llmNotImplemented();
  });

  app.get("/api/llm/sessions/:sessionId", () => {
    throw llmNotImplemented();
  });

  app.get("/api/llm/sessions/:sessionId/events", () => {
    throw llmNotImplemented();
  });

  app.post("/api/llm/sessions/:sessionId/cancel", () => {
    throw llmNotImplemented();
  });

  app.delete("/api/llm/sessions/:sessionId", () => {
    throw llmNotImplemented();
  });

  // ------------------------------------------------------------- system1
  const system1Public = () => {
    const hasEnvKey = Boolean(deps.env.system1.apiKey);
    const hasFileKey = Boolean(readSecret(deps.paths.secrets, "SYSTEM1_API_KEY"));
    const keyPresent = hasEnvKey || hasFileKey;
    const keySource = hasEnvKey ? "env" : hasFileKey ? "secret-file" : "none";
    const configured =
      system1.provider === "heuristic" ||
      (Boolean(system1.base_url) && Boolean(system1.model) && keyPresent);
    return {
      provider: system1.provider,
      model: system1.model,
      base_url: system1.base_url,
      timeout_ms: system1.timeout_ms,
      configured,
      has_key: keyPresent,
      key_present: keyPresent,
      api_key_configured: keyPresent,
      key_source: keySource,
      fallback: "heuristic",
      fallback_enabled: true,
    };
  };

  app.get("/api/system1/config", (c) => c.json(system1Public()));

  app.put("/api/system1/config", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    if (!body) throw new ApiError("bad_request", "body must be an object");
    const provider = asString(body.provider);
    if (provider) {
      if (!["heuristic", "typesafe-jev", "span-02", "cloudflare-clef", "gemini-decision-2", "local-encoder"].includes(provider)) {
        throw new ApiError("validation_failed", `unknown provider ${provider}`);
      }
      system1.provider = provider as System1Config["provider"];
    }
    const baseUrl = asString(body.base_url);
    if (baseUrl !== null) system1.base_url = baseUrl;
    const model = asString(body.model);
    if (model !== null) system1.model = model;
    const timeout = typeof body.timeout_ms === "number" && Number.isFinite(body.timeout_ms) ? body.timeout_ms : null;
    if (timeout !== null) system1.timeout_ms = Math.min(60_000, Math.max(100, Math.trunc(timeout)));
    const apiKey = asString(body.api_key);
    if (apiKey !== null && apiKey !== "") {
      if (apiKey.length > 8192 || apiKey.includes("\u0000")) {
        throw new ApiError("validation_failed", "api_key is invalid");
      }
      await mkdir(deps.paths.secrets, { recursive: true });
      await writeFile(path.join(deps.paths.secrets, "SYSTEM1_API_KEY"), apiKey, { encoding: "utf8", mode: 0o600 });
    }
    system1.api_key_configured = Boolean(readSecret(deps.paths.secrets, "SYSTEM1_API_KEY"));
    return c.json(system1Public());
  });

  app.post("/api/system1/decide", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const started = Date.now();
    const input = {
      intent: asString(body?.intent) ?? asString(body?.question) ?? "",
      complexity: asNumber(body?.complexity) ?? undefined,
      style: asString(body?.style) ?? undefined,
      params: (asRecord(body?.params) ?? {}) as Record<string, unknown>,
    };
    const decision = await providerFor(system1).decide(input);
    const kind = asString(body?.kind);
    if (kind === "choice" || kind === "score" || kind === "yesno") {
      // SystemOneResponse projection (specs/01 section 8.7). The legacy System1Decision stays
      // available for callers that omit `kind`.
      const optionId = decision.choices.find((choice) => Math.abs(choice.score - decision.score) < 1e-9)?.id ?? decision.choices[0]?.id ?? "";
      const yes = Math.min(1, Math.max(0, decision.probability));
      const results: Array<Record<string, unknown>> = [];
      if (kind === "choice") {
        results.push(
          { type: "choice", choice: { option_id: optionId, confidence: decision.confidence } },
          { type: "score", score: { value: decision.score, scale: { min: 0, max: 1 } } },
        );
      } else if (kind === "score") {
        results.push({ type: "score", score: { value: decision.score, scale: { min: 0, max: 1 } } });
      } else {
        results.push({ type: "yesno", probability: { yes, no: Math.round((1 - yes) * 1e6) / 1e6 } });
      }
      return c.json({
        provider: decision.provider,
        model: "deterministic-v1",
        fallback_used: decision.provider !== system1.provider,
        latency_ms: Date.now() - started,
        results,
        reason: decision.reason,
        warnings: [],
      });
    }
    return c.json(decision);
  });

  app.post("/api/system1/suggest-params", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const input = {
      intent: asString(body?.intent) ?? "",
      complexity: asNumber(body?.complexity) ?? undefined,
      style: asString(body?.style) ?? undefined,
      params: (asRecord(body?.params) ?? asRecord(body?.current) ?? {}) as Record<string, unknown>,
    };
    const decision = await providerFor(system1).decide(input);
    const suggestions = suggestParams(input, decision);
    return c.json({
      suggestions,
      rejected: [],
      provider: decision.provider,
      fallback_used: decision.provider !== system1.provider,
      items: suggestions,
      decision,
    });
  });

  // ----------------------------------------------------------------- mcp
  app.get("/api/mcp/servers", async (c) => {
    const state = await deps.mcp.read();
    return c.json({ items: state.servers, next_cursor: null });
  });

  app.post("/api/mcp/servers", async (c) => {
    const entry = await deps.mcp.upsertServer(await c.req.json().catch(() => ({})));
    return c.json(entry, 201);
  });

  app.patch("/api/mcp/servers/:serverId", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const existing = (await deps.mcp.read()).servers.find((s) => s.name === c.req.param("serverId"));
    if (!existing) throw new ApiError("not_found", "no such MCP server");
    const merged = { ...existing, ...(body ?? {}), name: existing.name, type: asString(body?.type) ?? existing.type };
    const entry = await deps.mcp.upsertServer(merged);
    return c.json(entry);
  });

  app.delete("/api/mcp/servers/:serverId", async (c) => {
    await deps.mcp.removeServer(c.req.param("serverId"));
    return c.json({ ok: true });
  });

  app.post("/api/mcp/servers/:serverId/test", async (c) => {
    const state = await deps.mcp.read();
    const server = state.servers.find((s) => s.name === c.req.param("serverId"));
    if (!server) throw new ApiError("not_found", "no such MCP server");
    if (server.type !== "local" || !server.command) {
      throw new ApiError("tool_disabled", "only local servers can be tested from this machine", { reason: "remote" });
    }
    return c.json({ ok: false, detail: "the test needs a local server process; see the MCP panel for the manual command" });
  });

  app.get("/api/mcp/skills", async (c) => {
    const state = await deps.mcp.read();
    return c.json({ items: state.skills, next_cursor: null });
  });

  app.post("/api/mcp/skills", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const skill = {
      skill_id: newId("skl"),
      name: asString(body?.name) ?? "skill",
      description: asString(body?.description) ?? "",
      location: asString(body?.location) ?? "",
      source: (asString(body?.source) === "url" ? "url" : "path") as "path" | "url",
      tags: Array.isArray(body?.tags) ? (body.tags as string[]) : [],
      enabled: asBoolean(body?.enabled) ?? true,
    };
    const state = await deps.mcp.read();
    state.skills.push(skill);
    await deps.mcp.write(state);
    return c.json(skill, 201);
  });

  app.patch("/api/mcp/skills/:skillId", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const state = await deps.mcp.read();
    const skill = state.skills.find((s) => s.skill_id === c.req.param("skillId"));
    if (!skill) throw new ApiError("not_found", "no such skill");
    const enabled = asBoolean(body?.enabled) ?? undefined;
    if (enabled !== undefined) skill.enabled = enabled;
    await deps.mcp.write(state);
    return c.json(skill);
  });

  app.delete("/api/mcp/skills/:skillId", async (c) => {
    const state = await deps.mcp.read();
    state.skills = state.skills.filter((s) => s.skill_id !== c.req.param("skillId"));
    await deps.mcp.write(state);
    return c.json({ ok: true });
  });

  app.get("/api/mcp/tools", async (c) => {
    const state = await deps.mcp.read();
    return c.json({ items: state.tools, next_cursor: null });
  });

  app.post("/api/mcp/tools", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const entry = {
      tool_entry_id: newId("tle"),
      name: asString(body?.name) ?? "tool",
      description: asString(body?.description) ?? "",
      kind: asString(body?.kind) ?? "mcp",
      action: asString(body?.action) ?? "",
      resource_pattern: asString(body?.resource_pattern) ?? "*",
      enabled: asBoolean(body?.enabled) ?? true,
    };
    const state = await deps.mcp.read();
    state.tools.push(entry);
    await deps.mcp.write(state);
    return c.json(entry, 201);
  });

  app.patch("/api/mcp/tools/:toolEntryId", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const state = await deps.mcp.read();
    const entry = state.tools.find((t) => t.tool_entry_id === c.req.param("toolEntryId"));
    if (!entry) throw new ApiError("not_found", "no such tool entry");
    const enabled = asBoolean(body?.enabled) ?? undefined;
    if (enabled !== undefined) entry.enabled = enabled;
    await deps.mcp.write(state);
    return c.json(entry);
  });

  app.delete("/api/mcp/tools/:toolEntryId", async (c) => {
    const state = await deps.mcp.read();
    state.tools = state.tools.filter((t) => t.tool_entry_id !== c.req.param("toolEntryId"));
    await deps.mcp.write(state);
    return c.json({ ok: true });
  });

  app.get("/api/mcp/permissions", async (c) => {
    const state = await deps.mcp.read();
    return c.json({ items: state.permissions, next_cursor: null });
  });

  app.put("/api/mcp/permissions", async (c) => {
    const body = await c.req.json().catch(() => []);
    const rules = await deps.mcp.setPermissions(body);
    return c.json({ items: rules, next_cursor: null });
  });

  app.post("/api/mcp/permissions/validate", async (c) => {
    const body = await c.req.json().catch(() => null);
    if (!Array.isArray(body)) return c.json({ ok: false, code: "bad_request", message: "permissions must be an array" }, 400);
    try {
      const rules = deps.mcp.validatePermissions(body);
      return c.json({ ok: true, items: rules });
    } catch (err) {
      const api = toApiError(err);
      return c.json({ ok: false, code: api.code, message: api.message, details: api.details });
    }
  });

  app.get("/api/mcp/export/targets", async (c) => {
    const items = await Promise.all([
      describeExportTarget(deps, "project"),
      describeExportTarget(deps, "global"),
    ]);
    return c.json({ items, next_cursor: null });
  });

  app.get("/api/mcp/export/preview", async (c) => {
    const target = await resolveExportTarget(deps, c.req.query("target") ?? "project");
    const state = await deps.mcp.read();
    const expectedParam = c.req.query("expected_sha256");
    const result = await prepareExport({
      target,
      state,
      acknowledgeGlobal: false,
      expectedSha256: expectedParam === undefined ? undefined : expectedParam === "" ? null : expectedParam,
    });
    if (result.state_updated) await deps.mcp.write(state);
    return c.json({ ...result.diff, expected_sha256: result.expected_sha256, sha256: result.expected_sha256 });
  });

  app.post("/api/mcp/export/apply", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const hasExpected = body !== null && Object.prototype.hasOwnProperty.call(body, "expected_sha256");
    const expectedRaw = body?.expected_sha256;
    const expectedSha256: string | null | undefined =
      expectedRaw === null ? null : typeof expectedRaw === "string" ? expectedRaw : undefined;
    const validExpected =
      expectedSha256 === null || (typeof expectedSha256 === "string" && /^[a-f0-9]{64}$/.test(expectedSha256));
    if (body?.confirm !== true || !hasExpected || !validExpected) {
      throw new ApiError("export_blocked", "a confirmed export preview fingerprint is required", {
        block_reason: "confirmation_required",
      });
    }
    const target = await resolveExportTarget(deps, asString(body?.target) ?? "project");
    const state = await deps.mcp.read();
    const result = await applyExport(
      {
        target,
        state,
        acknowledgeGlobal: asBoolean(body?.acknowledge_global_write) === true,
        expectedSha256,
      },
      deps.paths.exportsBackups,
    );
    recordExportState(state, target.kind);
    await deps.mcp.write(state);
    return c.json({
      ok: true,
      written_path: result.written_path,
      backup_path: result.backup_path,
      sha256: result.sha256,
      applied_ops: result.applied_ops,
      file: result.written_path,
      backup: result.backup_path,
    });
  });

  app.post("/api/mcp/servers/:serverId/sessions", async (c) => {
    throw new ApiError("tool_disabled", "MCP bridge sessions are not enabled in this build", {
      reason: "not_implemented",
      remedy: "run the server command from the MCP panel and use its stdio directly",
    });
  });

  app.get("/api/mcp/sessions/:sessionId", (c) => {
    throw new ApiError("not_found", "no such MCP session");
  });

  app.post("/api/mcp/sessions/:sessionId/call", (c) => {
    throw new ApiError("not_found", "no such MCP session");
  });

  app.post("/api/mcp/sessions/:sessionId/cancel", (c) => {
    throw new ApiError("not_found", "no such MCP session");
  });

  app.delete("/api/mcp/sessions/:sessionId", () => {
    throw new ApiError("not_found", "no such MCP session");
  });

  app.get("/api/mcp/sessions/:sessionId/events", (c) => {
    throw new ApiError("not_found", "no such MCP session");
  });

  // ------------------------------------------------------- settings, secrets
  const settingsPayload = () => {
    const adapter = deps.registry.list().find((entry) => entry.manifest.id === "geomeshy");
    const summary = adapter ? deps.registry.summaryOf(adapter) : null;
    return {
      host: deps.env.host,
      port: deps.env.port,
      data_dir: deps.env.dataDir,
      log_level: deps.settings.logLevel,
      geomeshy: {
        binary: deps.settings.geomeshyBinary ?? deps.env.geomeshyBin ?? summary?.binary.configured ?? null,
        resolved_path: summary?.binary.resolved_path ?? null,
        version: summary?.binary.version ?? null,
        browser_env: deps.settings.geomeshyBrowserEnv ?? deps.env.geomeshyBrowser ?? null,
      },
      features: {
        image_fetch: deps.settings.feature("image_fetch"),
        llm: deps.settings.feature("llm"),
        system1: deps.settings.feature("system1"),
        mcp_export_global: deps.settings.feature("mcp_export_global"),
        upload: deps.settings.feature("upload"),
      },
      limits: {
        upload_max_bytes: deps.env.uploadMaxBytes,
        json_max_bytes: deps.env.jsonMaxBytes,
        text_max_bytes: deps.env.textMaxBytes,
        image_max_bytes: deps.env.imageMaxBytes,
      },
      roots: deps.roots.list(),
      token_configured: Boolean(deps.env.token),
      raw: deps.settings.persisted,
    };
  };

  app.get("/api/settings", (c) => c.json(settingsPayload()));

  app.patch("/api/settings", async (c) => {
    await deps.settings.patch(await c.req.json().catch(() => ({})));
    return c.json(settingsPayload());
  });

  app.get("/api/secrets", async (c) => {
    const names = new Set(SECRET_CATALOG_NAMES);
    const files = await readdir(deps.paths.secrets).catch(() => [] as string[]);
    for (const file of files) {
      if (/^MCP_[A-Z0-9_]{1,48}$/.test(file)) names.add(file);
    }
    const items = await Promise.all([...names].map((name) => secretEntry(deps, name)));
    return c.json({ items, next_cursor: null });
  });

  app.put("/api/secrets/:name", async (c) => {
    const name = c.req.param("name");
    if (!isSecretName(name)) {
      throw new ApiError("validation_failed", `unknown secret ${name}`, {
        allowed: [...SECRET_CATALOG_NAMES, "MCP_*"],
      });
    }
    const body = asRecord(await c.req.json().catch(() => ({})));
    const value = asString(body?.value);
    if (value === null || value.trim() === "" || value.includes("\u0000") || value.length > 16_384) {
      throw new ApiError("validation_failed", "value must be a string without NUL (max 16384 chars)");
    }
    await mkdir(deps.paths.secrets, { recursive: true });
    const target = path.join(deps.paths.secrets, name);
    await writeFile(target, value, { encoding: "utf8", mode: 0o600 });
    const info = await stat(target).catch(() => null);
    return c.json({ ...(await secretEntry(deps, name)), updated_at: info?.mtime.toISOString() ?? null });
  });

  app.delete("/api/secrets/:name", async (c) => {
    const name = c.req.param("name");
    if (!isSecretName(name)) {
      throw new ApiError("validation_failed", `unknown secret ${name}`);
    }
    await unlink(path.join(deps.paths.secrets, name)).catch(() => undefined);
    return c.body(null, 204);
  });

  // Test a stored key. Live probes are one minimal authenticated request;
  // response carries status only — never the key, never provider error bodies.
  app.post("/api/secrets/:name/test", async (c) => {
    const name = c.req.param("name");
    if (!isSecretName(name)) throw new ApiError("validation_failed", `unknown secret ${name}`);
    const entry = catalogEntry(name);
    const value = readSecret(deps.paths.secrets, name) ?? (process.env[name]?.trim() || null);
    if (!value) return c.json({ name, ok: false, configured: false, detail: "not configured (no stored file, no env var)" });
    if (!entry || entry.test === "presence") {
      let detail = "present (presence check only; no safe no-spend probe)";
      if (name.startsWith("MODAL_TOKEN_")) {
        const other = name === "MODAL_TOKEN_ID" ? "MODAL_TOKEN_SECRET" : "MODAL_TOKEN_ID";
        const paired = Boolean(readSecret(deps.paths.secrets, other) ?? process.env[other]);
        detail = paired ? "present and paired with " + other : `present but ${other} is missing — Modal stages need both`;
        return c.json({ name, ok: paired, configured: true, detail });
      }
      return c.json({ name, ok: true, configured: true, detail });
    }
    try {
      const provider = (name === "JEV_API_KEY" ? "jev" : name === "BIVIA_API_KEY" ? "bivia" : "scaledown") as ProviderId;
      const cfg = PROVIDERS[provider];
      const isScaleDown = provider === "scaledown";
      const res = await fetch(isScaleDown ? `${cfg.baseUrl}/classify` : `${cfg.baseUrl}/v1/systemone`, {
        method: "POST",
        headers: isScaleDown
          ? { "content-type": "application/json", "x-api-key": value }
          : { "content-type": "application/json", authorization: `Bearer ${value}` },
        body: JSON.stringify(isScaleDown
          ? { text: "ping", labels: [{ name: "ping", rubric: "The text is a ping." }, { name: "other", rubric: "Anything else." }] }
          : { model: cfg.model, state: "ping", questions: { pick: { type: "choice", instructions: "Is the state a ping?", criteria: { ping: "The state is a ping.", other: "Anything else." } } } }),
        signal: AbortSignal.timeout(10_000),
      });
      await res.body?.cancel().catch(() => undefined); // discard body unread: may echo request data
      return c.json({ name, ok: res.ok, configured: true,
        detail: res.ok ? `provider accepted the key (HTTP ${res.status})`
          : res.status === 401 || res.status === 403 ? `provider rejected the key (HTTP ${res.status})`
          : `provider returned HTTP ${res.status} (key validity inconclusive)` });
    } catch {
      return c.json({ name, ok: false, configured: true, detail: "provider unreachable (network/timeout); key validity inconclusive" });
    }
  });


  // ------------------------------------------------------------- pipeline
  const pipeline = new PipelineService({ env: deps.env, paths: deps.paths, runner: deps.runner });
  app.get("/api/pipeline/stages", (c) => c.json({ items: Object.entries(STAGE_DEFS).map(([id, d]) => ({ id, ...d })) }));
  app.get("/api/pipeline/assets", async (c) => c.json({ items: await pipeline.list() }));
  app.post("/api/pipeline/assets", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const asset = await pipeline.create(asString(body?.name) ?? "asset", asString(body?.brief) ?? "");
    return c.json(asset, 201);
  });
  app.get("/api/pipeline/assets/:slug", async (c) => c.json(await pipeline.get(c.req.param("slug"))));
  app.post("/api/pipeline/assets/:slug/reference", async (c) => {
    const form = await c.req.parseBody().catch(() => null);
    const file = form && typeof form === "object" ? (form as Record<string, unknown>).file : null;
    if (!(file instanceof File)) throw new ApiError("bad_request", "a file part named `file` is required");
    const bytes = Buffer.from(await file.arrayBuffer());
    return c.json(await pipeline.saveReference(c.req.param("slug"), file.name, bytes));
  });
  app.post("/api/pipeline/assets/:slug/stages/:stageId/run", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const result = await pipeline.runStage(c.req.param("slug"), c.req.param("stageId") as StageId, {
      confirmSpend: asBoolean(body?.confirm_spend) ?? false,
      seed: asNumber(body?.seed) ?? undefined,
      preset: asString(body?.preset) ?? undefined,
      engineTarget: asString(body?.engine_target) ?? undefined,
    });
    return c.json(result, 201);
  });
  app.get("/api/pipeline/assets/:slug/file", async (c) => {
    const rel = c.req.query("rel") ?? "";
    const full = pipeline.assetFile(c.req.param("slug"), rel);
    const info = await stat(full).catch(() => null);
    if (!info?.isFile()) throw new ApiError("not_found", "no such asset file");
    if (info.size > 512 * 1024 * 1024) throw new ApiError("payload_too_large", "asset file too large");
    const type = full.endsWith(".glb") ? "model/gltf-binary" : full.endsWith(".png") ? "image/png"
      : full.endsWith(".jpg") || full.endsWith(".jpeg") ? "image/jpeg" : "application/octet-stream";
    return c.body(await readFile(full) as unknown as ArrayBuffer, 200, { "content-type": type });
  });

  // ------------------------------------------- router / decisions / skills
  const decisions = new DecisionLayer({ secretsDir: deps.paths.secrets, dataRoot: deps.paths.root });
  app.get("/api/pipeline/tools", (c) => c.json({ items: TOOL_REGISTRY }));
  app.post("/api/pipeline/route", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({}))) ?? {};
    const constraints = (body.constraints ?? {}) as JobConstraints;
    if (!constraints.asset_type) throw new ApiError("bad_request", "constraints.asset_type required");
    const pins = (body.pins ?? {}) as Partial<Record<Phase, string>>;
    const picks = routeJob(constraints, pins);
    const shortlist = bm25Shortlist(`${constraints.asset_type} ${body.brief ?? ""}`);
    // Decision layer reranks mesh_gen pick when a provider is configured;
    // otherwise BM25/rules pick stands (logged bm25-fallback).
    const mesh = picks.find((x) => x.phase === "mesh_gen");
    let decision: DecisionRecord | null = null;
    if (mesh?.tool_id) {
      // Decision layer only ever sees ready tools: slot/watchlist/
      // bypassed candidates are excluded from its options, so it can
      // never rerank onto a tool that is not wired/runnable here.
      const options = mesh.candidates.filter((x) => x.eligible && x.status === "ready").map((x) => {
        const tool = TOOL_REGISTRY.find((t) => t.id === x.tool_id)!;
        return { id: x.tool_id, criteria: `${tool.when_to_use}. Boundaries: ${tool.boundary_cases}` };
      });
      decision = await decisions.choose("tool_selection",
        { brief: body.brief ?? "", constraints, phase: "mesh_gen" }, options, mesh.tool_id,
        { pin: pins.mesh_gen ?? null });
      if (decision.outcome === "accept" && decision.pick && decision.pick !== mesh.tool_id) {
        const decisionPick = decision.pick;
        const picked = mesh.candidates.find((x) => x.tool_id === decisionPick);
        mesh.why = `decision layer (${decision.decider}) over router pick ${mesh.tool_id}`;
        mesh.runner_up = mesh.tool_id;
        mesh.runner_up_status = mesh.status; mesh.runner_up_conflict = mesh.conflict;
        mesh.tool_id = decisionPick;
        mesh.status = picked?.status ?? null; mesh.conflict = picked?.conflict ?? null;
        if (mesh.status !== "slot")
          mesh.warnings = mesh.warnings.filter((w) => !w.includes("is slot (cataloged, not wired"));
      }
    }
    const slug = asString(body.asset_slug);
    if (slug) await pipeline.appendLineage(slug, { type: "route", constraints, picks, decision }).catch(() => null);
    return c.json({ picks, shortlist, decision });
  });
  app.get("/api/pipeline/decisions/status", async (c) => c.json({
    configured: decisions.configured(), ledger: await decisions.ledger(),
    note: "no keys configured = BM25/rules fallback; keys via secrets dir or env (JEV_API_KEY/BIVIA_API_KEY/SCALEDOWN_API_KEY)" }));
  app.get("/api/pipeline/skills", (c) => c.json({ items: scanSkills(deps.env.projectRoot) }));
  app.post("/api/pipeline/skills/bundle", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({}))) ?? {};
    const phase = (asString(body.phase) ?? "mesh_gen") as Phase;
    const bundle = resolveBundle(deps.env.projectRoot, phase, {
      asset_type: (asString(body.asset_type) ?? "prop") as JobConstraints["asset_type"],
      style: asString(body.style) ?? undefined, project: asString(body.project) ?? undefined,
      tool_id: asString(body.tool_id) ?? undefined });
    const slug = asString(body.asset_slug);
    if (slug) await pipeline.appendLineage(slug, { type: "skill_bundle", bundle }).catch(() => null);
    return c.json(bundle);
  });
  // ------------------------------------------------- game-idea front end
  app.get("/api/pipeline/idea/questions", (c) => c.json({ items: QA_QUESTIONS, adapter: "opencode (stub transport, slice 4)" }));
  app.post("/api/pipeline/idea/session", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({}))) ?? {};
    const events = [];
    for await (const e of opencodeAdapter().startSession(asString(body.idea) ?? "", [])) events.push(e);
    return c.json({ adapter: "opencode", stub: true, events });
  });
  app.post("/api/pipeline/manifest/validate", async (c) => {
    const body = await c.req.json().catch(() => null);
    const result = validateManifest(body);
    return c.json(result.ok ? { ...result, plan: planBatch(result.manifest!) } : result,
      result.ok ? 200 : 400);
  });
  // ------------------------------------------- SDF world-building
  // Pure computation only: no outbound network, no file writes. The
  // WGSL snippet is a generated artifact, never executed server-side.
  app.get("/api/pipeline/world/workflow", (c) => c.json(worldWorkflowPlan()));
  app.post("/api/pipeline/world/plan", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({}))) ?? {};
    const result = validateSdfGraph(body.graph);
    if (!result.ok || !result.graph)
      return c.json({ ok: false, errors: result.errors, errors_truncated: result.errors_truncated }, 400);
    const graph = result.graph;
    // Probe budget: each probe costs ~460 evaluator passes (distance +
    // groundHeight scan/bisect) over node_count nodes, so cap both the
    // probe count (32) and probes x node_count; truncation is flagged,
    // never silent.
    const MAX_PROBES = 32;
    const MAX_PROBE_NODE_BUDGET = 8192;
    const probesRequested = Array.isArray(body.probes) ? body.probes.length : 0;
    const probeBudget = Math.max(1, Math.min(MAX_PROBES,
      Math.floor(MAX_PROBE_NODE_BUDGET / Math.max(1, result.node_count))));
    const probesRaw = Array.isArray(body.probes) ? body.probes.slice(0, probeBudget) : [];
    const probesTruncated = probesRequested > probesRaw.length;
    const probeResults = probesRaw.map((probe) => {
      const valid = Array.isArray(probe) && probe.length === 3
        && probe.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= MAX_ABS);
      if (!valid) return { probe, error: `probe must be [x,y,z] finite numbers with |coord| <= ${MAX_ABS}` };
      const point = probe as Vec3;
      const distance = evalSdf(graph, point);
      const ground = groundHeight(graph, point[0], point[2]);
      // Consistent shape: distance/ground_height are number|null; a
      // non-finite evaluator result becomes null + explicit flag
      // instead of leaking Infinity/NaN into JSON.
      const nonFinite = !Number.isFinite(distance) || (ground !== null && !Number.isFinite(ground));
      return { probe: point,
        distance: Number.isFinite(distance) ? distance : null,
        ground_height: ground !== null && Number.isFinite(ground) ? ground : null,
        ...(nonFinite ? { distance_non_finite: true } : {}) };
    });
    const wgsl = generateWgsl(graph);
    return c.json({ ok: true, node_count: result.node_count, plan: worldWorkflowPlan(),
      probe_results: probeResults,
      probes_requested: probesRequested, probes_evaluated: probesRaw.length,
      probes_truncated: probesTruncated,
      wgsl_bytes: Buffer.byteLength(wgsl, "utf8"),
      wgsl_preview: wgsl.slice(0, 4000) });
  });
  // ------------------------------------------------- ecosystem integrations
  const polyhaven = new PolyhavenClient();
  const aiWorkers = new AiWorkers((name) => readSecret(deps.paths.secrets, name) ?? (process.env[name]?.trim() || null));
  app.get("/api/ecosystem/registry", async (c) => c.json({
    items: REGISTRY_ENTRIES, duplicates: await duplicateSkills(deps.env.projectRoot) }));
  app.post("/api/ecosystem/registry/export-preview", async (c) =>
    c.json(registryExportPreview(asRecord(await c.req.json().catch(() => ({}))) ?? {})));
  app.get("/api/ecosystem/blender/presets", async (c) =>
    c.json({ items: BLENDER_PRESETS, blender_detected: await detectBlender() }));
  // Tech Stack tab: curated catalog merged with live registries; probes are
  // fs-access only, evidence names mechanisms, never env values/paths.
  app.get("/api/ecosystem/tech-stack", async (c) => c.json(await getTechStack({
    projectRoot: deps.env.projectRoot,
    adapters: deps.registry.summaries(),
    hasSecret: (name) => Boolean(readSecret(deps.paths.secrets, name) ?? process.env[name]?.trim()),
  }, c.req.query("refresh") === "1")));
  app.get("/api/ecosystem/actions/status", async (c) => c.json({ items: await actionsStatus(deps.env.projectRoot) }));
  app.post("/api/ecosystem/actions/run", async (c) => c.json(await runFileAction(
    { roots: deps.roots, protectedSet: deps.protectedSet, projectRoot: deps.env.projectRoot },
    asRecord(await c.req.json().catch(() => ({}))) ?? {})));
  app.get("/api/ecosystem/polyhaven/search", async (c) => c.json({
    credit: "Powered by Poly Haven",
    items: await polyhaven.search(c.req.query("q") ?? "", c.req.query("type") ?? "all") }));
  app.get("/api/ecosystem/polyhaven/files/:id", async (c) => c.json({
    credit: "Powered by Poly Haven", files: await polyhaven.files(c.req.param("id")) }));
  app.post("/api/ecosystem/polyhaven/download", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({}))) ?? {};
    const root = deps.roots.require(asString(body.root_id) ?? "");
    const url = asString(body.url) ?? "";
    const assetId = asString(body.asset_id) ?? "asset";
    const mapKey = asString(body.map_key) ?? "";
    let parsedUrl: URL;
    try { parsedUrl = new URL(url); } catch { throw new ApiError("validation_failed", "url is not parsable"); }
    const ext = path.extname(parsedUrl.pathname).toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".exr", ".hdr", ".gltf", ".glb", ".zip"].includes(ext))
      throw new ApiError("validation_failed", `download extension not allowed: ${ext || "(none)"}`);
    let rel = asString(body.rel) ?? "";
    if (body.mapsynth_scan === true) {
      const name = mapsynthScanName(assetId, mapKey, ext);
      if (!name) throw new ApiError("validation_failed", `map_key ${mapKey} has no MapSynth scan suffix (_diff/_nor_gl/_rough/_disp)`);
      rel = path.posix.join(asString(body.rel_dir) ?? "", name);
    }
    if (!rel) throw new ApiError("validation_failed", "rel is required (or mapsynth_scan with rel_dir)");
    if (path.extname(rel).toLowerCase() !== ext)
      throw new ApiError("validation_failed", "rel extension must match download extension");
    const target = await resolveInRoot(deps.roots.toRef(root), rel, { mode: "write", protectedSet: deps.protectedSet });
    if (target.exists) throw new ApiError("conflict", `output already exists: ${rel}`);
    const bytes = await polyhaven.download(url);
    await mkdir(path.dirname(target.path), { recursive: true });
    await writeFile(target.path, bytes, { flag: "wx" });
    return c.json({ root_id: root.id, rel, bytes: bytes.byteLength, credit: "Powered by Poly Haven" });
  });
  app.get("/api/ecosystem/ai-workers/models", (c) => c.json({ items: AI_MODELS }));
  app.post("/api/ecosystem/ai-workers/jobs", async (c) =>
    c.json(await aiWorkers.create(asRecord(await c.req.json().catch(() => ({}))) ?? {})));
  app.get("/api/ecosystem/ai-workers/jobs/:id", (c) => c.json(aiWorkers.get(c.req.param("id"))));
  app.get("/api/ecosystem/ai-workers/jobs/:id/events", (c) => {
    const job = aiWorkers.get(c.req.param("id"));
    return streamSSE(c, async (stream) => {
      let sent = 0;
      while (true) {
        const current = aiWorkers.get(job.id);
        await stream.writeSSE({ event: sent === 0 ? "snapshot" : "update", data: JSON.stringify(current) });
        sent++;
        if (["done", "failed", "cancelled"].includes(current.state)) {
          await stream.writeSSE({ event: "done", data: JSON.stringify({ state: current.state }) });
          break;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    });
  });
  app.post("/api/ecosystem/ai-workers/jobs/:id/cancel", (c) => c.json(aiWorkers.cancel(c.req.param("id"))));
  app.post("/api/ecosystem/ai-workers/jobs/:id/download", async (c) => {
    const job = aiWorkers.get(c.req.param("id"));
    return c.json(await downloadResult({ roots: deps.roots, protectedSet: deps.protectedSet },
      asRecord(await c.req.json().catch(() => ({}))) ?? {}, job));
  });

  // ------------------------------------------------------- static SPA (prod)
  // In production one process serves the API and the built SPA. The API routes
  // are registered first, so they win over the SPA fallback.
  const webDir = process.env.CONTROL_PLANE_WEB_DIR ?? path.resolve(process.cwd(), "web/dist");
  if (existsSync(path.join(webDir, "index.html"))) {
    app.use("/assets/*", serveStatic({ root: webDir }));
    app.get("*", serveStatic({ root: webDir, rewriteRequestPath: (p) => (p === "/" ? "/index.html" : p) }));
  }

  return app;
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

async function planContext(deps: AppDeps, adapter: StoredAdapter, preview: boolean) {
  if (adapter.manifest.id !== "geomeshy" && !deps.registry.provider(adapter.manifest.id)) {
    throw new ApiError("invalid_capabilities", `adapter ${adapter.manifest.id} has no capabilities document; refusing to plan with GeoMeshy capabilities`, { tool_id: adapter.manifest.id });
  }
  const snapshot = await deps.capabilities.snapshot();
  const capabilities = (snapshot.document ?? {}) as CapabilitiesDocument;
  return {
    env: deps.env,
    roots: deps.roots,
    protectedSet: deps.protectedSet,
    trust: deps.trust,
    capabilities,
    adapter,
    jobId: newId("job"),
    preview,
  };
}

function readSecret(dir: string, name: string): string | null {
  if (!isSecretName(name)) return null;
  try {
    const value = readFileSync(path.join(dir, name), "utf8");
    return value.trim() || null;
  } catch {
    return null;
  }
}

async function resolveForWrite(deps: AppDeps, root: StoredRoot, rel: string) {
  const { resolveInRoot } = await import("../security/paths.js");
  return resolveInRoot(deps.roots.toRef(root), rel, {
    mode: "write",
    protectedSet: deps.protectedSet,
    mustExist: false,
  });
}

async function statOrNull(target: string): Promise<Stats | null> {
  try {
    return await stat(target);
  } catch {
    return null;
  }
}

/** RFC 6266/5987 safe Content-Disposition header value. */
function contentDisposition(disposition: "inline" | "attachment", filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

async function secretEntry(deps: AppDeps, name: string) {
  let fileMtime: string | null = null;
  let filePresent = false;
  try {
    const info = await stat(path.join(deps.paths.secrets, name));
    if (info.isFile()) {
      filePresent = true;
      fileMtime = info.mtime.toISOString();
    }
  } catch {
    /* not stored */
  }
  let envPresent = false;
  if (name === "LLM_API_KEY") envPresent = Boolean(deps.env.llm.apiKey);
  else if (name === "SYSTEM1_API_KEY") envPresent = Boolean(deps.env.system1.apiKey);
  else envPresent = Boolean(process.env[name]);
  const source: "env" | "file" | "none" = envPresent ? "env" : filePresent ? "file" : "none";
  const raw = source === "file" ? readSecret(deps.paths.secrets, name)
    : source === "env" ? (name === "LLM_API_KEY" ? deps.env.llm.apiKey : name === "SYSTEM1_API_KEY" ? deps.env.system1.apiKey : process.env[name]) : null;
  const meta = catalogEntry(name);
  return { name, present: source !== "none", source, updated_at: fileMtime, masked: maskSecret(raw),
    label: meta?.label ?? name, unlocks: meta?.unlocks ?? null, fallback: meta?.fallback ?? null,
    test: meta?.test ?? "presence", test_note: meta?.testNote ?? null };
}

function opencodeGlobalDir(): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(homedir(), "AppData", "Roaming");
    return path.join(appData, "opencode");
  }
  const xdg = process.env.XDG_CONFIG_HOME;
  const base = xdg && path.isAbsolute(xdg) ? xdg : path.join(process.env.HOME || homedir(), ".config");
  return path.join(base, "opencode");
}

/** Resolve the global target exactly as docs/spec 6.1 describe, blocking on ambiguity. */
async function resolveGlobalConfigPath(deps: AppDeps): Promise<string> {
  if (deps.env.opencodeGlobalConfig) {
    return canonicalizePath(path.resolve(deps.env.projectRoot, deps.env.opencodeGlobalConfig));
  }
  const dir = opencodeGlobalDir();
  const jsonPath = path.join(dir, "opencode.json");
  const jsoncPath = path.join(dir, "opencode.jsonc");
  const hasJson = existsSync(jsonPath);
  const hasJsonc = existsSync(jsoncPath);
  if (hasJson && hasJsonc) {
    throw new ApiError("export_blocked", "both opencode.json and opencode.jsonc exist; resolve the ambiguity before exporting", {
      block_reason: "ambiguous_global_config",
    });
  }
  return canonicalizePath(hasJson ? jsonPath : hasJsonc ? jsoncPath : jsoncPath);
}

async function targetWritable(canonical: string, exists: boolean): Promise<boolean> {
  let probe = exists ? canonical : path.dirname(canonical);
  for (let i = 0; i < 256; i += 1) {
    try {
      await stat(probe);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return false;
      const parent = path.dirname(probe);
      if (parent === probe) return false;
      probe = parent;
      continue;
    }
    try {
      await access(probe, constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function resolveExportTarget(deps: AppDeps, kind: string) {
  if (kind !== "project" && kind !== "global") throw new ApiError("bad_request", "unknown export target");
  const canonical =
    kind === "project"
      ? await canonicalizePath(path.resolve(deps.env.projectRoot, deps.env.opencodeProjectConfig))
      : await resolveGlobalConfigPath(deps);
  if (!/^opencode\.jsonc?$/i.test(path.basename(canonical)) || isProtectedPath(canonical, deps.protectedSet)) {
    throw new ApiError("export_blocked", "the configured export target is not an eligible OpenCode config file", {
      block_reason: "protected_path",
    });
  }
  if (kind === "project") {
    const [workspace, dataDir] = await Promise.all([canonicalizePath(deps.env.projectRoot), canonicalizePath(deps.env.dataDir)]);
    if (!containsPath(workspace, canonical) && !containsPath(dataDir, canonical)) {
      throw new ApiError("export_blocked", "the project target must be inside the project or its data directory", {
        block_reason: "protected_path",
      });
    }
  }
  const exists = existsSync(canonical);
  const writable = await targetWritable(canonical, exists);
  return { kind, path: canonical, exists, writable, blocked: false, block_reason: null } as const;
}

async function describeExportTarget(deps: AppDeps, kind: "project" | "global") {
  const candidate =
    kind === "project"
      ? path.resolve(deps.env.projectRoot, deps.env.opencodeProjectConfig)
      : deps.env.opencodeGlobalConfig
        ? path.resolve(deps.env.projectRoot, deps.env.opencodeGlobalConfig)
        : path.join(opencodeGlobalDir(), "opencode.jsonc");
  let exists = false;
  try {
    const info = await stat(candidate);
    exists = info.isFile();
  } catch {
    exists = false;
  }
  try {
    const resolved = await resolveExportTarget(deps, kind);
    return resolved;
  } catch (error) {
    const api = toApiError(error);
    const reason = typeof api.details.block_reason === "string" ? api.details.block_reason : "protected_path";
    return { kind, path: candidate, exists, writable: false, blocked: true, block_reason: reason };
  }
}
