/**
 * Bearer token store for a non-loopback bind (specs/01 §3, specs/07 §1).
 *
 * Loopback is the supported configuration and needs no token. When the app is reached
 * through a token-protected bind the user pastes the token here; it is stored in
 * `localStorage` (never bundled, never sent anywhere except this app's own API) and the
 * shell shows a loud banner while it is set.
 */
const STORAGE_KEY = '3dcp.authToken';

let cached: string | null | undefined;

export function getAuthToken(): string | null {
  if (cached !== undefined) return cached;
  try {
    cached = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    cached = null;
  }
  return cached;
}

export function setAuthToken(token: string | null): void {
  cached = token && token.length > 0 ? token : null;
  try {
    if (cached) window.localStorage.setItem(STORAGE_KEY, cached);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable: the token stays in memory for this tab only.
  }
}

export function hasAuthToken(): boolean {
  return Boolean(getAuthToken());
}

export function authHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}