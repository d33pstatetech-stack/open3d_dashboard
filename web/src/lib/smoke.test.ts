import { describe, expect, it } from 'vitest';
import { capabilities } from 'virtual:local-fixtures';

describe('local fixtures', () => {
  it('exposes the frozen capabilities document in mock/test mode', () => {
    expect(capabilities).not.toBeNull();
    expect((capabilities as Record<string, unknown>).schema_version).toBe('1.0.0');
  });
});