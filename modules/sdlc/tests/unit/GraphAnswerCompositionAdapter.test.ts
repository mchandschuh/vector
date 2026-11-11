import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { composeGraphAnswerForPhase09, graphAnswerCompositionInputSchema } from '../../src/GraphAnswerCompositionAdapter.mjs';

const contextResult = (overrides: Record<string, unknown> = {}) => ({ anchor: 'work', records: [{ logicalId: 'work', logicalType: 'work-item', title: 'Work', summary: 'Bounded work.', includedBecause: 'anchor' }, { logicalId: 'req', logicalType: 'requirement', title: 'Requirement', summary: 'Bounded requirement.', includedBecause: 'path:r1:references' }], paths: [{ nodes: ['work', 'req'], steps: [{ relationshipId: 'r1', predicate: 'references' }] }], warnings: [], truncated: [], bounds: { maxDepth: 2, maxNodes: 10, maxPaths: 10 }, ...overrides });
const ref = (logicalId: string) => ({ namespace: 'team', logicalId, recordId: `${logicalId}-v1`, version: 1 });
const providerContext = (result = contextResult()) => ({ namespace: 'team', currentContext: { get: async () => result } });

describe('P9-25 P7 graph-answer composition adapter', () => {
  it('compiles closed schema and rejects authority/cross-namespace examples', () => {
    const validator = new SchemaValidator(); validator.assertCompilable(graphAnswerCompositionInputSchema);
    expect(validator.validate(graphAnswerCompositionInputSchema, { anchor: 'work', issueRefs: [ref('issue.1')] }).valid).toBe(true);
    expect(validator.validate(graphAnswerCompositionInputSchema, { anchor: 'work', approved: true }).valid).toBe(false);
  });
  it('preserves answered provider state, sources, bounds, provenance, and non-authority', async () => {
    const result = await composeGraphAnswerForPhase09({ anchor: 'work', predicates: ['references'], maxDepth: 2, issueRefs: [ref('issue.1')], affectedRefs: [ref('req')] }, providerContext());
    expect(result).toMatchObject({ adapter: { id: 'sdlc.p9-25-graph-answer-composition' }, provider: { id: 'sdlc.authorized-graph-answer' }, result: { state: 'answered', sources: expect.arrayContaining([expect.objectContaining({ logicalId: 'req' })]), authority: { isApproval: false, isAcceptance: false } }, consumedRefs: { issueRefs: [ref('issue.1')], affectedRefs: [ref('req')] } });
    expect(result.result.provenance.source).toBe('CurrentContextService'); expect(result.result.scope.bounds.maxDepth).toBe(2);
  });
  it('preserves partial and unavailable states without inventing semantic states', async () => {
    const partial = await composeGraphAnswerForPhase09({ anchor: 'work' }, providerContext(contextResult({ warnings: [{ code: 'TRAVERSAL_TRUNCATED' }], truncated: ['nodes'] })));
    const unavailable = await composeGraphAnswerForPhase09({ anchor: 'work', maxDepth: 9 }, providerContext());
    expect(partial.result.state).toBe('partial'); expect(partial.result.omitted).toEqual([{ reason: 'BOUND_NODES' }]); expect(unavailable.result.state).toBe('unavailable'); expect(unavailable.result.provenance.warnings).toContain('QUERY_BOUNDS_INVALID');
  });
  it('fails closed for cross-namespace consumer refs and makes no write call', async () => {
    let writes = 0; const result = await composeGraphAnswerForPhase09({ anchor: 'work', issueRefs: [{ ...ref('issue.1'), namespace: 'other' }] }, { namespace: 'team', records: { create: async () => { writes += 1; } }, currentContext: { get: async () => contextResult() } });
    expect(result.result.state).toBe('unavailable'); expect(result.result.provenance.warnings).toContain('CONSUMER_REF_NAMESPACE_NOT_AUTHORIZED'); expect(writes).toBe(0);
  });
});