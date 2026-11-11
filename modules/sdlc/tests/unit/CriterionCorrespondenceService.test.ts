import { describe, expect, it, vi } from 'vitest';
import { CriterionCorrespondenceError, CriterionCorrespondenceService } from '../../src/CriterionCorrespondenceService.mjs';

const namespace = 'team';
const previousRequirement = { namespace, logicalId: 'requirement.reader', recordId: 'requirement-reader-v1', version: 1 };
const successorRequirement = { namespace, logicalId: 'requirement.reader', recordId: 'requirement-reader-v2', version: 2 };
const otherSuccessor = { namespace, logicalId: 'requirement.reader-v2', recordId: 'requirement-reader-v2-v1', version: 1 };
const rule = { id: 'explicit-criterion-correspondence', version: 'phase09-criterion-correspondence@1.0.0', approved: true };
const authority = { kind: 'human', id: 'product-owner' };
const productScope = { namespace, logicalId: 'feature.reader' };

function record(ref: any, statement: string, logicalType = 'requirement') {
  return { ...ref, logicalType, currentVersion: ref.version, currentRecordId: ref.recordId, payload: { kind: 'functional', acceptanceCriteria: [{ id: 'AC-1-mark-finished', statement }] } };
}

function fixture(overrides: { previous?: any; successor?: any; allocator?: any } = {}) {
  const previous = overrides.previous ?? record(previousRequirement, 'The reader can mark a book finished.');
  const successor = overrides.successor ?? record(successorRequirement, 'The reader can mark a book finished.');
  const allocator = overrides.allocator ?? { logicalType: 'criterion-allocator', payload: { allocations: [{ criterionId: 'AC-2-export-books' }] } };
  const history = new Map([[previousRequirement.logicalId, [previous]], [successorRequirement.logicalId, [previous, successor]], [otherSuccessor.logicalId, [overrides.successor ?? record(otherSuccessor, 'The reader can export books.')]], [`criterion-allocator:${namespace}:${productScope.logicalId}`, [allocator]]]);
  const records = { getHistory: vi.fn(async (logicalId: string) => history.get(logicalId) ?? []), get: vi.fn(async (logicalId: string) => history.get(logicalId)?.at(-1) ?? null) };
  const mutationPlans = { execute: vi.fn(async (plan: any) => ({ operationReceipts: plan.operations.map((operation: any) => ({ ref: operation.ref, op: operation.op, resultId: `${operation.ref}-receipt` })) })) };
  return { service: new CriterionCorrespondenceService(records, mutationPlans), records, mutationPlans };
}

function input(overrides: Record<string, unknown> = {}) {
  return { sourceIdempotencyKey: 'correspondence-1', previousRequirement, successorRequirement, previousCriterionId: 'AC-1-mark-finished', successorCriterionId: 'AC-1-mark-finished', disposition: 'retain', rule, authority, ...overrides };
}

describe('P9-15 criterion correspondence and successor semantics', () => {
  it('records explicit retention and marks old exact traceability stale', async () => {
    const { service, mutationPlans } = fixture();
    const result = await service.evaluate(input(), { namespace });
    expect(result).toMatchObject({ status: 'recorded', disposition: 'retain', retainedCriterionId: 'AC-1-mark-finished', traceability: { state: 'stale-requires-refresh', refreshRequired: true } });
    expect(result.supersedesRelationship).toBe(false);
    expect(mutationPlans.execute).toHaveBeenCalledOnce();
    expect(mutationPlans.execute.mock.calls[0][0].operations).toHaveLength(1);
  });

  it('rejects textual similarity or an unapproved rule without opening a mutation plan', async () => {
    const { service, mutationPlans } = fixture();
    await expect(service.evaluate(input({ rule: { id: 'similarity', version: 'model@1', approved: true } }), { namespace })).rejects.toMatchObject({ reasonCode: 'RULE_INVALID' });
    expect(mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('rejects retention when the criterion statement changes materially', async () => {
    const { service, mutationPlans } = fixture({ successor: record(successorRequirement, 'The reader can mark a book finished and export it.') });
    await expect(service.evaluate(input(), { namespace })).rejects.toMatchObject({ reasonCode: 'RETENTION_NOT_PROVEN' });
    expect(mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('requires a new allocated monotonic ID for material replacement and retains supersession provenance', async () => {
    const replacementSuccessor = { ...record(otherSuccessor, 'The reader can export books.'), payload: { kind: 'functional', acceptanceCriteria: [{ id: 'AC-2-export-books', statement: 'The reader can export books.' }] } };
    const { service, mutationPlans } = fixture({ successor: replacementSuccessor });
    const result = await service.evaluate(input({ successorRequirement: otherSuccessor, successorCriterionId: 'AC-2-export-books', disposition: 'replace', productScope }), { namespace });
    expect(result).toMatchObject({ disposition: 'replace', replacementCriterionId: 'AC-2-export-books', supersedesRelationship: true });
    expect(mutationPlans.execute.mock.calls[0][0].operations.map((operation: any) => operation.op)).toEqual(['create-record', 'create-assertion']);
    expect(mutationPlans.execute.mock.calls[0][0].operations[1].input).toMatchObject({ predicate: 'supersedes', category: 'evidentiary', definition: { definitionLogicalId: 'relationship_definition_sdlc_supersedes', definitionVersion: 2 } });
  });

  it('rejects a replacement ID that is not present in the monotonic allocator history', async () => {
    const replacementSuccessor = { ...record(otherSuccessor, 'The reader can export books.'), payload: { kind: 'functional', acceptanceCriteria: [{ id: 'AC-3-export-books', statement: 'The reader can export books.' }] } };
    const { service, mutationPlans } = fixture({ successor: replacementSuccessor });
    await expect(service.evaluate(input({ successorRequirement: otherSuccessor, successorCriterionId: 'AC-3-export-books', disposition: 'replace', productScope }), { namespace })).rejects.toMatchObject({ reasonCode: 'CRITERION_NOT_ALLOCATED' });
    expect(mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('rejects agent correspondence authority and preserves state', async () => {
    const { service, mutationPlans } = fixture();
    await expect(service.evaluate(input({ authority: { kind: 'agent', id: 'planner' } }), { namespace })).rejects.toBeInstanceOf(CriterionCorrespondenceError);
    expect(mutationPlans.execute).not.toHaveBeenCalled();
  });
});