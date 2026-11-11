import { describe, expect, it } from 'vitest';

function hasForbiddenAuthorityKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasForbiddenAuthorityKey);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, child]) => {
    if (key === 'finalized' || key === 'executionEvidence') return child !== false;
    return /selectedTechnology|selectedOption|approved|readiness|evidence|dispatch/i.test(key) || hasForbiddenAuthorityKey(child);
  });
}

describe('P9-76 live result authority proof', () => {
  it('accepts canonical explicit-false safety fields without accepting authority', () => {
    expect(hasForbiddenAuthorityKey({ authoritative: false, persisted: false, finalized: false, executionEvidence: false })).toBe(false);
  });

  it('rejects positive or unrelated authority-like fields', () => {
    expect(hasForbiddenAuthorityKey({ finalized: true })).toBe(true);
    expect(hasForbiddenAuthorityKey({ executionEvidence: true })).toBe(true);
    expect(hasForbiddenAuthorityKey({ approved: false })).toBe(true);
    expect(hasForbiddenAuthorityKey({ nested: { dispatch: false } })).toBe(true);
  });
});