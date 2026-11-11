import { describe, expect, it, vi } from 'vitest';
import { AtomicCriterionRequirementMutationService } from '../../src/AtomicCriterionRequirementMutationService.mjs';

const namespace = 'team';
const product = { namespace, logicalId: 'product.product' };
const allocator = { logicalType: 'criterion-allocator', recordKind: 'system', logicalId: 'criterion-allocator:team:product.product', namespace, currentVersion: 1, currentRecordId: 'allocator-v1', payload: { kind: 'criterion-allocator-state', productScope: product, nextNumber: 1, allocationPolicyVersion: 'phase09-criterion-allocator@1.0.0', maxRetries: 3, allocations: [] } };
const productRecord = { logicalType: 'product', logicalId: product.logicalId, namespace, currentVersion: 1, currentRecordId: 'product-v1', payload: { status: 'draft' } };
const input = { productScope: product, statement: 'The application starts without an error.', sourceIdempotencyKey: 'atomic/key:1', requirementKind: 'functional', title: 'Startup requirement', actorId: 'service' };

function records(logicalType = 'product') { return { get: vi.fn(async (logicalId: string) => logicalId.startsWith('criterion-allocator:') ? allocator : { ...productRecord, logicalType }) }; }
function mutationPlans() { const plans: any[] = []; return { plans, execute: vi.fn(async (plan: any) => { plans.push(plan); return { operationReceipts: plan.operations.map((operation: any) => ({ ref: operation.ref, op: operation.op, resultId: `${operation.ref}-v1` })) }; }) }; }

describe('P9-14 atomic criterion requirement mutation', () => {
  it('submits one idempotent plan containing requirement creation, allocator CAS update, and governed product decomposition', async () => {
    const store = records(); const plans = mutationPlans();
    const result = await new AtomicCriterionRequirementMutationService(store, plans).mutate(input, { namespace });
    expect(result).toMatchObject({ status: 'created', persisted: true, criterion: { criterionId: 'AC-1-the-application-starts-without-an-error' } });
    expect(plans.plans).toHaveLength(1);
    expect(plans.plans[0].operations.map((operation: any) => operation.op)).toEqual(['create-record', 'update-record', 'create-relationship']);
    expect(plans.plans[0].operations[0].input.payload.acceptanceCriteria[0].id).toBe(result.criterion.criterionId);
    expect(plans.plans[0].operations[0].input.logicalId).toMatch(/^requirement-[0-9a-f]{32}$/);
    expect(result.requirement.logicalId).toBe(plans.plans[0].operations[0].input.logicalId);
    expect(plans.plans[0].operations[1].input.expectedVersion).toBe(1);
    expect(plans.plans[0].operations[2].input.predicate).toBe('decomposes');
    expect(plans.plans[0].idempotency.sourceAuthority).toBe('sdlc-atomic-criterion-requirement');
  });

  it('derives the same identifier-safe requirement identity for an exact retry', async () => {
    const firstPlans = mutationPlans();
    const secondPlans = mutationPlans();
    await new AtomicCriterionRequirementMutationService(records(), firstPlans).mutate(input, { namespace });
    await new AtomicCriterionRequirementMutationService(records(), secondPlans).mutate(input, { namespace });
    expect(firstPlans.plans[0].operations[0].input.logicalId).toBe(secondPlans.plans[0].operations[0].input.logicalId);
  });

  it('rebuilds the complete plan after a bounded allocator CAS conflict', async () => {
    const store = records();
    let currentAllocator = allocator;
    let attempts = 0;
    store.get = vi.fn(async (logicalId: string) => logicalId.startsWith('criterion-allocator:') ? currentAllocator : productRecord);
    const execute = vi.fn(async (plan: any) => {
      attempts += 1;
      if (attempts === 1) {
        currentAllocator = { ...allocator, currentVersion: 2, currentRecordId: 'allocator-v2', payload: { ...allocator.payload, nextNumber: 2, allocations: [{ criterionId: 'AC-1-competitor', statement: 'Competitor.', sourceIdempotencyKey: 'competitor', requestDigest: `sha256:${'1'.repeat(64)}` }] } };
        throw Object.assign(new Error('stale'), { code: 'VERSION_CONFLICT' });
      }
      return { operationReceipts: plan.operations.map((operation: any) => ({ ref: operation.ref, op: operation.op, resultId: `${operation.ref}-v2` })) };
    });
    const result = await new AtomicCriterionRequirementMutationService(store, { execute }).mutate(input, { namespace });
    expect(result.criterion.criterionId).toBe('AC-2-the-application-starts-without-an-error');
    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute.mock.calls[1][0].operations[1].input.expectedVersion).toBe(2);
  });

  it('maps generic idempotency conflict without creating a second plan result', async () => {
    const store = records(); const execute = vi.fn(async () => { throw Object.assign(new Error('conflict'), { code: 'MUTATION_PLAN_CONFLICT' }); });
    await expect(new AtomicCriterionRequirementMutationService(store, { execute }).mutate(input, { namespace })).rejects.toMatchObject({ reasonCode: 'IDEMPOTENCY_CONFLICT' });
    expect(execute).toHaveBeenCalledOnce();
  });

  it('preserves exact replay semantics when the allocator already contains the source key', async () => {
    const store = records(); const plans = mutationPlans();
    const service = new AtomicCriterionRequirementMutationService(store, plans);
    const first = await service.mutate(input, { namespace });
    const replay = await service.mutate(input, { namespace });
    expect(replay).toMatchObject({ status: 'created', persisted: true });
    expect(replay.receipt).toEqual(first.receipt);
    expect(plans.execute).toHaveBeenCalledTimes(2);
  });

  it('rejects a non-feature product before opening a mutation plan', async () => {
    const store = { get: vi.fn(async (logicalId: string) => logicalId.startsWith('criterion-allocator:') ? allocator : { ...productRecord, logicalType: 'feature' }) };
    const plans = mutationPlans();
    await expect(new AtomicCriterionRequirementMutationService(store, plans).mutate(input, { namespace })).rejects.toMatchObject({ reasonCode: 'PRODUCT_INVALID' });
    expect(plans.execute).not.toHaveBeenCalled();
  });

  it('rejects a missing product before reading allocator state', async () => {
    const get = vi.fn(async () => { throw Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); });
    const plans = mutationPlans();
    await expect(new AtomicCriterionRequirementMutationService({ get }, plans).mutate(input, { namespace })).rejects.toMatchObject({ reasonCode: 'PRODUCT_INVALID' });
    expect(get).toHaveBeenCalledOnce();
    expect(plans.execute).not.toHaveBeenCalled();
  });
});