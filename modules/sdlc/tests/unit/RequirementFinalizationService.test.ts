import { describe, expect, it, vi } from 'vitest';
import { RequirementFinalizationService } from '../../src/RequirementFinalizationService.mjs';

const namespace = 'team';
const requirement = { namespace, logicalId: 'requirement.reader', recordId: 'requirement-v1', version: 1 };
const product = { namespace, logicalId: 'product.reader', recordId: 'product-v1', version: 1 };
const source = { namespace, logicalId: 'intention.reader', recordId: 'intention-v1', version: 1 };
const criterion = { id: 'AC-1-mark-finished', statement: 'The reader can mark a book finished.' };
const allocator = { logicalType: 'criterion-allocator', payload: { allocations: [{ criterionId: criterion.id }] } };

function fixture() {
  const records = {
    getHistory: vi.fn(async (logicalId: string) => {
      if (logicalId === requirement.logicalId) return [{ ...requirement, logicalType: 'requirement', isCurrent: true, payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [criterion] } }];
      if (logicalId === product.logicalId) return [{ ...product, logicalType: 'product', isCurrent: true, payload: { status: 'draft' } }];
      if (logicalId.startsWith('criterion-allocator:')) return [{ logicalType: 'criterion-allocator', isCurrent: true, ...allocator }];
      if (logicalId === source.logicalId) return [{ ...source, logicalType: 'intention', isCurrent: true }];
      return [];
    }),
    get: vi.fn(async (logicalId: string) => {
      if (logicalId === requirement.logicalId) return { ...requirement, logicalType: 'requirement', currentVersion: 1, currentRecordId: requirement.recordId, payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [criterion] } };
      if (logicalId === product.logicalId) return { ...product, logicalType: 'product', currentVersion: 1, currentRecordId: product.recordId, payload: { status: 'draft' } };
      if (logicalId.startsWith('criterion-allocator:')) return { logicalType: 'criterion-allocator', ...allocator };
      if (logicalId === source.logicalId) return { ...source, logicalType: 'intention' };
      return null;
    }),
  };
  const mutationPlans = { execute: vi.fn(async () => ({ operationReceipts: [{ ref: 'requirement-successor', op: 'update-record', resultId: 'requirement-v2' }] })) };
  return { service: new RequirementFinalizationService(records, mutationPlans), records, mutationPlans };
}

function input(overrides: Record<string, unknown> = {}) { return { requirementRef: requirement, productRef: product, criteria: [criterion], sourceRefs: [source], authority: { kind: 'human', id: 'owner' }, sourceIdempotencyKey: 'finalize-1', ...overrides }; }

describe('P9-17 deterministic requirement finalization', () => {
  it('submits one CAS successor plan with approved status and provenance', async () => {
    const { service, mutationPlans } = fixture();
    const result = await service.finalize(input(), { namespace });
    expect(result).toMatchObject({ status: 'finalized', persisted: true, authoritative: true, requirement: { predecessor: requirement, successorVersion: 2 } });
    expect(mutationPlans.execute).toHaveBeenCalledOnce();
    expect(mutationPlans.execute.mock.calls[0][0].operations[0].input.expectedVersion).toBe(1);
    expect(mutationPlans.execute.mock.calls[0][0].operations[0].input.payload.status).toBe('approved');
  });

  it('rejects agent authority before mutation', async () => {
    const { service, mutationPlans } = fixture();
    await expect(service.finalize(input({ authority: { kind: 'agent', id: 'planner' } }), { namespace })).rejects.toMatchObject({ reasonCode: 'AUTHORITY_INVALID' });
    expect(mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('rejects an unallocated criterion before mutation', async () => {
    const { service, mutationPlans } = fixture();
    await expect(service.finalize(input({ criteria: [{ id: 'AC-9-invented', statement: 'Invented.' }] }), { namespace })).rejects.toMatchObject({ reasonCode: 'CRITERION_NOT_ALLOCATED' });
    expect(mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('maps generic stale CAS and idempotency conflicts', async () => {
    const stale = fixture();
    stale.mutationPlans.execute.mockRejectedValueOnce(Object.assign(new Error('stale'), { code: 'VERSION_CONFLICT' }));
    await expect(stale.service.finalize(input(), { namespace })).rejects.toMatchObject({ reasonCode: 'VERSION_CONFLICT' });
    const conflict = fixture();
    conflict.mutationPlans.execute.mockRejectedValueOnce(Object.assign(new Error('conflict'), { code: 'MUTATION_PLAN_CONFLICT' }));
    await expect(conflict.service.finalize(input(), { namespace })).rejects.toMatchObject({ reasonCode: 'IDEMPOTENCY_CONFLICT' });
  });
});