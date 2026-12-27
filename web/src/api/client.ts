import { authHeaders } from './token';
import { ApiError, errorFromResponse, networkError } from './errors';
import { getTransport } from './transport';

export const API_BASE: string = (import.meta.env.VITE_API_BASE ?? '/api').replace(/\/$/, '');

export type QueryValue = string | number | boolean | null | undefined | Array<string | number>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Record<string, QueryValue>;
  /** JSON body; sets `Content-Type: application/json` as the origin check requires. */
  body?: unknown;
  /** multipart body (uploads only). */
  form?: FormData;
  signal?: AbortSignal;
  /** Sent as `If-None-Match`; a 304 response is returned with `status: 304`. */
  etag?: string | null;
  headers?: Record<string, string>;
  accept?: string;
}

export interface ApiResponse<T> {
  data: T | null;
  status: number;
  etag: string | null;
  headers: Headers;
}

export function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = path.startsWith('http') ? path : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, String(item));
    } else {
      params.set(key, String(value));
    }
  }
  const serialized = params.toString();
  return serialized ? `${url}${url.includes('?') ? '&' : '?'}${serialized}` : url;
}

async function readBody(response: Response, accept: string): Promise<unknown> {
  if (response.status === 204) return null;
  const contentType = response.headers.get('content-type') ?? '';
  if (accept === 'text' || (!contentType.includes('json') && contentType.startsWith('text/'))) {
    return response.text();
  }
  const text = await response.text();
  if (text.length === 0) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/** Single entry point for every JSON call; throws `ApiError` for any non-2xx response. */
export async function apiRequest<T = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResponse<T>> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: options.accept ?? 'application/json',
    ...authHeaders(),
    ...(options.headers ?? {}),
  };
  if (options.etag) headers['If-None-Match'] = options.etag;

  const init: RequestInit = { method, headers };
  if (options.form) {
    init.body = options.form;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  if (options.signal) init.signal = options.signal;

  const url = buildUrl(path, options.query);
  let response: Response;
  try {
    response = await getTransport()(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw networkError(error, url);
  }

  const body = await readBody(response, options.accept ?? 'application/json');
  if (!response.ok && response.status !== 304) {
    const fallback = typeof body === 'string' ? body : response.statusText;
    throw errorFromResponse(response.status, body, fallback);
  }

  return {
    data: response.status === 304 ? null : (body as T),
    status: response.status,
    etag: response.headers.get('etag'),
    headers: response.headers,
  };
}

export async function apiJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await apiRequest<T>(path, options);
  if (response.status === 204) return undefined as T;
  if (response.data === null) {
    throw new ApiError({ status: response.status, code: 'not_json', message: 'Empty response body' });
  }
  return response.data;
}

/** Returns the raw response (bytes) for file downloads and previews. */
export async function apiRaw(path: string, options: RequestOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { ...authHeaders(), ...(options.headers ?? {}) };
  const init: RequestInit = { method: options.method ?? 'GET', headers };
  if (options.signal) init.signal = options.signal;
  const url = buildUrl(path, options.query);
  let response: Response;
  try {
    response = await getTransport()(url, init);
  } catch (error) {
    throw networkError(error, url);
  }
  if (!response.ok) {
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      // keep raw text
    }
    throw errorFromResponse(response.status, parsed, response.statusText);
  }
  return response;
}

export async function apiBytes(path: string, options: RequestOptions = {}): Promise<ArrayBuffer> {
  const response = await apiRaw(path, options);
  return response.arrayBuffer();
}

export async function apiText(path: string, options: RequestOptions = {}): Promise<string> {
  const response = await apiRaw(path, { ...options, accept: 'text' });
  return response.text();
}
