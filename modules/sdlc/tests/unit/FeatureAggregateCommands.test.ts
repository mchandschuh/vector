import { describe, expect, it, vi } from 'vitest';
import { createFeatureCreateCommands } from '../../src/AggregateMutationCommands.mjs';

const productRef = { namespace: 'team', logicalId: 'product.portal', recordId: 'product-v1', version: 1 };
const input = () => ({ sourceAuthority: 'agent-planner', sourceIdempotencyKey: 'feature-portal-v1', input: { productRef, membershipPredicate: 'contains', feature: { logicalId: 'feature.portal', title: 'Portal', payload: { status: 'draft' } }, requirements: [{ logicalId: 'requirement.portal', title: 'Portal works', payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-portal', statement: 'Portal works.' }], invariants: [{ id: 'INV-portal', statement: 'No unsafe access.' }] } }] } });
const currentProduct = { ...productRef, logicalType: 'product', isCurrent: true };
const context = (overrides = {}) => ({ namespace: 'team', dryRun: false, records: { getHistory: vi.fn(async (logicalId: string) => logicalId === 'product.portal' ? [currentProduct] : [{ namespace: 'team', logicalId, recordId: `${logicalId}-v1`, version: 1, logicalType: logicalId.startsWith('feature') ? 'feature' : 'requirement', isCurrent: true }]) }, mutationPlans: { validate: vi.fn(async () => ({})), execute: vi.fn(async () => ({ operationReceipts: [{ ref: 'feature', op: 'create-record', resultId: 'feature.portal-v1' }, { ref: 'requirement_0', op: 'create-record', resultId: 'requirement.portal-v1' }, { ref: 'feature_contains_requirement_0', op: 'create-relationship', resultId: 'rel-1' }, { ref: 'product_contains_feature', op: 'create-relationship', resultId: 'rel-2' }] })) }, ...overrides });

describe('B0051 draft feature aggregate creation', () => {
  it('creates only contains relationships and keeps nested criteria/invariants in requirement payloads', async () => {
    const [command] = createFeatureCreateCommands();
    const read = context();
    const result = await command.run(input(), read);
    const plan = read.mutationPlans.execute.mock.calls[0][0];
    expect(result).toMatchObject({ status: 'created', persisted: true });
    expect(plan.operations.filter((operation: { op: string }) => operation.op === 'create-relationship').map((operation: { input: { predicate: string } }) => operation.input.predicate)).toEqual(['contains', 'contains']);
    expect(plan.operations.some((operation: { op: string }) => operation.op === 'create-relationship' && operation.input.predicate === 'decomposes')).toBe(false);
    expect(plan.operations.find((operation: { ref: string }) => operation.ref === 'requirement_0')?.input.payload.invariants).toEqual([{ id: 'INV-portal', statement: 'No unsafe access.' }]);
  });

  it('does not execute or allocate during feature dry-run', async () => {
    const [command] = createFeatureCreateCommands();
    const read = context({ dryRun: true });
    await expect(command.run(input(), read)).resolves.toMatchObject({ status: 'planned', persisted: false, dryRun: true });
    expect(read.mutationPlans.validate).toHaveBeenCalledOnce();
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('fails before plan validation when the exact product is stale or wrong type', async () => {
    const [command] = createFeatureCreateCommands();
    const stale = context({ records: { getHistory: vi.fn(async () => [{ ...currentProduct, recordId: 'product-v2', version: 2, isCurrent: true }]) } });
    await expect(command.run(input(), stale)).rejects.toMatchObject({ details: { aggregate: { issues: [expect.objectContaining({ code: 'REFERENCE_STALE' })] } } });
    expect(stale.mutationPlans.validate).not.toHaveBeenCalled();
    const wrongType = context({ records: { getHistory: vi.fn(async () => [{ ...currentProduct, logicalType: 'feature' }]) } });
    await expect(command.run(input(), wrongType)).rejects.toMatchObject({ details: { aggregate: { issues: [expect.objectContaining({ code: 'REFERENCE_TYPE_MISMATCH' })] } } });
    expect(wrongType.mutationPlans.validate).not.toHaveBeenCalled();
  });
});