import { describe, expect, it } from 'vitest';
import { diffTemporalRows } from '../../../src/core/temporal/TemporalDiffService.js';
const row = (id: string, state = 'active') => ({ segmentId: id, revisionId: 'r1', state, supportStatus: 'direct', sourceRecordId: 'a', targetRecordId: 'b', policyDigest: 'sha256:x', predicate: 'p', validTimeKind: 'known' as const });
describe('diffTemporalRows', () => {
  it('returns stable added/removed/changed structural identities without causal labels', () => expect(diffTemporalRows([row('b'), row('a')], [row('b', 'closed'), row('c')])).toEqual({ added: ['c:r1'], removed: ['a:r1'], changed: ['b:r1'], truncated: false }));
  it('marks bounded comparisons as truncated', () => expect(diffTemporalRows([row('a'), row('b')], [row('a'), row('c')], 1)).toEqual({ added: [], removed: [], changed: [], truncated: true }));
  it('enforces a positive bounded limit', () => expect(() => diffTemporalRows([], [], 0)).toThrow('TEMPORAL_SCOPE_INVALID'));
});