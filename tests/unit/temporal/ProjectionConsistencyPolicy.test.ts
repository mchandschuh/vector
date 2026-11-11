import { describe, expect, it } from 'vitest';
import { projectionConsistencyReceipt } from '../../../src/core/temporal/ProjectionConsistencyPolicy.js';
describe('projection consistency policy', () => {
  it('uses numeric sequences and exposes catch-up lag', () => expect(projectionConsistencyReceipt({ local: false, canonicalSourceSequence: '12', projectionSourceSequence: '9' })).toEqual(expect.objectContaining({ mode: 'asynchronous-catchup', status: 'lagging', canonicalFallback: true })));
  it('does not use lexical ordering for numeric source sequences', () => expect(projectionConsistencyReceipt({ local: false, canonicalSourceSequence: '10', projectionSourceSequence: '9' })).toEqual(expect.objectContaining({ status: 'lagging', canonicalFallback: true })));
  it('marks synchronous matching projection current', () => expect(projectionConsistencyReceipt({ local: true, canonicalSourceSequence: '12', projectionSourceSequence: '12' })).toEqual(expect.objectContaining({ mode: 'synchronous-local', status: 'current', canonicalFallback: false })));
  it('marks failed projection state as canonical-fallback-required', () => expect(projectionConsistencyReceipt({ local: false, canonicalSourceSequence: '12', projectionSourceSequence: '12', failed: true })).toEqual(expect.objectContaining({ status: 'failed', canonicalFallback: true })));
});