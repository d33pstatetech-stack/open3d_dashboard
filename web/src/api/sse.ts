/**
 * Server-sent events client (specs/01 Â§9.2/Â§9.3).
 *
 * Built on `fetch` rather than `EventSource` so a bearer token can travel in a header and
 * so reconnection is explicit. Resume uses both channels the server supports: the
 * `after_seq` query parameter and the `Last-Event-ID` header. Frames whose monotonic `id`
 * was already delivered are dropped, so a reconnect never duplicates a log line.
 */
import { authHeaders } from './token';
import { buildUrl, type QueryValue } from './client';
import { getTransport } from './transport';

export interface SseFrame {
  event: string;
  data: string;
  id: string | null;
}

export interface SseOptions {
  path: string;
  query?: Record<string, QueryValue>;
  /** Highest sequence already consumed; also sent as `after_seq`. */
  afterSeq?: number;
  signal?: AbortSignal;
  onEvent: (event: string, data: unknown, id: string | null) => void;
  onOpen?: () => void;
  onError?: (error: unknown, willRetry: boolean) => void;
  onClose?: (reason: 'done' | 'closed' | 'error' | 'aborted') => void;
  /** Terminal event names that end the stream without a retry. */
  terminalEvents?: string[];
  maxRetries?: number;
  retryBaseMs?: number;
}

export interface SseHandle {
  close(): void;
  readonly lastSeq: number;
}

/** Parses one SSE frame block (already split on a blank line). */
export function parseFrame(block: string): SseFrame | null {
  const lines = block.split('\n');
  let event = 'message';
  let id: string | null = null;
  const dataLines: string[] = [];
  for (const rawLine of lines) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line.length === 0 || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') dataLines.push(value);
    else if (field === 'id') id = value;
  }
  if (dataLines.length === 0 && event === 'message') return null;
  return { event, data: dataLines.join('\n'), id };
}

function safeJson(text: string): unknown {
  if (text.length === 0) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

const DEFAULT_TERMINAL = ['done'];

export function openSse(options: SseOptions): SseHandle {
  const controller = new AbortController();
  const terminal = new Set(options.terminalEvents ?? DEFAULT_TERMINAL);
  const maxRetries = options.maxRetries ?? 8;
  const retryBaseMs = options.retryBaseMs ?? 800;
  let lastSeq = options.afterSeq ?? 0;
  let closed = false;
  let retries = 0;

  const close = (): void => {
    if (closed) return;
    closed = true;
    controller.abort();
  };

  if (options.signal) {
    if (options.signal.aborted) close();
    else options.signal.addEventListener('abort', close, { once: true });
  }

  const run = async (): Promise<void> => {
    while (!closed) {
      let finished = false;
      try {
        const query: Record<string, QueryValue> = { ...(options.query ?? {}) };
        if (lastSeq > 0) query.after_seq = lastSeq;
        const url = buildUrl(options.path, query);
        const headers: Record<string, string> = {
          Accept: 'text/event-stream',
          'Cache-Control': 'no-cache',
          ...authHeaders(),
        };
        if (lastSeq > 0) headers['Last-Event-ID'] = String(lastSeq);

        const response = await getTransport()(url, {
          method: 'GET',
          headers,
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const willRetry = response.status >= 500 && retries < maxRetries;
          options.onError?.(
            new Error(`SSE ${response.status} ${response.statusText}`),
            willRetry,
          );
          if (!willRetry) {
            options.onClose?.('error');
            return;
          }
          retries += 1;
          await delay(retryBaseMs * 2 ** (retries - 1));
          continue;
        }


        options.onOpen?.();

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          buffer = buffer.replace(/\r\n/g, '\n');
          let boundary = buffer.indexOf('\n\n');
          while (boundary !== -1) {
            const block = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            const frame = parseFrame(block);
            if (frame) {
              const data = safeJson(frame.data);
              const implicit = data && typeof data === 'object' && 'seq' in data && (frame.event === 'stdout' || frame.event === 'stderr') ? data.seq : null;
              const numericId = frame.id === null ? typeof implicit === 'number' ? implicit : null : Number(frame.id);
              if (numericId !== null && Number.isFinite(numericId)) {
                if (numericId <= lastSeq) {
                  boundary = buffer.indexOf('\n\n');
                  continue;
                }
                lastSeq = numericId;
              }
              options.onEvent(frame.event, data, frame.id);
              if (terminal.has(frame.event)) {
                finished = true;
                break;
              }
            }
            boundary = buffer.indexOf('\n\n');
          }
          if (finished) break;
        }

        if (finished || closed) {
          options.onClose?.(closed ? 'aborted' : 'done');
          return;
        }
        // Stream ended without a terminal frame: the server closed it, so retry.
        if (retries >= maxRetries) {
          options.onError?.(new Error('SSE stream ended before a terminal event'), false);
          options.onClose?.('error');
          return;
        }
        retries += 1;
        await delay(retryBaseMs * 2 ** (retries - 1));
      } catch (error) {
        if (closed || (error instanceof DOMException && error.name === 'AbortError')) {
          options.onClose?.('aborted');
          return;
        }
        const willRetry = retries < maxRetries;
        options.onError?.(error, willRetry);
        if (!willRetry) {
          options.onClose?.('error');
          return;
        }
        retries += 1;
        await delay(retryBaseMs * 2 ** (retries - 1));
      }
    }
  };

  void run();

  return {
    close,
    get lastSeq() {
      return lastSeq;
    },
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
