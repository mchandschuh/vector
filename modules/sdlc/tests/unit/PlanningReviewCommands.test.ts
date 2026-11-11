import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { createPlanningReviewCommands, planningReviewCommandSchema } from '../../src/PlanningReviewCommands.mjs';

const featureRef = { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 };
const snapshotRef = { namespace: 'team', logicalId: 'snapshot.portal', recordId: 'snapshot-v1', version: 1 };
const input = (overrides = {}) => ({ sourceAuthority: 'agent-planner', sourceIdempotencyKey: 'review-portal-v1', reviewedRefs: [featureRef], round: 1, reviewer: { kind: 'human', id: 'reviewer.alice' }, reviewedAt: '2026-10-01T00:00:00Z', disposition: 'commented', completeness: 'complete', ...overrides });
const current = (ref: typeof featureRef, logicalType: string) => ({ ...ref, logicalType, isCurrent: true });
const context = (overrides = {}) => ({ namespace: 'team', dryRun: false, records: { getHistory: vi.fn(async (logicalId: string) => logicalId === 'feature.portal' ? [current(featureRef, 'feature')] : logicalId === 'snapshot.portal' ? [current(snapshotRef, 'code-snapshot')] : [{ namespace: 'team', logicalId, recordId: logicalId.startsWith('review_') ? 'review-v1' : `${logicalId}-v1`, version: 1, logicalType: 'review', isCurrent: true }]) }, mutationPlans: { validate: vi.fn(async () => ({})), execute: vi.fn(async () => ({ operationReceipts: [{ ref: 'review', op: 'create-record', resultId: 'review-v1' }, { ref: 'review_of_0', op: 'create-assertion', resultId: 'assertion-v1' }] })) }, ...overrides });

describe('B0051 planning-scoped feature review', () => {
  it('compiles its closed schema and executable negative examples', () => {
    const validator = new SchemaValidator();
    validator.assertCompilable(planningReviewCommandSchema);
    for (const example of planningReviewCommandSchema['x-negativeExamples']) expect(validator.validate(planningReviewCommandSchema, example.data).valid, example.name).toBe(false);
  });

  it('reviews exact planning targets without requiring a code snapshot and creates reviewOf assertions', async () => {
    const [command] = createPlanningReviewCommands();
    const read = context();
    const result = await command.run(input(), read);
    const plan = read.mutationPlans.execute.mock.calls[0][0];
    expect(result).toMatchObject({ status: 'created', persisted: true, refs: [expect.objectContaining({ logicalId: expect.stringMatching(/^review_/) }), featureRef] });
    expect(plan.operations[0]).toMatchObject({ op: 'create-record', ref: 'review', input: { logicalType: 'review', payload: { reviewedRefs: [featureRef] } } });
    expect(plan.operations[1]).toMatchObject({
      op: 'create-assertion',
      ref: 'review_of_0',
      input: {
        predicate: 'reviewOf',
        category: 'evidentiary',
        source: { ref: 'review' },
        target: featureRef,
        definition: expect.objectContaining({ definitionLogicalId: 'relationship_definition_sdlc_review_of', definitionVersion: 1 }),
      },
    });
    expect(plan.operations.some((operation: { op: string; ref: string }) => operation.op === 'update-record' || operation.ref.includes('finalize'))).toBe(false);
  });

  it('produces a review payload accepted by the installed persisted review schema', async () => {
    const [command] = createPlanningReviewCommands();
    const read = context();
    await command.run(input(), read);
    const operation = read.mutationPlans.execute.mock.calls[0][0].operations[0];
    const commonTypes = JSON.parse(readFileSync(resolve(process.cwd(), 'modules/core/schemas/common-types/core-common-types.schema.json'), 'utf8'));
    const reviewDefinition = JSON.parse(readFileSync(resolve(process.cwd(), 'modules/sdlc/schemas/definitions/records/sdlc-record-review.definition.json'), 'utf8'));
    const validator = new SchemaValidator({ trustedSchemas: [commonTypes] });
    expect(validator.validate(reviewDefinition.payload.jsonSchema, { title: operation.input.title, payload: operation.input.payload, metadata: { timestamp: '2026-10-01T00:00:00Z' } })).toMatchObject({ valid: true, errors: [] });
  });

  it('supports an optional exact code snapshot while retaining planning targets', async () => {
    const [command] = createPlanningReviewCommands();
    const read = context();
    await command.run(input({ reviewedSnapshot: snapshotRef }), read);
    const review = read.mutationPlans.execute.mock.calls[0][0].operations[0].input;
    expect(review.payload).toMatchObject({ reviewedRefs: [featureRef], reviewedSnapshot: snapshotRef });
    expect(read.records.getHistory).toHaveBeenCalledWith('snapshot.portal', 'team');
  });

  it('rejects agent approval and unsupported target types before planning', async () => {
    const [command] = createPlanningReviewCommands();
    const approved = context();
    await expect(command.run(input({ disposition: 'approved', reviewer: { kind: 'agent', id: 'agent.one' } }), approved)).rejects.toMatchObject({ details: { aggregate: { nextAction: 'request-human-review', issues: [expect.objectContaining({ code: 'REVIEW_APPROVAL_REQUIRES_HUMAN' })] } } });
    expect(approved.mutationPlans.validate).not.toHaveBeenCalled();
    const unsupported = context({ records: { getHistory: vi.fn(async () => [current(featureRef, 'repository')]) } });
    await expect(command.run(input(), unsupported)).rejects.toMatchObject({ details: { aggregate: { issues: [expect.objectContaining({ code: 'REVIEW_TARGET_TYPE_INVALID' })] } } });
    expect(unsupported.mutationPlans.validate).not.toHaveBeenCalled();
  });

  it('dry-runs without execute or feature mutation', async () => {
    const [command] = createPlanningReviewCommands();
    const read = context({ dryRun: true });
    await expect(command.run(input(), read)).resolves.toMatchObject({ status: 'planned', persisted: false, dryRun: true });
    expect(read.mutationPlans.validate).toHaveBeenCalledOnce();
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });
});