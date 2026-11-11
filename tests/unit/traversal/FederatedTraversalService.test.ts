import { describe, expect, it } from 'vitest';
import { FederatedTraversalService, type FederatedNamespaceGraph, type FederatedTraversalRepository } from '../../../src/core/traversal/FederatedTraversalService.js';
import type { CrossNamespaceAuthorizationPolicy, PolicyDecision, TraversalAuthorizationInput } from '../../../src/core/relationships/crossNamespacePolicy.js';

function repository(graphs: Record<string, FederatedNamespaceGraph | null>): FederatedTraversalRepository {
  return { loadNamespaceGraph: async (namespace) => (namespace in graphs ? graphs[namespace] : null) };
}

function scriptedPolicy(decisions: Record<string, PolicyDecision>): CrossNamespaceAuthorizationPolicy & { calls: TraversalAuthorizationInput[] } {
  const calls: TraversalAuthorizationInput[] = [];
  return {
    calls,
    async canCreate() { throw new Error('unused'); },
    async canTraverse(input: TraversalAuthorizationInput): Promise<PolicyDecision> {
      calls.push(input);
      return decisions[input.target.namespace] ?? { allowed: false, reasonCode: 'UNSCRIPTED' };
    },
  };
}

const alpha: FederatedNamespaceGraph = {
  nodes: [{ logicalId: 'anchor', logicalType: 'requirement' }, { logicalId: 'local-child', logicalType: 'test-case' }],
  edges: [
    { relationshipId: 'r1', predicate: 'validates', source: { namespace: 'alpha', logicalId: 'local-child' }, target: { namespace: 'alpha', logicalId: 'anchor' } },
    { relationshipId: 'a1', predicate: 'dependsOn', source: { namespace: 'alpha', logicalId: 'anchor' }, target: { namespace: 'beta', logicalId: 'shared-lib' } },
    { relationshipId: 'a2', predicate: 'dependsOn', source: { namespace: 'alpha', logicalId: 'anchor' }, target: { namespace: 'gamma', logicalId: 'ghost-lib' } },
  ],
};
const beta: FederatedNamespaceGraph = {
  nodes: [{ logicalId: 'shared-lib', logicalType: 'component' }, { logicalId: 'beta-only', logicalType: 'component' }],
  edges: [{ relationshipId: 'b1', predicate: 'dependsOn', source: { namespace: 'beta', logicalId: 'shared-lib' }, target: { namespace: 'beta', logicalId: 'beta-only' } }],
};

describe('FederatedTraversalService', () => {
  it('leaves same-namespace traversal unaffected: no policy call for the requesting namespace', async () => {
    const policy = scriptedPolicy({});
    const service = new FederatedTraversalService(repository({ alpha }), policy);
    const result = await service.traverse({ requestingNamespace: 'alpha', anchorLogicalId: 'anchor', allowedPredicates: ['validates'], maxDepth: 3 });
    expect(result.nodes).toEqual(expect.arrayContaining([
      { ref: { namespace: 'alpha', logicalId: 'anchor' }, status: 'present', logicalType: 'requirement' },
      { ref: { namespace: 'alpha', logicalId: 'local-child' }, status: 'present', logicalType: 'test-case' },
    ]));
    expect(policy.calls).toEqual([]);
  });

  it('returns present, denied, and unavailable statuses distinguishably in one response', async () => {
    const policy = scriptedPolicy({ beta: { allowed: true }, gamma: { allowed: false, reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED', message: 'nope' } });
    const service = new FederatedTraversalService(repository({ alpha, beta }), policy);
    const result = await service.traverse({ requestingNamespace: 'alpha', anchorLogicalId: 'anchor', allowedPredicates: ['dependsOn'], maxDepth: 2 });

    const byKey = (namespace: string, logicalId: string) => result.nodes.find((node) => node.ref.namespace === namespace && node.ref.logicalId === logicalId);
    expect(byKey('alpha', 'anchor')).toMatchObject({ status: 'present', logicalType: 'requirement' });
    expect(byKey('beta', 'shared-lib')).toMatchObject({ status: 'present', logicalType: 'component' });
    expect(byKey('gamma', 'ghost-lib')).toEqual({ ref: { namespace: 'gamma', logicalId: 'ghost-lib' }, status: 'denied', reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' });
  });

  it('marks a namespace unavailable when missing/unreachable, without leaking content or dropping the node', async () => {
    const policy = scriptedPolicy({ beta: { allowed: true } });
    const service = new FederatedTraversalService(repository({ alpha, beta: null }), policy);
    const result = await service.traverse({ requestingNamespace: 'alpha', anchorLogicalId: 'anchor', allowedPredicates: ['dependsOn'], maxDepth: 1 });
    const betaNode = result.nodes.find((node) => node.ref.namespace === 'beta');
    expect(betaNode).toEqual({ ref: { namespace: 'beta', logicalId: 'shared-lib' }, status: 'unavailable' });
    expect(betaNode).not.toHaveProperty('logicalType');
  });

  it('never expands past a denied or unavailable node: its own edges are never read', async () => {
    const betaWithFurtherEdge: FederatedNamespaceGraph = {
      nodes: [{ logicalId: 'shared-lib', logicalType: 'component' }],
      edges: [{ relationshipId: 'b2', predicate: 'dependsOn', source: { namespace: 'beta', logicalId: 'shared-lib' }, target: { namespace: 'delta', logicalId: 'never-reached' } }],
    };
    const policy = scriptedPolicy({ gamma: { allowed: false, reasonCode: 'DENIED' } });
    const service = new FederatedTraversalService(repository({ alpha, beta: betaWithFurtherEdge }), policy);
    const result = await service.traverse({ requestingNamespace: 'alpha', anchorLogicalId: 'anchor', allowedPredicates: ['dependsOn'], maxDepth: 5 });
    expect(result.nodes.some((node) => node.ref.namespace === 'delta')).toBe(false);
    expect(policy.calls.some((call) => call.target.namespace === 'delta')).toBe(false);
  });

  it('a denied/unavailable entry never carries a content field beyond status/ref/reasonCode', async () => {
    const policy = scriptedPolicy({ gamma: { allowed: false, reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' } });
    const service = new FederatedTraversalService(repository({ alpha }), policy);
    const result = await service.traverse({ requestingNamespace: 'alpha', anchorLogicalId: 'anchor', allowedPredicates: ['dependsOn'], maxDepth: 2 });
    const gammaNode = result.nodes.find((node) => node.ref.namespace === 'gamma')!;
    expect(Object.keys(gammaNode).sort()).toEqual(['reasonCode', 'ref', 'status']);
  });
});
