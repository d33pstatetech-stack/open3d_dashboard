import type { ErrorCode } from '@shared/contract';
import { asRecord, asText, isRecord } from '@/lib/guards';

export type ClientErrorCode = ErrorCode | 'network_error' | 'not_json' | 'unknown';

/** Every failure the UI can see, normalized from the frozen error envelope (specs/01 §5). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly details: Record<string, unknown>;
  readonly requestId: string | null;

  constructor(params: {
    status: number;
    code: ClientErrorCode;
    message: string;
    details?: Record<string, unknown>;
    requestId?: string | null;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details ?? {};
    this.requestId = params.requestId ?? null;
  }

  get isOf(): (...codes: ClientErrorCode[]) => boolean {
    return (...codes) => codes.includes(this.code);
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Reads `{ error: { code, message, details, request_id } }`; falls back to a generic error. */
export function errorFromResponse(status: number, body: unknown, fallbackText: string): ApiError {
  const envelope = isRecord(body) ? asRecord(body.error) : undefined;
  if (envelope) {
    return new ApiError({
      status,
      code: (asText(envelope.code) as ClientErrorCode | undefined) ?? 'unknown',
      message: asText(envelope.message) ?? fallbackText,
      details: asRecord(envelope.details) ?? {},
      requestId: asText(envelope.request_id) ?? null,
    });
  }
  return new ApiError({
    status,
    code: status === 404 ? 'not_found' : 'unknown',
    message: fallbackText || `HTTP ${status}`,
  });
}

export function networkError(error: unknown, path: string): ApiError {
  const message = error instanceof Error ? error.message : 'request failed';
  return new ApiError({ status: 0, code: 'network_error', message, details: { path } });
}

export interface ErrorSummary {
  code: ClientErrorCode | null;
  status: number | null;
  message: string;
  details: Record<string, unknown>;
  requestId: string | null;
}

/** Never throws; used by panels that must render something for any failure. */
export function summarizeError(error: unknown): ErrorSummary {
  if (isApiError(error)) {
    return {
      code: error.code,
      status: error.status,
      message: error.message,
      details: error.details,
      requestId: error.requestId,
    };
  }
  if (error instanceof Error) {
    return { code: null, status: null, message: error.message, details: {}, requestId: null };
  }
  return { code: null, status: null, message: 'Unexpected failure', details: {}, requestId: null };
}

/** Extracts `details.violations[]` from a validation_failed / rejected payload. */
export function violationsFrom(details: Record<string, unknown> | undefined): Array<{
  param_id?: string;
  code: string;
  message: string;
}> {
  const raw = details?.violations;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const code = asText(entry.code) ?? 'invalid_value';
    const message = asText(entry.message) ?? code;
    const paramId = asText(entry.param_id);
    return [{ code, message, ...(paramId ? { param_id: paramId } : {}) }];
  });
}