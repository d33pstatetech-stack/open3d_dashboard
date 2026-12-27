/**
 * Frozen error envelope (specs/01-architecture.md section 5) and the HTTP status
 * for every frozen `error.code`.
 */
import type { ErrorCode } from "../contract.js";
import { newId } from "./ids.js";

export const STATUS_BY_CODE: Record<ErrorCode, number> = {
  bad_request: 400,
  validation_failed: 422,
  unknown_command: 400,
  unknown_parameter: 400,
  invalid_value: 422,
  missing_positional: 400,
  too_many_positionals: 400,
  not_found: 404,
  conflict: 409,
  no_writable_root: 409,
  root_not_writable: 403,
  protected_path: 403,
  path_outside_root: 403,
  symlink_escape: 403,
  root_not_found: 404,
  unsupported_media_type: 415,
  payload_too_large: 413,
  tool_unavailable: 409,
  tool_disabled: 409,
  invalid_capabilities: 422,
  job_not_found: 404,
  job_terminal: 409,
  timeout: 504,
  cancelled: 409,
  spawn_failed: 500,
  runner_error: 500,
  ssrf_blocked: 400,
  untrusted_script_confirmation_required: 409,
  secret_missing: 409,
  llm_unconfigured: 409,
  system1_unconfigured: 409,
  export_blocked: 409,
  internal_error: 500,
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown>;
  readonly status: number;

  constructor(code: ErrorCode, message: string, details: Record<string, unknown> = {}, status?: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.details = details;
    this.status = status ?? STATUS_BY_CODE[code];
  }
}

export interface ErrorBody {
  error: { code: ErrorCode; message: string; details: Record<string, unknown>; request_id: string };
}

/** Build the frozen envelope. Never include secrets in `message` or `details`. */
export function errorBody(code: ErrorCode, message: string, details: Record<string, unknown>, requestId: string): ErrorBody {
  return { error: { code, message, details, request_id: requestId } };
}

export function errorResponse(err: ApiError, requestId: string): Response {
  return new Response(JSON.stringify(errorBody(err.code, err.message, err.details, requestId)), {
    status: err.status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const message = err instanceof Error ? err.message : String(err);
  return new ApiError("internal_error", "internal error", { reason: sanitizeMessage(message) });
}

/** Defence in depth: never let a long or secret-looking string reach the client. */
function sanitizeMessage(message: string): string {
  const trimmed = message.length > 300 ? `${message.slice(0, 300)}...` : message;
  return trimmed.replace(/[A-Za-z0-9_\-]{24,}/g, "[redacted]");
}

export function requestIdHeader(id: string = newId("req")): string {
  return id;
}