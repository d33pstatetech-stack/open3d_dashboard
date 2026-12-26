/**
 * Transport selection.
 *
 * The real transport is `fetch`. The in-browser mock (`src/api/mock.ts`) is installed
 * **only** when `VITE_API_MOCK=1` is present at build/dev time, and the selection is
 * visible in the UI. There is no fallback: if the API is unreachable the panels render
 * their setup/error states instead of pretending to have data.
 */
export type Transport = (input: string, init?: RequestInit) => Promise<Response>;

const httpTransport: Transport = (input, init) => fetch(input, init);

let active: Transport | null = null;

export const MOCK_API_ENABLED: boolean = import.meta.env.VITE_API_MOCK === '1';

export function getTransport(): Transport {
  return active ?? httpTransport;
}

export function setTransport(transport: Transport | null): void {
  active = transport;
}

export interface MockInstallResult {
  installed: boolean;
  reason?: string;
}

export async function installMockApiIfRequested(): Promise<MockInstallResult> {
  if (!MOCK_API_ENABLED) return { installed: false, reason: 'VITE_API_MOCK is not "1"' };
  try {
    const { createMockTransport } = await import('./mock');
    setTransport(createMockTransport());
    return { installed: true };
  } catch (error) {
    return {
      installed: false,
      reason: error instanceof Error ? error.message : 'mock transport failed to load',
    };
  }
}