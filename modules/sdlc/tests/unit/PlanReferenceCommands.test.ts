import { describe, expect, it, vi } from 'vitest';
import { createPlanReferenceCommands } from '../../src/PlanReferenceCommands.mjs';

const featureRef = { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 };
const aggregateInput = { aggregateKind: 'feature-create', input: { productRef: { namespace: 'team', logicalId: 'product.portal', recordId: 'product-v1', version: 1 }, membershipPredicate: 'contains', feature: { logicalId: 'feature.portal', title: 'Portal', payload: { status: 'draft' } }, requirements: [{ logicalId: 'requirement.portal', title: 'Portal works', payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-portal', statement: 'Portal works.' }] } }] } };
const records = { getHistory: vi.fn(async (logicalId: string) => [{ namespace: 'team', logicalId, recordId: logicalId === 'product.portal' ? 'product-v1' : logicalId === 'feature.portal' ? 'feature-v1' : `${logicalId}-v1`, version: 1, logicalType: logicalId.startsWith('feature') ? 'feature' : logicalId.startsWith('product') ? 'product' : 'requirement', isCurrent: true }]), list: vi.fn(async () => ({ records: [{ namespace: 'team', logicalId: 'feature.portal', currentVersion: 1, logicalType: 'feature' }], total: 1, limit: 100, offset: 0 })) };
const context = (overrides = {}) => ({ namespace: 'team', records, mutationPlans: { execute: vi.fn(), validate: vi.fn() }, ...overrides });

describe('B0051 plan explanation and reference resolution', () => {
  it('explains only trusted aggregate plans without execute or writes', async () => {
    const explain = createPlanReferenceCommands().find((command) => command.name === 'sdlc plan explain')!;
    const read = context();
    const result = await explain.run(aggregateInput, read);
    expect(result).toMatchObject({ status: 'explained', authoritative: false, persisted: false, planFingerprint: expect.stringMatching(/^sha256:/), plan: { physicalIds: 'unallocated' } });
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('rejects arbitrary raw plans through the trusted explanation input', async () => {
    const explain = createPlanReferenceCommands().find((command) => command.name === 'sdlc plan explain')!;
    await expect(explain.run({ operations: [{ op: 'delete-record' }] }, context())).rejects.toMatchObject({ details: { aggregate: { nextAction: 'fix-input' } } });
  });

  it('resolves exact refs and reports ambiguous logical lookups without selecting one', async () => {
    const resolve = createPlanReferenceCommands().find((command) => command.name === 'sdlc reference resolve')!;
    await expect(resolve.run({ exactRef: featureRef }, context())).resolves.toMatchObject({ status: 'resolved', logicalType: 'feature', current: true });
    const ambiguousRecords = { ...records, list: vi.fn(async () => ({ records: [{ namespace: 'team', logicalId: 'feature.portal', currentVersion: 1, logicalType: 'feature' }, { namespace: 'team', logicalId: 'feature.portal', currentVersion: 2, logicalType: 'feature' }], total: 2, limit: 100, offset: 0 })), getHistory: vi.fn(async () => [{ ...featureRef, logicalType: 'feature', isCurrent: true }]) };
    await expect(resolve.run({ logicalId: 'feature.portal' }, context({ records: ambiguousRecords }))).resolves.toMatchObject({ status: 'ambiguous', nextAction: 'inspect-aliases', candidates: expect.any(Array) });
    expect(records.getHistory).toHaveBeenCalled();
  });

  it('reports missing logical lookup and wrong/stale exact refs safely', async () => {
    const resolve = createPlanReferenceCommands().find((command) => command.name === 'sdlc reference resolve')!;
    const missing = context({ records: { ...records, list: vi.fn(async () => ({ records: [], total: 0, limit: 100, offset: 0 })) } });
    await expect(resolve.run({ logicalId: 'missing' }, missing)).resolves.toMatchObject({ status: 'missing', nextAction: 'create-missing-artifact' });
    const stale = context({ records: { ...records, getHistory: vi.fn(async () => [{ ...featureRef, recordId: 'feature-v2', version: 2, logicalType: 'feature', isCurrent: true }]) } });
    await expect(resolve.run({ exactRef: featureRef }, stale)).rejects.toMatchObject({ details: { aggregate: { issues: [expect.objectContaining({ code: 'REFERENCE_STALE' })] } } });
  });
});