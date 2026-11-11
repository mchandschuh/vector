import { describe, expect, it } from 'vitest';
import { temporalFailure, temporalSuccess } from '../../../src/core/temporal/contracts.js';
import { compareTemporalWatermarks, parseExplicitRelationshipAction, parseTemporalScope, parseTemporalWatermark, TemporalDtoParseError } from '../../../src/core/temporal/parsers.js';

describe('temporal DTO contracts', () => {
  it('accepts a closed scope and numerically orders core-issued watermarks', () => {
    expect(parseTemporalScope({ validAt: '2026-08-04T16:00:00Z', recordedAt: '2026-08-04T16:05:00Z', consistency: 'canonical', expectedWatermark: { namespace: 'payments', sourceSequence: '10' } })).toMatchObject({ consistency: 'canonical' });
    expect(compareTemporalWatermarks(parseTemporalWatermark({ namespace: 'payments', sourceSequence: '9' }), parseTemporalWatermark({ namespace: 'payments', sourceSequence: '10' }))).toBeLessThan(0);
  });
  it('rejects unknown fields, invalid scope combinations, lexical sequences, and cross-namespace ordering', () => {
    expect(() => parseTemporalScope({ recordedAt: 'x' })).toThrow(TemporalDtoParseError);
    expect(() => parseTemporalScope({ validAt: 'x', extra: true })).toThrow(TemporalDtoParseError);
    expect(() => parseTemporalWatermark({ namespace: 'n', sourceSequence: '01' })).toThrow(TemporalDtoParseError);
    expect(() => compareTemporalWatermarks({ namespace: 'a', sourceSequence: '1' }, { namespace: 'b', sourceSequence: '2' })).toThrow(TemporalDtoParseError);
  });
  it('requires an exact segment selector and a replacement only for replace actions', () => {
    expect(parseExplicitRelationshipAction({ kind: 'close', segment: { segmentId: 'seg_1' } })).toEqual({ kind: 'close', segment: { segmentId: 'seg_1' } });
    expect(() => parseExplicitRelationshipAction({ kind: 'replace', segment: { segmentId: 'seg_1' } })).toThrow(TemporalDtoParseError);
    expect(() => parseExplicitRelationshipAction({ kind: 'close', segment: { logicalId: 'wrong' } })).toThrow(TemporalDtoParseError);
  });
  it('uses the project success and failure envelopes for temporal contracts', () => {
    expect(temporalSuccess('relationships', { relationships: [] })).toEqual({ success: true, action: 'relationships', result: { relationships: [] } });
    expect(temporalFailure('temporal route unavailable', { code: 'TEMPORAL_ROUTE_UNAVAILABLE', message: 'unavailable', recovery: 'use a lifecycle route' })).toEqual({ success: false, action: 'temporal route unavailable', error: { code: 'TEMPORAL_ROUTE_UNAVAILABLE', message: 'unavailable', hint: 'use a lifecycle route' } });
  });
});
