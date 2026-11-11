import { describe, expect, it } from 'vitest';
import { RetrievalEvaluationService } from '../../../src/core/retrieval/RetrievalEvaluationService.js';

const input = { namespace: 'work', configuration: { embeddingProvider: 'fixture-provider', embeddingModel: 'fixture-model', embeddingVersion: 'v1', fusionMethod: 'rrf', bounds: { maxDepth: 2, tokenBudget: 100 }, k: 2 }, cases: [{ id: 'single', relevantIds: ['a', 'b'], rankedIds: ['a', 'c', 'b'], contextTokens: 10, relevantContextTokens: 5 }, { id: 'multi', relevantIds: ['d'], allSupportIds: ['d', 'e'], rankedIds: ['e', 'd'], contextTokens: 8, relevantContextTokens: 6 }] };

describe('RetrievalEvaluationService', () => {
  it('computes deterministic ranking, all-support, and context-efficiency metrics', () => {
    const service = new RetrievalEvaluationService({ create: async () => { throw new Error('not used'); } } as never, {} as never, () => 'now');
    expect(service.evaluate(input)).toMatchObject({ caseCount: 2, configuration: input.configuration, metrics: { precisionAtK: 0.5, recallAtK: 0.75, multiHopAllSupportRecall: 0.5, contextTokenEfficiency: 0.625 } });
  });
  it('produces identical metrics for repeated runs of the fixed fixture/configuration', () => {
    const service = new RetrievalEvaluationService({ create: async () => { throw new Error('not used'); } } as never, {} as never, () => 'now');
    expect(service.evaluate(structuredClone(input)).metrics).toEqual(service.evaluate(structuredClone(input)).metrics);
  });
  it('persists the complete exact configuration as an internal result record', async () => {
    const writes: unknown[] = [];
    const service = new RetrievalEvaluationService({ create: async (value: unknown) => { writes.push(value); return { logicalId: 'evaluation', recordId: 'evaluation-v1', version: 1 }; } } as never, { generate: () => 'evaluation' } as never, () => '2026-09-14T00:00:00.000Z');
    const result = await service.run(input);
    expect(result.record).toEqual({ logicalId: 'evaluation', recordId: 'evaluation-v1', version: 1 });
    expect(writes).toEqual([expect.objectContaining({ logicalType: 'retrieval-evaluation-result', recordKind: 'internal', payload: expect.objectContaining({ configuration: input.configuration }) })]);
  });
});