import type { FailureKind, Job, JobArtifact, JobState } from '@shared/contract';
import type { ResolvedPositional } from './api';

/**
 * The frozen `Job` plus the optional fields specs/01 §8.3 shows in its example payload
 * (positionals, params, out, artifacts, warnings, origin, byte counters, parsed result).
 * Every addition is optional, so a server that returns only the frozen shape still works.
 */
export interface JobView extends Job {
  positionals?: ResolvedPositional[];
  params?: Record<string, { value: unknown; source: string; locked?: boolean }>;
  out?: { path: string | null; kind: 'dir' | 'file' | 'none' } | null;
  artifacts?: JobArtifact[];
  warnings?: string[];
  confirmed_untrusted?: boolean;
  origin?: { kind: string; ref?: string | null };
  stdout_bytes?: number;
  stderr_bytes?: number;
  result_json?: unknown;
  result_text?: string | null;
  details?: Record<string, unknown>;
}

export interface JobLogPage {
  items: Array<{ seq: number; stream: 'stdout' | 'stderr'; t_ms: number; line: string; truncated: boolean }>;
  next_after_seq: number | null;
}

export type { FailureKind, JobState };