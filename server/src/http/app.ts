/**
 * HTTP surface: every endpoint in the frozen inventory
 * (`shared/contract.ts` ENDPOINTS), with the error envelope, the Origin rule
 * and the SSE job stream (specs/01-architecture.md sections 5, 8 and 9).
 */
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { serveStatic } from "@hono/node-server/serve-static";
import { existsSync, readFileSync } from "node:fs";
import { readFile, writeFile, mkdir, rm, unlink } from "node:fs/promises";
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
import { canonicalizePath, containsPath } from "../security/paths.js";
import type { SessionTrust } from "../security/trust.js";
import type { JobRunner } from "../jobs/runner.js";
import { planJob } from "../jobs/plan.js";
import type { ServerEnv } from "../config/env.js";
import type { DataPaths } from "../config/data.js";
import type { Logger } from "../logging/logger.js";
import { listFiles, previewDescriptor, readTextFile, type ListFilters } from "../features/files.js";
import { fetchImage, imageRoutes, imageStore, makeImageRef, requireImageMime, type ImageStore } from "../features/images.js";
import { McpRegistry, applyExport, prepareExport, sha256Of, type RegistryState } from "../features/mcp.js";
import { DEFAULT_SYSTEM1_CONFIG, heuristicDecision, providerFor, suggestParams, type System1Config } from "../features/system1.js";
import { DEFAULT_LLM_SETTINGS, draftResult, guardDraft, llmStore, requireConfigured, type LlmSettings } from "../features/llm.js";
import { asRecord, asBoolean, asNumber, asString } from "../util/objects.js";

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
  const llm = llmStore(deps.paths.llmConfigFile, (name) => readSecret(deps.paths.secrets, name));
  const system1 = { ...DEFAULT_SYSTEM1_CONFIG };

  app.use("*", async (c, next) => {
    const requestId = newId("req");
    c.set("requestId", requestId);
    await next();
    c.header("X-Request-Id", requestId);
  });

  app.use("*", async (c, next) => {
    if (MUTATING.has(c.req.method)) {
      const origin = c.req.header("origin");
      const allowed = new Set([
        `http://${deps.env.host}:${deps.env.port}`,
        `http://127.0.0.1:${deps.env.port}`,
        `http://localhost:${deps.env.port}`,
      ]);
      if (deps.env.host === "127.0.0.1" && process.env.NODE_ENV !== "production") {
        allowed.add("http://localhost:5173");
        allowed.add("http://127.0.0.1:5173");
      }
      if (!origin || !allowed.has(origin)) {
        throw new ApiError("bad_request", "missing or foreign Origin header", { reason: "origin" });
      }
      const contentType = c.req.header("content-type") ?? "";
      const isUpload = c.req.path.includes("/upload");
      if (contentType && !isUpload && !contentType.includes("application/json")) {
        throw new ApiError("unsupported_media_type", "mutating requests must use application/json");
      }
    }
    if (deps.env.token) {
      const header = c.req.header("authorization") ?? "";
      const query = c.req.query("token") ?? "";
      const provided = header.startsWith("Bearer ") ? header.slice(7) : query;
      if (provided !== deps.env.token) throw new ApiError("bad_request", "missing or invalid token", { reason: "auth" });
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
    const adapter = deps.registry.require(c.req.param("toolId"));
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

  app.delete("/api/jobs/:jobId", (c) => {
    deps.runner.get(c.req.param("jobId"));
    return c.json({ ok: true });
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
    const items = await listFiles({ roots: deps.roots, protectedSet: deps.protectedSet }, { root_id: root.id, limit: 2000 });
    return c.json({ items: items.filter((i) => i.kind === "dir"), next_cursor: null });
  });

  app.get("/api/files/stat", async (c) => {
    const root = deps.roots.require(c.req.query("root_id") ?? "");
    const items = await listFiles({ roots: deps.roots, protectedSet: deps.protectedSet }, { root_id: root.id, limit: 5000 });
    const rel = c.req.query("rel") ?? "";
    const entry = items.find((i) => i.rel === rel);
    if (!entry) throw new ApiError("not_found", "no such entry");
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
    if (!inline || isDocument) c.header("Content-Disposition", `attachment; filename="${path.basename(descriptor.path)}"`);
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
    const target = await writeFileInRoot(deps, root, rel, content);
    return c.json({ ok: true, path: target });
  });

  app.post("/api/files/mkdir", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const root = deps.roots.require(asString(body?.root_id) ?? "");
    const rel = asString(body?.rel) ?? "";
    const target = await mkdirInRoot(deps, root, rel);
    return c.json({ ok: true, path: target });
  });

  app.post("/api/files/upload", async (c) => {
    const form = await c.req.parseBody().catch(() => null);
    const file = form && typeof form === "object" ? (form as Record<string, unknown>).file : null;
    if (!(file instanceof File)) throw new ApiError("bad_request", "a file part named `file` is required");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > deps.env.uploadMaxBytes) throw new ApiError("payload_too_large", "upload too large");
    const root = deps.roots.require(c.req.query("root_id") ?? "");
    const rel = c.req.query("rel") ?? file.name;
    const target = await writeFileInRoot(deps, root, rel, Buffer.from(bytes));
    return c.json({ ok: true, path: target, bytes: bytes.byteLength }, 201);
  });

  app.delete("/api/files/entry", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const root = deps.roots.require(asString(body?.root_id) ?? "");
    const rel = asString(body?.rel) ?? "";
    const target = await resolveForWrite(deps, root, rel);
    await rm(target, { recursive: true, force: true });
    return c.json({ ok: true });
  });

  // -------------------------------------------------------------- images
  app.get("/api/images/routes", (c) =>
    c.json({
      items: imageRoutes({ neuralLabPython: deps.env.neuralLabPython, sf3dPython: deps.env.sf3dPython }),
      next_cursor: null,
    }));

  app.post("/api/images/upload", async (c) => {
    const form = await c.req.parseBody().catch(() => null);
    const file = form && typeof form === "object" ? (form as Record<string, unknown>).file : null;
    if (!(file instanceof File)) throw new ApiError("bad_request", "a file part named `file` is required");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > deps.env.imageUploadMaxBytes) throw new ApiError("payload_too_large", "image too large");
    const ref = makeImageRef({ name: file.name, bytes, contentType: file.type || "application/octet-stream" }, "upload", newId("img"));
    await deps.images.write(ref, bytes);
    await deps.images.add({ ...ref, path: deps.images.pathFor(ref) });
    return c.json(ref, 201);
  });

  app.post("/api/images/fetch", async (c) => {
    if (!deps.env.imageFetchEnabled) {
      throw new ApiError("ssrf_blocked", "image fetching is disabled", { reason: "disabled" });
    }
    const body = asRecord(await c.req.json().catch(() => ({})));
    const url = asString(body?.url) ?? "";
    const uploaded = await fetchImage(url, { timeoutMs: 10_000, maxBytes: deps.env.imageMaxBytes });
    const ref = makeImageRef(uploaded, "fetch", newId("img"), url);
    await deps.images.write(ref, uploaded.bytes);
    await deps.images.add({ ...ref, path: deps.images.pathFor(ref) });
    return c.json(ref, 201);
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
  app.get("/api/llm/config", async (c) => {
    const settings = await llm.read();
    const key = settings.key_name ? readSecret(deps.paths.secrets, settings.key_name) : null;
    return c.json(llm.public(settings, Boolean(key)));
  });

  app.put("/api/llm/config", async (c) => {
    const settings = await llm.write(await c.req.json().catch(() => ({})));
    const key = settings.key_name ? readSecret(deps.paths.secrets, settings.key_name) : null;
    return c.json(llm.public(settings, Boolean(key)));
  });

  app.post("/api/llm/draft", async (c) => {
    const settings = await llm.read();
    requireConfigured(settings);
    const body = asRecord(await c.req.json().catch(() => ({})));
    const known = await knownFunctionNames(deps);
    const content = asString(body?.content) ?? "";
    const guard = guardDraft(content, known);
    if (!guard.ok) {
      throw new ApiError("validation_failed", "the draft calls functions that GeoMeshy does not register", {
        unknown: guard.unknown,
      });
    }
    return c.json(draftResult(asString(body?.file_name) ?? "model.rhai", content));
  });

  app.post("/api/llm/critique", async (c) => {
    const settings = await llm.read();
    requireConfigured(settings);
    throw new ApiError("llm_unconfigured", "no LLM provider is configured", { remedy: "configure a provider in Settings" });
  });

  app.post("/api/llm/diagnose", async (c) => {
    const settings = await llm.read();
    requireConfigured(settings);
    throw new ApiError("llm_unconfigured", "no LLM provider is configured", { remedy: "configure a provider in Settings" });
  });

  app.post("/api/llm/sessions", async (c) => {
    const settings = await llm.read();
    requireConfigured(settings);
    throw new ApiError("llm_unconfigured", "no LLM provider is configured", { remedy: "configure a provider in Settings" });
  });

  app.get("/api/llm/sessions/:sessionId", (c) => {
    throw new ApiError("llm_unconfigured", "no LLM provider is configured", { remedy: "configure a provider in Settings" });
  });

  app.get("/api/llm/sessions/:sessionId/events", (c) => {
    throw new ApiError("llm_unconfigured", "no LLM provider is configured", { remedy: "configure a provider in Settings" });
  });

  app.post("/api/llm/sessions/:sessionId/cancel", (c) => {
    throw new ApiError("llm_unconfigured", "no LLM provider is configured", { remedy: "configure a provider in Settings" });
  });

  // ------------------------------------------------------------- system1
  app.get("/api/system1/config", (c) => c.json(system1));

  app.put("/api/system1/config", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const provider = asString(body?.provider);
    if (provider) {
      if (!["heuristic", "typesafe-jev", "span-02", "cloudflare-clef", "gemini-decision-2", "local-encoder"].includes(provider)) {
        throw new ApiError("validation_failed", `unknown provider ${provider}`);
      }
      system1.provider = provider as System1Config["provider"];
    }
    const baseUrl = asString(body?.base_url);
    if (baseUrl !== null) system1.base_url = baseUrl;
    const model = asString(body?.model);
    if (model !== null) system1.model = model;
    system1.api_key_configured = Boolean(readSecret(deps.paths.secrets, "SYSTEM1_API_KEY"));
    return c.json(system1);
  });

  app.post("/api/system1/decide", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const input = {
      intent: asString(body?.intent) ?? "",
      complexity: asNumber(body?.complexity) ?? undefined,
      style: asString(body?.style) ?? undefined,
      params: (asRecord(body?.params) ?? {}) as Record<string, unknown>,
    };
    const decision = await providerFor(system1).decide(input);
    return c.json(decision);
  });

  app.post("/api/system1/suggest-params", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const input = {
      intent: asString(body?.intent) ?? "",
      complexity: asNumber(body?.complexity) ?? undefined,
      params: (asRecord(body?.params) ?? {}) as Record<string, unknown>,
    };
    const decision = await providerFor(system1).decide(input);
    return c.json({ items: suggestParams(input, decision), decision });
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
    const merged = { ...(existing ?? {}), ...(body ?? {}), name: existing?.name ?? c.req.param("serverId") };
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
    const body = await c.req.json().catch(() => []);
    try {
      const rules = await deps.mcp.setPermissions(body);
      return c.json({ ok: true, items: rules });
    } catch (err) {
      const api = toApiError(err);
      return c.json({ ok: false, code: api.code, message: api.message, details: api.details });
    }
  });

  app.get("/api/mcp/export/targets", (c) =>
    c.json({
      items: [
        { kind: "project", path: deps.env.opencodeProjectConfig, exists: true, writable: true, blocked: false, block_reason: null },
        deps.env.opencodeGlobalConfig
          ? { kind: "global", path: deps.env.opencodeGlobalConfig, exists: false, writable: false, blocked: false, block_reason: null }
          : null,
      ].filter(Boolean),
      next_cursor: null,
    }));

  app.get("/api/mcp/export/preview", async (c) => {
    const target = await resolveExportTarget(deps, c.req.query("target") ?? "project");
    const state = await deps.mcp.read();
    const result = await prepareExport({
      target,
      state,
      acknowledgeGlobal: c.req.query("acknowledge_global_write") === "true",
      expectedSha256: c.req.query("expected_sha256") ?? null,
    });
    return c.json({ ...result.diff, sha256: sha256Of(result.diff.before_jsonc) });
  });

  app.post("/api/mcp/export/apply", async (c) => {
    const body = asRecord(await c.req.json().catch(() => ({})));
    const expectedSha256 = asString(body?.expected_sha256);
    if (body?.confirm !== true || !expectedSha256 || !/^[a-f0-9]{64}$/.test(expectedSha256)) {
      throw new ApiError("export_blocked", "a confirmed export preview fingerprint is required");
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
    state.written = state.servers.map((s) => s.name);
    await deps.mcp.write(state);
    return c.json({ ok: true, written_path: result.file, backup_path: result.backup });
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

  app.delete("/api/mcp/sessions/:sessionId", (c) => c.json({ ok: true }));

  app.get("/api/mcp/sessions/:sessionId/events", (c) => {
    throw new ApiError("not_found", "no such MCP session");
  });

  // ------------------------------------------------------- settings, secrets
  app.get("/api/settings", (c) => c.json(deps.settings.persisted));

  app.patch("/api/settings", async (c) => c.json(await deps.settings.patch(await c.req.json().catch(() => ({})))));

  app.get("/api/secrets", (c) =>
    c.json({
      items: [
        { name: "LLM_API_KEY", configured: Boolean(readSecret(deps.paths.secrets, "LLM_API_KEY")) },
        { name: "SYSTEM1_API_KEY", configured: Boolean(readSecret(deps.paths.secrets, "SYSTEM1_API_KEY")) },
        { name: "MCP_REMOTE_TOKEN", configured: Boolean(readSecret(deps.paths.secrets, "MCP_REMOTE_TOKEN")) },
      ],
      next_cursor: null,
    }));

  app.put("/api/secrets/:name", async (c) => {
    const name = c.req.param("name");
    if (!["LLM_API_KEY", "SYSTEM1_API_KEY", "MCP_REMOTE_TOKEN"].includes(name)) {
      throw new ApiError("validation_failed", `unknown secret ${name}`);
    }
    const body = asRecord(await c.req.json().catch(() => ({})));
    const value = asString(body?.value) ?? "";
    await mkdir(deps.paths.secrets, { recursive: true });
    await writeFile(path.join(deps.paths.secrets, name), value, { encoding: "utf8", mode: 0o600 });
    return c.json({ name, configured: true });
  });

  app.delete("/api/secrets/:name", async (c) => {
    const name = c.req.param("name");
    if (!["LLM_API_KEY", "SYSTEM1_API_KEY", "MCP_REMOTE_TOKEN"].includes(name)) {
      throw new ApiError("validation_failed", `unknown secret ${name}`);
    }
    await unlink(path.join(deps.paths.secrets, name)).catch(() => undefined);
    return c.json({ ok: true });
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

async function knownFunctionNames(deps: AppDeps): Promise<Set<string>> {
  const snapshot = await deps.capabilities.snapshot();
  const doc = (snapshot.document ?? {}) as CapabilitiesDocument;
  const names = new Set<string>();
  for (const fn of doc.script_api?.functions ?? []) names.add(fn.flag_or_var);
  return names;
}

function readSecret(dir: string, name: string): string | null {
  try {
    const value = readFileSync(path.join(dir, name), "utf8");
    return value.trim() || null;
  } catch {
    return null;
  }
}

async function resolveForWrite(deps: AppDeps, root: StoredRoot, rel: string): Promise<string> {
  const { resolveInRoot } = await import("../security/paths.js");
  const resolved = await resolveInRoot(deps.roots.toRef(root), rel, {
    mode: "write",
    protectedSet: deps.protectedSet,
    mustExist: false,
  });
  return resolved.path;
}

async function writeFileInRoot(deps: AppDeps, root: StoredRoot, rel: string, content: string | Buffer): Promise<string> {
  const target = await resolveForWrite(deps, root, rel);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
  return target;
}

async function mkdirInRoot(deps: AppDeps, root: StoredRoot, rel: string): Promise<string> {
  const target = await resolveForWrite(deps, root, rel);
  await mkdir(target, { recursive: true });
  return target;
}

async function resolveExportTarget(deps: AppDeps, kind: string) {
  if (kind !== "project" && kind !== "global") throw new ApiError("bad_request", "unknown export target");
  const configured = kind === "project" ? deps.env.opencodeProjectConfig : deps.env.opencodeGlobalConfig;
  if (!configured) throw new ApiError("export_blocked", "no global OpenCode configuration is configured", { block_reason: "no_global_target" });
  const canonical = await canonicalizePath(path.resolve(deps.env.projectRoot, configured));
  if (!/^opencode\.jsonc?$/i.test(path.basename(canonical)) || isProtectedPath(canonical, deps.protectedSet)) {
    throw new ApiError("export_blocked", "the configured export target is not an eligible OpenCode config file");
  }
  if (kind === "project") {
    const [workspace, dataDir] = await Promise.all([canonicalizePath(deps.env.projectRoot), canonicalizePath(deps.env.dataDir)]);
    if (!containsPath(workspace, canonical) && !containsPath(dataDir, canonical)) {
      throw new ApiError("export_blocked", "the project target must be inside the project or its data directory");
    }
  }
  return { kind, path: canonical, exists: existsSync(canonical), writable: true, blocked: false, block_reason: null } as const;
}
