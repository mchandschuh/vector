import { describe, expect, it } from 'vitest';
import { EvidenceApplicabilityService, type EvidenceApplicabilityRequest } from '../../../src/core/applicability/index.js';
import type { ModuleRegistry } from '../../../src/core/modules/moduleRegistry.js';

const request = (): EvidenceApplicabilityRequest => ({ assertion: { assertionId: 'assert_01', state: 'active', namespace: 'work', predicate: 'supports', category: 'evidentiary', source: { namespace: 'work', logicalId: 'source', recordId: 'rec_source', version: 1 }, target: { namespace: 'work', logicalId: 'target', recordId: 'rec_target', version: 1 }, actor: { kind: 'service', id: 'ci' }, definition: { kind: 'namespace-exact', namespace: 'work', definitionLogicalId: 'def_supports', definitionVersion: 1, moduleId: 'evidence', moduleVersion: '1.0.0' }, createdAt: '2026-08-03T00:00:00.000Z' }, evidence: [], currentSubjects: [] });
function registry(providers: readonly { policyId: string; evaluate: () => Promise<any> }[] = [], version = '1.0.0'): ModuleRegistry {
  return { get: () => ({ module: { id: 'evidence', version, applicabilityProviders: providers }, source: {} }), getAll: () => [], register: () => undefined } as unknown as ModuleRegistry;
}
describe('EvidenceApplicabilityService', () => {
  it('selects the exact owner provider and normalizes a deterministic decision', async () => {
    const service = new EvidenceApplicabilityService(registry([{ policyId: 'policy-z', evaluate: async () => ({ state: 'eligible', reasons: [{ code: 'B', message: 'second', refs: ['z', 'a'] }, { code: 'A', message: 'first', refs: ['b'] }], evaluatedBy: { moduleId: 'ignored', moduleVersion: 'ignored', policyId: 'ignored' } }) }]));
    await expect(service.evaluate(request())).resolves.toEqual({ state: 'eligible', reasons: [{ code: 'A', message: 'first', refs: ['b'] }, { code: 'B', message: 'second', refs: ['a', 'z'] }], evaluatedBy: { moduleId: 'evidence', moduleVersion: '1.0.0', policyId: 'policy-z' } });
  });
  it.each([
    ['owner version mismatch', registry([], '2.0.0'), 'APPLICABILITY_OWNER_UNAVAILABLE'],
    ['missing provider', registry(), 'APPLICABILITY_PROVIDER_UNAVAILABLE'],
    ['ambiguous providers', registry([{ policyId: 'a', evaluate: async () => ({}) }, { policyId: 'b', evaluate: async () => ({}) }]), 'APPLICABILITY_PROVIDER_AMBIGUOUS'],
  ])('returns truthful unverifiable output for %s', async (_name, modules, code) => {
    const decision = await new EvidenceApplicabilityService(modules).evaluate(request());
    expect(decision).toMatchObject({ state: 'unverifiable', reasons: [{ code }], evaluatedBy: { moduleId: 'evidence', moduleVersion: '1.0.0', policyId: 'unavailable' } });
  });
});