/**
 * Build-time bridge to the frozen inputs of this repository.
 *
 * Two separate concerns, deliberately split so a production bundle never carries
 * the 4 MB capabilities document:
 *
 *  1. `virtual:local-fixtures` â€” always resolves. It exposes the app glossary overlay
 *     (`config/glossary-overlay.json`, owned by spec-architect) because no API endpoint
 *     serves it; adding a term to the overlay therefore needs no change under `web/`.
 *  2. `capabilities`, `capabilitiesEtag` and `artifacts` on the same module, plus
 *     `virtual:local-fixtures/script-api` â€” populated only when mock mode is enabled
 *     (`VITE_API_MOCK=1`, or vitest). They read `docs/geomeshy-capabilities.json` and the
 *     captured CLI artifacts **read-only**, so the in-browser mock answers with the real
 *     frozen data instead of a hand-written fixture. With mock mode off every one of
 *     these exports is `null` and nothing large enters the bundle.
 *
 * Nothing in this file writes to disk.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(here, '..');

const CAPABILITIES_PATH = path.join(projectRoot, 'docs', 'geomeshy-capabilities.json');
const OVERLAY_PATH = path.join(projectRoot, 'config', 'glossary-overlay.json');
const CAPTURES_DIR = path.join(projectRoot, 'docs', 'cli-captures', 'cli');

export const FIXTURE_MODULE_IDS = {
  root: 'virtual:local-fixtures',
  guide: 'virtual:local-fixtures/guide',
  board: 'virtual:local-fixtures/board',
  scriptApi: 'virtual:local-fixtures/script-api',
} as const;

const RESOLVED_PREFIX = '\0';

const CAPTURE_FILES = [
  'smoke/robot.glb',
  'smoke/robot.obj',
  'smoke/robot.stl',
  'smoke/robot.png',
  'smoke/robot.json',
  'smoke/robot.html',
  'bad-out/bad.glb',
  'bad-out/bad.obj',
  'bad-out/bad.stl',
  'bad-out/bad.png',
  'bad-out/bad.json',
  'bad-out/bad.html',
  'bad.geo',
  'help.txt',
  'probes.txt',
  'tools-all.json',
] as const;

const MIME_BY_EXT: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.obj': 'text/plain',
  '.stl': 'model/stl',
  '.png': 'image/png',
  '.json': 'application/json',
  '.html': 'text/html',
  '.geo': 'text/plain',
  '.txt': 'text/plain',
};

function readCapabilities(): { document: Record<string, unknown>; etag: string; bytes: number } {
  const raw = fs.readFileSync(CAPABILITIES_PATH);
  const document = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
  return { document, etag: crypto.createHash('sha256').update(raw).digest('hex'), bytes: raw.byteLength };
}

function readOverlay(): unknown[] {
  if (!fs.existsSync(OVERLAY_PATH)) return [];
  const parsed: unknown = JSON.parse(fs.readFileSync(OVERLAY_PATH, 'utf8'));
  const candidate = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? ((parsed as { terms?: unknown; entries?: unknown }).terms ?? (parsed as { entries?: unknown }).entries)
      : null;
  if (!Array.isArray(candidate)) {
    throw new Error(`${OVERLAY_PATH} must be an array of glossary entries (or an object with "terms" or "entries").`);
  }
  return candidate;
}

function readArtifacts(): Record<string, { rel: string; mime: string; size: number; base64: string }> {
  const out: Record<string, { rel: string; mime: string; size: number; base64: string }> = {};
  for (const rel of CAPTURE_FILES) {
    const abs = path.join(CAPTURES_DIR, ...rel.split('/'));
    if (!fs.existsSync(abs)) continue;
    const raw = fs.readFileSync(abs);
    out[rel] = {
      rel,
      mime: MIME_BY_EXT[path.extname(rel).toLowerCase()] ?? 'application/octet-stream',
      size: raw.byteLength,
      base64: raw.toString('base64'),
    };
  }
  return out;
}

export interface LocalFixturesOptions {
  /** Populates the capabilities/artifacts fixtures (mock API + unit tests). */
  mockEnabled: boolean;
}

export function localFixturesPlugin(options: LocalFixturesOptions): Plugin {
  let cached: { document: Record<string, unknown>; etag: string; bytes: number } | null = null;
  const ids = new Set<string>(Object.values(FIXTURE_MODULE_IDS));

  const capabilities = (): { document: Record<string, unknown>; etag: string; bytes: number } => {
    cached ??= readCapabilities();
    return cached;
  };

  return {
    name: 'local-fixtures',
    resolveId(id) {
      return ids.has(id) ? RESOLVED_PREFIX + id : null;
    },
    load(id) {
      if (!id.startsWith(RESOLVED_PREFIX)) return null;
      const moduleId = id.slice(RESOLVED_PREFIX.length);

      if (moduleId === FIXTURE_MODULE_IDS.guide || moduleId === FIXTURE_MODULE_IDS.board) {
        const file = path.join(projectRoot, moduleId === FIXTURE_MODULE_IDS.guide ? 'specs/02-geomeshy-gui.md' : 'KANBAN.md');
        this.addWatchFile(file);
        return `export default ${JSON.stringify(fs.readFileSync(file, 'utf8'))};`;
      }
      if (moduleId === FIXTURE_MODULE_IDS.root) {
        this.addWatchFile(OVERLAY_PATH);
        const overlay = JSON.stringify(readOverlay());
        if (!options.mockEnabled) {
          return (
            `export const glossaryOverlay = ${overlay};\n` +
            'export const capabilities = null;\n' +
            'export const capabilitiesEtag = null;\n' +
            'export const capabilitiesBytes = null;\n' +
            'export const artifacts = null;\n'
          );
        }
        const { document, etag, bytes } = capabilities();
        this.addWatchFile(CAPABILITIES_PATH);
        for (const rel of CAPTURE_FILES) { const file = path.join(CAPTURES_DIR, rel); if (fs.existsSync(file)) this.addWatchFile(file); }
        const { script_api: _omitted, ...core } = document;
        return (
          `export const glossaryOverlay = ${overlay};\n` +
          `export const capabilities = ${JSON.stringify(core)};\n` +
          `export const capabilitiesEtag = ${JSON.stringify(etag)};\n` +
          `export const capabilitiesBytes = ${bytes};\n` +
          `export const artifacts = ${JSON.stringify(readArtifacts())};\n`
        );
      }

      if (moduleId === FIXTURE_MODULE_IDS.scriptApi) {
        if (!options.mockEnabled) return 'export const scriptApi = null;\n';
        this.addWatchFile(CAPABILITIES_PATH);
        const { document } = capabilities();
        const scriptApi = (document as { script_api?: unknown }).script_api ?? null;
        return `export const scriptApi = ${JSON.stringify(scriptApi)};\n`;
      }

      return null;
    },
  };
}
