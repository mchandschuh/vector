import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { aggregateErrorSchema, aggregateResultSchema, normalizeAggregateError, normalizeAggregateResult } from '../../src/AggregateCommandContract.mjs';

const fingerprint = `sha256:${'a'.repeat(64)}`;
const exactRef = { namespace: 'team', logicalId: 'feature.portal', recordId: 'rec_feature', version: 1 };
const result = () => ({ status: 'created', persisted: true, dryRun: false, replayed: false, operationCount: 1, planFingerprint: fingerprint, refs: [exactRef], children: [{ ref: 'feature', status: 'created', resultId: 'rec_feature' }], warnings: [], receipt: { operationReceipts: [{ ref: 'feature', op: 'create-record', resultId: 'rec_feature' }] } });

describe('SDLC aggregate command contract', () => {
  it('compiles closed result and error schemas and validates examples', () => {
    const validator = new SchemaValidator();
    validator.assertCompilable(aggregateResultSchema);
    validator.assertCompilable(aggregateErrorSchema);
    expect(validator.validate(aggregateResultSchema, result()).valid).toBe(true);
    expect(validator.validate(aggregateErrorSchema, { code: 'SDLC_AGGREGATE_INVALID', message: 'Fix input.', retryable: false, nextAction: 'fix-input', issues: [{ path: '/requirements/0/title', code: 'REQUIRED', message: 'Title required.' }] }).valid).toBe(true);
    for (const example of aggregateResultSchema['x-negativeExamples']) expect(validator.validate(aggregateResultSchema, example.data).valid).toBe(false);
    for (const example of aggregateErrorSchema['x-negativeExamples']) expect(validator.validate(aggregateErrorSchema, example.data).valid).toBe(false);
  });

  it('normalizes exact refs, receipts, and bounded result state', () => {
    expect(normalizeAggregateResult(result())).toMatchObject({ status: 'created', persisted: true, refs: [exactRef], receipt: { operationReceipts: [{ op: 'create-record' }] } });
    expect(normalizeAggregateResult({ ...result(), status: 'planned', persisted: false, dryRun: true, refs: [], receipt: undefined })).toMatchObject({ status: 'planned', persisted: false, dryRun: true });
  });

  it('rejects authority fields, inconsistent dry-run state, and unknown result fields', () => {
    expect(() => normalizeAggregateResult({ ...result(), approved: true })).toThrowError(expect.objectContaining({ reasonCode: 'AGGREGATE_RESULT_UNKNOWN_FIELD' }));
    expect(() => normalizeAggregateResult({ ...result(), dryRun: true })).toThrowError(expect.objectContaining({ reasonCode: 'DRY_RUN_PERSISTED' }));
    expect(() => normalizeAggregateResult({ ...result(), unexpected: true })).toThrowError(expect.objectContaining({ reasonCode: 'AGGREGATE_RESULT_UNKNOWN_FIELD' }));
  });

  it('normalizes actionable JSON Pointer errors and rejects invalid paths or actions', () => {
    expect(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'Fix input.', retryable: false, nextAction: 'fix-input', issues: [{ path: '/requirements/0/title', code: 'REQUIRED', message: 'Title required.', affectedRefs: [exactRef] }] })).toMatchObject({ nextAction: 'fix-input', issues: [{ path: '/requirements/0/title', affectedRefs: [exactRef] }] });
    expect(() => normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'Invalid.', retryable: false, nextAction: 'fix-input', issues: [{ path: '/bad/~2', code: 'INVALID', message: 'Invalid.' }] })).toThrowError(expect.objectContaining({ reasonCode: 'PATH_INVALID' }));
    expect(() => normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'Invalid.', retryable: false, nextAction: 'fix-input', issues: [{ path: '', code: 'INVALID', message: 'Invalid.' }], accepted: true })).toThrowError(expect.objectContaining({ reasonCode: 'AGGREGATE_ERROR_UNKNOWN_FIELD' }));
  });
});