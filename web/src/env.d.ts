/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `"1"` selects the in-browser mock API (see `src/api/mock.ts`). */
  readonly VITE_API_MOCK?: string;
  /** Optional API base; defaults to the same-origin `/api`. */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'virtual:local-fixtures' {
  /** `config/glossary-overlay.json` entries (possibly empty). */
  export const glossaryOverlay: unknown[];
  /** `docs/geomeshy-capabilities.json` minus `script_api`; `null` unless mock mode is on. */
  export const capabilities: Record<string, unknown> | null;
  export const capabilitiesEtag: string | null;
  export const capabilitiesBytes: number | null;
  /** Captured CLI artifacts keyed by capture-relative path; `null` unless mock mode is on. */
  export const artifacts: Record<
    string,
    { rel: string; mime: string; size: number; base64: string }
  > | null;
}

declare module 'virtual:local-fixtures/script-api' {
  /** The lazily loaded `script_api` section; `null` unless mock mode is on. */
  export const scriptApi: Record<string, unknown> | null;
}
declare module 'virtual:local-fixtures/guide' {
  const guide: string;
  export default guide;
}
declare module 'virtual:local-fixtures/board' {
  const board: string;
  export default board;
}
