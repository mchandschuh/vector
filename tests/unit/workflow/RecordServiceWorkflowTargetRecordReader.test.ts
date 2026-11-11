import { describe, expect, it } from 'vitest';

import { RecordServiceWorkflowTargetRecordReader } from '../../../src/core/workflow/RecordServiceWorkflowTargetRecordReader.js';

describe('RecordServiceWorkflowTargetRecordReader', () => {
  it('returns only the requested immutable record version as a read-only provider view', async () => {
    const reader = new RecordServiceWorkflowTargetRecordReader({ getHistory: async () => [
      { namespace: 'team', logicalId: 'plan', recordId: 'plan-v1', version: 1, logicalType: 'planned-commit', title: 'First', payload: { branch: 'main' }, metadata: { packet: 'first' } },
      { namespace: 'team', logicalId: 'plan', recordId: 'plan-v2', version: 2, logicalType: 'planned-commit', title: 'Second', payload: { branch: 'next' } },
    ] } as never);
    await expect(reader.getExact({ namespace: 'team', logicalId: 'plan', recordId: 'plan-v1', version: 1 })).resolves.toEqual({ ref: { namespace: 'team', logicalId: 'plan', recordId: 'plan-v1', version: 1 }, logicalType: 'planned-commit', title: 'First', payload: { branch: 'main' }, metadata: { packet: 'first' } });
    await expect(reader.getExact({ namespace: 'team', logicalId: 'plan', recordId: 'plan-v1', version: 2 })).resolves.toBeNull();
  });

  it('resolves incoming relationship children to exact source versions through the generic read boundary', async () => {
    const reader = new RecordServiceWorkflowTargetRecordReader({ getHistory: async (logicalId: string) => logicalId === 'question'
      ? [{ namespace: 'team', logicalId: 'question', recordId: 'question-v1', version: 1, logicalType: 'clarification-request', payload: {} }]
      : [] } as never, { listIncoming: async () => [{ relationshipType: 'clarifies', fromLogicalId: 'question', fromRecordId: 'question-v1' }] } as never);
    await expect(reader.listIncoming!({ namespace: 'team', logicalId: 'work', recordId: 'work-v1', version: 1 })).resolves.toEqual([
      { predicate: 'clarifies', ref: { namespace: 'team', logicalId: 'question', recordId: 'question-v1', version: 1 } },
    ]);
  });
});
