/**
 * Image intake: local upload and SSRF-guarded URL fetch (specs/03 section 6).
 *
 * Images are never turned into geometry here. They are references: route A
 * (experimental Python) is disabled unless a Python interpreter is configured,
 * route B is a visual reference for the LLM draft, route C is a placeholder.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ImageRef, ImageRouteSpec } from "../contract.js";
import { ApiError } from "../http/errors.js";
import { fetchGuarded, IMAGE_CONTENT_TYPES, sniffImageMime } from "../security/ssrf.js";
import { ensureDir } from "../util/fsx.js";

export interface ImageStore {
  list(): Promise<ImageRef[]>;
  add(ref: ImageRef): Promise<ImageRef>;
  get(id: string): Promise<ImageRef | undefined>;
  remove(id: string): Promise<boolean>;
  pathFor(ref: ImageRef): string;
  write(ref: ImageRef, bytes: Uint8Array): Promise<void>;
}

export function imageStore(registryFile: string, uploadDir: string): ImageStore {
  return {
    async list() {
      try {
        const parsed = JSON.parse(await readFile(registryFile, "utf8")) as unknown;
        return Array.isArray(parsed) ? (parsed as ImageRef[]) : [];
      } catch {
        return [];
      }
    },
    async add(ref) {
      const all = await this.list();
      const next = [...all.filter((i) => i.id !== ref.id), ref];
      await writeFile(registryFile, `${JSON.stringify(next, null, 2)}\n`, "utf8");
      return ref;
    },
    async get(id) {
      const all = await this.list();
      return all.find((i) => i.id === id);
    },
    async remove(id) {
      const all = await this.list();
      const next = all.filter((i) => i.id !== id);
      if (next.length === all.length) return false;
      await writeFile(registryFile, `${JSON.stringify(next, null, 2)}\n`, "utf8");
      return true;
    },
    pathFor(ref) {
      return path.join(uploadDir, `${ref.id}${path.extname(ref.original_name ?? "") || ".bin"}`);
    },
    async write(ref, bytes) {
      await ensureDir(uploadDir);
      await writeFile(this.pathFor(ref), bytes);
    },
  };
}

export function imageRoutes(options: {
  neuralLabPython: string | null;
  sf3dPython: string | null;
}): ImageRouteSpec[] {
  return [
    {
      id: "A",
      label: "Experimental Python image-to-3D (neural-lab / sf3d-cpu)",
      description:
        "Not part of GeoMeshy. This separate Python pipeline is disabled until an execution contract is verified.",
      availability: { kind: "always", available: false },
      available: false,
      reason:
        options.neuralLabPython || options.sf3dPython
          ? "a Python interpreter is configured, but the experimental runner is not verified"
          : "no NEURAL_LAB_PYTHON or SF3D_PYTHON is configured",
      requirements: [
        "Python 3.12 with CPU PyTorch",
        "model weights downloaded from Hugging Face",
        "the GeoMeshy experiments/ directory",
      ],
    },
    {
      id: "B",
      label: "Visual reference for LLM code drafting",
      description:
        "The image is attached to the drafting request so the model can write .geo/.rhai code that matches the reference. It is not converted into geometry.",
      availability: { kind: "always", available: false },
      available: false,
      reason: "not implemented in this build: no LLM provider call is wired yet",
      requirements: ["an image-capable LLM provider implementation (not included in this build)"],
    },
    {
      id: "C",
      label: "Future image-to-3D tool adapter",
      description:
        "Extension point for a future adapter that turns images into meshes. No adapter is registered yet.",
      availability: { kind: "always", available: false },
      available: false,
      reason: "no image-to-3D adapter is registered",
      requirements: ["register an adapter with `+ Add Tool` that declares image route C"],
    },
  ];
}

export interface UploadedImage {
  name: string;
  bytes: Uint8Array;
  contentType: string;
}

export function requireImageMime(bytes: Uint8Array, declaredType: string): string {
  const sniffed = sniffImageMime(bytes);
  if (sniffed === null || sniffed !== declaredType) {
    throw new ApiError("unsupported_media_type", "the content type does not match a supported raster image signature");
  }
  return sniffed;
}

export function makeImageRef(uploaded: UploadedImage, source: "upload" | "fetch", id: string, url?: string): ImageRef {
  const contentType = requireImageMime(uploaded.bytes, uploaded.contentType);
  return {
    id,
    source,
    path: "",
    original_name: uploaded.name,
    url,
    bytes: uploaded.bytes.byteLength,
    content_type: contentType,
    width: null,
    height: null,
    sha256: createHash("sha256").update(uploaded.bytes).digest("hex"),
    created_at: new Date().toISOString(),
  };
}

export async function fetchImage(url: string, options: { timeoutMs: number; maxBytes: number }): Promise<UploadedImage> {
  const result = await fetchGuarded(url, {
    timeoutMs: options.timeoutMs,
    maxBytes: options.maxBytes,
    allowedContentTypes: IMAGE_CONTENT_TYPES,
  });
  if (!result.contentType || !IMAGE_CONTENT_TYPES.includes(result.contentType)) {
    throw new ApiError("unsupported_media_type", `unexpected content type ${result.contentType ?? "unknown"}`);
  }
  const contentType = requireImageMime(result.body, result.contentType);
  return { name: path.basename(new URL(result.finalUrl).pathname) || "image.png", bytes: result.body, contentType };
}
