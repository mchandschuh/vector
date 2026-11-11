import { describe, expect, it } from 'vitest';
import { composeImpactResult, ImpactQueryInputError } from '../../src/SharedLibraryImpactQuery.mjs';

function present(namespace: string, logicalId: string, logicalType: string) {
  return { ref: { namespace, logicalId }, status: 'present' as const, logicalType };
}

function denied(namespace: string, logicalId: string, reasonCode: string) {
  return { ref: { namespace, logicalId }, status: 'denied' as const, reasonCode };
}

function unavailable(namespace: string, logicalId: string) {
  return { ref: { namespace, logicalId }, status: 'unavailable' as const };
}

function traversal(nodes: any[], paths: any[] = []) {
  return {
    anchor: { namespace: 'svc-checkout', logicalId: 'auth-sdk' },
    nodes,
    paths,
    bounds: { maxDepth: 3, maxNodes: 100, maxPaths: 100 },
    truncated: [],
  };
}

describe('composeImpactResult', () => {
  it('rejects an anchor with empty namespace', () => {
    expect(() => composeImpactResult({ namespace: '', logicalId: 'x' }, traversal([]))).toThrow(ImpactQueryInputError);
  });

  it('rejects an anchor with empty logicalId', () => {
    expect(() => composeImpactResult({ namespace: 'svc', logicalId: '' }, traversal([]))).toThrow(ImpactQueryInputError);
  });

  it('rejects a malformed anchor (missing fields)', () => {
    expect(() => composeImpactResult(null as any, traversal([]))).toThrow(ImpactQueryInputError);
    expect(() => composeImpactResult({ namespace: 'svc' } as any, traversal([]))).toThrow(ImpactQueryInputError);
  });

  it('returns dependentCount === 0 when only the anchor is present', () => {
    const anchor = { namespace: 'svc-checkout', logicalId: 'auth-sdk' };
    const result = composeImpactResult(anchor, traversal([present('svc-checkout', 'auth-sdk', 'component')]));
    expect(result.dependentCount).toBe(0);
    expect(result.dependents).toEqual([]);
    expect(result.denied).toEqual([]);
    expect(result.unavailable).toEqual([]);
    expect(result.anchorLogicalType).toBe('component');
  });

  it('partitions present, denied, and unavailable exactly matching the P4-07 envelope', () => {
    const anchor = { namespace: 'svc-checkout', logicalId: 'auth-sdk' };
    const nodes = [
      present('svc-checkout', 'auth-sdk', 'component'),
      present('svc-checkout', 'checkout-api', 'code-artifact'),
      present('ui-storefront', 'storefront-app', 'code-artifact'),
      denied('lib-payments', 'payments-sdk', 'CROSS_NAMESPACE_POLICY_DENIED'),
      unavailable('ghost-ns', 'ghost-lib'),
    ];
    const result = composeImpactResult(anchor, traversal(nodes));
    expect(result.dependents.map((n: any) => `${n.ref.namespace}:${n.ref.logicalId}`)).toEqual(['svc-checkout:checkout-api', 'ui-storefront:storefront-app']);
    expect(result.denied).toEqual([{ ref: { namespace: 'lib-payments', logicalId: 'payments-sdk' }, status: 'denied', reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' }]);
    expect(result.unavailable).toEqual([{ ref: { namespace: 'ghost-ns', logicalId: 'ghost-lib' }, status: 'unavailable' }]);
    expect(result.dependentCount).toBe(2);
  });

  it('does not mutate the P4-07 envelope: denied/unavailable entries carry exactly {ref,status,reasonCode?}', () => {
    const anchor = { namespace: 'svc-checkout', logicalId: 'auth-sdk' };
    const result = composeImpactResult(anchor, traversal([
      denied('lib-payments', 'payments-sdk', 'CROSS_NAMESPACE_POLICY_DENIED'),
      unavailable('ghost-ns', 'ghost-lib'),
    ]));
    expect(Object.keys(result.denied[0]).sort()).toEqual(['reasonCode', 'ref', 'status']);
    expect(result.denied[0]).not.toHaveProperty('logicalType');
    expect(Object.keys(result.unavailable[0]).sort()).toEqual(['ref', 'status']);
    expect(result.unavailable[0]).not.toHaveProperty('logicalType');
    expect(result.unavailable[0]).not.toHaveProperty('reasonCode');
  });

  it('sorts dependents, denied, and unavailable by (namespace, logicalId) deterministically', () => {
    const anchor = { namespace: 'lib-auth', logicalId: 'auth-sdk' };
    const shuffled = [
      present('ui-storefront', 'storefront-app', 'code-artifact'),
      present('svc-checkout', 'checkout-api', 'code-artifact'),
      present('lib-auth', 'auth-sdk-component', 'component'),
      denied('zzz-payments', 'payments-sdk', 'X'),
      denied('aaa-payments', 'payments-sdk', 'X'),
      unavailable('zzz-ghost', 'ghost-lib'),
      unavailable('aaa-ghost', 'ghost-lib'),
    ];
    const a = composeImpactResult(anchor, traversal(shuffled));
    const b = composeImpactResult(anchor, traversal([...shuffled].reverse()));
    expect(a.dependents.map((n: any) => n.ref.namespace)).toEqual(['lib-auth', 'svc-checkout', 'ui-storefront']);
    expect(b.dependents.map((n: any) => n.ref.namespace)).toEqual(['lib-auth', 'svc-checkout', 'ui-storefront']);
    expect(a.denied.map((n: any) => n.ref.namespace)).toEqual(['aaa-payments', 'zzz-payments']);
    expect(a.unavailable.map((n: any) => n.ref.namespace)).toEqual(['aaa-ghost', 'zzz-ghost']);
  });

  it('denied and unavailable entries never inflate dependentCount and never appear in dependents', () => {
    const anchor = { namespace: 'lib-auth', logicalId: 'auth-sdk' };
    const result = composeImpactResult(anchor, traversal([
      present('lib-auth', 'auth-sdk', 'component'),
      present('svc-checkout', 'checkout-api', 'code-artifact'),
      denied('lib-payments', 'payments-sdk', 'CROSS_NAMESPACE_POLICY_DENIED'),
      unavailable('ghost-ns', 'ghost-lib'),
    ]));
    expect(result.dependentCount).toBe(1);
    expect(result.dependents.map((n: any) => n.ref.namespace)).toEqual(['svc-checkout']);
    expect(result.denied.length).toBe(1);
    expect(result.unavailable.length).toBe(1);
  });

  it('anchorLogicalType is undefined when the anchor itself is denied or unavailable', () => {
    const anchor = { namespace: 'lib-auth', logicalId: 'auth-sdk' };
    const result = composeImpactResult(anchor, traversal([
      { ref: { namespace: 'lib-auth', logicalId: 'auth-sdk' }, status: 'denied', reasonCode: 'X' },
    ]));
    expect(result.anchorLogicalType).toBeUndefined();
    expect(result.dependents).toEqual([]);
  });

  it('anchorLogicalType is set only when the anchor is present in its own namespace', () => {
    const anchor = { namespace: 'lib-auth', logicalId: 'auth-sdk' };
    const result = composeImpactResult(anchor, traversal([
      present('lib-auth', 'auth-sdk', 'component'),
      present('svc-checkout', 'checkout-api', 'code-artifact'),
    ]));
    expect(result.anchorLogicalType).toBe('component');
  });

  it('sorts paths lexicographically by node sequence then relationshipId', () => {
    const anchor = { namespace: 'lib-auth', logicalId: 'auth-sdk' };
    const paths = [
      { nodes: ['b', 'c'], steps: [{ relationshipId: 'r2' }] },
      { nodes: ['a', 'b'], steps: [{ relationshipId: 'r1' }] },
      { nodes: ['a', 'b', 'c'], steps: [{ relationshipId: 'r3' }] },
    ];
    const result = composeImpactResult(anchor, traversal([], paths));
    expect(result.paths.map((p: any) => `${p.nodes.length}:${p.nodes[0]}:${p.steps[0].relationshipId}`)).toEqual(['2:a:r1', '2:b:r2', '3:a:r3']);
  });

  it('preserves bounds and truncated from the traversal result', () => {
    const anchor = { namespace: 'lib-auth', logicalId: 'auth-sdk' };
    const tr = {
      anchor,
      nodes: [present('lib-auth', 'auth-sdk', 'component')],
      paths: [],
      bounds: { maxDepth: 2, maxNodes: 50, maxPaths: 10 },
      truncated: ['depth' as const],
    };
    const result = composeImpactResult(anchor, tr);
    expect(result.bounds).toEqual({ maxDepth: 2, maxNodes: 50, maxPaths: 10 });
    expect(result.truncated).toEqual(['depth']);
  });
});