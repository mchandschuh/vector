import { describe, expect, it, vi } from 'vitest';
import { createFeatureFinalizeCommands } from '../../src/FeatureFinalizeCommands.mjs';

const featureRef = { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 };
const reviewRef = { namespace: 'team', logicalId: 'review.portal', recordId: 'review-v1', version: 1 };
const input = (overrides = {}) => ({ sourceAuthority: 'product-owner', sourceIdempotencyKey: 'feature-finalize-v1', featureRef, acceptedReviewRef: reviewRef, authority: { kind: 'human', id: 'owner.alice' }, finalizationPolicy: 'phase09-feature-finalization@1.0.0', ...overrides });
const context = (overrides = {}) => {
  const featureRecord = { ...featureRef, logicalType: 'feature', isCurrent: true, payload: { status: 'draft', owner: 'owner' } };
  const reviewRecord = { ...reviewRef, logicalType: 'review', isCurrent: true, payload: { disposition: 'approved', reviewer: { kind: 'human', id: 'owner.alice' }, reviewedRefs: [featureRef] } };
  return {
    namespace: 'team',
    dryRun: false,
    records: { getHistory: vi.fn(async (logicalId: string) => logicalId === 'feature.portal' ? [featureRecord] : logicalId === 'review.portal' ? [reviewRecord] : []) },
    mutationPlans: { validate: vi.fn(async () => ({})), execute: vi.fn(async () => ({ operationReceipts: [{ ref: 'feature_successor', op: 'update-record', resultId: 'feature-v2' }] })) },
    ...overrides,
  };
};

describe('B0051 separately authorized feature finalization', () => {
  it('creates an active immutable successor with exact predecessor/review provenance', async () => {
    const [command] = createFeatureFinalizeCommands(); const read = context(); const originalGetHistory = read.records.getHistory; read.records.getHistory = vi.fn(async (logicalId: string) => { if (logicalId === 'feature.portal' && read.records.getHistory.mock.calls.length > 2) return [{ ...featureRef, recordId: 'feature-v2', version: 2, logicalType: 'feature', isCurrent: true, payload: { status: 'active' } }]; return originalGetHistory(logicalId); }); const result = await command.run(input(), read); const plan = read.mutationPlans.execute.mock.calls[0][0];
    expect(result).toMatchObject({ status: 'created', persisted: true, refs: [{ recordId: 'feature-v2', version: 2 }, reviewRef] });
    expect(plan.operations[0]).toMatchObject({ op: 'update-record', namespace: 'team', logicalId: 'feature.portal', input: { expectedVersion: 1, payload: { status: 'active', extensions: { 'sdlc.feature-finalization': { predecessor: featureRef, acceptedReview: reviewRef, authority: { kind: 'human', id: 'owner.alice' } } } } } });
    expect(plan.operations).toHaveLength(1);
  });
  it('rejects stale feature, unaccepted review, and agent/policy mismatch before mutation', async () => {
    const [command] = createFeatureFinalizeCommands();
    const stale = context({ records: { getHistory: vi.fn(async (logicalId: string) => logicalId === 'feature.portal' ? [{ ...featureRef, recordId: 'feature-v2', version: 2, logicalType: 'feature', isCurrent: true, payload: { status: 'draft' } }] : [{ ...reviewRef, logicalType: 'review', isCurrent: true, payload: { disposition: 'approved', reviewer: { kind: 'human', id: 'owner.alice' }, reviewedRefs: [featureRef] } }]) } });
    await expect(command.run(input(), stale)).rejects.toMatchObject({ details: { aggregate: { issues: [expect.objectContaining({ code: 'REFERENCE_STALE' })] } } });
    const unaccepted = context({ records: { getHistory: vi.fn(async (logicalId: string) => logicalId === 'feature.portal' ? [{ ...featureRef, logicalType: 'feature', isCurrent: true, payload: { status: 'draft' } }] : [{ ...reviewRef, logicalType: 'review', isCurrent: true, payload: { disposition: 'commented', reviewer: { kind: 'human', id: 'owner.alice' }, reviewedRefs: [featureRef] } }]) } });
    await expect(command.run(input(), unaccepted)).rejects.toMatchObject({ details: { aggregate: { issues: [expect.objectContaining({ code: 'REVIEW_NOT_ACCEPTED' })] } } });
    const agent = context(); await expect(command.run(input({ authority: { kind: 'agent', id: 'agent.one' } }), agent)).rejects.toMatchObject({ details: { aggregate: { issues: [expect.objectContaining({ code: 'FINALIZATION_INPUT_INVALID' })] } } });
  });
  it('dry-runs without updating the feature and maps replay conflicts', async () => {
    const [command] = createFeatureFinalizeCommands(); const dry = context({ dryRun: true }); await expect(command.run(input(), dry)).resolves.toMatchObject({ status: 'planned', persisted: false, dryRun: true }); expect(dry.mutationPlans.execute).not.toHaveBeenCalled();
    const conflict = context({ mutationPlans: { validate: vi.fn(async () => ({})), execute: vi.fn(async () => { throw Object.assign(new Error('conflict'), { code: 'MUTATION_PLAN_CONFLICT' }); }) } }); await expect(command.run(input(), conflict)).rejects.toMatchObject({ details: { aggregate: { code: 'SDLC_AGGREGATE_CONFLICT', nextAction: 'use-new-idempotency-key' } } });
  });
});